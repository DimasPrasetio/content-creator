// Satu video = satu folder Projects/<nama>: nama, path, brand pemilik, versi hasil, timing perkiraan.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { DIRS, ROOT, readJson } from "./paths.mjs";
import { parseScript } from "./script.mjs";

/**
 * Brand (slug folder Brands/) sebuah video: frontmatter "profile:" di script.md; kalau tidak ada, teks brand pojok
 * storyboard dicocokkan dengan "brand" di Brands/<slug>/profile.json; kalau tidak cocok juga: "umum".
 */
export const brandOf = (name) => {
  const dir = path.join(DIRS.projects, name);
  const md = path.join(dir, "script.md");
  if (existsSync(md)) {
    const prof = readFileSync(md, "utf8").match(/^---\n[\s\S]*?^profile:\s*([\w-]+)/m)?.[1];
    if (prof) return prof;
  }
  // proyek edit footage: profil brand dari edit.json (--brand=<slug>)
  const ep = readJson(path.join(dir, "edit.json"), null)?.profile;
  if (ep) return ep;
  // proyek edit film (style Sinema): profil brand dari sinema.json
  const sp = readJson(path.join(dir, "sinema.json"), null)?.profile;
  if (sp) return sp;
  const b = readJson(path.join(dir, "storyboard.json"), {}).brand ?? {};
  const texts = [b.left, b.right].filter(Boolean).map((x) => x.toLowerCase());
  if (texts.length && existsSync(DIRS.brands))
    for (const slug of readdirSync(DIRS.brands)) {
      const pb = readJson(path.join(DIRS.brands, slug, "profile.json"), null)?.brand ?? {};
      if ([pb.left, pb.right].filter(Boolean).some((x) => texts.includes(x.toLowerCase()))) return slug;
    }
  return "umum";
};

/** Semua path milik satu video. */
export const P = (name) => {
  const dir = path.join(DIRS.projects, name);
  const work = path.join(DIRS.work, name);
  const out = path.join(DIRS.result, brandOf(name), name);
  return {
    dir,
    brief: path.join(dir, "brief.md"),
    script: path.join(dir, "script.md"),
    plain: path.join(dir, "script.txt"),
    storyboard: path.join(dir, "storyboard.json"),
    voice: path.join(dir, "voice.wav"),
    preview: path.join(dir, "preview"),
    html: path.join(dir, "html"),
    assets: path.join(dir, "assets"),
    work,
    timing: path.join(work, "timing.json"),
    mix: path.join(work, "mix.wav"),
    cache: path.join(work, "cache"),
    mg4: path.join(work, "mg4"),
    brand: brandOf(name),
    resultDir: out, // Result/<brand>/<nama>/ hanya berisi hasil jadi
    result: path.join(out, `${name}.mp4`),
    thumbnail: path.join(out, "thumbnail.jpg"),
    caption: path.join(out, "caption.txt"),
  };
};

/** Terima "20261103-01-nama", "Projects/20261103-01-nama", atau path ke file di dalamnya (mis. script.md). */
export const resolveName = (arg) => {
  if (!arg) throw new Error("Nama video wajib diisi. Contoh: npm run voice -- 20261103-01-nama");
  const abs = path.resolve(arg);
  const rel = path.relative(DIRS.projects, abs);
  if (!rel.startsWith("..") && rel) return rel.split(path.sep)[0];
  return path.basename(arg).replace(/\.(md|txt|json)$/i, "");
};

export const NAME_RE = /^\d{8}-\d{2,}-[a-z0-9][a-z0-9-]*$/;

/**
 * Timing PERKIRAAN dari naskah saja (tanpa suara), untuk contoh frame gaya sebelum kredit ElevenLabs terpakai.
 * ±2,5 kata per detik, scene minimal 1,5 dtk, jeda "> jeda:" ikut dihitung. Bentuknya sama dengan data/<nama>.timing.json.
 */
export const draftTiming = (name, fps = 30) => {
  const md = P(name).script;
  if (!existsSync(md)) throw new Error(`Naskah tidak ditemukan: ${md}`);
  const { scenes } = parseScript(readFileSync(md, "utf8"));
  const per = Math.round(fps / 2.5);
  let at = 0;
  const out = scenes.map((sc, index) => {
    const words = sc.text.split(/\s+/).filter(Boolean);
    const dur = Math.max(Math.round(fps * 1.5), words.length * per + 9) + Math.round((sc.pause || 0) * fps);
    const s = {
      index,
      text: sc.text,
      style: sc.style,
      startFrame: at,
      durationFrames: dur,
      words: words.map((w, i) => ({ w, f: 3 + i * per, e: 3 + i * per + per - 2 })),
    };
    at += dur;
    return s;
  });
  return { fps, totalFrames: at + fps, audio: "audio/_hening.wav", draft: true, scenes: out };
};

/**
 * Sebelum Result/<nama>.mp4 ditimpa render baru: simpan versi lama ke Projects/<nama>/versions/vN.mp4
 * (N naik terus), agar revisi bisa dibandingkan atau dikembalikan.
 */
export const archiveResult = (name) => {
  const p = P(name);
  if (!existsSync(p.result)) return null;
  const dir = path.join(p.dir, "versions");
  mkdirSync(dir, { recursive: true });
  const n = readdirSync(dir).map((f) => parseInt(f.match(/^v(\d+)\.mp4$/)?.[1] ?? "0")).reduce((a, b) => Math.max(a, b), 0) + 1;
  const dst = path.join(dir, `v${n}.mp4`);
  copyFileSync(p.result, dst);
  console.log(`Versi sebelumnya disimpan: ${path.relative(ROOT, dst)}`);
  return dst;
};
