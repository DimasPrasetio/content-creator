// Unggah hasil video yang SUDAH DISETUJUI pengguna ke YouTube (Shorts bila vertikal ≤ 3 menit, selain itu video biasa),
// ke kanal milik brand video itu (Result/<brand>/<nama>/). Lewat YouTube Data API v3 RESMI (OAuth milik pengguna sendiri).
//
//   npm run youtube -- status [--periksa] [--json]             status login tiap brand (--periksa: tanya server, baca saja)
//   npm run youtube -- login <brand> [--klien=<client_secret.json>]   login OAuth di browser (pengguna sendiri)
//   npm run youtube -- logout <brand>                          hapus login tersimpan brand itu
//   npm run youtube -- <nama> --sekarang | --jadwal="YYYY-MM-DD HH:MM" | --jadwal=berikutnya   (jam WIB; 15 menit -
//        180 hari ke depan; "berikutnya" = slot kosong berikutnya dari jadwal brand, lihat scripts/jadwal.mjs)
//        [--latihan] (cek token + berkas, tanpa unggah)  [--cek] (periksa berkas saja, tanpa jaringan)  [--ulang]
//        [--judul="..."] (bawaan: kalimat pertama caption.txt, ≤ 100 karakter)  [--privasi=public|unlisted|private]
//        [--file=<nama>.mp4]  [--akun=<brand>]  [--label-ai=ya|tidak] (bawaan: otomatis "ya" bila proyek beraset AI)
//        [--tanpa-notifikasi] (pelanggan tidak diberi notifikasi)
//
// Jadwal: memakai jadwal tayang BAWAAN YouTube (status.publishAt): video diunggah sekarang sebagai "private" lalu YouTube
// sendiri yang menayangkannya pada jamnya. Mac tidak perlu menyala saat jam tayang (beda dengan antrean Instagram).
//
// Login: pengguna membuat proyek Google Cloud sendiri, mengaktifkan "YouTube Data API v3", membuat OAuth client ID jenis
// "Desktop app", mengunduh client_secret.json, lalu `npm run youtube -- login <brand> --klien=<file>`. File klien disalin
// ke ~/.config/content-creator/youtube/klien.json (izin 600) supaya brand berikutnya cukup `login <brand>`. Token per brand
// di ~/.config/content-creator/youtube/<brand>/token.json (izin 600, di luar repo & workspace; tidak pernah dicetak).
// Riwayat unggah: Projects/<nama>/youtube.json. Pengaturan per brand (opsional) di Brands/<slug>/profile.json →
// "youtube": {"akun": "@handle", "jadwal": {"slot": ["19:00"]}, "privasi": "public", "kategori": "27", "bahasa": "id"}
// ("akun" = pengaman: unggah dibatalkan bila token milik kanal lain; kategori 27 = Education, 22 = People & Blogs,
// 28 = Science & Technology, 24 = Entertainment).
// Bagian bersama ketiga platform: core/upload.mjs.
import { chmodSync, copyFileSync, existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { holdSlot, offsetOf, resolveJadwal } from "./core/jadwal.mjs";
import * as U from "./core/upload.mjs";
import { cli, DIRS, P, ROOT, brandProfile, config, readJson, resolveName } from "./lib.mjs";

const { pos, opt, flag } = cli();
const PF = U.platform({
  name: "youtube",
  envVar: "CC_YOUTUBE_DIR",
  helperFile: "youtube_upload.py",
  libImport: "googleapiclient, google_auth_oauthlib",
  libName: "pustaka Google API",
  // baris berisi token/secret disaring; alamat izin OAuth (accounts.google.com, tanpa rahasia) tetap ditampilkan supaya
  // bisa disalin bila browser tidak terbuka
  skip: (l) => !/^Alamat izin: https:\/\/accounts\.google\.com\//.test(l) && (/cookie|authorization|bearer|token|secret|ya29\./i.test(l) || !l.trim()),
});
const KLIEN = path.join(PF.BASE, "klien.json");
const YTCFG = config().youtube ?? {};
const MAX_TAGS = YTCFG.maxTags ?? 15; // > 15 tagar di deskripsi = YouTube mengabaikan SEMUA tagarnya
const PRIVACY = ["public", "unlisted", "private"];

const statusOf = (slug) => {
  const a = PF.account(slug);
  if (!a) return { brand: slug, status: "belum login" };
  return { brand: slug, akun: a.akun ?? null, kanal: a.kanal ?? null, status: a.ditolak ? "perlu login ulang" : "login", loginAt: a.loginAt };
};

/** Status semua brand (dipakai juga oleh npm run akun). */
export const youtubeStatus = () => ({ lib: PF.libReady(), base: PF.BASE, klien: existsSync(KLIEN), brands: PF.brands().map(statusOf) });

/** Jadwal "YYYY-MM-DD HH:MM" (jam lokal, bawaan WIB) -> { utc, local }. publishAt YouTube: 15 menit - 180 hari ke depan. */
export const parseYtSchedule = (s, now = Date.now(), offsetMin = offsetOf("youtube")) =>
  U.parseLocalSchedule(s, {
    now,
    offsetMin,
    minMin: 15,
    maxDays: 180,
    ms: false,
    close: "minimal 15 menit dari sekarang (waktu proses unggah; atau pakai --sekarang)",
    far: "maksimal 180 hari ke depan",
  });

/** Judul YouTube: kalimat pertama baris pertama caption (tanpa tagar), ≤ 100 karakter, tanpa < >. */
export const youtubeTitle = (caption, max = 100) => {
  const first = (String(caption).split("\n").find((l) => l.trim() && !/^#/.test(l.trim())) ?? "").replace(/#[\p{L}\p{N}_]+/gu, "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  const sent = first.match(/^.+?[.!?](?=\s|$)/u)?.[0] ?? first;
  const t = sent.length >= 20 || sent === first ? sent : first; // kalimat terlalu pendek: pakai seluruh baris
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 40 ? cut.lastIndexOf(" ") : cut.length).replace(/[,;:]$/, "")}…`;
};

/** Deskripsi YouTube dari caption.txt: aturan rapi yang sama dengan TikTok, paling banyak MAX_TAGS tagar. */
export const youtubeDescription = (txt, maxTags = MAX_TAGS) => U.cleanCaption(txt, maxTags).replace(/[<>]/g, "");

const WHY = (slug, res) => ({
  login: `token YouTube brand ${slug} tidak berlaku lagi (dicabut, atau aplikasi OAuth masih berstatus "Testing" sehingga token habis 7 hari): npm run youtube -- login ${slug}`,
  kuota: `kuota YouTube Data API habis untuk hari ini (±100 unggahan/hari per proyek Google Cloud); coba lagi besok setelah reset (tengah malam waktu Pasifik)`,
  "batas-unggah": "kanal ini sudah mencapai batas unggah harian YouTube; coba lagi besok",
  kanal: "akun Google ini belum punya kanal YouTube (buat kanalnya dulu di youtube.com), atau kanal yang dipilih saat login salah",
  izin: `YouTube menolak izin (${res?.pesan ?? ""}). Pastikan YouTube Data API v3 sudah diaktifkan di proyek Google Cloud dan login memberi izin unggah`,
  akun: `token milik kanal lain (${res?.pesan ?? ""}); login ulang dan pilih kanal yang benar`,
  klien: "client_secret.json tidak sah: unduh ulang OAuth client ID jenis \"Desktop app\" dari Google Cloud Console",
  dibatalkan: "login di browser tidak diselesaikan (ditutup / ditolak / lewat 10 menit)",
  refresh: res?.pesan,
  data: `YouTube menolak data video (${res?.pesan ?? ""}); periksa judul/deskripsi/tag`,
  jaringan: "jaringan terputus; coba lagi",
  server: "server YouTube sedang bermasalah; coba lagi beberapa menit lagi",
}[res?.alasan] ?? `${res?.pesan ?? "gagal"}`);

/** Periksa satu video; mengembalikan konteks unggah atau melempar error dengan daftar masalah. */
const prepare = (cmd) => {
  const name = resolveName(cmd);
  const p = P(name);
  const slug = opt("akun") ?? p.brand;
  const prof = brandProfile(slug) ?? {};
  const ycfg = { privasi: "public", kategori: "27", ...(prof.youtube ?? {}) };
  const problems = [];
  const notes = [];
  const now = flag("sekarang");
  const sched = U.pickTime({ now, jadwal: opt("jadwal"), resolve: (v) => resolveJadwal(v, slug, "youtube"), parse: (v) => parseYtSchedule(v), problems, notes });
  const privasi = opt("privasi") ?? ycfg.privasi;
  if (!PRIVACY.includes(privasi)) problems.push(`--privasi harus ${PRIVACY.join(" / ")}`);
  if (sched && privasi !== "public") notes.push(`terjadwal: video tayang PUBLIK pada jamnya (privasi "${privasi}" diabaikan)`);

  const video = path.join(p.resultDir, opt("file") ?? `${name}.mp4`);
  const raw = U.checkFiles(p, name, video, problems);
  const desc = raw ? youtubeDescription(raw) : "";
  if (raw && !desc) problems.push("caption.txt kosong");
  if (desc.length > 5000) problems.push(`deskripsi ${desc.length} karakter, batas YouTube 5000`);
  const allTags = U.tagsOf(raw);
  const dropped = new Set(allTags.map((t) => t.toLowerCase())).size - U.tagsOf(desc).length;
  if (dropped > 0) notes.push(`${dropped} tagar dibuang (lebih dari ${MAX_TAGS} tagar membuat YouTube mengabaikan semuanya)`);
  const judul = (opt("judul") ?? youtubeTitle(raw)).replace(/[<>]/g, "").trim();
  if (!judul) problems.push("judul kosong: isi caption.txt atau pakai --judul=\"...\"");
  else if (judul.length > 100) problems.push(`judul ${judul.length} karakter, batas YouTube 100`);
  // tag (kata kunci tersembunyi) = tagar caption tanpa "#", total ≤ 500 karakter
  const tag = [];
  for (const t of [...new Set(allTags.map((x) => x.slice(1)))]) if (tag.join(",").length + t.length + 1 <= 480) tag.push(t);

  const cover = existsSync(p.thumbnail) ? p.thumbnail : null;
  if (cover && statSync(cover).size > 2 * 1048576) notes.push("thumbnail.jpg > 2 MB: YouTube menolaknya, video tetap diunggah tanpa sampul khusus");
  const info = U.probeVideo(video);
  let short = false;
  if (info) {
    const { w, h, dur: d } = info;
    if (!(d > 0)) problems.push("durasi video tidak terbaca");
    short = h >= w && d <= 180;
    if (h >= w && d > 180) notes.push(`video vertikal ${Math.round(d)} dtk (> 3 menit): diunggah sebagai video biasa, bukan Shorts`);
    if (!short && d > 15 * 60) notes.push(`video ${Math.round(d / 60)} menit: kanal harus terverifikasi (nomor HP) untuk video > 15 menit`);
  }
  if (short && cover) notes.push("Shorts: YouTube belum mendukung sampul khusus Shorts lewat API; sampul dipasang tetapi bisa tidak tampil di feed Shorts");
  const labelOpt = opt("label-ai");
  const autoAI = U.usesAI(p.dir);
  const labelAI = labelOpt ? U.YES.test(labelOpt) : autoAI;
  if (autoAI && !labelAI) notes.push("proyek memakai gambar/video AI tetapi --label-ai=tidak: pastikan kliping AI-nya memang tidak tampak nyata");

  const st = statusOf(slug);
  if (st.status === "belum login") problems.push(`brand ${slug} belum punya login YouTube: npm run youtube -- login ${slug}${existsSync(KLIEN) ? "" : " --klien=<client_secret.json>"}`);
  else if (st.status !== "login") problems.push(`login YouTube brand ${slug} ${st.status}: npm run youtube -- login ${slug}`);
  if (ycfg.akun && st.akun && ycfg.akun.toLowerCase() !== st.akun.toLowerCase())
    problems.push(`profil brand ${slug} mengharapkan kanal ${ycfg.akun}, tetapi login tersimpan = ${st.akun}`);

  const { recPath, vsha } = U.uploadRecord({ p, file: "youtube.json", video, slug, flag, problems });
  if (!flag("cek") && !PF.libReady()) problems.push(PF.libMissing);

  console.log(`YouTube ${short ? "Shorts" : "video"} · ${name}`);
  console.log(`  kanal     : brand ${slug}${st.akun ? ` (${st.akun})` : ""} · ${st.status}`);
  console.log(U.videoLine(video, info));
  console.log(`  judul     : ${judul} (${judul.length} karakter)`);
  console.log(`  deskripsi : ${desc.split("\n")[0].slice(0, 90)}${desc.length > 90 ? " …" : ""} (${desc.length} karakter, ${tag.length} tag)`);
  console.log(`  sampul    : ${cover ? "thumbnail.jpg" : "- (YouTube memilih sendiri)"}`);
  console.log(`  tayang    : ${sched ? `terjadwal ${sched.local} WIB (jadwal bawaan YouTube; private sampai jamnya)` : now ? `sekarang · ${privasi}` : "?"}`);
  console.log(`  label AI  : ${labelAI ? "ya (konten sintetis/diubah AI)" : "tidak"} · kategori ${ycfg.kategori} · untuk anak: tidak`);
  U.finishCheck({ notes, problems, label: "YouTube" });
  return { name, p, slug, ycfg, sched, privasi, video, judul, desc, tag, cover, short, labelAI, recPath, vsha, st };
};

const upload = async (c) => {
  PF.needLib();
  const job = {
    dir: PF.accDir(c.slug),
    video: c.video,
    judul: c.judul,
    deskripsi: c.desc,
    tag: c.tag,
    kategori: c.ycfg.kategori,
    bahasa: c.ycfg.bahasa ?? "id",
    privasi: c.privasi,
    publishAt: c.sched?.utc ?? null,
    sampul: c.cover,
    short: c.short,
    labelAI: c.labelAI,
    anak: false,
    notifikasi: !flag("tanpa-notifikasi"),
    latihan: flag("latihan"),
    akunDiharapkan: c.ycfg.akun ?? null,
  };
  if (c.sched && !job.latihan) holdSlot({ platform: "youtube", brand: c.slug, nama: c.name, utc: c.sched.utc });
  const { status, res, err, detik } = await U.runJob(PF, c.p, "youtube-job.json", job);
  const entry = {
    at: new Date().toISOString(),
    ok: !!res?.ok,
    latihan: job.latihan || undefined,
    brand: c.slug,
    akun: res?.akun ?? c.st.akun ?? null,
    file: path.basename(c.video),
    sha256: c.vsha,
    judul: c.judul,
    jenis: c.short ? "shorts" : "video",
    tayang: c.sched ? { jadwalWIB: c.sched.local, utc: c.sched.utc } : "sekarang",
    privasi: c.sched ? "public (terjadwal)" : c.privasi,
    labelAI: c.labelAI,
    ...(res?.videoId ? { url: res.url, videoId: res.videoId, sampul: res.sampul ?? null } : {}),
    detik,
    ...U.failFields(res, err),
  };
  U.appendRecord(c.recPath, entry);
  if (status === 0 && res?.ok) {
    if (job.latihan) console.log(`\nLatihan selesai: token ${entry.akun} berlaku dan berkas lolos cek, TIDAK diunggah.`);
    else {
      console.log(`\nTerunggah di YouTube ${entry.akun}${entry.url ? `: ${entry.url}` : ""}${c.sched ? ` (private sampai tayang otomatis ${c.sched.local} WIB)` : ""}. Tercatat di ${path.relative(ROOT, c.recPath)}.`);
      if (res.sampul === false) console.log(`Catatan: sampul khusus tidak terpasang (${res.sampulPesan ?? "ditolak"}); verifikasi kanal (nomor HP) di youtube.com/verify untuk mengaktifkan sampul khusus.`);
    }
    return entry;
  }
  if (entry.alasan === "login") PF.markRejected(c.slug, entry.alasan);
  const e = new Error(`Unggah YouTube gagal: ${WHY(c.slug, res)}`);
  e.entry = entry;
  throw e;
};

const main = async () => {
  const cmd = pos[0];
  if (!cmd || cmd === "status") {
    const st = youtubeStatus();
    if (flag("periksa"))
      for (const b of st.brands.filter((x) => x.status !== "belum login")) {
        const { res } = await PF.helper(["cek", "--dir", PF.accDir(b.brand)], { silent: true });
        b.server = res?.ok ? `token berlaku (${res.kanal} ${res.akun})` : `DITOLAK: ${res?.alasan ?? "?"}`;
        if (!res?.ok && res?.alasan === "login") PF.markRejected(b.brand, res.alasan), (b.status = "perlu login ulang");
      }
    if (flag("json")) return console.log(JSON.stringify(st, null, 2));
    console.log(`YouTube (Google API ${st.lib ? "terpasang" : "BELUM terpasang: jalankan ulang /content-creator:setup"}; OAuth client ${st.klien ? "tersimpan" : "belum ada"}; login di ${st.base})\n`);
    for (const b of st.brands) console.log(`  ${b.brand.padEnd(16)} ${b.status}${b.akun ? ` · ${b.akun}` : ""}${b.server ? ` · ${b.server}` : ""}`);
    if (!st.brands.length) console.log("  (belum ada brand)");
    console.log(`\nLogin: npm run youtube -- login <brand>${st.klien ? "" : " --klien=<client_secret.json dari Google Cloud Console, OAuth client jenis Desktop app>"}`);
    return;
  }
  if (cmd === "login" || cmd === "logout") {
    const slug = pos[1];
    if (!U.slugOk(slug)) throw new Error(`Sebutkan brand: npm run youtube -- ${cmd} <brand> (slug huruf kecil, mis. tokosaya)`);
    if (cmd === "logout") {
      rmSync(PF.accDir(slug), { recursive: true, force: true });
      return console.log(`Login YouTube brand ${slug} dihapus dari komputer ini (izin aplikasi tetap ada di myaccount.google.com/permissions sampai Anda mencabutnya).`);
    }
    PF.needLib();
    const k = opt("klien");
    if (k) {
      if (!existsSync(U.home(k))) throw new Error(`File client_secret tidak ditemukan: ${k}`);
      const j = readJson(U.home(k), null);
      if (!j?.installed?.client_id) throw new Error("File itu bukan OAuth client jenis \"Desktop app\" (kunci \"installed\" tidak ada). Di Google Cloud Console → Credentials → Create OAuth client ID → Desktop app, lalu unduh JSON-nya.");
      mkdirSync(PF.BASE, { recursive: true, mode: 0o700 });
      copyFileSync(U.home(k), KLIEN);
      chmodSync(KLIEN, 0o600);
    } else if (!existsSync(KLIEN))
      throw new Error("Belum ada OAuth client: --klien=<client_secret.json> (Google Cloud Console → aktifkan YouTube Data API v3 → Credentials → OAuth client ID jenis Desktop app → unduh JSON)");
    if (!existsSync(path.join(DIRS.brands, slug, "profile.json"))) console.log(`Catatan: Brands/${slug}/profile.json belum ada; login tetap disimpan untuk slug "${slug}".`);
    mkdirSync(PF.accDir(slug), { recursive: true, mode: 0o700 });
    const { status, res } = await PF.helper(["login", "--dir", PF.accDir(slug), "--klien", KLIEN]);
    if (status !== 0 || !res?.ok) throw new Error(`Login YouTube ${slug} belum berhasil: ${WHY(slug, res)}`);
    const want = brandProfile(slug)?.youtube?.akun;
    console.log(`\nLogin YouTube brand ${slug} tersimpan: kanal ${res.kanal} (${res.akun}).`);
    if (want && want.toLowerCase() !== res.akun.toLowerCase()) console.log(`PERINGATAN: profil brand mengharapkan ${want}, login ini milik ${res.akun}.`);
    if (k) console.log(`OAuth client disalin ke ${KLIEN}; brand berikutnya cukup: npm run youtube -- login <brand>`);
    console.log("Ingat: bila OAuth consent screen masih \"Testing\", token habis tiap 7 hari. Ubah ke \"In production\" di Google Cloud Console supaya login awet.");
    return;
  }

  // ===== unggah / jadwalkan satu video =====
  const c = prepare(cmd);
  if (flag("cek")) return console.log("\nCek lolos (tanpa jaringan). Unggah: jalankan tanpa --cek.");
  await upload(c);
};

U.mainIf(import.meta.url, main);
