"""Dasar: alamat TikTok, cetak hasil, dan profil browser Playwright per brand."""
from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path


MAIN = "https://www.tiktok.com/"
LOGIN = "https://www.tiktok.com/login"
ACCOUNT_INFO = "https://www.tiktok.com/passport/web/account/info/?aid=1459"


def say(msg: str) -> None:
    print(msg, flush=True)


def result(**kw) -> None:
    print("HASIL " + json.dumps(kw, ensure_ascii=False), flush=True)


_SCRIPT = re.compile(r"<script\b[^>]*>.*?</script>", re.S | re.I)


def simpan_gagal(page, png: str | None, batas: int = 2_000_000) -> None:
    """Diagnostik saat gagal: tangkapan layar + HTML halaman (tanpa <script>: data JSON TikTok bisa memuat token sesi)
    di sebelahnya (<png>.html), supaya selector yang berubah bisa diperbaiki. Tidak pernah melempar."""
    if not png:
        return
    try:
        page.screenshot(path=png, full_page=True)
    except Exception:
        pass
    try:
        html = _SCRIPT.sub("", page.content())[:batas]
        Path(png).with_suffix(".html").write_text(html, encoding="utf-8")
    except Exception:
        pass


def headless_default() -> bool:
    # Linux tanpa layar (server/WSL tanpa X) tidak bisa membuka jendela
    return sys.platform.startswith("linux") and not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))


def open_profile(pw, profile: Path, headless: bool, browser: str | None = None):
    """Browser ber-profil tetap. Chrome asli bila terpasang (login Google lebih mulus), selain itu Chromium Playwright."""
    profile.mkdir(parents=True, exist_ok=True)
    os.chmod(profile.parent, 0o700)
    common = dict(
        headless=headless,
        locale="en-US",  # selektor tiktok-uploader memakai teks bahasa Inggris
        viewport={"width": 1280, "height": 860},
        args=["--disable-blink-features=AutomationControlled"],
        ignore_default_args=["--enable-automation"],
    )
    order = [browser] if browser else ["chrome", "chromium"]
    err = None
    for b in order:
        try:
            ch = "chrome" if b == "chrome" else None
            ctx = pw.chromium.launch_persistent_context(str(profile), channel=ch, **common)
            if headless:
                # Chrome headless baru = browser yang sama, hanya identitasnya "HeadlessChrome" -> samakan dengan Chrome biasa
                pg = ctx.pages[0] if ctx.pages else ctx.new_page()
                ua = pg.evaluate("navigator.userAgent")
                if "HeadlessChrome" in ua:
                    ctx.close()
                    ctx = pw.chromium.launch_persistent_context(str(profile), channel=ch, user_agent=ua.replace("HeadlessChrome", "Chrome"), **common)
            ctx.add_init_script("Object.defineProperty(navigator, 'webdriver', {get: () => undefined})")
            return ctx, b
        except Exception as e:  # Chrome asli tidak ada -> Chromium
            err = e
    raise RuntimeError(f"browser tidak bisa dibuka: {str(err).splitlines()[0] if err else '?'}")
