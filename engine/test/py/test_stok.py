"""Uji hapus latar stok: isi sewarna latar tetap utuh, sela tertutup hanya pada latar berwarna, latar ramai tidak dianggap polos."""
import unittest

from bantu import ada

if ada("numpy", "cv2"):
    import numpy as np
    import stok_olah as s


def tokoh(bg, isi):
    f = np.full((120, 160, 3), bg, np.uint8)
    f[30:110, 50:110] = (20, 20, 200)
    f[50:80, 65:95] = isi
    return f


@unittest.skipUnless(ada("numpy", "cv2"), "butuh numpy & opencv")
class HapusLatar(unittest.TestCase):
    def test_baju_putih_di_latar_putih_utuh(self):
        f = tokoh((255, 255, 255), (255, 255, 255))
        bg, porsi = s.warna_latar([f])
        a, _, _ = s.alfa(f, bg, lubang=s.berwarna(bg))
        self.assertGreater(porsi, 0.99)
        self.assertEqual(a[5, 5], 0)
        self.assertEqual(a[65, 80], 1)

    def test_sela_di_latar_hijau_ikut_dibuang(self):
        hijau = (0, 255, 0)
        f = tokoh(hijau, hijau)
        bg, _ = s.warna_latar([f])
        a, _, _ = s.alfa(f, bg, lubang=s.berwarna(bg))
        self.assertEqual(a[65, 80], 0)
        self.assertEqual(a[40, 55], 1)

    def test_latar_ramai_bukan_polos(self):
        f = np.random.default_rng(1).integers(0, 255, (120, 160, 3), np.uint8)
        self.assertLess(s.warna_latar([f])[1], 0.5)

    def test_tokoh_menempel_bawah_tidak_tergerus(self):
        f = np.full((120, 160, 3), 255, np.uint8)
        f[30:, 50:110] = (20, 20, 200)
        f[60:, 65:95] = 255  # kemeja putih sampai tepi bawah
        a, _, _ = s.alfa(f, np.array([255, 255, 255], np.float32))
        self.assertEqual(a[119, 80], 1)

    def test_bayangan_lantai_jadi_hitam_tembus(self):
        f = np.full((200, 200, 3), 250, np.uint8)
        y, x = np.mgrid[:200, :200]
        redup = np.exp(-(((x - 100) / 45.0) ** 2 + ((y - 165) / 14.0) ** 2))
        f = (f * (1 - 0.4 * redup)[..., None]).astype(np.uint8)
        f[40:160, 80:120] = (20, 20, 200)
        a, _, b = s.alfa(f, np.array([250, 250, 250], np.float32), bayangan=True)
        self.assertEqual(a[170, 100], 0)
        self.assertTrue(0.2 < b[170, 100] < 0.45)
        self.assertEqual(b[20, 20], 0)
        self.assertEqual(a[100, 100], 1)

    def test_kali_latar_jadi_putih_murni(self):
        f = np.full((20, 20, 3), 248, np.uint8)
        f[5:10, 5:10] = (20, 20, 200)
        v = s.kali(f, np.array([248, 248, 248], np.float32))
        self.assertTrue((v[0, 0] == 255).all())
        self.assertLess(v[7, 7, 0], 30)

    def test_hex(self):
        self.assertEqual(s.hex_bgr("#102030").tolist(), [0x30, 0x20, 0x10])


if __name__ == "__main__":
    unittest.main()
