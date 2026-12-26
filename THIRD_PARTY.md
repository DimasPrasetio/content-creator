# Komponen pihak ketiga

| Komponen | Lokasi | Lisensi |
|---|---|---|
| motion-graphics-skills (brand-intake, motion-brief-writer, reference-to-motion, motion-prompt-writer, launch-video, apple-launch-film, vox-explainer, animated-chart, milestone-reveal, motion-effects, title-sequence-3d, model-showdown, newsletter-promo, loop-cover, reel-export) oleh Charlie Hills, https://github.com/charlie947/motion-graphics-skills | `skills/<nama>/` (disalin apa adanya, `LICENSE.txt` di tiap folder) | MIT |
| Teknik kamera & motion blur sub-frame dari skill explainer-default di [motion-graphics](https://github.com/Barty-Bart/motion-graphics) oleh Barty-Bart | `engine/kit/html/kit-camera.js`, `engine/scripts/html_render.py` (ditulis ulang, tidak disalin) | MIT |
| Fira Sans (Mozilla / Telefonica) | `engine/fonts/FiraSans-*.ttf` | SIL Open Font License 1.1 (`engine/fonts/OFL-FiraSans.txt`) |
| Anton (The Anton Project Authors) | `engine/fonts/Anton-Regular.ttf` | SIL Open Font License 1.1 (`engine/fonts/OFL-Anton.txt`) |

## Tidak dibundel (pasang sendiri bila ingin dipakai)

| Komponen | Dipakai untuk | Catatan |
|---|---|---|
| Skill `motion-graphics-v4` (Anthropic) | jalur B | Tidak didistribusikan di repo ini. Bila terpasang (mis. `~/.claude/skills/motion-graphics-v4`), mesin mendeteksinya otomatis. |
| Skill `pop-cinematic-motion` (Anthropic) | arahan seni jalur A | Opsional. Pustaka & komposisi Pop di `engine/src/pop` ditulis sendiri dan sudah ikut. |
| Pixabay API, https://pixabay.com/api/docs/ | stok animasi/gambar/footage (`npm run stok`) | Layanan pihak ketiga dengan key pengguna; tidak ada aset yang didistribusikan di repo ini. Pemakaian mengikuti Pixabay Content License. |
| Data © OpenStreetMap contributors (ODbL), https://www.openstreetmap.org/copyright | peta (`npm run peta`) | Diunduh saat dipakai, tidak didistribusikan di repo ini. Kredit wajib tampil di video & caption (otomatis). Pencarian lewat Nominatim, rute lewat OSRM/FOSSGIS, sesuai batas pemakaian masing-masing. |
| OpenFreeMap, https://openfreemap.org (skema © OpenMapTiles) | ubin vektor peta | Layanan gratis tanpa key; hanya ubin yang terlihat kamera yang diunduh, di-cache lokal. |
| MapLibre GL JS (BSD-3-Clause) | menggambar peta | Dipasang lewat npm. |
| CLI Higgsfield (`higgsfield`), https://github.com/higgsfield-ai/cli (MIT) | aset AI (`npm run gen`) | Diunduh setup dari rilis resmi GitHub (versi & SHA-256 dipatok), dipasang ke `~/.local/share/content-creator/tools/bin`. Pemakaian layanan mengikuti ketentuan & kredit akun Higgsfield Anda. |

## Dependensi dengan ketentuan sendiri
- **Remotion** (render komposisi Video/Pop) memakai [Remotion License](https://www.remotion.dev/license): gratis untuk individu
  dan perusahaan kecil; organisasi yang lebih besar wajib membeli lisensi perusahaan. Pastikan Anda memenuhi ketentuannya.
- **ElevenLabs**, **Google Drive**, **TikTok**: pemakaian layanan mengikuti ketentuan masing-masing penyedia dan akun Anda.
| YuNet face detector (`face_detection_yunet_2023mar.onnx`), OpenCV Zoo, https://github.com/opencv/opencv_zoo | `engine/models/` (+ `LICENSE-yunet.txt`) | MIT |
| OpenCV (`opencv-python-headless`), dipasang setup ke venv | `Engine/.venv` | Apache-2.0 |
| Font Caveat, Google Fonts (Impallari Type) | `engine/fonts/Caveat-Variable.ttf`, `engine/public/fonts/` (+ `OFL-Caveat.txt`) | SIL OFL 1.1 |
