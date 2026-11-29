// Pintu masuk pustaka mesin. Isinya dipecah per urusan di scripts/core/ (urutan lapisan, bawah ke atas):
//   paths   lokasi mesin & workspace, .env.local, pengaturan, readJson/deepMerge, userConfigDir
//   script  parse naskah + penyelarasan token ke ASR
//   project satu video = Projects/<nama>: P(), resolveName, brandOf, versi hasil, timing perkiraan
//   brand   profil brand & logo
//   style   style (rasa video) + tema kit HTML; brandStyle = style aktif brand
//   format  kanvas & zona aman, bab/chapter YouTube
//   media   ffmpeg/ffprobe, setelan encode, laporan tata letak
//   tools   whisper & motion-graphics-v4 (opsional)
//   args    parser argumen CLI bersama · schema  validasi profile.json / style.json / config
// Skrip lama cukup `import { ... } from "./lib.mjs"`; modul baru boleh mengimpor langsung dari core/.
export * from "./core/paths.mjs";
export * from "./core/script.mjs";
export * from "./core/project.mjs";
export * from "./core/brand.mjs";
export * from "./core/style.mjs";
export * from "./core/format.mjs";
export * from "./core/media.mjs";
export * from "./core/tools.mjs";
export * from "./core/args.mjs";
export * from "./core/schema.mjs";
