"""Sesi & login: deteksi sesi, nama akun, impor cookies.txt (Netscape), perintah login."""
from __future__ import annotations

import datetime as dt
import json
import os
import time
from pathlib import Path

from .dasar import ACCOUNT_INFO, LOGIN, MAIN, open_profile, result, say


def install_mock(ctx) -> bool:
    """Selftest: semua permintaan dijawab halaman TikTok tiruan lokal (CC_TIKTOK_MOCK), tanpa jaringan."""
    mock = os.environ.get("CC_TIKTOK_MOCK")
    if not mock:
        return False
    html = Path(mock).read_text()

    def handle(route):
        url = route.request.url
        if "account/info" in url:
            route.fulfill(status=200, content_type="application/json", body='{"data": {"username": "akun_uji"}}')
        elif "tiktok.com" in url:
            route.fulfill(status=200, content_type="text/html", body=html)
        else:
            route.abort()

    ctx.route("**/*", handle)
    if os.environ.get("CC_TIKTOK_MOCK_COVER") == "gagal":  # selftest: editor sampul menolak Save
        ctx.add_init_script("window.__mockCoverFail = true")
    if os.environ.get("CC_TIKTOK_MOCK_JADWAL"):  # selftest: varian pemilih jadwal (baru|baru-macet|lama|aneh)
        ctx.add_init_script(f"window.__mockJadwal = {json.dumps(os.environ['CC_TIKTOK_MOCK_JADWAL'])}")
    if os.environ.get("CC_TIKTOK_MOCK_CAPTCHA") == "ya":  # selftest: TikTok meminta CAPTCHA setelah video dipilih
        ctx.add_init_script("window.__mockCaptcha = true")
    return True


def has_session(ctx) -> dict | None:
    for c in ctx.cookies(MAIN):
        if c.get("name") == "sessionid" and c.get("value"):
            return c
    return None


def account_name(page) -> str | None:
    """Nama akun yang sedang login (best effort; tidak wajib)."""
    try:
        # lewat fetch di halaman tiktok.com (cookie ikut, dan selftest tiruan ikut tercegat)
        if "tiktok.com" not in page.url:
            page.goto(MAIN, wait_until="domcontentloaded")
        d = (page.evaluate("async (u) => (await fetch(u, {credentials: 'include'})).json()", ACCOUNT_INFO) or {}).get("data") or {}
        name = d.get("username") or d.get("screen_name")
        return f"@{name}" if name and not str(name).startswith("@") else name
    except Exception:
        return None


def netscape_cookies(path: Path) -> list[dict]:
    out = []
    for line in path.read_text(encoding="utf-8", errors="ignore").splitlines():
        if line.startswith("#HttpOnly_"):
            line = line[len("#HttpOnly_"):]
        elif not line.strip() or line.startswith("#"):
            continue
        f = [x.strip() for x in line.split("\t")]
        if len(f) < 7 or "tiktok" not in f[0]:
            continue
        c = {"name": f[5], "value": f[6], "domain": f[0], "path": f[2] or "/", "secure": f[3].upper() == "TRUE"}
        try:
            exp = int(float(f[4]))
            if exp > 0:
                c["expires"] = exp
        except ValueError:
            pass
        out.append(c)
    return out


def write_account(acc_dir: Path, ctx, page, browser: str) -> dict:
    s = has_session(ctx)
    info = {
        "akun": account_name(page),
        "loginAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "sesiBerakhir": dt.datetime.fromtimestamp(s["expires"], dt.timezone.utc).isoformat(timespec="seconds") if s and s.get("expires", -1) > 0 else None,
        "browser": browser,
    }
    (acc_dir / "akun.json").write_text(json.dumps(info, indent=2, ensure_ascii=False) + "\n")
    return info


def cmd_login(a) -> int:
    from playwright.sync_api import sync_playwright

    acc = Path(a.dir)
    with sync_playwright() as pw:
        if a.cookies:
            ctx, browser = open_profile(pw, acc / "profil", headless=True, browser="chromium" if os.environ.get("CC_TIKTOK_MOCK") else None)
            install_mock(ctx)
            cookies = netscape_cookies(Path(a.cookies).expanduser())
            if not cookies:
                say("File cookies tidak berisi cookie tiktok.com (format Netscape cookies.txt).")
                return 2
            ctx.add_cookies(cookies)
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            page.goto(MAIN, wait_until="domcontentloaded")
            if not has_session(ctx):
                say("Cookie tidak berisi sesi login TikTok yang masih berlaku (sessionid). Ekspor ulang dari browser yang sedang login.")
                ctx.close()
                return 2
        else:
            ctx, browser = open_profile(pw, acc / "profil", headless=False)
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            if not has_session(ctx):
                page.goto(LOGIN, wait_until="domcontentloaded")
                say("Silakan login TikTok di jendela browser yang terbuka (paling mudah: kode QR dari aplikasi TikTok).")
                say("Jendela tertutup sendiri setelah login berhasil. Jangan ketik sandi di obrolan.")
                t0 = time.time()
                while not has_session(ctx):
                    if time.time() - t0 > a.timeout:
                        say(f"Batas waktu {a.timeout // 60} menit habis sebelum login selesai.")
                        ctx.close()
                        return 3
                    if not ctx.pages:
                        say("Jendela browser ditutup sebelum login selesai.")
                        return 3
                    time.sleep(2)
                time.sleep(3)  # biarkan TikTok menulis cookie lain
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
        info = write_account(acc, ctx, page, browser)
        ctx.close()
    result(ok=True, **info)
    return 0
