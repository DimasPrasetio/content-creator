// Tahap 4 mesin edit: potong A-roll per kelompok 30 potongan (grading terkalibrasi, kamera wajah rekaman layar), audio
// suara bersih + loudness ke target style; cache cut.json. Juga menulis timing.json (selain voice over).
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ENGINE, duration, readJson, run } from "../lib.mjs";
import { FPS, PY, clamp, median, say, sha } from "./dasar.mjs";

/** Berkas antara hasil potong (dipakai juga oleh render). */
export const berkasPotong = (edir) => ({
  facecamFile: path.join(edir, "facecam.mp4"),
  arollFile: path.join(edir, "aroll.mp4"),
  voiceRaw: path.join(edir, "voice-raw.wav"),
});

export const potong = (C) => {
  const { plan, S, paths, edir, segs, infos, analysis, KIND, NARASI, FC, SCR, LAYAR, VO, MUSIK, CW, CH, offOf, srcNorm, srcWav, cropFor, calibrate, G, total, totalFrames, timing, startAt, L } = C;
  const { warn } = L;
  const { facecamFile, arollFile, voiceRaw } = berkasPotong(edir);
  const cutKey = sha([segs, plan.sources, infos.map((x) => x.key), S.grade, analysis.map((a) => a.color), FPS, KIND, NARASI, FC, 4]);
  if (startAt <= 0 && (readJson(path.join(edir, "cut.json"), {}).key !== cutKey || !existsSync(arollFile) || (FC >= 0 && !existsSync(facecamFile)) || (MUSIK && !existsSync(paths.voice)))) {
    say(`3 Potong ${segs.length} bagian + grading terkalibrasi`);
    const cal = plan.sources.map((_, i) => calibrate(i));
    const chains = cal.map((x) => x.chain);
    cal.forEach((x, i) => console.log(`  grading src${i + 1} (${x.iters} putaran): ${x.chain}\n    terukur: luma ${x.measured?.lumaP1}/${x.measured?.lumaP50}/${x.measured?.lumaP99} · kulit chroma ${x.measured?.skinChroma} (target ${G.lumaP1}/${G.lumaP50}/${G.lumaP99} · ${G.skinChroma})`));
    // dikerjakan per kelompok 30 potongan (tiap potongan = input dengan seek akurat), lalu disambung tanpa encode ulang
    const parts = [];
    for (let g = 0; g < segs.length; g += 30) {
      const group = segs.slice(g, g + 30);
      // v0.10: vdur = detik video yang dipakai, speed = dipercepat/diperlambat, hold = frame terakhir ditahan (tpad)
      const vdOf = (s) => s.vdur ?? (s.out - s.in) * (s.speed ?? 1);
      const inV = group.flatMap((s) => ["-ss", Math.max(0, s.vin).toFixed(4), "-t", (vdOf(s) + (s.speed || s.hold ? 0.05 : 0)).toFixed(4), "-i", srcNorm(s.cam)]);
      const fc = group.map((s, k) => {
        const cr = cropFor(s), inf = infos[s.cam];
        const geo = cr ? `crop=${cr.w}:${cr.h}:${cr.x}:${cr.y},scale=${CW}:${CH},` : inf.screen ? "" : inf.w !== CW || inf.h !== CH ? `scale=${CW}:${CH},` : "";
        const pts = s.speed && s.speed !== 1 ? `setpts=(PTS-STARTPTS)/${s.speed},` : "";
        const pad = s.hold || s.speed ? `tpad=stop_mode=clone:stop_duration=${((s.hold ?? 0) + 0.2).toFixed(3)},` : "";
        return `[${k}:v]${geo}${chains[s.cam]},setsar=1,${pts}fps=${FPS},${pad}trim=end_frame=${Math.round((s.out - s.in) * FPS)},setpts=PTS-STARTPTS[v${k}]`;
      });
      fc.push(`${group.map((_, k) => `[v${k}]`).join("")}concat=n=${group.length}:v=1:a=0[v]`);
      const part = path.join(edir, `aroll-${g / 30}.mp4`);
      run("ffmpeg", ["-v", "error", "-y", ...inV, "-filter_complex", fc.join(";"), "-map", "[v]", "-c:v", "libx264", "-preset", "veryfast", "-crf", LAYAR ? "12" : "14", "-pix_fmt", "yuv420p", "-color_range", "tv", "-r", String(FPS), part]);
      parts.push(part);
      // kamera wajah (rekaman layar): potongan yang sama dari kamera wajah, persegi di sekitar wajah, 480x480
      if (FC >= 0) {
        const fi = infos[FC], fs = (analysis[FC].face ?? []).filter(Boolean);
        const side = Math.round(Math.min(fi.w, fi.h, Math.max(fi.h * 0.35, median(fs, (f) => f[4], 0.5) * fi.h * 2.2)) / 2) * 2;
        const cx = median(fs, (f) => f[1] + f[3] / 2, 0.5) * fi.w, cy = median(fs, (f) => f[2] + f[4] / 2, 0.45) * fi.h;
        const crop = `crop=${side}:${side}:${Math.round(clamp(cx - side / 2, 0, fi.w - side))}:${Math.round(clamp(cy - side * 0.45, 0, fi.h - side))},scale=480:480`;
        const shift = offOf(SCR) - offOf(FC);
        const inF = group.flatMap((s) => ["-ss", clamp(s.vin + shift, 0, Math.max(0, fi.duration - 0.2)).toFixed(4), "-t", (vdOf(s) + 0.05).toFixed(4), "-i", srcNorm(FC)]);
        const ff = group.map((s, k) => `[${k}:v]${crop},setsar=1,${s.speed && s.speed !== 1 ? `setpts=(PTS-STARTPTS)/${s.speed},` : ""}fps=${FPS},tpad=stop_mode=clone:stop_duration=${((s.hold ?? 0) + 0.3).toFixed(3)},trim=end_frame=${Math.round((s.out - s.in) * FPS)},setpts=PTS-STARTPTS[v${k}]`);
        ff.push(`${group.map((_, k) => `[v${k}]`).join("")}concat=n=${group.length}:v=1:a=0[v]`);
        run("ffmpeg", ["-v", "error", "-y", ...inF, "-filter_complex", ff.join(";"), "-map", "[v]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS), part.replace(/\.mp4$/, ".cam.mp4")]);
      }
      if (VO || MUSIK) continue; // suara dari voice over (npm run voice) / tanpa narasi
      // audio kelompok yang sama: potongan + fade 8 ms (tanpa klik); bagian bisu (dipercepat) = hening
      const inA = group.flatMap((s) => (s.mute || s.src < 0 ? ["-f", "lavfi", "-t", (s.out - s.in + 0.05).toFixed(4), "-i", "anullsrc=r=48000:cl=mono"] : ["-ss", s.in.toFixed(4), "-t", (s.out - s.in).toFixed(4), "-i", srcWav(s.src)]));
      const fa = group.map((s, k) => { const d = s.out - s.in; return `[${k}:a]atrim=0:${d.toFixed(4)},asetpts=PTS-STARTPTS,afade=t=in:d=0.008,afade=t=out:st=${Math.max(0, d - 0.008).toFixed(4)}:d=0.008,apad=whole_dur=${d.toFixed(4)}[a${k}]`; });
      fa.push(`${group.map((_, k) => `[a${k}]`).join("")}concat=n=${group.length}:v=0:a=1[a]`);
      run("ffmpeg", ["-v", "error", "-y", ...inA, "-filter_complex", fa.join(";"), "-map", "[a]", "-ar", "48000", "-ac", "1", part.replace(/\.mp4$/, ".wav")]);
    }
    const list = path.join(edir, "aroll.txt");
    writeFileSync(list, parts.map((p) => `file '${p}'`).join("\n"));
    run("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", arollFile]);
    if (FC >= 0) {
      const clist = path.join(edir, "facecam.txt");
      writeFileSync(clist, parts.map((p) => `file '${p.replace(/\.mp4$/, ".cam.mp4")}'`).join("\n"));
      run("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", clist, "-c", "copy", facecamFile]);
    }
    if (VO || MUSIK) {
      // voice over AI: suara = Projects/<nama>/voice.wav dari npm run voice; montase musik: narasi hening sepanjang video
      if (MUSIK) run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", (totalFrames / FPS).toFixed(3), "-c:a", "pcm_s16le", paths.voice]);
      const vd = duration(arollFile);
      console.log(`  A-roll ${vd.toFixed(2)} dtk · ${MUSIK ? "tanpa narasi (musik)" : `voice over ${duration(paths.voice).toFixed(2)} dtk`}`);
      if (Math.abs(vd - totalFrames / FPS) > 0.1) warn(`durasi A-roll ${vd.toFixed(2)} ≠ linimasa ${(totalFrames / FPS).toFixed(2)}`);
      writeFileSync(path.join(edir, "cut.json"), JSON.stringify({ key: cutKey, chains, calibration: cal.map((x) => x.measured) }, null, 2));
    } else {
      const alist = path.join(edir, "voice.txt");
      writeFileSync(alist, parts.map((p) => `file '${p.replace(/\.mp4$/, ".wav")}'`).join("\n"));
      run("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", alist, "-c", "copy", voiceRaw]);
      // suara: bersihkan sesuai noise footage, de-ess, kompresi ringan, loudness linear ke target style (2 tahap)
      const floor = Math.max(...analysis.map((a) => a.audio?.noiseFloorDb ?? -70));
      const A = S.audio ?? {};
      const chain = ["highpass=f=80"];
      if (floor > -52) chain.push(`afftdn=nr=${floor > -40 ? 14 : 9}:nf=${clamp(Math.round(floor), -80, -20)}`);
      if ((A.voice ?? []).includes("deess")) chain.push("deesser=i=0.35");
      chain.push("acompressor=threshold=0.125:ratio=2.5:attack=8:release=120:makeup=1.4");
      const pre = chain.join(",");
      const meas = execFileSync("sh", ["-c", `ffmpeg -hide_banner -i "${voiceRaw}" -af "${pre},loudnorm=I=${A.lufs ?? -15}:TP=${A.truePeak ?? -1.5}:LRA=7:print_format=json" -f null - 2>&1 | sed -n '/^{/,/^}/p'`], { encoding: "utf8" });
      const m = JSON.parse(meas);
      run("ffmpeg", ["-v", "error", "-y", "-i", voiceRaw, "-af", `${pre},loudnorm=I=${A.lufs ?? -15}:TP=${A.truePeak ?? -1.5}:LRA=7:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`, "-ar", "44100", "-ac", "1", paths.voice]);
      const vd = duration(arollFile), ad = duration(paths.voice);
      console.log(`  A-roll ${vd.toFixed(2)} dtk · suara ${ad.toFixed(2)} dtk (selisih ${Math.abs(vd - ad).toFixed(3)}) · pembersih noise ${floor > -52 ? "aktif" : "tidak perlu"} (floor ${floor} dBFS)`);
      if (Math.abs(vd - total) > 0.1) warn(`durasi A-roll ${vd.toFixed(2)} ≠ linimasa ${total.toFixed(2)}`);
      // ukur hasil grading terhadap target
      const gm = JSON.parse(execFileSync(PY, [path.join(ENGINE, "scripts", "edit_analyze.py"), "--src", arollFile, "--out", path.join(edir, "aroll.analysis.json"), "--fps", "2"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
      writeFileSync(path.join(edir, "cut.json"), JSON.stringify({ key: cutKey, chains, calibration: cal.map((x) => x.measured), grade: gm.color }, null, 2));
    }
  }
  if (!VO) writeFileSync(paths.timing, JSON.stringify(timing, null, 2));
};
