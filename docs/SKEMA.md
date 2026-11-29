# Skema pengaturan

Berkas pengaturan pengguna diperiksa oleh `engine/scripts/core/schema.mjs` (tanpa dependensi). Pemeriksaan berjalan di
`npm run check`, `npm run brand -- list`, dan `npm run selftest -- --only=skema`. Aturannya:

- **Tipe yang salah** dan **kunci wajib yang hilang** = masalah (dilaporkan, tidak diperbaiki diam-diam).
- **Kunci yang tidak dikenal dibiarkan** (catatan, eksperimen), jadi kunci baru tidak merusak profil lama.
- Kunci peta (`pronounce`, `asrAlias`) yang diawali `_` dilewati (komentar).

## Model brand-style

| | Brand (`Brands/<slug>/`) | Style (`Styles/<slug>/`, bawaan `Engine/styles/<slug>/`) |
|---|---|---|
| Isi | identitas: nama, brand pojok, logo/watermark, warna brand, CTA, penutup, voice, kamus, jadwal posting | rasa: jalur, tata letak, huruf, peran warna, gerak, subtitle, musik, aturan edit |
| Relasi | memakai **tepat satu style aktif** (`style`, wajib) | boleh dipakai **banyak brand** |
| Ganti | `npm run brand -- style <brand> <style> [--warna=brand\|style]` | `npm run style -- new\|save` |

Tidak ada style per video: `npm run new` / `sinema` / `edit` menolak `--style`. Mengganti style aktif berlaku untuk video
berikutnya; video lama tidak diubah dan tidak diingat mesin.

## `Brands/<slug>/profile.json`

| Kunci | Tipe | Keterangan |
|---|---|---|
| `style` | string, **wajib** | slug style aktif; harus ada di `npm run style -- list` |
| `warna` | `"brand"` \| `"style"` | warna yang dipakai; kosong = `warna` bawaan style |
| `nama`, `handle`, `bahasa` | string | identitas |
| `brand` | `{left, right}` string | brand pojok atas |
| `watermark` | string \| objek \| null | |
| `catatan` | string[] | riwayat ganti style dsb. (ditulis `brand -- style`) |
| `voice` | `{voice, model, stability, similarityBoost, seed, speed, style}` | satu brand = satu suara |
| `pace` | number | |
| `pronounce`, `asrAlias` | peta string → string | kamus pelafalan / alias transkrip |
| `narator` | objek | narator Sinema |
| `encode` | `{crf, maxrate, bufsize, preset, audioBitrate}` | |
| `tiktok` | `{akun, comment, duet, stitch, batasHarian, jadwal}` | `batasHarian`: unggahan robot per 24 jam (bawaan 10, 0 = tanpa batas) |
| `instagram` | `{akun, feed, jadwal}` | |
| `youtube` | `{akun, privasi: public\|unlisted\|private, kategori, bahasa, jadwal}` | |

`jadwal` = `{"slot": ["HH:MM", ...]}` (jam WIB) atau langsung daftar `["HH:MM", ...]`; dibaca `npm run jadwal` dan
`--jadwal=berikutnya`.

## `style.json`

Style workspace boleh sebagian (digabung dengan style bawaan bernama sama).

| Kunci | Tipe |
|---|---|
| `name`, `title` | string |
| `aliases` | string[] |
| `kind` | `"animasi"` \| `"edit"` |
| `jalur` | `"html"` \| `"Pop"` \| `"mg4"` \| `"edit"` \| `"sinema"` |
| `skill` | string \| null |
| `warna` | `"brand"` \| `"style"` (bawaan untuk brand yang tidak menyetel `warna`) |
| `theme` | objek |
| `cocok` | string[] \| string |

## `Engine/config.json` + `config.local.json` (sesudah digabung)

| Kunci | Tipe |
|---|---|
| `sync`, `provider`, `language` | string |
| `speed`, `maxBlockSeconds`, `blockGapSeconds`, `styleGapSeconds`, `leadSeconds`, `tailSeconds` | number |
| `encode` | sama dengan profil |
| `elevenlabs` | `{voice, voices, model, stability, similarityBoost, speed, seed}` |
| `pronounce`, `asrAlias` | peta string → string |
| `styles`, `higgsfield` | objek |
| `drive` | `{remote, rootFolderId, rootName}` |

Menambah kunci baru: tambahkan ke spesifikasi di `core/schema.mjs` dan ke tabel di atas dalam commit yang sama.
