// Bagian bersama unggah ke platform (TikTok, Instagram, YouTube). Tiap adaptor (scripts/<platform>.mjs) hanya berisi yang
// khas platformnya: batas, isi formulir/job, pesan gagal, dan perintah tambahan (antrean Instagram, OAuth YouTube).
//
// Yang dibagi: lokasi login per brand (~/.config/content-creator/<platform>/<brand>/), pembantu Python (keluaran disaring
// supaya cookie/token tidak pernah tercetak; hasil = baris "HASIL {json}"), status sesi, jadwal jam lokal, cek berkas,
// cek unggahan ganda, cetak catatan/MASALAH, menjalankan job, dan riwayat Projects/<nama>/<platform>.json.
import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { brandSlugs } from "./brand.mjs";
import { localTime } from "./jadwal.mjs";
import { run } from "./media.mjs";
import { ENGINE, ROOT, readJson, userConfigDir } from "./paths.mjs";

export const PY = path.join(ENGINE, ".venv", "bin", "python");
export const home = (f) => f.replace(/^~/, os.homedir());
export const slugOk = (s) => /^[a-z0-9][a-z0-9-]*$/.test(s ?? "");
export const sha = (f) => createHash("sha256").update(readFileSync(f)).digest("hex");
export const YES = /^(ya|yes|true|1)$/i;
export const NO = /^(tidak|no|false|0)$/i;
const TAG = /#[\p{L}\p{N}_]+/gu;
export const tagsOf = (s) => String(s).match(TAG) ?? [];

/** Proyek memakai gambar/video AI (audio AI tidak perlu label visual). */
export const usesAI = (dir) => {
  const man = readJson(path.join(dir, "assets", "gen", "manifest.json"), null);
  const stok = readJson(path.join(dir, "assets", "stok", "manifest.json"), null); // stok Pixabay yang ditandai buatan AI
  return Object.values(man?.items ?? {}).some((m) => ["image", "video"].includes(m?.kind)) || Object.values(stok?.items ?? {}).some((m) => m?.ai);
};

/** Caption rapi dari caption.txt: spasi rapi, tagar selalu dipisah spasi, paling banyak `maxTags` tagar (urutan asli
 *  dipertahankan, tagar ganda dihitung sekali). Dasar caption TikTok/Instagram dan deskripsi YouTube. */
export const cleanCaption = (txt, maxTags) => {
  const seen = new Set();
  return String(txt)
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/(\S)(#[\p{L}\p{N}_]+)/gu, "$1 $2")
    .replace(TAG, (tag) => {
      const k = tag.toLowerCase();
      if (seen.has(k) || seen.size >= maxTags) return "";
      seen.add(k);
      return tag;
    })
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
};

/**
 * Satu platform unggah: lokasi login, pustaka Python, dan pembantu Python-nya.
 * @param {{ name: string, envVar: string, helperFile: string, libImport: string, libName: string,
 *           stdin?: "inherit"|"ignore", skip: (line: string) => boolean }} o
 */
export const platform = ({ name, envVar, helperFile, libImport, libName, stdin = "ignore", skip }) => {
  const BASE = userConfigDir(name, envVar);
  const HELPER = path.join(ENGINE, "scripts", helperFile);
  const accDir = (slug) => path.join(BASE, slug);
  const account = (slug) => readJson(path.join(accDir(slug), "akun.json"), null);
  const libReady = () => existsSync(PY) && spawnSync(PY, ["-c", `import ${libImport}`], { stdio: "ignore" }).status === 0;
  const needLib = () => {
    if (!libReady()) throw new Error(`${libName} belum terpasang: jalankan ulang /content-creator:setup (atau bash bin/setup.sh)`);
  };
  const libMissing = `${libName} belum terpasang: jalankan ulang /content-creator:setup`;
  // keluaran dialirkan langsung kecuali baris yang disaring `skip` (pengaman rahasia); hasil = baris "HASIL {json}"
  const helper = (a, { silent = false } = {}) =>
    new Promise((resolve) => {
      const ch = spawn(PY, [HELPER, ...a], { cwd: ENGINE, stdio: [stdin, "pipe", "pipe"] });
      let res = null;
      const tail = [];
      const pipe = (stream, isErr) => {
        let buf = "";
        stream.setEncoding("utf8");
        stream.on("data", (d) => {
          buf += d;
          const lines = buf.split("\n");
          buf = lines.pop();
          for (const l of lines) {
            if (l.startsWith("HASIL ")) { try { res = JSON.parse(l.slice(6)); } catch {} continue; }
            if (skip(l)) continue;
            const clean = l.replace(/\x1b\[[0-9;]*m/g, "");
            if (isErr) tail.push(clean), tail.length > 20 && tail.shift();
            if (!silent) console.log(isErr ? `  · ${clean}` : clean);
          }
        });
      };
      pipe(ch.stdout, false);
      pipe(ch.stderr, true);
      ch.on("close", (status) => resolve({ status, res, err: tail.join("\n") }));
    });
  /** Tandai login brand ditolak server (status "perlu login ulang" sampai login lagi). */
  const markRejected = (slug, why) => {
    const f = path.join(accDir(slug), "akun.json");
    const a = readJson(f, null);
    if (a) writeFileSync(f, JSON.stringify({ ...a, ditolak: { at: new Date().toISOString(), alasan: why } }, null, 2) + "\n");
  };
  /** Semua brand: yang punya profile.json + yang sudah login di komputer ini. */
  const brands = () => {
    const logged = existsSync(BASE) ? readdirSync(BASE).filter((d) => existsSync(path.join(BASE, d, "akun.json"))) : [];
    return [...new Set([...brandSlugs(), ...logged])].sort();
  };
  return { BASE, accDir, account, libReady, needLib, libMissing, helper, markRejected, brands };
};

/** Status sesi berbasis cookie (TikTok, Instagram): ditolak → kedaluwarsa → segera kedaluwarsa (< 7 hari) → login. */
export const sessionStatus = (slug, a) => {
  if (!a) return { brand: slug, status: "belum login" };
  const exp = a.sesiBerakhir ? Date.parse(a.sesiBerakhir) : null;
  const left = exp ? Math.floor((exp - Date.now()) / 864e5) : null;
  return {
    brand: slug,
    akun: a.akun ?? null,
    status: a.ditolak ? "perlu login ulang" : exp && exp < Date.now() ? "kedaluwarsa" : left !== null && left < 7 ? "segera kedaluwarsa" : "login",
    loginAt: a.loginAt,
    sesiBerakhir: a.sesiBerakhir ?? null,
    sisaHari: left,
  };
};

/**
 * Jadwal "YYYY-MM-DD HH:MM" (jam lokal brand, bawaan WIB) → { utc, local }, dengan batas platform.
 * @param {{ now: number, offsetMin: number, minMin: number, maxDays: number, close: string, far: string,
 *           round5?: boolean, ms?: boolean }} o  close/far = akhir pesan "terlalu dekat/jauh: ..."; ms=false memotong milidetik
 */
export const parseLocalSchedule = (s, { now, offsetMin, minMin, maxDays, close, far, round5 = false, ms = true }) => {
  const m = String(s ?? "").trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2})[:.](\d{2})$/);
  if (!m) throw new Error(`Format jadwal "${s}" tidak dikenali: pakai --jadwal="YYYY-MM-DD HH:MM" (jam WIB)`);
  let t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - offsetMin * 60e3;
  const r = t % 300e3;
  if (round5 && r) t += 300e3 - r;
  if (t < now + minMin * 60e3) throw new Error(`Jadwal ${s} terlalu dekat: ${close}`);
  if (t > now + maxDays * 864e5) throw new Error(`Jadwal ${s} terlalu jauh: ${far}`);
  const utc = new Date(t).toISOString();
  return { utc: ms ? utc : utc.replace(/\.\d{3}Z$/, "Z"), local: localTime(t, offsetMin) };
};

/** --sekarang / --jadwal → jadwal (atau null) + masalah/catatan. `resolve` = resolveJadwal untuk platform & brand ini. */
export const pickTime = ({ now, jadwal, resolve, parse, problems, notes }) => {
  if (!now && !jadwal) problems.push("pilih waktu tayang: --sekarang atau --jadwal=\"YYYY-MM-DD HH:MM\" (WIB)");
  if (now && jadwal) problems.push("pilih salah satu: --sekarang atau --jadwal");
  if (!jadwal) return null;
  try {
    const j = resolve(jadwal); // "berikutnya" = slot kosong berikutnya dari jadwal brand
    if (j.note) notes.push(j.note);
    return parse(j.value);
  } catch (e) {
    problems.push(e.message);
    return null;
  }
};

/** Berkas wajib hasil render: folder hasil, video, caption.txt. */
export const checkFiles = (p, name, video, problems) => {
  if (!existsSync(p.resultDir)) problems.push(`folder hasil belum ada: ${path.relative(ROOT, p.resultDir)} (render + npm run posting dulu)`);
  if (!existsSync(video)) problems.push(`video tidak ada: ${path.relative(ROOT, video)}`);
  if (!existsSync(p.caption)) problems.push(`caption.txt belum ada (npm run posting -- ${name})`);
  return existsSync(p.caption) ? readFileSync(p.caption, "utf8") : "";
};

/** Ukuran gambar [w, h] (ffprobe). */
export const probeImage = (f) =>
  run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "default=nw=1:nk=1", f]).trim().split("\n").map(Number);

/** Info video { w, h, dur, mb } (ffprobe), null bila berkas tidak ada. */
export const probeVideo = (video) => {
  if (!existsSync(video)) return null;
  const [w, h, d] = run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "default=nw=1:nk=1", video]).trim().split("\n").map(Number);
  return { w, h, dur: d, mb: statSync(video).size / 1048576 };
};

export const videoLine = (video, info) =>
  `  video     : ${path.relative(ROOT, video)}${info ? ` · ${info.w}x${info.h} · ${info.dur.toFixed(1)} dtk · ${info.mb.toFixed(1)} MB` : ""}`;

/** Riwayat unggah proyek + cek unggahan ganda (video yang sama, sudah sukses, bukan latihan). */
export const uploadRecord = ({ p, file, video, slug, flag, problems }) => {
  const recPath = path.join(p.dir, file);
  const rec = readJson(recPath, { unggahan: [] });
  const vsha = existsSync(video) ? sha(video) : null;
  const done = rec.unggahan.find((u) => u.ok && !u.latihan && u.sha256 === vsha);
  if (done && !flag("ulang") && !flag("latihan"))
    problems.push(`video ini sudah diunggah ${done.at.slice(0, 16).replace("T", " ")} UTC ke ${done.akun ?? slug}${done.url ? ` (${done.url})` : ""} (pakai --ulang bila memang ingin unggah lagi)`);
  return { recPath, rec, vsha };
};

/** Cetak catatan & MASALAH; melempar error (dengan e.problems) bila ada masalah. */
export const finishCheck = ({ notes, problems, label, log = console.log, detail = false }) => {
  for (const n of notes) log(`  catatan   : ${n}`);
  if (!problems.length) return;
  for (const x of problems) log(`  MASALAH   : ${x}`);
  const e = new Error(`${problems.length} hal perlu dibereskan sebelum unggah ${label}${detail ? `: ${problems.join("; ")}` : ""}`);
  e.problems = problems;
  throw e;
};

/** Tulis job ke Work/, jalankan pembantu Python `upload`, hapus job-nya. */
export const runJob = async (pf, p, file, job) => {
  mkdirSync(p.work, { recursive: true });
  const jobFile = path.join(p.work, file);
  writeFileSync(jobFile, JSON.stringify(job, null, 2));
  const t0 = Date.now();
  const out = await pf.helper(["upload", jobFile]);
  rmSync(jobFile, { force: true });
  return { ...out, detik: Math.round((Date.now() - t0) / 1000) };
};

/** Kolom riwayat untuk unggahan gagal. */
export const failFields = (res, err) => (res?.ok ? {} : { alasan: res?.alasan ?? "unggah", pesan: res?.pesan ?? err.split("\n").at(-1) ?? null });

/** Tambah satu baris riwayat (dibaca ulang dulu: antrean/proses lain bisa menulis di sela waktu). */
export const appendRecord = (recPath, entry) => {
  const rec = readJson(recPath, { unggahan: [] });
  rec.unggahan.push(entry);
  writeFileSync(recPath, JSON.stringify(rec, null, 2) + "\n");
};

/** Jalankan main() bila berkas dipanggil langsung (bukan di-import); error dicetak tanpa stack. */
export const mainIf = (url, main) => {
  if (!(process.argv[1] && fileURLToPath(url) === path.resolve(process.argv[1]))) return;
  main().catch((e) => {
    console.error(`\n${e.message}`);
    process.exit(1);
  });
};
