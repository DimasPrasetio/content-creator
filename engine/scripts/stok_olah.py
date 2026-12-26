"""Olah aset stok (dipanggil scripts/stok.mjs): papan kandidat, papan intip, dan hapus latar polos.

  python -I stok_olah.py papan  spec.json out.png     lembar kandidat bernomor untuk DILIHAT agent sebelum memilih
  python -I stok_olah.py intip  spec.json out.png     5 frame per klip (gerak & arti klip, bukan hanya satu gambar)
  python -I stok_olah.py olah   spec.json             potong waktu, hapus latar, rapatkan, simpan webm/png -> JSON di stdout

Hapus latar: hanya warna latar yang TERSAMBUNG ke tepi gambar yang dibuang. Kemeja/kertas dengan warna sama di dalam tokoh
tetap utuh (colorkey biasa melubanginya). Lubang tertutup (sela lengan) ikut dibuang hanya bila latarnya berwarna jelas
(mis. hijau); pada latar putih/hitam ambigu dengan baju, jadi dibiarkan kecuali "lubang": true.
"""
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np

FPS_MAKS = 30
DURASI_MAKS = 12  # detik per potongan (semua frame dipegang di memori); klip lebih pendek diulang oleh kit


# ---------- hapus latar (fungsi murni) ----------
def tepi(img, n=3):
    """Piksel tepi atas, kiri, kanan (bawah tidak: tokoh setengah badan biasa menempel di sana)."""
    return np.concatenate([img[:n].reshape(-1, 3), img[:, :n].reshape(-1, 3), img[:, -n:].reshape(-1, 3)])


def warna_latar(frames, tol=14):
    """(warna BGR, porsi piksel tepi yang sewarna). Porsi rendah = latar tidak polos, jangan dihapus."""
    px = np.concatenate([tepi(f) for f in frames]).astype(np.int16)
    kode = (px >> 3) @ np.array([1, 64, 4096])
    nilai, jumlah = np.unique(kode, return_counts=True)
    inti = np.median(px[kode == nilai[jumlah.argmax()]], axis=0)
    dekat = np.abs(px - inti).max(axis=1) <= tol
    return np.median(px[dekat], axis=0).astype(np.float32), float(dekat.mean())


def berwarna(bg):
    return float(np.max(bg) - np.min(bg)) > 70


def tersambung(m, benih):
    """Bagian m yang tersambung ke benih (8 arah)."""
    import cv2

    n, lab = cv2.connectedComponents(m.astype(np.uint8), connectivity=8)
    ada = np.zeros(n, bool)
    ada[np.unique(lab[benih & m])] = True
    ada[0] = False
    return ada[lab]


def alfa(img, bg, lo=14.0, hi=60.0, lubang=False, bayangan=False):
    """(alfa 0..1, pita tepi, bayangan). Latar tersambung tepi = 0, garis batas halus, isi tokoh = 1.
    bayangan: di latar terang, bayangan lantai jadi hitam tembus pandang (benda abu-abu di bagian bawah bisa ikut, jadi pilihan)."""
    import cv2

    tiga = np.ones((3, 3), np.uint8)
    im = img.astype(np.float32)
    d = np.abs(im - bg).max(axis=2)
    mirip = d <= lo
    # inti = latar yang dikikis 1 px: celah tipis antara latar dan baju sewarna tidak menjadi jalan bocor
    inti = cv2.erode(mirip.astype(np.uint8), tiga) > 0
    benih = np.zeros_like(mirip)
    benih[0] = benih[:, 0] = benih[:, -1] = True
    if berwarna(bg):
        benih[-1] = True
    latar = cv2.dilate(tersambung(inti, benih).astype(np.uint8), tiga) > 0
    latar &= mirip
    if lubang:
        n, lab, st, _ = cv2.connectedComponentsWithStats((mirip & ~latar).astype(np.uint8), connectivity=8)
        luas = np.maximum(st[:, cv2.CC_STAT_AREA], 1)
        rata = np.bincount(lab.ravel(), d.ravel(), n) / luas
        ragam = np.sqrt(np.maximum(np.bincount(lab.ravel(), d.ravel() ** 2, n) / luas - rata**2, 0))
        # latar putih/hitam: hanya yang benar-benar datar dan persis sewarna (baju berbayang tidak lolos)
        ok = (luas >= 40) & ((rata < lo * 0.6) if berwarna(bg) else (rata < 4) & (ragam < 2.5))
        ok[0] = False
        latar |= ok[lab]
    bayang = np.zeros(d.shape, np.float32)
    zona = np.zeros_like(latar)
    if bayangan and bg.min() > 190 and bg.max() - bg.min() < 30:
        lum = im.mean(axis=2) / float(bg.mean())
        halus = cv2.GaussianBlur(lum, (0, 0), 1.2)
        lereng = np.hypot(cv2.Sobel(halus, cv2.CV_32F, 1, 0, scale=0.125), cv2.Sobel(halus, cv2.CV_32F, 0, 1, scale=0.125))
        selisih = im - bg
        netral = selisih.max(axis=2) - selisih.min(axis=2) < 30
        ys = np.where((~latar).sum(axis=1) > 4)[0]
        bawah = np.zeros_like(latar)
        if len(ys):
            bawah[ys[0] + int((ys[-1] - ys[0]) * 0.55):] = True  # bayangan lantai hanya di bagian bawah; baju & wajah aman
        kand = bawah & netral & (halus > 0.3) & (lereng < 0.03)
        zona = tersambung(kand | (latar & bawah), latar) & kand
        zona = (cv2.morphologyEx(zona.astype(np.uint8), cv2.MORPH_OPEN, tiga) > 0) | (latar & bawah)
        bayang = np.where(zona, np.clip(1 - halus - 0.012, 0, 1), 0).astype(np.float32)
    kosong = latar | zona
    k = kosong.astype(np.uint8)
    pita = (cv2.dilate(k, tiga, iterations=2) > 0) & ~kosong
    a = np.ones(d.shape, np.float32)
    a[kosong] = 0
    a[pita] = np.clip((d[pita] - lo * 0.5) / (hi - lo * 0.5), 0, 1)
    return a, (cv2.dilate(k, tiga, iterations=4) > 0) & ~kosong, bayang


def bersihkan(img, a, bg, pita):
    """Buang sisa warna latar di garis tepi (tanpa ini tepi tokoh berpendar putih/hijau di latar baru)."""
    out = img.astype(np.float32)
    m = pita & (a > 0.02) & (a < 1)
    k = a[m][:, None]
    out[m] = np.clip((out[m] - (1 - k) * bg) / k, 0, 255)
    if berwarna(bg):
        c = int(np.argmax(bg))
        lain = [i for i in range(3) if i != c]
        v = out[pita]
        v[:, c] = np.minimum(v[:, c], v[:, lain].max(axis=1))
        out[pita] = v
    out[a <= 0.02] = 0
    return out.astype(np.uint8)


def kali(img, bg):
    """Latar terang dinaikkan jadi putih murni: di kit klip dicampur "multiply", jadi putih hilang dan bayangan menyatu tanpa potongan."""
    v = img.astype(np.float32) * (255.0 / np.maximum(bg - 5, 1))
    return np.clip(np.where(v.min(axis=2, keepdims=True) >= 249, 255, v), 0, 255).astype(np.uint8)


def hex_bgr(s):
    s = s.lstrip("#").removeprefix("0x")
    return np.array([int(s[4:6], 16), int(s[2:4], 16), int(s[0:2], 16)], np.float32)


# ---------- olah satu aset ----------
def awal_matte(f):
    """Sebagian klip stok menyimpan matte (siluet putih di hitam) di paruh kedua: detik awal matte itu, atau None."""
    import cv2

    cap = cv2.VideoCapture(f)
    n, fps = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)), cap.get(cv2.CAP_PROP_FPS) or 25

    def matte(i):
        cap.set(cv2.CAP_PROP_POS_FRAMES, i)
        ok, fr = cap.read()
        if not ok:
            return False
        kelabu = fr.max(axis=2).astype(int) - fr.min(axis=2) < 16
        g = fr.max(axis=2)
        return bool(kelabu.mean() > 0.995 and tepi(fr).mean() < 12 and ((g < 40) | (g > 215)).mean() > 0.95 and (g > 215).mean() > 0.01)

    try:
        if n < 20 or matte(n // 10) or not all(matte(int(n * q)) for q in (0.6, 0.75, 0.9)):
            return None
        a, b = n // 10, int(n * 0.6)
        while b - a > 1:
            c = (a + b) // 2
            a, b = (a, c) if matte(c) else (c, b)
        return b / fps
    finally:
        cap.release()


def baca_video(f, mulai, durasi):
    import cv2

    cap = cv2.VideoCapture(f)
    fps = cap.get(cv2.CAP_PROP_FPS) or 25
    langkah = max(1, round(fps / FPS_MAKS))
    a = round(mulai * fps)
    b = 10**9 if durasi is None else a + round(durasi * fps)
    out, i = [], 0
    while i < b:
        ok, fr = cap.read()
        if not ok:
            break
        if i >= a and (i - a) % langkah == 0:
            out.append(fr)
        i += 1
    cap.release()
    return out, fps / langkah


def olah(s):
    import cv2

    gambar = s["jenis"] == "gambar"
    alfa_asli = matte = None
    if gambar:
        im = cv2.imread(s["masuk"], cv2.IMREAD_UNCHANGED)
        if im is None:
            raise SystemExit(f"gambar tidak terbaca: {s['masuk']}")
        if im.ndim == 2:
            im = cv2.cvtColor(im, cv2.COLOR_GRAY2BGR)
        if im.shape[2] == 4:
            if (im[..., 3] < 250).mean() > 0.01:
                alfa_asli = im[..., 3].astype(np.float32) / 255
            im = im[..., :3]
        frames, fps = [im], 0
    else:
        mulai, durasi = s.get("mulai") or 0, min(s.get("durasi") or DURASI_MAKS, DURASI_MAKS)
        tm = awal_matte(s["masuk"]) if s.get("kunci", "auto") == "auto" else None
        if tm:
            durasi = min(durasi, tm - mulai)
        frames, fps = baca_video(s["masuk"], mulai, durasi) if durasi > 0 else ([], 0)
        if tm and frames:
            matte = [m.max(axis=2) for m in baca_video(s["masuk"], tm + mulai, durasi)[0]]
            frames = frames[: len(matte)]
        if not frames:
            raise SystemExit("tidak ada frame pada rentang mulai/durasi itu")
    contoh = frames[:: max(1, len(frames) // 5)]
    bg, porsi = warna_latar(contoh)
    kunci = s.get("kunci", "auto")
    pakai_kali = kunci == "kali"
    if pakai_kali and bg.min() < 215:
        raise SystemExit('"kunci": "kali" hanya untuk klip berlatar putih / sangat terang')
    if isinstance(kunci, str) and kunci not in ("auto", "kali"):
        bg = hex_bgr(kunci)
    hapus = alfa_asli is None and matte is None and kunci is not False and not pakai_kali and (kunci != "auto" or porsi >= 0.97)
    lubang = s.get("lubang")
    lubang = berwarna(bg) if lubang is None else bool(lubang)
    info = {"latar": "#%02x%02x%02x" % tuple(int(v) for v in bg[::-1]), "latarPolos": round(porsi, 2), "transparan": bool(hapus or matte or alfa_asli is not None), **({"matte": True} if matte else {}), **({"kali": True} if pakai_kali else {})}
    masks = []
    if hapus:
        def satu(f):
            a, pita, bayang = alfa(f, bg, lubang=lubang, bayangan=bool(s.get("bayangan")))
            return bersihkan(f, a, bg, pita), (np.maximum(a, bayang) * 255).astype(np.uint8)

        with ThreadPoolExecutor(4) as ex:
            for i, (f, m) in enumerate(ex.map(satu, frames)):
                frames[i] = f
                masks.append(m)
    elif matte:
        masks = matte[: len(frames)]
        for i, m in enumerate(masks):
            a = m.astype(np.float32) / 255
            frames[i] = bersihkan(frames[i], a, bg, a < 1)
    elif alfa_asli is not None:
        masks = [(alfa_asli * 255).astype(np.uint8)]
    H, W = frames[0].shape[:2]
    x0, y0, x1, y1 = 0, 0, W, H
    if pakai_kali:
        frames = [kali(f, bg) for f in frames]
    if masks or pakai_kali:
        if pakai_kali:
            isi = cv2.morphologyEx((np.min(frames, axis=0).min(axis=2) < 252).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)) > 0
            info["isi"] = round(float(isi.mean()), 3)
        else:
            isi = np.max(masks, axis=0) > 12
            info["isi"] = round(float(np.mean([m.mean() / 255 for m in masks])), 3)
        if info["isi"] < 0.01:
            raise SystemExit("hampir semua gambar ikut terhapus: isi \"kunci\": false atau pilih aset lain")
        ys, xs = np.where(isi)
        info["terpotong"] = [n for n, c in (("bawah", ys.max() >= H - 3), ("atas", ys.min() <= 2), ("kiri", xs.min() <= 2), ("kanan", xs.max() >= W - 3)) if c]
        if s.get("rapat", True):
            x0, x1 = max(0, xs.min() - 4), min(W, xs.max() + 5)
            y0, y1 = max(0, ys.min() - 4), min(H, ys.max() + 1 if "bawah" in info["terpotong"] else ys.max() + 5)
    x1 -= (x1 - x0) % 2
    y1 -= (y1 - y0) % 2
    w, h = int(x1 - x0), int(y1 - y0)

    def rgba(i):
        f = frames[i][y0:y1, x0:x1]
        return np.ascontiguousarray(np.dstack([f, masks[i][y0:y1, x0:x1]]) if masks else f)

    keluar = s["keluar"]
    if gambar:
        cv2.imwrite(keluar, rgba(0))
    else:
        # VP9: Chromium headless bisa memutarnya (h264 belum tentu) dan mendukung alfa; keyframe rapat agar seek per frame cepat
        cmd = ["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "bgra" if masks else "bgr24", "-s", f"{w}x{h}", "-r", f"{fps:.4f}", "-i", "-",
               "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p" if masks else "yuv420p", "-crf", "24", "-b:v", "0", "-g", "8", "-auto-alt-ref", "0",
               "-deadline", "good", "-cpu-used", "5", "-row-mt", "1", keluar]
        p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        for i in range(len(frames)):
            p.stdin.write(rgba(i).tobytes())
        p.stdin.close()
        if p.wait():
            raise SystemExit("ffmpeg gagal menyimpan webm")
        info["durasi"] = round(len(frames) / fps, 3)
        info["fps"] = round(fps, 3)
    # papan periksa: 3 frame di atas warna mencolok, supaya lubang / sisa latar langsung kelihatan
    if s.get("periksa"):
        petak = []
        for i in sorted({0, len(frames) // 2, len(frames) - 1}):
            v = rgba(i).astype(np.float32)
            if masks:
                k = v[..., 3:] / 255
                v = v[..., :3] * k + np.array([200, 40, 230], np.float32) * (1 - k)
            elif pakai_kali:
                v = v * np.array([190, 225, 255], np.float32) / 255
            r = 360 / h
            petak.append(cv2.resize(v.astype(np.uint8), (max(2, round(w * r)), 360), interpolation=cv2.INTER_AREA))
        cv2.imwrite(s["periksa"], np.hstack(petak))
    return {"w": w, "h": h, **info}


# ---------- papan ----------
def huruf(px):
    from PIL import ImageFont

    f = Path(__file__).resolve().parents[1] / "public" / "fonts" / "Poppins-SemiBold.ttf"
    try:
        return ImageFont.truetype(str(f), px)
    except OSError:
        return ImageFont.load_default(px)


def kisi(kotak, kolom, out, lebar):
    """kotak: [(gambar PIL, baris1, baris2)] -> satu PNG berlabel."""
    from PIL import Image, ImageDraw

    tinggi = max(k[0].height for k in kotak) + 62
    brs = -(-len(kotak) // kolom)
    kanvas = Image.new("RGB", (kolom * (lebar + 12) + 12, brs * (tinggi + 12) + 12), "#1b1d22")
    d = ImageDraw.Draw(kanvas)
    for i, (im, a, b) in enumerate(kotak):
        x, y = 12 + (i % kolom) * (lebar + 12), 12 + (i // kolom) * (tinggi + 12)
        kanvas.paste(im, (x, y))
        d.text((x, y + im.height + 4), a[: lebar // 11], font=huruf(20), fill="#ffd54a")
        d.text((x, y + im.height + 32), b[: lebar // 10], font=huruf(15), fill="#c8ccd4")
    kanvas.save(out)


def papan(s, out):
    from PIL import Image

    L = 300
    kotak = []
    for it in s["item"]:
        try:
            im = Image.open(it["file"]).convert("RGBA")
            dasar = Image.new("RGBA", im.size, "#ffffff")
            im = Image.alpha_composite(dasar, im).convert("RGB")
            im.thumbnail((L, 220))
        except OSError:
            im = Image.new("RGB", (L, 170), "#444")
        alas = Image.new("RGB", (L, max(170, im.height)), "#2a2d34")
        alas.paste(im, ((L - im.width) // 2, 0))
        kotak.append((alas, it["judul"], it["ket"]))
    kisi(kotak, 5, out, L)


def intip(s, out):
    import cv2
    from PIL import Image

    kotak = []
    for it in s["item"]:
        cap = cv2.VideoCapture(it["file"])
        n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
        fr = []
        for q in (0.04, 0.27, 0.5, 0.73, 0.96):
            cap.set(cv2.CAP_PROP_POS_FRAMES, int(n * q))
            ok, f = cap.read()
            if ok:
                fr.append(cv2.resize(f, (280, max(2, round(280 * f.shape[0] / f.shape[1]))), interpolation=cv2.INTER_AREA))
        cap.release()
        if fr:
            kotak.append((Image.fromarray(np.hstack(fr)[..., ::-1]), it["judul"], it["ket"]))
    if not kotak:
        raise SystemExit("tidak ada klip yang bisa dibaca")
    kisi(kotak, 1, out, max(k[0].width for k in kotak))


if __name__ == "__main__":
    mode, spec = sys.argv[1], json.loads(Path(sys.argv[2]).read_text())
    if mode == "olah":
        print(json.dumps(olah(spec)))
    else:
        {"papan": papan, "intip": intip}[mode](spec, sys.argv[3])
