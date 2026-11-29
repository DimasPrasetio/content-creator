// Mesin Sinema: narator (genre, gender, suara uji), audisi voice, dan narasi ElevenLabs/suara uji macOS (cache per teks+voice).
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ENGINE, config, duration, readJson, run } from "../lib.mjs";
import { hash, spread } from "./alat.mjs";

export const narator = (K) => {
  const { name, spec, prof, W, opt, has } = K;
  const genre = spec.film.genre ?? "action";
  const gender = spec.naratorGender ?? prof.narator?.genre?.[genre] ?? "pria";
  const UJI = has("suara-uji") || spec.suaraUji === true;

  /** Audisi narator (memakai kredit); mengembalikan kode keluar voices.mjs. */
  const audisi = () => {
    const voices = opt("voices");
    if (!voices) throw new Error("--voices=A,B,C wajib (nama di config elevenlabs.voices atau voice_id); cari kandidat: npm run voices -- --library [--gender=..]");
    const teks = opt("teks") ?? (spec.narasi ?? []).map((n) => n.text).join(" ... ");
    if (!teks) throw new Error("--teks wajib bila narasi belum ditulis");
    console.log(`Audisi ${voices.split(",").length} voice × ${teks.length} karakter (memakai kredit).`);
    const r = spawnSync(process.execPath, [path.join(ENGINE, "scripts", "voices.mjs"), `--sample=${voices}`, `--text=${teks}`, ...(spec.profile ? [`--profile=${spec.profile}`] : [])], { cwd: ENGINE, stdio: "inherit" });
    return r.status ?? 0;
  };

  /** Narasi -> [{text, kunci, file, dur, words:[{w,s,e}]}] (cache per teks+voice). estimateOnly: tanpa audio baru. */
  const narasi = async ({ estimateOnly = false } = {}) => {
    const list = spec.narasi ?? [];
    const nd = path.join(W, "narasi");
    mkdirSync(nd, { recursive: true });
    const out = [];
    const estimate = (n) => ({ ...n, file: null, dur: 0.35 + n.text.split(/\s+/).length * 0.36, words: null, est: true });
    if (UJI) {
      const voice = gender === "perempuan" ? "Samantha" : "Daniel";
      for (const n of list) {
        const f = path.join(nd, `uji-${hash([voice, n.text])}.wav`);
        if (!existsSync(f)) {
          const aiff = f.replace(/\.wav$/, ".aiff");
          execFileSync("say", ["-v", voice, "-r", "165", "-o", aiff, n.text]);
          run("ffmpeg", ["-v", "error", "-y", "-i", aiff, "-af", "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse", "-ar", "48000", "-ac", "2", f]);
        }
        const dur = duration(f);
        out.push({ ...n, file: f, dur, words: spread(n.text, 0.03, dur - 0.05), uji: true });
      }
      return out;
    }
    const el = config().elevenlabs ?? {};
    const nar = prof.narator ?? {};
    const want = spec.narator ?? nar[gender];
    const model = nar.model ?? el.model ?? "eleven_v3";
    const vs = nar.settings ?? null;
    const voiceId = want ? (Object.entries(el.voices ?? {}).find(([k]) => k.toLowerCase() === String(want).toLowerCase())?.[1] ?? (/^[A-Za-z0-9]{20}$/.test(want) ? want : null)) : null;
    const keyOf = (n) => hash([n.text, voiceId, model, vs, nar.seed]);
    const missing = list.filter((n) => !voiceId || !existsSync(path.join(nd, `${keyOf(n)}.mp3`)));
    const { alignmentWords } = await import("../eleven.mjs");
    const loadCached = (n) => {
      const f = path.join(nd, `${keyOf(n)}.mp3`);
      const dur = duration(f);
      return { ...n, file: f, dur, words: alignmentWords(readJson(f.replace(/\.mp3$/, ".json")), 0, dur).map(({ w, s, e }) => ({ w, s, e })) };
    };
    if (estimateOnly || !list.length) return list.map((n) => (missing.includes(n) ? estimate(n) : loadCached(n)));
    if (!voiceId) throw new Error(`Narator ${gender} belum dipilih: audisi dulu (npm run sinema -- ${name} --audisi --voices=A,B,C), lalu isi Brands/${spec.profile}/profile.json narator.${gender} (atau sinema.json "narator"). Uji gratis: --suara-uji`);
    if (missing.length) {
      const { quota, ttsWithTimestamps } = await import("../eleven.mjs");
      const chars = missing.reduce((a, n) => a + n.text.length, 0);
      const q = await quota();
      console.log(`  Narasi baru: ${missing.length} kalimat, ${chars} karakter (±${chars} kredit) · sisa kuota ${q.left}`);
      if (q.left < chars) throw new Error("Kuota ElevenLabs tidak cukup untuk narasi.");
      for (const n of missing) {
        const f = path.join(nd, `${keyOf(n)}.mp3`);
        const o = { modelId: model, outputFormat: "mp3_44100_128", ...(vs ? { voiceSettings: vs } : {}), ...(nar.seed !== undefined ? { seed: nar.seed } : {}) };
        const al = await ttsWithTimestamps(voiceId, n.text, o, f);
        writeFileSync(f.replace(/\.mp3$/, ".json"), JSON.stringify(al));
      }
    }
    return list.map(loadCached);
  };
  return { genre, gender, UJI, audisi, narasi };
};
