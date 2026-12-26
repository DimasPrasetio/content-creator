// Server peta tiruan untuk selftest (tanpa jaringan): Nominatim, OSRM, dan ubin OpenFreeMap. Alamatnya dicetak di baris pertama stdout.
// Semua ubin = air penuh, rute = garis lurus antar titik, jadi warna di frame bisa dihitung pasti.
import { createServer } from "node:http";

const isi = (no, b) => Buffer.concat([Buffer.from([(no << 3) | 2, b.length]), b]);
const persegi = Buffer.from([9, 0, 0, 26, 0x80, 0x40, 0, 0, 0x80, 0x40, 0xff, 0x3f, 0, 15]); // MoveTo 0,0 · 3 garis sepanjang 4096 · tutup
const AIR = isi(3, Buffer.concat([Buffer.from([0x78, 2]), isi(1, Buffer.from("water")), isi(2, Buffer.concat([Buffer.from([0x18, 3]), isi(4, persegi)])), Buffer.from([0x28, 0x80, 0x20])]));
const kotak = { type: "Polygon", coordinates: [[[106.9, -6.3], [107.1, -6.3], [107.1, -6.1], [106.9, -6.1], [106.9, -6.3]]] };
const tempat = (n, relasi) => ({ osm_type: relasi ? "relation" : "way", osm_id: n, name: relasi ? "Kota Uji" : "Tugu Uji", display_name: relasi ? "Kota Uji, Indonesia" : "Tugu Uji, Jalan Uji, Kota Uji", category: "place", type: "uji",
  lat: "-6.2", lon: "106.9", boundingbox: ["-6.3", "-6.1", "106.9", "107.1"], ...(relasi ? { geojson: kotak } : {}) });

const s = createServer((q, r) => {
  const u = new URL(q.url, "http://x"), jalur = u.pathname, kirim = (j) => { r.setHeader("content-type", "application/json"); r.end(JSON.stringify(j)); };
  if (!/^content-creator-peta\//.test(q.headers["user-agent"] ?? "")) { r.statusCode = 403; return r.end("User-Agent wajib"); }
  if (jalur === "/search") return kirim(u.searchParams.get("q") === "kosong" ? [] : [tempat(1), tempat(2, true)]);
  if (jalur === "/lookup") { const [j, ...n] = u.searchParams.get("osm_ids"); return kirim([tempat(+n.join(""), j === "R")]); }
  if (jalur === "/planet") return kirim({ tiles: [`http://${q.headers.host}/ubin/{z}/{x}/{y}.pbf`] });
  if (jalur.startsWith("/ubin/")) return r.end(AIR);
  if (jalur.startsWith("/routed-")) return kirim({ code: "Ok", routes: [{ distance: 22000, duration: 1800, geometry: { coordinates: jalur.split("/").at(-1).split(";").map((k) => k.split(",").map(Number)) } }] });
  r.statusCode = 404; r.end();
});
s.listen(0, "127.0.0.1", () => console.log(`http://127.0.0.1:${s.address().port}`));
