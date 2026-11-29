// Proyek Sinema baru (npm run sinema -- --new --film=... --judul=...): Projects/<nama>/sinema.json + brief.md.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DIRS, NAME_RE, brandProfile, brandStyle, loadStyle, rejectPerVideo } from "../lib.mjs";
import { rel, slugify } from "./alat.mjs";

export const proyekBaru = ({ opt }) => {
  const film = opt("film") && path.resolve(opt("film"));
  if (!film || !existsSync(film)) throw new Error("Pemakaian: npm run sinema -- --new --film=<file film> --judul=\"Judul\" [--genre=..] [--musik=<lagu>]");
  const judul = opt("judul");
  if (!judul) throw new Error("--judul wajib (judul film, untuk riset sinopsis & konteks)");
  const brand = opt("brand") ?? "feminine-allure";
  rejectPerVideo(process.argv.slice(2), ["style"], brand);
  const prof = brandProfile(brand);
  if (!prof) console.log(`! Profil brand "${brand}" belum ada di Brands/; proyek tetap dibuat dengan style sinema.`);
  // style = style aktif brand (harus berjalur sinema); brand tanpa profil memakai style bawaan "sinema"
  const styleSlug = prof ? brandStyle(brand) : "sinema";
  if (prof && loadStyle(styleSlug ?? "sinema").jalur !== "sinema")
    throw new Error(`Brand ${brand} memakai style "${styleSlug}" (bukan jalur sinema). Ganti dulu: npm run brand -- style ${brand} sinema`);
  const d = new Date();
  const day = opt("tanggal") ?? `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const nn = (existsSync(DIRS.projects) ? readdirSync(DIRS.projects) : []).filter((n) => n.startsWith(`${day}-`)).map((n) => parseInt(n.split("-")[1]) || 0).reduce((a, b) => Math.max(a, b), 0) + 1;
  const name = `${day}-${String(nn).padStart(2, "0")}-${opt("slug") ?? slugify(`${brand.split("-")[0]}-${judul}`)}`;
  if (!NAME_RE.test(name)) throw new Error(`Nama proyek tidak valid: ${name}`);
  const dir = path.join(DIRS.projects, name);
  mkdirSync(path.join(dir, "sinema"), { recursive: true });
  mkdirSync(path.join(dir, "posting"), { recursive: true });
  const spec = {
    _doc: "Spesifikasi edit Sinema. Waktu boleh detik atau h:mm:ss.s (waktu FILM). Urutan shots = urutan di video. Rincian: Engine/styles/sinema/STYLE.md",
    profile: brand,
    style: styleSlug ?? "sinema",
    film: { path: film, judul, tahun: opt("tahun") ? Number(opt("tahun")) : null, genre: opt("genre") ?? null, bahasa: opt("bahasa") ?? prof?.bahasa ?? "en", srt: opt("srt") ? path.resolve(opt("srt")) : null },
    musik: opt("musik") ? { file: path.resolve(opt("musik")), drop: "auto", dropDi: "narasi2" } : null,
    narator: null,
    kandidat: [],
    shots: [],
    narasi: [],
    montase: { shots: [] },
    kunci: [],
    emosi: [],
    cover: null,
  };
  writeFileSync(path.join(dir, "sinema.json"), JSON.stringify(spec, null, 2) + "\n");
  writeFileSync(path.join(dir, "brief.md"), `# ${name}\n\n- Jenis: edit film (style Sinema), brand ${brand}\n- Film: ${judul}${spec.film.tahun ? ` (${spec.film.tahun})` : ""} · genre ${spec.film.genre ?? "-"} · ${film}\n- Musik: ${spec.musik?.file ?? "-"}\n- Dibuat ${new Date().toISOString().slice(0, 10)}\n`);
  console.log(`Proyek: ${rel(dir)}\nBerikutnya: npm run sinema -- ${name} --analyze`);
};
