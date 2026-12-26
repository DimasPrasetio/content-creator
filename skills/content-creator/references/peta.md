# Peta OpenStreetMap

Rujukan skill `content-creator` (alur inti di `../SKILL.md`). Baca saat naskah menyebut lokasi, jarak, rute, atau wilayah,
atau saat memakai `npm run peta`.

Peta tampil **layar penuh** sebagai adegan: kamera terbang antar lokasi, gedung 3D, garis rute tumbuh, wilayah tersorot.
Gratis, tanpa key dan tanpa akun. Data diunduh sekali ke proyek; render tidak memakai internet. Hanya untuk **jalur C**.

Pakai peta bila lokasinya memang isi kalimat (di mana, seberapa jauh, lewat mana, daerah mana). Jangan sebagai hiasan.

## Alur (setelah voice jadi)
1. **Cari lokasi**: `npm run peta -- --cari="Monas Jakarta|Gedung Sate Bandung"`. Sertakan nama kota; **baca alamat
   lengkapnya**, karena banyak tempat bernama sama. Catat nomor OSM-nya (`W…`, `N…`, `R…`). Bertanda `[batas]` = bisa jadi wilayah.
2. Tulis `Projects/<nama>/peta.json`, jalankan `npm run peta -- <nama>`, periksa alamat yang tercetak.
3. Buat adegan dengan `petaFilm()` di `html/scenes.js`.
4. Preview → lihat **setiap** frame: penanda di tempat yang benar, label terbaca, tidak tertutup subtitle.

Ubah `peta.json` atau format video → jalankan `npm run peta` lagi (ubin yang sama diambil dari cache).

## `peta.json`
```json
{
  "tempat": {"monas": {"osm": "W…", "nama": "Monas"}, "sate": {"cari": "Gedung Sate Bandung", "nama": "Gedung Sate"}},
  "wilayah": {"bandung": {"osm": "R…"}},
  "rute": {"tol": {"lewat": ["monas", "sate"], "mode": "mobil"}},
  "peta": {"utama": {"gaya": "terang", "kamera": [
    {"ke": "monas", "zoom": 15.3, "miring": 55, "putar": -20},
    {"ke": "tol"},
    {"ke": "bandung"}
  ]}}
}
```
- **tempat**: `osm` (paling pasti), `cari` (hasil teratas), atau `lat` + `lon` dari sumber yang jelas. **Jangan mengarang koordinat.**
- **rute** `mode`: `mobil`, `sepeda`, `jalan` (mengikuti jalan), `udara` (melengkung), `lurus`. Jarak dan waktu tempuh tercetak dan
  tersimpan di `assets/peta/manifest.json`; waktu **tanpa macet**, jadi sebut "sekitar" dan jangan dijadikan janji.
- **gaya**: `brand` (warna brand, bawaan), `terang`, `gelap`. `"label": false` = tanpa nama tempat bawaan peta.
- **kamera**: perhentian berurutan. `ke` = id tempat/rute/wilayah atau daftar id (dibingkai otomatis). `zoom` 11 = kota, 13 = kecamatan,
  15-16 = gedung; `miring` 0-60 (gedung menjadi 3D bila > 0); `putar` derajat.
- Batas 3.000 ubin / 50 MB. Lewat batas → kurangi perhentian atau kecilkan zoom.

## Adegan di `scenes.js`
```js
filmPenuh();
const m = petaFilm(0, "utama", { waktu: [0, SC[1].start + 1, SC[2].start + 1], sampai: 2 });
m.pin("monas", { t0: cue(0, "Monas"), t1: SC[1].start });
m.rute("tol", { t0: SC[1].start + 1, t1: SC[2].start - 0.3, warna: "bad" });
m.pin("sate", { t0: cue(1, "Bandung") });
m.wilayah("bandung", { t0: SC[2].start + 1 });
```
- `waktu[i]` = detik kamera **tiba** di perhentian ke-i, bukan berangkat: samakan dengan kata yang menyebut tempat itu.
  `lama[i]` = lama terbang (bawaan menurut jarak). `sampai` = satu peta menyambung sampai scene itu, tanpa potongan.
- Penanda muncul tepat pada katanya. Rute mulai tumbuh **setelah** kamera tiba. Maksimal 2-3 penanda bernama sekaligus.
- `warna` rute harus kontras dengan peta; `pin(…, {ikon: "🏠", teks: ""})` = ikon tanpa nama.
- Elemen lain (stok, teks kunci) boleh di atas peta, tetapi jangan menutupi penanda atau kredit.

## Aturan
- **Kredit wajib** (lisensi ODbL): "OpenFreeMap © OpenMapTiles · Data © OpenStreetMap" tampil otomatis selama peta terlihat,
  dan `npm run posting` menambahkannya ke caption. Jangan disembunyikan, ditutupi, atau dihapus.
- **Privasi**: jangan menandai rumah atau alamat pribadi seseorang; pakai tingkat kelurahan/kota. Jangan mengetik data pribadi di `--cari`
  (pencarian dikirim ke layanan umum OpenStreetMap).
- Data dibuat relawan: tempat baru bisa belum ada atau berpindah. Fakta penting dicek ke sumber lain. Batas wilayah sengketa: hindari.
- Layanan bersama dan gratis: mesin sudah membatasi laju dan menyimpan cache. Jangan memanggil layanannya sendiri atau mengulang-ulang unduhan.

## Kendala
| Pesan | Tindakan |
|---|---|
| tidak ada lokasi yang cocok | Tulis nama resmi + kota, atau cari tempat besar di dekatnya |
| tidak punya garis batas | Pilih hasil bertanda `[batas]` (biasanya `R…`) |
| ubin … belum diunduh | `peta.json`/format berubah: `npm run peta -- <nama>` lagi |
| tidak terjangkau / membatasi permintaan | Tunggu beberapa menit; jangan mengganti dengan koordinat karangan |
