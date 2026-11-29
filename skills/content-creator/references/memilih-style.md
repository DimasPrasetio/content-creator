# Memilih & membuat style

Rujukan skill `content-creator` (alur inti di `../SKILL.md`). Baca saat tahap 2: memilih style, membuat contoh frame, membuat style baru, atau memakai brand-intake.

**Pakai style yang ada** bila cocok: tunjukkan `examples/` style kandidat (board/scene) dan isi `selera.md`-nya, lalu
(mode lengkap) buat contoh frame dari naskah pengguna dengan style itu + warna pilihan:
style brand dulu (`npm run brand -- style <brand> <style> [--warna=brand|style]`; satu brand = satu style aktif) →
`npm run new -- <nama> --brand=<brand> --refresh-kit` → tulis scene hook + satu scene isi di `html/scenes.js` →
`npm run produce -- <nama> --draft`. Style jalur Pop/mg4 → contoh frame jalur itu (b). Style edit → Mode edit footage.

**Buat style baru** (setiap jalan berakhir di `Styles/<slug>/`: `style.json` + `STYLE.md` + `examples/` + `selera.md`):
- *Dari video referensi* (video/akun yang disukai) → `reference-to-motion` mengurai gerak & tampilan → bangun contoh
  frame jalur C → setelah disetujui `npm run style -- new <slug> --title="Nama" [--dari=<style terdekat>]`, isi `theme`
  dan `STYLE.md` dari hasil bedah (untuk footage: bedah seperti Ngobrol, termasuk color grading).
- *Dari video yang sudah jadi* (proyek di `Projects/`) → `npm run style -- save <proyek> <slug> --title="Nama"`, lalu
  lengkapi `STYLE.md` dari halaman/storyboard proyek itu.
- *Dari obrolan + contoh frame* → kandidat jalur di bawah (a-c), pengguna memilih dari gambar → simpan seperti di atas.
- *Dari gambar / moodboard / website* → ambil palet, huruf, tekstur, dan kesan (`reference-to-motion` bagian look) →
  `npm run style -- new` → contoh frame → setujui.

Visual selalu dibuat dengan **salah satu dari tiga jalur**. Muat skill jalurnya (Skill tool) sebelum menulis
storyboard/halaman; skill yang tidak muncul di daftar sesi dibaca langsung dari `.claude/skills/<nama>/SKILL.md`.

| Jalur | Skill | Mesin | Storyboard |
|---|---|---|---|
| **A · Pop cinematic** | `pop-cinematic-motion` (skill Anthropic, opsional: arahan seni; pustaka Pop sudah ada di mesin) | Remotion komposisi `Pop` (`npm run render`) | `"composition": "Pop"` |
| **B · Motion graphics v4** | `motion-graphics-v4` (skill Anthropic, **wajib terpasang terpisah**; tanpa itu jalur B nonaktif) | canvas + Chromium (`npm run mg4`) | `"composition": "mg4"` |
| **C · HTML motion** | motion-graphics-skills: `launch-video`, `vox-explainer`, `apple-launch-film`, `animated-chart`, `milestone-reveal`, `motion-effects`, `title-sequence-3d`, `newsletter-promo` | `Projects/<nama>/html/index.html` + `window.seek` (`npm run html`) | `"composition": "html"`, `"skill": "<nama skill>"` |

**a. Cocokkan rasa → 2 kandidat** (sebutkan alasannya dalam bahasa awam):

| Rasa / kebutuhan | Kandidat utama | Cadangan |
|---|---|---|
| Promo, jualan, lucu, berani, berkarakter komik, reveal brand | A Pop cinematic | B chrome-y2k |
| Launch produk/kelas/layanan, **premium, elegan, korporat**, tampilan aplikasi kaca | C `launch-video` | C `apple-launch-film` |
| Gaya keynote Apple, produk teknologi, widget/notch | C `apple-launch-film` | C `launch-video` |
| "Kenapa X terjadi?", dokumenter, edukasi bercerita, banyak fakta bersumber | C `vox-explainer` | B kinetic-type |
| Edukasi tegas, tipografi besar, tips cepat | B kinetic-type | C `vox-explainer` |
| Angka, grafik, perbandingan data, laporan | C `animated-chart` | B blueprint-lab |
| Pencapaian (follower, pelanggan, omzet) | C `milestone-reveal` | C `animated-chart` |
| Demo fitur/UI (tombol jadi player, search jadi hasil) | C `motion-effects` | C `launch-video` |
| Ramah, lembut, lifestyle, konsumer | B clay-pop | A Pop (palet pastel) |
| Futuristik, tech, Gen-Z, event | B chrome-y2k | C `title-sequence-3d` (opener) |
| IT, developer, keamanan siber, retro | B crt-terminal | B kinetic-type |
| Proses, teknik, B2B, cara kerja | B blueprint-lab | C `launch-video` |
| Promo newsletter/artikel | C `newsletter-promo` | B kinetic-type |
| Pembuka sinematik 3D 8-15 dtk | C `title-sequence-3d` | A Pop (flash + sunburst) |
| Perlu foto produk / tangkapan layar asli | A Pop atau C (`launch-video` menaruh layar asli di panel kaca) | — (B tidak bisa menampilkan gambar) |

Batasan yang wajib disampaikan: **B** = hanya teks + grafis gambar-kode, teks layar hanya kata dari narasi, cepat.
**A** = paling sinematik/komik, scene khusus per video, lebih lama. **C** = paling luas (premium, dokumenter, data,
3D), satu halaman HTML khusus per video, lama produksi menengah; angka & fakta hanya yang diberikan dan bersumber.

**b. Contoh frame dari naskah pengguna** (setelah naskah draf ditulis di tahap 4, sebelum suara):
- B: `npm run mg4 -- <nama> --draft --style=<a>,<b> --scenes=1,<isi> --brand='{"left":"...","right":"..."}' [--palette='{...}']`
  → `Projects/<nama>/preview/draft/gaya-*.png` + `pilihan-gaya.png`.
- A: tulis komponen scene hook + satu scene isi (`Engine/src/pop/custom/<slug>.tsx`) + storyboard Pop untuk scene itu →
  `npm run render -- <nama> --preview --draft`. Perbandingan cepat: frame video Pop lama di workspace (`Projects/*/preview/`) bila ada.
- C: tulis `Projects/<nama>/html/index.html` (minimal hook + satu scene isi; ikuti "build brief" skill C-nya) →
  `npm run html -- <nama> --preview --draft` → `Projects/<nama>/preview/draft/scene-NN.png`. Skill `launch-video`
  sendiri menyarankan 10 detik pertama dibuat dalam 2-3 gaya dulu: lakukan di tahap ini.
- Gabungkan kandidat: `.venv/bin/python scripts/board_png.py <out.png> "Label=path.png" ...`, **lihat sendiri**
  (Read tool), kirim ke pengguna (SendUserFile), minta pilihan. Timing contoh = perkiraan, tanpa kredit.

**c. Setel di dalam style** bila hampir cocok: warna (`npm run brand -- style <brand> <style> --warna=brand|style`; B `"palette"`; A token `K` di scene khusus;
C `theme.colors` style atau warna brand), variasi `layout` B, ritme/transisi A, susunan beat C. Render ulang contoh,
tunjukkan lagi. Penyetelan yang disukai dan ingin dipakai lagi → simpan ke style (atau style turunan `--dari=`).

**d. Tetap tidak cocok → naik bertahap, setiap tahap minta persetujuan:**
1. **`reference-to-motion`** — pengguna memberi video/akun/website yang disukai → urai gerakan & tampilannya menjadi
   prompt scene-per-scene, lalu bangun sebagai jalur C. Cara utama mewujudkan "seperti video itu".
2. **Gaya baru di motion-graphics-v4** (salin `styles/<gaya>.js`, ubah META + kode gambar) atau **arah seni Pop baru**.
3. **Di luar ketiga jalur** (mis. komposisi lama `Video` gelap/emas) — hanya bila pengguna sendiri memutuskan.

**e. Brand berulang → `brand-intake`.** Jalankan wawancaranya, tetapi tulis hasilnya ke `Brands/<slug>/brand.md`,
`Brands/<slug>/MOTION.md`, frame referensi ke `Brands/<slug>/examples/`, logo ke `Brands/<slug>/logo/` (bukan root),
dan **jangan** menempel blok CLAUDE.md-nya. Pisahkan hasilnya: **identitas** (logo, watermark, warna brand, CTA,
penutup, kata wajib/terlarang) → `brand.md`/`MOTION.md` + `theme.json` brand; **rasa** (tata letak, gerak, huruf,
subtitle, musik) → style bernama (`npm run style -- new`), agar bisa dipakai brand lain. Semua jalur membaca
`MOTION.md` brand dan `STYLE.md` style sebelum mendesain; bila bertentangan, identitas brand menang untuk logo/warna
wajib, style menang untuk susunan & gerak.

Catat pilihan (style, warna brand/style, jalur, skill, contoh frame yang disetujui) di brief.
