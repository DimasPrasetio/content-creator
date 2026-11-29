"""SFX & musik (sound.py): cari waktu kata isyarat, rata-rata geser, tempel suara, level aktif."""
import unittest

from bantu import butuh, muat

DEPS = ("numpy", "scipy", "soundfile")
snd = muat("sound", *DEPS)
if snd:
    import numpy as np

SCENE = {"startFrame": 30, "words": [
    {"w": "Kode", "f": 0, "e": 10},
    {"w": "jalan,", "f": 12, "e": 20},
    {"w": "laptop-nya", "f": 22, "e": 35},
    {"w": "kamu", "f": 36, "e": 44},
]}


@butuh(*DEPS)
class CueTime(unittest.TestCase):
    def test_satu_kata(self):
        self.assertAlmostEqual(snd.cue_time(SCENE, "jalan"), (30 + 12 - 3) / 30)
        self.assertAlmostEqual(snd.cue_time(SCENE, "Jalan!"), (30 + 12 - 3) / 30)  # tanda baca & huruf besar diabaikan

    def test_dua_kata_dan_akhir(self):
        self.assertAlmostEqual(snd.cue_time(SCENE, "kode jalan"), (30 + 0 - 3) / 30)
        self.assertAlmostEqual(snd.cue_time(SCENE, "kode jalan", when="end"), (30 + 20) / 30)

    def test_awalan_minimal_tiga_huruf(self):
        self.assertAlmostEqual(snd.cue_time(SCENE, "lap"), (30 + 22 - 3) / 30)  # "laptop-nya" -> "laptop"
        self.assertIsNone(snd.cue_time(SCENE, "ka"))  # 2 huruf: harus sama persis

    def test_cadangan_satu_kata(self):
        # pasangan "kamu banget" tidak ada -> kata pertama saja
        self.assertAlmostEqual(snd.cue_time(SCENE, "kamu banget"), (30 + 36 - 3) / 30)

    def test_tidak_ada(self):
        self.assertIsNone(snd.cue_time(SCENE, "server"))
        self.assertIsNone(snd.cue_time({"startFrame": 0}, "kode"))


@butuh(*DEPS)
class BoxSame(unittest.TestCase):
    def test_sama_dengan_konvolusi(self):
        x = np.random.default_rng(0).normal(size=97)
        for k in (1, 4, 5, 20):
            np.testing.assert_allclose(snd.box_same(x, k), np.convolve(x, np.ones(k) / k, mode="same"), atol=1e-12, err_msg=f"k={k}")


@butuh(*DEPS)
class Add(unittest.TestCase):
    def test_posisi_gain_dan_batas(self):
        sr = snd.SR
        buf = np.zeros(10)
        snd.add(buf, np.ones(4), 2 / sr, gain=0.5)
        np.testing.assert_array_equal(buf, [0, 0, .5, .5, .5, .5, 0, 0, 0, 0])
        snd.add(buf, np.ones(5), 8 / sr)  # terpotong di ujung buffer
        self.assertEqual(list(buf[8:]), [1, 1])
        buf = np.zeros(4)
        snd.add(buf, np.arange(1.0, 7.0), -2 / sr)  # mulai sebelum 0: awal sinyal dibuang
        np.testing.assert_array_equal(buf, [3, 4, 5, 6])
        snd.add(buf, np.ones(3), 10 / sr)  # di luar buffer: tidak ada yang berubah
        np.testing.assert_array_equal(buf, [3, 4, 5, 6])


@butuh(*DEPS)
class ActiveRms(unittest.TestCase):
    def test_hening_dan_nada(self):
        sr = snd.SR
        self.assertEqual(snd.active_rms(np.zeros(sr), 0.01), 0.0)
        t = np.arange(sr) / sr
        x = np.concatenate([np.zeros(sr), 0.5 * np.sin(2 * np.pi * 440 * t)])  # setengah hening tidak menurunkan level
        self.assertAlmostEqual(snd.active_rms(x, 0.05), 0.5 / np.sqrt(2), delta=0.01)


if __name__ == "__main__":
    unittest.main()
