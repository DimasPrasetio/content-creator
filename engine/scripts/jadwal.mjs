// Jadwal posting PER BRAND per platform (TikTok, Instagram, YouTube). Tiap brand boleh punya jadwal berbeda; brand tanpa jadwal
// = bawaan "unggah langsung" (agent menawarkan --sekarang, bukan jam jadwal).
//
//   npm run jadwal -- [<brand>] [--platform=tiktok|instagram|youtube] [--json]   jadwal tiap brand + slot kosong berikutnya
//
// Jadwal ditulis di Brands/<slug>/profile.json, di dalam kunci platformnya:
//   "tiktok":    { "akun": "@handle", "jadwal": { "slot": ["07:00", "10:45", "14:30", "18:15", "22:00"] } }
//   "instagram": { "akun": "@handle", "jadwal": { "slot": ["19:00"] } }
//   "youtube":   { "akun": "@handle", "jadwal": { "slot": ["17:00"] } }
// (boleh juga ringkas: "jadwal": ["07:00", "19:00"]). Jam = WIB (utcOffsetMin di config). Banyak slot = video per hari.
//
// Unggah ke slot berikutnya: `npm run tiktok|instagram|youtube -- <nama> --jadwal=berikutnya`. Slot berikutnya = slot jadwal
// brand yang pertama SETELAH jadwal terakhir brand itu yang sudah terpasang (celah yang terlewat tidak diisi ulang),
// minimal beberapa menit dari sekarang. Slot terisi dibaca dari Projects/*/tiktok.json (TikTok), Projects/*/youtube.json
// (YouTube, jadwal bawaan publishAt) dan antrean lokal Instagram, ditambah "pesanan" sementara supaya dua unggahan beruntun tidak berebut slot yang sama.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DIRS, brandProfile, config, readJson } from "./lib.mjs";

export const PLATFORMS = ["tiktok", "instagram", "youtube"];
const IG_BASE = process.env.CC_INSTAGRAM_DIR ?? path.join(os.homedir(), ".config", "content-creator", "instagram");
const HOLD = process.env.CC_JADWAL_PESANAN ?? path.join(os.homedir(), ".config", "content-creator", "jadwal-pesanan.json");
const HOLD_MIN = 45; // pesanan slot kedaluwarsa bila unggahan tidak pernah tercatat
const RULES = {
  tiktok: { leadMin: 25, maxDays: 10 }, // TikTok: minimal 20 menit (diberi jeda), maksimal 10 hari ke depan
  instagram: { leadMin: 10, maxDays: 30 }, // antrean lokal: minimal 5 menit, maksimal 30 hari
  youtube: { leadMin: 20, maxDays: 30 }, // publishAt YouTube: minimal 15 menit (diberi jeda), dibatasi 30 hari
};
const offsetOf = (platform) => config()[platform]?.utcOffsetMin ?? config().tiktok?.utcOffsetMin ?? 420;
const fmt = (t, off) => new Date(t + off * 60e3).toISOString().slice(0, 16).replace("T", " ");
const HHMM = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/;

/** Jadwal brand untuk satu platform: { slot: ["07:00", ...] } terurut, atau null bila belum ada. */
export const brandSchedule = (slug, platform, prof = brandProfile(slug)) => {
  const raw = prof?.[platform]?.jadwal;
  const list = Array.isArray(raw) ? raw : raw?.slot;
  if (!Array.isArray(list) || !list.length) return null;
  const bad = list.filter((s) => !HHMM.test(String(s).trim()));
  if (bad.length) throw new Error(`jadwal ${platform} brand ${slug} berisi jam tidak sah: ${bad.join(", ")} (pakai "HH:MM")`);
  const slot = [...new Set(list.map((s) => String(s).trim().replace(".", ":").padStart(5, "0")))].sort();
  return { slot };
};

const records = (file) =>
  existsSync(DIRS.projects)
    ? readdirSync(DIRS.projects).flatMap((d) => (readJson(path.join(DIRS.projects, d, file), null)?.unggahan ?? []).map((u) => ({ ...u, nama: d })))
    : [];

const readHolds = () => readJson(HOLD, { pesanan: [] });
const activeHolds = (platform, now) => {
  const recs = platform === "instagram" ? [] : records(`${platform}.json`);
  return readHolds().pesanan.filter(
    (h) => h.platform === platform && now - Date.parse(h.at) < HOLD_MIN * 60e3 && !recs.some((r) => r.nama === h.nama && Date.parse(r.at) >= Date.parse(h.at)),
  );
};

/** Waktu (ms UTC) yang sudah terisi untuk brand itu di platform itu: unggahan terjadwal, antrean, dan pesanan aktif. */
export const occupied = (slug, platform, now = Date.now()) => {
  const out = [];
  if (platform === "tiktok" || platform === "youtube")
    for (const r of records(`${platform}.json`)) if (r.brand === slug && r.ok && !r.latihan && r.tayang?.utc) out.push(Date.parse(r.tayang.utc));
  if (platform === "instagram")
    for (const x of readJson(path.join(IG_BASE, "antrean.json"), { antrean: [] }).antrean)
      if (x.brand === slug && ["menunggu", "terunggah", "mengunggah"].includes(x.status) && !x.latihan) out.push(Date.parse(x.jadwalUTC));
  for (const h of activeHolds(platform, now)) if (h.brand === slug) out.push(Date.parse(h.utc));
  return out.filter(Number.isFinite).sort((a, b) => a - b);
};

/** Slot jadwal brand berikutnya { utc, local } , null bila brand belum punya jadwal; melempar error bila penuh. */
export const nextSlot = (slug, platform, { now = Date.now(), taken } = {}) => {
  const sched = brandSchedule(slug, platform);
  if (!sched) return null;
  const off = offsetOf(platform);
  const { leadMin, maxDays } = RULES[platform];
  const busy = taken ?? occupied(slug, platform, now);
  const last = busy.length ? busy[busy.length - 1] : -Infinity;
  const day0 = new Date(now + off * 60e3); // tanggal lokal hari ini
  for (let d = 0; d <= maxDays; d++) {
    for (const s of sched.slot) {
      const [h, m] = s.split(":").map(Number);
      const t = Date.UTC(day0.getUTCFullYear(), day0.getUTCMonth(), day0.getUTCDate() + d, h, m) - off * 60e3;
      if (t < now + leadMin * 60e3 || t <= last || busy.includes(t)) continue;
      if (t > now + maxDays * 864e5) break;
      return { utc: new Date(t).toISOString(), local: fmt(t, off) };
    }
  }
  throw new Error(`jadwal ${platform} brand ${slug} penuh sampai ${maxDays} hari ke depan (slot terakhir terisi ${fmt(last, off)} WIB)`);
};

/** Nilai --jadwal dari perintah unggah: "berikutnya" -> jam slot berikutnya ("YYYY-MM-DD HH:MM"); jam biasa dibiarkan. */
export const resolveJadwal = (value, slug, platform) => {
  if (value !== "berikutnya") return { value, note: null };
  const s = nextSlot(slug, platform);
  if (!s)
    throw new Error(
      `brand ${slug} belum punya jadwal ${platform} (Brands/${slug}/profile.json → "${platform}": {"jadwal": {"slot": ["HH:MM", ...]}}): unggah langsung dengan --sekarang, atau isi jadwalnya dulu`,
    );
  return { value: s.local, note: `slot berikutnya jadwal ${platform} brand ${slug}: ${s.local} WIB` };
};

/** Pesan slot sementara saat unggahan terjadwal sungguhan dimulai (sebelum tercatat), supaya unggahan berikutnya tidak
 *  mengambil slot yang sama. Pesanan gugur sendiri saat unggahan tercatat atau setelah HOLD_MIN menit. */
export const holdSlot = ({ platform, brand, nama, utc }) => {
  const now = Date.now();
  const keep = readHolds().pesanan.filter((h) => now - Date.parse(h.at) < HOLD_MIN * 60e3 && !(h.platform === platform && h.nama === nama));
  keep.push({ platform, brand, nama, utc, at: new Date(now).toISOString() });
  mkdirSync(path.dirname(HOLD), { recursive: true });
  writeFileSync(HOLD, JSON.stringify({ pesanan: keep }, null, 2) + "\n");
};

/** Ringkasan semua brand (dipakai juga oleh agent sebelum menawarkan unggah). */
export const scheduleStatus = ({ only, platform } = {}) => {
  const brands = existsSync(DIRS.brands)
    ? readdirSync(DIRS.brands).filter((d) => !d.startsWith("_") && existsSync(path.join(DIRS.brands, d, "profile.json")))
    : [];
  const now = Date.now();
  const out = [];
  for (const slug of brands.filter((b) => !only || b === only)) {
    const prof = brandProfile(slug) ?? {};
    for (const pf of PLATFORMS.filter((x) => !platform || x === platform)) {
      if (!prof[pf] && only !== slug) continue; // brand tanpa kunci platform itu = tidak memakai platform itu
      const off = offsetOf(pf);
      let sched = null;
      let next = null;
      let error = null;
      try {
        sched = brandSchedule(slug, pf, prof);
        next = sched ? nextSlot(slug, pf, { now }) : null;
      } catch (e) {
        error = e.message;
      }
      const upcoming = occupied(slug, pf, now).filter((t) => t > now).map((t) => fmt(t, off));
      out.push({ brand: slug, platform: pf, akun: prof[pf]?.akun ?? null, slot: sched?.slot ?? null, bawaan: sched ? "jadwal" : "unggah langsung", berikutnya: next?.local ?? null, terjadwal: upcoming, error });
    }
  }
  return out;
};

const main = () => {
  const a = process.argv.slice(2);
  const opt = (k) => a.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3);
  const only = a.find((x) => !x.startsWith("--"));
  const platform = opt("platform");
  if (platform && !PLATFORMS.includes(platform)) throw new Error(`--platform harus ${PLATFORMS.join(" / ")}`);
  if (only && !existsSync(path.join(DIRS.brands, only, "profile.json"))) throw new Error(`brand "${only}" tidak ada di Brands/`);
  const rows = scheduleStatus({ only, platform });
  if (a.includes("--json")) return console.log(JSON.stringify(rows, null, 2));
  if (!rows.length) return console.log("Belum ada brand yang memakai TikTok/Instagram/YouTube (kunci \"tiktok\"/\"instagram\"/\"youtube\" di profile.json).");
  console.log("Jadwal posting per brand (jam WIB). Tanpa jadwal = tawarkan unggah langsung (--sekarang).\n");
  for (const r of rows) {
    console.log(`${r.brand} · ${r.platform}${r.akun ? ` ${r.akun}` : ""}`);
    if (r.error) console.log(`  MASALAH   : ${r.error}`);
    console.log(`  jadwal    : ${r.slot ? `${r.slot.join(" · ")} (${r.slot.length} video/hari)` : "belum ada → bawaan: unggah langsung"}`);
    if (r.berikutnya) console.log(`  berikutnya: ${r.berikutnya} (--jadwal=berikutnya)`);
    if (r.terjadwal.length) console.log(`  terisi    : ${r.terjadwal.join(", ")}`);
    console.log("");
  }
};

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain)
  try {
    main();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
