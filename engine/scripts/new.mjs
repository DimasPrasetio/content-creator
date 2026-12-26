// Siapkan proyek jalur C (HTML) dari kit standar + STYLE (rasa) + identitas brand, supaya per video cukup menulis html/scenes.js.
// Pemakaian: npm run new -- <nama> [--brand=<slug>] [--format=9:16|16:9|4:5|1:1] [--bab=tanpa|label|kartu] [--scenes=N] [--refresh-kit]
//   - style: SELALU style aktif brand (profile.json "style", warna dari profile "warna" atau bawaan style). Tidak ada
//            --style per video; ganti style brand: npm run brand -- style <brand> <style>. Video lama tidak diingat.
//   - format: kanvas asli (bawaan 9:16; 16:9 = YouTube/landscape, 4:5 & 1:1 = feed), dicatat di storyboard "format"
//   - bab: tampilan bab dari "> bab: <judul>" di naskah (tanpa = tidak tampil; label = label atas; kartu = label + kartu judul)
//   - tema:  kit bawaan < style.theme < identitas brand (watermark, mark, CTA, penutup, ui) < warna brand (bila warna = brand)
//            brand tanpa style (mis. "umum"): kit bawaan < Brands/<slug>/theme.json
//   - kit:   index.html, kit.css, kit-core.js, kit-camera.js, kit-stok.js, peta-jalur.js, kit-peta.js, kit-run.js (+ cap brand theme.ui.stamp) disalin ke Projects/<nama>/html/ (proyek tetap utuh walau kit berubah)
//   - jumlah scene dari script.md (atau --scenes=N); scenes.js & storyboard.json yang sudah ada tidak ditimpa (style/warna dicatat)
//   - --refresh-kit: hanya salin ulang file kit + theme.js (mis. setelah tema brand/style diubah)
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cli, DIRS, ENGINE, NAME_RE, P, ROOT, brandOf, brandStyle, brandWarna, kitTheme, loadStyle, normFormat, parseScript, readJson, rejectPerVideo } from "./lib.mjs";

const { args, pos, opt, flag } = cli();
const name = pos[0];
if (!name || !NAME_RE.test(name)) throw new Error("Pemakaian: npm run new -- YYYYMMDD-NN-slug [--brand=<slug>] [--format=..] [--bab=..]");
const p = P(name);
const brand = opt("brand", brandOf(name));
rejectPerVideo(args, ["style", "warna"], brand);
const KIT = path.join(ENGINE, "kit", "html");
for (const d of [p.html, path.join(p.dir, "posting"), p.assets]) mkdirSync(d, { recursive: true });

// 1) style aktif brand + tema
const sbOld = readJson(p.storyboard, null);
const styleName = brandStyle(brand);
if (styleName) {
  const st = loadStyle(styleName);
  if ((st.jalur ?? "html") !== "html")
    throw new Error(
      `Brand ${brand} memakai style "${st.slug}" (jalur ${st.jalur}), bukan jalur HTML: ${st.jalur === "Pop" ? "storyboard \"composition\": \"Pop\" lalu npm run render" : st.jalur === "sinema" ? "npm run sinema" : st.kind === "edit" ? "npm run edit" : "lihat STYLE.md style itu"}` +
        ` (atau ganti style brand: npm run brand -- style ${brand} <style>)`,
    );
}
const brandTheme = path.join(DIRS.brands, brand, "theme.json");
if (!styleName && !existsSync(brandTheme)) console.warn(`  !     brand ${brand} belum punya style maupun ${path.relative(ROOT, brandTheme)}: pakai tema bawaan kit (npm run brand -- style ${brand} <style>)`);
const { theme, style, warna, sumber } = kitTheme({ brand, style: styleName, warna: brandWarna(brand) });
// cap/segel brand untuk kit kamera (theme.ui.stamp = path relatif ke Brands/<slug>/) -> html/stamp.<ext>
if (theme.ui?.stamp) {
  const src = path.join(DIRS.brands, brand, theme.ui.stamp);
  if (existsSync(src)) { const dst = `stamp${path.extname(src)}`; copyFileSync(src, path.join(p.html, dst)); theme.ui.stampSrc = dst; }
  else console.warn(`  !     ui.stamp ${path.relative(ROOT, src)} tidak ada: cap memakai lingkaran ✓ bawaan`);
}
// logo brand sebagai watermark (theme.watermark.image = path relatif ke Brands/<slug>/) -> html/watermark.<ext>
if (theme.watermark?.image) {
  const src = path.join(DIRS.brands, brand, theme.watermark.image);
  if (existsSync(src)) { const dst = `watermark${path.extname(src)}`; copyFileSync(src, path.join(p.html, dst)); theme.watermark.src = dst; }
  else console.warn(`  !     watermark.image ${path.relative(ROOT, src)} tidak ada: watermark memakai teks parts`);
}
writeFileSync(path.join(p.html, "theme.js"), `// tema ${style ? `style ${style} · brand ${brand} · warna ${warna}` : brand} (dibuat npm run new dari ${sumber.join(" < ")})\nconst THEME = ${JSON.stringify(theme, null, 2)};\n`);
for (const f of ["index.html", "kit.css", "kit-core.js", "kit-camera.js", "kit-stok.js", "peta-jalur.js", "kit-peta.js", "kit-run.js"]) copyFileSync(path.join(KIT, f), path.join(p.html, f));
// kit milik style (Styles/<slug>/kit/*.js|*.css, mis. rig karakter style Cartoon): disalin ke html/, css dimuat di <head>,
// js dimuat sesudah kit-camera.js dan sebelum scenes.js (urut nama file). Ikut disalin ulang oleh --refresh-kit.
if (style) {
  const extra = [];
  for (const d of loadStyle(style).dirs) {
    const k = path.join(d, "kit");
    if (existsSync(k)) for (const f of readdirSync(k).sort()) if (/\.(js|css)$/.test(f) && !extra.includes(f)) { copyFileSync(path.join(k, f), path.join(p.html, f)); extra.push(f); }
  }
  if (extra.length) {
    const ix = path.join(p.html, "index.html");
    let html = readFileSync(ix, "utf8");
    const css = extra.filter((f) => f.endsWith(".css")).map((f) => `<link rel="stylesheet" href="${f}">`).join("\n");
    const js = extra.filter((f) => f.endsWith(".js")).map((f) => `<script src="${f}"></script>`).join("\n");
    if (css) html = html.replace("</head>", `${css}\n</head>`);
    if (js) html = html.replace('<script src="scenes.js"></script>', `${js}\n<script src="scenes.js"></script>`);
    writeFileSync(ix, html);
    console.log(`  OK    kit style ${style}: ${extra.join(", ")}`);
  }
}
console.log(`  OK    kit + ${style ? `style ${style} (warna ${warna}) + brand ${brand}` : `tema ${brand}`} -> ${path.relative(ROOT, p.html)}/`);
// format & bab (v0.8)
const format = normFormat(opt("format") ?? sbOld?.format ?? "9:16");
const bab = opt("bab") ?? sbOld?.bab ?? "tanpa";
if (!["tanpa", "label", "kartu"].includes(bab)) throw new Error(`--bab=${bab} tidak dikenal (tanpa | label | kartu)`);
// catat style/format/bab di storyboard proyek ini (thumbnail proyek ini memakai tema yang sama)
if (sbOld && ((style && (sbOld.style !== style || sbOld.warna !== warna)) || (sbOld.format ?? "9:16") !== format || (sbOld.bab ?? "tanpa") !== bab))
  writeFileSync(p.storyboard, JSON.stringify({ ...sbOld, ...(style ? { style, warna } : {}), format, bab }, null, 2) + "\n");
if (format !== "9:16") console.log(`  OK    kanvas ${format}${bab !== "tanpa" ? ` · bab: ${bab}` : ""}`);
if (flag("refresh-kit")) process.exit(0);

// 2) jumlah scene
const scenes = existsSync(p.script) ? parseScript(readFileSync(p.script, "utf8")).scenes : [];
const n = +opt("scenes", 0) || scenes.length;
if (!n) throw new Error("Jumlah scene tidak diketahui: tulis script.md dulu atau beri --scenes=N");
const closing = !!theme.closing;

// 3) kerangka scenes.js
const sj = path.join(p.html, "scenes.js");
if (!existsSync(sj)) {
  const body = Array.from({ length: closing ? n - 1 : n }, (_, i) => {
    const txt = scenes[i]?.text ? `\n// "${scenes[i].text.replace(/\s+/g, " ")}"` : "";
    return `// ============ ${i + 1} ============${txt}\nscene(${i});\n{\n  const s = ${i};\n}\n`;
  }).join("\n");
  const hasBab = bab !== "tanpa" && scenes.some((x) => x.chapter);
  const L = hasBab ? "" : Array.from({ length: n }, (_, i) => (closing && i === n - 1 ? "null" : "B1")).join(", ");
  writeFileSync(sj, `// ${name} · scene khusus video ini. Komponen & aturan timing: Engine/kit/html/README.md
// Label bab per scene: [teks, warna titik] (null = tanpa label).${hasBab ? " Kosong = judul bab dari naskah (\"> bab: ...\")." : ""}
const B1 = ["NAMA BAB", C.accent2], K = ["KESIMPULAN", C.accent];
const LABEL = [${L}];
// const KEY = { 0: ["kata"] };  // kata kunci subtitle (warna subtitle.key tema)

${body}${closing ? `\n// ============ ${n} · Penutup brand ============\nscene(${n - 1});\nclosing(${n - 1});\n` : ""}`);
  console.log(`  OK    kerangka ${path.relative(ROOT, sj)} (${n} scene${closing ? ", penutup dari tema" : ""})`);
}

// 4) kerangka storyboard.json
if (!existsSync(p.storyboard)) {
  const S = theme.storyboard || {}, m = S.music || {};
  const brandBox = theme.watermark?.parts ? { left: "", right: theme.watermark.parts.map(([t]) => t).join("") } : { left: "", right: "" };
  const sb = {
    composition: "html", skill: S.skill || "vox-explainer", ...(style ? { style, warna } : {}), ...(format !== "9:16" ? { format } : {}), ...(bab !== "tanpa" ? { bab } : {}), brandOverlay: S.brandOverlay ?? false, brand: brandBox, cover: { at: "auto" },
    scenes: Array.from({ length: n }, (_, i) => ({
      music: i === 0 ? m.first ?? "pad" : i >= n - 3 ? m.last ?? "full" : m.middle ?? "build",
      sfx: closing && i === n - 1 && S.closingSfx?.cue ? [{ cue: S.closingSfx.cue, type: S.closingSfx.type }] : [],
    })),
  };
  writeFileSync(p.storyboard, JSON.stringify(sb, null, 2).replace(/\{\s+"cue": "([^"]+)",\s+"type": "([^"]+)"\s+\}/g, '{"cue": "$1", "type": "$2"}') + "\n");
  console.log(`  OK    kerangka ${path.relative(ROOT, p.storyboard)} (isi sfx per scene)`);
}
