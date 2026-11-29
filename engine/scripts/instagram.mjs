// Unggah hasil video yang SUDAH DISETUJUI pengguna ke Instagram Reels, ke akun milik brand video itu (Result/<brand>/<nama>/).
// Lewat instagrapi (API privat aplikasi Instagram, TIDAK RESMI: bisa rusak bila Instagram mengubah API; akun bisa diminta
// verifikasi atau dibatasi). Login TANPA sandi: pengguna mengekspor cookies.txt dari browser yang sedang login.
//
//   npm run instagram -- status [--periksa] [--json]           status login tiap brand (--periksa: tanya server, baca saja)
//   npm run instagram -- login <brand> --cookies=<file>        impor cookies.txt (format Netscape) dari Chrome yang login
//   npm run instagram -- logout <brand>                        hapus login tersimpan brand itu
//   npm run instagram -- <nama> --sekarang | --jadwal="YYYY-MM-DD HH:MM" | --jadwal=berikutnya   (jam WIB; 5 menit -
//        30 hari ke depan; "berikutnya" = slot kosong berikutnya dari jadwal brand, lihat scripts/jadwal.mjs)
//        [--latihan] (cek sesi + berkas, tanpa unggah)  [--cek] (periksa berkas saja, tanpa jaringan)  [--ulang]
//        [--tanpa-feed] (Reels tidak tampil di grid profil)  [--file=<nama>.mp4]  [--akun=<brand>]
//        [--label-ai=tidak] (proyek beraset AI: label AI tidak bisa dipasang otomatis, jadi bawaannya ditolak)
//   npm run instagram -- antrean [--jalankan] [--batal=<id>]   lihat antrean jadwal; --jalankan = unggah yang jatuh tempo
//   npm run instagram -- penjadwal pasang | lepas | status     agen launchd macOS yang menjalankan antrean tiap 5 menit
//
// Jadwal: Instagram lewat API ini tidak punya jadwal tayang bawaan, jadi --jadwal = antrean LOKAL yang diunggah oleh
// penjadwal (launchd) saat jatuh tempo. Mac harus menyala & online; terlambat > 2 jam (Mac tidur) = "terlewat", tidak
// diunggah (supaya tidak menumpuk), pengguna menjadwalkan ulang. Paling banyak satu unggahan per putaran (5 menit).
//
// Login tersimpan per brand di ~/.config/content-creator/instagram/<brand>/ (sesi.json izin 600, di luar repo &
// workspace; tidak pernah dicetak). Riwayat unggah: Projects/<nama>/instagram.json. Pengaturan per brand (opsional) di
// Brands/<slug>/profile.json → "instagram": {"akun": "@handle", "feed": true} ("akun" = pengaman: unggah dibatalkan
// bila sesi login sebagai akun lain).
import { createHash, randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DIRS, ENGINE, P, ROOT, brandProfile, config, readJson, resolveName, run } from "./lib.mjs";
import { resolveJadwal } from "./jadwal.mjs";
import { tiktokCaption } from "./tiktok.mjs";

const args = process.argv.slice(2);
const opt = (k) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const flag = (k) => args.includes(`--${k}`);
const BASE = process.env.CC_INSTAGRAM_DIR ?? path.join(os.homedir(), ".config", "content-creator", "instagram");
const QUEUE = path.join(BASE, "antrean.json");
const PY = path.join(ENGINE, ".venv", "bin", "python");
const HELPER = path.join(ENGINE, "scripts", "instagram_upload.py");
const IGCFG = config().instagram ?? {};
const TZ_OFFSET_MIN = IGCFG.utcOffsetMin ?? config().tiktok?.utcOffsetMin ?? 420; // WIB = UTC+7
const MAX_TAGS = IGCFG.maxTags ?? 5; // Instagram membatasi 5 tagar per postingan (sejak akhir 2025)
const LATE_MAX_MIN = IGCFG.terlambatMaksMenit ?? 120;
const LABEL = "com.content-creator.instagram";
const PLIST = path.join(os.homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
const accDir = (slug) => path.join(BASE, slug);
const account = (slug) => readJson(path.join(accDir(slug), "akun.json"), null);
const slugOk = (s) => /^[a-z0-9][a-z0-9-]*$/.test(s ?? "");
const home = (f) => f.replace(/^~/, os.homedir());

const libReady = () => existsSync(PY) && spawnSync(PY, ["-c", "import instagrapi"], { stdio: "ignore" }).status === 0;
const needLib = () => {
  if (!libReady()) throw new Error("instagrapi belum terpasang: jalankan ulang /content-creator:setup (atau bash bin/setup.sh)");
};
// pembantu Python; keluaran dialirkan (baris berisi cookie/sesi/token disaring), hasil = baris "HASIL {json}"
const helper = (a, { silent = false } = {}) =>
  new Promise((resolve) => {
    const ch = spawn(PY, [HELPER, ...a], { cwd: ENGINE, stdio: ["ignore", "pipe", "pipe"] });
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
          if (/cookie|sessionid|authorization|bearer|token/i.test(l) || !l.trim() || /^Analyzing CLIP/.test(l)) continue;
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

const statusOf = (slug) => {
  const a = account(slug);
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
const markRejected = (slug, why) => {
  const f = path.join(accDir(slug), "akun.json");
  const a = readJson(f, null);
  if (a) writeFileSync(f, JSON.stringify({ ...a, ditolak: { at: new Date().toISOString(), alasan: why } }, null, 2) + "\n");
};

/** Status semua brand (dipakai juga oleh npm run akun). */
export const instagramStatus = () => {
  const brands = existsSync(DIRS.brands) ? readdirSync(DIRS.brands).filter((d) => !d.startsWith("_") && existsSync(path.join(DIRS.brands, d, "profile.json"))) : [];
  const logged = existsSync(BASE) ? readdirSync(BASE).filter((d) => existsSync(path.join(BASE, d, "akun.json"))) : [];
  return { lib: libReady(), base: BASE, penjadwal: existsSync(PLIST), brands: [...new Set([...brands, ...logged])].sort().map(statusOf) };
};

/** Jadwal "YYYY-MM-DD HH:MM" (jam lokal, bawaan WIB) -> Date UTC. Antrean lokal: 5 menit - 30 hari ke depan. */
export const parseIgSchedule = (s, now = Date.now(), offsetMin = TZ_OFFSET_MIN) => {
  const m = String(s ?? "").trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2})[:.](\d{2})$/);
  if (!m) throw new Error(`Format jadwal "${s}" tidak dikenali: pakai --jadwal="YYYY-MM-DD HH:MM" (jam WIB)`);
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - offsetMin * 60e3;
  if (t < now + 5 * 60e3) throw new Error(`Jadwal ${s} terlalu dekat: minimal 5 menit dari sekarang (atau pakai --sekarang)`);
  if (t > now + 30 * 864e5) throw new Error(`Jadwal ${s} terlalu jauh: antrean maksimal 30 hari ke depan`);
  const local = new Date(t + offsetMin * 60e3).toISOString().slice(0, 16).replace("T", " ");
  return { utc: new Date(t).toISOString(), local };
};

/** Caption Instagram dari caption.txt: aturan rapi yang sama dengan TikTok, paling banyak MAX_TAGS tagar. */
export const instagramCaption = (txt, maxTags = MAX_TAGS) => tiktokCaption(txt, maxTags);

const sha = (f) => createHash("sha256").update(readFileSync(f)).digest("hex");
const usesAI = (dir) => {
  const man = readJson(path.join(dir, "assets", "gen", "manifest.json"), null);
  return Object.values(man?.items ?? {}).some((m) => ["image", "video"].includes(m?.kind));
};
const readQueue = () => readJson(QUEUE, { antrean: [] });
const writeQueue = (q) => {
  mkdirSync(BASE, { recursive: true, mode: 0o700 });
  writeFileSync(QUEUE, JSON.stringify(q, null, 2) + "\n");
};
const fmtLocal = (iso) => new Date(Date.parse(iso) + TZ_OFFSET_MIN * 60e3).toISOString().slice(0, 16).replace("T", " ");

const WHY = (slug, res) => ({
  login: `sesi Instagram brand ${slug} tidak berlaku lagi: login ulang di Chrome, ekspor cookies.txt, lalu npm run instagram -- login ${slug} --cookies=<file>`,
  tantangan: `Instagram meminta verifikasi keamanan (challenge/checkpoint). Buka aplikasi/web Instagram akun itu, selesaikan verifikasinya sendiri, ekspor ulang cookies, lalu login ulang. Video TIDAK diunggah`,
  dibatasi: `Instagram membatasi sementara (${res?.pesan ?? "terlalu sering"}). Tunggu beberapa jam lalu coba lagi; jangan diulang berkali-kali`,
  akun: `sesi login sebagai akun lain (${res?.pesan ?? ""}); login ulang dengan akun yang benar`,
  cookies: "file cookies tidak berisi sesi instagram.com yang berlaku",
}[res?.alasan] ?? `${res?.pesan ?? "gagal"}. Bisa karena API Instagram berubah atau jaringan`);

/** Periksa satu video; mengembalikan konteks unggah atau melempar error dengan daftar masalah. */
const prepare = (cmd, { quietLog = false } = {}) => {
  const log = quietLog ? () => {} : console.log;
  const name = resolveName(cmd);
  const p = P(name);
  const slug = opt("akun") ?? p.brand;
  const prof = brandProfile(slug) ?? {};
  const icfg = { feed: true, ...(prof.instagram ?? {}) };
  const problems = [];
  const notes = [];
  const now = flag("sekarang");
  const jadwal = opt("jadwal");
  if (!now && !jadwal) problems.push("pilih waktu tayang: --sekarang atau --jadwal=\"YYYY-MM-DD HH:MM\" (WIB)");
  if (now && jadwal) problems.push("pilih salah satu: --sekarang atau --jadwal");
  let sched = null;
  if (jadwal)
    try {
      const j = resolveJadwal(jadwal, slug, "instagram"); // "berikutnya" = slot kosong berikutnya dari jadwal brand
      if (j.note) notes.push(j.note);
      sched = parseIgSchedule(j.value);
    } catch (e) {
      problems.push(e.message);
    }

  const video = path.join(p.resultDir, opt("file") ?? `${name}.mp4`);
  if (!existsSync(p.resultDir)) problems.push(`folder hasil belum ada: ${path.relative(ROOT, p.resultDir)} (render + npm run posting dulu)`);
  if (!existsSync(video)) problems.push(`video tidak ada: ${path.relative(ROOT, video)}`);
  if (!existsSync(p.caption)) problems.push(`caption.txt belum ada (npm run posting -- ${name})`);
  const raw = existsSync(p.caption) ? readFileSync(p.caption, "utf8") : "";
  const caption = raw ? instagramCaption(raw) : "";
  if (raw && !caption) problems.push("caption.txt kosong");
  if (caption.length > 2200) problems.push(`caption ${caption.length} karakter, batas Instagram 2200`);
  const dropped = (raw.match(/#[\p{L}\p{N}_]+/gu) ?? []).length - (caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).length;
  if (dropped > 0) notes.push(`${dropped} tagar dibuang (batas Instagram ${MAX_TAGS} tagar; caption.txt tetap utuh)`);
  const cover = existsSync(p.thumbnail) ? p.thumbnail : null;
  if (!cover) problems.push(`thumbnail.jpg tidak ada: Reels wajib bersampul khusus (npm run posting -- ${name})`);
  else {
    const [tw, th] = run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "default=nw=1:nk=1", cover]).trim().split("\n").map(Number);
    if (!(tw > 0 && th > 0)) problems.push("thumbnail.jpg tidak terbaca sebagai gambar");
    else if (Math.abs(tw / th - 9 / 16) > 0.02) notes.push(`sampul ${tw}x${th} (bukan 9:16): grid profil memotongnya`);
  }
  let info = null;
  if (existsSync(video)) {
    const [w, h, d] = run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "default=nw=1:nk=1", video]).trim().split("\n").map(Number);
    info = { w, h, dur: d, mb: statSync(video).size / 1048576 };
    if (!(d > 0)) problems.push("durasi video tidak terbaca");
    else if (d < 3) problems.push(`video ${d.toFixed(1)} dtk; Reels minimal 3 detik`);
    else if (d > 15 * 60) problems.push(`video ${Math.round(d / 60)} menit; Reels maksimal 15 menit`);
    if (info.mb > 1024) notes.push(`video ${Math.round(info.mb)} MB (besar; unggah bisa lama)`);
    if (w && h && Math.abs(w / h - 9 / 16) > 0.02) notes.push(`video ${w}x${h} (bukan 9:16): tetap diunggah, tampil dengan bilah di Reels`);
  }
  const labelOpt = opt("label-ai");
  const autoAI = usesAI(p.dir);
  if (autoAI && !(labelOpt && /^(tidak|no|false|0)$/i.test(labelOpt)))
    problems.push("proyek memakai gambar/video AI: label \"AI info\" Instagram tidak bisa dipasang otomatis. Unggah manual dan nyalakan labelnya, atau --label-ai=tidak bila kliping AI-nya jelas tidak tampak nyata");

  const st = statusOf(slug);
  if (st.status === "belum login") problems.push(`brand ${slug} belum punya login Instagram: npm run instagram -- login ${slug} --cookies=<file>`);
  else if (st.status !== "login" && st.status !== "segera kedaluwarsa") problems.push(`login Instagram brand ${slug} ${st.status}: login ulang dengan cookies baru`);
  else if (st.status === "segera kedaluwarsa") notes.push(`sesi login ${slug} berakhir ±${st.sisaHari} hari lagi`);
  if (icfg.akun && st.akun && icfg.akun.toLowerCase() !== st.akun.toLowerCase())
    problems.push(`profil brand ${slug} mengharapkan akun ${icfg.akun}, tetapi login tersimpan = ${st.akun}`);

  const recPath = path.join(p.dir, "instagram.json");
  const rec = readJson(recPath, { unggahan: [] });
  const vsha = existsSync(video) ? sha(video) : null;
  const done = rec.unggahan.find((u) => u.ok && !u.latihan && u.sha256 === vsha);
  if (done && !flag("ulang") && !flag("latihan"))
    problems.push(`video ini sudah diunggah ${done.at.slice(0, 16).replace("T", " ")} UTC ke ${done.akun ?? slug}${done.url ? ` (${done.url})` : ""} (pakai --ulang bila memang ingin unggah lagi)`);
  const queued = readQueue().antrean.find((q) => q.nama === name && q.status === "menunggu");
  if (queued && !flag("dari-antrean") && !flag("latihan") && !flag("ulang"))
    problems.push(`video ini sudah ada di antrean (${queued.jadwalLokal} WIB, id ${queued.id}); batalkan dulu: npm run instagram -- antrean --batal=${queued.id}`);
  if (!flag("cek") && !libReady()) problems.push("instagrapi belum terpasang: jalankan ulang /content-creator:setup");
  const feed = flag("tanpa-feed") ? false : icfg.feed !== false;

  log(`Instagram Reels · ${name}`);
  log(`  akun      : brand ${slug}${st.akun ? ` (${st.akun})` : ""} · ${st.status}`);
  log(`  video     : ${path.relative(ROOT, video)}${info ? ` · ${info.w}x${info.h} · ${info.dur.toFixed(1)} dtk · ${info.mb.toFixed(1)} MB` : ""}`);
  log(`  sampul    : ${cover ? "thumbnail.jpg" : "-"}`);
  log(`  tayang    : ${sched ? `antrean lokal ${sched.local} WIB (penjadwal ${existsSync(PLIST) ? "terpasang" : "BELUM terpasang"})` : now ? "sekarang" : "?"} · ${feed ? "tampil di grid profil" : "hanya tab Reels"}`);
  log(`  caption   : ${caption.split("\n")[0].slice(0, 90)}${caption.length > 90 ? " …" : ""} (${caption.length} karakter)`);
  for (const n of notes) log(`  catatan   : ${n}`);
  if (problems.length) {
    for (const x of problems) log(`  MASALAH   : ${x}`);
    const e = new Error(`${problems.length} hal perlu dibereskan sebelum unggah Instagram${quietLog ? `: ${problems.join("; ")}` : ""}`);
    e.problems = problems;
    throw e;
  }
  return { name, p, slug, icfg, sched, video, caption, cover, feed, recPath, rec, vsha, st };
};

const upload = async (c, { fromQueue = null } = {}) => {
  needLib();
  const job = {
    dir: accDir(c.slug),
    video: c.video,
    caption: c.caption,
    cover: c.cover,
    feed: c.feed,
    latihan: flag("latihan"),
    akunDiharapkan: c.icfg.akun ?? null,
  };
  mkdirSync(c.p.work, { recursive: true });
  const jobFile = path.join(c.p.work, "instagram-job.json");
  writeFileSync(jobFile, JSON.stringify(job, null, 2));
  const t0 = Date.now();
  const { status, res, err } = await helper(["upload", jobFile]);
  rmSync(jobFile, { force: true });
  const entry = {
    at: new Date().toISOString(),
    ok: !!res?.ok,
    latihan: job.latihan || undefined,
    brand: c.slug,
    akun: res?.akun ?? c.st.akun ?? null,
    file: path.basename(c.video),
    sha256: c.vsha,
    tayang: fromQueue ? { antrean: fromQueue.id, jadwalWIB: fromQueue.jadwalLokal } : "sekarang",
    feed: c.feed,
    ...(res?.url ? { url: res.url, mediaId: res.mediaId } : {}),
    detik: Math.round((Date.now() - t0) / 1000),
    ...(res?.ok ? {} : { alasan: res?.alasan ?? "unggah", pesan: res?.pesan ?? err.split("\n").at(-1) ?? null }),
  };
  const rec = readJson(c.recPath, { unggahan: [] }); // baca ulang: antrean bisa menulis di sela waktu
  rec.unggahan.push(entry);
  writeFileSync(c.recPath, JSON.stringify(rec, null, 2) + "\n");
  if (status === 0 && res?.ok) {
    if (job.latihan) console.log(`\nLatihan selesai: sesi ${entry.akun} berlaku dan berkas lolos cek, TIDAK diunggah.`);
    else console.log(`\nTerunggah di Instagram ${entry.akun}${entry.url ? `: ${entry.url}` : ""}. Tercatat di ${path.relative(ROOT, c.recPath)}.`);
    return entry;
  }
  if (["login", "tantangan"].includes(entry.alasan)) markRejected(c.slug, entry.alasan);
  const e = new Error(`Unggah Instagram gagal: ${WHY(c.slug, res)}`);
  e.entry = entry;
  throw e;
};

// ===== antrean jadwal =====
const runQueue = async () => {
  const q = readQueue();
  const now = Date.now();
  let changed = false;
  for (const it of q.antrean.filter((x) => x.status === "menunggu" && Date.parse(x.jadwalUTC) <= now)) {
    if (now - Date.parse(it.jadwalUTC) > LATE_MAX_MIN * 60e3) {
      Object.assign(it, { status: "terlewat", at: new Date().toISOString(), pesan: `terlambat > ${LATE_MAX_MIN} menit (Mac mati/tidur?); jadwalkan ulang` });
      changed = true;
    }
  }
  if (changed) writeQueue(q);
  const due = q.antrean.filter((x) => x.status === "menunggu" && Date.parse(x.jadwalUTC) <= now).sort((a, b) => a.jadwalUTC.localeCompare(b.jadwalUTC))[0];
  if (!due) return console.log(`[${new Date().toISOString()}] antrean: tidak ada yang jatuh tempo`);
  // tandai dulu supaya putaran launchd berikutnya tidak mengunggah dua kali
  Object.assign(due, { status: "mengunggah", mulai: new Date().toISOString() });
  writeQueue(q);
  console.log(`[${new Date().toISOString()}] antrean: mengunggah ${due.nama} (jadwal ${due.jadwalLokal} WIB)`);
  args.length = 0;
  args.push(due.nama, "--sekarang", "--dari-antrean", ...(due.opsi ?? []));
  let out;
  try {
    const c = prepare(due.nama, { quietLog: false });
    const entry = await upload(c, { fromQueue: due });
    out = { status: entry.latihan ? "latihan" : "terunggah", url: entry.url ?? null };
  } catch (e) {
    out = { status: "gagal", pesan: e.message };
    console.error(e.message);
  }
  const q2 = readQueue();
  const it = q2.antrean.find((x) => x.id === due.id);
  if (it) Object.assign(it, out, { at: new Date().toISOString() });
  writeQueue(q2);
};

const showQueue = () => {
  const q = readQueue();
  const batal = opt("batal");
  if (batal) {
    const it = q.antrean.find((x) => x.id === batal && x.status === "menunggu");
    if (!it) throw new Error(`antrean id ${batal} tidak ada / tidak lagi menunggu`);
    it.status = "dibatalkan";
    it.at = new Date().toISOString();
    writeQueue(q);
    return console.log(`Dibatalkan: ${it.nama} (${it.jadwalLokal} WIB)`);
  }
  const list = q.antrean.filter((x) => x.status === "menunggu" || Date.now() - Date.parse(x.at ?? x.dibuat) < 3 * 864e5);
  console.log(`Antrean Instagram (${QUEUE}) · penjadwal ${existsSync(PLIST) ? "terpasang" : "BELUM terpasang (npm run instagram -- penjadwal pasang)"}\n`);
  for (const x of list.sort((a, b) => a.jadwalUTC.localeCompare(b.jadwalUTC)))
    console.log(`  ${x.jadwalLokal}  ${x.status.padEnd(11)} ${x.brand.padEnd(14)} ${x.nama}  [${x.id}]${x.url ? ` ${x.url}` : ""}${x.pesan ? ` · ${x.pesan.slice(0, 120)}` : ""}`);
  if (!list.length) console.log("  (kosong)");
};

// ===== penjadwal launchd (macOS) =====
const scheduler = (sub) => {
  if (process.platform !== "darwin") throw new Error("penjadwal otomatis baru tersedia untuk macOS (launchd). Di OS lain jalankan `npm run instagram -- antrean --jalankan` lewat cron tiap 5 menit.");
  const uid = process.getuid();
  if (sub === "status" || !sub) {
    const on = existsSync(PLIST);
    const loaded = on && spawnSync("launchctl", ["print", `gui/${uid}/${LABEL}`], { stdio: "ignore" }).status === 0;
    return console.log(`Penjadwal Instagram: ${on ? (loaded ? "terpasang & aktif" : "terpasang, belum dimuat") : "belum terpasang"} (${PLIST})\nLog: ${path.join(BASE, "penjadwal.log")}`);
  }
  if (sub === "lepas") {
    spawnSync("launchctl", ["bootout", `gui/${uid}/${LABEL}`], { stdio: "ignore" });
    rmSync(PLIST, { force: true });
    return console.log("Penjadwal Instagram dilepas. Antrean tetap tersimpan; tidak ada yang diunggah otomatis sampai dipasang lagi.");
  }
  if (sub !== "pasang") throw new Error("pakai: npm run instagram -- penjadwal pasang | lepas | status");
  mkdirSync(BASE, { recursive: true, mode: 0o700 });
  mkdirSync(path.dirname(PLIST), { recursive: true });
  const x = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const log = path.join(BASE, "penjadwal.log");
  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array>
    <string>${x(process.execPath)}</string>
    <string>${x(path.join(ENGINE, "scripts", "instagram.mjs"))}</string>
    <string>antrean</string><string>--jalankan</string>
  </array>
  <key>WorkingDirectory</key><string>${x(ENGINE)}</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${x([path.dirname(process.execPath), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"].join(":"))}</string></dict>
  <key>StartInterval</key><integer>300</integer>
  <key>RunAtLoad</key><false/>
  <key>StandardOutPath</key><string>${x(log)}</string>
  <key>StandardErrorPath</key><string>${x(log)}</string>
</dict></plist>
`;
  writeFileSync(PLIST, plist);
  spawnSync("launchctl", ["bootout", `gui/${uid}/${LABEL}`], { stdio: "ignore" });
  const r = spawnSync("launchctl", ["bootstrap", `gui/${uid}`, PLIST], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`launchctl bootstrap gagal: ${(r.stderr || "").trim()}`);
  console.log(`Penjadwal Instagram terpasang: antrean diperiksa tiap 5 menit selama Mac menyala.\n  agen: ${PLIST}\n  log : ${log}\nLepas kapan saja: npm run instagram -- penjadwal lepas`);
};

const main = async () => {
  const cmd = args.find((a) => !a.startsWith("--"));
  if (!cmd || cmd === "status") {
    const st = instagramStatus();
    if (flag("periksa"))
      for (const b of st.brands.filter((x) => x.status !== "belum login")) {
        const { res } = await helper(["cek", "--dir", accDir(b.brand)], { silent: true });
        b.server = res?.ok ? `sesi berlaku (${res.akun})` : `DITOLAK: ${res?.alasan ?? "?"}`;
        if (!res?.ok && ["login", "tantangan"].includes(res?.alasan)) markRejected(b.brand, res.alasan), (b.status = "perlu login ulang");
      }
    if (flag("json")) return console.log(JSON.stringify(st, null, 2));
    console.log(`Instagram (instagrapi ${st.lib ? "terpasang" : "BELUM terpasang: jalankan ulang /content-creator:setup"}; login di ${st.base}; penjadwal ${st.penjadwal ? "terpasang" : "belum"})\n`);
    for (const b of st.brands)
      console.log(`  ${b.brand.padEnd(16)} ${b.status}${b.akun ? ` · ${b.akun}` : ""}${b.sisaHari !== null && b.sisaHari !== undefined ? ` · sesi ±${b.sisaHari} hari lagi` : ""}${b.server ? ` · ${b.server}` : ""}`);
    if (!st.brands.length) console.log("  (belum ada brand)");
    console.log(`\nLogin: npm run instagram -- login <brand> --cookies=<cookies.txt dari Chrome yang login instagram.com>`);
    return;
  }
  if (cmd === "login" || cmd === "logout") {
    const slug = args.filter((a) => !a.startsWith("--"))[1];
    if (!slugOk(slug)) throw new Error(`Sebutkan brand: npm run instagram -- ${cmd} <brand> (slug huruf kecil, mis. tokosaya)`);
    if (cmd === "logout") {
      rmSync(accDir(slug), { recursive: true, force: true });
      return console.log(`Login Instagram brand ${slug} dihapus dari komputer ini.`);
    }
    needLib();
    const ck = opt("cookies");
    if (!ck) throw new Error("Login Instagram lewat cookies: --cookies=<file cookies.txt> (ekspor dari Chrome yang sedang login instagram.com, mis. ekstensi \"Get cookies.txt LOCALLY\")");
    if (!existsSync(home(ck))) throw new Error(`File cookies tidak ditemukan: ${ck}`);
    if (!existsSync(path.join(DIRS.brands, slug, "profile.json"))) console.log(`Catatan: Brands/${slug}/profile.json belum ada; login tetap disimpan untuk slug "${slug}".`);
    mkdirSync(accDir(slug), { recursive: true, mode: 0o700 });
    console.log(`Mengimpor sesi Instagram untuk brand ${slug} (isinya tidak ditampilkan) ...`);
    const { status, res } = await helper(["login", "--dir", accDir(slug), "--cookies", home(ck)]);
    if (status !== 0 || !res?.ok) throw new Error(`Login Instagram ${slug} belum berhasil: ${WHY(slug, res)}`);
    const want = brandProfile(slug)?.instagram?.akun;
    console.log(`\nLogin Instagram brand ${slug} tersimpan (${res.akun})${res.sesiBerakhir ? `, sesi berlaku sampai ${res.sesiBerakhir.slice(0, 10)}` : ""}.`);
    if (want && want.toLowerCase() !== res.akun.toLowerCase()) console.log(`PERINGATAN: profil brand mengharapkan ${want}, cookie ini milik ${res.akun}.`);
    console.log(`Hapus file ${ck} bila tidak dipakai lagi (berisi sesi login Anda). Jangan logout dari browser itu: sesi ikut mati.`);
    return;
  }
  if (cmd === "antrean") return flag("jalankan") ? runQueue() : showQueue();
  if (cmd === "penjadwal") return scheduler(args.filter((a) => !a.startsWith("--"))[1]);

  // ===== unggah / jadwalkan satu video =====
  const c = prepare(cmd);
  if (flag("cek")) return console.log("\nCek lolos (tanpa jaringan). Unggah: jalankan tanpa --cek.");
  if (c.sched && !flag("latihan")) {
    const q = readQueue();
    const it = {
      id: randomUUID().slice(0, 8),
      nama: c.name,
      brand: c.slug,
      jadwalUTC: c.sched.utc,
      jadwalLokal: c.sched.local,
      opsi: [flag("tanpa-feed") && "--tanpa-feed", opt("file") && `--file=${opt("file")}`, opt("akun") && `--akun=${opt("akun")}`, opt("label-ai") && `--label-ai=${opt("label-ai")}`, flag("ulang") && "--ulang"].filter(Boolean),
      status: "menunggu",
      dibuat: new Date().toISOString(),
    };
    q.antrean.push(it);
    writeQueue(q);
    console.log(`\nMasuk antrean: ${c.name} → Instagram ${c.st.akun ?? c.slug} pada ${c.sched.local} WIB [id ${it.id}].`);
    if (!existsSync(PLIST)) console.log("PERHATIAN: penjadwal belum terpasang, jadi antrean TIDAK akan jalan sendiri: npm run instagram -- penjadwal pasang");
    return;
  }
  await upload(c);
};

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain)
  main().catch((e) => {
    console.error(`\n${e.message}`);
    process.exit(1);
  });

export { fmtLocal };
