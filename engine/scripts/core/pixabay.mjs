// Klien API Pixabay (gratis, key di .env.local -> PIXABAY_API_KEY). Aturan API yang dipatuhi: hasil di-cache 24 jam,
// maksimal 100 permintaan/menit, file dipakai dari salinan sendiri (bukan hotlink), tidak mengunduh massal.
// Key tidak pernah dicetak: semua pesan galat disaring. PIXABAY_API_BASE hanya untuk uji (server tiruan lokal).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DIRS, readJson } from "./paths.mjs";

export class StokError extends Error {}
const BASE = () => process.env.PIXABAY_API_BASE ?? "https://pixabay.com/api/";
const key = () => process.env.PIXABAY_API_KEY?.trim();
export const KEY_ADA = () => Boolean(key());
export const samarkan = (s) => (key() ? String(s).replaceAll(key(), "***") : String(s));
const SEHARI = 24 * 3600e3;

/** Satu hasil API (video atau gambar) -> bentuk seragam. */
export const rapikan = (h) => {
  const v = h.videos;
  const berkas = v
    ? ["large", "medium", "small", "tiny"].map((k) => v[k]).filter((b) => b?.url).map((b) => ({ url: b.url, w: b.width, h: b.height }))
    : [{ url: h.largeImageURL ?? h.webformatURL, w: Math.min(1280, h.imageWidth ?? 1280), h: 0 }];
  return {
    id: h.id, tags: h.tags ?? "", kreator: h.user ?? "?", durasi: h.duration ?? 0, halaman: h.pageURL, ai: Boolean(h.isAiGenerated),
    w: v ? berkas[0]?.w : h.imageWidth, h: v ? berkas[0]?.h : h.imageHeight,
    gambarKecil: v ? (v.small?.thumbnail ?? v.medium?.thumbnail ?? v.tiny?.thumbnail) : (h.webformatURL ?? h.previewURL), berkas,
  };
};

/** Ukuran terbesar yang lebarnya tidak melebihi `maks`; bila semua lebih besar, yang terkecil. */
export const pilihBerkas = (h, maks) => {
  const s = [...h.berkas].sort((a, b) => b.w - a.w);
  const b = s.find((x) => x.w <= maks) ?? s.at(-1);
  if (!b) throw new StokError(`aset ${h.id} tidak punya file`);
  return b;
};

/** Cari (q) atau ambil satu aset (id). jenis: animasi | footage | gambar. */
export const cari = async ({ q, id, jenis = "animasi", jumlah = 20, segar = false }) => {
  if (!key()) throw new StokError("PIXABAY_API_KEY belum ada di .env.local (gratis: https://pixabay.com/api/docs/)");
  const par = { safesearch: "true" };
  if (id) par.id = String(id);
  else Object.assign(par, { q: q.slice(0, 100), per_page: String(Math.min(200, Math.max(3, jumlah))) }, jenis === "gambar" ? { image_type: "vector" } : { video_type: jenis === "animasi" ? "animation" : "film" });
  const alamat = new URL(jenis === "gambar" ? "" : "videos/", BASE());
  const f = path.join(DIRS.work, "stok", "api", `${createHash("sha256").update(JSON.stringify([alamat.href, par])).digest("hex").slice(0, 20)}.json`);
  if (!segar && existsSync(f) && Date.now() - statSync(f).mtimeMs < SEHARI) return readJson(f);
  let r;
  try {
    r = await fetch(`${alamat}?${new URLSearchParams({ key: key(), ...par })}`, { signal: AbortSignal.timeout(30e3) });
  } catch (e) {
    throw new StokError(`Pixabay tidak terjangkau: ${samarkan(e.cause?.message ?? e.message)}`);
  }
  if (r.status === 429) throw new StokError("batas 100 permintaan per menit Pixabay tercapai: tunggu satu menit lalu ulangi");
  if (!r.ok) throw new StokError(`Pixabay menolak (${r.status}): ${samarkan((await r.text()).slice(0, 160))}`);
  const j = await r.json();
  const out = { total: j.totalHits ?? j.hits?.length ?? 0, hits: (j.hits ?? []).map(rapikan), sisa: r.headers.get("x-ratelimit-remaining") };
  mkdirSync(path.dirname(f), { recursive: true });
  writeFileSync(f, JSON.stringify(out));
  return out;
};

/** Unduhan hanya dari Pixabay (atau server uji), supaya URL aneh di jawaban API tidak diikuti. */
export const hostSah = (url) => {
  const u = new URL(url);
  return (u.protocol === "https:" && /(^|\.)pixabay\.com$/.test(u.hostname)) || (process.env.PIXABAY_API_BASE ? u.host === new URL(BASE()).host : false);
};
export const unduh = async (url, file) => {
  if (!hostSah(url)) throw new StokError(`alamat unduhan bukan Pixabay: ${new URL(url).hostname}`);
  const r = await fetch(url, { signal: AbortSignal.timeout(180e3) });
  if (!r.ok) throw new StokError(`unduhan gagal (${r.status})`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.part`, Buffer.from(await r.arrayBuffer()));
  renameSync(`${file}.part`, file);
  return file;
};
export const ambil = async (url, file) => (existsSync(file) && statSync(file).size ? file : unduh(url, file));
