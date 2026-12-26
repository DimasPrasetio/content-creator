// Bagian selftest: peta OpenStreetMap (v0.15) dengan server tiruan lokal: cari lokasi, unduh + cache, penolakan isi peta.json yang
// salah, lalu petaFilm() benar-benar tergambar di frame (air, rute, wilayah, kredit). Tanpa jaringan.
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DIRS, ENGINE, P, run } from "./lib.mjs";

export async function petaTest({ rows, step, npm, keep }) {
  const N = "00000000-15-selftest-peta", p = P(N), cache = path.join(DIRS.work, "peta", "uji");
  const row = (langkah, ok, catatan = "") => { rows.push({ langkah, hasil: ok ? "LULUS" : "GAGAL", detik: 0, catatan: String(catatan).slice(0, 90) }); console.log(`${ok ? "✓" : "✗"} ${langkah}${ok ? "" : `: ${catatan}`}`); };
  const bersih = () => { for (const d of [p.dir, p.work, p.resultDir, cache]) rmSync(d, { recursive: true, force: true }); };
  bersih();
  const srv = spawn(process.execPath, [path.join(ENGINE, "scripts", "stub", "peta.mjs")], { stdio: ["ignore", "pipe", "inherit"] }), lama = process.env.PETA_API_BASE;
  try {
    process.env.PETA_API_BASE = await new Promise((ok, no) => { srv.stdout.once("data", (d) => ok(String(d).trim())); srv.once("exit", () => no(new Error("server tiruan mati"))); });
    mkdirSync(p.dir, { recursive: true });
    copyFileSync(path.join(ENGINE, "selftest", "sample.md"), path.join(p.dir, "script.md"));
    npm("peta: cari lokasi", "peta", [N, "--cari=tugu"]);
    row("peta: kandidat berisi nomor OSM + alamat", /W1 .*Tugu Uji/.test(step.last) && /R2 .*\[batas\]/.test(step.last) && /Jalan Uji/.test(step.last), step.last);
    npm("peta: tanpa hasil = ditolak", "peta", [N, "--cari=kosong"], { expectFail: true });
    const f = path.join(p.dir, "peta.json"), isi = { tempat: { a: { osm: "W1" }, b: { lat: -6.2, lon: 107.1, nama: "Ujung" } }, wilayah: { kota: { osm: "R2" } }, rute: { ab: { lewat: ["a", "b"] } }, peta: { utama: { gaya: "terang", kamera: [{ ke: "ab" }] } } };
    writeFileSync(f, JSON.stringify({ ...isi, rute: { ab: { lewat: ["a", "zzz"] } } }));
    npm("peta: id tempat salah = ditolak", "peta", [N], { expectFail: true });
    writeFileSync(f, JSON.stringify(isi));
    npm("peta: unduh data", "peta", [N]);
    const man = JSON.parse(readFileSync(path.join(p.assets, "peta", "manifest.json"), "utf8"));
    row("peta: ubin, rute, dan wilayah tersimpan", man.ubin.length > 0 && man.ubin.every((k) => existsSync(path.join(p.assets, "peta", "ubin", `${k}.pbf`))) && man.rute.ab.km === 22 && man.wilayah.kota.bentuk.type === "MultiPolygon", JSON.stringify(man.rute));
    npm("peta: jalankan lagi (cache)", "peta", [N]);
    row("peta: ubin sama tidak diunduh ulang", /, 0 baru\)/.test(step.last), step.last.split("\n").at(-1));

    npm("peta: proyek film", "new", [N]);
    writeFileSync(path.join(p.html, "scenes.js"), `filmPenuh();\nconst m = petaFilm(0, "utama", { sampai: 2 });\nm.rute("ab", { t0: 0, t1: 0.5, warna: "#ff0000", tebal: 12 });\nm.wilayah("kota", { t0: SC[2].start, warna: "#000000", isi: 0.5 });\nm.pin("b", { t0: 0 });\n`);
    npm("peta: preview film (perkiraan waktu)", "html", [N, "--preview", "--draft"]);
    row("peta: tanpa galat di halaman", !/MapLibre|ubin peta|peta "|NaN|bukan angka/.test(step.last), step.last);
    const png = (n) => path.join(p.preview, "draft", `scene-0${n}.png`);
    // rute mendatar tepat di tengah bingkai: x 540, y 960 - 2 x 7% x 960 = 826 (pas() menaikkan isi; peta digambar 2x)
    const [air, garis, sorot] = [warna(png(1), 540, 1700), warna(png(1), 538, 822), warna(png(3), 540, 960)];
    row("peta: air tergambar penuh", dekat(air, [165, 210, 232]), air);
    row("peta: garis rute di tempatnya", dekat(garis, [255, 0, 0]), garis);
    row("peta: wilayah disorot", dekat(sorot, [82, 105, 116], 14), sorot);
  } catch (e) {
    row("peta: selesai tanpa galat", false, e.message);
  } finally {
    srv.kill();
    if (lama === undefined) delete process.env.PETA_API_BASE; else process.env.PETA_API_BASE = lama;
    if (!keep) bersih();
  }
}
const dekat = (a, b, beda = 8) => a.every((v, i) => Math.abs(v - b[i]) <= beda);
/** Warna rata-rata 4x4 piksel di (x, y). */
const warna = (png, x, y) => JSON.parse(run(path.join(ENGINE, ".venv", "bin", "python"), ["-I", "-c", "import sys,json;from PIL import Image;im=Image.open(sys.argv[1]).convert('RGB');x,y=int(sys.argv[2]),int(sys.argv[3]);print(json.dumps(im.crop((x,y,x+4,y+4)).resize((1,1)).getpixel((0,0))))", png, String(x), String(y)]));
