"""Edit film (sinema_tools.py): format waktu, tempel audio + fade, perata level antar-shot, kurva gain."""
import unittest

from bantu import butuh, muat

DEPS = ("numpy", "PIL")
st = muat("sinema_tools", *DEPS)
if st:
    import numpy as np


@butuh(*DEPS)
class Hms(unittest.TestCase):
    def test_format(self):
        self.assertEqual(st.hms(0), "0:00:00.0")
        self.assertEqual(st.hms(-3), "0:00:00.0")
        self.assertEqual(st.hms(3725.4), "1:02:05.4")

    def test_dibulatkan_sebelum_dipecah(self):
        self.assertEqual(st.hms(59.96), "0:01:00.0")  # bukan 0:00:60.0
        self.assertEqual(st.hms(3599.97), "1:00:00.0")


@butuh(*DEPS)
class Place(unittest.TestCase):
    def setUp(self):
        self.bus = np.zeros((1000, 2), np.float32)

    def test_tanpa_fade(self):
        st.place(self.bus, np.ones((100, 2), np.float32), 0, gain=0.5, fade=0)
        self.assertTrue(np.all(self.bus[:100] == 0.5) and np.all(self.bus[100:] == 0))

    def test_fade_kedua_ujung(self):
        st.place(self.bus, np.ones((200, 2), np.float32), 0, fade=0.001)  # ±48 sampel
        self.assertEqual(self.bus[0, 0], 0)
        self.assertEqual(self.bus[199, 1], 0)
        self.assertEqual(self.bus[100, 0], 1)

    def test_fade_tidak_melebihi_separuh(self):
        st.place(self.bus, np.ones((10, 2), np.float32), 0, fade=1.0)
        self.assertEqual(self.bus[0, 0], 0)
        self.assertEqual(self.bus[9, 0], 0)
        self.assertGreater(self.bus[4, 0], 0.5)

    def test_di_luar_bus(self):
        sr = st.SR
        st.place(self.bus, np.ones((100, 2), np.float32), -50 / sr, fade=0)
        self.assertEqual(int(self.bus[:, 0].sum()), 50)
        st.place(self.bus, np.ones((100, 2), np.float32), 950 / sr, fade=0)
        self.assertEqual(int(self.bus[950:, 0].sum()), 50)
        before = self.bus.copy()
        st.place(self.bus, np.ones((100, 2), np.float32), 2000 / sr, fade=0)
        np.testing.assert_array_equal(self.bus, before)


@butuh(*DEPS)
class MatchGains(unittest.TestCase):
    def test_relatif_median(self):
        g = st.match_gains([-20.0, -10.0, None, -30.0])
        self.assertAlmostEqual(g[0], 1.0)
        self.assertAlmostEqual(g[1], 10 ** (-5 / 20))  # 10 dB lebih keras -> diturunkan setengahnya
        self.assertEqual(g[2], 1.0)  # shot hening tidak diangkat
        self.assertAlmostEqual(g[3], 10 ** (5 / 20))

    def test_dibatasi_maxdb(self):
        g = st.match_gains([-40.0, 0.0], ratio=1.0, maxDb=6.0)
        self.assertAlmostEqual(g[0], 10 ** (6 / 20))
        self.assertAlmostEqual(g[1], 10 ** (-6 / 20))

    def test_semua_hening(self):
        self.assertEqual(st.match_gains([None, None]), [1.0, 1.0])


@butuh(*DEPS)
class ActiveDb(unittest.TestCase):
    def test_level(self):
        sr = st.SR
        t = np.arange(sr) / sr
        sine = np.sin(2 * np.pi * 440 * t)
        self.assertAlmostEqual(st.active_db(np.concatenate([sine, np.zeros(sr)])), -3.01, delta=0.05)
        self.assertIsNone(st.active_db(np.zeros(sr)))
        self.assertIsNone(st.active_db(np.ones(100)))  # < 50 ms


@butuh(*DEPS)
class Kurva(unittest.TestCase):
    def test_envelope(self):
        sr = st.SR
        e = st.envelope(2 * sr, [[1.0, 0.0], [0.0, 1.0]])  # urutan titik bebas
        self.assertAlmostEqual(float(e[0]), 1.0)
        self.assertAlmostEqual(float(e[sr // 2]), 0.5, places=4)
        self.assertAlmostEqual(float(e[-1]), 0.0)
        self.assertTrue(np.all(st.envelope(10, [], 0.7) == np.float32(0.7)))

    def test_window_env(self):
        sr = st.SR
        e = st.window_env(3 * sr, [{"a": 1.0, "b": 2.0, "gain": 0.25}])
        self.assertAlmostEqual(float(e[int(0.5 * sr)]), 1.0)
        self.assertAlmostEqual(float(e[int(1.5 * sr)]), 0.25)
        self.assertAlmostEqual(float(e[int(2.5 * sr)]), 1.0)
        self.assertTrue(0.25 < float(e[int(0.96 * sr)]) < 1.0)  # ramp halus sebelum jendela

    def test_norm_persentil(self):
        n = st.norm(np.arange(101))
        self.assertEqual(float(n[0]), 0.0)
        self.assertAlmostEqual(float(n[50]), 0.5)
        self.assertEqual(float(n[100]), 1.0)


if __name__ == "__main__":
    unittest.main()
