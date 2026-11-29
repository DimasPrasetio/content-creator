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
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { localTime, offsetOf, resolveJadwal } from "./core/jadwal.mjs";
import * as U from "./core/upload.mjs";
import { cli, DIRS, ENGINE, P, ROOT, brandProfile, config, readJson, resolveName } from "./lib.mjs";

const { args, pos, opt, flag } = cli();
const PF = U.platform({
  name: "instagram",
  envVar: "CC_INSTAGRAM_DIR",
  helperFile: "instagram_upload.py",
  libImport: "instagrapi",
  libName: "instagrapi",
  skip: (l) => /cookie|sessionid|authorization|bearer|token/i.test(l) || !l.trim() || /^Analyzing CLIP/.test(l),
});
const BASE = PF.BASE;
const QUEUE = path.join(BASE, "antrean.json");
const IGCFG = config().instagram ?? {};
const MAX_TAGS = IGCFG.maxTags ?? 5; // Instagram membatasi 5 tagar per postingan (sejak akhir 2025)
const LATE_MAX_MIN = IGCFG.terlambatMaksMenit ?? 120;
const LABEL = "com.content-creator.instagram";
const PLIST = path.join(os.homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
const statusOf = (slug) => U.sessionStatus(slug, PF.account(slug));

/** Status semua brand (dipakai juga oleh npm run akun). */
export const instagramStatus = () => ({ lib: PF.libReady(), base: BASE, penjadwal: existsSync(PLIST), brands: PF.brands().map(statusOf) });

/** Jadwal "YYYY-MM-DD HH:MM" (jam lokal, bawaan WIB) -> Date UTC. Antrean lokal: 5 menit - 30 hari ke depan. */
export const parseIgSchedule = (s, now = Date.now(), offsetMin = offsetOf("instagram")) =>
  U.parseLocalSchedule(s, {
    now,
    offsetMin,
    minMin: 5,
    maxDays: 30,
    close: "minimal 5 menit dari sekarang (atau pakai --sekarang)",
    far: "antrean maksimal 30 hari ke depan",
  });

/** Caption Instagram dari caption.txt: aturan rapi yang sama dengan TikTok, paling banyak MAX_TAGS tagar. */
export const instagramCaption = (txt, maxTags = MAX_TAGS) => U.cleanCaption(txt, maxTags);

const readQueue = () => readJson(QUEUE, { antrean: [] });
const writeQueue = (q) => {
  mkdirSync(BASE, { recursive: true, mode: 0o700 });
  writeFileSync(QUEUE, JSON.stringify(q, null, 2) + "\n");
};
const fmtLocal = (iso) => localTime(Date.parse(iso), offsetOf("instagram"));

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
  const sched = U.pickTime({ now, jadwal: opt("jadwal"), resolve: (j) => resolveJadwal(j, slug, "instagram"), parse: (v) => parseIgSchedule(v), problems, notes });

  const video = path.join(p.resultDir, opt("file") ?? `${name}.mp4`);
  const raw = U.checkFiles(p, name, video, problems);
  const caption = raw ? instagramCaption(raw) : "";
  if (raw && !caption) problems.push("caption.txt kosong");
  if (caption.length > 2200) problems.push(`caption ${caption.length} karakter, batas Instagram 2200`);
  const dropped = U.tagsOf(raw).length - U.tagsOf(caption).length;
  if (dropped > 0) notes.push(`${dropped} tagar dibuang (batas Instagram ${MAX_TAGS} tagar; caption.txt tetap utuh)`);
  const cover = existsSync(p.thumbnail) ? p.thumbnail : null;
  if (!cover) problems.push(`thumbnail.jpg tidak ada: Reels wajib bersampul khusus (npm run posting -- ${name})`);
  else {
    const [tw, th] = U.probeImage(cover);
    if (!(tw > 0 && th > 0)) problems.push("thumbnail.jpg tidak terbaca sebagai gambar");
    else if (Math.abs(tw / th - 9 / 16) > 0.02) notes.push(`sampul ${tw}x${th} (bukan 9:16): grid profil memotongnya`);
  }
  const info = U.probeVideo(video);
  if (info) {
    const { w, h, dur: d } = info;
    if (!(d > 0)) problems.push("durasi video tidak terbaca");
    else if (d < 3) problems.push(`video ${d.toFixed(1)} dtk; Reels minimal 3 detik`);
    else if (d > 15 * 60) problems.push(`video ${Math.round(d / 60)} menit; Reels maksimal 15 menit`);
    if (info.mb > 1024) notes.push(`video ${Math.round(info.mb)} MB (besar; unggah bisa lama)`);
    if (w && h && Math.abs(w / h - 9 / 16) > 0.02) notes.push(`video ${w}x${h} (bukan 9:16): tetap diunggah, tampil dengan bilah di Reels`);
  }
  const labelOpt = opt("label-ai");
  if (U.usesAI(p.dir) && !(labelOpt && U.NO.test(labelOpt)))
    problems.push("proyek memakai gambar/video AI: label \"AI info\" Instagram tidak bisa dipasang otomatis. Unggah manual dan nyalakan labelnya, atau --label-ai=tidak bila kliping AI-nya jelas tidak tampak nyata");

  const st = statusOf(slug);
  if (st.status === "belum login") problems.push(`brand ${slug} belum punya login Instagram: npm run instagram -- login ${slug} --cookies=<file>`);
  else if (st.status !== "login" && st.status !== "segera kedaluwarsa") problems.push(`login Instagram brand ${slug} ${st.status}: login ulang dengan cookies baru`);
  else if (st.status === "segera kedaluwarsa") notes.push(`sesi login ${slug} berakhir ±${st.sisaHari} hari lagi`);
  if (icfg.akun && st.akun && icfg.akun.toLowerCase() !== st.akun.toLowerCase())
    problems.push(`profil brand ${slug} mengharapkan akun ${icfg.akun}, tetapi login tersimpan = ${st.akun}`);

  const { recPath, rec, vsha } = U.uploadRecord({ p, file: "instagram.json", video, slug, flag, problems });
  const queued = readQueue().antrean.find((q) => q.nama === name && q.status === "menunggu");
  if (queued && !flag("dari-antrean") && !flag("latihan") && !flag("ulang"))
    problems.push(`video ini sudah ada di antrean (${queued.jadwalLokal} WIB, id ${queued.id}); batalkan dulu: npm run instagram -- antrean --batal=${queued.id}`);
  if (!flag("cek") && !PF.libReady()) problems.push(PF.libMissing);
  const feed = flag("tanpa-feed") ? false : icfg.feed !== false;

  log(`Instagram Reels · ${name}`);
  log(`  akun      : brand ${slug}${st.akun ? ` (${st.akun})` : ""} · ${st.status}`);
  log(U.videoLine(video, info));
  log(`  sampul    : ${cover ? "thumbnail.jpg" : "-"}`);
  log(`  tayang    : ${sched ? `antrean lokal ${sched.local} WIB (penjadwal ${existsSync(PLIST) ? "terpasang" : "BELUM terpasang"})` : now ? "sekarang" : "?"} · ${feed ? "tampil di grid profil" : "hanya tab Reels"}`);
  log(`  caption   : ${caption.split("\n")[0].slice(0, 90)}${caption.length > 90 ? " …" : ""} (${caption.length} karakter)`);
  U.finishCheck({ notes, problems, label: "Instagram", log, detail: quietLog });
  return { name, p, slug, icfg, sched, video, caption, cover, feed, recPath, rec, vsha, st };
};

const upload = async (c, { fromQueue = null } = {}) => {
  PF.needLib();
  const job = {
    dir: PF.accDir(c.slug),
    video: c.video,
    caption: c.caption,
    cover: c.cover,
    feed: c.feed,
    latihan: flag("latihan"),
    akunDiharapkan: c.icfg.akun ?? null,
  };
  const { status, res, err, detik } = await U.runJob(PF, c.p, "instagram-job.json", job);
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
    detik,
    ...U.failFields(res, err),
  };
  U.appendRecord(c.recPath, entry); // baca ulang: antrean bisa menulis di sela waktu
  if (status === 0 && res?.ok) {
    if (job.latihan) console.log(`\nLatihan selesai: sesi ${entry.akun} berlaku dan berkas lolos cek, TIDAK diunggah.`);
    else console.log(`\nTerunggah di Instagram ${entry.akun}${entry.url ? `: ${entry.url}` : ""}. Tercatat di ${path.relative(ROOT, c.recPath)}.`);
    return entry;
  }
  if (["login", "tantangan"].includes(entry.alasan)) PF.markRejected(c.slug, entry.alasan);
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
  const cmd = pos[0];
  if (!cmd || cmd === "status") {
    const st = instagramStatus();
    if (flag("periksa"))
      for (const b of st.brands.filter((x) => x.status !== "belum login")) {
        const { res } = await PF.helper(["cek", "--dir", PF.accDir(b.brand)], { silent: true });
        b.server = res?.ok ? `sesi berlaku (${res.akun})` : `DITOLAK: ${res?.alasan ?? "?"}`;
        if (!res?.ok && ["login", "tantangan"].includes(res?.alasan)) PF.markRejected(b.brand, res.alasan), (b.status = "perlu login ulang");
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
    const slug = pos[1];
    if (!U.slugOk(slug)) throw new Error(`Sebutkan brand: npm run instagram -- ${cmd} <brand> (slug huruf kecil, mis. tokosaya)`);
    if (cmd === "logout") {
      rmSync(PF.accDir(slug), { recursive: true, force: true });
      return console.log(`Login Instagram brand ${slug} dihapus dari komputer ini.`);
    }
    PF.needLib();
    const ck = opt("cookies");
    if (!ck) throw new Error("Login Instagram lewat cookies: --cookies=<file cookies.txt> (ekspor dari Chrome yang sedang login instagram.com, mis. ekstensi \"Get cookies.txt LOCALLY\")");
    if (!existsSync(U.home(ck))) throw new Error(`File cookies tidak ditemukan: ${ck}`);
    if (!existsSync(path.join(DIRS.brands, slug, "profile.json"))) console.log(`Catatan: Brands/${slug}/profile.json belum ada; login tetap disimpan untuk slug "${slug}".`);
    mkdirSync(PF.accDir(slug), { recursive: true, mode: 0o700 });
    console.log(`Mengimpor sesi Instagram untuk brand ${slug} (isinya tidak ditampilkan) ...`);
    const { status, res } = await PF.helper(["login", "--dir", PF.accDir(slug), "--cookies", U.home(ck)]);
    if (status !== 0 || !res?.ok) throw new Error(`Login Instagram ${slug} belum berhasil: ${WHY(slug, res)}`);
    const want = brandProfile(slug)?.instagram?.akun;
    console.log(`\nLogin Instagram brand ${slug} tersimpan (${res.akun})${res.sesiBerakhir ? `, sesi berlaku sampai ${res.sesiBerakhir.slice(0, 10)}` : ""}.`);
    if (want && want.toLowerCase() !== res.akun.toLowerCase()) console.log(`PERINGATAN: profil brand mengharapkan ${want}, cookie ini milik ${res.akun}.`);
    console.log(`Hapus file ${ck} bila tidak dipakai lagi (berisi sesi login Anda). Jangan logout dari browser itu: sesi ikut mati.`);
    return;
  }
  if (cmd === "antrean") return flag("jalankan") ? runQueue() : showQueue();
  if (cmd === "penjadwal") return scheduler(pos[1]);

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

U.mainIf(import.meta.url, main);

export { fmtLocal };
