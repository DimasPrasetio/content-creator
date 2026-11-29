// Tahap 2 mesin edit: muat hasil --analyze, susun kalimat voice over, lalu validasi rencana edit.json
// (objek visual, kata yang diucapkan, pembicara podcast, tampilan kamera per pembicara).
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { normTokens, readJson } from "../lib.mjs";
import { screenRanges } from "../edit_plan.mjs";
import { FPS, say } from "./dasar.mjs";

export const TYPES = ["keyword", "big", "chips", "annotate", "brackets", "doc", "chat", "prompt", "file", "card", "phone", "image", "clip"];

/** Kalimat voice over (v0.10): kalimat = scene naskah dari npm run voice; keputusan lama dipertahankan bila teksnya sama. */
export const kalimatVO = (VT, old, { LAYAR, SCR }) => {
  const voWords = new Map();
  const sentences = VT.scenes.map((sc, k) => {
    const id = `v${k + 1}`, prev = old.find((o) => o.id === id);
    const words = (sc.words ?? []).map((w) => ({ w: w.w, s: (sc.startFrame + w.f) / FPS, e: (sc.startFrame + w.e) / FPS }));
    voWords.set(id, words);
    const t = [+(sc.startFrame / FPS).toFixed(2), +((sc.startFrame + sc.durationFrames) / FPS).toFixed(2)];
    const same = prev && prev.text === sc.text;
    return { id, src: LAYAR ? SCR : 0, t, text: sc.text, keep: true, intent: prev?.intent ?? null, mode: prev?.mode ?? "aroll",
      ...(same && prev.screen ? { screen: prev.screen } : {}), ...(same && prev.zoom !== undefined ? { zoom: prev.zoom } : {}), ...(prev?.clips ? { clips: prev.clips } : {}),
      ...(prev?.chapter ? { chapter: prev.chapter } : {}), objects: same ? prev.objects ?? [] : [], why: prev?.why ?? "" };
  });
  return { sentences, voWords };
};

/** Kata pertama yang cocok dengan rujukan objek ("kata" | {word, n}) di antara kata kalimat. */
export const cariKata = (words, ref, norm) => {
  const r = typeof ref === "string" ? { word: ref, n: 1 } : ref;
  const t = norm(r.word);
  const hits = words.filter((w) => norm(w.w).startsWith(t) || (t.length > 3 && norm(w.w).includes(t)));
  return hits[(r.n ?? 1) - 1];
};

/** Tampilan kamera per pembicara: {cam: indeks footage, seat?: indeks kursi, box?: [x,y,w,h]} | {cam: null} (bingkai bawaan). */
export const tampilanPembicara = (sp, { plan, MC, AUD, seatsOf }) => {
  const wideOf = (w) => (w ?? plan.wide ?? sp.auto?.wide ?? (MC ? AUD + 1 : 1)) - 1;
  let v = { cam: null };
  if (sp.box) v = { cam: wideOf(sp.boxSrc), box: sp.box };
  else if (sp.cam) v = { cam: sp.cam - 1 };
  else if (sp.seat) v = { cam: wideOf(sp.wide), seat: sp.seat - 1 };
  else if (sp.auto?.cam) v = { cam: sp.auto.cam - 1 };
  else if (sp.auto?.seat) v = { cam: sp.auto.wide - 1, seat: sp.auto.seat - 1 };
  if (v.seat !== undefined && v.seat >= seatsOf(v.cam).length) return { cam: null, spk: sp.id, kursiHilang: v };
  return { ...v, spk: sp.id };
};

export const validasi = (C) => {
  const { name, paths, edir, planFile, plan, VO, MUSIK, LAYAR, SCR, MONTASE, DIAR, MC, AUD, srcInfo, fix, norm, L } = C;
  const { err, warn } = L;
  const infos = plan.sources.map((_, i) => readJson(srcInfo(i), null));
  if (infos.some((x) => !x) || (!VO && !MUSIK && !plan.sentences?.length)) throw new Error(`Jalankan dulu: npm run edit -- ${name} --analyze`);
  // voice over AI (v0.10): linimasa = linimasa suara (timing.json tidak ditimpa)
  let VT = null;
  let voWords = new Map();
  if (VO) {
    VT = readJson(paths.timing, null);
    if (!VT || ["footage", "musik"].includes(VT.provider) || !existsSync(paths.voice))
      throw new Error(`Voice over belum ada: tulis Projects/${name}/script.md (satu ## per langkah) lalu npm run voice -- ${name}`);
    ({ sentences: plan.sentences, voWords } = kalimatVO(VT, plan.sentences ?? [], { LAYAR, SCR }));
    if (LAYAR) {
      const auto = screenRanges(readJson(path.join(edir, `src${SCR + 1}.activity.json`), null), infos[SCR].duration, plan.sentences.map((x) => ({ d: x.t[1] - x.t[0] })));
      plan.sentences.forEach((x, k) => { x.screenAuto = auto[k]; });
    }
    writeFileSync(planFile, JSON.stringify(plan, null, 2) + "\n");
  }
  const srcWords = plan.sources.map((_, i) => (readJson(path.join(edir, `src${i + 1}.words.json`), null)?.words ?? []).map((w) => ({ ...w, w: fix(w.w) })));
  const analysis = plan.sources.map((_, i) => readJson(path.join(edir, `src${i + 1}.analysis.json`)));

  say("2 Validasi rencana edit");
  const kept = MUSIK ? [] : VO ? plan.sentences : plan.sentences.filter((s) => s.keep !== false);
  if (!kept.length && !MUSIK) throw new Error("Semua kalimat dibuang (keep:false)");
  const wordsOf = (s) => (VO ? voWords.get(s.id) ?? [] : srcWords[s.src].filter((w) => w.s >= s.t[0] - 0.05 && w.e <= s.t[1] + 0.05));
  const spokenSet = (s) => new Set(wordsOf(s).flatMap((w) => normTokens(w.w)));
  for (const s of kept) {
    if (!s.intent && !LAYAR && !MONTASE) warn(`${s.id}: maksud (intent) belum diisi`);
    if (s.zoom !== undefined && s.zoom !== "penuh" && s.zoom !== "auto" && !(Array.isArray(s.zoom) && s.zoom.length === 4 && s.zoom.every((v) => v >= 0 && v <= 1))) err(`${s.id}: zoom harus [x, y, w, h] 0-1, "penuh", atau "auto"`);
    if (s.screen && !(Array.isArray(s.screen) && s.screen.length === 2 && s.screen[0] >= 0 && s.screen[1] > s.screen[0] && s.screen[1] <= infos[SCR]?.duration + 0.5)) err(`${s.id}: screen harus [detikAwal, detikAkhir] di dalam rekaman layar (0-${infos[SCR]?.duration.toFixed(1)})`);
    if (s.after && !["cepat", "buang", "utuh"].includes(s.after)) err(`${s.id}: after harus cepat | buang | utuh`);
    if (s.clips && !(Array.isArray(s.clips) && s.clips.every((n) => n >= 1 && n <= plan.sources.length))) err(`${s.id}: clips harus daftar nomor footage 1-${plan.sources.length}`);
    if (!["aroll", "broll", "dim"].includes(s.mode ?? "aroll")) err(`${s.id}: mode "${s.mode}" tidak dikenal (aroll | broll | dim)`);
    const spoken = spokenSet(s);
    const words = wordsOf(s);
    for (const [k, o] of (s.objects ?? []).entries()) {
      const tag = `${s.id} objek ${k + 1} (${o.type})`;
      if (!TYPES.includes(o.type)) { err(`${tag}: jenis tidak dikenal (${TYPES.join(", ")})`); continue; }
      const refs = [o.at, o.until, ...(o.items ?? []).map((x) => x.at), ...(o.rows ?? []).map((x) => x.at), ...(o.bubbles ?? []).map((x) => x.at)]
        .filter((x) => x !== undefined && x !== null && typeof x !== "number" && x !== "end" && x !== "start");
      for (const r of refs) if (!cariKata(words, r, norm)) err(`${tag}: kata "${typeof r === "string" ? r : r.word}" tidak diucapkan di kalimat ini`);
      // layar = ucapan: teks penekanan harus diucapkan (kicker/label UI boleh, diberi peringatan bila tidak)
      const must = [o.keyword, o.big, o.text && o.type === "big" ? o.text : null, ...(o.type === "chips" || o.type === "annotate" ? (o.items ?? []).map((x) => x.text) : [])].filter(Boolean);
      for (const t of must) {
        const miss = String(t).split(/\s+/).flatMap(normTokens).filter((x) => !spoken.has(x));
        if (miss.length && !o.label) err(`${tag}: "${t}" tidak diucapkan (${miss.join(", ")}); teks layar = kata yang diucapkan (atau beri "label": true)`);
      }
      if (o.type === "annotate" && (analysis[s.src].faceRate ?? 0) < 0.5) warn(`${tag}: wajah jarang terdeteksi, anotasi mungkin meleset`);
      if (o.type === "image" && !existsSync(path.resolve(paths.dir, o.file ?? ""))) err(`${tag}: gambar tidak ada: ${o.file}`);
      if (o.type === "clip") {
        if (!existsSync(path.resolve(paths.dir, o.file ?? ""))) err(`${tag}: klip tidak ada: ${o.file} (buat dengan npm run gen, atau taruh di assets/)`);
        if (o.fit && !["full", "card"].includes(o.fit)) err(`${tag}: fit harus full | card`);
      }
    }
  }

  // podcast: pembicara per kalimat ("speaker" dari agent > "spk" hasil analisis) + tampilan kamera per pembicara
  const spkOf = (s) => (DIAR ? s.speaker ?? s.spk ?? plan.speakers[0]?.id : null);
  const spById = new Map((plan.speakers ?? []).map((x) => [x.id, x]));
  const seatsOf = (i) => analysis[i]?.seats ?? [];
  if (DIAR) {
    for (const sp of plan.speakers) {
      if (!sp.name) warn(`pembicara ${sp.id}: nama belum diisi (lower-third tidak tampil)`);
      for (const k of ["cam", "wide", "boxSrc"]) if (sp[k] !== undefined && sp[k] !== null && !(sp[k] >= 1 && sp[k] <= plan.sources.length)) err(`pembicara ${sp.id}: ${k} ${sp[k]} bukan nomor footage (1-${plan.sources.length})`);
      if (sp.box && !(Array.isArray(sp.box) && sp.box.length === 4 && sp.box.every((v) => v >= 0 && v <= 1))) err(`pembicara ${sp.id}: box harus [x, y, w, h] bernilai 0-1`);
    }
    for (const s of kept) if (s.speaker && !spById.has(s.speaker)) err(`${s.id}: speaker "${s.speaker}" tidak ada di speakers`);
    if (MC) for (const [i, src] of plan.sources.entries()) if (i !== AUD && typeof src.offset !== "number") err(`src${i + 1}: offset multikamera belum ada (jalankan --analyze)`);
  }
  const viewOf = (id) => {
    const sp = spById.get(id);
    if (!sp) return null;
    const v = tampilanPembicara(sp, { plan, MC, AUD, seatsOf });
    if (v.kursiHilang) { const h = v.kursiHilang; err(`pembicara ${id}: kursi ${h.seat + 1} tidak ada di src${h.cam + 1} (${seatsOf(h.cam).length} kursi)`); return { cam: null, spk: id }; }
    return v;
  };
  const VIEWS = new Map(DIAR ? plan.speakers.map((sp) => [sp.id, viewOf(sp.id)]) : []);
  for (const [id, v] of VIEWS) if (v.cam === null) warn(`pembicara ${id}: belum ada kamera/kursi (bingkai mengikuti wajah terbesar); isi cam/seat/box di edit.json bila perlu`);

  return { infos, VT, voWords, srcWords, analysis, kept, wordsOf, spkOf, spById, seatsOf, VIEWS };
};
