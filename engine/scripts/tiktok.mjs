// Unggah hasil video yang SUDAH DISETUJUI pengguna ke TikTok, ke akun milik brand video itu (Result/<brand>/<nama>/).
// Lewat tiktok-uploader (robot browser, TIDAK RESMI: bisa rusak bila TikTok mengubah tampilan web; akun bisa dibatasi).
//
//   npm run tiktok -- status [--json]                  status login TikTok tiap brand
//   npm run tiktok -- login <brand> [--cookies=<file>]  PENGGUNA login sendiri di jendela browser (QR dari aplikasi
//                                                       TikTok paling mudah); cadangan: impor cookies.txt (format
//                                                       Netscape) yang diekspor pengguna dari Chrome
//   npm run tiktok -- logout <brand>                   hapus login tersimpan brand itu
//   npm run tiktok -- <nama> --sekarang | --jadwal="YYYY-MM-DD HH:MM" | --jadwal=berikutnya   (jam WIB; 20 menit - 10
//        hari ke depan; "berikutnya" = slot kosong berikutnya dari jadwal brand, lihat scripts/jadwal.mjs)
//        [--privat] (hanya saya, untuk akun uji)  [--file=<nama>.16x9.mp4]  [--label-ai=ya|tidak] (bawaan: ya bila
//        proyek memakai aset AI Higgsfield)  [--latihan] (isi formulir, tanpa klik Post)  [--cek] (periksa saja, tanpa
//        browser)  [--jendela] (browser terlihat; bawaan: tersembunyi/headless)  [--ulang] (unggah lagi walau sudah
//        pernah)  [--akun=<brand>]
//        CAPTCHA tidak pernah ditembus: browser tersembunyi berhenti (ulangi dengan --jendela), browser berjendela
//        menunggu pengguna menyelesaikannya sendiri (5 menit).
//
// Login tersimpan per brand di ~/.config/content-creator/tiktok/<brand>/ (profil browser, di luar repo & workspace;
// tidak pernah dicetak, tidak ikut `npm run brand -- pack`). Riwayat unggah: Projects/<nama>/tiktok.json.
// Pengaturan per brand (opsional) di Brands/<slug>/profile.json → "tiktok": {"comment": true, "duet": true,
// "stitch": true, "akun": "@handle", "batasHarian": 10} ("akun" = pengaman: unggah dibatalkan bila browser login sebagai
// akun lain; "batasHarian" = paling banyak unggahan robot per brand per 24 jam, 0 = tanpa batas, untuk mengurangi
// risiko akun dibatasi TikTok karena pola unggah otomatis).
// Bagian bersama ketiga platform: core/upload.mjs.
import { existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { holdSlot, offsetOf, recentUploads, resolveJadwal } from "./core/jadwal.mjs";
import * as U from "./core/upload.mjs";
import { cli, DIRS, P, ROOT, brandProfile, resolveName } from "./lib.mjs";

const { pos, opt, flag } = cli();
const PF = U.platform({
  name: "tiktok",
  envVar: "CC_TIKTOK_DIR",
  helperFile: "tiktok_upload.py",
  libImport: "tiktok_uploader",
  libName: "tiktok-uploader",
  stdin: "inherit", // login & CAPTCHA berjendela bisa meminta Enter di terminal
  skip: (l) => /cookie|sessionid/i.test(l) || !l.trim(),
});
const BATAS_HARIAN = 10; // bawaan unggahan robot per brand per 24 jam (profile.json → tiktok.batasHarian)
const statusOf = (slug) => U.sessionStatus(slug, PF.account(slug));

/** Status semua brand (dipakai juga oleh npm run akun). */
export const tiktokStatus = () => ({ lib: PF.libReady(), base: PF.BASE, brands: PF.brands().map(statusOf) });

/** Jadwal "YYYY-MM-DD HH:MM" (jam lokal brand, bawaan WIB) -> Date UTC, dibulatkan ke 5 menit berikutnya
 *  (TikTok hanya menerima kelipatan 5 menit). */
export const parseSchedule = (s, now = Date.now(), offsetMin = offsetOf("tiktok")) =>
  U.parseLocalSchedule(s, {
    now,
    offsetMin,
    minMin: 20,
    maxDays: 10,
    round5: true,
    close: "TikTok minimal 20 menit dari sekarang (beri jeda ±25 menit)",
    far: "TikTok maksimal 10 hari ke depan",
  });

/** Batas tagar caption TikTok (tagar ke-6 dst. dibuang; caption.txt untuk platform lain tetap utuh). */
export const TIKTOK_MAX_TAGS = 5;

/** Caption TikTok dari caption.txt (tagar dipisah spasi: diketik per kata oleh tiktok_upload.py). */
export const tiktokCaption = (txt, maxTags = TIKTOK_MAX_TAGS) => U.cleanCaption(txt, maxTags);

const showStatus = () => {
  const st = tiktokStatus();
  if (flag("json")) return console.log(JSON.stringify(st, null, 2));
  console.log(`TikTok (tiktok-uploader ${st.lib ? "terpasang" : "BELUM terpasang: jalankan ulang /content-creator:setup"}; login di ${st.base})\n`);
  for (const b of st.brands)
    console.log(`  ${b.brand.padEnd(16)} ${b.status}${b.akun ? ` · ${b.akun}` : ""}${b.sisaHari !== null && b.sisaHari !== undefined ? ` · sesi ±${b.sisaHari} hari lagi` : ""}`);
  if (!st.brands.length) console.log("  (belum ada brand)");
  console.log(`\nLogin: npm run tiktok -- login <brand>   (Anda sendiri yang login di jendela browser)`);
};

const loginOut = async (cmd) => {
  const slug = pos[1];
  if (!U.slugOk(slug)) throw new Error(`Sebutkan brand: npm run tiktok -- ${cmd} <brand> (slug huruf kecil, mis. tokosaya)`);
  if (cmd === "logout") {
    rmSync(PF.accDir(slug), { recursive: true, force: true });
    return console.log(`Login TikTok brand ${slug} dihapus dari komputer ini.`);
  }
  PF.needLib();
  if (!existsSync(path.join(DIRS.brands, slug, "profile.json")) && slug !== "umum")
    console.log(`Catatan: Brands/${slug}/profile.json belum ada; login tetap disimpan untuk slug "${slug}".`);
  mkdirSync(PF.accDir(slug), { recursive: true, mode: 0o700 });
  const ck = opt("cookies");
  if (ck && !existsSync(U.home(ck))) throw new Error(`File cookies tidak ditemukan: ${ck}`);
  console.log(ck ? `Mengimpor cookie TikTok untuk brand ${slug} (isinya tidak ditampilkan) ...` : `Membuka jendela login TikTok untuk brand ${slug} ...`);
  const { status, res, err } = await PF.helper(["login", "--dir", PF.accDir(slug), ...(ck ? ["--cookies", U.home(ck)] : [])]);
  if (status !== 0 || !res?.ok) throw new Error(`Login TikTok ${slug} belum berhasil${err ? `: ${err.split("\n").at(-1)}` : ""}`);
  console.log(`\nLogin TikTok brand ${slug} tersimpan${res.akun ? ` (${res.akun})` : ""}${res.sesiBerakhir ? `, sesi berlaku sampai ${res.sesiBerakhir.slice(0, 10)}` : ""}.`);
  if (ck) console.log(`Hapus file ${ck} sekarang bila tidak dipakai lagi (berisi sesi login Anda).`);
};

const upload = async (cmd) => {
  const name = resolveName(cmd);
  const p = P(name);
  const slug = opt("akun") ?? p.brand;
  const prof = brandProfile(slug) ?? {};
  const tcfg = { comment: true, duet: true, stitch: true, batasHarian: BATAS_HARIAN, ...(prof.tiktok ?? {}) };
  const problems = [];
  const notes = [];
  const now = flag("sekarang");
  const sched = U.pickTime({ now, jadwal: opt("jadwal"), resolve: (v) => resolveJadwal(v, slug, "tiktok"), parse: (v) => parseSchedule(v), problems, notes });

  const video = path.join(p.resultDir, opt("file") ?? `${name}.mp4`);
  const raw = U.checkFiles(p, name, video, problems);
  const caption = existsSync(p.caption) ? tiktokCaption(raw) : "";
  if (existsSync(p.caption) && !caption) problems.push("caption.txt kosong");
  if (caption.length > 4000) problems.push(`caption ${caption.length} karakter, batas TikTok 4000`);
  else if (caption.length > 2200) notes.push(`caption ${caption.length} karakter (panjang; TikTok lama membatasi 2200)`);
  // video TikTok wajib bersampul khusus (thumbnail.jpg dari paket posting), tidak pernah sampul frame bawaan TikTok
  const cover = existsSync(p.thumbnail) ? p.thumbnail : null;
  if (!cover) problems.push(`thumbnail.jpg tidak ada: video TikTok wajib bersampul khusus (npm run posting -- ${name})`);
  else {
    const [tw, th] = U.probeImage(cover);
    if (!(tw > 0 && th > 0)) problems.push("thumbnail.jpg tidak terbaca sebagai gambar");
  }

  const info = U.probeVideo(video);
  if (info) {
    const { w, h, dur: d } = info;
    if (!(d > 0)) problems.push("durasi video tidak terbaca");
    if (d > 60 * 60) problems.push(`video ${Math.round(d / 60)} menit; TikTok web maksimal 60 menit`);
    if (info.mb > 4096) problems.push(`video ${Math.round(info.mb)} MB; batas TikTok 4 GB`);
    if (w && h && Math.abs(w / h - 9 / 16) > 0.02) notes.push(`video ${w}x${h} (bukan 9:16): tetap diunggah, tampil dengan bilah hitam di TikTok`);
  }

  const labelOpt = opt("label-ai");
  const autoAI = U.usesAI(p.dir);
  const labelAI = labelOpt ? U.YES.test(labelOpt) : autoAI;
  if (autoAI && labelOpt && !labelAI) notes.push("proyek memakai aset AI tetapi label AI dimatikan (--label-ai=tidak): pastikan klipnya tidak tampak nyata");

  const st = statusOf(slug);
  if (st.status === "belum login") problems.push(`brand ${slug} belum punya login TikTok: pengguna menjalankan npm run tiktok -- login ${slug}`);
  else if (st.status === "kedaluwarsa" || st.status === "perlu login ulang") problems.push(`login TikTok brand ${slug} ${st.status}: npm run tiktok -- login ${slug}`);
  else if (st.status === "segera kedaluwarsa") notes.push(`sesi login ${slug} berakhir ±${st.sisaHari} hari lagi`);
  if (tcfg.akun && st.akun && tcfg.akun.toLowerCase() !== st.akun.toLowerCase())
    problems.push(`profil brand ${slug} mengharapkan akun ${tcfg.akun}, tetapi login tersimpan = ${st.akun}`);

  const { recPath, vsha } = U.uploadRecord({ p, file: "tiktok.json", video, slug, flag, problems });
  const recent = recentUploads(slug, "tiktok");
  if (tcfg.batasHarian > 0 && recent >= tcfg.batasHarian && !flag("latihan"))
    problems.push(`brand ${slug} sudah ${recent} unggahan robot TikTok dalam 24 jam (batas ${tcfg.batasHarian}): tunda dulu agar akun tidak dibatasi TikTok, atau naikkan "tiktok": {"batasHarian": N} di Brands/${slug}/profile.json bila pengguna memintanya`);
  if (!flag("cek") && !PF.libReady()) problems.push(PF.libMissing);

  console.log(`TikTok · ${name}`);
  console.log(`  akun      : brand ${slug}${st.akun ? ` (${st.akun})` : ""} · ${st.status} · ${recent}${tcfg.batasHarian > 0 ? `/${tcfg.batasHarian}` : ""} unggahan 24 jam terakhir`);
  console.log(U.videoLine(video, info));
  console.log(`  sampul    : ${cover ? "thumbnail.jpg" : "-"}`);
  console.log(`  tayang    : ${sched ? `jadwal ${sched.local} WIB` : now ? "sekarang" : "?"}${flag("privat") ? " · privat (hanya saya)" : " · publik"}`);
  console.log(`  label AI  : ${labelAI ? "ya" : "tidak"}${autoAI ? " (proyek memakai aset AI)" : ""}`);
  console.log(`  interaksi : komentar ${tcfg.comment ? "ya" : "tidak"} · duet ${tcfg.duet ? "ya" : "tidak"} · stitch ${tcfg.stitch ? "ya" : "tidak"}`);
  console.log(`  browser   : ${flag("jendela") ? "jendela terlihat (--jendela)" : "tersembunyi (headless); --jendela untuk melihatnya"}`);
  console.log(`  caption   : ${caption.split("\n")[0].slice(0, 90)}${caption.length > 90 ? " …" : ""} (${caption.length} karakter)`);
  U.finishCheck({ notes, problems, label: "TikTok" });
  if (flag("cek")) return console.log("\nCek lolos (tanpa membuka browser). Unggah: jalankan tanpa --cek.");

  PF.needLib();
  if (sched && !flag("latihan")) holdSlot({ platform: "tiktok", brand: slug, nama: name, utc: sched.utc });
  const posting = path.join(p.dir, "posting");
  mkdirSync(posting, { recursive: true });
  const job = {
    dir: PF.accDir(slug),
    video,
    caption,
    cover,
    jadwalUTC: sched?.utc ?? null,
    jadwalLokal: sched?.local ?? null,
    privat: flag("privat"),
    labelAI,
    latihan: flag("latihan"),
    headless: !flag("jendela"), // bawaan tersembunyi; --headless lama tetap diterima (sama dengan bawaan)
    comment: !!tcfg.comment,
    duet: !!tcfg.duet,
    stitch: !!tcfg.stitch,
    akunDiharapkan: tcfg.akun ?? null,
    screenshot: path.join(posting, "tiktok-latihan.png"),
    screenshotGagal: path.join(posting, "tiktok-gagal.png"),
  };
  const { status, res, err, detik } = await U.runJob(PF, p, "tiktok-job.json", job);
  const entry = {
    at: new Date().toISOString(),
    ok: !!res?.ok,
    latihan: job.latihan || undefined,
    brand: slug,
    akun: res?.akun ?? st.akun ?? null,
    file: path.basename(video),
    sha256: vsha,
    tayang: sched ? { jadwalWIB: sched.local, utc: sched.utc } : "sekarang",
    privat: job.privat || undefined,
    labelAI: res?.labelAI ?? false,
    sampul: res?.sampul ?? null,
    ...(res?.jadwalTerbaca ? { jadwalTerbaca: res.jadwalTerbaca } : {}), // jadwal yang dibaca ulang dari formulir TikTok
    ...(res?.interaksi ? { interaksi: res.interaksi } : {}),
    detik,
    ...(res?.tiruan ? { tiruan: res.tiruan } : {}), // selftest: isi formulir halaman tiruan
    ...U.failFields(res, err),
  };
  U.appendRecord(recPath, entry);
  if (status === 0 && res?.ok) {
    if (res?.jadwalTerbaca) console.log(`  jadwal   : ${res.jadwalTerbaca} (dibaca ulang dari formulir TikTok)`);
    if (res?.interaksi) console.log(`  interaksi: ${Object.entries(res.interaksi).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
    if (job.latihan) return console.log(`\nLatihan selesai: formulir terisi${entry.labelAI ? " + label AI tercentang" : ""}, TIDAK diposting. Tangkapan: ${path.relative(ROOT, job.screenshot)}`);
    return console.log(`\n${sched ? `Terjadwal tayang ${sched.local} WIB` : "Terunggah"} di TikTok ${entry.akun ?? slug}${entry.labelAI ? " (berlabel konten AI)" : ""}. Tercatat di ${path.relative(ROOT, recPath)}.`);
  }
  const gagal = `${path.relative(ROOT, job.screenshotGagal)} + ${path.relative(ROOT, job.screenshotGagal.replace(/\.png$/, ".html"))}`;
  const why = {
    login: `login TikTok brand ${slug} tidak berlaku lagi: pengguna menjalankan npm run tiktok -- login ${slug}`,
    akun: `browser login sebagai akun lain (${res?.pesan ?? ""}); login ulang dengan akun yang benar`,
    sampul: `sampul khusus (thumbnail.jpg) tidak bisa dipasang (${res?.pesan ?? "?"}), jadi video TIDAK diunggah: video tanpa sampul khusus tidak boleh tayang. Lihat ${gagal}; coba lagi, atau unggah manual dengan sampul itu`,
    captcha: res?.headless === false
      ? `TikTok meminta CAPTCHA dan tidak diselesaikan di jendela (${res?.pesan ?? "?"}), jadi video TIDAK diunggah. Ulangi perintah yang sama dengan --jendela dan selesaikan CAPTCHA-nya sendiri`
      : `TikTok meminta CAPTCHA (verifikasi manusia). Browser tersembunyi tidak bisa menampilkannya, jadi video TIDAK diunggah. Ulangi perintah yang sama dengan --jendela, lalu pengguna menyelesaikan CAPTCHA sendiri di jendela yang terbuka`,
    jadwal: `jadwal tidak bisa dipasang di formulir TikTok (${res?.pesan ?? "?"}), jadi video TIDAK diunggah (tidak pernah tayang langsung). Diagnostik pemilih jadwal: ${path.relative(ROOT, path.join(path.dirname(job.screenshotGagal), "tiktok-jadwal-gagal.html"))} + ${path.relative(ROOT, job.screenshotGagal)}; tampilan TikTok kemungkinan berubah: perbaiki set_schedule di tiktok_unggah/jadwal.py, uji dengan --latihan, lalu ulangi`,
    labelAI: "label konten AI tidak bisa dicentang otomatis, jadi video TIDAK diunggah. Unggah manual lewat aplikasi/web TikTok dan nyalakan label AI",
  }[entry.alasan] ?? `${entry.pesan ?? "gagal"}. Bisa karena tampilan TikTok berubah, CAPTCHA, atau jaringan; lihat ${gagal} (HTML halaman tanpa skrip, untuk memperbaiki selector di tiktok_unggah/)`;
  throw new Error(`Unggah TikTok gagal: ${why}`);
};

const main = async () => {
  const cmd = pos[0];
  if (!cmd || cmd === "status") return showStatus();
  if (cmd === "login" || cmd === "logout") return loginOut(cmd);
  return upload(cmd);
};

U.mainIf(import.meta.url, main);
