"""Instagram (instagram_upload): cookies.txt, penggolongan galat, pesan aman, file sesi privat."""
import os
import stat
import tempfile
import unittest
from pathlib import Path

import bantu  # noqa: F401
import instagram_upload as ig


def galat(nama: str, pesan: str = "") -> Exception:
    """Galat tiruan dengan nama kelas pustaka instagrapi (penggolongan memakai nama kelas, bukan impor)."""
    return type(nama, (Exception,), {})(pesan)


class NetscapeCookies(unittest.TestCase):
    def test_hanya_instagram(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "cookies.txt"
            p.write_text("\n".join([
                "# Netscape HTTP Cookie File",
                "#HttpOnly_.instagram.com\tTRUE\t/\tTRUE\t1893456000\tsessionid\tNILAI-UJI",
                ".instagram.com\tTRUE\t/\tTRUE\t0\tcsrftoken\tCSRF-UJI",
                ".instagram.com\tTRUE\t/\tTRUE\tx\tmid\tMID-UJI",
                ".tiktok.com\tTRUE\t/\tTRUE\t1893456000\tsessionid\tBUKAN",
                ".instagram.com\tTRUE\t/",
            ]), encoding="utf-8")
            got = ig.netscape_cookies(p)
        self.assertEqual(got, {"sessionid": {"value": "NILAI-UJI", "expires": 1893456000},
                               "csrftoken": {"value": "CSRF-UJI", "expires": None},
                               "mid": {"value": "MID-UJI", "expires": None}})


class Classify(unittest.TestCase):
    def test_golongan(self):
        kasus = {
            "login": [galat("LoginRequired"), galat("BadPassword"), galat("ClientError", "login_required")],
            "tantangan": [galat("ChallengeRequired"), galat("CheckpointRequired"), galat("ClientError", "Challenge required")],
            "dibatasi": [galat("PleaseWaitFewMinutes"), galat("FeedbackRequired"), galat("ClientError", "Please wait a few minutes")],
            "unggah": [galat("ClipNotUpload"), galat("VideoNotUpload")],
            "lain": [galat("ValueError", "ukuran salah"), galat("KeyError")],
        }
        for want, es in kasus.items():
            for e in es:
                self.assertEqual(ig.classify(e), want, f"{type(e).__name__}({e})")


class Short(unittest.TestCase):
    def test_baris_pertama_dipotong(self):
        e = galat("ClientError", "x" * 300 + "\nbaris kedua")
        self.assertEqual(ig.short(e), "ClientError: " + "x" * 200)

    def test_mirip_sesi_disembunyikan(self):
        self.assertEqual(ig.short(galat("ClientError", "cookie sessionid=NILAI-UJI ditolak")), "ClientError")

    def test_pesan_kosong_hanya_nama(self):
        self.assertEqual(ig.short(galat("ValueError")), "ValueError")


class WritePrivate(unittest.TestCase):
    def test_folder_700_file_600(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "akun" / "brand" / "sesi.json"
            ig.write_private(p, "{}")
            self.assertEqual(p.read_text(), "{}")
            self.assertEqual(stat.S_IMODE(p.parent.stat().st_mode), 0o700)
            self.assertEqual(stat.S_IMODE(p.stat().st_mode), 0o600)

    def test_file_lama_ikut_dikunci(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "sesi.json"
            p.write_text("lama-dan-lebih-panjang")
            os.chmod(p, 0o644)
            ig.write_private(p, "baru")
            self.assertEqual(p.read_text(), "baru")
            self.assertEqual(stat.S_IMODE(p.stat().st_mode), 0o600)


if __name__ == "__main__":
    unittest.main()
