// Grading terkalibrasi per sumber: rantai filter ffmpeg dari parameter kurva/saturasi/WB/vignette, dikoreksi berulang
// menuju target luma & chroma kulit style.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { ENGINE } from "../lib.mjs";
import { PY, clamp } from "./dasar.mjs";

/** Rantai filter grading dari parameter: kurva (titik hitam/median/putih sumber -> keluaran), saturasi, WB, vignette. */
export const buildChain = (q) => {
  const pts = [[0, Math.max(0, q.out[0] - q.src[0] * 0.6)], [q.src[0], q.out[0]], [q.src[1], q.out[1]], [q.src[2], q.out[2]], [1, Math.min(1, q.out[2] + (1 - q.src[2]) * 0.5 + 0.02)]];
  const curve = pts.filter((p, k) => k === 0 || p[0] > pts[k - 1][0] + 0.01).map(([x, y]) => `${x.toFixed(3)}/${clamp(y, 0, 1).toFixed(3)}`).join(" ");
  const parts = [`curves=all='${curve}'`, `eq=saturation=${q.sat.toFixed(3)}`];
  if (q.wb) parts.push(`colorchannelmixer=rr=${q.wb[0].toFixed(3)}:bb=${q.wb[1].toFixed(3)}`);
  if (q.vig) parts.push(`vignette=angle=${q.vig.toFixed(3)}`);
  return parts.join(",");
};

export const buatKalibrasi = ({ S, analysis, segs, srcNorm, faceAt, cropFor }) => {
  const G = S.grade?.targets ?? {};
  /**
   * Kalibrasi berulang per sumber: terapkan rantai ke frame contoh (bagian yang dipakai), ukur, koreksi titik kurva &
   * saturasi menuju target style (luma p1/p50/p99, chroma kulit), maks 4 putaran. Cahaya/kamera tiap footage berbeda,
   * jadi koreksinya juga berbeda, tapi hasil akhirnya seragam.
   */
  const calibrate = (i) => {
    if (S.grade?.applyTo === "none") return { chain: "null", measured: null, iters: 0 };
    const c = analysis[i].color;
    const tb = G.lumaP1 ?? 0.075, tm = G.lumaP50 ?? 0.3, tw = G.lumaP99 ?? 0.64;
    const mine = segs.filter((s) => s.cam === i);
    if (!mine.length) return { chain: "null", measured: null, iters: 0 }; // footage tidak dipakai di potongan mana pun
    const all = mine.map((s) => s.vin + (s.out - s.in) / 2);
    const times = all.length <= 6 ? all : Array.from({ length: 6 }, (_, k) => all[Math.round((k * (all.length - 1)) / 5)]);
    const faces = times.map((t) => { const f = faceAt(i, t); return f ? [f[1], f[2], f[3], f[4]] : null; });
    const cr = mine.length ? cropFor(mine[Math.floor(mine.length / 2)]) : null;
    const sb = clamp(c.lumaP1, 0, 0.2), sm = clamp(c.lumaP50, sb + 0.05, 0.85), sw = clamp(c.lumaP99, sm + 0.05, 1);
    const q = { src: [sb, sm, sw], out: [tb, tm, tw], sat: G.saturationScale ?? 0.72, wb: null, vig: G.vignette ? (Math.PI / 4) * clamp(G.vignette / 0.2, 0.3, 1.2) : 0 };
    const wl = c.whiteLab;
    if (wl && ["neutral", "warm"].includes(G.whiteBalance ?? "neutral") && (Math.abs(wl[1]) > 1.5 || Math.abs(wl[2] - 1.5) > 3))
      q.wb = [clamp(1 - wl[1] * 0.006 - wl[2] * 0.003, 0.92, 1.08), clamp(1 + (wl[2] - 1.5) * 0.007, 0.92, 1.08)];
    // "warm" (mis. Kilas): netralkan dulu, lalu hangatkan sedikit (merah naik, biru turun)
    if (G.whiteBalance === "warm") q.wb = [clamp((q.wb?.[0] ?? 1) * 1.03, 0.92, 1.1), clamp((q.wb?.[1] ?? 1) * 0.95, 0.88, 1.08)];
    const satTarget = (c.sat ?? 0.3) * (G.saturationScale ?? 0.72);
    let m = null;
    let it = 0;
    for (; it < 4; it++) {
      const a = ["--src", srcNorm(i), "--chain", buildChain(q), "--times", times.map((t) => t.toFixed(3)).join(","), "--faces", JSON.stringify(faces)];
      if (cr) a.push("--window", `${cr.x},${cr.w}`);
      m = JSON.parse(execFileSync(PY, [path.join(ENGINE, "scripts", "edit_grade.py"), ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
      const eL = [tb - m.lumaP1, tm - m.lumaP50, tw - m.lumaP99];
      const skinOk = !G.skinChroma || !m.skinChroma || Math.abs(m.skinChroma - G.skinChroma) < 2.5;
      if (eL.every((e, k) => Math.abs(e) < [0.012, 0.015, 0.03][k]) && skinOk) break;
      q.out = q.out.map((o, k) => clamp(o + eL[k] * 0.9, k ? q.out[k - 1] + 0.03 : 0, 1));
      const sr = G.skinChroma && m.skinChroma ? G.skinChroma / Math.max(2, m.skinChroma) : satTarget / Math.max(0.02, m.sat);
      q.sat = clamp(q.sat * Math.pow(sr, 0.85), 0.4, 1.3);
    }
    return { chain: buildChain(q), measured: m, iters: it + 1 };
  };
  return { G, calibrate };
};
