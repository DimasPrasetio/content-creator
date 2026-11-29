// Tahap 3a mesin edit: linimasa baru dari kalimat terpakai. Potongan per rentang kata (jeda dirapatkan), kamera per
// kalimat (podcast: orang yang bicara; multikamera digeser offset; rekaman layar: layar + jeda dipercepat/dibuang), atau
// linimasa voice over (layar per scene diputar pas durasi scene).
import path from "node:path";
import { readJson } from "../lib.mjs";
import { activityIn } from "../edit_plan.mjs";
import { FPS, fr } from "./dasar.mjs";

/**
 * Podcast: kamera selalu pada SATU orang (yang bicara); pindah bila giliran pembicara baru >= minTurnSec (sahutan pendek
 * "iya", "betul" tidak memindah kamera) dan bidikan sekarang sudah >= minShotSec, atau giliran baru itu sendiri panjang
 * (>= minShotSec: orang yang bicara lama selalu tampil, bidikan sebelumnya minimal minTurnSec). Hasil: Map kalimat -> tampilan.
 */
export const pilihKamera = (order, { VIEWS, spkOf, pace }) => {
  const viewFor = new Map();
  const minShot = pace.minShotSec ?? 2.5, minTurn = pace.minTurnSec ?? 1.0;
  let cur = null, held = 0;
  order.forEach((s, k) => {
    const want = VIEWS.get(spkOf(s)) ?? { cam: null, spk: spkOf(s) };
    let run = 0;
    for (let j = k; j < order.length && spkOf(order[j]) === want.spk; j++) run += order[j].t[1] - order[j].t[0];
    if (!cur || (want.spk !== cur.spk && run >= minTurn && (held >= minShot || (run >= minShot && held >= minTurn)))) { cur = want; held = 0; }
    viewFor.set(s, cur);
    held += s.t[1] - s.t[0];
  });
  return viewFor;
};

export const linimasa = (C) => {
  const { plan, pace, DIAR, MC, LAYAR, SCR, VO, MUSIK, SYNCED, offOf, SC, edir, infos, VT, voWords, srcWords, kept, wordsOf, spkOf, VIEWS, FILLER, norm, L } = C;
  const { warn } = L;
  const snap = (t) => Math.round(t * FPS) / FPS;
  const maxGap = pace.maxGapSec ?? 0.15;
  const keepGap = (pace.keepGapSec ?? [0.04, 0.08])[1];
  // potongan: {src (sumber suara, -1 = tanpa), in, out (detik sumber suara; out-in = durasi tampil), outStart, cam, vin (detik
  // video kamera)}; v0.10: vdur (detik video yang dipakai), speed (dipercepat/diperlambat), hold (frame terakhir ditahan), mute
  const segs = [];
  const wordMap = []; // per kalimat: {s, words: [{w, s, e}] di linimasa baru, start?, end?}
  const speedLabels = []; // rekaman layar: bagian yang dipercepat
  const units = []; // rekaman layar: unit zoom {f0, f1, t0, t1 (detik rekaman layar), s?}
  let cursor = 0;
  const order = kept;
  const viewFor = DIAR ? pilihKamera(order, { VIEWS, spkOf, pace }) : new Map();
  const turnGap = pace.sentenceGapSec ?? 0;
  let camMiss = 0;
  const IDLE = { minGapSec: 1.2, maxOutSec: 2.5, minSpeed: 2, maxSpeed: 12, ...(SC.idle ?? {}) };
  const ACT = LAYAR ? readJson(path.join(edir, `src${SCR + 1}.activity.json`), null) : null;
  let prevEnd = null; // rekaman layar: akhir kalimat sebelumnya {s, src, t} (detik sumber suara)
  if (!VO && !MUSIK) for (const s of order) {
    const ws = wordsOf(s).filter((w) => !(FILLER.has(norm(w.w)) && s.keepFillers !== true));
    if (!ws.length) continue;
    const ranges = [];
    for (const w of ws) {
      const a = w.s - keepGap / 2;
      const b = w.e + keepGap / 2;
      if (ranges.length && a - ranges.at(-1)[1] <= maxGap) ranges.at(-1)[1] = b;
      else ranges.push([a, b]);
    }
    // jeda antar-kalimat alami (podcast): sisakan hening sebelum kalimat, maks sentenceGapSec
    if (turnGap > 0) {
      const all = srcWords[s.src], k0 = all.indexOf(ws[0]);
      const prevE = k0 > 0 ? all[k0 - 1].e : 0;
      ranges[0][0] -= Math.max(0, Math.min(turnGap, ws[0].s - keepGap / 2 - prevE - keepGap / 2));
    }
    // kamera kalimat ini: multikamera = footage lain pada waktu yang sama (digeser offset); rekaman layar = layar (suara dari
    // sumber suara); selain itu footage kalimat itu
    const vw = viewFor.get(s);
    let cam = s.src, seat = null, box = null;
    if (vw && vw.cam !== null && (MC || vw.cam === s.src)) ({ cam, seat = null, box = null } = vw);
    if (LAYAR) cam = SCR;
    const off = SYNCED ? offOf(cam) - offOf(s.src) : 0;
    // jeda napas khusus (punchline): "pause": detik
    if (s.pause) ranges.at(-1)[1] += s.pause;
    // rekaman layar: jeda antar-kalimat saat layar berubah (loading, ketikan panjang) dipercepat berlabel / utuh / dibuang
    if (LAYAR && prevEnd && prevEnd.src === s.src) {
      const g0 = prevEnd.t, g1 = snap(Math.max(0, ranges[0][0])), g = g1 - g0;
      const how = prevEnd.s.after ?? plan.idle ?? IDLE.mode ?? "cepat";
      if (g >= IDLE.minGapSec && how !== "buang") {
        const act = activityIn(ACT, g0 - off, g1 - off);
        if (how === "utuh") {
          segs.push({ src: s.src, in: g0, out: g1, outStart: cursor, cam, vin: +Math.max(0, g0 - off).toFixed(4), seat: null, box: null, vk: `jeda-${s.id}`, on: null });
          units.push({ f0: fr(cursor), f1: fr(cursor + g), t0: g0 - off, t1: g1 - off });
          cursor += g;
        } else if (act.active + act.full >= 2) {
          const sp0 = Math.min(IDLE.maxSpeed, Math.max(IDLE.minSpeed, g / IDLE.maxOutSec));
          const d = Math.max(2 / FPS, snap(g / sp0));
          segs.push({ src: s.src, in: g0, out: g0 + d, outStart: cursor, cam, vin: +Math.max(0, g0 - off).toFixed(4), vdur: +g.toFixed(4), speed: +(g / d).toFixed(4), mute: true, seat: null, box: null, vk: `cepat-${s.id}`, on: null });
          speedLabels.push({ f0: fr(cursor), f1: fr(cursor + d), x: Math.round(g / d) });
          units.push({ f0: fr(cursor), f1: fr(cursor + d), t0: g0 - off, t1: g1 - off });
          cursor += d;
        }
      }
    }
    const sentStart = cursor;
    const mapped = [];
    // rentang waktu master yang terekam kamera pilihan; di luarnya (kamera mulai belakangan / berhenti duluan) bagian itu
    // memakai kamera sumber suara, sisanya tetap kamera pilihan
    const lo = cam !== s.src && !LAYAR ? off : -Infinity, hi = cam !== s.src && !LAYAR ? off + infos[cam].duration - 0.05 : Infinity;
    for (const [a0, b0] of ranges) {
      const a = snap(Math.max(0, a0)), b = snap(Math.min(infos[s.src].duration, b0));
      if (b - a < 1 / FPS) continue;
      const parts = cam === s.src || (a >= lo && b <= hi) ? [[a, b, true]]
        : [[a, Math.min(b, snap(lo)), false], [Math.max(a, snap(lo)), Math.min(b, snap(hi)), true], [Math.max(a, snap(hi)), b, false]].filter(([x, y]) => y - x >= 1 / FPS);
      for (const [pa, pb, inCam] of parts) {
        const c = inCam ? cam : s.src, vin = inCam ? +Math.max(0, pa - off).toFixed(4) : pa, st = inCam ? seat : null, bx = inCam ? box : null;
        if (!inCam) camMiss++;
        const vk = JSON.stringify([c, st, bx]);
        const last = segs.at(-1);
        if (last && last.src === s.src && last.vk === vk && Math.abs(last.out - pa) < 1e-6) last.out = pb;
        else segs.push({ src: s.src, in: pa, out: pb, outStart: cursor + (pa - a), cam: c, vin, seat: st, box: bx, vk, on: inCam ? vw?.spk ?? null : null });
      }
      for (const w of ws) if (w.s >= a0 - 1e-6 && w.e <= b0 + 1e-6) mapped.push({ w: w.w, s: cursor + (w.s - a), e: cursor + (w.e - a) });
      cursor += b - a;
    }
    if (LAYAR && cursor > sentStart) units.push({ f0: fr(sentStart), f1: fr(cursor), t0: ranges[0][0] - off, t1: ranges.at(-1)[1] - off, s });
    prevEnd = { s, src: s.src, t: snap(Math.min(infos[s.src].duration, ranges.at(-1)[1])) };
    wordMap.push({ s, words: mapped });
  }
  if (camMiss) warn(`${camMiss} potongan di luar rekaman kamera pilihan (multikamera): memakai kamera sumber suara`);

  // voice over AI (layar bisu / montase): linimasa = suara; layar per scene = rentang "screen" (otomatis "screenAuto"),
  // diputar pas durasi scene (dipercepat bila panjang; bila pendek diperlambat sampai 0,75x lalu frame terakhir ditahan)
  if (VO) {
    VT.scenes.forEach((sc, k) => {
      const s = plan.sentences[k], st = sc.startFrame / FPS, en = (sc.startFrame + sc.durationFrames) / FPS;
      wordMap.push({ s, words: voWords.get(s.id) ?? [], start: st, end: en });
      if (!LAYAR) return;
      const [a, b] = s.screen ?? s.screenAuto, d = en - st, len = Math.max(0.2, Math.min(infos[SCR].duration, b) - a);
      const speed = len / d >= 0.75 ? len / d : 0.75, used = Math.min(d, len / speed);
      segs.push({ src: -1, in: st, out: en, outStart: st, cam: SCR, vin: a, vdur: +len.toFixed(4), speed: +speed.toFixed(4), ...(d - used > 0.02 ? { hold: +(d - used).toFixed(3) } : {}), mute: true, seat: null, box: null, vk: s.id, on: null });
      if (speed >= 1.5) speedLabels.push({ f0: fr(st), f1: fr(st + used), x: Math.round(speed) });
      units.push({ f0: fr(st), f1: fr(en), t0: a, t1: a + len, s });
    });
    cursor = VT.totalFrames / FPS;
  }
  return { segs, wordMap, speedLabels, units, cursor, ACT };
};
