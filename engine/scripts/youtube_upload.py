"""Pembantu unggah YouTube (Shorts & video biasa) untuk `npm run youtube` (dipanggil oleh scripts/youtube.mjs, bukan langsung).

Memakai YouTube Data API v3 RESMI (google-api-python-client + google-auth-oauthlib, dipatok di setup). Login lewat OAuth
"Desktop app" milik pengguna sendiri: pengguna membuat proyek Google Cloud, mengaktifkan YouTube Data API v3, membuat
OAuth client ID jenis Desktop, lalu mengunduh client_secret.json. Login dilakukan pengguna sendiri di browser (pilih akun
& kanal YouTube brand itu). Token disimpan per brand (folder lokal di luar repo & workspace, izin 600) dan tidak pernah
dicetak.

  login   --dir <folder akun brand> --klien <client_secret.json>   (buka browser; pengguna login & mengizinkan)
  cek     --dir <folder akun brand>                                  (token masih berlaku? baca saja, tanpa unggah)
  upload  <job.json>                                                 (dibuat youtube.mjs; hasil: baris "HASIL {json}")
  selfcheck                                                          (tanpa jaringan: pustaka & skema API yang dipakai ada)
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import os
import random
import sys
import time
from pathlib import Path

TOKEN = "token.json"
AKUN = "akun.json"
# unggah + thumbnail (youtube.upload) dan baca nama kanal (youtube.readonly); tidak meminta hak hapus/ubah video lain
SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"]
CHUNK = 8 * 1024 * 1024
RETRY_STATUS = (500, 502, 503, 504)


def say(msg: str) -> None:
    print(msg, flush=True)


def result(**kw) -> None:
    print("HASIL " + json.dumps(kw, ensure_ascii=False), flush=True)


def quiet() -> None:
    # pustaka Google bisa mencatat URL/permintaan (kadang memuat token): bungkam semua lognya
    logging.basicConfig(level=logging.CRITICAL)
    for n in ("googleapiclient", "googleapiclient.discovery", "googleapiclient.discovery_cache", "google_auth_oauthlib", "google.auth", "urllib3", "requests_oauthlib", "oauthlib"):
        logging.getLogger(n).setLevel(logging.CRITICAL)


def write_private(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    os.chmod(path.parent, 0o700)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(text)
    os.chmod(path, 0o600)


def http_reason(e) -> tuple[int | None, str]:
    status = getattr(getattr(e, "resp", None), "status", None)
    reason = ""
    try:
        body = json.loads(e.content.decode("utf-8"))
        errs = body.get("error", {}).get("errors") or []
        reason = (errs[0].get("reason") if errs else "") or body.get("error", {}).get("status", "")
    except Exception:  # noqa: BLE001
        pass
    return (int(status) if status else None), reason or ""


def classify(e: Exception) -> str:
    n = type(e).__name__
    if n == "RefreshError" or "invalid_grant" in str(e):
        return "login"  # token dicabut / kedaluwarsa (aplikasi OAuth status Testing: 7 hari)
    if n == "HttpError":
        status, reason = http_reason(e)
        if status == 401 or reason in ("authError", "unauthorized"):
            return "login"
        if reason in ("quotaExceeded", "rateLimitExceeded", "userRateLimitExceeded", "dailyLimitExceeded"):
            return "kuota"
        if reason == "uploadLimitExceeded":
            return "batas-unggah"
        if reason in ("youtubeSignupRequired", "channelNotFound"):
            return "kanal"
        if reason in ("forbidden", "insufficientPermissions", "accessNotConfigured"):
            return "izin"
        if status == 400:
            return "data"
        if status and status >= 500:
            return "server"
    if n in ("ConnectionError", "TimeoutError", "ServerNotFoundError", "SSLError") or "timed out" in str(e).lower():
        return "jaringan"
    return "lain"


def short(e: Exception) -> str:
    if type(e).__name__ == "HttpError":
        status, reason = http_reason(e)
        detail = ""
        try:
            detail = json.loads(e.content.decode("utf-8")).get("error", {}).get("message", "")
        except Exception:  # noqa: BLE001
            pass
        return f"HTTP {status} {reason}: {detail[:200]}".strip()
    msg = (str(e).splitlines() or [type(e).__name__])[0][:200]
    low = msg.lower()
    if any(k in low for k in ("token", "secret", "bearer", "ya29.")):
        return type(e).__name__
    return f"{type(e).__name__}: {msg}" if msg else type(e).__name__


def load_creds(acc_dir: Path):
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials

    p = acc_dir / TOKEN
    if not p.exists():
        raise FileNotFoundError("belum login")
    creds = Credentials.from_authorized_user_file(str(p), SCOPES)
    if not creds.valid:
        if creds.refresh_token:
            creds.refresh(Request())
        else:
            raise FileNotFoundError("token tidak bisa diperbarui (tanpa refresh token): login ulang")
    write_private(p, creds.to_json())  # simpan token akses yang baru diperbarui
    return creds


def service(creds):
    from googleapiclient.discovery import build

    return build("youtube", "v3", credentials=creds, cache_discovery=False, static_discovery=True)


def channel_info(yt) -> dict:
    r = yt.channels().list(part="snippet", mine=True).execute()
    items = r.get("items") or []
    if not items:
        raise LookupError("akun Google ini belum punya kanal YouTube")
    ch = items[0]
    sn = ch.get("snippet", {})
    handle = sn.get("customUrl") or ""
    if handle and not handle.startswith("@"):
        handle = "@" + handle
    return {"akun": handle or sn.get("title") or ch["id"], "kanal": sn.get("title"), "channelId": ch["id"]}


def cmd_login(a) -> int:
    from google_auth_oauthlib.flow import InstalledAppFlow

    acc = Path(a.dir)
    try:
        flow = InstalledAppFlow.from_client_secrets_file(str(Path(a.klien).expanduser()), SCOPES)
    except Exception as e:  # noqa: BLE001
        say(f"client_secret.json tidak bisa dibaca sebagai OAuth client jenis Desktop app: {short(e)}")
        result(ok=False, alasan="klien", pesan=short(e))
        return 2
    say("Browser dibuka: login dengan akun Google pemilik kanal YouTube brand ini, pilih kanalnya, lalu izinkan.")
    say("(Bila browser tidak terbuka, salin alamat yang tampil di bawah ke browser.)")
    try:
        creds = flow.run_local_server(
            port=0,
            open_browser=True,
            prompt="consent",
            access_type="offline",
            authorization_prompt_message="Alamat izin: {url}",
            success_message="Login YouTube berhasil. Jendela ini boleh ditutup dan kembali ke terminal.",
            timeout_seconds=600,
        )
    except Exception as e:  # noqa: BLE001
        say(f"Login YouTube tidak selesai: {short(e)}")
        result(ok=False, alasan="dibatalkan", pesan=short(e))
        return 3
    if not creds.refresh_token:
        result(ok=False, alasan="refresh", pesan="Google tidak memberi refresh token; cabut akses aplikasi di myaccount.google.com/permissions lalu login ulang")
        return 3
    try:
        info = channel_info(service(creds))
    except Exception as e:  # noqa: BLE001
        why = "kanal" if isinstance(e, LookupError) else classify(e)
        result(ok=False, alasan=why, pesan=short(e))
        return 4
    write_private(acc / TOKEN, creds.to_json())
    rec = {**info, "loginAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "cara": "oauth"}
    (acc / AKUN).write_text(json.dumps(rec, indent=2, ensure_ascii=False) + "\n")
    result(ok=True, **rec)
    return 0


def cmd_cek(a) -> int:
    try:
        info = channel_info(service(load_creds(Path(a.dir))))
    except FileNotFoundError as e:
        result(ok=False, alasan="login", pesan=str(e))
        return 2
    except Exception as e:  # noqa: BLE001
        result(ok=False, alasan="kanal" if isinstance(e, LookupError) else classify(e), pesan=short(e))
        return 3
    result(ok=True, **info)
    return 0


def resumable(req) -> dict:
    """Unggah bertahap dengan coba ulang (backoff) untuk galat server/jaringan sementara."""
    from googleapiclient.errors import HttpError

    resp = None
    tries = 0
    last = -1
    while resp is None:
        try:
            status, resp = req.next_chunk()
            if status:
                pct = int(status.progress() * 100)
                if pct // 20 != last // 20:
                    say(f"  terunggah {pct}%")
                last = pct
            tries = 0
        except HttpError as e:
            if getattr(e.resp, "status", None) not in RETRY_STATUS:
                raise
            tries += 1
            if tries > 8:
                raise
            time.sleep(min(60, 2 ** tries) + random.random())
        except (ConnectionError, TimeoutError, OSError):
            tries += 1
            if tries > 8:
                raise
            time.sleep(min(60, 2 ** tries) + random.random())
    return resp


def cmd_upload(job_path: str) -> int:
    from googleapiclient.http import MediaFileUpload

    job = json.loads(Path(job_path).read_text())
    acc = Path(job["dir"])
    try:
        yt = service(load_creds(acc))
        info = channel_info(yt)
    except FileNotFoundError as e:
        result(ok=False, alasan="login", pesan=str(e))
        return 2
    except Exception as e:  # noqa: BLE001
        result(ok=False, alasan="kanal" if isinstance(e, LookupError) else classify(e), pesan=short(e))
        return 3
    want = (job.get("akunDiharapkan") or "").lower()
    if want and want not in (info["akun"].lower(), info["channelId"].lower()):
        result(ok=False, alasan="akun", pesan=f"login sebagai {info['akun']}, profil brand mengharapkan {job['akunDiharapkan']}")
        return 4
    if job.get("latihan"):
        say(f"  token berlaku (kanal {info['kanal']} {info['akun']}); latihan: video TIDAK diunggah")
        result(ok=True, latihan=True, **info)
        return 0

    status = {
        "privacyStatus": "private" if job.get("publishAt") else job.get("privasi", "public"),
        "selfDeclaredMadeForKids": bool(job.get("anak", False)),
        "embeddable": True,
        "license": "youtube",
    }
    if job.get("publishAt"):
        status["publishAt"] = job["publishAt"]  # YouTube menayangkan sendiri pada waktu itu (wajib private sampai tayang)
    if job.get("labelAI") is not None:
        status["containsSyntheticMedia"] = bool(job["labelAI"])
    snippet = {
        "title": job["judul"],
        "description": job.get("deskripsi", ""),
        "categoryId": str(job.get("kategori", "27")),
    }
    if job.get("tag"):
        snippet["tags"] = job["tag"]
    if job.get("bahasa"):
        snippet["defaultLanguage"] = job["bahasa"]
        snippet["defaultAudioLanguage"] = job["bahasa"]
    body = {"snippet": snippet, "status": status}

    say(f"  mengunggah ke kanal {info['kanal']} {info['akun']} ...")
    t0 = time.time()
    try:
        media = MediaFileUpload(job["video"], mimetype="video/mp4", chunksize=CHUNK, resumable=True)
        req = yt.videos().insert(part="snippet,status", body=body, media_body=media, notifySubscribers=bool(job.get("notifikasi", True)))
        resp = resumable(req)
    except Exception as e:  # noqa: BLE001
        result(ok=False, alasan=classify(e), pesan=short(e), akun=info["akun"])
        return 5
    vid = resp.get("id")
    out = {
        "ok": True,
        "akun": info["akun"],
        "kanal": info["kanal"],
        "videoId": vid,
        "url": (f"https://youtube.com/shorts/{vid}" if job.get("short") else f"https://youtu.be/{vid}") if vid else None,
        "privasi": resp.get("status", {}).get("privacyStatus"),
        "publishAt": resp.get("status", {}).get("publishAt"),
        "detik": round(time.time() - t0),
    }
    if job.get("sampul") and vid:
        try:
            yt.thumbnails().set(videoId=vid, media_body=MediaFileUpload(job["sampul"], mimetype="image/jpeg")).execute()
            out["sampul"] = True
        except Exception as e:  # noqa: BLE001
            # thumbnail khusus butuh kanal terverifikasi (nomor HP); video tetap terunggah
            out["sampul"] = False
            out["sampulPesan"] = short(e)
    result(**out)
    return 0


def cmd_selfcheck() -> int:
    miss = []
    try:
        from google_auth_oauthlib.flow import InstalledAppFlow
        from googleapiclient.discovery import build
        from googleapiclient.http import MediaFileUpload  # noqa: F401
        from google.oauth2.credentials import Credentials  # noqa: F401

        if not hasattr(InstalledAppFlow, "run_local_server"):
            miss.append("InstalledAppFlow.run_local_server")
        yt = build("youtube", "v3", developerKey="selfcheck", cache_discovery=False, static_discovery=True)
        for res, m in (("videos", "insert"), ("thumbnails", "set"), ("channels", "list")):
            if not hasattr(getattr(yt, res)(), m):
                miss.append(f"{res}.{m}")
        props = yt._rootDesc["schemas"]["VideoStatus"]["properties"]
        miss += [f"VideoStatus.{k}" for k in ("publishAt", "privacyStatus", "selfDeclaredMadeForKids", "containsSyntheticMedia") if k not in props]
    except Exception as e:  # noqa: BLE001
        miss.append(short(e))
    if miss:
        say("pustaka YouTube berubah / belum lengkap: " + ", ".join(miss))
        return 1
    say("YouTube Data API v3 OK")
    return 0


def main() -> int:
    quiet()
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    lg = sub.add_parser("login")
    lg.add_argument("--dir", required=True)
    lg.add_argument("--klien", required=True)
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
