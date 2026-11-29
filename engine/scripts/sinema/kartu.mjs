// Mesin Sinema: kartu subtitle (dialog film + narasi) kata per kata, kata kunci & emosi (perhitungan murni).
import { FPS, clean, normTok, spread } from "./alat.mjs";

/** tl = hasil plan; fw = kata film [{w,s,e}] (words.json). */
export const buildCards = (tl, { spec, st, fw }) => {
  const S = st.type?.subtitle ?? {};
  const maxW = S.wordsPerLine?.[1] ?? 4, maxC = S.maxChars ?? 22, maxL = S.lines ?? 2;
  const words = [];
  for (const s of tl.shots) {
    if (s.sub === false) continue;
    const t0 = s.start, t1 = s.f1 / FPS;
    if (typeof s.sub === "string") {
      for (const w of spread(s.sub, t0 + 0.12, t1 - 0.25)) words.push({ ...w, src: "dialog", shot: s.i });
      continue;
    }
    for (const w of fw) {
      const mid = (w.s + w.e) / 2;
      if (mid < s.a || mid >= s.a + s.src) continue;
      words.push({ w: w.w, s: t0 + (w.s - s.a) / s.speed, e: Math.min(t1, t0 + (w.e - s.a) / s.speed), src: "dialog", shot: s.i });
    }
  }
  const nwin = tl.narr.map((n) => [n.at - 0.1, n.at + n.dur + 0.1]);
  const dialog = words.filter((w) => !nwin.some(([a, b]) => w.s >= a && w.s < b));
  const nar = tl.narr.flatMap((n) => (n.words ?? spread(n.text, 0.03, n.dur - 0.05)).map((w) => ({ w: w.w, s: n.at + w.s, e: n.at + w.e, src: `narasi${n.k}`, kunci: n.kunci })));
  const seq = [...dialog, ...nar].filter((w) => clean(w.w)).sort((a, b) => a.s - b.s);
  const layout = (ws) => {
    const lines = [[]];
    for (const w of ws) {
      const ln = lines.at(-1);
      const len = ln.map((x) => clean(x.w)).join(" ").length + clean(w.w).length + 1;
      if (ln.length && (ln.length >= maxW || len > maxC)) lines.push([w]);
      else ln.push(w);
    }
    return lines;
  };
  const cards = [];
  let cur = [];
  const flush = () => cur.length && (cards.push(cur), (cur = []));
  for (const w of seq) {
    const last = cur.at(-1);
    if (last && (w.src !== last.src || w.s - last.e > 0.7 || /[.!?…]["']?$/.test(last.w) || layout([...cur, w]).length > maxL)) flush();
    cur.push(w);
  }
  flush();
  // kata kunci: daftar "kunci" sinema.json / narasi.kunci; selain itu ujung kalimat (+ kata pendek sebelumnya)
  const phrases = (list) => (list ?? []).map((p) => String(p).split(/\s+/).map(normTok).filter(Boolean)).filter((p) => p.length);
  const globalKey = phrases(spec.kunci), emo = phrases(spec.emosi);
  const mark = (toks, list, val, kind) => {
    let n = 0;
    for (const p of list)
      for (let i = 0; i + p.length <= toks.length; i++)
        if (p.every((x, j) => toks[i + j] === x)) for (let j = 0; j < p.length; j++) if (!kind[i + j]) (kind[i + j] = val), n++;
    return n;
  };
  return cards.map((c, ci) => {
    const toks = c.map((w) => normTok(w.w));
    const kind = c.map(() => 0);
    mark(toks, emo, 2, kind);
    const nk = c[0].src.startsWith("narasi") ? phrases(c[0].kunci ? [c[0].kunci] : []) : [];
    const n = mark(toks, [...nk, ...globalKey], 1, kind);
    if (!n && !kind.some((k) => k) && S.autoKey === "ujung" && (!c[0].src.startsWith("narasi") || !nk.length)) {
      const L = c.length - 1;
      kind[L] = 1;
      if (L > 0 && clean(c[L - 1].w).length <= 3) kind[L - 1] = 1;
    }
    const next = cards[ci + 1];
    const f0 = Math.round(c[0].s * FPS);
    const end = Math.min(c.at(-1).e + 0.45, next ? next[0].s - 0.04 : Infinity, tl.ending.f0 / FPS);
    const f1 = Math.max(f0 + 6, Math.round(end * FPS));
    const ws = c.map((w, i) => ({ w: clean(w.w), raw: w.w, f: Math.max(f0, Math.round(w.s * FPS)), e: Math.round(w.e * FPS), k: kind[i] }));
    return { f0, f1, src: c[0].src, lines: layout(ws).map((ln) => ln.map(({ w, f, k }) => ({ w, f, k }))), words: ws };
  });
};
