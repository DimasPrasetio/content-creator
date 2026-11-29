// Dasar mesin edit: konstanta, alat kecil, dan pemuat style edit footage.
import { createHash } from "node:crypto";
import path from "node:path";
import { ENGINE, listStyles, loadStyle, run } from "../lib.mjs";

export const PY = path.join(ENGINE, ".venv", "bin", "python");
export const FPS = 30;
export const PODPY = path.join(ENGINE, "scripts", "edit_podcast.py");
export const MEDIA = path.join(ENGINE, "scripts", "edit_media.py");
export const sha = (x) => createHash("sha1").update(typeof x === "string" ? x : JSON.stringify(x)).digest("hex").slice(0, 12);
export const say = (m) => console.log(`\n== ${m}`);
export const probeJson = (f) => JSON.parse(run("ffprobe", ["-v", "error", "-show_entries", "stream=index,codec_type,width,height,r_frame_rate,color_transfer,color_primaries:stream_side_data=rotation:format=duration", "-of", "json", f]));

/** Style edit (kind "edit"): Styles/<slug>/ milik pengguna menimpa bawaan Engine/styles/<slug>/; nama lama (alias) dikenali. */
export const editStyle = (name) => {
  const st = loadStyle(name);
  if (st.kind !== "edit") throw new Error(`Style "${st.slug}" adalah style animasi (jalur ${st.jalur ?? "html"}), bukan style edit footage. Style edit: ${listStyles().filter((x) => x.kind === "edit").map((x) => x.slug).join(", ")}`);
  return st;
};
export const fr = (t) => Math.round(t * FPS);
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const median = (xs, g, d) => (xs.length ? xs.map(g).sort((a, b) => a - b)[xs.length >> 1] : d);

/** Penghitung error/peringatan bersama semua tahap edit. */
export const buatLog = () => {
  const L = { errors: 0, warns: 0 };
  L.err = (m) => (L.errors++, console.log(`  ERROR  ${m}`));
  L.warn = (m) => (L.warns++, console.log(`  !      ${m}`));
  return L;
};
