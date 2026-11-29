// Tahap 3c mesin edit: ringkasan durasi/tempo, kamera rekaman layar (zoom otomatis), dan timing.json (satu scene per
// kalimat; kompatibel dengan QA, sound.py, posting) beserta bab opsional.
import { activityIn, zoomBox, zoomKeys } from "../edit_plan.mjs";
import { FPS } from "./dasar.mjs";

/** Jeda sebelum kata pertama kalimat (detik) agar scene/objek tidak muncul terlambat. */
export const LEAD = 0.12;

/** Scene per kalimat di linimasa baru: {s, words, start, end}; start = akhir kata sebelumnya atau kata pertama - LEAD. */
export const adegan = (wordMap, lead = LEAD) => wordMap.map(({ s, words, start, end }, k) => {
  const st = start ?? (k === 0 ? 0 : Math.max(wordMap[k - 1].words.at(-1)?.e ?? 0, words[0].s - lead));
  return { s, words, start: st, end: words.length ? words.at(-1).e : end ?? st + 1 };
});

/** Bab opsional (v0.8): kalimat ber-"chapter"; bab pada kalimat yang dibuang pindah ke kalimat terpakai berikutnya. */
export const babKalimat = (sentences, wordMap) => {
  const chapterOf = new Map();
  let pending = null;
  const used = new Set(wordMap.map((x) => x.s));
  for (const s of sentences ?? []) {
    if (s.chapter) pending = s.chapter;
    if (pending && used.has(s)) { chapterOf.set(s, pending); pending = null; }
  }
  return chapterOf;
};

export const waktu = (C) => {
  const { name, plan, S, pace, CV, CW, CH, ASP, SUB_Y0, SC, LAYAR, SCR, VO, MUSIK, DIAR, VT, infos, kept: order, segs, wordMap, speedLabels, units, cursor, ACT, spkOf, L } = C;
  const { warn } = L;
  const total = cursor;
  const totalFrames = VO ? VT.totalFrames : Math.round(total * FPS);
  const nWords = wordMap.reduce((t, x) => t + x.words.length, 0);
  if (MUSIK) console.log(`  montase ${segs.length} potongan mengikuti ketukan (${plan.montage?.tempo ?? "-"}${typeof plan.montage?.tempo === "number" ? " BPM" : ""}) · durasi ${total.toFixed(1)} dtk`);
  else console.log(`  ${order.length} kalimat${VO ? " voice over" : ` dipakai dari ${plan.sentences.length}`} · ${segs.length} potongan${speedLabels.length ? ` (${speedLabels.length} dipercepat)` : ""} · durasi ${total.toFixed(1)} dtk · tempo ${(nWords / total).toFixed(2)} kata/dtk (target ${pace.targetWordsPerSec ?? "-"})`);
  const [d0, d1] = plan.duration ?? pace.duration ?? [0, 1e9]; // klip pendek: edit.json "duration" (mis. [30, 60])
  if (total < d0 || total > d1) warn(`durasi ${total.toFixed(0)} dtk di luar rentang ${d0}-${d1} dtk`);

  // rekaman layar: kamera per unit (kalimat / bagian dipercepat) = kotak bagian layar yang berubah, dirangkai jadi keadaan
  // tenang (zoomKeys); koreksi per kalimat "zoom": [x, y, w, h] | "penuh" | "auto"
  let screenProps = null;
  if (LAYAR) {
    const inf = infos[SCR];
    const same = Math.abs(inf.w / inf.h - ASP) / ASP < 0.12;
    // kanvas lebih sempit dari layar (9:16, 4:5, 1:1): layar tampil di area di bawah brand pojok dan di atas subtitle,
    // agar subtitle tidak menutup bagian yang sedang dikerjakan; zoom memakai rasio area itu
    const area = !same && ASP < inf.w / inf.h ? [0, CV.brand.top + CV.brand.h + 24, CW, SUB_Y0 - 24 - (CV.brand.top + CV.brand.h + 24)] : null;
    const Z = { srcW: inf.w, srcH: inf.h, cw: area ? area[2] : CW, ch: area ? area[3] : CH, maxZoom: SC.zoom?.max ?? 2, pad: SC.zoom?.pad ?? 0.08 };
    const autoZoom = (plan.zoom ?? SC.zoom?.auto ?? true) !== false;
    const zu = units.map((u) => {
      const z = u.s?.zoom;
      let box;
      if (Array.isArray(z)) box = zoomBox(z, { ...Z, pad: 0, fullFrac: 2 });
      else if (z === "penuh") box = [0, 0, 1, 1];
      else box = autoZoom ? zoomBox(activityIn(ACT, u.t0 - 0.5, u.t1).box, Z) : null;
      return { f0: u.f0, f1: u.f1, box };
    });
    screenProps = { w: inf.w, h: inf.h, ...(area ? { area } : {}), ease: Math.round((SC.zoom?.easeSec ?? 0.6) * FPS), bg: S.palette?.bg ?? "#0b0f14",
      keys: zoomKeys(zu, { holdF: Math.round((SC.zoom?.holdSec ?? 2) * FPS), keepWhenNull: !same }) };
  }

  // timing.json (kompatibel dengan QA, sound, posting): satu scene per kalimat (montase musik: per potongan, tanpa kata)
  const scenes = adegan(wordMap);
  const chapterOf = babKalimat(plan.sentences, wordMap);
  const BAB = chapterOf.size ? plan.bab ?? "tanpa" : "tanpa";
  const timing = VO ? VT : {
    fps: FPS, totalFrames, audio: `audio/${name}.wav`, provider: MUSIK ? "musik" : "footage", external: MUSIK ? "musik" : "footage", ...(MUSIK ? { noVoice: true } : {}), style: plan.style, ...(chapterOf.size ? { bab: BAB } : {}),
    scenes: scenes.map(({ s, words, start }, k) => {
      const sf = Math.round(start * FPS);
      const ef = k < scenes.length - 1 ? Math.round(scenes[k + 1].start * FPS) : totalFrames;
      return { index: k, id: s.id, text: words.map((w) => w.w).join(" "), style: "normal", startFrame: sf, durationFrames: Math.max(1, ef - sf), ...(chapterOf.has(s) ? { chapter: chapterOf.get(s) } : {}), ...(DIAR ? { spk: spkOf(s) } : {}),
        words: words.map((w) => ({ w: w.w, f: Math.round(w.s * FPS) - sf, e: Math.round(w.e * FPS) - sf })) };
    }),
  };
  return { total, totalFrames, screenProps, scenes, chapterOf, BAB, timing };
};
