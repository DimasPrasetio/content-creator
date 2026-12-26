// Lokasi mesin & workspace, pemuatan .env.local, dan pengaturan (config.json + config.local.json).
// Efek samping saat diimpor: PATH diperluas dengan alat pengguna dan key API dimuat dari .env.local.
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ENGINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
// alat yang dipasang setup ke folder pengguna (Node/ffmpeg/uv/rclone tanpa sudo) ikut dicari di PATH
{
  const home = process.env.HOME ?? "";
  const extra = [path.join(home, ".local", "share", "content-creator", "tools", "bin"), path.join(home, ".local", "bin")];
  process.env.PATH = [...extra, process.env.PATH ?? ""].join(path.delimiter);
}
export const ROOT = path.resolve(ENGINE, "..");
export const DIRS = {
  projects: path.join(ROOT, "Projects"), // satu folder per video: brief, naskah, storyboard, suara, preview
  brands: path.join(ROOT, "Brands"), // satu folder per brand: profile.json, brand.md, MOTION.md, logo/, examples/
  references: path.join(ROOT, "References"),
  result: path.join(ROOT, "Result"), // hasil jadi saja: Result/<brand>/<nama>/ (video, thumbnail, caption)
  styles: path.join(ROOT, "Styles"), // style milik pengguna (rasa video, lepas dari brand): Styles/<slug>/
  work: path.join(ENGINE, "work"), // hasil otomatis mesin (timing, cache, render); aman dihapus
};
// Rahasia: ELEVENLABS_API_KEY dan PIXABAY_API_KEY (opsional, npm run stok) dari .env.local di folder workspace. Jangan pernah mencetak isinya.
try {
  const f = path.join(ROOT, ".env.local");
  if (existsSync(f)) {
    const sudah = Boolean(process.env.ELEVENLABS_API_KEY);
    process.loadEnvFile(f); // tidak menimpa variabel yang sudah ada di lingkungan
    if (!sudah && process.env.ELEVENLABS_API_KEY) process.env.ELEVENLABS_KEY_SOURCE = ".env.local";
  }
} catch {}

export const readJson = (p, fallback) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fallback);
// Pengaturan = config.json (bawaan plugin) digabung config.local.json (milik workspace, tidak ditimpa update).
export const deepMerge = (a, b) => {
  if (!b || typeof b !== "object" || Array.isArray(b)) return b ?? a;
  const out = { ...(a ?? {}) };
  for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === "object" && !Array.isArray(v) ? deepMerge(out[k], v) : v;
  return out;
};
export const LOCAL_CONFIG = path.join(ENGINE, "config.local.json");
export const config = () => deepMerge(readJson(path.join(ENGINE, "config.json"), {}), readJson(LOCAL_CONFIG, {}));

/** Folder pengaturan pribadi di luar workspace (login unggah, antrean): ~/.config/content-creator/<nama>, bisa ditimpa env. */
export const userConfigDir = (name, envVar) => process.env[envVar] ?? path.join(os.homedir(), ".config", "content-creator", name);
