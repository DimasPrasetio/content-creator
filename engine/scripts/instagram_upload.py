"""Pembantu unggah Instagram Reels untuk `npm run instagram` (dipanggil oleh scripts/instagram.mjs, bukan langsung).

Memakai pustaka instagrapi (subzeroid, MIT, dipatok di setup): klien API privat aplikasi Instagram, TIDAK RESMI
(bisa rusak bila Instagram mengubah API; akun bisa diminta verifikasi atau dibatasi). Login TIDAK pernah memakai sandi:
pengguna mengekspor cookies.txt (format Netscape) dari browser yang sedang login ke instagram.com, skrip ini mengambil
sesinya lalu menyimpan pengaturan klien per brand (folder lokal, di luar repo & workspace, izin 600). Nilai cookie/sesi
tidak pernah dicetak.

  login   --dir <folder akun brand> --cookies <cookies.txt>
  cek     --dir <folder akun brand>                (sesi masih berlaku? baca saja, tanpa unggah)
  upload  <job.json>                               (dibuat instagram.mjs; hasil: baris "HASIL {json}")
  selfcheck                                        (tanpa jaringan: pustaka & fungsi yang dipakai masih ada)
"""
from __future__ import annotations

import argparse
import datetime as dt
import inspect
import json
import logging
import os
import sys
import time
from pathlib import Path

SESI = "sesi.json"
AKUN = "akun.json"
WANTED = ("sessionid", "ds_user_id", "csrftoken", "mid", "ig_did", "rur", "datr")


def say(msg: str) -> None:
    print(msg, flush=True)


def result(**kw) -> None:
    print("HASIL " + json.dumps(kw, ensure_ascii=False), flush=True)


def quiet() -> None:
    # instagrapi/urllib3 mencetak URL & header (bisa memuat token): bungkam semua log pustaka
    logging.basicConfig(level=logging.CRITICAL)
    for n in ("instagrapi", "public_request", "private_request", "urllib3", "requests"):
        logging.getLogger(n).setLevel(logging.CRITICAL)


def netscape_cookies(path: Path) -> dict:
    out: dict = {}
    for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        if line.startswith("#HttpOnly_"):
            line = line[len("#HttpOnly_"):]
        elif not line.strip() or line.startswith("#"):
            continue
        f = [x.strip() for x in line.split("\t")]
        if len(f) < 7 or "instagram.com" not in f[0]:
            continue
        exp = None
        try:
            exp = int(float(f[4])) or None
        except ValueError:
            pass
        out[f[5]] = {"value": f[6], "expires": exp}
    return out


def client():
    from instagrapi import Client

    cl = Client()
    cl.delay_range = [1, 3]  # jeda acak antarpermintaan, seperti manusia
    return cl


def write_private(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    os.chmod(path.parent, 0o700)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(text)
    os.chmod(path, 0o600)  # file lama (mis. 0644) ikut dikunci; os.open hanya memberi mode saat membuat


def classify(e: Exception) -> str:
    n = type(e).__name__
    if n in ("LoginRequired", "ReloginAttemptExceeded", "UserNotFound", "BadPassword") or "login_required" in str(e):
        return "login"
    if "Challenge" in n or "Checkpoint" in n or "challenge" in str(e).lower() or "checkpoint" in str(e).lower():
        return "tantangan"
    if n in ("PleaseWaitFewMinutes", "RateLimitError", "FeedbackRequired", "SentryBlock") or "wait a few minutes" in str(e).lower():
        return "dibatasi"
    if n in ("ClipNotUpload", "ClipConfigureError", "ClipConfigureStoryError", "VideoNotUpload"):
        return "unggah"
    return "lain"


def short(e: Exception) -> str:
    # pesan pustaka kadang memuat potongan respons; ambil baris pertama, buang yang mirip token
    msg = (str(e).splitlines() or [""])[0][:200]
    return f"{type(e).__name__}: {msg}" if msg and "sessionid" not in msg.lower() else type(e).__name__


def session_ok(cl) -> dict:
    """Panggilan baca saja untuk memastikan sesi hidup; mengembalikan info akun."""
    acc = cl.account_info()
    return {"akun": f"@{acc.username}", "userId": str(acc.pk), "profesional": bool(getattr(acc, "is_business", False))}


def save_account(acc_dir: Path, cl, info: dict, sesi_berakhir: str | None) -> dict:
    write_private(acc_dir / SESI, json.dumps(cl.get_settings(), indent=2))
    rec = {
        "akun": info["akun"],
        "userId": info["userId"],
        "loginAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "sesiBerakhir": sesi_berakhir,
        "cara": "cookies",
    }
    (acc_dir / AKUN).write_text(json.dumps(rec, indent=2, ensure_ascii=False) + "\n")
    return rec


def cmd_login(a) -> int:
    acc = Path(a.dir)
    ck = netscape_cookies(Path(a.cookies).expanduser())
    sid = ck.get("sessionid", {}).get("value")
    if not sid:
        say("File cookies tidak berisi sesi login instagram.com (sessionid). Ekspor ulang dari browser yang sedang login.")
        result(ok=False, alasan="cookies")
        return 2
    exp = ck["sessionid"].get("expires")
    if exp and exp < time.time():
        say("Sesi di file cookies sudah kedaluwarsa. Login ulang di browser, lalu ekspor lagi.")
        result(ok=False, alasan="cookies")
        return 2
    cl = client()
    try:
        cl.login_by_sessionid(sid)
        # cookie web lain (csrftoken, mid, ...) ikut disimpan supaya permintaan berikutnya konsisten
        for k in WANTED:
            v = ck.get(k, {}).get("value")
            if v and k != "sessionid":
                cl.private.cookies.set(k, v, domain=".instagram.com")
        info = session_ok(cl)
    except Exception as e:  # noqa: BLE001
        why = classify(e)
        say(f"Login Instagram gagal ({why}): {short(e)}")
        result(ok=False, alasan=why, pesan=short(e))
        return 3
    berakhir = dt.datetime.fromtimestamp(exp, dt.timezone.utc).isoformat(timespec="seconds") if exp else None
    rec = save_account(acc, cl, info, berakhir)
    result(ok=True, **rec, profesional=info["profesional"])
    return 0


def load(acc_dir: Path):
    p = acc_dir / SESI
    if not p.exists():
        raise FileNotFoundError("belum login")
    cl = client()
    cl.load_settings(p)
    return cl


def cmd_cek(a) -> int:
    acc = Path(a.dir)
    try:
        cl = load(acc)
        info = session_ok(cl)
    except FileNotFoundError:
        result(ok=False, alasan="login", pesan="belum login")
        return 2
    except Exception as e:  # noqa: BLE001
        result(ok=False, alasan=classify(e), pesan=short(e))
        return 3
    write_private(acc / SESI, json.dumps(cl.get_settings(), indent=2))  # simpan cookie yang diperbarui server
    result(ok=True, **info)
    return 0


def cmd_upload(job_path: str) -> int:
    job = json.loads(Path(job_path).read_text())
    acc = Path(job["dir"])
    try:
        cl = load(acc)
        info = session_ok(cl)
    except FileNotFoundError:
        result(ok=False, alasan="login", pesan="belum login")
        return 2
    except Exception as e:  # noqa: BLE001
        result(ok=False, alasan=classify(e), pesan=short(e))
        return 3
    want = (job.get("akunDiharapkan") or "").lower()
    if want and info["akun"].lower() != want:
        result(ok=False, alasan="akun", pesan=f"login sebagai {info['akun']}, profil brand mengharapkan {job['akunDiharapkan']}")
        return 4
    if job.get("latihan"):
        say(f"  sesi berlaku ({info['akun']}); latihan: video TIDAK diunggah")
        result(ok=True, latihan=True, **info)
        return 0
    say(f"  mengunggah Reels ke {info['akun']} (bisa 1-3 menit) ...")
    t0 = time.time()
    try:
        kw = dict(thumbnail=Path(job["cover"]), show_preview_in_feed=bool(job.get("feed", True)))
        media = cl.clip_upload(Path(job["video"]), job["caption"], **kw)
    except Exception as e:  # noqa: BLE001
        result(ok=False, alasan=classify(e), pesan=short(e), akun=info["akun"])
        return 5
    finally:
        try:
            write_private(acc / SESI, json.dumps(cl.get_settings(), indent=2))
        except Exception:  # noqa: BLE001
            pass
    code = getattr(media, "code", None)
    result(
        ok=True,
        akun=info["akun"],
        mediaId=str(getattr(media, "pk", "") or ""),
        kode=code,
        url=f"https://www.instagram.com/reel/{code}/" if code else None,
        detik=round(time.time() - t0),
    )
    return 0


def cmd_selfcheck() -> int:
    from instagrapi import Client
    import instagrapi.mixins.clip as clip

    sig = inspect.signature(Client.clip_upload).parameters
    need = ["thumbnail", "show_preview_in_feed"]
    miss = [n for n in need if n not in sig]
    miss += [n for n in ("login_by_sessionid", "account_info", "get_settings", "load_settings") if not hasattr(Client, n)]
    if not hasattr(clip, "analyze_video"):
        miss.append("mixins.clip.analyze_video")
    if miss:
        say("instagrapi berubah, titik sambung hilang: " + ", ".join(miss))
        return 1
    say("instagrapi OK")
    return 0


def main() -> int:
    quiet()
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    lg = sub.add_parser("login")
    lg.add_argument("--dir", required=True)
    lg.add_argument("--cookies", required=True)
    ck = sub.add_parser("cek")
    ck.add_argument("--dir", required=True)
    up = sub.add_parser("upload")
    up.add_argument("job")
    sub.add_parser("selfcheck")
    a = ap.parse_args()
    if a.cmd == "login":
        return cmd_login(a)
    if a.cmd == "cek":
        return cmd_cek(a)
    if a.cmd == "upload":
        return cmd_upload(a.job)
    return cmd_selfcheck()


if __name__ == "__main__":
    sys.exit(main())
