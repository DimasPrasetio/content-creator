# Aset AI dengan Higgsfield

Rujukan skill `content-creator` (alur inti di `../SKILL.md`). Baca saat grill-me cabang 11 disepakati (aset AI dengan batas kredit), atau saat memakai `npm run gen`.

Lewat CLI resmi `higgsfield` (dipasang setup). Login sekali per komputer oleh **pengguna sendiri** di terminal:
`higgsfield auth login` (OAuth di browser; jangan pernah meminta kode atau token di obrolan). Paket "unlimited"
Higgsfield tidak berlaku untuk pemakaian otomatis: setiap generate memotong kredit. MCP Higgsfield (opsional,
`setup --with-higgsfield-mcp` lalu `/mcp`) hanya untuk eksplorasi langsung di obrolan; produksi selalu lewat `npm run gen`
agar biaya dicek, dibatasi, di-cache, dan tercatat.

1. `npm run gen -- --status` (akun, paket, kredit) · `npm run gen -- --models [--video|--image|--audio]`.
2. Tulis `Projects/<nama>/gen.json` **setelah voice** (durasi klip mengikuti kalimatnya):
   `{"budget": <kredit disepakati>, "items": [{"id": "meja", "kind": "video", "prompt": "...", "aspect_ratio": "9:16",
   "duration": 5, "image": "assets/foto.png", "use": "scene 3, cutaway"}]}`. `kind` = image | video | audio; `model`
   opsional (bawaan `config.json` → `higgsfield.models`); media (`image`, `start_image`, `end_image`, `video`, `audio`,
   `*_references`) = path di proyek atau UUID; parameter lain di `params`.
   Prompt: satu subjek, gerak kamera jelas, **tanpa teks/huruf/logo** (teks layar selalu dari mesin kita), tanpa orang
   nyata/tokoh terkenal, tanpa wajah yang bisa disangka testimoni asli.
3. `npm run gen -- <nama> --estimate` (gratis) → `npm run gen -- <nama> --yes`. Berhenti otomatis bila total + yang sudah
   terpakai melewati `budget` atau melebihi kredit akun. Hasil: `assets/gen/<id>.<ext>` + `assets/gen/manifest.json`
   (job, kredit, ukuran); dijalankan lagi = cache (tanpa kredit). `--only=id`, `--force` untuk membuat ulang.
4. Pakai: **edit footage** objek `clip`; **jalur C** `<video src="/assets/gen/<id>.mp4">` / `<img>` (di-seek dari waktu);
   **jalur A** `staticFile` setelah disalin ke `Engine/public/media/`; **thumbnail** `"visual": {"image": "assets/gen/<id>.png"}`.
5. Posting: klip/gambar AI yang tampak nyata **wajib diberi label konten AI** saat unggah (TikTok/Instagram/YouTube; `npm run tiktok`
   dan `npm run youtube` memasangnya otomatis bila proyek punya `assets/gen/manifest.json` berisi gambar/video); catat di
   laporan akhir dan di `brief.md` aset AI mana yang dipakai beserta kreditnya.
