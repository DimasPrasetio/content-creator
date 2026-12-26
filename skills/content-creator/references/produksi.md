# Produksi — rincian langkah

Rujukan skill `content-creator` (alur inti di `../SKILL.md`). Baca saat tahap 5 (produksi), revisi satu langkah, atau jalur A/B; `npm run produce` menjalankan langkah-langkah ini sekaligus untuk jalur C.

**Format & bab (jalur C):** `--format` mencatat `"format"` di storyboard; kit menata ulang zona konten, subtitle, label,
dan brand untuk kanvas itu (scene lama tetap di tengah), dan semua tahap (voice, preview, cek tata letak per zona aman
format, render, QA, posting, ekspor) membaca ukuran dari sana. Bab ditulis di naskah: baris `> bab: Judul Bab` di scene
pertama tiap bab; `--bab=label|kartu` mencatat cara tampilnya (`"bab"` storyboard). Video panjang: satu scene tetap satu
ide (1-3 kalimat), tetapi banyak scene; tulis `scenes.js` per bab dan periksa board per bagian. Preview `kartu` juga
menghasilkan `preview/bab-NN.png`.

**Gaya produk-kamera (jalur C, kit kamera):** untuk iklan/demo produk dan aplikasi (UI sebagai bintang, seperti video
peluncuran produk): scene memakai `shot(s)` + komponen UI (`S.window`, `S.phone`, `S.card`, `S.chip`, `S.cursor`,
`S.stamp`, ...) dan `S.cam` (maju → ikut aksi → mundur → meluncur), pernyataan 2-3 kata dengan `statement()`. Rincian di
`Engine/kit/html/README.md` bagian "Kit kamera". Render otomatis memakai motion blur adaptif (±2-4x waktu render scene
kamera saja). Tawarkan sebagai kandidat contoh frame bila rasa visualnya "premium, produk, aplikasi, demo fitur".

Semua perintah dari `<workspace>/Engine/`.

1. **Voice over**: `npm run voice -- <nama>` (SDK `@elevenlabs/elevenlabs-js`, key dari `.env.local`). Satu voice,
   seed tetap, cache per hash teks.
   - Durasi (`ffprobe Projects/<nama>/voice.wav`) meleset > ±15% → ubah narasi `.md` + `.txt`, ulangi. Jangan memperlambat suara.
   - Peringatan "berbeda dengan voice profil" → kembalikan ke voice profil, kecuali pengguna memutuskan lain.
   - Voice berhenti "singkatan belum punya cara baca" → isi kamus (lihat **Daftar istilah** di tahap 4), jangan `--skip-istilah`.
   - Salah baca → `pronounce` di profil brand (atau `Engine/config.local.json` agar berlaku di semua brand), putuskan ulang lewat arti → bahasa → ejaan, audisi bila ragu; ejaan ASR → `asrAlias` (hanya bila sinkron memakai whisper); `--force` hanya bila perlu.
   - Sinkron kata otomatis dari timestamps ElevenLabs (`timing.json` → `"sync"`). QA kejelasan kata: whisper bila
     terpasang; tanpa whisper tawarkan `npm run qa -- <nama> --asr=eleven` (kuota Speech to Text) atau dengarkan sendiri.
   - Pemakaian pertama voice+model membuat jangkar suara (`Engine/voices/elevenlabs/anchor/`) untuk QA.
2. **Visual** dari `Engine/work/<nama>/timing.json` (satu entri storyboard per scene suara). Isi `"brand"` dari brief.
   - **A · Pop**: struktur skill (hook ≤ 1 dtk, 2-3 masalah berkicker, jeda tenang cream, reveal flash + sunburst, cara
     kerja, payoff, end card + CTA). Scene khusus di `Engine/src/pop/custom/<slug>.tsx` (titik awal: `custom/example.tsx`) memakai `../fx` dan `../lib`,
     elemen dipicu kata lewat `useCue`, file mengekspor `SCENES` (dimuat otomatis; folder custom/ tidak ditimpa update
     plugin), lalu `npm run typecheck`. Storyboard: `key`, `trans`,
     `poster` (2-3 scene), `music`, `sfx`.
   - **B · mg4**: `"style"`, `"palette"`, per scene `lines` (1-3 baris, ≤ 6 kata, kata asli narasi, urut), `key`,
     opsional `layout`/`icon`, plus `sfx`/`music`.
   - **C · HTML**: ikuti skill-nya (beat sheet, build brief, review rules), dengan **kontrak project**:
     `Projects/<nama>/html/index.html` seukuran kanvas (bawaan 1080×1920; `window.__CANVAS__`); `window.seek(seconds)` menggambar frame tepat sebagai fungsi murni
     dari waktu (tanpa `Math.random`, rAF, transisi CSS), menunggu seek bila URL `?render`; **waktu beat diambil dari
     `window.__TIMING__.scenes[i].start/end` dan `words[k].s/e`** (detik, dari voice over) agar animasi tepat saat kata
     diucapkan; tidak memuat apa pun dari internet — pustaka lewat `/vendor/<paket npm>/...` (mis.
     `/vendor/three/build/three.module.js`), aset di `html/` atau `Projects/<nama>/assets/` (dilayani di `/assets/...`,
     mis. hasil Higgsfield `/assets/gen/<id>.mp4` atau stok `/assets/stok/<id>.webm` (`stok.md`), peta lewat `petaFilm()` (`peta.md`); video di halaman wajib di-seek dari `window.seek`, tanpa autoplay); **semua teks & brand
     di zona aman TikTok x 60-940 · y 220-1440** untuk 9:16 (format lain: zona aman format itu, `FORMATS` di `scripts/lib.mjs`; kit standar sudah menatanya). Brand pojok ditempel otomatis; bila halaman menggambar brand sendiri, set `"brandOverlay": false`.
     Ekspor memakai `npm run html` (bukan HyperFrames; jangan memasang paket lain tanpa izin pengguna). Storyboard:
     `{"composition":"html","skill":"<skill>","brand":{...},"scenes":[{"music":"full","sfx":[...]}, ...]}`.
3. **Sound effect**: `sfx`/`music` per scene → `npm run sound -- <nama>` (SFX -18 dB dari suara, musik di-duck).
   A: setelah preview bersih. B & C: sebelum render akhir karena audio ikut dirender (SFX berubah → `sound` lalu render lagi;
   B cukup `npm run mg4 -- <nama> --only=1`).
4. **Preview & render** — preview A dan C menjalankan **cek tata letak otomatis** (`preview/layout.json`): teks keluar
   bingkai, terpotong wadahnya, menabrak brand pojok, atau di luar **zona aman TikTok x 60-940 · y 220-1440** (tertutup
   tab atas, kolom tombol kanan, atau caption bawah; termasuk brand pojok) = error, wajib 0; mepet kiri atau saling
   bertumpuk = peringatan, periksa di gambar. B memakai selfcheck bawaan mg4. Setelah itu tetap
   **lihat sendiri** setiap frame (Read tool): keterbacaan, kecocokan visual dengan kalimat yang diucapkan, kesesuaian
   dengan contoh frame yang disetujui, dan (jalur C) fakta/angka persis seperti di brief.
   - A: `npm run render -- <nama> --preview` → perbaiki → `npm run render -- <nama>`.
   - B: `npm run mg4 -- <nama>` → `Projects/<nama>/preview/checks_vN/` + `contact_vN.png` → revisi `--only=N`; brand saja `--finish`.
   - C: `npm run html -- <nama> --preview` → perbaiki → `npm run html -- <nama>` (error di halaman dilaporkan & menggagalkan).
   Render lama → jalankan di background.
5. **QA**: `npm run qa -- <nama>` wajib lolos (format, loudness, konsistensi suara vs jangkar, kejelasan, sinkron,
   tata letak [8] — preview harus lebih baru dari storyboard/halaman), plus `ffprobe` (ukuran kanvas, h264, aac, durasi = suara).
6. **Paket posting** (wajib): `npm run posting -- <nama>` → `Result/<brand>/<nama>/thumbnail.jpg` + `caption.txt`;
   bahan kerja di `Projects/<nama>/posting/` (`caption.md`, `thumbnail.json`, `thumb-N.jpg`, `thumb-pilihan.jpg`,
   `thumb-grid.jpg`, `subtitle.srt`/`.vtt`, `cover-grid.jpg`).
   **Thumbnail = sampul khusus, bukan frame video.** Tulis `Projects/<nama>/posting/thumbnail.json` (format di kepala
   `Engine/scripts/thumbnail.mjs`): **3 varian**, masing-masing satu pemicu psikologis berbeda:
   | `trigger` | Pola | Contoh |
   |---|---|---|
   | `penasaran` | celah informasi: ada jawaban yang belum diketahui | "Penguji pasti tanya ini" |
   | `takut-rugi` / `larangan` | kerugian bila tidak tahu | "Jangan sidang sebelum tahu ini" |
   | `angka` | angka spesifik dari naskah | "3 pertanyaan penentu metode" |
   | `tantangan` | menguji penonton | "Kamu pasti salah di nomor 2" |
   | `kontras` | anggapan vs kenyataan | "Bukan formalitas. Ini peta." |
   Aturan: headline 3-5 kata (maks 6), satu kata `accent` (distabilo), `kicker` ≤ 4 kata opsional, `sub` ≤ 9 kata
   opsional, `sticker` (question/alert/cross/check/arrow) yang sesuai makna. **Curiosity bait yang jujur**: janji sampul
   harus dijawab video; angka dan klaim mutlak (dijamin, gratis, 100%, terbukti, rahasia, ...) hanya bila ada di
   naskah/brief (dicek otomatis). `visual.at` = detik frame paling menggambarkan janji (layout `atas` untuk kit HTML;
   `tengah` = frame penuh digelapkan, teks di tengah). Urutkan varian terbaik pertama (`"pick": 1`); `posting` (lewat
   `npm run thumbnail`) merender semua varian dari tema brand, mengecek keterbacaan di grid (headline ≥ 100 px, pita
   aman y 300-1500, stiker tidak menimpa teks), lalu memakai varian terpilih. **Lihat sendiri** `posting/thumb-grid.jpg`
   (simulasi grid profil) dan ganti `pick` bila varian lain lebih kuat. Dua varian lain tetap di `posting/thumb-N.jpg`
   untuk uji A/B manual. Sampul dari frame video hanya bila diminta: `npm run posting -- <nama> --cover=<detik>`.
   Tulis `Projects/<nama>/posting/caption.md` sendiri (disalin ke `caption.txt` setelah lolos): baris pertama = hook ≤ 125 huruf, 1-3 kalimat manfaat/konteks, CTA yang sama dengan
   video, 3-10 hashtag relevan (campur umum + niche, bahasa Indonesia), tanpa klaim yang tidak ada di brief. Jalankan
   lagi sampai lolos. Subtitle **ditanam** (`--burn [--y=1300]` → `Result/<brand>/<nama>/<nama>.sub.mp4`) hanya bila disepakati dan
   teks layar sedikit; lihat frame-nya, pastikan kotak subtitle tidak menutup elemen penting.
   **Video 16:9 (YouTube):** thumbnail otomatis 1280×720 (teks kiri, visual kanan; pojok kanan bawah dibiarkan kosong
   untuk label durasi YouTube; headline ≥ 56 px), tanpa simulasi grid profil. `caption.md` = **deskripsi YouTube**: baris
   pertama tetap hook (tampil di pencarian), lalu 2-4 kalimat isi, CTA, dan 3-5 hashtag (maks 15, batas 5000 huruf).
   Blok `Bab:` bertimestamp disisipkan otomatis sebelum hashtag bila video punya bab yang memenuhi syarat; jangan tulis
   timestamp sendiri kecuali ingin menimpanya.
7. **Format lain** (bila diminta di cabang 10): `npm run export -- <nama> --format=4x5,16x9[,1x1]`. Mode `auto`
   memotong hanya bila semua teks (dari `layout.json`) muat; kalau tidak, video utuh dikecilkan dengan sisi blur.
   Video yang dibuat langsung dalam kanvas lain (mis. 16:9) → `--format=9x16,4x5,1x1`: video utuh di tengah dengan latar
   blur. Potongan pendek bertumpu wajah dari video panjang = proyek edit 9:16 tersendiri. Video mendatar dari luar yang
   perlu dijadikan Reels → skill `reel-export`.
   **Ukuran file**: hasil otomatis dienkode *capped CRF* (`encode` di config/profil/storyboard, bawaan CRF 23 maks 8 Mbps).
   QA [1] gagal bila bitrate melewati batas → `npm run compress -- <nama>`. Pengguna minta file lebih kecil / ukuran
   tertentu (mis. batas unggah) → `npm run compress -- <nama> --target=<MB>` atau `"encode": {"crf": 26, "maxrate": "6M"}`.
8. **Audio ElevenLabs (opsional, memakai kredit; diputuskan di penyamaan persepsi cabang 10, sebut perkiraan di ringkasan)**: musik per video
   `npm run music -- <nama> --prompt="instrumental, <suasana>, <tempo>" --yes` lalu `npm run sound` lagi; kit SFX natural
   sekali pakai `npm run sfxkit -- --yes` + `config.json` → `"sound": {"sfxKit": "eleven"}`.
