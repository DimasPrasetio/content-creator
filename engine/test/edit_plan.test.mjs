// Uji unit perencana murni mesin edit (zoom, ketukan, rentang layar). Jalankan: npm test (di engine/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { activityIn, beatSlots, screenRanges, splitSlots, zoomBox, zoomKeys } from "../scripts/edit_plan.mjs";

test("activityIn: tanpa data aktivitas → kosong", () => {
  assert.deepEqual(activityIn(null, 0, 5), { active: 0, full: 0, n: 0, box: null });
});

test("activityIn: sel yang berubah jadi kotak, layar berganti dihitung terpisah", () => {
  const act = { n: 4, fps: 1, grid: [4, 4], cells: [[5], [5], "F", []] };
  assert.deepEqual(activityIn(act, 0, 3), { active: 2, full: 1, n: 4, box: [0.25, 0.25, 0.25, 0.25] });
});

test("zoomBox: tanpa kotak → null; sumber sebentuk kanvas dan kotak besar → tampil utuh", () => {
  const o = { srcW: 1080, srcH: 1920, cw: 1080, ch: 1920 };
  assert.equal(zoomBox(null, o), null);
  assert.equal(zoomBox([0.1, 0.1, 0.8, 0.8], o), null);
});

test("zoomBox: kotak sebentuk kanvas, di dalam bingkai, memuat area aktif", () => {
  const box = [0.4, 0.4, 0.2, 0.2];
  const [x, y, w, h] = zoomBox(box, { srcW: 1920, srcH: 1080, cw: 1080, ch: 1920 });
  assert.ok(x >= 0 && y >= 0 && x + w <= 1.0001 && y + h <= 1.0001, "di dalam bingkai");
  assert.ok(Math.abs((w * 1920) / (h * 1080) - 1080 / 1920) < 0.01, "rasio = kanvas 9:16");
  assert.ok(x <= box[0] && x + w >= box[0] + box[2], "memuat kotak aktif (horizontal)");
});

test("zoomKeys: keadaan pendek digabung, linimasa tetap bersambung", () => {
  const A = [0, 0, 0.5, 0.5], B = [0.5, 0.5, 0.5, 0.5];
  const keys = zoomKeys([{ f0: 0, f1: 100, box: A }, { f0: 100, f1: 130, box: B }, { f0: 130, f1: 300, box: A }], { holdF: 60 });
  assert.equal(keys[0].f0, 0);
  assert.equal(keys.at(-1).f1, 300);
  for (let i = 1; i < keys.length; i++) assert.equal(keys[i].f0, keys[i - 1].f1);
  assert.ok(keys.every((k) => k.f1 - k.f0 >= 60));
  assert.ok(!keys.some((k) => k.box === B));
});

test("screenRanges: tanpa aktivitas, rekaman dibagi sebanding durasi scene", () => {
  assert.deepEqual(screenRanges(null, 10, [{ d: 1 }, { d: 3 }]), [[0, 2.5], [2.5, 10]]);
});

test("beatSlots: tanpa ketukan memakai kisi 100 BPM, slot bersambung sampai birama akhir", () => {
  const slots = beatSlots(null, { targetSec: 12 });
  assert.equal(slots[0].t0, 0);
  assert.equal(slots.at(-1).t1, 12);
  for (let i = 1; i < slots.length; i++) assert.equal(slots[i].t0, slots[i - 1].t1);
  assert.ok(slots.every((s) => s.t1 - s.t0 >= 0.3 && s.t1 - s.t0 <= 3.5));
});

test("splitSlots: potongan 1,5-3 dtk, tepi ditarik ke ketukan terdekat", () => {
  assert.deepEqual(splitSlots(0, 6, [2.1, 3.9]), [{ t0: 0, t1: 2.1 }, { t0: 2.1, t1: 3.9 }, { t0: 3.9, t1: 6 }]);
  assert.deepEqual(splitSlots(0, 1), [{ t0: 0, t1: 1 }]);
});
