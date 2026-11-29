// Proyek edit baru (npm run edit -- <nama> --new): salin footage ke Projects/<nama>/assets/, tulis edit.json awal.
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT, brandStyle, loadStyle, normFormat } from "../lib.mjs";
import { editStyle } from "./dasar.mjs";

export const proyekBaru = ({ name, paths, planFile, opt, has }) => {
  if (opt("style") !== undefined) throw new Error("--style untuk edit footage diganti --jenis=<ngobrol|siniar|layar|kilas> (style animasi brand diatur lewat npm run brand -- style)");
  const bs = opt("brand") ? brandStyle(opt("brand")) : null;
  const est = editStyle(opt("jenis") ?? (bs && loadStyle(bs).kind === "edit" ? bs : "ngobrol")), style = est.slug;
  const inputs = (opt("input") ?? "").split(",").filter(Boolean);
  if (!inputs.length) throw new Error("--input=<footage.mp4>[,<footage2.mov>] wajib");
  const raw = path.join(paths.dir, "assets", "raw");
  mkdirSync(raw, { recursive: true });
  const copyIn = (f, i, dir) => {
    if (!existsSync(f)) throw new Error(`File tidak ada: ${f}`);
    mkdirSync(dir, { recursive: true });
    const dst = path.join(dir, `${String(i + 1).padStart(2, "0")}-${path.basename(f).replace(/[^\w.-]+/g, "_")}`);
    copyFileSync(f, dst);
    // transkrip sidecar ikut disalin bila ada (<footage>.words.json)
    const side = f.replace(/\.[^./]+$/, ".words.json");
    if (existsSync(side)) copyFileSync(side, dst.replace(/\.[^./]+$/, ".words.json"));
    return { file: path.relative(paths.dir, dst) };
  };
  const sources = inputs.map((f, i) => copyIn(f, i, raw));
  // v0.10: jenis footage (bicara | layar | montase), narasi (rekaman | ai | musik), kamera wajah, B-roll, musik
  const kind = opt("kind") ?? est.footage ?? "bicara";
  if (!["bicara", "layar", "montase"].includes(kind)) throw new Error("--kind=bicara | layar | montase");
  const narasi = opt("narasi") ?? (kind === "montase" ? "musik" : "rekaman");
  if (!["rekaman", "ai", "musik"].includes(narasi) || (narasi === "musik" && kind !== "montase") || (narasi === "rekaman" && kind === "montase") || (narasi === "ai" && kind === "bicara"))
    throw new Error("--narasi: bicara = rekaman, layar = rekaman | ai, montase = musik | ai");
  const fc = opt("facecam") ? Number(opt("facecam")) : null;
  if (fc !== null && (kind !== "layar" || narasi !== "rekaman" || !(fc >= 1 && fc <= sources.length) || sources.length < 2)) throw new Error(`--facecam=N: nomor footage kamera wajah untuk --kind=layar bersuara sendiri (bukan --narasi=ai), dengan minimal 2 footage`);
  const idle = opt("idle");
  if (idle && !["cepat", "buang", "utuh"].includes(idle)) throw new Error("--idle=cepat | buang | utuh");
  const broll = (opt("broll") ?? "").split(",").filter(Boolean).map((f, i) => copyIn(f, i, path.join(paths.dir, "assets", "broll")));
  const music = opt("music") ? { file: copyIn(opt("music"), 0, path.join(paths.dir, "assets", "music")).file } : null;
  const extra = { ...(kind !== "bicara" ? { kind } : {}), ...(narasi !== "rekaman" ? { narasi } : {}), ...(kind === "layar" ? { screen: fc === 1 ? 2 : 1 } : {}),
    ...(fc ? { facecam: { src: fc } } : {}), ...(idle ? { idle } : {}), ...(broll.length ? { broll } : {}), ...(music ? { music } : {}),
    ...(opt("duration") ? { duration: [Math.max(5, Number(opt("duration")) - 5), Number(opt("duration")) + 5] } : {}) };
  if (existsSync(planFile) && !has("force")) throw new Error(`${path.relative(ROOT, planFile)} sudah ada (--force untuk menimpa)`);
  const brandSlug = opt("brand");
  // kanvas: --format, atau bawaan style (Siniar = 16:9), atau 9:16
  const format = normFormat(opt("format") ?? (est.canvas?.width > est.canvas?.height ? "16:9" : "9:16"));
  // podcast/wawancara: jumlah pembicara (2-4) dan kamera dari sesi yang sama (multicam: disinkron dari suara)
  const nSpk = Number(opt("speakers") ?? 0);
  if (nSpk && !(nSpk >= 2 && nSpk <= 4)) throw new Error("--speakers=2..4 (podcast/wawancara, maksimal 4 orang)");
  const multicam = has("multicam");
  if (multicam && sources.length < 2) throw new Error("--multicam butuh minimal 2 footage (kamera dari sesi rekaman yang sama)");
  const audioSrc = Number(opt("audio-src") ?? 1);
  if (multicam && !(audioSrc >= 1 && audioSrc <= sources.length)) throw new Error(`--audio-src=1..${sources.length} (footage yang suaranya dipakai)`);
  writeFileSync(planFile, JSON.stringify({ style, ...(format !== "9:16" ? { format } : {}), ...(brandSlug ? { profile: brandSlug } : {}), brand: { left: "", right: "" },
    ...(nSpk ? { speakers: Array.from({ length: nSpk }, (_, k) => ({ id: "ABCD"[k], name: "", title: "" })) } : {}),
    ...(multicam ? { multicam: true, audio: audioSrc } : {}), ...extra, sources, glossary: {}, sentences: [] }, null, 2) + "\n");
  const kindTxt = kind === "layar" ? `, rekaman layar${fc ? ` + kamera wajah src${fc}` : ""}` : kind === "montase" ? ", montase" : "";
  console.log(`Proyek edit: ${path.relative(ROOT, paths.dir)}/ (style ${style}, ${sources.length} footage${kindTxt}${narasi === "ai" ? ", voice over AI" : ""}${broll.length ? `, ${broll.length} B-roll` : ""}${music ? ", musik dari file" : ""}${nSpk ? `, ${nSpk} pembicara` : ""}${multicam ? `, multikamera (suara src${audioSrc})` : ""}).`);
  console.log(narasi === "ai" ? `Lanjut: npm run edit -- ${name} --analyze, lalu tulis Projects/${name}/script.md (satu ## per langkah) dan npm run voice -- ${name}` : `Lanjut: npm run edit -- ${name} --analyze`);
};
