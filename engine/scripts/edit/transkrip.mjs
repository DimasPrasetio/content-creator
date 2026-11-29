// Transkrip: kata pengisi, glosarium (koreksi salah dengar), label pembicara, dan pemasangan pembicara ke kamera.
import { normTokens } from "../lib.mjs";

export const transkrip = ({ plan, pace, MC, AUD }) => {
  const FILLER = new Set((pace.dropFillers ?? ["eh", "em", "emm", "anu", "hmm"]).map((x) => x.toLowerCase()));
  const norm = (w) => normTokens(w).join("");
  const glossary = Object.fromEntries(Object.entries(plan.glossary ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  /** Terapkan glosarium (koreksi salah dengar dari konteks), pertahankan tanda baca. */
  const fix = (w) => {
    const m = w.match(/^([^\p{L}\p{N}]*)([\p{L}\p{N}][\p{L}\p{N}'-]*)([^\p{L}\p{N}]*)$/u);
    if (!m) return w;
    const g = glossary[m[2].toLowerCase()];
    return g ? m[1] + g + m[3] : w;
  };

  /** Label pembicara mentah (speaker_0, S1, ...) -> A, B, C, D menurut kemunculan pertama; label A-Z dibiarkan (proyek induk/sidecar). */
  const relabel = (words) => {
    const map = new Map();
    for (const w of words) if (w.spk && !/^[A-Z]$/.test(w.spk) && !map.has(w.spk)) map.set(w.spk, null);
    const used = new Set(words.map((w) => w.spk).filter((x) => /^[A-Z]$/.test(x ?? "")));
    let k = 0;
    for (const raw of map.keys()) { while (used.has("ABCDEFGHIJKLMNOPQRSTUVWXYZ"[k])) k++; map.set(raw, "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[k]); used.add(map.get(raw)); }
    return words.map((w) => (w.spk && map.has(w.spk) ? { ...w, spk: map.get(w.spk) } : w));
  };

  /**
   * Pasangkan pembicara dengan tampilan kamera dari gerak mulut: skor = rata-rata gerak mulut di kursi itu saat pembicara bicara
   * dikurangi saat orang lain bicara. Kamera dekat (multikamera, satu wajah) dulu, lalu kursi di rekaman lebar.
   */
  const assignViews = (analysisArr, wordsArr) => {
    const score = (i, j, id) => {
      const a = analysisArr[i], m = a?.seatMouth?.[j];
      if (!m?.length) return 0;
      const off = MC ? plan.sources[i].offset ?? 0 : 0;
      const ws = MC ? wordsArr[AUD] : wordsArr[i];
      let on = 0, nOn = 0, oth = 0, nOth = 0;
      for (const w of ws) {
        if (!w.spk) continue;
        for (let t = w.s; t < w.e; t += 0.1) {
          const k = Math.round((t - off) * a.fps);
          if (k < 0 || k >= m.length) continue;
          if (w.spk === id) (on += m[k]), nOn++;
          else (oth += m[k]), nOth++;
        }
      }
      return nOn ? on / nOn - (nOth ? oth / nOth : 0) : 0;
    };
    // pasangan terbaik (brute force, <= 4 pembicara): tiap slot paling banyak satu pembicara
    const best = (ids, slots) => {
      let top = { sum: -1e9, pick: [] };
      const rec = (k, used, sum, pick) => {
        if (k === ids.length) { if (sum > top.sum) top = { sum, pick: [...pick] }; return; }
        rec(k + 1, used, sum, [...pick, null]);
        slots.forEach((sl, q) => { if (!used.has(q)) { const sc = score(sl.i, sl.j, ids[k]); if (sc > 0.3) rec(k + 1, new Set([...used, q]), sum + sc, [...pick, { ...sl, sc }]); } });
      };
      rec(0, new Set(), 0, []);
      return top.pick;
    };
    const ids = plan.speakers.map((x) => x.id);
    const close = MC ? analysisArr.map((a, i) => ({ i, j: 0, n: a?.seats?.length ?? 0 })).filter((x) => x.n === 1) : [];
    const wideIdx = plan.wide ? plan.wide - 1 : analysisArr.map((a, i) => ({ i, n: a?.seats?.length ?? 0 })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n)[0]?.i;
    const pc = best(ids, close);
    const pw = wideIdx !== undefined ? best(ids, (analysisArr[wideIdx]?.seats ?? []).map((_, j) => ({ i: wideIdx, j }))) : [];
    plan.speakers.forEach((sp, k) => {
      sp.auto = { cam: pc[k] ? pc[k].i + 1 : null, wide: pw[k] ? wideIdx + 1 : null, seat: pw[k] ? pw[k].j + 1 : null,
        skor: { cam: pc[k] ? +pc[k].sc.toFixed(2) : null, seat: pw[k] ? +pw[k].sc.toFixed(2) : null } };
    });
  };
  return { FILLER, norm, glossary, fix, relabel, assignViews };
};
