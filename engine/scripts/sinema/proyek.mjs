// Mesin Sinema: muat proyek (sinema.json, style, profil brand, film) + area gambar aktif film (tanpa letterbox).
import { existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { P, brandProfile, duration, loadStyle, readJson, resolveName, run } from "../lib.mjs";
import { rel } from "./alat.mjs";

export const muatProyek = ({ pos, L }) => {
  const { warn } = L;
  const name = resolveName(pos[0]);
  const paths = P(name);
  const SPEC = path.join(paths.dir, "sinema.json");
  const spec = readJson(SPEC, null);
  if (!spec) throw new Error(`Bukan proyek sinema (tidak ada ${rel(SPEC)}). Buat dengan: npm run sinema -- --new --film=...`);
  const st = loadStyle(spec.style ?? "sinema");
  const prof = brandProfile(spec.profile) ?? {};
  const W = path.join(paths.work, "sinema");
  const PD = path.join(paths.dir, "sinema");
  for (const d of [W, PD]) mkdirSync(d, { recursive: true });
  const film = spec.film?.path;
  if (!film || !existsSync(film)) throw new Error(`File film tidak ditemukan: ${film}`);
  const AN = path.join(W, "analysis.json");
  const WORDS = path.join(W, "words.json");
  const filmMtime = statSync(film).mtimeMs;
  const filmDur = duration(film);

  const active = () => readJson(AN, null)?.active ?? (() => {
    const [w, h] = run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", film]).trim().split(",").map(Number);
    warn("analisis belum ada: area gambar dianggap penuh (jalankan --analyze untuk mendeteksi letterbox)");
    return { x: 0, y: 0, w, h };
  })();
  return { name, paths, spec, st, prof, W, PD, film, AN, WORDS, filmMtime, filmDur, active };
};
