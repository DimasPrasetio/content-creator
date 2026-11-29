# Edit footage, podcast, rekaman layar, vlog, Sinema, klip pendek

Rujukan skill `content-creator` (alur inti di `../SKILL.md`). Baca saat pengguna memberi footage (talking-head, podcast, rekaman layar, vlog/montase, film) atau meminta klip pendek dari video panjang.

## Mode edit footage (berbasis style)

Format rencana, daftar objek, dan aturannya: `Engine/styles/README.md` (baca dulu). Detail gaya: `STYLE.md` style itu.

1. **Grill-me singkat** (satu-satunya sesi tanya): tujuan & penonton, style edit (bawaan `ngobrol`), CTA, brand pojok
   (boleh kosong), nama/istilah khusus yang sering salah dengar (→ `glossary`), aset pendukung (tangkapan layar, foto
   produk → `Projects/<nama>/assets/`). Pengguna memberi video **referensi** gaya baru? Bedah dulu menjadi
   `Styles/<slug>/` (STYLE.md + style.json, angka terukur termasuk color grading), lalu pakai slug itu.
2. `npm run edit -- <nama> --new [--jenis=<style edit>] --input=<file1>[,<file2>] [--format=16:9|4:5|1:1]` → `npm run edit -- <nama> --analyze`.
   Kanvas hasil mengikuti `format` (bawaan 9:16); footage dipotong mengikuti wajah bila bentuknya berbeda, objek grafis
   ditata ulang untuk kanvas itu (16:9: objek di sisi yang berlawanan dengan wajah).
3. **Pahami konteks** sebelum memutuskan: baca `Projects/<nama>/edit/konteks.md` dan lihat `edit/kontak-srcN.jpg`
   (Read). Tentukan topik, struktur, entitas; perbaiki salah dengar lewat `glossary` lalu `--analyze` lagi (gratis,
   transkrip di-cache).
4. **Isi `edit.json` per kalimat** dari **maksud kalimat** (tabel tata bahasa visual di STYLE.md, objek di README):
   - `keep: false` untuk ambil ulang, kalimat terpotong, atau yang tidak menambah isi; urutkan ulang bila hook lebih kuat
     ada di tengah;
   - `mode`: `aroll` untuk opini/emosi/penekanan, `broll` untuk langkah/proses/alat/kutipan panjang, `dim` untuk penutup;
     jaga porsi B-roll sesuai style;
   - objek: teks penekanan = kata yang diucapkan, muncul tepat pada katanya; satu fokus per kalimat; `why` = alasan.
   - bab (hanya bila disepakati): `"chapter": "Judul"` di kalimat pertama tiap bab + `"bab": "label"|"kartu"` di akar
     `edit.json`; bab di kalimat yang dibuang pindah ke kalimat terpakai berikutnya.
   - B-roll klip AI (opsional, bila batas kredit disepakati): `Projects/<nama>/gen.json` → `npm run gen` (bagian
     "Aset AI" di bawah), lalu objek `clip` (`file: "assets/gen/<id>.mp4"`, `fit: full` cutaway atau `card`).
5. `npm run edit -- <nama> --draft` → perbaiki semua **ERROR** (mis. objek menutup wajah → ganti slot atau jadikan
   `broll`; kata tidak diucapkan → ganti teks), pertimbangkan peringatan, **lihat sendiri** `preview/board.png`.
6. `npm run edit -- <nama>` → render + QA (grading dikalibrasi otomatis dan dilaporkan terhadap target). Lalu
   `posting/caption.md` + `posting/thumbnail.json` → `npm run posting -- <nama>`. Drive hanya setelah disetujui.

## Mode podcast / wawancara (2-4 orang)

Mesin edit yang sama dengan style **Siniar** (`siniar`, 16:9, warna netral, tanpa subtitle tertanam, tanpa SFX). Isi
`edit.json` per kalimat tetap seperti "Mode edit footage"; yang berbeda:

1. **Grill-me podcast** (bersama cabang lain, tetap satu sesi): jumlah orang (2-4) · **nama + jabatan** tiap orang
   untuk lower-third (atau tanpa nama) · bentuk rekaman: **satu kamera lebar** (semua orang di satu frame), **kamera per
   orang** (beberapa file + file mana yang suaranya paling bersih), atau **rekaman online** (satu file) · bab (bawaan
   tanpa) · **klip pendek** dari episode ini (ya/tidak, berapa) · style (bawaan Siniar; episode 9:16 hanya bila diminta).
2. `npm run edit -- <nama> --new --jenis=siniar --speakers=<2-4> --input=<lebar.mp4>[,<kamA.mp4>,...] [--multicam --audio-src=<N>]`
   (`--multicam` bila beberapa kamera merekam momen yang sama; `--audio-src` = nomor footage dengan suara terbaik,
   bawaan 1). Lalu **perkiraan kuota** `npm run edit -- <nama> --analyze --estimate` (gratis: menit audio untuk Speech
   to Text ElevenLabs; sebut di ringkasan grill-me) → `npm run edit -- <nama> --analyze`.
   - Transkrip membawa pembicara per kata (Scribe diarize); bila tidak, cadangan lokal (sidik suara, tanpa kredit).
   - Multikamera: kamera disinkronkan otomatis dari suara (`sources[].offset`, skor di konteks.md; `--resync` untuk mengulang).
   - Posisi tiap orang di rekaman lebar (kursi) dan pasangan pembicara ↔ kamera/kursi ditebak dari gerak mulut.
3. **Baca `edit/konteks.md`** bagian Pembicara + lembar kontak. Tetapkan per pembicara di `edit.json` → `speakers`:
   `name`, `title`, dan tampilan bila tebakan otomatis kosong/salah: `cam` (nomor footage kamera dekat) > `seat` (nomor
   kursi di rekaman lebar, `wide` = nomor footage lebar) > `box` [x, y, w, h] 0-1 manual. Salah pembicara di satu kalimat
   → `"speaker": "B"` di kalimat itu. Episode panjang: buang basa-basi/ambil ulang dengan `keep: false`, objek grafis
   hanya seperlunya (style Siniar: porsi B-roll ≤ 15%).
4. `--draft` → periksa board (kamera pada orang yang bicara, nama tidak menutup wajah) → render + QA → posting
   (deskripsi YouTube dengan bab bila ada). Kamera pindah hanya bila giliran ≥ `pace.minTurnSec` dan bidikan sebelumnya
   cukup lama (`pace.minShotSec`); sahutan pendek tidak memindah kamera.

## Mode rekaman layar / tutorial

Mesin edit yang sama dengan style **Layar** (`layar`, 16:9 bawaan, layar asli tajam tanpa grading, subtitle karaoke).

1. **Grill-me layar** (bersama cabang lain): **narasi** — suara rekaman sendiri, suara sendiri + **kamera wajah** (file
   kamera terpisah), atau **layar bisu + voice over AI** (naskah ditulis agent, dibacakan ElevenLabs) · **loading/diam**
   (ditanya per video): `cepat` (dipercepat 2-12x + label "dipercepat Nx", bawaan) · `buang` · `utuh` · **format**
   (16:9 YouTube bawaan; 9:16/4:5/1:1 bila untuk Reels/feed: layar tampil di antara brand pojok dan subtitle, zoom ke area aktif) · judul langkah (ya/tidak) · musik pelan
   (bawaan tanpa) · bab (bawaan tanpa).
2. `npm run edit -- <nama> --new --jenis=layar --input=<layar.mp4>[,<wajah.mp4> --facecam=2] [--idle=cepat|buang|utuh] [--narasi=ai] [--format=9:16] [--music=<file>]`
   → `--analyze` (suara sendiri: perkiraan kuota dulu dengan `--estimate`). Kamera wajah disinkron otomatis dari suara.
3. **Baca `edit/konteks.md`** bagian aktivitas layar (rentang waktu + area yang berubah). Isi `edit.json` per kalimat:
   - zoom otomatis sudah jalan (`"zoom": "auto"`); koreksi bila salah sasaran: `"zoom": [x, y, w, h]` (pecahan 0-1 dari
     layar) atau `"zoom": "penuh"` (pindah halaman/aplikasi, gambaran umum);
   - loading per kalimat: `"after": "cepat" | "buang" | "utuh"` (jeda setelah kalimat itu), menimpa `"idle"` proyek;
   - judul langkah opsional: `"titles": [{"t": [awal, akhir], "text": "Langkah 1 · Buka pengaturan"}]` di akar;
   - objek grafis seperlunya (keyword/chips/annotate), tidak menutup area yang sedang di-zoom.
4. **Voice over AI** (`--narasi=ai`): setelah `--analyze`, tulis `script.md` (satu `##` per langkah, urutan mengikuti
   layar) + `script.txt`, `npm run voice -- <nama>`, lalu `--draft` mengisi kalimat `v1..vn` dan `screenAuto` (rentang layar
   per kalimat, dari aktivitas). Koreksi `"screen": [awal, akhir]` (detik rekaman) per kalimat bila perlu: bagian layar
   lebih panjang dari kalimatnya dipercepat (label bila ≥ 1,5x), lebih pendek ditahan di frame terakhir.
5. `--draft` → periksa board (zoom pada bagian yang benar, label & kamera wajah tidak menutup isi penting) → render + QA
   → posting. Durasi = suara (rekaman yang dirapikan, atau voice over).

## Mode vlog / montase

1. **Grill-me vlog** (bersama cabang lain): bentuk — **montase musik** (tanpa narasi), **montase + voice over AI**, atau
   **vlog bicara + B-roll** (rekaman bicara ke kamera + klip sisipan) · **musik** (ditanya per video): file milik pengguna
   (`--music=`; pastikan hak pakainya), musik ElevenLabs (memakai kredit, sebut perkiraan), atau musik sintetis gratis ·
   **format** (9:16 bawaan) · durasi (montase bawaan 30 dtk) · urutan klip: kronologis (bawaan) atau bergiliran · judul.
2. **Montase** (style Kilas): `npm run edit -- <nama> --new --jenis=kilas --input=a.mp4,b.mov,... [--music=lagu.mp3] [--duration=30] [--narasi=ai]`
   → `--analyze` (skor momen per detik: tajam + gerak + wajah; tanpa transkrip, tanpa kredit).
   - Musik ElevenLabs: `npm run music -- <nama> --sec=<durasi> --prompt="instrumental, <suasana>, <tempo>" --yes`
     sebelum `--draft` (tanpa `--music`).
   - Voice over AI: tulis `script.md` + `script.txt` → `npm run voice -- <nama>`; potongan 1,5-3 dtk per kalimat, musik
     turun saat narasi. Batasi klip per kalimat: `"clips": [nomor footage]`.
   - `--draft` memilih momen & memotong pada ketukan → `edit.json` → `montage.shots` (`t`, `src`, `from`). **Lihat sendiri
     board**: buang momen buram/berulang, ganti `src`/`from`, lalu set `"montage": {"auto": false, ...}` agar pilihanmu
     dihormati. `"order": "selang"` untuk bergiliran antar-klip. Judul opsional: `"titles"`.
   - Render + QA (montase musik: cek suara & sinkron dilewati) → posting.
3. **Vlog bicara + B-roll** (style Ngobrol atau style edit lain): `npm run edit -- <nama> --new --jenis=ngobrol --input=bicara.mp4 --broll=b1.mp4,b2.mov [--music=lagu.mp3]`
   → `--analyze` (konteks.md mendaftar momen terbaik tiap B-roll) → objek `clip` di kalimat yang cocok:
   `{"type": "clip", "file": "assets/broll/01-b1.mp4", "from": <detik momen>, "at": "<kata>", "fit": "full"}` (suara
   tetap dari rekaman bicara) → seperti "Mode edit footage". Musik latar di-duck di bawah suara.

## Mode film (Sinema)

Pengguna memberi **raw film + judulnya** (+ lagu). Ikuti `Engine/styles/sinema/STYLE.md` (prosedur lengkap, format
`sinema.json`); brand pertama: Feminine Allure (`Brands/feminine-allure/`, bahasa Inggris, watermark, narator per genre).
1. `npm run sinema -- --new --film=<file> --judul="..." --tahun=.. --genre=.. --musik=<lagu> [--srt=<subtitle>]`.
2. **Pahami ceritanya dulu**: riset sinopsis & tokoh (sumber web) → `sinema/konteks.md`; `--analyze` (gratis) → lihat
   lembar kontak `sinema/kontak/` (+ `--sheet=a-b:langkah` untuk rentang rapat).
3. Transkrip **hanya** rentang terpilih (`kandidat`, ±5-8 mnt): `--transkrip --estimate`, pertama kali `--ukur`
   (60 dtk) lalu `--transkrip`; atau gratis dari `--srt`.
4. Tulis shots (3 babak), 3 narasi (orang ketiga, 3-7 kata, nada ikut genre, twist di narasi 3; cek ejaan), montase,
   kunci → `--storyboard` → kirim `preview/board.jpg` + `sinema/storyboard.md` → **tunggu persetujuan**.
5. Narator belum ada → `--audisi --voices=..` (sebut kredit). Lalu `npm run sinema -- <nama>` (sebut kredit narasi) →
   caption Inggris di `posting/caption.md` → `npm run posting` → tanya Drive.
Uji tanpa kredit: `--suara-uji` (suara macOS) pada `--storyboard` maupun render.

## Klip pendek dari video panjang

Untuk proyek edit mana pun yang sudah `--analyze` (podcast, talking-head panjang). Klip = proyek edit anak
`<nama>-<id>` (9:16, style klip bawaan Ngobrol: subtitle karaoke, kamera pada pembicara) yang memakai footage induk
sebagian (tanpa salin, tanpa transkrip ulang, tanpa kredit).

1. `npm run clips -- <nama>` → `Projects/<nama>/klip/kandidat.md` (jendela kalimat utuh 30-60 dtk berperingkat: pembuka
   kuat, akhir tuntas, padat, angka, dialog). Baca bersama konteks.md, lalu tulis **3-5 usulan** di
   `Projects/<nama>/klip.json` → `"clips": [{"id": "k1", "title", "hook", "why", "from": "s12", "to": "s19"}]`
   (`from`/`to` = id kalimat; boleh menggeser batas kandidat agar hook ada di kalimat pertama).
2. `npm run clips -- <nama> --check` lalu **satu-satunya pertanyaan tambahan setelah analisis**: `AskUserQuestion`
   multiSelect berisi usulan (judul · hook · durasi · alasan), semua pilihan bawaan tercentang.
3. `npm run clips -- <nama> --make=k1,k3` → isi objek/judul per kalimat anak bila perlu (`Projects/<nama>-k1/edit.json`)
   → `npm run edit -- <nama>-k1` (atau `--make=... --render` langsung). Tiap klip mendapat `posting/caption.md` +
   `thumbnail.json` sendiri → `npm run posting -- <nama>-k1`. Hasil di `Result/<brand>/<nama>-k1/`.
