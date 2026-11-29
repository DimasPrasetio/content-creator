// Tahap 3b mesin edit: musik latar (file pengguna -> music.wav), ketukan musik, dan rencana montase (potongan klip
// mengikuti ketukan atau kalimat voice over; disimpan di edit.json "montage").
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readJson, run } from "../lib.mjs";
import { beatSlots, pickMoments, splitSlots } from "../edit_plan.mjs";
import { MEDIA, PY, sha } from "./dasar.mjs";

export const musik = (C) => {
  const { plan, paths, edir, planFile, infos, MONTASE, MUSIK, MT, segs, wordMap, L } = C;
  const { err, warn } = L;
  let { cursor } = C;
  // musik dari file pengguna (edit.json "music": {file, start}) -> work/<nama>/music.wav 44,1 kHz (dipakai sound.py);
  // tanpa file: work/<nama>/music.wav dari npm run music (ElevenLabs) bila ada, selain itu musik sintetis 100 BPM
  const musicWav = path.join(paths.work, "music.wav");
  if (plan.music?.file) {
    const f = path.join(paths.dir, plan.music.file);
    if (!existsSync(f)) throw new Error(`Musik hilang: ${plan.music.file}`);
    const st = statSync(f), mk = sha([f, st.size, st.mtimeMs, plan.music.start ?? 0]), mj = path.join(edir, "music.json");
    if (readJson(mj, {}).key !== mk || !existsSync(musicWav)) {
      mkdirSync(paths.work, { recursive: true });
      run("ffmpeg", ["-v", "error", "-y", ...(plan.music.start ? ["-ss", String(plan.music.start)] : []), "-i", f, "-vn", "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le", musicWav]);
      writeFileSync(mj, JSON.stringify({ key: mk }));
    }
  }
  const beatsOf = () => {
    if (!existsSync(musicWav)) return null;
    const st = statSync(musicWav), bk = sha([st.size, st.mtimeMs]), bf = path.join(edir, "music.beats.json");
    if (readJson(bf, {}).key !== bk) {
      execFileSync(PY, [MEDIA, "beats", "--audio", musicWav, "--out", bf], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      writeFileSync(bf, JSON.stringify({ key: bk, ...readJson(bf) }));
    }
    return readJson(bf);
  };

  // montase: slot potongan (ketukan musik, atau 1,5-3 dtk per kalimat voice over) -> momen terbaik tiap klip; rencana
  // disimpan di edit.json "montage" (dipilih ulang otomatis bila musik/naskah/footage berubah, kecuali "auto": false)
  let montage = null;
  if (MONTASE) {
    const bt = beatsOf();
    const srcsM = plan.sources.map((_, i) => ({ src: i, dur: infos[i].duration, m: readJson(path.join(edir, `src${i + 1}.moments.json`), null) }));
    let slots;
    if (MUSIK) {
      const [d0, d1] = plan.duration ?? [];
      slots = beatSlots(bt, { start: 0, targetSec: d0 ? (d0 + d1) / 2 : MT.durationSec ?? 30, beatsPerShot: MT.beatsPerShot ?? [2, 4], shotSec: MT.shotSec ?? [0.6, 3.5], introBeats: MT.introBeats ?? 4 });
      if (slots.length) slots[0].t0 = 0;
    } else slots = wordMap.flatMap(({ s, start, end }) => splitSlots(start, end, bt?.beats ?? [], MT.voShotSec ?? [1.5, 3]).map((x) => ({ ...x, sid: s.id, ...(s.clips ? { allow: s.clips.map((n) => n - 1) } : {}) })));
    if (!slots.length) throw new Error("Montase: tidak ada slot potongan (musik terlalu pendek?)");
    const mkey = sha([slots, srcsM.map((x) => [x.src, +x.dur.toFixed(2), infos[x.src].key]), plan.order ?? MT.order ?? "urut"]);
    const saved = plan.montage;
    if (saved?.shots?.length && (saved.auto === false || saved.key === mkey)) {
      if (saved.auto === false && saved.key !== mkey) warn(`montage.shots dikoreksi manual, tetapi ${MUSIK ? "musik" : "voice over"}/footage sudah berubah: periksa ulang (hapus "montage" agar dipilih ulang otomatis)`);
      montage = saved.shots;
    } else {
      const picks = pickMoments(slots, srcsM, { edge: MT.edgeSec ?? 0.3, order: plan.order ?? MT.order ?? "urut" });
      montage = slots.map((sl, k) => ({ t: [sl.t0, sl.t1], src: picks[k].src + 1, from: picks[k].from, ...(picks[k].hold ? { hold: picks[k].hold } : {}), score: picks[k].score, ...(sl.sid ? { sid: sl.sid } : {}) }));
      plan.montage = { auto: true, key: mkey, tempo: bt?.beats?.length >= 8 ? Math.round(bt.tempo) : "kisi 100 BPM", shots: montage };
      writeFileSync(planFile, JSON.stringify(plan, null, 2) + "\n");
    }
    if (MUSIK && montage[0]?.t?.[0] !== 0) err("montage.shots[0]: harus mulai di 0");
    montage.forEach((sh, k) => {
      if (!(sh.src >= 1 && sh.src <= plan.sources.length)) return err(`montage.shots[${k}]: src ${sh.src} bukan nomor footage (1-${plan.sources.length})`);
      if (!(Array.isArray(sh.t) && sh.t[1] > sh.t[0])) return err(`montage.shots[${k}]: t harus [awal, akhir]`);
      if (k && Math.abs(sh.t[0] - montage[k - 1].t[1]) > 0.02) err(`montage.shots[${k}]: tidak bersambung dengan potongan sebelumnya`);
      const i = sh.src - 1, d = sh.t[1] - sh.t[0], from = Math.max(0, Math.min(sh.from ?? 0, infos[i].duration - 0.1)), vdur = Math.min(d, infos[i].duration - from);
      segs.push({ src: -1, in: sh.t[0], out: sh.t[1], outStart: sh.t[0], cam: i, vin: from, vdur: +vdur.toFixed(4), ...(d - vdur > 0.02 ? { hold: +(d - vdur).toFixed(3) } : {}), mute: true, seat: null, box: null, vk: `m${k}`, on: null });
      if (MUSIK) wordMap.push({ s: { id: `k${k + 1}`, objects: [], mode: "aroll" }, words: [], start: sh.t[0], end: sh.t[1] });
    });
    if (MUSIK) cursor = montage.at(-1).t[1];
  }
  return { montage, cursor };
};
