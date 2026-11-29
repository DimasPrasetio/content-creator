"""Analisis footage: potongan kalimat podcast, warna Lab untuk grading, nada dasar (F0) suara."""
import unittest

from bantu import butuh, muat

pod = muat("edit_podcast", "numpy")
ana = muat("edit_analyze", "numpy")
aud = muat("audio_tools", "numpy", "soundfile")
if pod or ana or aud:
    import numpy as np


def kata(w, s, e):
    return {"w": w, "s": s, "e": e}


@butuh("numpy")
class ChunksOf(unittest.TestCase):
    def test_akhir_kalimat_dan_jeda(self):
        words = [kata("Halo", 0, .3), kata("semua.", .35, .7), kata("Ini", .8, 1.0), kata("tes", 1.5, 1.8),
                 kata("ya?", 1.85, 2.0), kata("Oke!", 2.05, 2.3)]
        self.assertEqual(pod.chunks_of(words), [[0, 1], [2], [3, 4], [5]])

    def test_panjang_maksimal(self):
        words = [kata(f"k{i}", i, i + 0.9) for i in range(6)]
        self.assertEqual(pod.chunks_of(words, maxlen=3.0), [[0, 1, 2], [3, 4, 5]])

    def test_kosong(self):
        self.assertEqual(pod.chunks_of([]), [])


@butuh("numpy")
class SrgbLab(unittest.TestCase):
    def test_warna_acuan(self):
        lab = ana.srgb_lab(np.array([[255, 255, 255], [0, 0, 0], [255, 0, 0]], dtype=float))
        np.testing.assert_allclose(lab[0], [100, 0, 0], atol=0.1)
        np.testing.assert_allclose(lab[1], [0, 0, 0], atol=1e-9)
        np.testing.assert_allclose(lab[2], [53.24, 80.09, 67.20], atol=0.5)

    def test_bentuk_gambar(self):
        self.assertEqual(ana.srgb_lab(np.zeros((2, 3, 3))).shape, (2, 3, 3))


@butuh("numpy", "soundfile")
class F0(unittest.TestCase):
    SR = 16000

    def test_nada_200hz(self):
        t = np.arange(2048) / self.SR
        self.assertAlmostEqual(aud._f0(0.5 * np.sin(2 * np.pi * 200 * t), self.SR), 200.0, delta=2)

    def test_tidak_bersuara(self):
        self.assertIsNone(aud._f0(np.zeros(2048), self.SR))
        self.assertIsNone(aud._f0(0.5 * np.random.default_rng(0).standard_normal(2048), self.SR))
        self.assertIsNone(aud._f0(0.5 * np.ones(200), self.SR))  # frame terlalu pendek untuk 60 Hz


if __name__ == "__main__":
    unittest.main()
