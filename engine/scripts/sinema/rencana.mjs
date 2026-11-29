// Mesin Sinema: rencana linimasa (shot, narasi, musik + drop, montase di ketukan, penjaga frame nyasar, penutup).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { ENGINE, readJson, run } from "../lib.mjs";
import { FPS, PY, hash, py, toSec } from "./alat.mjs";

/** Detik lagu "drop" otomatis: ketukan dengan lonjakan energi terbesar (rata-rata 8 ketukan sesudah vs sebelum). */
export const autoDrop = (b) => {
  const e = b.energy ?? [];
  let best = 0, at = b.beats[0] ?? 0;
  for (let i = 8; i < e.length - 8; i++) {
    if (b.beats[i] < 8) continue;
    const m = (a, z) => e.slice(a, z).reduce((x, y) => x + y, 0) / (z - a);
    const d = m(i, i + 8) - m(i - 8, i);
    if (d > best) (best = d), (at = b.beats[i]);
  }
  return at;
};

export const rencana = (K) => {
  const { spec, st, prof, W, film, filmDur, L: { warn } } = K;
  let musicWav = path.join(W, "musik.wav");
  const beatsOf = () => {
    if (!spec.musik?.file) return null;
    if (!existsSync(spec.musik.file)) throw new Error(`File musik tidak ditemukan: ${spec.musik.file}`);
    const key = hash([spec.musik.file, statSync(spec.musik.file).mtimeMs]);
    const bj = path.join(W, `beats-${key}.json`);
    musicWav = path.join(W, `musik-${key}.wav`);
    if (!existsSync(musicWav) || !existsSync(bj)) {
      run("ffmpeg", ["-v", "error", "-y", "-i", spec.musik.file, "-map", "0:a:0", "-ar", "48000", "-ac", "2", musicWav]);
      execFileSync(PY, [path.join(ENGINE, "scripts", "edit_media.py"), "beats", "--audio", musicWav, "--out", bj], { cwd: ENGINE, stdio: ["ignore", "ignore", "inherit"] });
    }
    return readJson(bj);
  };

  const plan = (narr) => {
    const fx = st.fx ?? {};
    const zoomOf = (z) => (z === "in" ? [1, fx.punchIn ?? 1.08] : z === "out" ? [fx.punchIn ?? 1.08, 1] : Array.isArray(z) ? z : [1, 1]);
    const A = st.audio ?? {};
    const shots = (spec.shots ?? []).map((s, i) => {
      const a = toSec(s.t[0]), b = toSec(s.t[1]);
      if (!(b > a)) throw new Error(`shot ${i + 1}: t[1] harus > t[0]`);
      const babak = s.babak ?? "dialog";
      const speed = s.speed ?? 1;
      return { i: i + 1, kind: "main", babak, a, b, speed, d: (b - a) / speed, cx: s.cx ?? 0.5, cy: s.cy ?? 0.5, scale: s.scale ?? 1, zoom: zoomOf(s.zoom), fx: s.fx ?? [], sub: s.sub ?? true, gain: s.audio ?? (babak === "dialog" ? 1 : 0.85), lock: s.lock ?? false, catatan: s.catatan ?? "" };
    });
    if (!shots.length) throw new Error('sinema.json "shots" masih kosong (lihat STYLE.md: babak dialog -> aksi -> montase)');
    let t = 0;
    for (const s of shots) (s.start = t), (t += s.d);
    const mainEnd = t;
    const N = (narr ?? []).map((n, k) => {
      const sh = shots[(n.shot ?? 1) - 1];
      if (!sh) throw new Error(`narasi ${k + 1}: shot ${n.shot} tidak ada`);
      return { ...n, k: k + 1, at: sh.start + (n.offset ?? 0.15) };
    });
    // musik: detik lagu "drop" jatuh di detik video "dropDi" (bawaan: awal narasi 2)
    const beats = beatsOf();
    let offset = 0, dropSec = null, dropAt = null;
    if (beats) {
      dropSec = spec.musik.drop == null || spec.musik.drop === "auto" ? autoDrop(beats) : toSec(spec.musik.drop);
      const dd = spec.musik.dropDi ?? "narasi2";
      const m = String(dd).match(/^narasi(\d)$/);
      dropAt = m ? (N[+m[1] - 1]?.at ?? shots.find((s) => s.babak === "aksi")?.start ?? 0) : toSec(dd);
      offset = spec.musik.mulai != null ? toSec(spec.musik.mulai) : dropSec - dropAt;
    }
    // montase di ketukan
    const M = st.babak?.montase ?? {};
    const mont = (spec.montase?.shots ?? []).map((s, k) => ({ i: shots.length + k + 1, kind: "montase", babak: "montase", a: toSec(s.t?.[0] ?? s.t), speed: s.speed ?? 1, cx: s.cx ?? 0.5, cy: s.cy ?? 0.5, scale: s.scale ?? 1, zoom: zoomOf(s.zoom ?? [1, 1.04]), fx: s.fx ?? [], sub: s.sub ?? false, gain: s.audio ?? A.filmUnderMontage ?? 0.15, lock: s.lock ?? false, catatan: s.catatan ?? "" }));
    if (mont.length) {
      let times = null;
      if (beats?.beats?.length) {
        const vb = beats.beats.map((b) => b - offset).filter((x) => x > 0.5);
        const ibi = vb.length > 2 ? (vb.at(-1) - vb[0]) / (vb.length - 1) : 0.63;
        let bps = spec.montase?.beatsPerShot ?? M.beatsPerShot ?? 1;
        while (ibi * bps < (M.shotSec?.[0] ?? 0.4)) bps *= 2;
        const i0 = vb.findIndex((x) => x >= mainEnd - 0.12);
        if (i0 >= 0 && i0 + mont.length * bps < vb.length) times = mont.map((_, k) => [vb[i0 + k * bps], vb[i0 + (k + 1) * bps]]);
        else warn("ketukan musik tidak cukup untuk montase: interval tetap 0,63 dtk");
      }
      if (!times) {
        const iv = spec.montase?.shotSec ?? 0.63;
        times = mont.map((_, k) => [mainEnd + k * iv, mainEnd + (k + 1) * iv]);
      }
      // shot utama terakhir diperpanjang sampai ketukan pertama montase
      const last = shots.at(-1);
      last.d += times[0][0] - mainEnd;
      mont.forEach((s, k) => ((s.start = times[k][0]), (s.d = times[k][1] - times[k][0]), (s.b = s.a + s.d * s.speed)));
    }
    const all = [...shots, ...mont];
    for (const s of all) {
      s.f0 = Math.round(s.start * FPS);
      s.f1 = Math.max(s.f0 + 1, Math.round((s.start + s.d) * FPS));
      s.src = (s.f1 - s.f0) / FPS * s.speed;
      if (s.a + s.src > filmDur + 0.05) warn(`shot ${s.i}: melewati akhir film`);
      const lim = (st.babak?.[s.babak]?.shotSec ?? [0, 99]);
      if (s.kind === "main" && (s.d < lim[0] - 0.05 || s.d > lim[1] + 0.05)) warn(`shot ${s.i} (${s.babak}) ${s.d.toFixed(2)} dtk di luar ${lim[0]}-${lim[1]} dtk`);
    }
    // penjaga "frame nyasar": potongan asli film yang jatuh dekat tepi shot (1-8 frame adegan lain) terasa seperti
    // cut yang kasar. Sumber shot aksi/montase digeser sedikit; dialog tidak (sinkron ucapan). Matikan: "sliverGuard": false.
    const SG = spec.sliverGuard === false ? null : { edgeSec: 0.35, maxShiftSec: { aksi: 1, montase: 1.5 }, cutPenaltySec: 0.5, thr: 0.25, ...(fx.sliverGuard ?? {}), ...(typeof spec.sliverGuard === "object" ? spec.sliverGuard : {}) };
    if (SG) {
      const sj = path.join(W, `scenes-${SG.thr}.json`);
      if (!existsSync(sj)) py(["scenes", "--film", film, "--out", sj, "--thr", String(SG.thr)]);
      const cuts = JSON.parse(readFileSync(sj, "utf8")).cuts;
      for (const s of all) {
        const max = SG.maxShiftSec[s.babak];
        if (s.lock || !max) continue;
        // margin ±0,05 dtk: fps 24→30 mengambil frame terdekat, jadi potongan yang "pas di tepi" tetap bisa jadi 1 frame nyasar
        const L = s.src, edge = SG.edgeSec, m = SG.marginSec ?? 0.05;
        const cost = (a0) => {
          if (a0 < 0 || a0 + L > filmDur) return Infinity;
          const inn = cuts.filter((c) => c > a0 - m && c < a0 + L + m);
          if (inn.some((c) => c - a0 < edge || a0 + L - c < edge)) return Infinity;
          return Math.abs(a0 - s.a) + inn.length * SG.cutPenaltySec;
        };
        if (cost(s.a) < Infinity) continue;
        let best = null;
        for (let d = -max; d <= max + 1e-9; d += 1 / 48) {
          const c = cost(s.a + d);
          if (c < (best?.c ?? Infinity)) best = { c, a: s.a + d };
        }
        if (!best) { warn(`shot ${s.i}: ada potongan film dekat tepi shot (frame nyasar), tak ada geseran ≤ ${max} dtk yang bersih`); continue; }
        console.log(`  · shot ${s.i}: sumber ${s.a.toFixed(2)} → ${best.a.toFixed(2)} dtk film (${best.a >= s.a ? "+" : ""}${(best.a - s.a).toFixed(2)} dtk, hindari frame nyasar dari potongan film)`);
        s.a = +best.a.toFixed(3);
        s.b = s.a + s.src;
      }
    }
    for (let k = 1; k < all.length; k++) all[k].f0 = all[k - 1].f1; // tanpa celah
    let totalFrames = all.at(-1).f1;
    let total = totalFrames / FPS;
    const E = fx.ending ?? { whipSec: 0.3, flashSec: 0.15, fadeSec: 0.6 };
    const ending = { whip: Math.round(E.whipSec * FPS), flash: Math.round(E.flashSec * FPS), fade: Math.round(E.fadeSec * FPS) };
    ending.f0 = totalFrames - ending.whip - ending.flash - ending.fade;
    // outro: layar hitam penuh + nama brand sinematik setelah lingkaran memudar (musik tetap jalan lalu memudar)
    const filmFrames = totalFrames;
    const OS = { ...(fx.outro ?? {}), ...(spec.outro && typeof spec.outro === "object" ? spec.outro : {}) };
    const outroText = spec.outro === false || OS.enabled === false ? null : OS.text ?? (typeof spec.watermark === "string" ? spec.watermark : null) ?? prof.watermark ?? null;
    const outro = outroText ? { f0: filmFrames, frames: Math.round((OS.sec ?? 3.4) * FPS), text: String(outroText).toUpperCase(), fadeSec: OS.musicFadeSec ?? 1.4, musicLevel: OS.musicLevel ?? 0.9 } : null;
    if (outro) totalFrames += outro.frames;
    total = totalFrames / FPS;
    // cek narasi
    const nz = st.narasi ?? {};
    if (N.length !== (nz.count ?? 3)) warn(`narasi ${N.length} titik (aturan style: ${nz.count ?? 3})`);
    N.forEach((n, k) => {
      const wc = n.text.split(/\s+/).length;
      if (nz.words && (wc < nz.words[0] || wc > nz.words[1])) warn(`narasi ${k + 1}: ${wc} kata (aturan ${nz.words[0]}-${nz.words[1]})`);
      if (n.at + n.dur > filmFrames / FPS - 0.3) warn(`narasi ${k + 1} melewati akhir video`);
      if (N[k + 1] && n.at + n.dur + 0.2 > N[k + 1].at) warn(`narasi ${k + 1} bertabrakan dengan narasi ${k + 2}`);
    });
    const dr = st.babak?.duration;
    if (dr && (total < dr[0] || total > dr[1])) warn(`durasi ${total.toFixed(1)} dtk di luar ${dr[0]}-${dr[1]} dtk`);
    return { shots: all, narr: N, totalFrames, total, filmFrames, ending, outro, music: beats ? { offset, dropSec, dropAt, tempo: beats.tempo } : null };
  };
  // musikWav dibaca saat mix (berkas WAV lagu ditentukan oleh beatsOf di dalam plan)
  return { plan, musikWav: () => musicWav };
};
