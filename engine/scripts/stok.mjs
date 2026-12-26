// Stok gratis dari internet (Pixabay: klip animasi 2D, ilustrasi vektor, footage), dicari per konteks video.
// Tidak ada pustaka lokal: agent mencari sesuai naskah, MELIHAT papan kandidat, memilih, lalu hanya yang dipilih diunduh ke proyek itu.
//
//   npm run stok -- --status                                      key & kuota (tidak pernah mencetak key)
//   npm run stok -- <nama> --cari="office worker stressed|deadline clock" [--id=s1] [--jenis=animasi|gambar|footage]
//                          [--kreator=<nama>] [--jumlah=15]       papan kandidat -> preview/stok/cari-<id>.png + .json
//   npm run stok -- <nama> --intip=12345,67890                    5 frame per klip (gerak & arti) -> preview/stok/intip.png
//   npm run stok -- <nama> [--only=id,id] [--force]               unduh + olah pilihan di stok.json
//
// Pilihan ditulis agent di Projects/<nama>/stok.json:
//   { "items": [
//       { "id": "panik",              huruf kecil-minus; hasil: assets/stok/panik.webm (gambar: .png)
//         "jenis": "animasi",         animasi | footage | gambar
//         "pixabay": 123456,          nomor aset dari papan kandidat
//         "mulai": 1.2, "durasi": 5,  potongan waktu (dtk, opsional; maks 12, kit mengulang klip pendek)
//         "kunci": "auto",            auto = hapus latar bila polos; "#00ff00" = paksa warna itu; false = biarkan utuh;
//                                     "kali" = klip berlatar putih dicampur multiply di atas latar TERANG: tanpa potongan, bayangan asli utuh
//         "bayangan": true,           bayangan lantai jadi hitam tembus pandang (jangan bila ada benda abu-abu di bagian bawah)
//         "lubang": true,             buang juga latar yang terkurung (sela lengan, jeruji); bawaan hanya untuk latar berwarna.
//                                     Untuk render 3D di latar putih; jangan untuk gambar datar berbaju putih polos
//         "use": "s1 kasir panik" } ] }
//
// Hasil: assets/stok/<id>.webm|png + manifest.json (kreator, halaman, lisensi, tanda AI, ukuran) + preview/stok/olah-<id>.png.
// Cache per hash: item yang tidak berubah tidak diunduh ulang. Dipakai kit HTML: latarStok() / klipStok() (kit-stok.js).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { cli, DIRS, ENGINE, NAME_RE, P, readJson, resolveName, ROOT } from "./lib.mjs";
import { ambil, cari, KEY_ADA, pilihBerkas, StokError } from "./core/pixabay.mjs";

const { pos, opt, flag } = cli();
const PY = path.join(ENGINE, ".venv", "bin", "python");
const OLAH = path.join(ENGINE, "scripts", "stok_olah.py");
const CACHE = path.join(DIRS.work, "stok");
const JENIS = ["animasi", "footage", "gambar"];
const VERSI = 3; // naikkan bila cara mengolah berubah (membatalkan cache)
const die = (m) => {
  console.error(`\nGAGAL ${m}`);
  process.exit(1);
};
let ke = 0;
const py = async (mode, spec, out) => {
  mkdirSync(CACHE, { recursive: true });
  const f = path.join(CACHE, `spec-${process.pid}-${ke++}.json`);
  writeFileSync(f, JSON.stringify(spec));
  try {
    return (await promisify(execFile)(PY, ["-I", OLAH, mode, f, ...(out ? [out] : [])], { maxBuffer: 1 << 24 })).stdout;
  } catch (e) {
    throw new StokError(String(e.stderr || e.message).trim().split("\n").at(-1));
  } finally {
    rmSync(f, { force: true });
  }
};
const rel = (f) => path.relative(ROOT, f);

try {
  if (flag("status")) {
    if (!KEY_ADA()) die("PIXABAY_API_KEY belum ada: ambil key gratis di https://pixabay.com/api/docs/ lalu tulis di .env.local (PIXABAY_API_KEY=...)");
    const r = await cari({ q: "office", jenis: "animasi", jumlah: 3, segar: true });
    console.log(`Pixabay siap (gratis) · sisa ${r.sisa ?? "?"} permintaan dalam menit ini`);
    process.exit(0);
  }
  const name = resolveName(pos[0]);
  if (!name || !NAME_RE.test(name)) die("sebutkan nama proyek: npm run stok -- <nama> ...");
  const p = P(name);
  if (!existsSync(p.dir)) die(`${rel(p.dir)} tidak ada`);
  const papanDir = path.join(p.preview, "stok");

  // ---------- cari ----------
  if (opt("cari")) {
    const jenis = opt("jenis") ?? "animasi";
    if (!JENIS.includes(jenis)) die(`--jenis harus salah satu: ${JENIS.join(", ")}`);
    const label = opt("id") ?? "umum";
    if (!/^[a-z0-9][a-z0-9-]*$/.test(label)) die("--id: huruf kecil, angka, minus");
    const jumlah = Math.min(40, Math.max(3, Number(opt("jumlah") ?? 15)));
    const daftar = opt("cari").split("|").map((s) => s.trim()).filter(Boolean);
    const hasil = await Promise.all(daftar.map((q) => cari({ q, jenis, jumlah: opt("kreator") ? 200 : Math.max(jumlah, 20) })));
    const lihat = new Map();
    // selang-seling antar kata kunci, supaya satu kata kunci tidak memenuhi papan
    for (let i = 0; i < 200; i++) for (const [k, h] of hasil.entries()) if (h.hits[i] && !lihat.has(h.hits[i].id)) lihat.set(h.hits[i].id, { ...h.hits[i], q: daftar[k] });
    let list = [...lihat.values()];
    if (opt("kreator")) list = list.filter((h) => h.kreator.toLowerCase() === opt("kreator").toLowerCase());
    list = list.slice(0, jumlah);
    for (const [k, h] of hasil.entries()) console.log(`  "${daftar[k]}": ${h.total} hasil`);
    if (!list.length) die("tidak ada kandidat. Pakai kata Inggris yang lebih umum (benda/aksi, bukan konsep), atau ganti ide visualnya");
    mkdirSync(papanDir, { recursive: true });
    const item = await Promise.all(list.map(async (h) => ({ file: await ambil(h.gambarKecil, path.join(CACHE, "thumb", `${h.id}.jpg`)).catch(() => ""), judul: `${h.id}  ${h.durasi ? `${h.durasi} dtk` : ""}${h.ai ? "  AI" : ""}`, ket: `${h.kreator} · ${h.tags}` })));
    const png = path.join(papanDir, `cari-${label}.png`);
    await py("papan", { item }, png);
    writeFileSync(path.join(papanDir, `cari-${label}.json`), JSON.stringify({ cari: daftar, jenis, kandidat: list.map(({ berkas, gambarKecil, ...h }) => h) }, null, 2) + "\n");
    for (const h of list) console.log(`  ${String(h.id).padEnd(9)} ${(h.durasi ? `${h.durasi}s` : `${h.w}x${h.h}`).padEnd(10)} ${h.ai ? "[AI] " : ""}${h.kreator.padEnd(18)} ${h.tags.slice(0, 80)}`);
    console.log(`\nLIHAT papannya dulu: ${rel(png)}\nKlip yang menarik: npm run stok -- ${name} --intip=<id,id>  (gerak & arti), lalu tulis pilihan di ${rel(path.join(p.dir, "stok.json"))}`);
    process.exit(0);
  }

  // ---------- intip ----------
  if (opt("intip")) {
    const ids = opt("intip").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8);
    const item = await Promise.all(ids.map(async (id) => {
      const { hits: [h] } = await cari({ id, jenis: "footage" });
      if (!h) throw new StokError(`klip ${id} tidak ditemukan`);
      return { file: await ambil(pilihBerkas(h, 640).url, path.join(CACHE, "intip", `${id}.mp4`)), judul: `${id}  ${h.durasi} dtk${h.ai ? "  AI" : ""}`, ket: `${h.kreator} · ${h.tags}` };
    }));
    mkdirSync(papanDir, { recursive: true });
    const png = path.join(papanDir, "intip.png");
    await py("intip", { item }, png);
    console.log(`LIHAT: ${rel(png)} (5 frame per klip, awal ke akhir)`);
    process.exit(0);
  }

  // ---------- unduh & olah pilihan ----------
  const spec = readJson(path.join(p.dir, "stok.json"), null);
  if (!spec) die(`${rel(path.join(p.dir, "stok.json"))} belum ada. Cari dulu: npm run stok -- ${name} --cari="..."`);
  const items = spec.items ?? [];
  const seen = new Set();
  for (const it of items) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(it.id ?? "")) die(`id "${it.id}" tidak sah (huruf kecil, angka, minus)`);
    if (seen.has(it.id)) die(`id "${it.id}" dobel`);
    seen.add(it.id);
    it.jenis ??= "animasi";
    if (!JENIS.includes(it.jenis)) die(`${it.id}: jenis harus salah satu ${JENIS.join(", ")}`);
    if (!/^\d+$/.test(String(it.pixabay ?? ""))) die(`${it.id}: "pixabay" harus nomor aset dari papan kandidat`);
    if (typeof it.kunci === "string" && it.kunci !== "auto" && it.kunci !== "kali" && !/^#[0-9a-f]{6}$/i.test(it.kunci)) die(`${it.id}: "kunci" = "auto", "kali", false, atau "#rrggbb"`);
  }
  const only = opt("only")?.split(",");
  for (const o of only ?? []) if (!seen.has(o)) die(`--only: ${o} tidak ada di stok.json`);
  const out = path.join(p.assets, "stok");
  const manF = path.join(out, "manifest.json");
  const man = readJson(manF, { items: {} });
  mkdirSync(out, { recursive: true });
  mkdirSync(papanDir, { recursive: true });
  let gagal = 0;
  const olah = async (it) => {
    const { id, use, ...isi } = it;
    const hash = createHash("sha256").update(JSON.stringify([VERSI, Object.entries(isi).sort()])).digest("hex").slice(0, 16);
    const file = `${id}.${it.jenis === "gambar" ? "png" : "webm"}`;
    if (!flag("force") && man.items[id]?.hash === hash && existsSync(path.join(out, file))) {
      console.log(`  tetap  ${id}`);
      return;
    }
    try {
      const { hits: [h] } = await cari({ id: it.pixabay, jenis: it.jenis });
      if (!h) throw new StokError(`aset ${it.pixabay} tidak ditemukan sebagai ${it.jenis}`);
      const b = pilihBerkas(h, 1920);
      const mentah = path.join(CACHE, "mentah", `${h.id}-${b.w}${it.jenis === "gambar" ? ".img" : ".mp4"}`);
      await ambil(b.url, mentah);
      const periksa = path.join(papanDir, `olah-${id}.png`);
      const r = JSON.parse(await py("olah", { jenis: it.jenis === "gambar" ? "gambar" : "video", masuk: mentah, keluar: path.join(out, file), mulai: it.mulai, durasi: it.durasi, kunci: it.kunci ?? "auto", lubang: it.lubang, bayangan: it.bayangan, rapat: it.rapat, periksa }));
      man.items[id] = { jenis: it.jenis, file, hash, ...r, sumber: "Pixabay", pixabay: h.id, kreator: h.kreator, halaman: h.halaman, lisensi: "Pixabay Content License", ai: h.ai, ...(use ? { use } : {}) };
      writeFileSync(manF, JSON.stringify(man, null, 2) + "\n");
      rmSync(mentah, { force: true }); // tidak menimbun file asli
      console.log(`  OK     ${id}  ${r.w}x${r.h}${r.durasi ? ` ${r.durasi}s` : ""}  ${r.transparan ? (r.matte ? "matte bawaan klip dipakai" : `latar ${r.latar} dihapus`) : r.kali ? "dicampur multiply (pakai di latar terang)" : `latar utuh${(it.kunci ?? "auto") === "auto" ? ` (tidak polos: ${Math.round(r.latarPolos * 100)}% tepi sewarna) -> pakai sebagai latarStok` : ""}`}${r.terpotong?.length ? `  terpotong di ${r.terpotong.join(", ")} (tempelkan ke tepi layar)` : ""}${h.ai ? "  [AI: perlu label saat posting]" : ""}  ${Math.round(statSync(path.join(out, file)).size / 1024)} KB`);
    } catch (e) {
      gagal++;
      console.log(`  GAGAL  ${id}: ${e.message}`);
    }
  };
  // 3 klip sekaligus: satu klip 1080p memakai ±1,5 GB memori
  const antre = items.filter((it) => !only || only.includes(it.id));
  await Promise.all(Array.from({ length: 3 }, async () => { while (antre.length) await olah(antre.shift()); }));
  // item yang dicabut dari stok.json tidak ikut tercatat (label AI & kredit hanya untuk yang dipakai)
  for (const k of Object.keys(man.items)) if (!seen.has(k)) { rmSync(path.join(out, man.items[k].file), { force: true }); delete man.items[k]; }
  writeFileSync(manF, JSON.stringify(man, null, 2) + "\n");
  if (gagal) die(`${gagal} aset gagal`);
  const kr = new Set(Object.values(man.items).map((m) => m.kreator));
  console.log(`\nSelesai: ${Object.keys(man.items).length} aset di ${rel(out)}. PERIKSA potongan latarnya: ${rel(papanDir)}/olah-*.png`);
  if (kr.size > 2) console.log(`  ! ${kr.size} kreator berbeda (${[...kr].join(", ")}): pastikan gaya gambarnya serasi`);
} catch (e) {
  die(e.message);
}
