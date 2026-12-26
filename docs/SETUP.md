# Panduan setup content-creator

Panduan ini untuk orang yang baru memasang plugin, baik sendiri maupun sebagai anggota tim. Waktu yang dibutuhkan
±15-30 menit, sebagian besar menunggu unduhan.

## Ringkasan

| Langkah | Siapa | Otomatis? |
|---|---|---|
| 1. Pasang plugin | Anda | 2 perintah di Claude Code |
| 2. `/content-creator:setup` | Claude + skrip | **Ya**: semua komponen pendukung |
| 3. Login ElevenLabs | Anda (klik di browser) | Dipandu |
| 4. Pilih voice default | Anda | Dipandu (audisi gratis) |
| 5. Google Drive (opsional) | Anda (klik di browser) | Dipandu |
| 5c. TikTok per brand (opsional) | Anda (login di jendela browser) | Dipandu |
| 6. `npm run selftest` | Claude | Ya |

Status semua akun kapan saja: `cd <workspace>/Engine && npm run akun` (ElevenLabs, Higgsfield, Google Drive, TikTok, skill
opsional, beserta perintah langkah berikutnya; tidak pernah menampilkan key).

**Windows**: hanya lewat WSL2. Ikuti **[docs/WINDOWS.md](WINDOWS.md)** dulu, lalu lanjutkan panduan ini di dalam Ubuntu.

Plugin **tidak pernah** membawa key atau token siapa pun. Semua akses dibuat per orang dan disimpan hanya di komputernya.

## 1. Pasang plugin

Di Claude Code:
```
/plugin marketplace add DimasPrasetio/content-creator
/plugin install content-creator@content-creator
```

## 2. Jalankan setup

```
/content-creator:setup
```
Claude menanyakan lokasi workspace (bawaan `~/ContentCreator`), lalu menjalankan `bin/setup.sh`, yang **memasang sendiri**
semua yang belum ada:

| Komponen | Dipakai untuk | Cara dipasang |
|---|---|---|
| Node.js 22 | mesin render & script | Homebrew (macOS) · apt/unduhan resmi nodejs.org (Linux), checksum diverifikasi |
| ffmpeg + libx264 | audio & video | Homebrew · apt · build statis BtbN dari GitHub (Linux), SHA-256 diverifikasi |
| uv + Python 3.12 | analisis suara, motion graphics | Homebrew · installer resmi astral.sh |
| rclone | unggah Google Drive | Homebrew · unduhan resmi rclone.org |
| Paket npm & Python | Remotion, ElevenLabs SDK, Playwright, resemblyzer, OpenCV (deteksi wajah), dll. | otomatis |
| Model wajah YuNet, font Poppins & Caveat | edit footage (wajah, tulisan tangan) | dibawa plugin |
| HDR → SDR (footage iPhone) | edit footage | ffmpeg `zscale` (Linux) · VideoToolbox `scale_vt` (macOS), dicek `npm run check` |
| Chromium (Playwright + Remotion) | render & cek tata letak | otomatis |
| Library sistem Chromium (Linux) | menjalankan browser di server | otomatis bila root / sudo tanpa password |
| CLI Higgsfield 1.2.3 (`higgsfield`) | aset AI opsional (`npm run gen`) | unduhan resmi GitHub higgsfield-ai/cli, SHA-256 dipatok di setup |
| *(opsional)* MCP Higgsfield untuk Claude Code | memakai Higgsfield langsung dari obrolan | hanya dengan `--with-higgsfield-mcp` |
| *(opsional)* whisper large-v3-turbo (±1,8 GB) | QA kejelasan kata gratis, sinkron offline, VoiceStudio | hanya dengan `--with-whisper` |

Catatan per sistem:
- **macOS**: butuh [Homebrew](https://brew.sh). Bila belum ada, setup berhenti dan menampilkan perintah pemasangannya;
  Homebrew meminta password Mac Anda, jadi langkah itu Anda jalankan sendiri, lalu jalankan setup lagi.
- **Linux (VPS) / WSL2**: paling mulus bila dijalankan sebagai **root** atau user dengan sudo tanpa password. Bila setup
  dijalankan sendiri di terminal (bukan oleh Claude di background), ia meminta password sudo satu kali. Tanpa sudo, semua
  tetap terpasang di folder pengguna, kecuali library sistem Chromium; setup mencetak satu perintah `sudo` untuk admin.
- Alat yang dipasang ke folder pengguna (`~/.local/share/content-creator/tools`) ditambahkan ke PATH lewat profil shell.
  Buka terminal/sesi baru setelah setup bila perintah `node`/`ffmpeg` belum dikenali.
- Spesifikasi minimum: 4 CPU, 8 GB RAM, disk kosong ±4 GB. GPU tidak diperlukan.
- **Sinkron kata** (visual muncul saat katanya diucapkan) memakai **timestamps ElevenLabs** yang ikut dikirim bersama suara,
  tanpa biaya tambahan, jadi tidak perlu model transkripsi. Whisper lokal hanya tambahan opsional:
  `/content-creator:setup --with-whisper` (atau `bash bin/setup.sh --with-whisper`). Tanpa whisper, QA kejelasan kata
  dilewati kecuali dijalankan `npm run qa -- <nama> --asr=eleven` (Speech to Text ElevenLabs, memakai kuota STT).

Setup aman dijalankan ulang kapan saja (mis. setelah `/plugin update content-creator`): mesin diperbarui, data workspace
tidak disentuh.

## 3. ElevenLabs (wajib, untuk voice over)

1. Buat akun di [elevenlabs.io](https://elevenlabs.io).
2. Dari folder workspace jalankan (Claude bisa menjalankannya untuk Anda):
   ```bash
   npx -y @elevenlabs/cli@latest onboard init
   ```
   Browser terbuka → login → klik **Authorize**. Key dibuat otomatis dan disimpan di `<workspace>/.env.local`.
   **Jangan pernah menempel key ke chat.**
3. Paket: **free** hanya bisa voice *premade* (aksen Inggris). Voice dari Voice Library, termasuk voice berbahasa
   Indonesia, butuh paket berbayar (minimal Starter). Video 45 detik memakai ±700-900 karakter.

Untuk tim dengan **satu akun ElevenLabs bersama**: pemilik akun membuat **satu API key per anggota** di dashboard
ElevenLabs (Developers → API Keys), supaya bisa dicabut per orang. Key dikirim lewat jalur aman (bukan grup chat), lalu
anggota menaruhnya di `<workspace>/.env.local`:
```
ELEVENLABS_API_KEY=sk_...
```

## 4. Voice default

```bash
cd <workspace>/Engine
npm run voices                                   # voice di akun + preview gratis
npm run voices -- --library --gender=male        # cari voice berbahasa Indonesia di Voice Library
npm run voices -- --add=<owner>:<voice_id>:<Nama>   # tambahkan ke akun (paket berbayar)
```
Lalu tulis nama voice di `<workspace>/Engine/config.local.json`:
```json
{ "elevenlabs": { "voice": "NamaVoice", "voices": { "NamaVoice": "<voice_id>" } } }
```
Voice per brand diatur di profil brand (langkah 7) dan menimpa voice default.

## 5. Google Drive (opsional, unggah otomatis setelah video disetujui)

1. Siapkan folder Drive tujuan, lalu salin ID-nya dari URL (`https://drive.google.com/drive/folders/<ID>`).
   Folder milik orang lain? Minta akses **Editor** untuk akun Google Anda.
2. Hubungkan rclone (browser terbuka → login Google → **Allow**):
   ```bash
   rclone config create gdrive drive scope=drive root_folder_id=<ID>
   ```
   Di server tanpa browser: jalankan `rclone authorize "drive"` di komputer yang punya browser, lalu tempel token
   hasilnya saat `rclone config` di server.
3. Isi `<workspace>/Engine/config.local.json`:
   ```json
   { "drive": { "remote": "gdrive", "rootFolderId": "<ID>", "rootName": "Nama Folder" } }
   ```
4. `npm run check` harus menampilkan `Google Drive ... bisa diakses`.

> rclone memakai client ID bersama bawaan yang akan dipensiunkan sepanjang 2026. Untuk pemakaian jangka panjang, buat
> client ID Google sendiri: https://rclone.org/drive/#making-your-own-client-id, lalu jalankan ulang `rclone config`.

## 5c. TikTok (opsional, unggah setelah video disetujui)

Satu akun TikTok per brand. Login dilakukan **Anda sendiri**, sekali per brand per komputer (perlu diulang bila sesi
TikTok kedaluwarsa; `npm run akun` mengingatkan):
```bash
cd <workspace>/Engine && npm run tiktok -- login <brand>
```
Jendela browser terbuka di halaman login TikTok; paling mudah pindai **kode QR** dari aplikasi TikTok di ponsel. Jendela
tertutup sendiri setelah login berhasil. Login tersimpan di `~/.config/content-creator/tiktok/<brand>/` (di luar
workspace, tidak ikut `brand pack`). Bila TikTok menolak login di jendela itu: ekspor `cookies.txt` (format Netscape) dari
Chrome yang sedang login TikTok dengan ekstensi pengekspor cookie, lalu `npm run tiktok -- login <brand> --cookies=<file>`
dan hapus file itu setelahnya. Jangan pernah menempel sandi, kode, atau cookie di obrolan Claude.

Uji pertama sebaiknya di **akun TikTok cadangan**: `npm run tiktok -- <nama> --sekarang --privat` (hanya Anda yang bisa
melihat) atau `--latihan` (formulir diisi tanpa klik Post). Unggahan berjalan di browser tersembunyi (tidak ada jendela);
`--jendela` menampilkannya, misalnya bila TikTok meminta CAPTCHA yang harus Anda selesaikan sendiri. Unggah memakai
[tiktok-uploader](https://github.com/wkaisertexas/tiktok-uploader), robot browser **tidak resmi**: bisa berhenti bekerja
saat TikTok mengubah tampilan web, dan TikTok bisa membatasi akun yang diunggahi lewat otomatisasi. Di server tanpa layar,
login jendela tidak tersedia: pakai `--cookies`.

## 5b. Higgsfield (opsional, aset AI berbayar kredit)

Untuk gambar/klip B-roll buatan AI (Seedance, GPT Image, Kling, ...). Butuh akun Higgsfield **berbayar**: setiap generate
memotong kredit, dan paket "unlimited" tidak berlaku untuk pemakaian otomatis.

1. Login sekali per komputer (browser terbuka, token disimpan CLI di folder pengguna, tidak di workspace):
   ```bash
   higgsfield auth login
   ```
   Di terminal yang sudah terbuka sebelum setup, muat PATH alat dulu: `. ~/.config/content-creator/env.sh`.
   Akun dengan satu workspace dipilih otomatis; lebih dari satu: `higgsfield workspace list` lalu `higgsfield workspace set <id>`.
2. `npm run check` menampilkan `Higgsfield CLI ... (email, paket, N kredit)`. Paket free berisi 0 kredit (perkiraan
   biaya tetap bisa, generate tidak). Daftar model: `npm run gen -- --models`.
3. Pemakaian per video diatur agent: batas kredit disepakati di awal, `npm run gen -- <nama> --estimate` (gratis) lalu
   `--yes`. Klip/gambar AI yang tampak nyata wajib diberi label konten AI saat posting.
4. *(Opsional)* MCP Higgsfield di Claude Code: jalankan setup dengan `--with-higgsfield-mcp` (atau
   `claude mcp add --transport http --scope user higgsfield https://mcp.higgsfield.ai/mcp`), lalu ketik `/mcp` di Claude
   Code dan login. Tidak dipasang bawaan agar pengguna tanpa akun Higgsfield tidak melihat peringatan "needs auth".

## 5c. Pixabay (opsional, stok animasi gratis)

1. Buat akun gratis di pixabay.com, lalu buka https://pixabay.com/api/docs/ saat sudah login: key tampil di bagian "Parameters".
2. Tambahkan sendiri ke `.env.local` di root workspace (jangan dikirim di obrolan): `PIXABAY_API_KEY=...`
3. Cek: `npm run stok -- --status`. Batas gratis 100 permintaan per menit; tidak memakai kredit.

Peta OpenStreetMap (`npm run peta`) tidak perlu key maupun akun. Coba: `npm run peta -- --cari="Monas Jakarta"`.

## 5d. Instagram Reels (opsional, unggah setelah video disetujui)

Satu akun Instagram per brand, login **tanpa sandi**: buka instagram.com di Chrome (login dengan akun brand), ekspor
`cookies.txt` (format Netscape, mis. ekstensi "Get cookies.txt LOCALLY"), lalu:
```bash
cd <workspace>/Engine && npm run instagram -- login <brand> --cookies=<file>
```
Sesi tersimpan di `~/.config/content-creator/instagram/<brand>/` (izin 600, di luar workspace); hapus file cookies
setelahnya dan **jangan logout** dari browser itu (sesinya ikut mati). Tulis akun yang diharapkan di
`Brands/<brand>/profile.json` → `"instagram": {"akun": "@handle"}` sebagai pengaman.

- `npm run instagram -- <nama> --sekarang` unggah langsung; `--latihan` cek sesi + berkas tanpa unggah; `--cek` tanpa jaringan.
- `--jadwal="YYYY-MM-DD HH:MM"` (WIB, 5 menit-30 hari) masuk **antrean lokal**; pasang penjadwal sekali:
  `npm run instagram -- penjadwal pasang` (agen launchd, cek tiap 5 menit selama Mac menyala; terlambat > 2 jam = terlewat).
  `npm run instagram -- antrean` melihat/membatalkan (`--batal=<id>`).

## 5e. YouTube Shorts (opsional, unggah setelah video disetujui)

Memakai **YouTube Data API v3 resmi**, jadi tidak ada robot browser. Siapkan sekali (±10 menit) di
[Google Cloud Console](https://console.cloud.google.com/):
1. Buat proyek (mis. "content-creator"), lalu **APIs & Services → Library → YouTube Data API v3 → Enable**.
2. **OAuth consent screen**: External, isi nama aplikasi & email, tambahkan akun Google Anda sebagai test user, lalu
   **Publish app** (status "In production"). Selama masih "Testing", token login habis tiap 7 hari.
3. **Credentials → Create credentials → OAuth client ID → Desktop app**, unduh JSON-nya (`client_secret_....json`).
4. Login per brand (browser terbuka; pilih akun Google lalu kanal YouTube brand itu):
```bash
cd <workspace>/Engine && npm run youtube -- login <brand> --klien=<client_secret.json>
```
File klien disalin ke `~/.config/content-creator/youtube/klien.json` (izin 600), jadi brand berikutnya cukup
`npm run youtube -- login <brand>`. Token per brand di `~/.config/content-creator/youtube/<brand>/` (izin 600). Opsional
di `Brands/<brand>/profile.json`: `"youtube": {"akun": "@handle", "privasi": "public", "kategori": "27"}`.
- `npm run youtube -- <nama> --sekarang` unggah langsung; `--jadwal="YYYY-MM-DD HH:MM"` (WIB, 15 menit-180 hari) atau
  `--jadwal=berikutnya` memakai jadwal bawaan YouTube: video langsung terunggah sebagai private lalu tayang publik
  sendiri pada jamnya. `--latihan` cek token + berkas tanpa unggah; `--cek` tanpa jaringan.
- Judul = kalimat pertama `caption.txt` (≤ 100 karakter; ganti dengan `--judul="..."`), deskripsi = caption (maks 15
  tagar), sampul = `thumbnail.jpg` (butuh kanal terverifikasi nomor HP; gagal = catatan saja). Label "konten
  sintetis/AI" otomatis bila proyek beraset AI. Kuota gratis ±100 unggahan/hari per proyek Google Cloud.

**Jadwal posting per brand (TikTok, Instagram & YouTube).** Tulis jam tayang tetap brand di `profile.json`, mis.
`"tiktok": {"akun": "@handle", "jadwal": {"slot": ["07:00", "19:00"]}}`. Lalu `--jadwal=berikutnya` mengisi slot kosong
berikutnya otomatis; `npm run jadwal` menampilkan jadwal semua brand. Brand tanpa `jadwal` diunggah langsung (`--sekarang`).
- Memakai [instagrapi](https://github.com/subzeroid/instagrapi), API privat aplikasi Instagram, **tidak resmi**: bisa
  rusak saat Instagram berubah, dan akun bisa diminta verifikasi atau dibatasi bila terlalu sering. Label "AI info" tidak
  bisa dipasang otomatis: proyek beraset AI ditolak kecuali `--label-ai=tidak`; unggah manual bila perlu label.

## 6. Uji semua jalur

```bash
cd <workspace>/Engine && npm run selftest          # tanpa kredit, ±3 menit
npm run selftest -- --real-voice                   # + suara ElevenLabs sungguhan (±120 karakter)
```

## 7. Profil brand (sendiri atau dibagikan dalam tim)

```bash
npm run brand -- new tokobaju --style=komik --name="Toko Baju" --left="TOKO BAJU" --voice=NamaVoice
npm run brand -- list
```
Lengkapi `Brands/<slug>/brand.md` + `MOTION.md` lewat skill `brand-intake` (cukup minta ke Claude: "set up my brand").

**Berbagi ke anggota tim** (profil, logo, contoh gaya, dan scene Pop khusus brand; tanpa key/token/video):
```bash
npm run brand -- pack tokobaju --scenes=tokobaju.tsx      # -> Brands/_export/tokobaju.brand.tar.gz
npm run brand -- unpack ~/Downloads/tokobaju.brand.tar.gz # di komputer anggota tim
```
Dengan profil yang sama, video dari siapa pun memakai voice, identitas, dan brand pojok yang sama. **Style** (rasa
video) terpisah dari brand: `npm run style -- list`, dan style milik Anda di `Styles/<slug>/` bisa dibagikan dengan
menyalin foldernya.

## 8. Jalur visual B (opsional)

Jalur B memakai skill **motion-graphics-v4** milik Anthropic, yang tidak didistribusikan di plugin ini. Bila Anda punya
skill itu, letakkan di `~/.claude/skills/motion-graphics-v4` (atau set variabel `MG4_SKILL` ke foldernya).
Tanpa itu, jalur A (Pop) dan C (HTML) tetap berjalan, dan `npm run check` menandai jalur B sebagai nonaktif.

## Pola tim yang disarankan

| Kebutuhan | Cara |
|---|---|
| Akun ElevenLabs | masing-masing, **atau** satu akun bersama + API key per orang |
| Google Drive | satu folder bersama; tiap anggota diberi akses Editor dan login rclone dengan akunnya sendiri |
| TikTok | login per brand di komputer yang mengunggah (login tidak ikut `brand pack`) |
| Brand | satu orang membuat profil, lalu `brand pack` → anggota `brand unpack` |
| Plugin | semua memakai versi yang sama: `/plugin update content-creator` lalu `/content-creator:setup` |

## Masalah umum

| Gejala | Penyebab & solusi |
|---|---|
| `paid_plan_required` saat membuat suara | voice dari Voice Library di paket free → upgrade atau pakai voice premade |
| `ELEVENLABS_API_KEY belum ada` | jalankan `onboard init` di **folder workspace** (bukan di `Engine/`) |
| render gagal di Linux: library `libnss3`/`libatk` | `sudo <workspace>/Engine/.venv/bin/python -m playwright install-deps chromium` |
| `node`/`ffmpeg` tidak dikenali setelah setup | jalankan `. ~/.config/content-creator/env.sh`, atau buka terminal/sesi Claude Code baru |
| `Tidak ada sumber waktu kata` | audio lama tanpa timestamps & tanpa key/whisper: `npm run voice -- <nama> --force`, atau setup `--with-whisper` |
| Drive `tidak bisa diakses` | akun Google belum punya akses Editor ke folder, atau token kedaluwarsa: `rclone config reconnect gdrive:` |
| `npm run tiktok` gagal: login | sesi TikTok kedaluwarsa atau logout: `npm run tiktok -- login <brand>` |
| `npm run tiktok` gagal di tengah formulir | tampilan TikTok berubah atau CAPTCHA (`alasan: captcha` → ulangi dengan `--jendela` dan selesaikan sendiri); lihat `Projects/<nama>/posting/tiktok-gagal.png`, unggah manual, perbarui plugin |
| `npm run instagram` gagal: `login` / `tantangan` | sesi habis, logout di browser, atau Instagram minta verifikasi: selesaikan di aplikasi Instagram sendiri, ekspor ulang cookies.txt, `npm run instagram -- login <brand> --cookies=<file>` |
| `npm run instagram` gagal: `dibatasi` | terlalu sering; tunggu beberapa jam, jangan diulang beruntun |
| `npm run youtube` gagal: `login` | token dicabut atau OAuth consent screen masih "Testing" (habis 7 hari): Publish app, lalu `npm run youtube -- login <brand>` |
| `npm run youtube` gagal: `izin` / `kuota` | YouTube Data API v3 belum diaktifkan di proyek Google Cloud, atau kuota harian habis (reset tengah malam waktu Pasifik) |
| Unggah Drive sangat lambat | kecepatan upload koneksi Anda; video ±100 MB di 1 Mbps butuh ±15 menit (VPS jauh lebih cepat) |
| File video terlalu besar (ratusan MB) | render sebelum v0.2.1: `npm run compress -- <nama>` (atau `--target=50MB`); setelan di `config.local.json` → `encode` |
