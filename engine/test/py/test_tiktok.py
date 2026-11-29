"""TikTok (tiktok_unggah): baca tanggal/jam formulir, cookies.txt, diagnostik gagal, ciri sampul."""
import datetime as dt
import hashlib
import tempfile
import unittest
from pathlib import Path

import bantu  # noqa: F401  (jalur engine/scripts)
from tiktok_unggah import dasar, formulir, jadwal, sesi


class ParseDateText(unittest.TestCase):
    def test_format_yang_dikenali(self):
        want = dt.date(2026, 11, 29)
        for s in ("2026-11-29", "Nov 29, 2026", "November 29, 2026", "29 Nov 2026", "29 November 2026", "11/29/2026", "29/11/2026"):
            self.assertEqual(jadwal.parse_date_text(s), want, s)

    def test_spasi_berlebih_dirapikan(self):
        self.assertEqual(jadwal.parse_date_text("  Nov   29,\n 2026 "), dt.date(2026, 11, 29))

    def test_ambigu_bulan_dulu(self):
        # tampilan TikTok berbahasa Inggris (locale en-US): 03/04 = 4 Maret
        self.assertEqual(jadwal.parse_date_text("03/04/2026"), dt.date(2026, 3, 4))

    def test_tidak_dikenal(self):
        for s in ("", None, "besok", "2026-13-01", "Select date"):
            self.assertIsNone(jadwal.parse_date_text(s), s)


class ParseTimeText(unittest.TestCase):
    def test_24_jam(self):
        self.assertEqual(jadwal.parse_time_text("07:00"), (7, 0))
        self.assertEqual(jadwal.parse_time_text(" 9:05 "), (9, 5))
        self.assertEqual(jadwal.parse_time_text("23:45"), (23, 45))

    def test_am_pm(self):
        self.assertEqual(jadwal.parse_time_text("7:00 PM"), (19, 0))
        self.assertEqual(jadwal.parse_time_text("12:00 AM"), (0, 0))
        self.assertEqual(jadwal.parse_time_text("12:30 pm"), (12, 30))
        self.assertEqual(jadwal.parse_time_text("11:15am"), (11, 15))

    def test_tidak_dikenal(self):
        for s in ("", None, "7.00", "jam 7", "07:0", "07:00 XM"):
            self.assertIsNone(jadwal.parse_time_text(s), s)


class Ordinal(unittest.TestCase):
    def test_akhiran(self):
        got = {n: jadwal._ordinal(n) for n in (1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 29, 101, 111, 112)}
        self.assertEqual(got, {1: "1st", 2: "2nd", 3: "3rd", 4: "4th", 11: "11th", 12: "12th", 13: "13th", 21: "21st",
                               22: "22nd", 23: "23rd", 29: "29th", 101: "101st", 111: "111th", 112: "112th"})


class NetscapeCookies(unittest.TestCase):
    def tulis(self, isi: str) -> Path:
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        p = Path(d.name) / "cookies.txt"
        p.write_text(isi, encoding="utf-8")
        return p

    def test_hanya_tiktok_dan_httponly(self):
        p = self.tulis("\n".join([
            "# Netscape HTTP Cookie File",
            "",
            "#HttpOnly_.tiktok.com\tTRUE\t/\tTRUE\t1893456000\tsessionid\tNILAI-UJI",
            ".tiktok.com\tTRUE\t\tFALSE\t0\tlang\tid",
            ".instagram.com\tTRUE\t/\tTRUE\t1893456000\tsessionid\tBUKAN",
            ".tiktok.com\tTRUE\t/\tTRUE",  # kolom kurang
            ".tiktok.com\tTRUE\t/\tTRUE\tbukan-angka\ttt_csrf\tx",
        ]))
        got = sesi.netscape_cookies(p)
        self.assertEqual([c["name"] for c in got], ["sessionid", "lang", "tt_csrf"])
        self.assertEqual(got[0], {"name": "sessionid", "value": "NILAI-UJI", "domain": ".tiktok.com", "path": "/",
                                  "secure": True, "expires": 1893456000})
        self.assertEqual(got[1]["path"], "/")  # path kosong -> "/"
        self.assertFalse(got[1]["secure"])
        self.assertNotIn("expires", got[1])  # 0 = cookie sesi
        self.assertNotIn("expires", got[2])  # kedaluwarsa tidak terbaca


class _Halaman:
    def __init__(self, html="", gagal_foto=False, gagal_html=False):
        self.html, self.gagal_foto, self.gagal_html, self.foto = html, gagal_foto, gagal_html, []

    def screenshot(self, path, full_page):
        if self.gagal_foto:
            raise RuntimeError("tab tertutup")
        self.foto.append((path, full_page))
        Path(path).write_bytes(b"png")

    def content(self):
        if self.gagal_html:
            raise RuntimeError("tab tertutup")
        return self.html


class SimpanGagal(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.png = str(Path(d.name) / "tiktok-gagal.png")
        self.html = Path(d.name) / "tiktok-gagal.html"

    def test_script_dibuang(self):
        pg = _Halaman('<body><p>Post</p><script>{"token":"RAHASIA"}</script><SCRIPT type="x">\nvar a=1;\n</SCRIPT></body>')
        dasar.simpan_gagal(pg, self.png)
        self.assertEqual(pg.foto, [(self.png, True)])
        html = self.html.read_text(encoding="utf-8")
        self.assertEqual(html, "<body><p>Post</p></body>")
        self.assertNotIn("RAHASIA", html)

    def test_dipotong_sesuai_batas(self):
        dasar.simpan_gagal(_Halaman("x" * 50), self.png, batas=10)
        self.assertEqual(self.html.read_text(encoding="utf-8"), "x" * 10)

    def test_tanpa_png_tidak_melakukan_apa_pun(self):
        pg = _Halaman("<p></p>")
        dasar.simpan_gagal(pg, None)
        self.assertEqual(pg.foto, [])

    def test_tidak_pernah_melempar(self):
        dasar.simpan_gagal(_Halaman("<p>ok</p>", gagal_foto=True), self.png)
        self.assertEqual(self.html.read_text(encoding="utf-8"), "<p>ok</p>")  # HTML tetap tersimpan
        self.html.unlink()
        dasar.simpan_gagal(_Halaman(gagal_foto=True, gagal_html=True), self.png)
        self.assertFalse(self.html.exists())


class _Loc:
    """Locator Playwright tiruan secukupnya untuk cover_signature."""

    def __init__(self, src=None, n_img=1, shot=b"gambar", gagal=False):
        self.src, self.n_img, self.shot, self.gagal = src, n_img, shot, gagal

    def locator(self, sel):
        if self.gagal:
            raise RuntimeError("elemen hilang")
        return self

    def count(self):
        return self.n_img

    @property
    def first(self):
        return self

    def get_attribute(self, name):
        return self.src

    def screenshot(self, timeout):
        return self.shot


class CoverSignature(unittest.TestCase):
    def test_dari_src_gambar(self):
        got = formulir.cover_signature(_Loc(src="blob:https://www.tiktok.com/abc"))
        self.assertEqual(got, "src:" + hashlib.sha1(b"blob:https://www.tiktok.com/abc").hexdigest())

    def test_src_berubah_ciri_berubah(self):
        self.assertNotEqual(formulir.cover_signature(_Loc(src="blob:a")), formulir.cover_signature(_Loc(src="blob:b")))

    def test_tanpa_src_pakai_tangkapan(self):
        for loc in (_Loc(src="", shot=b"kotak"), _Loc(n_img=0, shot=b"kotak")):
            self.assertEqual(formulir.cover_signature(loc), "shot:" + hashlib.sha1(b"kotak").hexdigest())

    def test_gagal_none(self):
        self.assertIsNone(formulir.cover_signature(_Loc(gagal=True)))


if __name__ == "__main__":
    unittest.main()
