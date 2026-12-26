// Uji unit klien Pixabay: bentuk seragam, pilihan ukuran, penyaringan key, batas host unduhan.
import { test } from "node:test";
import assert from "node:assert/strict";
import { hostSah, pilihBerkas, rapikan, samarkan } from "../scripts/core/pixabay.mjs";

const klip = { id: 7, tags: "a", user: "K", duration: 9, pageURL: "u", isAiGenerated: true,
  videos: { large: { url: "", width: 0 }, medium: { url: "m", width: 1280, height: 720, thumbnail: "tm" }, small: { url: "s", width: 960, height: 540, thumbnail: "ts" }, tiny: { url: "t", width: 640, height: 360 } } };

test("rapikan: ukuran kosong dibuang, tanda AI & kreator ikut", () => {
  const h = rapikan(klip);
  assert.deepEqual(h.berkas.map((b) => b.w), [1280, 960, 640]);
  assert.equal(h.ai, true);
  assert.equal(h.gambarKecil, "ts");
});
test("pilihBerkas: terbesar yang muat, kalau tidak ada yang terkecil", () => {
  const h = rapikan(klip);
  assert.equal(pilihBerkas(h, 1920).w, 1280);
  assert.equal(pilihBerkas(h, 700).w, 640);
  assert.equal(pilihBerkas(h, 100).w, 640);
});
test("key disamarkan dan unduhan hanya dari Pixabay", () => {
  const lama = process.env.PIXABAY_API_KEY;
  process.env.PIXABAY_API_KEY = "abc123";
  assert.equal(samarkan("url?key=abc123&q=x"), "url?key=***&q=x");
  if (lama === undefined) delete process.env.PIXABAY_API_KEY; else process.env.PIXABAY_API_KEY = lama;
  assert.equal(hostSah("https://cdn.pixabay.com/video/a.mp4"), true);
  assert.equal(hostSah("https://pixabay.com.jahat.id/a.mp4"), false);
  assert.equal(hostSah("http://cdn.pixabay.com/a.mp4"), false);
});
