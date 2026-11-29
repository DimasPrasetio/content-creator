"""YouTube (youtube_upload): alasan HTTP, penggolongan galat, pesan aman, file token privat."""
import json
import os
import stat
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

import bantu  # noqa: F401
import youtube_upload as yt


def galat(nama: str, pesan: str = "") -> Exception:
    return type(nama, (Exception,), {})(pesan)


def http(status, reason=None, message="", status_text=None, mentah=None):
    """HttpError tiruan (googleapiclient): resp.status + content JSON."""
    e = galat("HttpError", f"<HttpError {status}>")
    body = {"error": {"message": message}}
    if reason:
        body["error"]["errors"] = [{"reason": reason}]
    if status_text:
        body["error"]["status"] = status_text
    e.resp = SimpleNamespace(status=status)
    e.content = mentah if mentah is not None else json.dumps(body).encode()
    return e


class HttpReason(unittest.TestCase):
    def test_alasan_dari_errors(self):
        self.assertEqual(yt.http_reason(http(403, "quotaExceeded")), (403, "quotaExceeded"))

    def test_cadangan_status_teks(self):
        self.assertEqual(yt.http_reason(http(401, status_text="UNAUTHENTICATED")), (401, "UNAUTHENTICATED"))

    def test_isi_rusak(self):
        self.assertEqual(yt.http_reason(http(502, mentah=b"<html>Bad Gateway</html>")), (502, ""))
        self.assertEqual(yt.http_reason(galat("OSError")), (None, ""))


class Classify(unittest.TestCase):
    def test_golongan(self):
        kasus = {
            "login": [galat("RefreshError"), galat("Error", "invalid_grant: Token has been expired"), http(401), http(403, "authError")],
            "kuota": [http(403, "quotaExceeded"), http(403, "userRateLimitExceeded"), http(429, "rateLimitExceeded")],
            "batas-unggah": [http(400, "uploadLimitExceeded")],
            "kanal": [http(403, "youtubeSignupRequired"), http(404, "channelNotFound")],
            "izin": [http(403, "forbidden"), http(403, "accessNotConfigured")],
            "data": [http(400, "invalidTitle")],
            "server": [http(500), http(503, "backendError")],
            "jaringan": [galat("ConnectionError"), galat("ServerNotFoundError"), galat("OSError", "The read operation timed out")],
            "lain": [galat("ValueError", "berkas tidak ada"), http(404, "notFound")],
        }
        for want, es in kasus.items():
            for e in es:
                self.assertEqual(yt.classify(e), want, f"{type(e).__name__}({e}) {getattr(e, 'content', b'')!r}")


class Short(unittest.TestCase):
    def test_http_ringkas(self):
        e = http(403, "quotaExceeded", message="The request cannot be completed " + "x" * 300)
        got = yt.short(e)
        self.assertTrue(got.startswith("HTTP 403 quotaExceeded: The request cannot be completed"))
        self.assertLessEqual(len(got), len("HTTP 403 quotaExceeded: ") + 200)

    def test_mirip_token_disembunyikan(self):
        for pesan in ("Bearer ya29.NILAI-UJI", "invalid client_secret", "refresh token revoked"):
            self.assertEqual(yt.short(galat("Error", pesan)), "Error", pesan)

    def test_pesan_biasa(self):
        self.assertEqual(yt.short(galat("ValueError", "judul kosong\ndetail")), "ValueError: judul kosong")
        self.assertEqual(yt.short(galat("ValueError")), "ValueError")


class WritePrivate(unittest.TestCase):
    def test_file_lama_ikut_dikunci(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "brand" / "token.json"
            p.parent.mkdir()
            p.write_text("lama")
            os.chmod(p, 0o644)
            yt.write_private(p, "{}")
            self.assertEqual(p.read_text(), "{}")
            self.assertEqual(stat.S_IMODE(p.stat().st_mode), 0o600)
            self.assertEqual(stat.S_IMODE(p.parent.stat().st_mode), 0o700)


if __name__ == "__main__":
    unittest.main()
