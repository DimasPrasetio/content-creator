// Mesin Sinema: potong film persegi + grading (ffmpeg) dan audio (film + narasi + musik, duck, loudness).
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ENGINE, run } from "../lib.mjs";
import { FPS, hash, py } from "./alat.mjs";

/** Filter grading ffmpeg: style.grade ditimpa sinema.json grade. */
export const gradeVf = (st, spec) => {
  const g = { ...(st.grade ?? {}), ...(spec.grade ?? {}) };
  const sh = g.shadows ?? {}, hi = g.highlights ?? {};
  return [
    `eq=contrast=${g.contrast ?? 1}:saturation=${g.saturation ?? 1}:brightness=${g.brightness ?? 0}:gamma=${g.gamma ?? 1}`,
    `colorbalance=rs=${sh.r ?? 0}:gs=${sh.g ?? 0}:bs=${sh.b ?? 0}:rh=${hi.r ?? 0}:gh=${hi.g ?? 0}:bh=${hi.b ?? 0}`,
    ...(g.sharpen ? [`unsharp=5:5:${g.sharpen}`] : []),
  ].join(",");
};

export const potong = (K) => {
  const { name, paths, spec, st, W, film, filmMtime, active, musikWav, L: { warn } } = K;
  const cut = (tl) => {
    const ac = active();
    const segDir = path.join(W, "seg");
    mkdirSync(segDir, { recursive: true });
    const gv = gradeVf(st, spec);
    const files = [];
    let made = 0;
    for (const s of tl.shots) {
      const n = s.f1 - s.f0;
      const side = Math.floor(Math.min(ac.w, ac.h) / s.scale / 2) * 2;
      const x = Math.round(Math.min(Math.max(ac.x + s.cx * ac.w - side / 2, ac.x), ac.x + ac.w - side));
      const y = Math.round(Math.min(Math.max(ac.y + s.cy * ac.h - side / 2, ac.y), ac.y + ac.h - side));
      const vf = `crop=${side}:${side}:${x}:${y},setpts=(PTS-STARTPTS)/${s.speed},fps=${FPS},scale=1080:1080:flags=lanczos,${gv},tpad=stop_mode=clone:stop_duration=2,format=yuv420p`;
      const f = path.join(segDir, `${hash([film, filmMtime, s.a, n, s.speed, vf, "v1"])}.mp4`);
      if (!existsSync(f)) {
        run("ffmpeg", ["-v", "error", "-y", "-ss", s.a.toFixed(3), "-t", (s.src + 0.4).toFixed(3), "-i", film, "-vf", vf, "-frames:v", String(n), "-an",
          "-c:v", "libx264", "-preset", "veryfast", "-crf", "15", "-g", "30", "-r", String(FPS), f]);
        made++;
      }
      files.push(f);
    }
    const list = path.join(W, "concat.txt");
    writeFileSync(list, files.map((f) => `file '${f}'`).join("\n") + "\n");
    const out = path.join(ENGINE, "public", "media", "sinema", `${name}.mp4`);
    mkdirSync(path.dirname(out), { recursive: true });
    run("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", out]);
    const nf = parseInt(run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", out]).trim());
    if (nf !== tl.filmFrames) warn(`jumlah frame potongan ${nf} ≠ timeline ${tl.filmFrames}`);
    console.log(`  ${tl.shots.length} shot (${made} baru dipotong) -> ${path.relative(ENGINE, out)} · area ${ac.w}x${ac.h}`);
    return `media/sinema/${name}.mp4`;
  };

  const mix = (tl) => {
    const A = st.audio ?? {}, nz = st.narasi ?? {};
    const nwin = tl.narr.map((n) => ({ a: n.at - 0.05, b: n.at + n.dur + (nz.gapAfterSec ?? 0.25) }));
    const env = [];
    for (const s of tl.shots) {
      const lv = s.babak === "montase" ? A.musicMontage ?? 1 : s.babak === "aksi" ? A.musicUnderAction ?? 0.55 : A.musicUnderDialog ?? 0.12;
      env.push([s.start, lv], [Math.max(s.start, s.f1 / FPS - 0.2), lv]);
    }
    const filmEnd = tl.filmFrames / FPS;
    if (tl.outro) env.push([filmEnd, A.musicMontage ?? 1], [tl.total, tl.outro.musicLevel]);
    const specMix = {
      film,
      dur: tl.total,
      out: paths.mix,
      targetLufs: A.targetLufs ?? -14,
      fadeOut: tl.outro ? tl.outro.fadeSec : (tl.ending.flash + tl.ending.fade) / FPS,
      filmFade: tl.outro ? { a: (tl.ending.f0 + tl.ending.whip) / FPS, b: filmEnd } : null,
      segments: tl.shots.map((s) => ({ t0: s.f0 / FPS, s: s.a, len: (s.f1 - s.f0) / FPS, speed: s.speed, gain: s.gain })),
      crossfade: spec.cutCrossfadeSec ?? A.cutCrossfadeSec ?? 0.12, // sambungan audio film antar-shot (equal-power, berpusat di potongan)
      gainRamp: A.cutGainRampSec ?? 0.35, // volume film berpindah pelan antar-babak
      leveler: (spec.filmLeveler ?? A.filmLeveler) === false ? null : { ratio: 0.5, maxDb: 6, ...(spec.filmLeveler ?? A.filmLeveler ?? {}) }, // perata lompatan level antar-shot
      duck: nwin.map((w) => ({ ...w, gain: nz.filmDuck ?? 0.25 })),
      clips: tl.narr.filter((n) => n.file).map((n) => ({ file: n.file, at: n.at, gain: spec.narasiGain ?? 1.3 })),
      music: tl.music ? { file: musikWav(), offset: tl.music.offset, env, duck: nwin.map((w) => ({ ...w, gain: 0.6 })) } : null,
    };
    mkdirSync(paths.work, { recursive: true });
    const sf = path.join(W, "mix.json");
    writeFileSync(sf, JSON.stringify(specMix, null, 1));
    const r = JSON.parse(py(["mix", "--spec", sf]));
    console.log(`  mix ${r.dur} dtk · loudness ${r.lufsSebelum} -> ${r.target} LUFS${tl.music ? ` · musik mulai di detik lagu ${tl.music.offset.toFixed(2)} (drop ${tl.music.dropSec?.toFixed(2)} -> video ${tl.music.dropAt?.toFixed(2)})` : " · tanpa musik"}`);
    const pub = path.join(ENGINE, "public", "audio", `${name}.wav`);
    mkdirSync(path.dirname(pub), { recursive: true });
    copyFileSync(paths.mix, pub);
    return `audio/${name}.wav`;
  };
  return { cut, mix };
};
