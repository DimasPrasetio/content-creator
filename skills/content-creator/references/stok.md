# Stok animasi gratis (Pixabay)

Rujukan skill `content-creator` (alur inti di `../SKILL.md`). Baca saat grill-me menyepakati visual dari stok, atau saat
memakai `npm run stok`.

Untuk adegan yang butuh **tokoh, benda, tempat, atau hewan**, pakai animasi jadi buatan animator, jangan menggambarnya
sendiri dengan kode. Kode tetap dipakai untuk teks, angka, grafik, dan tampilan aplikasi. Tidak ada pustaka lokal tetap:
aset **dicari dari konteks naskah setiap video**, lalu hanya yang terpilih yang diunduh ke proyek itu.

Syarat: `PIXABAY_API_KEY` di `.env.local` (gratis, diisi pengguna sendiri; lihat `docs/SETUP.md` 5c). Jangan membuka,
menampilkan, atau meminta key di obrolan. Cek: `npm run stok -- --status`. Tanpa key → pakai jalur visual biasa.

## Alur (setelah voice jadi)
1. **Terjemahkan tiap kalimat menjadi gambar.** Tulis apa yang harus *terlihat* agar kalimatnya dipahami tanpa suara,
   lalu 2-4 kata kunci bahasa Inggris yang konkret ("businessman phone call", bukan "komunikasi").
2. **Cari**: `npm run stok -- <nama> --cari="q1|q2" --id=<kebutuhan> [--jenis=animasi|gambar|footage] [--kreator=<nama>]`
   → **lihat** `preview/stok/cari-<id>.png`. Jangan memilih dari judul atau tag saja.
3. **Intip geraknya**: `npm run stok -- <nama> --intip=<id>,<id>` (maks 8) → `preview/stok/intip.png`. Banyak klip berubah
   makna di tengah (kue membesar, tokoh keluar layar).
4. **Pilih** dengan urutan: makna cocok → satu gaya dengan klip lain → gerak cukup panjang → resolusi. Utamakan **satu
   kreator atau satu seri per video** (`--kreator=`): gaya seragam, dan tokoh yang sama sering muncul di banyak klip.
5. Tulis `Projects/<nama>/stok.json`, jalankan `npm run stok -- <nama>`, lalu **periksa `preview/stok/olah-<id>.png`**.
6. Susun adegan di `html/scenes.js` (di bawah). Tidak ada yang cocok setelah 2-3 pencarian → **ubah ide visualnya**,
   jangan memaksakan klip yang maknanya meleset.

## `stok.json`
```json
{"items": [{"id": "keranjang", "jenis": "animasi", "pixabay": 137246, "mulai": 0, "durasi": 5, "kunci": "kali", "use": "scene 3"}]}
```
`durasi` maks 12 detik (kit mengulang klip pendek). Hasil: `assets/stok/<id>.webm|png` + `manifest.json`; dijalankan lagi =
cache. `--only=id`, `--force`. `kunci` menentukan cara melepas latar:

| Keadaan klip | `kunci` |
|---|---|
| Latar putih/sangat terang, ada bagian putih/abu, jeruji, atau bayangan lantai | `"kali"`: tidak ada yang dipotong, bayangan alami. **Wajib latar adegan terang** |
| Latar polos berwarna, atau tokoh gelap yang harus tampil di latar apa pun | `"auto"` (atau `"#rrggbb"`) |
| Klip dengan paruh kedua berupa matte hitam-putih | `"auto"` (dikenali sendiri) |
| Pemandangan penuh / footage | `false` |

Dengan `"auto"`: celah latar tertinggal di antara lengan → `"lubang": true` (jangan bila bajunya putih); bercak bayangan di
kaki → `"bayangan": true` (jangan bila ada benda abu di bagian bawah). Masih rusak → `"kali"` di latar terang.

## Menyusun adegan (jalur C)
```js
filmPenuh();                                         // layar penuh, tanpa kotak/kartu
scene(2); latarStok(2, "linear-gradient(#D6F5E3,#A5E2C0)");   // atau id gambar/klip stok, atau warna
klipStok(2, "keranjang", { x: 560, y: 1230, w: 1060, t0: cue(2, "keranjang"), masuk: "kanan" });
```
`x` = tengah, `y` = garis bawah klip, `w` atau `h` = ukuran. Opsi lain: `t1`, `masuk`/`keluar`
(`pudar|kiri|kanan|bawah|pop|tanpa`), `cermin`, `mulai`, `laju`, `ulang` (`true|false|"bolak"`).
- Klip muncul **pada katanya** (`cue`), satu fokus per adegan, besar dan memenuhi layar; pangkal klip di atas subtitle.
- Beda adegan = beda warna latar, tetap satu keluarga warna. Teks layar hanya kata kunci/angka, dari kit.
- `filmPenuh()` berpindah adegan dengan potongan langsung; brand pojok tetap tampil di atas film. Cek tata letak tidak mengenali gambar, jadi
  periksa sendiri: di 9:16 puncak klip di bawah y 320 pada sisi yang ada brand, pangkalnya di atas y 1230 (subtitle).
- Periksa `preview/`: kotak samar di sekitar klip `"kali"` berarti latar klipnya tidak rata → pilih klip lain atau `"auto"`.

Edit footage: `"jenis": "footage"`, `"kunci": false`, lalu objek `clip` dengan `file: "assets/stok/<id>.webm"`.

## Batas
- Jangan mengganti **tokoh tetap** milik brand (lembar karakter pengguna) dengan tokoh stok.
- Lisensi konten Pixabay: boleh komersial tanpa atribusi. Jangan menjual/membagikan ulang file aslinya, jangan memakai klip
  berlogo/merek pihak lain, dan jangan menggambarkan orang yang dikenali secara merugikan atau seolah memberi testimoni.
- Jangan mengunduh massal. Batas API 100 permintaan per menit; pencarian di-cache 24 jam.
- Stok yang ditandai buatan AI oleh Pixabay otomatis ikut label konten AI saat unggah.
