// Alat kecil mesin Sinema: lokasi alat Python, format waktu, hash, token kata, parse SRT.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { ENGINE, ROOT } from "../lib.mjs";

export const PY = path.join(ENGINE, ".venv", "bin", "python");
export const TOOLS = path.join(ENGINE, "scripts", "sinema_tools.py");
export const FPS = 30;
export const rel = (f) => path.relative(ROOT, f);
export const say = (m) => console.log(`\n▶ ${m}`);
export const hms = (t) => `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, "0")}:${(t % 60).toFixed(1).padStart(4, "0")}`;
export const hash = (o) => createHash("sha1").update(JSON.stringify(o)).digest("hex").slice(0, 12);
export const toSec = (v) => {
  if (typeof v === "number") return v;
  const p = String(v).trim().split(":").map(Number);
  if (p.some((x) => Number.isNaN(x))) throw new Error(`Waktu tidak dikenal: "${v}" (pakai detik atau h:mm:ss.s)`);
  return p.reduce((a, x) => a * 60 + x, 0);
};
export const py = (argv) => {
  const r = spawnSync(PY, [TOOLS, ...argv], { cwd: ENGINE, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`sinema_tools.py ${argv[0]} gagal`);
  return r.stdout.trim().split("\n").at(-1);
};
export const slugify = (s) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 40);
export const clean = (w) => w.replace(/[^\p{L}\p{N}'’-]/gu, "").replace(/^[-']+|[-']+$/g, "");
export const normTok = (w) => clean(w).toLowerCase().replace(/’/g, "'");

export const parseSrt = (txt) =>
  txt.replace(/\r/g, "").replace(/^\uFEFF/, "").split(/\n\s*\n/).map((b) => {
    const lines = b.split("\n");
    const i = lines.findIndex((l) => l.includes("-->"));
    const m = i >= 0 && lines[i].match(/(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)/);
    if (!m) return null;
    const t = (h, mi, s, ms) => +h * 3600 + +mi * 60 + +s + +ms / 1000;
    const text = lines.slice(i + 1).join(" ").replace(/<[^>]+>/g, "").replace(/\{[^}]+\}/g, "").replace(/(^|\s)-\s+/g, " ").replace(/\[[^\]]*\]|\([^)]*\)/g, "").trim();
    return text ? { s: t(m[1], m[2], m[3], m[4]), e: t(m[5], m[6], m[7], m[8]), text } : null;
  }).filter(Boolean);
/** Kata dibagi rata (bobot panjang huruf) di dalam rentang [s, e]. */
export const spread = (text, s, e) => {
  const toks = text.split(/\s+/).filter((w) => clean(w));
  const wt = toks.map((w) => clean(w).length + 1.5);
  const tot = wt.reduce((a, b) => a + b, 0) || 1;
  let t = s;
  return toks.map((w, i) => {
    const d = ((e - s) * wt[i]) / tot;
    const o = { w, s: +t.toFixed(3), e: +(t + d * 0.92).toFixed(3) };
    t += d;
    return o;
  });
};
