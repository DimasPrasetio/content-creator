// Tahap 7-8 mesin edit: audio (sound.py: suara + SFX style -> mix), preview tiap kalimat + cek tata letak (objek vs
// wajah & subtitle), lalu render akhir Remotion (komposisi Edit) + QA + paket posting.
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ENGINE, ROOT, archiveResult, encodeFor, readJson, writeLayout } from "../lib.mjs";
import { FPS, PY, fr, say } from "./dasar.mjs";
import { berkasPotong } from "./potong.mjs";

export const render = async (C) => {
  const { name, plan, paths, edir, FC, SUB_Y0, MONTASE, scenes, objects, totalFrames, timing, editProps, G, startAt, draft, L } = C;
  const { warn } = L;
  const { arollFile, facecamFile } = berkasPotong(edir);
  // ---------------------------------------------------------------- 7. audio (SFX) -> mix
  if (startAt <= 1) {
    say("5 Audio (suara bersih + SFX style)");
    const r = spawnSync(path.join(ENGINE, ".venv", "bin", "python"), [path.join(ENGINE, "scripts", "sound.py"), name], { cwd: ENGINE, encoding: "utf8" });
    if (r.status !== 0) throw new Error(`sound.py gagal: ${(r.stderr || r.stdout).split("\n").filter(Boolean).slice(-3).join(" | ")}`);
    console.log("  " + r.stdout.trim().split("\n").at(-1));
  }

  // ---------------------------------------------------------------- 8. preview / render (Remotion, komposisi Edit)
  const { bundle } = await import("@remotion/bundler");
  const { ensureBrowser, renderMedia, renderStill, selectComposition } = await import("@remotion/renderer");
  mkdirSync(path.join(ENGINE, "public", "media", "edit"), { recursive: true });
  mkdirSync(path.join(ENGINE, "public", "audio"), { recursive: true });
  copyFileSync(arollFile, path.join(ENGINE, "public", "media", "edit", `${name}.mp4`));
  if (FC >= 0) copyFileSync(facecamFile, path.join(ENGINE, "public", "media", "edit", `${name}-cam.mp4`));
  const mixSrc = existsSync(paths.mix) && statSync(paths.mix).mtimeMs >= statSync(paths.voice).mtimeMs ? paths.mix : paths.voice;
  copyFileSync(mixSrc, path.join(ENGINE, "public", "audio", `${name}.wav`));
  await ensureBrowser();
  process.stdout.write("\nBundling ... ");
  const serveUrl = await bundle({ entryPoint: path.join(ENGINE, "src", "index.ts"), publicDir: path.join(ENGINE, "public") });
  console.log("OK");
  const inputBase = { name, timing, edit: editProps, brand: plan.brand ?? {} };

  if (startAt <= 2) {
    say("6 Preview tiap kalimat + cek tata letak + objek vs wajah");
    const inputProps = { ...inputBase, layoutCheck: true };
    const composition = await selectComposition({ serveUrl, id: "Edit", inputProps });
    mkdirSync(paths.preview, { recursive: true });
    const layout = [];
    const stills = [];
    for (const { s, start, end } of scenes) {
      // frame saat objek terakhir kalimat ini sudah muncul (atau tengah kalimat)
      const objs = objects.filter((o) => o.sid === s.id);
      const lastAt = Math.max(fr(start + (end - start) * 0.6), ...objs.map((o) => Math.max(o.at, ...[...(o.items ?? []), ...(o.rows ?? []), ...(o.bubbles ?? [])].map((x) => x.at))) .map((x) => x + 10));
      const frame = Math.max(0, Math.min(lastAt, fr(end) - 1, totalFrames - 1));
      const out = path.join(paths.preview, `scene-${String(stills.length + 1).padStart(2, "0")}.png`);
      let rep = null, ed = null;
      await renderStill({ composition, serveUrl, inputProps, frame, output: out, onBrowserLog: (l) => {
        const m = l.text.match(/^LAYOUT_PROBE (.*)$/s); if (m) rep = JSON.parse(m[1]);
        const e = l.text.match(/^EDIT_PROBE (.*)$/s); if (e) ed = JSON.parse(e[1]);
      } });
      if (rep) {
        // objek (bukan subtitle) tidak boleh menutup wajah di A-roll
        if (ed?.face && ed.mode === "aroll") {
          const fa = ed.face;
          for (const b of ed.boxes) {
            const ix = Math.max(0, Math.min(b.x + b.w, fa.x + fa.w) - Math.max(b.x, fa.x)), iy = Math.max(0, Math.min(b.y + b.h, fa.y + fa.h) - Math.max(b.y, fa.y));
            if (ix * iy > 0.12 * fa.w * fa.h) rep.errors.push(`objek "${b.label}" menutup wajah (${Math.round((ix * iy * 100) / (fa.w * fa.h))}%)`);
          }
        }
        // objek tidak boleh masuk zona subtitle saat subtitle tampil
        const zy0 = SUB_Y0;
        if (ed?.sub) for (const b of ed.boxes) if (b.y + b.h > zy0 + 10 && b.label !== "phone") rep.errors.push(`objek "${b.label}" menabrak zona subtitle (bawah y ${Math.round(b.y + b.h)} > ${zy0})`);
        layout.push({ label: `${s.id} (${(frame / FPS).toFixed(1)} dtk)`, frame, ...rep });
      }
      stills.push(`${s.id}=${out}`);
    }
    const { errors: le } = writeLayout(paths.preview, layout);
    // papan ringkas semua preview
    execFileSync(PY, [path.join(ENGINE, "scripts", "board_png.py"), path.join(paths.preview, "board.png"), ...stills.slice(0, MONTASE ? 48 : 24)]);
    console.log(`Preview: ${path.relative(ROOT, paths.preview)}/scene-NN.png + board.png`);
    if (le) L.errors += le;
  }

  if (draft || L.errors) {
    console.log(L.errors ? `\n${L.errors} error: perbaiki lalu jalankan lagi.` : `\nDraft selesai (${L.warns} peringatan). Periksa preview/board.png, lalu: npm run edit -- ${name}`);
    process.exit(L.errors ? 1 : 0);
  }

  if (startAt <= 3) {
    say("7 Render akhir");
    const inputProps = { ...inputBase, layoutCheck: false };
    const composition = await selectComposition({ serveUrl, id: "Edit", inputProps });
    const e = encodeFor(name);
    mkdirSync(paths.resultDir, { recursive: true });
    archiveResult(name);
    let last = -1;
    // Memori: A-roll + klip B-roll didekode compositor (OffthreadVideo). Cache bawaan Remotion bisa memakan separuh RAM dan
    // tiap tab Chromium ±300-500 MB, jadi di mesin kecil (< 7 GB, mis. VPS 4 GB) konkurensi & cache dibatasi agar tidak SIGKILL.
    const memGB = os.totalmem() / 2 ** 30;
    const memOpts = { offthreadVideoCacheSizeInBytes: Math.round(Math.min(1024, (memGB * 1024) / 8)) * 2 ** 20,
      ...(memGB < 7 ? { concurrency: memGB < 5 ? 1 : 2 } : {}) };
    await renderMedia({ composition, serveUrl, inputProps, ...memOpts, codec: "h264", crf: e.crf, x264Preset: e.preset,
      ...(e.maxrate ? { encodingMaxRate: String(e.maxrate), encodingBufferSize: String(e.bufsize) } : {}),
      pixelFormat: "yuv420p", audioCodec: "aac", audioBitrate: String(e.audioBitrate), outputLocation: paths.result,
      onProgress: ({ progress }) => { const p = Math.floor(progress * 10) * 10; if (p !== last) { last = p; process.stdout.write(`\rRender ${p}%`); } } });
    console.log(`\nSelesai: ${path.relative(ROOT, paths.result)} (${(totalFrames / FPS).toFixed(1)} dtk)`);
    // grading tercapai? (diukur pada A-roll sebelum grafis)
    const gm = (readJson(path.join(edir, "cut.json"), {}).calibration ?? [])[0];
    if (gm && G.lumaP50) {
      const d = (a, b) => Math.abs(a - b).toFixed(3);
      console.log(`  grading: luma p1 ${gm.lumaP1} (target ${G.lumaP1}, selisih ${d(gm.lumaP1, G.lumaP1)}) · p50 ${gm.lumaP50} (${G.lumaP50}) · p99 ${gm.lumaP99} (${G.lumaP99}) · kulit chroma ${gm.skinChroma} (target ${G.skinChroma})`);
      if (Math.abs(gm.lumaP50 - G.lumaP50) > 0.08 || Math.abs(gm.lumaP1 - G.lumaP1) > 0.05) warn("grading belum mencapai target luma (cek footage sangat gelap/terang)");
    }
    const qa = spawnSync("npm", ["run", "-s", "qa", "--", name], { cwd: ENGINE, encoding: "utf8" });
    qa.stdout.split("\n").filter((l) => /GAGAL|pengecekan|lolos/.test(l)).forEach((l) => console.log(`  QA ${l.trim()}`));
    if (existsSync(path.join(paths.dir, "posting", "caption.md"))) {
      const po = spawnSync("npm", ["run", "-s", "posting", "--", name], { cwd: ENGINE, encoding: "utf8" });
      po.stdout.split("\n").filter((l) => /OK|GAGAL|Hasil siap/.test(l)).forEach((l) => console.log(`  POST ${l.trim()}`));
    } else console.log("  POST dilewati: tulis Projects/<nama>/posting/caption.md (+ thumbnail.json) lalu npm run posting");
    console.log(`\n${L.warns} peringatan.`);
  }
};
