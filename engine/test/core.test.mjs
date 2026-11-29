// Uji unit modul inti bersama: argumen CLI, skema pengaturan, pembantu unggah, format jam jadwal.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cli } from "../scripts/core/args.mjs";
import { validate } from "../scripts/core/schema.mjs";
import { countRecent, localTime } from "../scripts/core/jadwal.mjs";
import { NO, YES, cleanCaption, failFields, finishCheck, parseLocalSchedule, pickTime, slugOk, tagsOf } from "../scripts/core/upload.mjs";

test("cli: posisi, --k=nilai (boleh berisi =), flag", () => {
  const { pos, opt, flag, has } = cli(["nama", "--a=1=2", "--flag", "x"]);
  assert.deepEqual(pos, ["nama", "x"]);
  assert.equal(opt("a"), "1=2");
  assert.equal(opt("b", "bawaan"), "bawaan");
  assert.equal(flag("flag"), true);
  assert.equal(has("flag"), true);
  assert.equal(flag("a"), false);
});

test("validate: tipe salah, kunci wajib, isi array, enum, map", () => {
  assert.deepEqual(validate("x", { type: "number" }), ["(akar): harus number (sekarang string)"]);
  assert.deepEqual(validate({}, { type: "object", keys: { a: { type: "string", required: true } } }), ["a: wajib diisi"]);
  assert.deepEqual(validate({ a: [1, "b"] }, { type: "object", keys: { a: { type: "array", of: { type: "number" } } } }), ["a[1]: harus number (sekarang string)"]);
  assert.equal(validate("c", { type: "string", enum: ["a", "b"] }).length, 1);
  assert.deepEqual(validate({ x: 1, _catatan: "s", y: "z" }, { type: "map", of: { type: "number" } }, "m"), ["m.y: harus number (sekarang string)"]);
  assert.deepEqual(validate({ lain: true }, { type: "object", keys: {} }), [], "kunci tak dikenal dibiarkan");
  assert.deepEqual(validate(null, { type: ["string", "null"] }), []);
});

test("slugOk, tagsOf, YES/NO", () => {
  assert.equal(slugOk("joki-premium"), true);
  assert.equal(slugOk("Joki"), false);
  assert.equal(slugOk("-a"), false);
  assert.equal(slugOk(undefined), false);
  assert.deepEqual(tagsOf("a #x #y_1 #"), ["#x", "#y_1"]);
  assert.ok(YES.test("Ya") && NO.test("tidak") && !YES.test("mungkin"));
});

test("cleanCaption: spasi rapi, tagar dipisah, ganda sekali, maksimal N tagar", () => {
  assert.equal(cleanCaption("Halo  dunia#a #b\n\n\n\n#A #c #d", 2), "Halo dunia #a #b");
  assert.equal(cleanCaption("Baris 1\r\nBaris 2  ", 5), "Baris 1\nBaris 2");
});

test("parseLocalSchedule: WIB → UTC, dibulatkan 5 menit, batas dekat/jauh", () => {
  const now = Date.UTC(2026, 10, 29, 0, 0); // 07:00 WIB
  const o = { now, offsetMin: 420, minMin: 20, maxDays: 10, close: "dekat", far: "jauh", round5: true };
  assert.deepEqual(parseLocalSchedule("2026-11-29 12:03", o), { utc: "2026-11-29T05:05:00.000Z", local: "2026-11-29 12:05" });
  assert.equal(parseLocalSchedule("2026-11-29T12.05", { ...o, ms: false }).utc, "2026-11-29T05:05:00Z");
  assert.throws(() => parseLocalSchedule("2026-11-29 07:10", o), /terlalu dekat: dekat/);
  assert.throws(() => parseLocalSchedule("2026-12-20 10:00", o), /terlalu jauh: jauh/);
  assert.throws(() => parseLocalSchedule("besok", o), /tidak dikenali/);
});

test("pickTime: wajib tepat satu pilihan waktu", () => {
  const run = (now, jadwal, resolve = (v) => ({ value: v })) => {
    const problems = [], notes = [];
    const r = pickTime({ now, jadwal, resolve, parse: (v) => ({ v }), problems, notes });
    return { r, problems, notes };
  };
  assert.deepEqual(run(true, null), { r: null, problems: [], notes: [] });
  assert.equal(run(false, null).problems.length, 1);
  assert.match(run(true, "x").problems[0], /salah satu/);
  assert.deepEqual(run(false, "berikutnya", () => ({ value: "v", note: "slot" })), { r: { v: "v" }, problems: [], notes: ["slot"] });
  assert.deepEqual(run(false, "x", () => { throw new Error("penuh"); }).problems, ["penuh"]);
});

test("finishCheck: tanpa masalah lolos; ada masalah → error berisi daftar masalah", () => {
  const lines = [];
  const log = (m) => lines.push(m);
  finishCheck({ notes: ["n"], problems: [], label: "TikTok", log });
  assert.equal(lines.length, 1);
  assert.throws(() => finishCheck({ notes: [], problems: ["a", "b"], label: "TikTok", log }), (e) => e.problems.length === 2 && /2 hal/.test(e.message));
});

test("failFields: berhasil → kosong; gagal → alasan + baris terakhir error", () => {
  assert.deepEqual(failFields({ ok: true }, "x"), {});
  assert.deepEqual(failFields(null, "a\nb"), { alasan: "unggah", pesan: "b" });
  assert.deepEqual(failFields({ ok: false, alasan: "captcha", pesan: "CAPTCHA" }, ""), { alasan: "captcha", pesan: "CAPTCHA" });
});

test("localTime: epoch + offset → 'YYYY-MM-DD HH:MM'", () => {
  assert.equal(localTime(Date.UTC(2026, 0, 1, 20, 0), 420), "2026-01-02 03:00");
});

test("countRecent: hanya unggahan sungguhan brand itu dalam jendela waktu", () => {
  const now = Date.parse("2026-11-29T12:00:00Z"), since = now - 24 * 3600e3;
  const at = (h) => new Date(now - h * 3600e3).toISOString();
  const recs = [
    { brand: "a", ok: true, at: at(1) },
    { brand: "a", ok: true, at: at(23.9) },
    { brand: "a", ok: true, at: at(25) }, // di luar 24 jam
    { brand: "a", ok: false, at: at(2) }, // gagal
    { brand: "a", ok: true, latihan: true, at: at(2) }, // latihan
    { brand: "a", ok: true, tiruan: { x: 1 }, at: at(2) }, // halaman tiruan selftest
    { brand: "b", ok: true, at: at(2) }, // brand lain
  ];
  assert.equal(countRecent(recs, "a", since), 2);
  assert.equal(countRecent(recs, "b", since), 1);
  assert.equal(countRecent([], "a", since), 0);
});
