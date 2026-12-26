// Klien data OpenStreetMap (gratis, tanpa key). Aturan layanan yang dipatuhi:
//   Nominatim (cari lokasi)        maks 1 permintaan/detik, satu jalur, hasil disimpan, User-Agent sendiri, tanpa pencarian massal
//   routing.openstreetmap.de       maks 1 permintaan/detik, hasil disimpan
//   OpenFreeMap (ubin vektor)      hanya ubin yang dilihat kamera, maks 3.000 ubin / 50 MB, 4 paralel, disimpan. Bukan tile.openstreetmap.org
//                                  (server itu melarang unduhan di muka).
// User-Agent tanpa nama, email, atau proyek pengguna. PETA_API_BASE hanya untuk uji (server tiruan lokal).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DIRS, readJson } from "./paths.mjs";
import "../../kit/html/peta-jalur.js";

export const PJ = globalThis.PETA_JALUR;
export class PetaError extends Error {}
const UJI = () => process.env.PETA_API_BASE?.replace(/\/$/, "");
const NOMINATIM = () => UJI() ?? "https://nominatim.openstreetmap.org";
const RUTE = () => UJI() ?? "https://routing.openstreetmap.de";
const UBIN = () => UJI() ?? "https://tiles.openfreemap.org";
const UA = { "User-Agent": "content-creator-peta/0.15" };
export const MAKS_UBIN = 3000, MAKS_BYTE = 50e6;
const HARI = 24 * 3600e3;
export const CACHE = () => path.join(DIRS.work, "peta", UJI() ? "uji" : "data");

const tulis = (f, isi) => { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(`${f}.${process.pid}.part`, isi); renameSync(`${f}.${process.pid}.part`, f); };
const ambil = async (url, ms = 40e3) => {
  try { return await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) }); }
  catch (e) { throw new PetaError(`${new URL(url).hostname} tidak terjangkau: ${e.cause?.message ?? e.message}`); }
};
// jeda antar permintaan berlaku juga antar proses: waktu terakhir dicatat di berkas
const antre = {};
const giliran = (host) => (antre[host] = (antre[host] ?? Promise.resolve()).then(async () => {
  if (UJI()) return;
  const f = path.join(CACHE(), `jeda-${host}`), tunggu = existsSync(f) ? statSync(f).mtimeMs + 1200 - Date.now() : 0;
  if (tunggu > 0) await new Promise((r) => setTimeout(r, Math.min(tunggu, 1200)));
  tulis(f, "");
}));
/** GET JSON dengan cache `umur` ms dan jeda 1 permintaan/detik per server. */
const json = async (url, umur) => {
  const f = path.join(CACHE(), "api", `${createHash("sha256").update(url).digest("hex").slice(0, 20)}.json`);
  if (existsSync(f) && Date.now() - statSync(f).mtimeMs < umur) return readJson(f);
  const host = new URL(url).hostname;
  await giliran(host);
  const r = await ambil(url);
  if (r.status === 429 || r.status === 403) throw new PetaError(`${host} membatasi permintaan (${r.status}): tunggu beberapa menit lalu ulangi`);
  if (!r.ok) throw new PetaError(`${host} menolak (${r.status}): ${(await r.text()).slice(0, 160)}`);
  const j = await r.json();
  tulis(f, JSON.stringify(j));
  return j;
};

/** Satu hasil Nominatim -> bentuk seragam. kotak = [barat, selatan, timur, utara]. */
export const rapikan = (h) => {
  const [s, u, b, t] = (h.boundingbox ?? []).map(Number);
  return { osm: `${{ node: "N", way: "W", relation: "R" }[h.osm_type] ?? "?"}${h.osm_id}`, nama: h.name || String(h.display_name ?? "").split(",")[0], alamat: h.display_name, jenis: `${h.category ?? h.class ?? ""}/${h.type ?? ""}`,
    lat: Number(h.lat), lon: Number(h.lon), kotak: [b, s, t, u], ...(h.geojson ? { bentuk: h.geojson } : {}) };
};
/** Cari nama tempat (q) atau ambil satu objek persis (osm: "W123"). batas = sertakan garis batas wilayah. */
export const lokasi = async ({ q, osm, batas = false, jumlah = 5 }) => {
  const par = { format: "jsonv2", "accept-language": "id", ...(batas ? { polygon_geojson: "1", polygon_threshold: "0.0005" } : {}) };
  if (osm && !/^[NWR]\d+$/.test(osm)) throw new PetaError(`nomor OSM "${osm}" tidak sah (contoh: W1159084257)`);
  const url = osm ? `${NOMINATIM()}/lookup?${new URLSearchParams({ osm_ids: osm, ...par })}` : `${NOMINATIM()}/search?${new URLSearchParams({ q, limit: String(jumlah), ...par })}`;
  return (await json(url, 90 * HARI)).map(rapikan);
};

const MODE = { mobil: ["routed-car", "driving"], sepeda: ["routed-bike", "bike"], jalan: ["routed-foot", "foot"] };
export const MODE_RUTE = [...Object.keys(MODE), "lurus", "udara"];
/** Buang titik yang hampir segaris (Douglas-Peucker di mercator, toleransi ±1 px di zoom 15). */
export const ringkas = (titik, tol = 6e-8) => {
  if (titik.length < 3) return titik;
  const m = titik.map(([a, b]) => PJ.kePeta(a, b)), simpan = new Uint8Array(titik.length), tumpuk = [[0, titik.length - 1]];
  simpan[0] = simpan[titik.length - 1] = 1;
  while (tumpuk.length) {
    const [a, b] = tumpuk.pop(), dx = m[b][0] - m[a][0], dy = m[b][1] - m[a][1], L = Math.hypot(dx, dy);
    let jauh = tol, k = -1;
    for (let i = a + 1; i < b; i++) { const ex = m[i][0] - m[a][0], ey = m[i][1] - m[a][1], d = L ? Math.abs(ex * dy - ey * dx) / L : Math.hypot(ex, ey); if (d > jauh) { jauh = d; k = i; } }
    if (k > 0) { simpan[k] = 1; tumpuk.push([a, k], [k, b]); }
  }
  return titik.filter((_, i) => simpan[i]);
};
/** Bentuk wilayah GeoJSON -> disederhanakan sesuai luasnya, pulau yang terlalu kecil dibuang. -> { bentuk (MultiPolygon), kotak } */
export const ringkasBentuk = (g) => {
  const poli = g.type === "Polygon" ? [g.coordinates] : g.coordinates, b = [180, 90, -180, -90];
  const kotak = (r) => r.reduce(([a, c, d, e], [x, y]) => [Math.min(a, x), Math.min(c, y), Math.max(d, x), Math.max(e, y)], [180, 90, -180, -90]);
  for (const [luar] of poli) { const k = kotak(luar); b[0] = Math.min(b[0], k[0]); b[1] = Math.min(b[1], k[1]); b[2] = Math.max(b[2], k[2]); b[3] = Math.max(b[3], k[3]); }
  const besar = Math.max(b[2] - b[0], b[3] - b[1]), cukup = (r) => { const k = kotak(r); return Math.max(k[2] - k[0], k[3] - k[1]) > besar / 300; };
  const bulat = (r) => {
    // cincin tertutup: ujungnya sama, jadi dibelah dua dulu di tengah
    const m = r.length >> 1, tol = besar / 360 / 2500;
    return [...ringkas(r.slice(0, m + 1), tol).slice(0, -1), ...ringkas(r.slice(m), tol)].map((k) => k.map((v) => +v.toFixed(5)));
  };
  return { bentuk: { type: "MultiPolygon", coordinates: poli.filter(([luar]) => cukup(luar)).map((p) => p.filter(cukup).map(bulat).filter((r) => r.length > 3)).filter((p) => p.length) }, kotak: b };
};
const R = 6371;
export const jarakKm = (a, b) => { const r = Math.PI / 180, s = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(s)); };
/** Rute lewat beberapa titik {lat, lon}. -> { titik: [[lon, lat]], km, menit } (km/menit = perkiraan OSRM, tanpa macet) */
export const rute = async (lewat, mode) => {
  if (!MODE[mode]) {
    const titik = [];
    let km = 0;
    for (let i = 1; i < lewat.length; i++) {
      const a = PJ.kePeta(lewat[i - 1].lon, lewat[i - 1].lat), b = PJ.kePeta(lewat[i].lon, lewat[i].lat), n = mode === "udara" ? 64 : 1;
      km += jarakKm(lewat[i - 1], lewat[i]);
      // udara: lengkung ke atas layar seperti jalur pesawat
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 - (mode === "udara" ? L * 0.36 : 0);
      for (let k = i === 1 ? 0 : 1; k <= n; k++) { const q = k / n; titik.push(PJ.keBumi((1 - q) ** 2 * a[0] + 2 * q * (1 - q) * mx + q * q * b[0], (1 - q) ** 2 * a[1] + 2 * q * (1 - q) * my + q * q * b[1])); }
    }
    return { titik, km, menit: null };
  }
  const [srv, prof] = MODE[mode];
  const j = await json(`${RUTE()}/${srv}/route/v1/${prof}/${lewat.map((l) => `${l.lon.toFixed(5)},${l.lat.toFixed(5)}`).join(";")}?overview=full&geometries=geojson`, 30 * HARI);
  const r = j.routes?.[0];
  if (j.code !== "Ok" || !r) throw new PetaError(`rute tidak ditemukan (${j.code ?? "?"}): cek titiknya, atau pakai mode "udara"/"lurus"`);
  return { titik: ringkas(r.geometry.coordinates), km: r.distance / 1000, menit: r.duration / 60 };
};

/** Unduh ubin "z/x/y" ke cache (yang sudah ada dilewati). -> { berkas(k), kosong: [..], byte } */
export const unduhUbin = async (daftar, lapor = () => {}) => {
  if (daftar.length > MAKS_UBIN) throw new PetaError(`${daftar.length} ubin melebihi batas sopan OpenFreeMap (${MAKS_UBIN}): kurangi perhentian kamera, zoom, atau kemiringan`);
  const tj = await json(`${UBIN()}/planet`, HARI), pola = tj.tiles?.[0];
  if (!pola || new URL(pola).host !== new URL(UBIN()).host) throw new PetaError("alamat ubin OpenFreeMap tidak dikenal");
  const versi = createHash("sha256").update(pola).digest("hex").slice(0, 10), berkas = (k) => path.join(CACHE(), "ubin", versi, `${k}.pbf`);
  const antrean = [...daftar], kosong = [];
  let byte = 0, baru = 0;
  const kerja = async () => {
    for (let k; (k = antrean.shift()); ) {
      const f = berkas(k);
      if (!existsSync(f)) {
        const [z, x, y] = k.split("/"), url = pola.replace("{z}", z).replace("{x}", x).replace("{y}", y);
        let r, isi;
        for (let coba = 0; ; coba++) {
          try { r = await ambil(url); if (r.status < 500 && r.status !== 429) { isi = r.ok && r.status !== 204 ? Buffer.from(await r.arrayBuffer()) : Buffer.alloc(0); break; } } catch (e) { if (coba >= 2) throw e; }
          if (coba >= 2) throw new PetaError(`ubin ${k} gagal (${r?.status ?? "putus"}): ulangi perintahnya, ubin yang sudah ada tidak diunduh lagi`);
          await new Promise((s) => setTimeout(s, 1500 * (coba + 1)));
        }
        if (r.status === 404) { kosong.push(k); continue; } // tidak disimpan: bisa jadi versi datanya baru berganti
        if (!r.ok) throw new PetaError(`ubin ${k} ditolak (${r.status})`);
        tulis(f, isi);
        baru++;
        lapor(baru);
      }
      const n = statSync(f).size;
      if (!n) kosong.push(k);
      if ((byte += n) > MAKS_BYTE) throw new PetaError("data peta melebihi 50 MB: kurangi perhentian kamera atau zoom");
    }
  };
  // satu gagal = yang lain ikut berhenti
  await Promise.all([1, 2, 3, 4].map(() => kerja().catch((e) => { antrean.length = 0; throw e; })));
  if (daftar.length && kosong.length === daftar.length) throw new PetaError("semua ubin kosong: data OpenFreeMap mungkin baru berganti, ulangi besok, atau cek koordinatnya");
  return { berkas, kosong, byte, baru };
};

/** Kredit peta wajib (lisensi ODbL) disisipkan sebelum baris hashtag; caption yang sudah memuatnya tidak diubah. */
export const sisipKredit = (cap, manifest) => {
  if (!manifest?.peta || /openstreetmap\.org\/copyright/i.test(cap)) return cap;
  const jalan = Object.values(manifest.rute ?? {}).some((r) => MODE[r.mode]);
  const baris = `Peta: OpenFreeMap © OpenMapTiles, data © OpenStreetMap (openstreetmap.org/copyright)${jalan ? "\nRute: OSRM/FOSSGIS, perbaiki peta: openstreetmap.org/fixthemap" : ""}`;
  const l = cap.split("\n"), i = l.findIndex((b, n) => n > 0 && /^\s*#[\p{L}\p{N}_]/u.test(b));
  return i > 0 ? [...l.slice(0, i), baris, "", ...l.slice(i)].join("\n") : `${cap}\n\n${baris}`;
};
