// Uji unit peta: proyeksi, bingkai, jalur kamera, ubin yang diunduh, penyederhanaan garis, dan kredit caption.
import { test } from "node:test";
import assert from "node:assert/strict";
import { jarakKm, PJ, rapikan, ringkas, ringkasBentuk, rute, sisipKredit } from "../scripts/core/osm.mjs";

const W = 540, H = 960, dekat = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const cam = (lon, lat, zoom, miring = 0, putar = 0) => { const [x, y] = PJ.kePeta(lon, lat); return { x, y, zoom, miring, putar }; };

test("proyeksi bolak-balik dan pusat kamera di tengah layar", () => {
  const [lon, lat] = PJ.keBumi(...PJ.kePeta(106.827, -6.175));
  dekat(lon, 106.827); dekat(lat, -6.175);
  for (const k of [cam(106.8, -6.2, 12), cam(106.8, -6.2, 15, 55, -30)]) { const [x, y] = PJ.layar(k, W, H, k.x, k.y); dekat(x, W / 2, 1e-3); dekat(y, H / 2, 1e-3); }
});
test("pas: seluruh kotak masuk bingkai dan di atas subtitle", () => {
  for (const k of [[106.8, -6.95, 107.7, -6.1], [95, -11, 141, 6], [107.6, -6.95, 107.61, -6.8]]) {
    const c = { ...PJ.pas(k, W, H), miring: 0, putar: 0 };
    for (const [a, b] of [[k[0], k[1]], [k[2], k[3]]]) { const [x, y] = PJ.layar(c, W, H, ...PJ.kePeta(a, b)); assert.ok(x > 60 && x < W - 60 && y > 200 && y < 650, `${x},${y}`); }
  }
});
test("jadwal: kamera tepat di perhentian pada waktunya, tanpa lompatan", () => {
  const a = cam(106.827, -6.175, 15), b = cam(107.62, -6.9, 14, 50), f = PJ.jadwal([a, b], [0, 5], W);
  dekat(f(5).x, b.x, 1e-9); dekat(f(5).miring, 50, 1e-6);
  for (let t = 0; t < 7; t += 1 / 30) { const p = f(t), q = f(t + 1 / 30); assert.ok(Math.abs(q.zoom - p.zoom) < 0.6, `zoom lompat di ${t}`); assert.ok(Math.hypot(...[q.x - p.x, q.y - p.y]) * 512 * 2 ** p.zoom < H, `geser lompat di ${t}`); }
});
test("ubinJalur mencakup semua ubin yang terlihat di setiap frame", () => {
  const k = [cam(106.827, -6.175, 15, 55, -20), cam(107.62, -6.9, 15.5, 45, 30)], ada = new Set(PJ.ubinJalur(k, W, H));
  for (const lama of [undefined, [0, 1.3]]) { const f = PJ.jadwal(k, [0, 6], W, lama); for (let t = 0; t < 12; t += 1 / 30) for (const u of PJ.ubinTampak(f(t), W, H, new Set(), 0)) assert.ok(ada.has(u), `${u} hilang di detik ${t.toFixed(2)}`); }
});
test("ringkas: titik segaris dibuang, belokan tetap; bentuk selalu cincin tertutup", () => {
  assert.equal(ringkas([[0, 0], [0.5, 0], [1, 0], [1, 1]]).length, 3);
  const r = ringkasBentuk({ type: "MultiPolygon", coordinates: [[[[0, 0], [1, 0], [2, 0], [2, 2], [0, 2], [0, 0]]], [[[5, 5], [5.0001, 5], [5, 5.0001], [5, 5]]]] });
  assert.equal(r.bentuk.coordinates.length, 1);
  assert.deepEqual(r.bentuk.coordinates[0][0][0], r.bentuk.coordinates[0][0].at(-1));
});
test("rute udara: melengkung, ujungnya tepat, jarak garis lurus bumi", async () => {
  const a = { lon: 106.65, lat: -6.12 }, b = { lon: 115.17, lat: -8.75 }, r = await rute([a, b], "udara");
  dekat(r.titik[0][0], a.lon); dekat(r.titik.at(-1)[1], b.lat); assert.equal(r.menit, null);
  assert.ok(r.km > 960 && r.km < 1010 && Math.abs(r.km - jarakKm(a, b)) < 1e-9);
});
test("rapikan: kotak Nominatim (s,u,b,t) menjadi barat, selatan, timur, utara", () => {
  const h = rapikan({ osm_type: "relation", osm_id: 9, name: "K", display_name: "K, I", lat: "-6", lon: "107", boundingbox: ["-7", "-5", "106", "108"] });
  assert.equal(h.osm, "R9"); assert.deepEqual(h.kotak, [106, -7, 108, -5]);
});
test("kredit caption: sebelum hashtag, sekali saja, hanya bila ada peta", () => {
  const m = { peta: { u: {} }, rute: { a: { mode: "mobil" } } }, c = sisipKredit("Hook\n\nIsi\n\n#a #b", m);
  assert.ok(c.indexOf("openstreetmap.org/copyright") < c.indexOf("#a") && c.startsWith("Hook") && c.includes("fixthemap"));
  assert.equal(sisipKredit(c, m), c);
  assert.equal(sisipKredit("Hook", null), "Hook");
  assert.ok(!sisipKredit("Hook", { peta: {}, rute: { a: { mode: "udara" } } }).includes("fixthemap"));
});
