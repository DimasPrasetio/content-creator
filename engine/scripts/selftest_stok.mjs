// Bagian selftest: stok Pixabay (v0.14) dengan server API tiruan lokal: cari -> papan, intip, unduh + hapus latar, cache,
// label AI, key tidak bocor, lalu kit film (latarStok/klipStok) benar-benar tampil di frame preview. Tanpa jaringan & key asli.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { copyFileSync } from "node:fs";
import { DIRS, ENGINE, P, run } from "./lib.mjs";
import { usesAI } from "./core/upload.mjs";

export async function stokTest({ rows, step, npm, keep }) {
  const N = "00000000-14-selftest-stok", p = P(N);
  const row = (langkah, ok, catatan = "") => { rows.push({ langkah, hasil: ok ? "LULUS" : "GAGAL", detik: 0, catatan: String(catatan).slice(0, 90) }); console.log(`${ok ? "✓" : "✗"} ${langkah}${ok ? "" : `: ${catatan}`}`); };
  const bersih = () => { for (const d of [p.dir, p.work, p.resultDir]) rmSync(d, { recursive: true, force: true }); };
  bersih();
  const src = path.join(DIRS.work, "_stok-sample");
  mkdirSync(src, { recursive: true });
  // tokoh = kotak merah berisi kotak putih, di latar putih: isi putih TIDAK boleh ikut terhapus
  run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=white:s=640x360:r=25:d=3", "-vf", "drawbox=220:60:200:260:red:fill,drawbox=280:140:80:80:white:fill", "-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(src, "klip.mp4")]);
  run("ffmpeg", ["-v", "error", "-y", "-i", path.join(src, "klip.mp4"), "-frames:v", "1", path.join(src, "thumb.jpg")]);
  run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=0x2060ff:s=400x400", "-frames:v", "1", path.join(src, "gambar.png")]);
  const srv = spawn(process.execPath, [path.join(ENGINE, "scripts", "stub", "pixabay.mjs"), src], { stdio: ["ignore", "pipe", "inherit"] });
  const lama = { k: process.env.PIXABAY_API_KEY, b: process.env.PIXABAY_API_BASE };
  try {
    process.env.PIXABAY_API_BASE = await new Promise((ok, no) => { srv.stdout.once("data", (d) => ok(String(d).trim())); srv.once("exit", () => no(new Error("server tiruan mati"))); });
    process.env.PIXABAY_API_KEY = "rahasia-salah";
    mkdirSync(p.dir, { recursive: true });
    copyFileSync(path.join(ENGINE, "selftest", "sample.md"), path.join(p.dir, "script.md"));
    npm("stok: key salah ditolak", "stok", ["--status"], { expectFail: true });
    row("stok: key tidak pernah tercetak", !step.last.includes("rahasia-salah") && /\*\*\*/.test(step.last), step.last.split("\n").at(-1));
    process.env.PIXABAY_API_KEY = "uji";
    npm("stok: cari -> papan kandidat", "stok", [N, "--cari=office worker|clock", "--id=s1"]);
    const kand = path.join(p.preview, "stok", "cari-s1.json");
    row("stok: kandidat unik + tanda AI", existsSync(kand) && existsSync(kand.replace(".json", ".png")) && JSON.parse(readFileSync(kand, "utf8")).kandidat.filter((k) => k.ai).length === 1 && JSON.parse(readFileSync(kand, "utf8")).kandidat.length === 4);
    npm("stok: tanpa hasil = ditolak", "stok", [N, "--cari=kosong"], { expectFail: true });
    npm("stok: intip gerak klip", "stok", [N, "--intip=11,12"]);
    const sj = path.join(p.dir, "stok.json");
    const items = [{ id: "tokoh", pixabay: 11, durasi: 2 }, { id: "langit", jenis: "gambar", pixabay: 21, kunci: false }];
    writeFileSync(sj, JSON.stringify({ items }));
    npm("stok: unduh + hapus latar", "stok", [N]);
    const man = JSON.parse(readFileSync(path.join(p.assets, "stok", "manifest.json"), "utf8")).items;
    row("stok: latar dihapus, dirapatkan ke tokoh", man.tokoh?.transparan === true && Math.abs(man.tokoh.w - 208) <= 6 && Math.abs(man.tokoh.durasi - 2) < 0.1 && man.langit?.transparan === false, JSON.stringify(man.tokoh));
    const t0 = statSync(path.join(p.assets, "stok", "tokoh.webm")).mtimeMs;
    npm("stok: jalankan lagi (cache)", "stok", [N]);
    row("stok: item sama tidak diunduh ulang", statSync(path.join(p.assets, "stok", "tokoh.webm")).mtimeMs === t0);
    row("stok: tanpa aset AI = tanpa label", usesAI(p.dir) === false);
    writeFileSync(sj, JSON.stringify({ items: [...items, { id: "robot", pixabay: 12 }] }));
    npm("stok: aset bertanda AI", "stok", [N]);
    row("stok: aset AI = label otomatis saat unggah", usesAI(p.dir) === true);

    npm("stok: proyek film", "new", [N]);
    writeFileSync(path.join(p.html, "scenes.js"), `filmPenuh();\nfor (const s of [0, 1, 2]) { latarStok(s, "langit"); klipStok(s, "tokoh", { x: 540, y: 1400, h: 780, masuk: "tanpa" }); }\n`);
    npm("stok: preview film (perkiraan waktu)", "html", [N, "--preview", "--draft"]);
    const png = ["01.png", "scene-01.png", "1.png"].map((f) => path.join(p.preview, "draft", f)).find(existsSync);
    const titik = (x, y) => [...run2(png, x, y)];
    if (!png) row("stok: frame preview ada", false, "PNG scene 1 tidak ditemukan");
    else {
      const [tepi, badan, isi] = [titik(100, 700), titik(400, 1300), titik(540, 990)];
      row("stok: latar biru penuh, badan merah, isi putih utuh", tepi[2] > 200 && tepi[0] < 80 && badan[0] > 200 && badan[1] < 80 && Math.min(...isi) > 220, JSON.stringify({ tepi, badan, isi }));
    }
  } catch (e) {
    row("stok: selesai tanpa galat", false, e.message);
  } finally {
    srv.kill();
    for (const [k, v] of [["PIXABAY_API_KEY", lama.k], ["PIXABAY_API_BASE", lama.b]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    rmSync(src, { recursive: true, force: true });
    if (!keep) bersih();
  }
}
/** Warna rata-rata 4x4 piksel di (x, y). */
const run2 = (png, x, y) => {
  const py = path.join(ENGINE, ".venv", "bin", "python");
  return JSON.parse(run(py, ["-I", "-c", "import sys,json;from PIL import Image;im=Image.open(sys.argv[1]).convert('RGB');x,y=int(sys.argv[2]),int(sys.argv[3]);print(json.dumps(im.crop((x,y,x+4,y+4)).resize((1,1)).getpixel((0,0))))", png, String(x), String(y)]));
};
