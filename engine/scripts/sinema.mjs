// Mode film (style Sinema): raw film -> video "cinema story" 9:16 (footage persegi, subtitle dialog kata per kata,
// 3 narasi pencerita diucapkan, babak aksi cepat, montase di ketukan musik, flash penutup). Rincian: styles/sinema/STYLE.md.
//
//   npm run sinema -- --new --film=<file> --judul="Judul Film" [--tahun=2024] [--genre=animasi|action|fantasi|romance|drama]
//                     [--musik=<lagu>] [--srt=<subtitle film>] [--brand=feminine-allure] [--slug=...]
//                                         proyek baru: Projects/<nama>/sinema.json (+ brief.md)
//   npm run sinema -- <nama> --analyze [--step=5]
//                                         tahap 1 tanpa biaya: potongan, gerak, ucapan, jendela dialog/aksi, lembar kontak
//   npm run sinema -- <nama> --sheet=<dari>-<sampai>[:langkah]
//                                         lembar kontak rapat satu rentang (mis. --sheet=1:02:10-1:02:40:1)
//   npm run sinema -- <nama> --transkrip [--estimate | --ukur]
//                                         tahap 2: transkrip kata per kata HANYA rentang "kandidat" (ElevenLabs Scribe, kredit)
//                                         atau gratis dari film.srt. --ukur = ukur kredit 60 dtk pertama lalu simpan tarifnya
//   npm run sinema -- <nama> --storyboard [--suara-uji]
//                                         potong + preview + Projects/<nama>/sinema/storyboard.md (tanpa kredit) -> disetujui pengguna
//   npm run sinema -- <nama> --audisi --voices=A,B,C [--teks="..."]
//                                         audisi narator dengan kalimat narasi (kredit ±karakter × voice)
//   npm run sinema -- <nama> [--suara-uji] narasi (ElevenLabs; --suara-uji = suara macOS gratis untuk uji) -> potong -> audio
//                                         -> render -> Result/<brand>/<nama>/ (+ posting bila posting/caption.md ada)
// Modul sinema/ (berurutan): baru (--new) · proyek (muat proyek + area gambar) · analisis (--analyze, --sheet) · transkrip ·
// narator (+ audisi) · rencana (linimasa, musik, montase) · kartu (subtitle) · potong (video + audio) · render (props,
// preview, storyboard, render akhir, posting); alat = alat kecil (waktu, hash, token, SRT) · sinema_tools.py (analisis film).
import { writeFileSync } from "node:fs";
import path from "node:path";
import { cli, readJson } from "./lib.mjs";
import { rel, say } from "./sinema/alat.mjs";
import { analisis, lembarKontak } from "./sinema/analisis.mjs";
import { proyekBaru } from "./sinema/baru.mjs";
import { buildCards } from "./sinema/kartu.mjs";
import { narator } from "./sinema/narator.mjs";
import { potong } from "./sinema/potong.mjs";
import { muatProyek } from "./sinema/proyek.mjs";
import { rencana } from "./sinema/rencana.mjs";
import { keluaran } from "./sinema/render.mjs";
import { transkrip } from "./sinema/transkrip.mjs";

const { pos, opt, has } = cli();
// peringatan dihitung bersama oleh semua modul (L.warns dibaca storyboard & ringkasan akhir)
const L = { warns: 0, warn: (m) => (L.warns++, console.log(`  ! ${m}`)) };

// ------------------------------------------------------------------ --new
if (has("new")) {
  proyekBaru({ opt });
  process.exit(0);
}

// ------------------------------------------------------------------ proyek + tahap tanpa render
// Tiap modul membaca konteks bersama K dan menambahkan hasilnya ke K (urutan = urutan ketergantungan).
const K = { ...muatProyek({ pos, L }), opt, has, L };
if (has("analyze")) {
  analisis(K);
  process.exit(0);
}
if (opt("sheet")) {
  lembarKontak(K);
  process.exit(0);
}
if (has("transkrip")) {
  await transkrip(K);
  process.exit(0);
}
Object.assign(K, narator(K));
if (has("audisi")) process.exit(K.audisi());
Object.assign(K, rencana(K));
Object.assign(K, potong(K), keluaran(K));
const { name, spec, st, W, WORDS, UJI, narasi, plan, cut, mix, propsOf, writeCompat, remotion, previews, storyboardMd, renderAkhir, posting } = K;

// ------------------------------------------------------------------ jalankan
const storyOnly = has("storyboard");
say(storyOnly ? "Storyboard (tanpa kredit)" : "Narasi");
const narr = await narasi({ estimateOnly: storyOnly && !UJI });
if (!storyOnly) narr.forEach((n, k) => console.log(`  N${k + 1} ${n.dur.toFixed(2)} dtk "${n.text}"`));
const tl = plan(narr);
const cards = buildCards(tl, { spec, st, fw: readJson(WORDS, []) });
say("Potong film (ffmpeg, persegi + grading)");
const video = cut(tl);
let audio = null;
if (!storyOnly) {
  say("Audio (film + narasi + musik)");
  audio = mix(tl);
}
writeCompat(tl, cards, audio);
const props = propsOf(tl, cards, video, audio);
writeFileSync(path.join(W, "props.json"), JSON.stringify(props));
say("Preview");
const R = await remotion();
const board = await previews(R, props, tl, cards);
const sb = storyboardMd(tl, cards, narr, board);
console.log(`  ${rel(board)}\n  ${rel(sb)}`);
if (storyOnly) {
  console.log(`\nStoryboard siap (${tl.total.toFixed(1)} dtk, ${L.warns} peringatan). Setelah disetujui: npm run sinema -- ${name}${UJI ? " --suara-uji" : ""}`);
  process.exit(0);
}

say("Render akhir");
await renderAkhir(R, props, tl);
posting();
console.log(`\n${L.warns} peringatan.`);
