// Uji unit bagian murni modul edit/ (alat dasar, scene per kalimat, rujukan kata, kamera pembicara, grading).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buatLog, clamp, fr, median } from "../scripts/edit/dasar.mjs";
import { adegan, babKalimat, LEAD } from "../scripts/edit/waktu.mjs";
import { cariKata, kalimatVO, tampilanPembicara } from "../scripts/edit/validasi.mjs";
import { buildChain } from "../scripts/edit/grading.mjs";

test("dasar: fr, clamp, median", () => {
  assert.equal(fr(1), 30);
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
  assert.equal(median([3, 1, 2], (x) => x, 0), 2);
  assert.equal(median([], (x) => x, 9), 9);
});

test("buatLog: menghitung error & peringatan", (t) => {
  t.mock.method(console, "log", () => {});
  const L = buatLog();
  L.err("a");
  L.warn("b");
  L.warn("c");
  assert.equal(L.errors, 1);
  assert.equal(L.warns, 2);
});

test("adegan: scene mulai dari akhir kata sebelumnya atau LEAD sebelum kata pertama", () => {
  const sc = adegan([{ s: "a", words: [{ s: 1, e: 1.5 }] }, { s: "b", words: [{ s: 3, e: 4 }] }, { s: "c", words: [{ s: 4.05, e: 5 }] }]);
  assert.deepEqual(sc.map((x) => [x.start, x.end]), [[0, 1.5], [3 - LEAD, 4], [4, 5]]);
});

test("babKalimat: bab di kalimat terbuang pindah ke kalimat terpakai berikutnya", () => {
  const s1 = { chapter: "Intro" }, s2 = {}, s3 = { chapter: "Inti" };
  const m = babKalimat([s1, s2, s3], [{ s: s2 }, { s: s3 }]);
  assert.equal(m.get(s2), "Intro");
  assert.equal(m.get(s3), "Inti");
  assert.equal(m.has(s1), false);
});

test("cariKata: awalan, kemunculan ke-n, sebagian kata (> 3 huruf)", () => {
  const norm = (w) => w.toLowerCase();
  const words = [{ w: "Halo" }, { w: "dunia" }, { w: "halo" }];
  assert.equal(cariKata(words, { word: "halo", n: 2 }, norm), words[2]);
  assert.equal(cariKata(words, "dun", norm), words[1]);
  assert.equal(cariKata(words, "unia", norm), words[1]);
  assert.equal(cariKata(words, "xyz", norm), undefined);
});

test("tampilanPembicara: cam, kursi, box, kursi hilang, bawaan", () => {
  const o = { plan: {}, MC: false, AUD: 0, seatsOf: () => [{}, {}] };
  assert.deepEqual(tampilanPembicara({ id: "A", cam: 2 }, o), { cam: 1, spk: "A" });
  assert.deepEqual(tampilanPembicara({ id: "B", seat: 2 }, o), { cam: 0, seat: 1, spk: "B" });
  assert.deepEqual(tampilanPembicara({ id: "C", box: [0, 0, 0.5, 1] }, o), { cam: 0, box: [0, 0, 0.5, 1], spk: "C" });
  assert.deepEqual(tampilanPembicara({ id: "D", seat: 3 }, o), { cam: null, spk: "D", kursiHilang: { cam: 0, seat: 2 } });
  assert.deepEqual(tampilanPembicara({ id: "E" }, o), { cam: null, spk: "E" });
});

test("kalimatVO: scene voice over → kalimat; keputusan lama dipertahankan bila teks sama", () => {
  const VT = { scenes: [{ text: "Halo dunia", startFrame: 30, durationFrames: 60, words: [{ w: "Halo", f: 0, e: 15 }] }] };
  const old = [{ id: "v1", text: "Halo dunia", intent: "sapa", zoom: "penuh", objects: [{ type: "big" }] }];
  const { sentences, voWords } = kalimatVO(VT, old, { LAYAR: false, SCR: 0 });
  assert.deepEqual(sentences[0], { id: "v1", src: 0, t: [1, 3], text: "Halo dunia", keep: true, intent: "sapa", mode: "aroll", zoom: "penuh", objects: [{ type: "big" }], why: "" });
  assert.deepEqual(voWords.get("v1"), [{ w: "Halo", s: 1, e: 1.5 }]);
  const beda = kalimatVO(VT, [{ ...old[0], text: "Lain" }], { LAYAR: true, SCR: 2 }).sentences[0];
  assert.deepEqual([beda.src, beda.intent, beda.objects, beda.zoom], [2, "sapa", [], undefined]);
});

test("buildChain: kurva + saturasi, white balance & vignette opsional", () => {
  const q = { src: [0.1, 0.5, 0.9], out: [0.05, 0.5, 0.95], sat: 1.1 };
  assert.equal(buildChain(q), "curves=all='0.000/0.000 0.100/0.050 0.500/0.500 0.900/0.950 1.000/1.000',eq=saturation=1.100");
  const full = buildChain({ ...q, wb: [1.02, 0.98], vig: 0.3 });
  assert.match(full, /colorchannelmixer=rr=1\.020:bb=0\.980/);
  assert.match(full, /vignette=angle=0\.300$/);
});
