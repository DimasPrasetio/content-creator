// Profil brand: buat, lihat, dan bagikan ke anggota tim (suara & gaya brand tetap sama siapa pun pembuatnya).
//
//   npm run brand -- list
//   npm run brand -- new <slug> --style=<style> [--name="Nama Brand"] [--left="TEKS KIRI"] [--right="TEKS KANAN"] [--voice=<voice>]
//   npm run brand -- style <slug> <style> [--warna=brand|style]   ganti style aktif brand (video berikutnya memakai style ini)
// Brand = identitas (nama, brand pojok, logo, warna brand, CTA, penutup, voice, kamus). Rasa video = STYLE (npm run style).
// Satu brand memakai TEPAT SATU style aktif (profile.json "style"); satu style boleh dipakai banyak brand. Tidak ada
// pilihan style per video, dan mesin tidak mengingat style video lama: video baru selalu memakai style aktif brand.
//   npm run brand -- pack <slug> [--scenes=a.tsx,b.tsx]   -> Brands/_export/<slug>.brand.tar.gz
//        isi: Brands/<slug>/ (profile.json, brand.md, MOTION.md, logo/, examples/) + scene Pop khusus brand (opsional)
//   npm run brand -- unpack <file.brand.tar.gz> [--force]  -> pasang di workspace ini (Brands/<slug>/ + Engine/src/pop/custom/)
// Paket TIDAK berisi key, token, atau hasil video. Kirim lewat jalur yang Anda percaya (drive tim, repo privat, dsb.).
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PROFILE, cli, validate, DIRS, ENGINE, ROOT, brandStyle, config, listStyles, loadStyle, readJson, run } from "./lib.mjs";

const { pos, opt, flag } = cli();
const [cmd, arg] = pos;
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const CUSTOM = path.join(ENGINE, "src", "pop", "custom");
const today = () => new Date().toISOString().slice(0, 10);
const styleList = () => listStyles().map((s) => `${s.slug} (${s.title}, ${s.kind === "edit" ? "edit footage" : `jalur ${s.jalur ?? "html"}`})`).join(", ");
/** Style sah untuk dipakai brand: slug kanonik; melempar error berisi daftar style bila tidak dikenal. */
const pickStyle = (name) => {
  if (!name) throw new Error(`Style wajib (satu brand = satu style aktif). Tersedia: ${styleList()}`);
  try {
    return loadStyle(name);
  } catch {
    throw new Error(`Style "${name}" tidak ada. Tersedia: ${styleList()}`);
  }
};
const pickWarna = (w) => {
  if (w !== undefined && !["brand", "style"].includes(w)) throw new Error("--warna=brand | style");
  return w;
};

if (cmd === "list" || !cmd) {
  const rows = (existsSync(DIRS.brands) ? readdirSync(DIRS.brands) : [])
    .filter((d) => existsSync(path.join(DIRS.brands, d, "profile.json")))
    .map((slug) => {
      const p = readJson(path.join(DIRS.brands, slug, "profile.json"), {});
      const has = (f) => (existsSync(path.join(DIRS.brands, slug, f)) ? "ya" : "-");
      return { slug, nama: p.nama ?? "", voice: p.voice?.voice ?? "", style: brandStyle(slug) ?? "", brandMd: has("brand.md"), motionMd: has("MOTION.md"), logo: has("logo"), skema: validate(p, PROFILE).length ? "MASALAH (npm run check)" : "ok" };
    });
  rows.length ? console.table(rows) : console.log("Belum ada profil brand. Buat: npm run brand -- new <slug>");
} else if (cmd === "new") {
  if (!arg || !SLUG.test(arg)) throw new Error("Slug wajib: huruf kecil/angka/minus, mis. npm run brand -- new tokobaju");
  const dir = path.join(DIRS.brands, arg);
  if (existsSync(path.join(dir, "profile.json"))) throw new Error(`Brand ${arg} sudah ada`);
  const st = pickStyle(opt("style"));
  const warna = pickWarna(opt("warna"));
  mkdirSync(path.join(dir, "logo"), { recursive: true });
  mkdirSync(path.join(dir, "examples"), { recursive: true });
  const el = config().elevenlabs ?? {};
  const prof = {
    nama: opt("name") ?? arg,
    brand: { left: opt("left") ?? "", right: opt("right") ?? "" },
    voice: { voice: opt("voice") ?? el.voice ?? "George", model: el.model ?? "eleven_v4", stability: el.stability ?? 0.7, similarityBoost: el.similarityBoost ?? 0.5, seed: el.seed ?? 4242 },
    style: st.slug,
    ...(warna ? { warna } : {}),
    pronounce: {},
    asrAlias: {},
    catatan: [`${today()}: profil dibuat (style ${st.slug})`],
  };
  writeFileSync(path.join(dir, "profile.json"), JSON.stringify(prof, null, 2) + "\n");
  console.log(`Dibuat: ${path.relative(ROOT, dir)}/ (profile.json, logo/, examples/). Lengkapi brand.md + MOTION.md lewat skill brand-intake.`);
} else if (cmd === "style") {
  const file = path.join(DIRS.brands, arg ?? "", "profile.json");
  if (!arg || !existsSync(file)) throw new Error("Pemakaian: npm run brand -- style <brand> <style> [--warna=brand|style] (brand: npm run brand -- list)");
  const prof = readJson(file, {});
  const lama = brandStyle(arg);
  if (!pos[2]) {
    console.log(`Style aktif brand ${arg}: ${lama ?? "(belum ada)"}${prof.warna ? ` · warna ${prof.warna}` : ""}\nGanti: npm run brand -- style ${arg} <style>. Tersedia: ${styleList()}`);
    process.exit(0);
  }
  const st = pickStyle(pos[2]);
  const warna = pickWarna(opt("warna"));
  const next = { ...prof, style: st.slug };
  if (warna) next.warna = warna;
  else if (lama !== st.slug) delete next.warna; // warna pasangan lama tidak dibawa ke style baru
  const berubah = lama !== st.slug || prof.warna !== next.warna;
  if (berubah) next.catatan = [...(prof.catatan ?? []), `${today()}: style ${lama ?? "-"} -> ${st.slug}${next.warna ? ` (warna ${next.warna})` : ""}`];
  const masalah = validate(next, PROFILE);
  if (masalah.length) throw new Error(`Profil ${arg} tidak sesuai skema setelah diganti:\n- ${masalah.join("\n- ")}`);
  if (berubah) writeFileSync(file, JSON.stringify(next, null, 2) + "\n");
  const jalan = st.kind === "edit" ? "npm run edit" : st.jalur === "sinema" ? "npm run sinema" : st.jalur === "Pop" ? "npm run render (Pop)" : st.jalur === "mg4" ? "npm run mg4" : "npm run new";
  console.log(berubah ? `Brand ${arg}: style ${lama ?? "-"} -> ${st.slug}${next.warna ? ` · warna ${next.warna}` : ""}. Video berikutnya memakai style ini (${jalan}); video lama tidak diubah.` : `Brand ${arg} sudah memakai style ${st.slug}.`);
} else if (cmd === "pack") {
  if (!arg || !existsSync(path.join(DIRS.brands, arg, "profile.json"))) throw new Error(`Brand tidak ada: Brands/${arg}/profile.json`);
  const scenes = (opt("scenes") ?? "").split(",").filter(Boolean);
  for (const s of scenes) if (!existsSync(path.join(CUSTOM, s))) throw new Error(`Scene tidak ada: Engine/src/pop/custom/${s}`);
  const stage = path.join(ENGINE, "work", `_brandpack-${arg}`);
  rmSync(stage, { recursive: true, force: true });
  mkdirSync(path.join(stage, "Brands"), { recursive: true });
  run("cp", ["-R", path.join(DIRS.brands, arg), path.join(stage, "Brands", arg)]);
  if (scenes.length) {
    mkdirSync(path.join(stage, "custom"), { recursive: true });
    for (const s of scenes) run("cp", [path.join(CUSTOM, s), path.join(stage, "custom", s)]);
  }
  writeFileSync(path.join(stage, "brand-pack.json"), JSON.stringify({ slug: arg, scenes, at: new Date().toISOString(), format: 1 }, null, 2));
  const outDir = path.join(DIRS.brands, "_export");
  mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `${arg}.brand.tar.gz`);
  run("tar", ["-czf", out, "--exclude", ".DS_Store", "-C", stage, "."]);
  rmSync(stage, { recursive: true, force: true });
  console.log(`Paket brand: ${path.relative(ROOT, out)}${scenes.length ? ` (+ ${scenes.length} scene Pop)` : ""}. Kirim ke anggota tim; mereka: npm run brand -- unpack <file>`);
} else if (cmd === "unpack") {
  if (!arg || !existsSync(arg)) throw new Error("File paket tidak ditemukan");
  const stage = path.join(ENGINE, "work", `_brandunpack-${Date.now()}`);
  mkdirSync(stage, { recursive: true });
  run("tar", ["-xzf", path.resolve(arg), "-C", stage]);
  const meta = readJson(path.join(stage, "brand-pack.json"), null);
  if (!meta?.slug || !SLUG.test(meta.slug)) throw new Error("Bukan paket brand content-creator");
  const dst = path.join(DIRS.brands, meta.slug);
  if (existsSync(dst) && !flag("force")) throw new Error(`Brands/${meta.slug} sudah ada; tambahkan --force untuk menimpa`);
  rmSync(dst, { recursive: true, force: true });
  run("cp", ["-R", path.join(stage, "Brands", meta.slug), dst]);
  let n = 0;
  for (const s of meta.scenes ?? []) {
    const to = path.join(CUSTOM, path.basename(s));
    if (existsSync(to) && !flag("force")) console.warn(`! scene ${s} sudah ada, dilewati (pakai --force untuk menimpa)`);
    else (run("cp", [path.join(stage, "custom", path.basename(s)), to]), n++);
  }
  rmSync(stage, { recursive: true, force: true });
  console.log(`Terpasang: Brands/${meta.slug}/${n ? ` + ${n} scene Pop` : ""}. Pakai di naskah: profile: ${meta.slug}${n ? " (jalankan npm run typecheck)" : ""}`);
} else {
  throw new Error("Perintah: list | new <slug> --style=<style> | style <slug> [<style>] | pack <slug> [--scenes=a.tsx] | unpack <file> [--force]");
}
