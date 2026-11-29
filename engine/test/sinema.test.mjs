// Uji unit bagian murni mesin Sinema (format waktu, SRT, sebaran kata, titik drop musik, grading).
import { test } from "node:test";
import assert from "node:assert/strict";
import { hms, normTok, parseSrt, slugify, spread, toSec } from "../scripts/sinema/alat.mjs";
import { autoDrop } from "../scripts/sinema/rencana.mjs";
import { gradeVf } from "../scripts/sinema/potong.mjs";

test("hms & toSec saling balik", () => {
  assert.equal(hms(3725.5), "1:02:05.5");
  assert.equal(toSec("1:02:05.5"), 3725.5);
  assert.equal(toSec("90"), 90);
  assert.equal(toSec(12), 12);
  assert.throws(() => toSec("a:b"), /tidak dikenal/);
});

test("slugify & normTok", () => {
  assert.equal(slugify("Halo Dunia! Ini_Tes"), "halo-dunia-ini-tes");
  assert.equal(normTok("Halo,"), "halo");
  assert.equal(normTok("—"), "");
});

test("parseSrt: tag, [musik], (tawa) dibuang; blok kosong dilewati", () => {
  const srt = "﻿1\r\n00:00:01,000 --> 00:00:02,500\r\n<i>Halo</i> [musik]\r\n\r\n2\n00:00:03.000 --> 00:00:04,000\n(tawa)\n";
  assert.deepEqual(parseSrt(srt), [{ s: 1, e: 2.5, text: "Halo" }]);
});

test("spread: kata tersebar berurutan di dalam rentang", () => {
  const w = spread("aa bbbb ,", 0, 10);
  assert.deepEqual(w.map((x) => x.w), ["aa", "bbbb"]);
  assert.equal(w[0].s, 0);
  assert.ok(w[0].e <= w[1].s && w[1].e <= 10);
});

test("autoDrop: lompatan energi terbesar; tanpa energi → ketukan pertama", () => {
  const beats = Array.from({ length: 40 }, (_, i) => i);
  assert.equal(autoDrop({ beats, energy: beats.map((i) => (i < 20 ? 0.2 : 0.9)) }), 20);
  assert.equal(autoDrop({ beats: [0.5, 1] }), 0.5);
});

test("gradeVf: style + spec digabung (spec menang)", () => {
  assert.equal(
    gradeVf({ grade: { contrast: 1.1, saturation: 1.2 } }, { grade: { saturation: 0.9, sharpen: 0.5 } }),
    "eq=contrast=1.1:saturation=0.9:brightness=0:gamma=1,colorbalance=rs=0:gs=0:bs=0:rh=0:gh=0:bh=0,unsharp=5:5:0.5",
  );
});
