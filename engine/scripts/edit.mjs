// Mesin edit footage: footage -> video sesuai JENIS footage (style edit: ngobrol, siniar, layar, kilas), kanvas
// edit.json "format" (bawaan 9:16 1080x1920; 16:9 1920x1080 untuk YouTube/video panjang, 4:5, 1:1).
//
//   npm run edit -- <nama> --new [--jenis=ngobrol|siniar|layar|kilas] --input=/path/a.mov[,b.mov] [--brand=<slug>]
//        proyek baru: footage disalin ke Projects/<nama>/assets/raw/, dibuat Projects/<nama>/edit.json
//        --jenis = jenis footage per proyek (bicara, podcast, rekaman layar, montase); bawaan = style aktif brand bila
//        style itu style edit, selain itu ngobrol. Identitas (watermark, CTA, voice) tetap dari brand.
//   npm run edit -- <nama> --analyze [--estimate]   (--estimate: hanya perkiraan menit Speech to Text, gratis)
//        normalisasi (30 fps tetap, HDR->SDR, audio 48 kHz) + transkrip per kata (ElevenLabs Scribe) + analisis wajah,
//        gerak, cahaya, noise -> Projects/<nama>/edit/konteks.md (dibaca agent) + kerangka "sentences" di edit.json
//   (agent mengisi edit.json: keputusan per kalimat -> maksud, buang/A-roll/B-roll, objek visual, alasan)
//   npm run edit -- <nama> --draft      validasi rencana -> potong + grading + audio -> preview tiap kalimat (+ cek)
//   npm run edit -- <nama>              ... + render akhir -> Result/<brand>/<nama>/<nama>.mp4 + cek edit + QA (+ posting)
//   --from=cut|sound|preview|render     mulai dari langkah tertentu (cache langkah sebelumnya dipakai)
//
// Podcast/wawancara (v0.9): --new ... --speakers=2..4 [--multicam [--audio-src=N]] -> transkrip dengan pembicara per kata
// (Scribe diarize; cadangan lokal resemblyzer), posisi tiap orang di frame (YuNet + gerak mulut), sinkron kamera dari
// suara, kamera selalu pada orang yang bicara (tahan minimal pace.minShotSec), nama pembicara (lower-third).
// Klip pendek dari video panjang: npm run clips (scripts/clips.mjs) membuat proyek edit anak dengan sources[].range.
//
// Rekaman layar & montase (v0.10), jenis dari style ("footage") atau --kind:
//   --kind=layar [--facecam=N] [--idle=cepat|buang] [--narasi=ai]   tutorial: zoom otomatis ke bagian layar yang berubah
//        (tercatat per kalimat, bisa dikoreksi "zoom"), layar diam/loading dipercepat berlabel atau dibuang, kamera wajah
//        di pojok (disinkron dari suara); --narasi=ai = layar bisu + voice over ElevenLabs (script.md -> npm run voice)
//   --kind=montase [--narasi=ai] [--music=lagu.mp3] [--duration=30]  klip dipilih otomatis (tajam, stabil, bergerak)
//        dan dipotong mengikuti ketukan musik ("montage.shots" di edit.json, bisa dikoreksi); --narasi=ai = klip ditata
//        mengikuti voice over
//   --broll=a.mp4,b.mp4 (vlog bicara + B-roll) & --music=<file> (musik latar, di-duck di bawah suara) untuk jenis apa pun
//
// Style: Styles/<slug>/style.json di workspace (hasil analisis referensi pengguna) > Engine/styles/<slug>/ (bawaan plugin).
// Brand (--brand) hanya identitas: brand pojok & kamus; rasa video dari style.
// Format edit.json & tata bahasa visual: Engine/styles/README.md.
// Modul edit/ (berurutan): baru (proyek baru) · rencana (edit.json + style) · sumber (normalisasi) · transkrip ·
// analisis (--analyze) · validasi · linimasa · musik · waktu · bingkai · grading · potong · komposisi · cek · render;
// dasar = alat bersama. edit_plan.mjs (perhitungan murni: zoom, ketukan, momen) · edit_*.py (gambar/suara, grading, podcast).
import { mkdirSync } from "node:fs";
import path from "node:path";
import { cli, P, resolveName } from "./lib.mjs";
import { analyze, estimate } from "./edit/analisis.mjs";
import { proyekBaru } from "./edit/baru.mjs";
import { buatBingkai } from "./edit/bingkai.mjs";
import { cekGaya } from "./edit/cek.mjs";
import { buatLog } from "./edit/dasar.mjs";
import { buatKalibrasi } from "./edit/grading.mjs";
import { komposisi } from "./edit/komposisi.mjs";
import { linimasa } from "./edit/linimasa.mjs";
import { musik } from "./edit/musik.mjs";
import { potong } from "./edit/potong.mjs";
import { muatRencana } from "./edit/rencana.mjs";
import { render } from "./edit/render.mjs";
import { sumber } from "./edit/sumber.mjs";
import { transkrip } from "./edit/transkrip.mjs";
import { validasi } from "./edit/validasi.mjs";
import { waktu } from "./edit/waktu.mjs";

const { pos, opt, has } = cli();
const name = resolveName(pos[0]);
const paths = P(name);
const planFile = path.join(paths.dir, "edit.json");
const edir = path.join(paths.work, "edit");
const pdir = path.join(paths.dir, "edit");
mkdirSync(edir, { recursive: true });

// ---------------------------------------------------------------- proyek baru
if (has("new")) {
  proyekBaru({ name, paths, planFile, opt, has });
  process.exit(0);
}

const R = muatRencana({ name, planFile });

// ---------------------------------------------------------------- 1. normalisasi + analisis
const src = sumber({ R, paths, edir });
const tr = transkrip(R);

if (has("analyze") && has("estimate")) {
  estimate({ ...R, paths, edir });
  process.exit(0);
}
if (has("analyze")) {
  await analyze({ ...R, ...src, ...tr, name, paths, planFile, edir, pdir, has });
  process.exit(0);
}

// ---------------------------------------------------------------- 2-8. rencana -> video
// Tiap tahap membaca konteks bersama C dan menambahkan hasilnya ke C (urutan = urutan ketergantungan).
const L = buatLog();
const C = { name, paths, planFile, edir, pdir, has, L, ...R, ...src, ...tr };
Object.assign(C, validasi(C)); // 2. validasi rencana (edit.json + voice over)
Object.assign(C, linimasa(C)); // linimasa: potongan + kata per kalimat (+ kamera podcast, layar dipercepat)
Object.assign(C, musik(C)); // montase musik: potongan mengikuti ketukan
Object.assign(C, waktu(C)); // durasi, zoom layar, scene + timing.json
Object.assign(C, buatBingkai(C)); // bingkai sebentuk kanvas mengikuti wajah / kursi
Object.assign(C, buatKalibrasi(C)); // grading terkalibrasi per footage

const from = opt("from");
const STEPS = ["cut", "sound", "preview", "render"];
C.startAt = from ? STEPS.indexOf(from) : 0;
if (from && C.startAt < 0) throw new Error(`--from=${from} tidak dikenal (${STEPS.join(", ")})`);
C.draft = has("draft");

if (L.errors) {
  console.log(`\n${L.errors} error di rencana edit; perbaiki edit.json lalu jalankan lagi.`);
  process.exit(1);
}

potong(C); // 3. potong + grading + audio bersih
Object.assign(C, komposisi(C)); // props.json + storyboard
cekGaya(C); // 4. ritme & porsi style
await render(C); // 5-7. audio SFX, preview + cek tata letak, render akhir + QA + posting
