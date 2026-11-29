"""Subtitle PNG (subtitle_png.py): pemenggalan baris maksimal dua baris."""
import unittest

from bantu import butuh, muat

sub = muat("subtitle_png", "PIL")


@butuh("PIL")
class Wrap(unittest.TestCase):
    def setUp(self):
        from PIL import Image, ImageDraw, ImageFont

        self.font = ImageFont.truetype(sub.FONT, 52)
        self.draw = ImageDraw.Draw(Image.new("RGB", (10, 10)))

    def wrap(self, text, maxw):
        return sub.wrap(self.draw, text, self.font, maxw)

    def test_muat_satu_baris(self):
        self.assertEqual(self.wrap("Code jalan", 2000), ["Code jalan"])

    def test_paling_banyak_dua_baris(self):
        lines = self.wrap("Code jalan kamu paham sidang aman dan siap demo di depan dosen", 400)
        self.assertEqual(len(lines), 2)
        for ln in lines:
            self.assertLessEqual(self.draw.textlength(ln, font=self.font), 400)
        self.assertTrue(lines[0].startswith("Code"))

    def test_kata_panjang_tidak_dipecah(self):
        self.assertEqual(self.wrap("Supercalifragilistik", 50), ["Supercalifragilistik"])

    def test_kosong(self):
        self.assertEqual(self.wrap("", 400), [""])


if __name__ == "__main__":
    unittest.main()
