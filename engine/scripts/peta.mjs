// Peta OpenStreetMap untuk video (gratis, tanpa key): cari lokasi, batas wilayah, rute, lalu unduh ubin vektor yang dilihat kamera.
//   npm run peta -- <nama> --cari="Monas Jakarta|Kota Bandung"   kandidat lokasi (nama, alamat, koordinat, nomor OSM). Koordinat TIDAK pernah ditebak.
//   npm run peta -- <nama>                                       baca Projects/<nama>/peta.json -> assets/peta/ (ubin + manifest.json)
// peta.json:
//   { "tempat":  { "monas": { "osm": "W1159084257" }, "kantor": { "cari": "..." }, "titik": { "lat": -6.17, "lon": 106.82, "nama": "..." } },
//     "wilayah": { "bandung": { "osm": "R13290062" } },                        garis batas (disorot di peta)
//     "rute":    { "jalan": { "lewat": ["monas", "gedungsate"], "mode": "mobil" } },   mode: mobil | sepeda | jalan | udara (lengkung) | lurus
//     "peta":    { "utama": { "gaya": "brand|terang|gelap", "label": true,
//                  "kamera": [ { "ke": "bandung" }, { "ke": ["monas","gedungsate"] }, { "ke": "monas", "zoom": 15.5, "miring": 55, "putar": -20 } ] } } }
// kamera.ke = id tempat/wilayah/rute, atau daftar id (semua masuk bingkai). Tanpa zoom = dibingkai otomatis. Dipakai kit HTML: petaFilm() (kit-peta.js).
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cli, NAME_RE, P, readJson, resolveName, ROOT } from "./lib.mjs";
import { canvasOf } from "./core/format.mjs";
import { lokasi, MODE_RUTE, PetaError, PJ, ringkasBentuk, rute, unduhUbin } from "./core/osm.mjs";

const { pos, opt } = cli();
const GAYA = ["brand", "terang", "gelap"], ID = /^[a-z0-9][a-z0-9-]*$/;
const die = (m) => {
  console.error(`\nGAGAL ${m}`);
  process.exit(1);
};
const rel = (f) => path.relative(ROOT, f);
const salah = (m) => { throw new PetaError(m); };
const angka = (v, min, maks, apa) => (typeof v === "number" && v >= min && v <= maks ? v : salah(`${apa} harus angka ${min}..${maks}`));

const satuLokasi = async (jenis, id, it) => {
  const batas = jenis === "wilayah";
  if (!it.cari && !it.osm) salah(`${jenis} "${id}": isi "osm" (dari --cari) atau "cari"${batas ? "" : ', atau "lat" + "lon"'}`);
  const [h] = await lokasi({ q: it.cari, osm: it.osm, batas, jumlah: 1 });
  if (!h) salah(`${jenis} "${id}" tidak ditemukan (${it.osm ?? it.cari}): cari kata lain dengan --cari`);
  if (batas && !/Polygon$/.test(h.bentuk?.type ?? "")) salah(`wilayah "${id}" (${h.alamat}) tidak punya garis batas: pilih hasil --cari bertanda [batas]`);
  return h;
};

/** Perhentian kamera -> { x, y, zoom, miring, putar }. */
const perhentian = (k, data, w, h, di) => {
  const daftar = [k.ke].flat().filter(Boolean);
  if (!daftar.length) salah(`${di}: "ke" belum diisi`);
  const kotak = [180, 90, -180, -90], semuaTitik = [];
  for (const id of daftar) {
    const t = data.tempat[id], b = data.wilayah[id]?.kotak ?? (daftar.length === 1 ? t?.kotak : null) ?? (t && [t.lon, t.lat, t.lon, t.lat]) ?? data.rute[id]?.kotak ?? salah(`${di}: "${id}" tidak ada di tempat/wilayah/rute`);
    if (t && daftar.length === 1) semuaTitik.push(t);
    kotak[0] = Math.min(kotak[0], b[0]); kotak[1] = Math.min(kotak[1], b[1]); kotak[2] = Math.max(kotak[2], b[2]); kotak[3] = Math.max(kotak[3], b[3]);
  }
  const f = PJ.pas(kotak, w, h), [x, y] = semuaTitik.length ? PJ.kePeta(semuaTitik[0].lon, semuaTitik[0].lat) : [f.x, f.y];
  return { x, y, zoom: k.zoom != null ? angka(k.zoom, 0, 18, `${di}: zoom`) : Math.min(semuaTitik.length ? 15.5 : 16, Math.max(0.5, f.zoom)), miring: angka(k.miring ?? 0, 0, 60, `${di}: miring`), putar: angka(k.putar ?? 0, -180, 180, `${di}: putar`) };
};

try {
  const name = resolveName(pos[0]);
  if (!name || !NAME_RE.test(name)) die('sebutkan nama proyek: npm run peta -- <nama> [--cari="nama tempat"]');
  const p = P(name);
  if (!existsSync(p.dir)) die(`${rel(p.dir)} tidak ada`);

  if (opt("cari")) {
    let ada = 0;
    for (const q of opt("cari").split("|").map((s) => s.trim()).filter(Boolean)) {
      const hasil = await lokasi({ q });
      ada += hasil.length;
      console.log(`\n"${q}"${hasil.length ? "" : ": tidak ada hasil, coba nama resmi + kota"}`);
      for (const h of hasil) console.log(`  ${h.osm.padEnd(13)} ${h.nama}  (${h.jenis}${h.osm[0] === "R" ? ", [batas]" : ""})  ${h.lat.toFixed(5)}, ${h.lon.toFixed(5)}\n  ${" ".repeat(13)} ${h.alamat}`);
    }
    if (!ada) die("tidak ada lokasi yang cocok");
    console.log('\nPastikan alamatnya benar, lalu tulis nomor OSM-nya di peta.json ("osm": "W...").  Data © OpenStreetMap contributors');
    process.exit(0);
  }

  const cfgF = path.join(p.dir, "peta.json"), cfg = readJson(cfgF, null);
  if (!cfg) die(`${rel(cfgF)} belum ada atau bukan JSON (contoh isinya di awal scripts/peta.mjs)`);
  for (const k of ["tempat", "wilayah", "rute", "peta"]) for (const id of Object.keys(cfg[k] ?? {})) if (!ID.test(id)) salah(`id ${k} "${id}": huruf kecil, angka, dan tanda minus saja`);
  const semuaId = ["tempat", "wilayah", "rute"].flatMap((k) => Object.keys(cfg[k] ?? {})), kembar = semuaId.find((id, i) => semuaId.indexOf(id) !== i);
  if (kembar) salah(`id "${kembar}" dipakai dua kali`);
  if (!Object.keys(cfg.peta ?? {}).length) salah('"peta" kosong: tulis minimal satu peta dengan "kamera"');
  const { w: cw, h: ch, format } = canvasOf(name), w = cw / 2, h = ch / 2; // peta digambar setengah ukuran, kerapatan piksel 2x (huruf terbaca di HP)

  const data = { tempat: {}, wilayah: {}, rute: {} };
  for (const [id, it] of Object.entries(cfg.tempat ?? {})) {
    if (it.lat != null || it.lon != null) data.tempat[id] = { nama: it.nama ?? id, lat: angka(it.lat, -85, 85, `tempat "${id}": lat`), lon: angka(it.lon, -180, 180, `tempat "${id}": lon`) };
    else { const { nama, alamat, jenis, lat, lon, kotak, osm } = await satuLokasi("tempat", id, it); data.tempat[id] = { nama: it.nama ?? nama, alamat, jenis, lat, lon, kotak, osm }; }
    const t = data.tempat[id];
    console.log(`  tempat   ${id}: ${t.nama} (${t.lat.toFixed(5)}, ${t.lon.toFixed(5)})${t.alamat ? ` · ${t.alamat}` : ""}`);
  }
  for (const [id, it] of Object.entries(cfg.wilayah ?? {})) {
    const { nama, alamat, bentuk, osm } = await satuLokasi("wilayah", id, it), r = ringkasBentuk(bentuk);
    data.wilayah[id] = { nama: it.nama ?? nama, alamat, osm, ...r };
    console.log(`  wilayah  ${id}: ${alamat}`);
  }
  for (const [id, it] of Object.entries(cfg.rute ?? {})) {
    const mode = it.mode ?? "mobil";
    if (!MODE_RUTE.includes(mode)) salah(`rute "${id}": mode harus ${MODE_RUTE.join(", ")}`);
    if (!Array.isArray(it.lewat) || it.lewat.length < 2) salah(`rute "${id}": "lewat" berisi minimal 2 id tempat`);
    const r = await rute(it.lewat.map((k) => data.tempat[k] ?? salah(`rute "${id}": tempat "${k}" tidak ada`)), mode);
    const lon = r.titik.map((k) => k[0]), lat = r.titik.map((k) => k[1]);
    data.rute[id] = { mode, km: +r.km.toFixed(1), menit: r.menit && Math.round(r.menit), titik: r.titik.map((k) => k.map((v) => +v.toFixed(6))), kotak: [Math.min(...lon), Math.min(...lat), Math.max(...lon), Math.max(...lat)] };
    console.log(`  rute     ${id}: ${r.km.toFixed(1)} km${r.menit ? `, ±${Math.round(r.menit)} menit tanpa macet` : ""} (${mode})`);
  }

  const peta = {}, perlu = new Set();
  for (const [id, it] of Object.entries(cfg.peta)) {
    if (!GAYA.includes(it.gaya ?? "brand")) salah(`peta "${id}": gaya harus ${GAYA.join(", ")}`);
    if (!Array.isArray(it.kamera) || !it.kamera.length) salah(`peta "${id}": "kamera" kosong`);
    const kamera = it.kamera.map((k, i) => perhentian(k, data, w, h, `peta "${id}" kamera ${i + 1}`)), ubin = PJ.ubinJalur(kamera, w, h);
    ubin.forEach((u) => perlu.add(u));
    peta[id] = { gaya: it.gaya ?? "brand", label: it.label !== false, kamera };
    console.log(`  peta     ${id}: ${kamera.length} perhentian (zoom ${kamera.map((k) => k.zoom.toFixed(1)).join(" → ")}), ${ubin.length} ubin`);
  }
  const daftar = [...perlu].sort(), { berkas, kosong, byte, baru } = await unduhUbin(daftar, (n) => n % 200 === 0 && console.log(`           ${n} ubin diunduh ...`));
  const out = path.join(p.assets, "peta"), hampa = new Set(kosong);
  rmSync(path.join(out, "ubin"), { recursive: true, force: true });
  for (const k of daftar) if (!hampa.has(k)) { const f = path.join(out, "ubin", `${k}.pbf`); mkdirSync(path.dirname(f), { recursive: true }); copyFileSync(berkas(k), f); }
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, "manifest.json"), JSON.stringify({ sumber: "OpenFreeMap © OpenMapTiles, data © OpenStreetMap contributors (ODbL)", format, w, h, ...data, peta, ubin: daftar.filter((k) => !hampa.has(k)), kosong }) + "\n");
  console.log(`\nSelesai: ${daftar.length} ubin (${(byte / 1e6).toFixed(1)} MB, ${baru} baru) di ${rel(out)}. Periksa alamat di atas, lalu pakai petaFilm() di scenes.js.`);
} catch (e) {
  if (!(e instanceof PetaError)) console.error(e.stack);
  die(e.message);
}
