// Mesin Sinema: props Remotion, timing/storyboard kompatibel posting, preview per shot, storyboard.md, render akhir + posting.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ENGINE, archiveResult, encodeFor, run } from "../lib.mjs";
import { FPS, hms, py, rel, toSec } from "./alat.mjs";

export const keluaran = (K) => {
  const { name, paths, spec, st, prof, PD, genre, gender, UJI, L } = K;
  const propsOf = (tl, cards, video, audio) => {
    const T = st.type ?? {}, S = T.subtitle ?? {}, WM = T.watermark ?? {};
    const wmText = spec.watermark === null ? null : spec.watermark ?? prof.watermark ?? null;
    return {
      name, totalFrames: tl.totalFrames, video, audio,
      layout: st.layout,
      sub: { size: S.size ?? 40, weight: S.weight ?? 900, italic: S.italic !== false, lineHeight: S.lineHeight ?? 1.18, letterSpacing: S.letterSpacing ?? 0, color: S.color ?? "#fff", key: S.key ?? "#F5E14A", emotion: S.emotion ?? "#E8423A", shadow: S.shadow ?? "", keyGlow: S.keyGlow ?? "" },
      watermark: wmText ? { text: wmText.toUpperCase(), size: WM.size ?? 21, weight: WM.weight ?? 400, letterSpacing: WM.letterSpacing ?? "0.6em", opacity: WM.opacity ?? 0.72 } : null,
      shots: tl.shots.map((s) => ({ f0: s.f0, f1: s.f1, zoom: s.zoom, fx: s.fx })),
      cards: cards.map(({ f0, f1, lines }) => ({ f0, f1, lines })),
      fx: { flashFrames: st.fx?.flashFrames ?? 2, whipFrames: Math.round((st.fx?.whipSec ?? 0.25) * FPS) },
      ending: tl.ending,
      outro: tl.outro ? { f0: tl.outro.f0, frames: tl.outro.frames, text: tl.outro.text } : null,
    };
  };
  const writeCompat = (tl, cards, audio) => {
    const words = cards.flatMap((c) => c.words);
    const timing = {
      fps: FPS, totalFrames: tl.totalFrames, audio: audio ?? "audio/none.wav",
      scenes: tl.shots.map((s, k) => ({
        index: k, text: `shot ${s.i} (${s.babak})`, startFrame: s.f0, durationFrames: s.f1 - s.f0,
        words: words.filter((w) => w.f >= s.f0 && w.f < s.f1).map((w) => ({ w: w.raw, f: w.f - s.f0, e: Math.max(w.e, w.f + 3) - s.f0 })),
      })),
    };
    mkdirSync(paths.work, { recursive: true });
    writeFileSync(paths.timing, JSON.stringify(timing));
    const firstDialog = cards.find((c) => c.src === "dialog");
    const coverAt = spec.cover != null ? toSec(spec.cover) : firstDialog ? (firstDialog.words.at(-1).f + 8) / FPS : 1;
    writeFileSync(paths.storyboard, JSON.stringify({ composition: "Sinema", format: "9:16", profile: spec.profile, cover: { at: +coverAt.toFixed(2) }, _doc: "dibuat otomatis oleh npm run sinema (sumber: sinema.json)" }, null, 2) + "\n");
  };

  const remotion = async () => {
    const { bundle } = await import("@remotion/bundler");
    const R = await import("@remotion/renderer");
    await R.ensureBrowser();
    process.stdout.write("  Bundling ... ");
    const serveUrl = await bundle({ entryPoint: path.join(ENGINE, "src", "index.ts"), publicDir: path.join(ENGINE, "public") });
    console.log("OK");
    return { ...R, serveUrl };
  };
  const previews = async (R, props, tl, cards) => {
    const composition = await R.selectComposition({ serveUrl: R.serveUrl, id: "Sinema", inputProps: props });
    const dir = path.join(paths.dir, "preview");
    mkdirSync(dir, { recursive: true });
    const items = [];
    for (const s of tl.shots) {
      const inShot = cards.filter((c) => c.f0 < s.f1 && c.f1 > s.f0);
      const lastF = Math.max(...inShot.flatMap((c) => c.words.filter((w) => w.f < s.f1).map((w) => w.f)), -1);
      const frame = Math.min(s.f1 - 1, lastF >= 0 ? Math.max(s.f0, lastF + 4) : Math.floor((s.f0 + s.f1) / 2));
      const out = path.join(dir, `shot-${String(s.i).padStart(2, "0")}.jpg`);
      await R.renderStill({ composition, serveUrl: R.serveUrl, inputProps: props, frame, output: out, imageFormat: "jpeg", jpegQuality: 80 });
      items.push(`#${s.i} ${s.babak} ${(frame / FPS).toFixed(1)}s=${out}`);
    }
    const board = path.join(dir, "board.jpg");
    py(["board", "--out", board, "--cols", "6", ...items]);
    return board;
  };

  const storyboardMd = (tl, cards, narr, board) => {
    const rows = tl.shots.map((s) => {
      const txt = cards.filter((c) => c.f0 >= s.f0 && c.f0 < s.f1).map((c) => (c.src.startsWith("narasi") ? `🎙 ${c.lines.flat().map((w) => w.w).join(" ")}` : c.lines.flat().map((w) => (w.k === 1 ? `**${w.w}**` : w.k === 2 ? `_${w.w}_` : w.w)).join(" "))).join(" / ");
      const n = tl.narr.filter((x) => x.at * FPS >= s.f0 && x.at * FPS < s.f1).map((x) => `N${x.k}`).join(" ");
      return `| ${s.i} | ${s.babak} | ${hms(s.a)}${s.speed !== 1 ? ` ×${s.speed}` : ""} | ${(s.start).toFixed(2)}-${(s.f1 / FPS).toFixed(2)} | ${txt || "—"} | ${n} | ${[...s.fx, s.zoom[0] !== s.zoom[1] ? `zoom ${s.zoom.join("→")}` : ""].filter(Boolean).join(", ")} | ${s.catatan} |`;
    });
    const chars = narr.filter((n) => n.est).reduce((a, n) => a + n.text.length, 0);
    const md = [
      `# Storyboard ${name}`,
      "",
      `Film: **${spec.film.judul}**${spec.film.tahun ? ` (${spec.film.tahun})` : ""} · genre ${genre} · narator ${gender}${UJI ? " (suara uji macOS)" : ""} · durasi **${tl.total.toFixed(1)} dtk** · ${tl.shots.length} shot`,
      tl.music ? `Musik: ${path.basename(spec.musik.file)} · tempo ${tl.music.tempo} BPM · drop detik lagu ${tl.music.dropSec?.toFixed(2)} jatuh di video ${tl.music.dropAt?.toFixed(2)} dtk` : "Musik: —",
      "",
      "## Narasi (diucapkan)",
      ...tl.narr.map((n) => `${n.k}. "${n.text}" — mulai ${n.at.toFixed(2)} dtk di shot ${n.shot}, ±${n.dur.toFixed(1)} dtk${n.kunci ? ` · kunci: ${n.kunci}` : ""}${n.est ? " (perkiraan)" : ""}`),
      "",
      "## Shot",
      "| # | babak | sumber film | video (dtk) | subtitle (**kunci**, _emosi_, 🎙 narasi) | narasi | efek | catatan |",
      "|---|---|---|---|---|---|---|---|",
      ...rows,
      "",
      `Board: ${rel(board)}`,
      chars ? `\nBiaya saat produksi: narasi ±${chars} kredit ElevenLabs.` : "",
      L.warns ? `\n${L.warns} peringatan (lihat keluaran perintah).` : "",
      `\nSetuju → \`npm run sinema -- ${name}\``,
    ];
    const f = path.join(PD, "storyboard.md");
    writeFileSync(f, md.join("\n") + "\n");
    return f;
  };

  const renderAkhir = async (R, props, tl) => {
    const composition = await R.selectComposition({ serveUrl: R.serveUrl, id: "Sinema", inputProps: props });
    const e = encodeFor(name);
    mkdirSync(paths.resultDir, { recursive: true });
    archiveResult(name);
    const memGB = os.totalmem() / 2 ** 30;
    const memOpts = { offthreadVideoCacheSizeInBytes: Math.round(Math.min(1024, (memGB * 1024) / 8)) * 2 ** 20, ...(memGB < 7 ? { concurrency: memGB < 5 ? 1 : 2 } : {}) };
    let last = -1;
    const t0 = Date.now();
    await R.renderMedia({ composition, serveUrl: R.serveUrl, inputProps: props, ...memOpts, codec: "h264", crf: e.crf, x264Preset: e.preset,
      ...(e.maxrate ? { encodingMaxRate: String(e.maxrate), encodingBufferSize: String(e.bufsize) } : {}),
      pixelFormat: "yuv420p", audioCodec: "aac", audioBitrate: String(e.audioBitrate), outputLocation: paths.result,
      onProgress: ({ progress }) => { const p = Math.floor(progress * 10) * 10; if (p !== last) { last = p; process.stdout.write(`\r  Render ${p}%`); } } });
    console.log(`\n  Selesai: ${rel(paths.result)} (${tl.total.toFixed(1)} dtk, ${Math.round((Date.now() - t0) / 1000)} dtk render)`);
    const pr = run("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height:format=duration", "-of", "csv=p=0", paths.result]).trim().replace(/\n/g, " | ");
    const lu = spawnSync("ffmpeg", ["-hide_banner", "-i", paths.result, "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8" }).stderr.match(/I:\s+(-?[\d.]+) LUFS/g)?.at(-1);
    console.log(`  ffprobe ${pr} · ${lu ?? ""}`);
  };
  const posting = () => {
  if (existsSync(path.join(paths.dir, "posting", "caption.md"))) {
    const po = spawnSync("npm", ["run", "-s", "posting", "--", name], { cwd: ENGINE, encoding: "utf8" });
    po.stdout.split("\n").filter((l) => /OK|GAGAL|Hasil siap/.test(l)).forEach((l) => console.log(`  POST ${l.trim()}`));
  } else console.log("  POST dilewati: tulis Projects/<nama>/posting/caption.md lalu npm run posting -- " + name);
  };
  return { propsOf, writeCompat, remotion, previews, storyboardMd, renderAkhir, posting };
};
