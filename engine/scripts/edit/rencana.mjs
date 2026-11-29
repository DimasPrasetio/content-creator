// Rencana edit (edit.json) + turunan yang dipakai semua langkah: style, kanvas, pembicara, jenis footage & narasi.
import path from "node:path";
import { FORMATS, ROOT, normFormat, readJson } from "../lib.mjs";
import { editStyle } from "./dasar.mjs";

export const muatRencana = ({ name, planFile }) => {
  const plan = readJson(planFile, null);
  if (!plan) throw new Error(`Belum ada ${path.relative(ROOT, planFile)}: npm run edit -- ${name} --new --jenis=<jenis> --input=<footage>`);
  const S = editStyle(plan.style ?? "ngobrol");
  // kanvas (v0.8): edit.json "format"; 9:16 = perilaku lama persis
  const CV = FORMATS[normFormat(plan.format)], CW = CV.w, CH = CV.h, ASP = CW / CH, LAND = CW > CH, V916 = CV.format === "9:16";
  const SUB_Y0 = V916 ? S.type?.subtitle?.zoneY?.[0] ?? 1244 : CV.safe.b - (LAND ? 150 : 170);
  const pace = S.pace ?? {};
  // podcast (v0.9): pembicara, multikamera, sumber suara (nomor footage 1..n di edit.json, indeks 0.. di sini)
  const NSPK = plan.speakers?.length ?? 0, DIAR = NSPK >= 2;
  const MC = !!plan.multicam && plan.sources.length > 1;
  const AUD = MC ? Math.max(0, (plan.audio ?? 1) - 1) : -1;
  // v0.10: jenis footage & narasi; layar = sumber rekaman layar (indeks), FC = kamera wajah (indeks) atau -1
  const KIND = plan.kind ?? S.footage ?? "bicara", LAYAR = KIND === "layar", MONTASE = KIND === "montase";
  const NARASI = plan.narasi ?? (MONTASE ? "musik" : "rekaman"), VO = NARASI === "ai", MUSIK = NARASI === "musik";
  const SCR = LAYAR ? (plan.screen ?? 1) - 1 : -1;
  const FC = LAYAR && plan.facecam?.src ? plan.facecam.src - 1 : -1;
  // sumber suara (waktu acuan): multikamera "audio"; layar = "audio" atau rekaman layar
  const AUDI = MC ? AUD : LAYAR ? (plan.audio ?? SCR + 1) - 1 : -1;
  const SYNCED = MC || (LAYAR && FC >= 0);
  const offOf = (i) => (SYNCED ? plan.sources[i]?.offset ?? 0 : 0);
  const SC = S.screen ?? {}, MT = S.montage ?? {};
  return { plan, S, CV, CW, CH, ASP, LAND, V916, SUB_Y0, pace, NSPK, DIAR, MC, AUD, KIND, LAYAR, MONTASE, NARASI, VO, MUSIK, SCR, FC, AUDI, SYNCED, offOf, SC, MT };
};
