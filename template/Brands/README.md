# Brands

Satu folder per brand/klien: `Brands/<slug>/` = **identitas** (nama, brand pojok, logo/watermark, warna brand, CTA,
penutup, kamus pelafalan) + **suara**. Dipakai naskah lewat frontmatter `profile: <slug>` agar **suara dan identitas
tetap sama di semua video brand itu**. Rasa video (tata letak, gerak, huruf, subtitle, musik) ada di **style**
(`Styles/`, `npm run style -- list`); brand hanya menyimpan style bawaan sebagai rekomendasi.

```
Brands/<slug>/
  profile.json   voice ElevenLabs + pengaturan, rekomendasi brand pojok & style bawaan, kamus pelafalan, catatan
  theme.json     identitas untuk kit HTML: colors (warna brand), watermark, mark, cta, closing, ui (opsional)
  brand.md       siapa brand ini, penonton, yang dipromosikan, rasa, aset (dari skill brand-intake)
  MOTION.md      aturan identitas: warna wajib, logo, larangan (dari brand-intake; rasa yang bisa dipakai ulang -> style)
  logo/          file logo (SVG/PNG); dipakai lewat "logoLeft"/"logoRight" di storyboard
  examples/      3-5 frame referensi gaya brand ini
Brands/_selera.md  riwayat brand, suara, pelafalan, isi yang disukai/ditolak (selera visual: Styles/<slug>/selera.md)
```

## Perintah

```bash
npm run brand -- new <slug> --style=<style> --name="Nama" --left="TEKS KIRI" --voice=<voice> [--warna=brand|style]   # buat profil
npm run brand -- style <slug> [<style>] [--warna=brand|style]   # lihat / ganti style aktif brand (video berikutnya ikut)
npm run brand -- list
npm run brand -- pack <slug> [--scenes=<file>.tsx]    # paket untuk anggota tim (tanpa key/token/video)
npm run brand -- unpack <file>.brand.tar.gz           # pasang paket dari anggota tim
```

## profile.json

```json
{
  "nama": "Nama brand",
  "brand":  { "left": "TEKS KIRI", "right": "TEKS KANAN", "logoLeft": "logo.png" },
  "voice":  { "voice": "George", "model": "eleven_v4", "stability": 0.7, "similarityBoost": 0.5, "seed": 4242 },
  "style": "papan-tulis",
  "pronounce": { "istilah": "cara baca" },
  "asrAlias": { "ejaan-salah-asr": "Ejaan Benar" },
  "encode": { "crf": 23, "maxrate": "8M" },
  "tiktok": { "akun": "@handle", "comment": true, "duet": true, "stitch": true },
  "catatan": ["selera yang disetujui / ditolak, beserta tanggal"]
}
```

- `voice` menimpa `config.json` → `elevenlabs` untuk video ber-profil ini. Naskah yang memakai voice lain
  diberi peringatan saat `npm run voice`.
- `style` = **satu style aktif** brand (satu style boleh dipakai banyak brand). Semua video baru brand ini memakai style
  itu; ganti lewat `npm run brand -- style`, video lama tidak ikut berubah. `warna` (opsional) = `brand` (palet brand) atau
  `style` (palet style); kosong = bawaan style. Brand pojok tetap ditanyakan setiap video.
- `tiktok` (opsional): pengaturan unggah `npm run tiktok` untuk brand ini. `akun` = pengaman: unggahan dibatalkan bila
  browser ternyata login sebagai akun lain. Login TikTok-nya sendiri tidak disimpan di sini (dan tidak ikut `brand pack`),
  melainkan di `~/.config/content-creator/tiktok/<slug>/` lewat `npm run tiktok -- login <slug>`.
  `comment` = izinkan komentar; `duet`/`stitch` kini digabung TikTok menjadi "Reuse of content" (aktif bila salah
  satunya `true`; tidak tersedia untuk video > 60 detik).
- `instagram` (opsional): pengaturan unggah `npm run instagram` (Reels). `akun` = pengaman (unggah dibatalkan bila sesi
  login sebagai akun lain); `feed: false` = Reels tidak tampil di grid profil. Loginnya di
  `~/.config/content-creator/instagram/<slug>/` lewat `npm run instagram -- login <slug> --cookies=<file>`.
- `youtube` (opsional): pengaturan unggah `npm run youtube` (Shorts, API resmi). `akun` = pengaman (@handle kanal;
  unggah dibatalkan bila token milik kanal lain); `privasi` = `public`/`unlisted`/`private` (bawaan public);
  `kategori` = ID kategori YouTube (bawaan 27 Education; 28 Science & Technology, 22 People & Blogs). Loginnya di
  `~/.config/content-creator/youtube/<slug>/` lewat `npm run youtube -- login <slug> --klien=<client_secret.json>`.
- `jadwal` (opsional, di dalam `tiktok`, `instagram`, dan/atau `youtube`): jadwal posting brand ini, jam WIB, mis.
  `"tiktok": {"akun": "@handle", "jadwal": {"slot": ["07:00", "12:00", "19:00"]}}` (banyak slot = video per hari).
  Tiap brand dan tiap platform boleh berbeda. `npm run tiktok|instagram|youtube -- <nama> --jadwal=berikutnya` memakai slot
  kosong berikutnya; `npm run jadwal` menampilkan semuanya. **Tanpa `jadwal` = bawaan unggah langsung** (`--sekarang`).
- Agent memperbarui `catatan` setelah video disetujui (apa yang disukai/ditolak pengguna).
