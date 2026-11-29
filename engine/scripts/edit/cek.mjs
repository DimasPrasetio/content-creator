// Tahap 6 mesin edit: cek rencana terhadap style (porsi & panjang B-roll, layar tanpa perubahan terlalu lama).
import { FPS, say } from "./dasar.mjs";

export const cekGaya = (C) => {
  const { S, pace, visuals, objects, cuts, shots, screenProps, speedLabels, totalFrames, L } = C;
  const { warn } = L;
  say("4 Cek ritme & porsi style");
  const brollF = visuals.filter((v) => v.mode === "broll").reduce((t, v) => t + (v.f1 - v.f0), 0);
  const share = brollF / totalFrames;
  const [b0, b1] = S.broll?.share ?? [0, 1];
  console.log(`  B-roll ${Math.round(share * 100)}% (style ${Math.round(b0 * 100)}-${Math.round(b1 * 100)}%) · ${cuts.length} potongan · ${objects.length} objek visual`);
  if (share < b0 - 0.05 || share > b1 + 0.05) warn(`porsi B-roll ${Math.round(share * 100)}% di luar style`);
  const [l0, l1] = S.broll?.lengthSec ?? [0, 99];
  for (const v of visuals.filter((x) => x.mode === "broll")) {
    const d = (v.f1 - v.f0) / FPS;
    if (d < l0 - 0.3 || d > l1 + 0.5) warn(`${v.id}: B-roll ${d.toFixed(1)} dtk (style ${l0}-${l1})`);
  }
  // layar diam: rentang > 2 dtk tanpa potongan, objek baru, atau pergantian visual
  const typing = objects.filter((o) => o.type === "prompt").flatMap((o) => Array.from({ length: Math.max(0, Math.floor((o.until - o.at) / FPS)) }, (_, i) => o.at + i * FPS));
  const events = [...typing, ...cuts.map((c) => c.f0), ...objects.map((o) => o.at), ...objects.filter((o) => o.type === "clip").flatMap((o) => Array.from({ length: Math.floor((o.until - o.at) / FPS) }, (_, i) => o.at + (i + 1) * FPS)), ...objects.flatMap((o) => [...(o.items ?? []), ...(o.rows ?? []), ...(o.bubbles ?? [])].map((x) => x.at)), ...visuals.map((v) => v.f0)].sort((a, b) => a - b);
  let lastEv = 0;
  const still = pace.maxStillSec ?? 2.2;
  const zoomEv = (screenProps?.keys ?? []).map((k) => k.f0), speedEv = speedLabels.flatMap((x) => Array.from({ length: Math.max(1, Math.floor((x.f1 - x.f0) / FPS)) }, (_, i) => x.f0 + i * FPS));
  for (const e of [...events, ...shots.map((x) => x.f0), ...zoomEv, ...speedEv, totalFrames].sort((a, b) => a - b)) { if (e - lastEv > still * FPS) warn(`layar tanpa perubahan ${((e - lastEv) / FPS).toFixed(1)} dtk (${(lastEv / FPS).toFixed(1)}-${(e / FPS).toFixed(1)})`); lastEv = Math.max(lastEv, e); }
};
