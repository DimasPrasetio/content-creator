// Jadwal posting PER BRAND per platform (TikTok, Instagram, YouTube). Tiap brand boleh punya jadwal berbeda; brand tanpa jadwal
// = bawaan "unggah langsung" (agent menawarkan --sekarang, bukan jam jadwal).
//
//   npm run jadwal -- [<brand>] [--platform=tiktok|instagram|youtube] [--json]   jadwal tiap brand + slot kosong berikutnya
//
// Jadwal ditulis di Brands/<slug>/profile.json, di dalam kunci platformnya:
//   "tiktok":    { "akun": "@handle", "jadwal": { "slot": ["07:00", "10:45", "14:30", "18:15", "22:00"] } }
//   "instagram": { "akun": "@handle", "jadwal": { "slot": ["19:00"] } }
//   "youtube":   { "akun": "@handle", "jadwal": { "slot": ["17:00"] } }
// (boleh juga ringkas: "jadwal": ["07:00", "19:00"]). Jam = WIB (utcOffsetMin di config). Banyak slot = video per hari.
//
// Unggah ke slot berikutnya: `npm run tiktok|instagram|youtube -- <nama> --jadwal=berikutnya`. Slot berikutnya = slot jadwal
// brand yang pertama SETELAH jadwal terakhir brand itu yang sudah terpasang (celah yang terlewat tidak diisi ulang),
// minimal beberapa menit dari sekarang. Slot terisi dibaca dari Projects/*/tiktok.json (TikTok), Projects/*/youtube.json
// (YouTube, jadwal bawaan publishAt) dan antrean lokal Instagram, ditambah "pesanan" sementara supaya dua unggahan beruntun tidak berebut slot yang sama.
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PLATFORMS, scheduleStatus } from "./core/jadwal.mjs";
import { DIRS, cli } from "./lib.mjs";

export * from "./core/jadwal.mjs";

const main = () => {
  const { pos, opt, flag } = cli();
  const only = pos[0];
  const platform = opt("platform");
  if (platform && !PLATFORMS.includes(platform)) throw new Error(`--platform harus ${PLATFORMS.join(" / ")}`);
  if (only && !existsSync(path.join(DIRS.brands, only, "profile.json"))) throw new Error(`brand "${only}" tidak ada di Brands/`);
  const rows = scheduleStatus({ only, platform });
  if (flag("json")) return console.log(JSON.stringify(rows, null, 2));
  if (!rows.length) return console.log("Belum ada brand yang memakai TikTok/Instagram/YouTube (kunci \"tiktok\"/\"instagram\"/\"youtube\" di profile.json).");
  console.log("Jadwal posting per brand (jam WIB). Tanpa jadwal = tawarkan unggah langsung (--sekarang).\n");
  for (const r of rows) {
    console.log(`${r.brand} · ${r.platform}${r.akun ? ` ${r.akun}` : ""}`);
    if (r.error) console.log(`  MASALAH   : ${r.error}`);
    console.log(`  jadwal    : ${r.slot ? `${r.slot.join(" · ")} (${r.slot.length} video/hari)` : "belum ada → bawaan: unggah langsung"}`);
    if (r.berikutnya) console.log(`  berikutnya: ${r.berikutnya} (--jadwal=berikutnya)`);
    if (r.terjadwal.length) console.log(`  terisi    : ${r.terjadwal.join(", ")}`);
    console.log("");
  }
};

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain)
  try {
    main();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
