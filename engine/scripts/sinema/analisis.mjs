// Mesin Sinema tahap 1 (tanpa biaya): analisis film (--analyze) dan lembar kontak satu rentang (--sheet).
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readJson } from "../lib.mjs";
import { py, rel, say, toSec } from "./alat.mjs";

export const analisis = (K) => {
  const { spec, W, PD, film, AN, opt, L: { warn } } = K;
  say("Analisis film (tanpa biaya)");
  console.log("  " + py(["analyze", "--film", film, "--out", W, "--step", String(opt("step") ?? 5), "--sheets", path.join(PD, "kontak")]));
  const a = readJson(AN);
  if (a.hdr) warn("film HDR: warna bisa pucat (ffmpeg di sini tanpa zscale); pakai versi SDR bila ada");
  for (const k of ["dialog", "aksi"]) {
    console.log(`\n  Jendela ${k} teratas:`);
    for (const w of a.windows[k]) console.log(`    ${w.jam}  skor ${w.skor}  ucapan ${w.speech}  potongan/mnt ${w.cpm}`);
  }
  console.log(`\n  Lembar kontak: ${rel(path.join(PD, "kontak"))}/ (${a.sheets.length} lembar, tiap ${a.step} dtk)`);
  const kf = path.join(PD, "konteks.md");
  if (!existsSync(kf))
    writeFileSync(kf, `# Konteks film: ${spec.film.judul}${spec.film.tahun ? ` (${spec.film.tahun})` : ""}\n\n## Sinopsis singkat (sumber)\n\n## Tokoh (nama · peran · ciri visual)\n\n## Konflik inti\n\n## Kandidat momen (waktu film)\n- Konfrontasi (dialog, babak 1):\n- Aksi / puncak (babak 2):\n- Momen lucu / twist / haru (narasi 3):\n- Ikonik / kemenangan (montase):\n\n## Nada narasi (genre ${spec.film.genre ?? "-"})\n`);
  console.log(`  Isi ${rel(kf)} (riset sinopsis + lembar kontak), lalu tulis "kandidat" di sinema.json dan jalankan --transkrip`);
};

export const lembarKontak = (K) => {
  const { PD, film, active, opt } = K;
  const m = opt("sheet").match(/^([\d:.]+)-([\d:.]+?)(?::(\d*\.?\d+))?$/);
  if (!m) throw new Error("Format: --sheet=<dari>-<sampai>[:langkah], mis. --sheet=1:02:10-1:02:40:1 atau --sheet=3730-3760");
  // "1:02:10-1:02:40:1": langkah = bagian terakhir bila ada 4+ bagian di sisi kanan
  let [a, b, step] = [toSec(m[1]), m[2], m[3]];
  const bp = b.split(":");
  if (!step && bp.length > 3) step = bp.pop();
  b = toSec(bp.join(":"));
  step = Number(step ?? 1);
  const times = [];
  for (let t = a; t <= b + 1e-6 && times.length < 96; t += step) times.push(t.toFixed(2));
  const ac = active();
  const out = path.join(PD, "kontak", `detail-${Math.round(a)}-${Math.round(b)}.jpg`);
  mkdirSync(path.dirname(out), { recursive: true });
  py(["sheet", "--film", film, "--times", times.join(","), "--out", out, "--crop", `${ac.w}:${ac.h}:${ac.x}:${ac.y}`]);
  console.log(rel(out));
};
