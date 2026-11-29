// Skema ringan (tanpa dependensi) untuk berkas pengaturan pengguna: Brands/<slug>/profile.json, style.json,
// config.json/config.local.json. validate() mengembalikan daftar masalah (kosong = sah). Kunci yang tidak dikenal
// dibiarkan (catatan, eksperimen); tipe yang salah dan kunci wajib yang hilang = masalah.
//
// Spesifikasi: { type: "string"|"number"|"boolean"|"array"|"object"|"map"|"null" atau daftar tipe, required, enum,
//                keys: {kunci: spec} (object), of: spec (isi array / nilai map) }
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { DIRS, ROOT, config, readJson } from "./paths.mjs";
import { listStyles } from "./style.mjs";

const S = "string", N = "number", B = "boolean";
const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);

export const validate = (value, spec, at = "") => {
  const out = [];
  const where = at || "(akar)";
  const types = [spec.type ?? "any"].flat();
  const t = typeOf(value);
  const ok = types.includes("any") || types.includes(t) || (types.includes("map") && t === "object");
  if (!ok) return [`${where}: harus ${types.join(" atau ")} (sekarang ${t})`];
  if (spec.enum && !spec.enum.includes(value)) out.push(`${where}: harus salah satu dari ${spec.enum.join(" / ")} (sekarang "${value}")`);
  if (t === "array" && spec.of) value.forEach((v, i) => out.push(...validate(v, spec.of, `${at}[${i}]`)));
  if (t === "object") {
    if (spec.keys) {
      for (const [k, s] of Object.entries(spec.keys)) {
        const p = at ? `${at}.${k}` : k;
        if (value[k] === undefined) {
          if (s.required) out.push(`${p}: wajib diisi`);
        } else out.push(...validate(value[k], s, p));
      }
    } else if (spec.of && types.includes("map"))
      for (const [k, v] of Object.entries(value)) if (!k.startsWith("_")) out.push(...validate(v, spec.of, `${at}.${k}`));
  }
  return out;
};

const jadwal = { type: ["array", "object"], keys: { slot: { type: "array", of: { type: S } } }, of: { type: S } };
const voice = {
  type: "object",
  keys: { voice: { type: S }, model: { type: S }, stability: { type: N }, similarityBoost: { type: N }, seed: { type: N }, speed: { type: N }, style: { type: N } },
};

/** Brands/<slug>/profile.json. "style" wajib: satu brand = satu style aktif (ganti lewat `npm run brand -- style`). */
export const PROFILE = {
  type: "object",
  keys: {
    nama: { type: S },
    handle: { type: S },
    bahasa: { type: S },
    style: { type: S, required: true },
    warna: { type: S, enum: ["brand", "style"] },
    brand: { type: "object", keys: { left: { type: S }, right: { type: S } } },
    watermark: { type: [S, "object", "null"] },
    catatan: { type: "array", of: { type: S } },
    voice,
    pace: { type: N },
    pronounce: { type: "map", of: { type: S } },
    asrAlias: { type: "map", of: { type: S } },
    narator: { type: "object" },
    encode: { type: "object", keys: { crf: { type: N }, maxrate: { type: [S, "null"] }, bufsize: { type: [S, "null"] }, preset: { type: S }, audioBitrate: { type: S } } },
    tiktok: { type: "object", keys: { akun: { type: S }, comment: { type: B }, duet: { type: B }, stitch: { type: B }, jadwal } },
    instagram: { type: "object", keys: { akun: { type: S }, feed: { type: B }, jadwal } },
    youtube: {
      type: "object",
      keys: { akun: { type: S }, privasi: { type: S, enum: ["public", "unlisted", "private"] }, kategori: { type: [S, N] }, bahasa: { type: S }, jadwal },
    },
  },
};

/** style.json (Engine/styles/<slug>/ atau Styles/<slug>/). Style workspace boleh sebagian (digabung dengan bawaan). */
export const STYLE = {
  type: "object",
  keys: {
    name: { type: S },
    title: { type: S },
    aliases: { type: "array", of: { type: S } },
    kind: { type: S, enum: ["animasi", "edit"] },
    jalur: { type: S, enum: ["html", "Pop", "mg4", "edit", "sinema"] },
    skill: { type: [S, "null"] },
    warna: { type: S, enum: ["brand", "style"] },
    theme: { type: "object" },
    cocok: { type: ["array", S] },
  },
};

/** config.json + config.local.json (sesudah digabung). */
export const CONFIG = {
  type: "object",
  keys: {
    sync: { type: S },
    provider: { type: S },
    language: { type: S },
    speed: { type: N },
    encode: PROFILE.keys.encode,
    elevenlabs: { type: "object", keys: { voice: { type: S }, voices: { type: "object" }, model: { type: S }, stability: { type: N }, similarityBoost: { type: N }, speed: { type: N }, seed: { type: N } } },
    pronounce: { type: "map", of: { type: S } },
    asrAlias: { type: "map", of: { type: S } },
    styles: { type: "object" },
    maxBlockSeconds: { type: N },
    blockGapSeconds: { type: N },
    styleGapSeconds: { type: N },
    leadSeconds: { type: N },
    tailSeconds: { type: N },
    drive: { type: "object", keys: { remote: { type: S }, rootFolderId: { type: [S, "null"] }, rootName: { type: S } } },
    higgsfield: { type: "object" },
  },
};

/** Periksa seluruh pengaturan workspace: config gabungan, setiap Brands/<slug>/profile.json, setiap style.json.
 *  Hasil: [{ berkas, masalah: [..] }] hanya untuk berkas yang bermasalah (kosong = semua sah). */
export const checkSettings = () => {
  const out = [];
  const add = (berkas, masalah) => masalah.length && out.push({ berkas, masalah });
  add("config.json + config.local.json", validate(config(), CONFIG));
  const brands = existsSync(DIRS.brands) ? readdirSync(DIRS.brands).filter((d) => !d.startsWith("_") && existsSync(path.join(DIRS.brands, d, "profile.json"))) : [];
  for (const slug of brands) {
    const f = path.join(DIRS.brands, slug, "profile.json");
    const prof = readJson(f, null);
    const m = prof ? validate(prof, PROFILE) : ["profile.json bukan JSON yang sah"];
    if (prof?.style && !listStyles().some((s) => s.slug === prof.style)) m.push(`style "${prof.style}" tidak ada (npm run style -- list)`);
    add(`Brands/${slug}/profile.json`, m);
  }
  for (const s of listStyles()) add(`style ${s.slug} (${s.sources.map((x) => path.relative(ROOT, x)).join(" + ")})`, validate(s, STYLE));
  return out;
};
