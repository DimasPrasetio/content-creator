// Tahap 5 mesin edit: data visual untuk komposisi Edit (props.json): potongan punch-in, jejak wajah di kanvas, bidikan &
// nama pembicara, objek visual per kata, subtitle karaoke, judul; plus storyboard untuk sound.py & QA.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ENGINE, duration, run } from "../lib.mjs";
import { FPS, fr } from "./dasar.mjs";
import { cariKata } from "./validasi.mjs";
import { LEAD } from "./waktu.mjs";

/** Subtitle karaoke: potongan cw0-cw1 kata per scene, putus di tanda baca / jeda > 0,35 dtk / teks terlalu panjang. */
export const potongSubtitle = (scenes, { cw0, cw1, LAND }) => {
  const subs = [];
  for (const { words } of scenes) {
    let cur = [];
    const flush = () => { if (cur.length) subs.push({ f0: fr(cur[0].s), f1: fr(cur.at(-1).e + 0.1), words: cur.map((w) => ({ w: w.w, f0: fr(w.s), f1: fr(w.e) })) }); cur = []; };
    words.forEach((w) => {
      const len = cur.map((x) => x.w).join(" ").length + w.w.length;
      if (cur.length >= cw1 || (cur.length >= cw0 && len > (LAND ? 40 : 26)) || (cur.length && w.s - cur.at(-1).e > 0.35)) flush();
      cur.push(w);
      if (/[.!?,]$/.test(w.w) && cur.length >= cw0) flush();
    });
    flush();
  }
  subs.forEach((c, k) => { if (subs[k + 1]) c.f1 = Math.min(c.f1, subs[k + 1].f0); });
  return subs;
};

export const komposisi = (C) => {
  const { name, plan, S, paths, edir, CV, CW, CH, LAND, V916, SUB_Y0, LAYAR, MONTASE, MUSIK, VO, DIAR, FC, MT, segs, infos, analysis, scenes, chapterOf, BAB, totalFrames, screenProps, speedLabels, spById, norm, faceAt, seatAt, cropFor, L } = C;
  const { err, warn } = L;
  const sceneOf = new Map(scenes.map((x) => [x.s.id, x]));
  const resolveAt = (sid, ref, fallback) => {
    const x = sceneOf.get(sid);
    if (ref === undefined || ref === null || ref === "start") return fallback ?? fr(x.start);
    if (ref === "end") return fr(x.end);
    if (typeof ref === "number") return fr(x.start + ref);
    const w = cariKata(x.words, ref, norm);
    return w ? fr(Math.max(x.start, w.s - LEAD)) : fr(x.start);
  };
  // wajah di linimasa baru (koordinat kanvas, setelah dipotong sebentuk kanvas), tiap 2 frame
  const faceTrack = [];
  const cropCache = new Map();
  let segP = 0;
  for (let f = 0; f < totalFrames; f += 2) {
    const t = f / FPS;
    while (segP < segs.length - 1 && t >= segs[segP].outStart + (segs[segP].out - segs[segP].in) - 1e-6) segP++;
    const seg = segs[segP];
    const st = seg.vin + Math.min((t - seg.outStart) * (seg.speed ?? 1), (seg.vdur ?? 1e9) - 0.05);
    const ff = LAYAR ? null : seg.box ? null : seg.seat !== null && seg.seat !== undefined ? seatAt(seg.cam, seg.seat, st) : faceAt(seg.cam, st);
    if (!ff) { faceTrack.push(null); continue; }
    const inf = infos[seg.cam];
    if (!cropCache.has(seg)) cropCache.set(seg, cropFor(seg));
    const cr = cropCache.get(seg);
    const X = (x) => (cr ? ((x * inf.w - cr.x) / cr.w) * CW : x * CW);
    const Y = (y) => (cr ? ((y * inf.h - cr.y) / cr.h) * CH : y * CH);
    const Wd = (w) => (cr ? ((w * inf.w) / cr.w) * CW : w * CW);
    const Hd = (h) => (cr ? ((h * inf.h) / cr.h) * CH : h * CH);
    faceTrack.push([Math.round(X(ff[1])), Math.round(Y(ff[2])), Math.round(Wd(ff[3])), Math.round(Hd(ff[4])), Math.round(X(ff[5])), Math.round(Y(ff[6])), Math.round(X(ff[7])), Math.round(Y(ff[8]))]);
  }
  const faceMid = (f0, f1) => {
    const xs = faceTrack.slice(Math.floor(f0 / 2), Math.ceil(f1 / 2) + 1).filter(Boolean);
    if (!xs.length) return null;
    const med = (k) => xs.map((x) => x[k]).sort((a, b) => a - b)[xs.length >> 1];
    return { x: med(0), y: med(1), w: med(2), h: med(3), cx: med(0) + med(2) / 2, cy: med(1) + med(3) / 2 };
  };
  // gerak tangan per sisi (sumber) dalam rentang waktu
  const motionSide = (sid) => {
    const x = sceneOf.get(sid);
    const seg = segs.find((s) => x.start >= s.outStart - 1e-6 && x.start < s.outStart + (s.out - s.in));
    if (!seg) return 0;
    const m = analysis[seg.cam].motion;
    const t0 = Math.floor(seg.vin), t1 = Math.ceil(seg.vin + (x.end - x.start));
    let l = 0, r = 0;
    for (let t = t0; t <= t1 && t < m.sec.length; t++) for (let row = 2; row < m.rows; row++) { l += m.sec[t][row * m.cols] + m.sec[t][row * m.cols + 1]; r += m.sec[t][row * m.cols + 2] + m.sec[t][row * m.cols + 3]; }
    return l - r; // > 0: kiri lebih ramai
  };

  // potongan visual (punch-in): skala bergantian di tiap potongan, diperkuat pada kalimat ber-"punch": "strong"
  const scales = S.aroll?.punchIn?.scales ?? [1, 1.18, 1.28];
  const cuts = [];
  segs.forEach((s, k) => {
    const f0 = fr(s.outStart), f1 = fr(s.outStart + (s.out - s.in));
    const sc = scenes.find((x) => s.outStart + 1e-6 >= x.start && s.outStart < x.end + 0.5);
    const punch = LAYAR || MONTASE ? "none" : sc?.s.punch ?? "auto";
    let scale = punch === "none" ? 1 : punch === "strong" ? scales[2] ?? 1.28 : scales[k % 2 ? 1 : 0] ?? 1;
    const fm = faceMid(f0, f1);
    // montase: Ken Burns pelan bergantian maju/mundur (style montage.kenBurns, mis. 1.06)
    const kb = MONTASE ? MT.kenBurns ?? 0 : 0;
    cuts.push({ f0, f1, scale, ox: fm ? fm.cx : CW / 2, oy: fm ? fm.cy : Math.round(CH * 0.4), ...(kb > 1 ? { zoom: k % 2 ? [kb, 1] : [1, kb] } : {}) });
  });

  // podcast: bidikan per orang yang tampil + nama (lower-third) saat pertama tampil di bidikan >= 2 dtk
  const shots = [];
  for (const sg of segs) {
    const f0 = fr(sg.outStart), f1 = fr(sg.outStart + (sg.out - sg.in)), last = shots.at(-1);
    if (last && last.on === sg.on && last.cam === sg.cam) last.f1 = f1;
    else shots.push({ f0, f1, on: sg.on, cam: sg.cam });
  }
  const names = [];
  if (DIAR && S.names !== false && plan.names !== false) {
    const seen = new Set();
    for (const sh of shots) {
      if (!sh.on || seen.has(sh.on) || sh.f1 - sh.f0 < 60) continue;
      seen.add(sh.on);
      const sp = spById.get(sh.on);
      if (sp?.name && sp.lowerThird !== false) names.push({ f0: sh.f0 + 9, f1: Math.min(sh.f1 - 6, sh.f0 + 9 + 135), name: sp.name, title: sp.title ?? "" });
    }
  }

  // objek visual -> frame
  const visuals = [];
  const objects = [];
  for (const { s, start, end } of scenes) {
    const f0 = fr(start), f1 = fr(end + 0.15);
    const mode = s.mode ?? "aroll";
    if (mode !== "aroll") visuals.push({ id: s.id, mode, f0, f1 });
    const fm = faceMid(f0, f1);
    const side = fm ? (fm.cx > CW / 2 + 20 ? "left" : fm.cx < CW / 2 - 20 ? "right" : motionSide(s.id) > 0 ? "right" : "left") : "left";
    (s.objects ?? []).forEach((o, k) => {
      const at = resolveAt(s.id, o.at, f0);
      const until = o.until ? resolveAt(s.id, o.until) : o.hold ? fr(start + o.hold) : f1;
      const sub = (arr) => (arr ?? []).map((x) => ({ ...x, at: resolveAt(s.id, x.at, at) }));
      // gambar milik proyek (assets/...) disalin ke public/ agar bisa disajikan ke komposisi
      let src = o.src;
      let end = Math.max(until, at + 12);
      if (o.type === "image" && o.file) {
        const dst = path.join(ENGINE, "public", "media", "edit", `${name}-${s.id}-${k}${path.extname(o.file)}`);
        mkdirSync(path.dirname(dst), { recursive: true });
        copyFileSync(path.resolve(paths.dir, o.file), dst);
        src = `media/edit/${path.basename(dst)}`;
      }
      // klip (mis. B-roll AI dari npm run gen): diseragamkan 30 fps tanpa suara; full = seukuran kanvas (cover), card = lebar 832 (lebar: 760)
      if (o.type === "clip" && o.file) {
        const srcFile = path.resolve(paths.dir, o.file);
        const dst = path.join(ENGINE, "public", "media", "edit", `${name}-${s.id}-${k}.mp4`);
        mkdirSync(path.dirname(dst), { recursive: true });
        const vf = (o.fit ?? "full") === "full" ? `scale=${CW}:${CH}:force_original_aspect_ratio=increase,crop=${CW}:${CH}` : `scale=${LAND ? 760 : 832}:-2`;
        run("ffmpeg", ["-v", "error", "-y", "-ss", String(o.from ?? 0), "-i", srcFile, "-an", "-vf", `${vf},fps=${FPS},format=yuv420p`, "-c:v", "libx264", "-crf", "16", "-preset", "veryfast", dst]);
        src = `media/edit/${path.basename(dst)}`;
        const len = Math.floor(duration(dst) * FPS);
        if (end - at > len) {
          warn(`${s.id}: klip ${o.file} hanya ${(len / FPS).toFixed(1)} dtk, tampil dipendekkan dari ${((end - at) / FPS).toFixed(1)} dtk`);
          end = at + len;
        }
      }
      objects.push({ ...o, ...(src ? { src } : {}), sid: s.id, mode, k, at, until: end, side: o.side ?? side, face: fm,
        ...(o.items ? { items: sub(o.items) } : {}), ...(o.rows ? { rows: sub(o.rows) } : {}), ...(o.bubbles ? { bubbles: sub(o.bubbles) } : {}),
        ...(o.titleAt ? { titleAt: resolveAt(s.id, o.titleAt, at) } : {}) });
    });
  }
  // subtitle karaoke: potongan 2-5 kata, putus di tanda baca / jeda
  const [cw0, cw1] = S.type?.subtitle?.wordsPerChunk ?? [2, 5];
  const subs = potongSubtitle(scenes, { cw0, cw1, LAND });
  // subtitle ditanam atau tidak: edit.json "subtitle" > style type.subtitle.burn (episode podcast: SRT saja)
  if ((plan.subtitle ?? S.type?.subtitle?.burn ?? true) === false) subs.length = 0;

  // judul montase opsional: edit.json "titles": [{"t": [a, b], "text": "..."}]
  const texts = (plan.titles ?? []).map((x, k) => {
    if (!(Array.isArray(x.t) && x.t[1] > x.t[0] && x.text)) { err(`titles[${k}]: butuh "t": [awal, akhir] dan "text"`); return null; }
    return { f0: fr(x.t[0]), f1: Math.min(totalFrames, fr(x.t[1])), text: String(x.text) };
  }).filter(Boolean);
  const FC_SIZE = S.facecam?.size;
  const editProps = {
    video: `media/edit/${name}.mp4`, totalFrames, cuts, face: faceTrack, visuals, objects, subs, names, shots: shots.map(({ f0, f1, on, cam }) => ({ f0, f1, on, cam })),
    ...(screenProps ? { screen: screenProps } : {}), ...(speedLabels.length ? { speedLabels } : {}), ...(texts.length ? { texts } : {}),
    ...(FC >= 0 && plan.facecam?.show !== false ? { facecam: { src: `media/edit/${name}-cam.mp4`, ...(plan.facecam?.size ?? FC_SIZE ? { size: plan.facecam?.size ?? FC_SIZE } : {}), ...(S.facecam?.ring ? { ring: S.facecam.ring } : {}) } } : {}),
    canvas: { format: CV.format, w: CW, h: CH, safe: CV.safe, ui: CV.ui, brand: CV.brand, subY: SUB_Y0 },
    bab: BAB, chapters: scenes.filter((x) => chapterOf.has(x.s)).map((x) => ({ f0: fr(x.start), title: chapterOf.get(x.s) })),
    style: { palette: S.palette, type: S.type, broll: S.broll, aroll: S.aroll },
    brand: plan.brand ?? {},
  };
  writeFileSync(path.join(edir, "props.json"), JSON.stringify(editProps));

  // storyboard (untuk sound.py & QA): tanpa musik (style), pop halus saat objek muncul bila style mengizinkan
  const pop = S.audio?.sfx?.objectPop;
  const board = {
    composition: "Edit", style: plan.style, ...(V916 ? {} : { format: CV.format }), brand: plan.brand ?? {},
    scenes: scenes.map(({ s }) => ({ music: MUSIK ? "full" : plan.music || (MONTASE && VO) || S.audio?.music ? "pad" : "off",
      sfx: pop ? (s.objects ?? []).filter((o) => typeof o.at === "string" || o.at?.word).slice(0, 3).map((o) => ({ cue: typeof o.at === "string" ? o.at : o.at.word, type: "pop", gain: 0.5 })) : [] })),
  };
  writeFileSync(paths.storyboard, JSON.stringify(board, null, 2));
  return { editProps, objects, visuals, cuts, shots };
};
