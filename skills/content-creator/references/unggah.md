# Unggah TikTok, Instagram Reels, YouTube Shorts

Rujukan skill `content-creator` (alur inti di `../SKILL.md`). Baca saat pertanyaan penutup serah terima (tahap 6)
menawarkan unggah, atau pengguna meminta unggah, jadwal, atau login akun.

Ketiga platform memakai alur yang sama (modul bersama `scripts/core/upload.mjs`): pemeriksaan `--cek`, jadwal brand,
riwayat per proyek, dan penolakan unggah ganda.

## Aturan bersama (semua platform)

- **Hanya video yang sudah disetujui**, dan hanya bila brand video itu sudah login di platform tersebut
  (`npm run tiktok|instagram|youtube -- status`). Tanyakan dalam pertanyaan penutup yang sama dengan Drive, **per
  video dan per platform**: *tayang sekarang* / *jadwalkan (jam WIB)* / *jangan*. Tanpa jawaban ya, tidak ada yang
  diunggah; persetujuan satu video tidak berlaku untuk video lain.
- **Waktu tayang yang ditawarkan ikut jadwal brand** (tiap brand boleh berbeda): jalankan `npm run jadwal -- <brand>`
  dulu. Brand **punya jadwal** (`profile.json` → `"tiktok"`/`"instagram"`/`"youtube"` →
  `"jadwal": {"slot": ["HH:MM", ...]}`) → opsi utama *jadwalkan di slot berikutnya (sebut jamnya)* lewat
  `--jadwal=berikutnya` (slot kosong pertama setelah jadwal terakhir brand itu, dihitung otomatis; jangan memakai slot
  brand lain). Brand **belum punya jadwal** → opsi utama *tayang sekarang* (`--sekarang`); jangan mengarang jam
  jadwal. Bila pengguna menyebut ritme posting baru untuk sebuah brand, tulis ke `jadwal` brand itu di profile.json.
  Beberapa video terjadwal berturut-turut: jalankan satu per satu (slot dipesan saat unggahan dimulai).
- Selalu `npm run <platform> -- <nama> --cek --sekarang|--jadwal="YYYY-MM-DD HH:MM"|--jadwal=berikutnya` dulu (tanpa
  jaringan/browser), lalu perintah yang sama tanpa `--cek`, di background.
- Akun = brand video (`Result/<brand>/`); `--akun=<brand>` hanya bila pengguna sendiri menyebut akun lain.
- **Login selalu oleh pengguna sendiri** di terminalnya (perintah per platform di bawah). Brand belum login /
  kedaluwarsa → jangan unggah. Jangan pernah meminta sandi, kode, token, atau isi cookie di obrolan, dan jangan membuka
  isi `~/.config/content-creator/<platform>/`.
- **Label konten AI** otomatis bila proyek memakai gambar/video Higgsfield; `--label-ai=tidak` hanya bila asetnya
  jelas tidak tampak nyata, sebutkan ke pengguna.
- Video yang sama tidak diunggah dua kali kecuali pengguna memintanya (`--ulang`). Gagal → laporkan apa adanya,
  sarankan unggah manual; jangan mengulang berkali-kali.
- Riwayat di `Projects/<nama>/<platform>.json`; sebutkan akun, waktu tayang, dan URL (bila ada) ke pengguna.

## TikTok

> **Batas jujur:** unggah TikTok memakai **robot browser tidak resmi** (tiktok-uploader 1.2.0 yang dikunci versinya),
> bukan API. API resmi TikTok (Content Posting API) mewajibkan aplikasi lolos audit TikTok; tanpa audit, unggahan
> lewat API hanya bisa privat. Akibatnya: robot bisa rusak bila TikTok mengubah tampilan web, dan akun bisa dibatasi
> karena pola unggah otomatis. Pengaman yang ada: batas harian per brand, sampul/label AI/jadwal diverifikasi
> (gagal → batal, tidak pernah tayang setengah benar), CAPTCHA tidak pernah ditembus, diagnostik saat gagal, dan
> selftest terhadap halaman tiruan (termasuk uji negatif). Unggah manual selalu jadi cadangan yang sah.

- Jadwal 20 menit-10 hari ke depan. Browser tersembunyi/headless, beberapa menit, tidak ada jendela yang terbuka.
  Saat login pertama, ingatkan sekali: akun bisa dibatasi TikTok, cookie perlu login ulang berkala.
- **Batas harian**: paling banyak `tiktok.batasHarian` unggahan robot per brand per 24 jam (bawaan 10, `0` = tanpa
  batas; latihan dan gagal tidak dihitung). Tercapai → `--cek` menolak; sarankan menunda, dan naikkan nilainya di
  `Brands/<slug>/profile.json` hanya bila pengguna memintanya.
- Login: `npm run tiktok -- login <brand>` (jendela browser terbuka, login dengan QR dari aplikasi TikTok; cadangan
  `--cookies=<cookies.txt>` yang diekspor pengguna dari Chrome).
- Label AI gagal dicentang → unggahan dibatalkan; minta pengguna unggah manual dengan label AI.
- CAPTCHA/verifikasi → jangan mencoba melewatinya: di mode tersembunyi unggahan berhenti (`alasan: "captcha"`);
  jelaskan ke pengguna lalu ulangi perintah yang sama dengan `--jendela` agar pengguna menyelesaikan CAPTCHA sendiri
  di jendela yang terbuka (ditunggu 5 menit).
- **Wajib bersampul khusus**: `thumbnail.jpg` dari paket posting selalu dipasang sebagai sampul. Tanpa thumbnail →
  ditolak (jalankan `npm run posting` dulu); sampul gagal terpasang → unggahan dibatalkan, video tidak pernah tayang
  dengan sampul frame bawaan TikTok. Tagar caption paling banyak 5 (otomatis).
- Gagal karena tampilan TikTok berubah atau jaringan → tangkapan `posting/tiktok-gagal.png` + `posting/tiktok-gagal.html`
  (HTML halaman tanpa `<script>`, untuk memperbaiki selector di `scripts/tiktok_unggah/`; pemilih jadwal:
  `tiktok-jadwal-gagal.html`). Perbaikan selector selalu diuji dengan `--latihan` di akun uji sebelum unggah sungguhan.
- Uji pertama di akun TikTok uji milik pengguna: `--privat` (hanya saya) dan/atau `--latihan` (formulir terisi, tanpa
  klik Post, tangkapan `posting/tiktok-latihan.png`).

## Instagram Reels

- Jadwal 5 menit-30 hari. Jadwal = antrean lokal yang hanya jalan bila penjadwal terpasang
  (`npm run instagram -- penjadwal status`; memasangnya mengubah LaunchAgents pengguna → minta izin dulu).
- Login: `npm run instagram -- login <brand> --cookies=<cookies.txt>`.
- `alasan: tantangan` (verifikasi Instagram) → jangan dicoba lewati, minta pengguna menyelesaikannya di aplikasi lalu
  login ulang; `dibatasi` → tunggu, jangan diulang.
- Proyek beraset AI ditolak (label AI tidak bisa dipasang lewat API) kecuali `--label-ai=tidak`; sarankan unggah
  manual dengan label.

## YouTube Shorts

- Jadwal 15 menit-180 hari. API **resmi** (YouTube Data API v3): jadwal memakai `publishAt` bawaan YouTube (video
  terunggah private, tayang publik sendiri pada jamnya; Mac tidak perlu menyala).
- Judul = kalimat pertama caption (≤ 100 karakter); tawarkan `--judul="..."` bila kurang menarik.
- Login: `npm run youtube -- login <brand> [--klien=<client_secret.json>]` (OAuth di browser).
- `alasan: login` → minta login ulang (dan Publish app di OAuth consent screen bila masih "Testing"); `kuota` → coba
  besok.
