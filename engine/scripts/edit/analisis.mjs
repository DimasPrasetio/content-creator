// npm run edit -- <nama> --analyze [--estimate]: normalisasi + transkrip + analisis footage -> edit/konteks.md + kerangka kalimat.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ENGINE, P, ROOT, duration, normTokens, readJson, run } from "../lib.mjs";
import { topWindows } from "../edit_plan.mjs";
import { MEDIA, PODPY, PY, sha, say } from "./dasar.mjs";

/** Perkiraan kuota Speech to Text sebelum analisis (gratis): menit audio yang akan dikirim ke ElevenLabs. */
export const estimate = ({ plan, paths, edir, MC, AUD, DIAR, NSPK }) => {
  let total = 0;
  plan.sources.forEach((src, i) => {
    const f = path.join(paths.dir, src.file);
    const side = f.replace(/\.[^./]+$/, ".words.json");
    const cached = existsSync(path.join(edir, `src${i + 1}.words.json`));
    const how = MC && i !== AUD ? "kamera tambahan (suara dari footage audio)" : src.from ? `dari proyek ${src.from.project}` : existsSync(side) ? "file transkrip sidecar" : cached ? "sudah ada (cache; dikirim ulang hanya bila footage/jumlah pembicara berubah)" : null;
    const d = src.range ? src.range[1] - src.range[0] : existsSync(f) ? duration(f) : 0;
    if (!how) total += d;
    console.log(`  src${i + 1} ${path.basename(src.file)} · ${(d / 60).toFixed(1)} mnt · ${how ?? `Speech to Text ElevenLabs${DIAR ? ` + ${NSPK} pembicara` : ""}`}`);
  });
  console.log(`\nPerkiraan Speech to Text: ${(total / 60).toFixed(1)} menit audio (kuota STT ElevenLabs dihitung per durasi; sisa paket: npm run akun).`);
};

export const analyze = async (c) => {
  const { name, paths, planFile, edir, pdir, has, plan, CV, V916, NSPK, DIAR, MC, AUD, LAYAR, MONTASE, VO, MUSIK, SCR, FC, AUDI, SYNCED, SC, MT } = c;
  const { normalize, srcNorm, srcWav, FILLER, norm, fix, relabel, assignViews } = c;
  say("1/2 Normalisasi + transkrip + analisis footage");
  const { transcribe } = await import("../eleven.mjs");
  const infos = [];
  for (let i = 0; i < plan.sources.length; i++) {
    const info = normalize(i);
    const wf = path.join(edir, `src${i + 1}.words.json`);
    // transkrip sidecar (mis. dari editor lain / selftest): <footage>.words.json berisi [{w, s, e, spk?}] -> tanpa kredit
    const side = path.join(paths.dir, plan.sources[i].file).replace(/\.[^./]+$/, ".words.json");
    const from = plan.sources[i].from; // klip: transkrip diambil dari proyek induk (tanpa kredit)
    const wkey = DIAR || from ? sha([info.key, NSPK, from ?? null]) : info.key;
    if (!existsSync(wf) || readJson(wf, {}).key !== wkey) {
      // tanpa transkrip: kamera tambahan (multikamera / kamera wajah rekaman layar), voice over AI, montase musik
      const extraCam = (MC && i !== AUD) || (LAYAR && i !== AUDI) || VO || MUSIK;
      const viaSide = !from && existsSync(side);
      process.stdout.write(`  transkrip src${i + 1} (${extraCam ? (VO ? "voice over AI: kata dari npm run voice" : MUSIK ? "montase musik: tanpa narasi" : `kamera tambahan: suara memakai src${AUDI + 1}`) : from ? `dari proyek ${from.project}` : viaSide ? `file ${path.basename(side)}` : `Speech to Text ElevenLabs, ${(info.duration / 60).toFixed(1)} menit audio${DIAR ? `, ${NSPK} pembicara` : ""}`}) ... `);
      let words, diar = null;
      if (extraCam) words = [];
      else if (from) {
        const R = plan.sources[i].range;
        const pw = readJson(path.join(P(from.project).work, "edit", `src${from.src + 1}.words.json`), null);
        if (!pw) throw new Error(`Transkrip proyek induk ${from.project} tidak ada: jalankan npm run edit -- ${from.project} --analyze`);
        words = pw.words.filter((w) => w.s >= R[0] && w.e <= R[1]).map((w) => ({ ...w, s: +(w.s - R[0]).toFixed(3), e: +(w.e - R[0]).toFixed(3) }));
        diar = pw.diar ?? null;
      } else if (viaSide) words = readJson(side).map((w) => ({ w: w.w, s: w.s, e: w.e, p: w.p ?? 1, ...(w.spk ? { spk: String(w.spk) } : {}) }));
      else {
        // audio panjang dikirim terkompresi (unggah lebih cepat; ditagih per durasi, bukan ukuran)
        let f = srcWav(i);
        if (info.duration > 120) {
          f = srcWav(i).replace(/\.wav$/, ".stt.m4a");
          run("ffmpeg", ["-v", "error", "-y", "-i", srcWav(i), "-c:a", "aac", "-b:a", "64k", f]);
        }
        words = await transcribe(f, plan.language ?? "id", { diarize: DIAR, speakers: DIAR ? NSPK : undefined });
        if (DIAR && words.some((w) => w.spk)) diar = "scribe";
      }
      if (DIAR && words.length && words.some((w) => !w.spk)) {
        // cadangan lokal: sidik suara (resemblyzer) dikelompokkan jadi NSPK pembicara
        const tmp = path.join(edir, `src${i + 1}.diar.json`);
        writeFileSync(tmp, JSON.stringify(words));
        execFileSync(PY, [PODPY, "diarize", "--audio", srcWav(i), "--words", tmp, "--n", String(NSPK), "--out", tmp], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
        words = readJson(tmp);
        diar = "lokal";
      }
      if (DIAR) words = relabel(words);
      writeFileSync(wf, JSON.stringify({ key: wkey, words, ...(diar ? { diar } : {}) }));
      console.log(`${words.length} kata${diar ? ` · pembicara: ${diar === "lokal" ? "dikenali lokal (resemblyzer)" : diar}` : ""}`);
    }
    const af = path.join(edir, `src${i + 1}.analysis.json`);
    const seatsN = DIAR ? NSPK : 0, centers = plan.sources[i].seatCenters ?? null;
    const akey = seatsN || centers ? sha([info.key, seatsN, centers]) : info.key;
    if (!existsSync(af) || readJson(af, {}).key !== akey) {
      process.stdout.write(`  analisis wajah/gerak/warna/suara src${i + 1} ... `);
      const r = JSON.parse(execFileSync(PY, [path.join(ENGINE, "scripts", "edit_analyze.py"), "--src", srcNorm(i), "--audio", srcWav(i), "--out", af,
        ...(i === SCR ? ["--fps", "2"] : info.duration > 900 ? ["--fps", "5"] : []), ...(seatsN ? ["--seats", String(seatsN)] : []), ...(centers ? ["--centers", JSON.stringify(centers)] : [])], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 }));
      const a = readJson(af);
      writeFileSync(af, JSON.stringify({ key: akey, ...a }));
      console.log(`wajah ${Math.round(r.faceRate * 100)}% sampel${seatsN ? ` · ${r.seats.length} posisi orang` : ""}`);
    }
    // rekaman layar: bagian yang berubah per sampel (zoom otomatis, layar diam/loading); montase: mutu momen per klip
    const media = (kind, f, out, k) => {
      if (existsSync(out) && readJson(out, {}).key === k) return;
      process.stdout.write(`  ${kind === "activity" ? "aktivitas layar" : "momen terbaik"} ${path.basename(f)} ... `);
      const r = JSON.parse(execFileSync(PY, [MEDIA, kind, "--src", f, "--out", out], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 }));
      writeFileSync(out, JSON.stringify({ key: k, ...readJson(out) }));
      console.log(kind === "activity" ? `${r.active}/${r.samples} sampel berubah${r.noise ? `, ${r.noise} sel derau diabaikan` : ""}` : "OK");
    };
    if (i === SCR) media("activity", srcNorm(i), path.join(edir, `src${i + 1}.activity.json`), info.key);
    if (MONTASE) media("moments", srcNorm(i), path.join(edir, `src${i + 1}.moments.json`), info.key);
    // lembar kontak (maks ±24 baris x 8 frame) untuk dilihat agent
    const sheet = path.join(pdir, `kontak-src${i + 1}.jpg`);
    mkdirSync(pdir, { recursive: true });
    const every = Math.max(2, Math.ceil(info.duration / 192));
    if (!existsSync(sheet) || statSync(sheet).mtimeMs < statSync(srcNorm(i)).mtimeMs)
      run("ffmpeg", ["-v", "error", "-y", "-i", srcNorm(i), "-vf", `fps=1/${every},scale=180:-2,tile=8x${Math.max(1, Math.ceil(info.duration / every / 8))}`, "-frames:v", "1", "-q:v", "4", sheet]);
    infos.push(info);
  }
  // B-roll (vlog bicara + B-roll): momen terbaik per klip untuk konteks
  for (const [k, b] of (plan.broll ?? []).entries()) {
    const f = path.join(paths.dir, b.file), out = path.join(edir, `broll${k + 1}.moments.json`);
    if (!existsSync(f)) throw new Error(`B-roll hilang: ${b.file}`);
    const st = statSync(f), key = sha([f, st.size, st.mtimeMs]);
    if (!existsSync(out) || readJson(out, {}).key !== key) {
      process.stdout.write(`  momen terbaik B-roll ${path.basename(f)} ... `);
      execFileSync(PY, [MEDIA, "moments", "--src", f, "--out", out], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 });
      writeFileSync(out, JSON.stringify({ key, ...readJson(out) }));
      console.log("OK");
    }
  }
  // multikamera / kamera wajah rekaman layar: geser waktu tiap kamera terhadap sumber suara (korelasi suara); disimpan di
  // edit.json, boleh dikoreksi. Waktu kamera = waktu suara - offset.
  if (SYNCED)
    for (let i = 0; i < plan.sources.length; i++) {
      if (i === AUDI) { delete plan.sources[i].offset; continue; }
      if (LAYAR && i !== SCR && i !== FC) continue;
      const src = plan.sources[i];
      if (src.offset !== undefined && !has("resync")) continue;
      if (infos[i].audio === false || infos[AUDI].audio === false) {
        Object.assign(src, { offset: 0, syncScore: 0 });
        console.log(`  ! src${i + 1}: ${infos[i].audio ? `src${AUDI + 1}` : "footage ini"} tanpa suara, sinkron otomatis tidak bisa: dianggap mulai bersamaan (isi "offset" manual bila perlu)`);
        continue;
      }
      const r = JSON.parse(execFileSync(PY, [PODPY, "sync", "--ref", srcWav(AUDI), "--other", srcWav(i)], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
      Object.assign(src, { offset: r.offset, syncScore: r.score });
      console.log(`  sinkron src${i + 1} ke suara src${AUDI + 1}: geser ${r.offset.toFixed(3)} dtk (keyakinan ${r.score})${r.score < 0.3 ? "  ! rendah: cek apakah rekaman dari sesi yang sama, atau isi offset manual" : ""}`);
    }
  const allWords = plan.sources.map((_, i) => readJson(path.join(edir, `src${i + 1}.words.json`)).words.map((w) => ({ ...w, w: fix(w.w) })));
  // kalimat: dari tanda baca Scribe, jeda > 0,6 dtk, 22 kata, atau pergantian pembicara
  const sentences = [];
  const major = (ws) => { const c = {}; for (const w of ws) if (w.spk) c[w.spk] = (c[w.spk] ?? 0) + (w.e - w.s); return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0]; };
  plan.sources.forEach((_, i) => {
    const words = allWords[i];
    let cur = [];
    const flush = () => {
      if (!cur.length) return;
      sentences.push({ src: i, t: [+cur[0].s.toFixed(2), +cur.at(-1).e.toFixed(2)], text: cur.map((w) => w.w).join(" "), ...(DIAR ? { spk: major(cur) } : {}) });
      cur = [];
    };
    words.forEach((w) => {
      if (cur.length && (w.s - cur.at(-1).e > 0.6 || cur.length >= 22 || (DIAR && w.spk !== cur.at(-1).spk))) flush();
      cur.push(w);
      if (/[.!?]$/.test(w.w) || (/,$/.test(w.w) && cur.length >= 10)) flush();
    });
    flush();
  });
  // potongan sangat pendek (< 3 kata) digabung ke kalimat sebelumnya bila sambung (sumber & pembicara sama, jeda < 0,6 dtk)
  for (let k = sentences.length - 1; k > 0; k--) {
    const a = sentences[k], b = sentences[k - 1];
    if (a.src === b.src && a.spk === b.spk && a.text.split(/\s+/).length < 3 && a.t[0] - b.t[1] < 0.6 && !/[.!?]$/.test(b.text)) {
      b.t[1] = a.t[1];
      b.text += " " + a.text;
      sentences.splice(k, 1);
    }
  }
  // tandai ambil ulang: kalimat (pembicara sama) yang sangat mirip dengan 1-3 kalimat sesudahnya (yang terakhir biasanya yang benar)
  const toks = sentences.map((s) => new Set(normTokens(s.text)));
  sentences.forEach((s, k) => {
    s.flags = [];
    for (let j = k + 1; j <= k + 3 && j < sentences.length; j++) {
      if (sentences[j].spk !== s.spk) continue;
      const a = toks[k], b = toks[j];
      const inter = [...a].filter((x) => b.has(x)).length;
      if (a.size >= 3 && inter / Math.min(a.size, b.size) >= 0.6) s.flags.push(`mirip kalimat berikut (ambil ulang?)`);
    }
    const next = sentences[k + 1];
    if ((!next || next.src !== s.src) && !/[.!?]$/.test(s.text) && s.text.split(/\s+/).length < 4) s.flags.push("terpotong di akhir footage");
    const fillers = s.text.split(/\s+/).filter((w) => FILLER.has(norm(w))).length;
    if (fillers) s.flags.push(`${fillers} kata pengisi`);
  });
  // gabungkan dengan keputusan agent yang sudah ada (dicocokkan lewat src + waktu)
  const old = plan.sentences ?? [];
  plan.sentences = sentences.map((s, k) => {
    const prev = old.find((o) => o.src === s.src && Math.abs(o.t[0] - s.t[0]) < 0.3);
    return { id: prev?.id ?? `s${k + 1}`, src: s.src, t: s.t, text: s.text, ...(s.spk ? { spk: s.spk } : {}), ...(prev?.speaker ? { speaker: prev.speaker } : {}), flags: s.flags,
      keep: prev?.keep ?? !s.flags.some((f) => f.startsWith("mirip") || f.startsWith("terpotong")), intent: prev?.intent ?? null, mode: prev?.mode ?? "aroll",
      ...(prev?.punch ? { punch: prev.punch } : {}), ...(prev?.chapter ? { chapter: prev.chapter } : {}), objects: prev?.objects ?? [], why: prev?.why ?? "" };
  });
  // pembicara: daftar (nama diisi agent dari konteks/brief) + tampilan kamera otomatis
  const analysisArr = plan.sources.map((_, i) => readJson(path.join(edir, `src${i + 1}.analysis.json`)));
  const talk = {};
  if (DIAR) {
    for (const ws of allWords) for (const w of ws) if (w.spk) talk[w.spk] = (talk[w.spk] ?? 0) + (w.e - w.s);
    const found = Object.keys(talk).sort();
    const have = new Map(plan.speakers.map((x) => [x.id, x]));
    for (const id of found) if (!have.has(id)) have.set(id, { id, name: "", title: "" });
    plan.speakers = [...have.values()].sort((a, b) => a.id.localeCompare(b.id));
    if (found.length !== NSPK) console.log(`  ! terdeteksi ${found.length} pembicara (${found.join(", ")}), rencana ${NSPK}: periksa konteks.md`);
    assignViews(analysisArr, allWords);
  }
  writeFileSync(planFile, JSON.stringify(plan, null, 2) + "\n");
  // ringkasan konteks untuk agent
  const lines = [`# Konteks footage: ${name}`, "", `Style: **${plan.style}** · ${plan.sources.length} footage${DIAR ? ` · ${plan.speakers.length} pembicara` : ""}${MC ? ` · multikamera, suara dari src${AUD + 1}` : ""}`, ""];
  infos.forEach((inf, i) => {
    const a = analysisArr[i];
    const c = a.color, au = a.audio ?? {};
    lines.push(`## src${i + 1}: ${inf.file}`,
      `- ${inf.srcW}x${inf.srcH}${inf.vertical ? (V916 ? " vertikal" : ` sebentuk ${CV.format}`) : ` -> perlu dipotong ke ${CV.format} mengikuti wajah`} · ${inf.duration.toFixed(1)} dtk${inf.range ? ` (rentang ${inf.range[0]}-${inf.range[1]} dtk dari proyek induk)` : ""}${inf.hdr ? ` · HDR (${inf.hdrHow})` : ""}`,
      `- wajah terdeteksi ${Math.round(a.faceRate * 100)}% sampel${a.faceRate < 0.5 ? " (rendah: PiP/anotasi wajah dinonaktifkan otomatis)" : ""}`,
      ...(a.seats ? [`- posisi orang di frame: ${a.seats.length ? a.seats.map((x, j) => `kursi ${j + 1} (x ${Math.round(x.cx * 100)}%, wajah tampak ${Math.round(x.rate * 100)}%)`).join(" · ") : "tidak ada wajah terdeteksi"}`] : []),
      ...(MC ? [i === AUD ? "- sumber suara & transkrip (waktu acuan)" : `- kamera tambahan: geser ${plan.sources[i].offset?.toFixed(3)} dtk terhadap src${AUD + 1} (keyakinan ${plan.sources[i].syncScore ?? "manual"})`] : []),
      `- cahaya: luma p1 ${c.lumaP1} · p50 ${c.lumaP50} · p99 ${c.lumaP99} · saturasi ${c.sat} · putih Lab ${JSON.stringify(c.whiteLab)} · kulit [L, chroma, hue] ${JSON.stringify(c.skin)}`,
      `- suara: noise floor ${au.noiseFloorDb} dBFS, bicara ${au.speechDb} dBFS${au.noiseFloorDb > -50 ? " (berisik: pembersih noise aktif)" : ""}`,
      `- lembar kontak: edit/kontak-src${i + 1}.jpg`);
    if (i === SCR) {
      const act = readJson(path.join(edir, `src${i + 1}.activity.json`));
      const spans = [];
      act.cells.forEach((c, k) => {
        const on = c === "F" || c.length > 0, t = k / act.fps, last = spans.at(-1);
        if (on && last && t - last[1] <= 1.5) last[1] = t + 1 / act.fps;
        else if (on) spans.push([t, t + 1 / act.fps]);
      });
      lines.push(`- rekaman layar ${inf.w}x${inf.h}: layar berubah di ${spans.length ? spans.slice(0, 40).map(([a, b]) => `${a.toFixed(1)}-${b.toFixed(1)}`).join(", ") : "(tidak ada)"} dtk${spans.length > 40 ? " ..." : ""}`);
    }
    if (i === FC) lines.push(`- kamera wajah: tampil di pojok, geser ${plan.sources[i].offset?.toFixed(3) ?? 0} dtk terhadap suara src${AUDI + 1}`);
    if (MONTASE) {
      const m = readJson(path.join(edir, `src${i + 1}.moments.json`));
      lines.push(`- momen terbaik (tajam, stabil, bergerak): ${topWindows(m, inf.duration).map((w) => `${w.a.toFixed(1)}-${w.b.toFixed(1)} (${w.score})`).join(", ") || "tidak ada yang menonjol"}`);
    }
    lines.push("");
  });
  if ((plan.broll ?? []).length) {
    lines.push("## B-roll", "", "Pakai sebagai objek `clip` di kalimat: `{\"type\": \"clip\", \"file\": \"<file>\", \"from\": <detik>, \"at\": \"kata\", \"fit\": \"full\"}` (sisipan B-roll menutup A-roll, suara tetap).", "");
    plan.broll.forEach((b, k) => {
      const f = path.join(paths.dir, b.file), m = readJson(path.join(edir, `broll${k + 1}.moments.json`));
      lines.push(`- \`${b.file}\` · ${m.dur.toFixed(1)} dtk · momen terbaik: ${topWindows(m, m.dur).map((w) => `from ${w.a.toFixed(1)} (${w.score})`).join(", ") || "-"}`);
    });
    lines.push("");
  }
  if (LAYAR) lines.push("## Rekaman layar", "",
    `- Zoom otomatis ke bagian layar yang berubah di tiap kalimat; koreksi per kalimat: \`"zoom": [x, y, w, h]\` (0-1 bingkai layar) atau \`"zoom": "penuh"\`.`,
    `- Jeda antar-kalimat saat layar berubah (loading, ketikan panjang): ${(plan.idle ?? SC.idle?.mode ?? "cepat") === "cepat" ? "dipercepat dengan label" : plan.idle === "utuh" ? "dibiarkan utuh" : "dibuang"} (edit.json \`"idle"\`: cepat | buang | utuh; per kalimat \`"after"\`).`,
    ...(VO ? ["- Voice over AI: tiap scene naskah mendapat rentang layar otomatis (berurutan, bagian yang aktif); koreksi per kalimat dengan `\"screen\": [detikAwal, detikAkhir]` setelah npm run voice."] : []), "");
  if (MONTASE) lines.push("## Montase", "",
    `- ${MUSIK ? "Potongan mengikuti ketukan musik" : "Potongan 1,5-3 dtk per kalimat voice over"}; klip & momen dipilih otomatis lalu disimpan di edit.json \`montage.shots\` (src, from). Koreksi: ubah src/from lalu set \`"auto": false\`. Urutan klip: \`"order"\` = \`urut\` (kronologis, bawaan ${MT.order ?? "urut"}) atau \`selang\` (bergiliran antar-klip).`,
    MUSIK ? `- Musik: ${plan.music?.file ? `file pengguna ${plan.music.file}` : "npm run music -- <nama> --sec=<detik> --prompt=... --yes (ElevenLabs), atau tanpa itu musik sintetis"}; durasi target \`duration\` (bawaan ${MT.durationSec ?? 30} dtk). Judul opsional: \`"titles": [{"t": [a, b], "text": "..."}]\`.` : "- Batasi klip per kalimat: `\"clips\": [nomor footage]`.", "");
  if (DIAR) {
    lines.push(`## Pembicara`, "", "Isi `name` (+ `title`, mis. jabatan) di edit.json `speakers` dari brief/perkenalan di transkrip; nama tampil sebagai lower-third saat orang itu pertama kali muncul.",
      "Tampilan: kamera dekat (`cam`: nomor footage) > kursi di rekaman lebar (`seat`: nomor kursi, `wide`: nomor footage) > `box` [x, y, w, h] 0-1 manual. Kolom otomatis di bawah boleh ditimpa; koreksi pembicara satu kalimat dengan `\"speaker\": \"B\"`.", "",
      "| id | nama | bicara | kamera dekat (skor) | kursi rekaman lebar (skor) |", "|---|---|---|---|---|");
    for (const sp of plan.speakers) {
      const au = sp.auto ?? {};
      lines.push(`| ${sp.id} | ${sp.name || "(isi)"} | ${Math.round(talk[sp.id] ?? 0)} dtk | ${au.cam ? `src${au.cam} (${au.skor.cam})` : "-"} | ${au.seat ? `src${au.wide} kursi ${au.seat} (${au.skor.seat})` : "-"} |`);
    }
    if (plan.speakers.every((sp) => !sp.auto?.cam && !sp.auto?.seat)) lines.push("", "Tidak ada pasangan wajah-pembicara yang yakin (wajah tidak terdeteksi atau mulut tertutup): isi `cam`/`seat`/`box` manual dari lembar kontak.");
    lines.push("");
  }
  lines.push("## Kalimat", "", `| id | src | waktu |${DIAR ? " pembicara |" : ""} teks | tanda |`, `|---|---|---|${DIAR ? "---|" : ""}---|---|`);
  for (const s of plan.sentences) lines.push(`| ${s.id} | ${s.src + 1} | ${s.t[0].toFixed(1)}-${s.t[1].toFixed(1)} |${DIAR ? ` ${s.speaker ?? s.spk ?? "-"} |` : ""} ${s.text.replace(/\|/g, "/")} | ${s.flags.join("; ")} |`);
  writeFileSync(path.join(pdir, "konteks.md"), lines.join("\n") + "\n");
  const nextTip = VO ? `Tulis Projects/${name}/script.md (satu ## per langkah/kalimat), npm run voice -- ${name}, lalu: npm run edit -- ${name} --draft (kalimat v1.. + rentang layar otomatis "screenAuto" terisi di edit.json; koreksi "screen"/"zoom" bila perlu, lalu render)`
    : MUSIK ? `Lalu: npm run edit -- ${name} --draft (momen dipilih otomatis; periksa preview/board.png)`
    : `Isi keputusan per kalimat${DIAR ? " + nama pembicara" : ""} di edit.json, lalu: npm run edit -- ${name} --draft`;
  console.log(`\nKonteks: ${path.relative(ROOT, path.join(pdir, "konteks.md"))} (${VO || MUSIK ? `${plan.sources.length} footage` : `${plan.sentences.length} kalimat`}${DIAR ? `, ${plan.speakers.length} pembicara` : ""}). ${nextTip}`);
};
