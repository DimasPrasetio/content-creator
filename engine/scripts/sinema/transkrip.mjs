// Mesin Sinema tahap 2: transkrip kata per kata rentang kandidat (ElevenLabs Scribe, kredit) atau gratis dari SRT.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { LOCAL_CONFIG, config, readJson, run } from "../lib.mjs";
import { hash, hms, parseSrt, rel, say, spread, toSec } from "./alat.mjs";

export const transkrip = async (K) => {
  const { spec, W, PD, film, WORDS, filmMtime, filmDur, has } = K;
  const writeTranscriptMd = (words, ranges) => {
    const lines = [`# Transkrip ${spec.film.judul} (waktu film)\n`, "Sumber: " + (spec.film.srt ? "file SRT" : "ElevenLabs Scribe") + ". Pilih kalimat untuk shots di sinema.json.\n"];
    for (const r of ranges) {
      lines.push(`\n## ${r.id ?? "rentang"} · ${hms(r.a)}-${hms(r.b)}${r.isi ? ` · ${r.isi}` : ""}\n`);
      let cur = [];
      const flush = () => {
        if (cur.length) lines.push(`- [${hms(cur[0].s)}-${hms(cur.at(-1).e)}] ${cur.map((x) => x.w).join(" ")}`);
        cur = [];
      };
      for (const w of words.filter((x) => x.s >= r.a && x.s < r.b)) {
        if (cur.length && (w.s - cur.at(-1).e > 0.8 || cur.length >= 14)) flush();
        cur.push(w);
        if (/[.!?…]["']?$/.test(w.w)) flush();
      }
      flush();
    }
    const f = path.join(PD, "transkrip.md");
    writeFileSync(f, lines.join("\n") + "\n");
    return f;
  };
  const kandidatRanges = () => {
    const rs = (spec.kandidat ?? []).map((k, i) => ({ id: k.id ?? `k${i + 1}`, isi: k.isi, a: toSec(k.t[0]), b: Math.min(filmDur, toSec(k.t[1])) })).sort((x, y) => x.a - y.a);
    const merged = [];
    for (const r of rs) {
      const last = merged.at(-1);
      if (last && r.a <= last.b + 2) (last.b = Math.max(last.b, r.b)), (last.id += `+${r.id}`);
      else merged.push({ ...r });
    }
    return merged;
  };
  const audioChunk = (a, len, file) =>
    run("ffmpeg", ["-v", "error", "-y", "-ss", a.toFixed(3), "-t", len.toFixed(3), "-i", film, "-map", "0:a:0", "-ac", "1", "-ar", "16000", "-b:a", "48k", file]);

  const lang = spec.film.bahasa ?? "en";
  if (spec.film.srt) {
    say("Transkrip dari SRT (gratis)");
    const cues = parseSrt(readFileSync(spec.film.srt, "utf8"));
    const words = cues.flatMap((c) => spread(c.text, c.s, c.e));
    writeFileSync(WORDS, JSON.stringify(words));
    const ranges = kandidatRanges();
    const f = writeTranscriptMd(words, ranges.length ? ranges : [{ id: "film", a: 0, b: filmDur }]);
    console.log(`  ${cues.length} baris, ${words.length} kata -> ${rel(f)} (waktu kata = perkiraan rata per baris SRT)`);
    return;
  }
  const ranges = kandidatRanges();
  if (!ranges.length) throw new Error('Isi "kandidat" di sinema.json dulu: [{"id":"konfrontasi","t":["1:02:10","1:04:00"],"isi":"..."}] (dari --analyze + konteks.md)');
  const minutes = ranges.reduce((a, r) => a + (r.b - r.a), 0) / 60;
  const rate = config().sinema?.sttCreditsPerMin ?? null;
  const est = rate ? Math.ceil(minutes * rate) : null;
  console.log(`  ${ranges.length} rentang, total ${minutes.toFixed(1)} menit audio · ${rate ? `±${est} kredit (tarif terukur ${rate}/menit)` : "tarif belum diukur (jalankan --ukur, ±60 dtk audio)"}`);
  if (has("estimate")) return;
  const { quota, transcribe } = await import("../eleven.mjs");
  const sttDir = path.join(W, "stt");
  mkdirSync(sttDir, { recursive: true });
  const doChunk = async (a, b) => {
    const key = hash([film, filmMtime, a, b, lang, "scribe_v2"]);
    const jf = path.join(sttDir, `${key}.json`);
    if (existsSync(jf)) return readJson(jf);
    const af = path.join(sttDir, `${key}.mp3`);
    audioChunk(a, b - a, af);
    const ws = (await transcribe(af, lang)).map((w) => ({ w: w.w, s: +(w.s + a).toFixed(3), e: +(w.e + a).toFixed(3), p: w.p }));
    writeFileSync(jf, JSON.stringify(ws));
    return ws;
  };
  if (has("ukur")) {
    const r = ranges[0];
    const b = Math.min(r.b, r.a + 60);
    const q0 = await quota();
    await doChunk(r.a, b);
    const q1 = await quota();
    const per = +(((q1.used - q0.used) / ((b - r.a) / 60)) || 0).toFixed(1);
    const lc = readJson(LOCAL_CONFIG, {});
    lc.sinema = { ...(lc.sinema ?? {}), sttCreditsPerMin: per };
    writeFileSync(LOCAL_CONFIG, JSON.stringify(lc, null, 2) + "\n");
    console.log(`  Terukur: ${q1.used - q0.used} kredit untuk ${(b - r.a).toFixed(0)} dtk -> ${per} kredit/menit (disimpan). Semua kandidat: ±${Math.ceil(per * minutes)} kredit, sisa kuota ${q1.left}.`);
    return;
  }
  const q = await quota();
  if (est && q.left < est * 1.1) throw new Error(`Kuota ElevenLabs tidak cukup: perlu ±${est}, sisa ${q.left}. Persempit kandidat atau pakai --srt.`);
  say(`Transkrip ${minutes.toFixed(1)} menit (ElevenLabs Scribe)`);
  const all = [];
  for (const r of ranges)
    for (let a = r.a; a < r.b - 0.5; a += 300) {
      const ws = await doChunk(a, Math.min(r.b, a + 300));
      for (const w of ws) if (!all.length || w.s >= all.at(-1).e - 0.02) all.push(w);
    }
  writeFileSync(WORDS, JSON.stringify(all));
  const q2 = await quota();
  const f = writeTranscriptMd(all, ranges);
  console.log(`  ${all.length} kata -> ${rel(f)} · kredit terpakai ${q2.used - q.used}, sisa ${q2.left}`);
};
