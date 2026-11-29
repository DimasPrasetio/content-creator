"""Pembantu unggah TikTok untuk `npm run tiktok` (dipanggil oleh scripts/tiktok.mjs, bukan langsung).

Memakai pustaka tiktok-uploader (wkaisertexas, MIT, dipatok di setup) dengan browser Playwright ber-profil tetap per
brand: login dilakukan PENGGUNA SENDIRI di jendela browser, cookie tersimpan di profil itu (folder lokal, di luar repo
dan workspace). Skrip ini tidak pernah mencetak nilai cookie.

  login   --dir <folder akun brand> [--cookies <cookies.txt>] [--timeout 600]
  upload  <job.json>       (dibuat tiktok.mjs; hasil: baris "HASIL {json}")
  selfcheck                (tanpa jaringan: pustaka & titik sambung yang dipakai masih ada)

Modul: tiktok_unggah/ (dasar = profil browser, sesi = login & cookie, formulir = caption/sampul/label AI/popup,
jadwal = pemilih jadwal). Berkas ini menyambungkannya ke pustaka + perintah upload/selfcheck.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import os
import sys
from pathlib import Path

from tiktok_unggah.dasar import MAIN, headless_default, open_profile, result, say
from tiktok_unggah.sesi import account_name, cmd_login, has_session, install_mock, netscape_cookies
from tiktok_unggah.formulir import CAPTCHA_STOP, CaptchaPerlu, Latihan, SampulGagal, captcha_visible, check_captcha, dismiss_popups, set_ai_label, set_cover, set_description, set_interactivity
from tiktok_unggah.jadwal import JadwalGagal, SCHED_DIAG, SCHED_RADIO, set_schedule_factory


def patch_library(page, job: dict, state: dict, headless: bool = True):
    """Sambungkan tiktok-uploader ke browser ber-profil kita, bungkam cetakan cookie, sisipkan label AI & latihan."""
    import tiktok_uploader.auth as tauth
    import tiktok_uploader.upload as tup

    tauth.print = lambda *a, **k: None  # pustaka mencetak isi cookie ("DEBUG: Adding cookie") -> dibungkam
    tup.get_browser = lambda *a, **k: page
    tup._set_description = set_description
    tup._set_cover = set_cover(state)
    tup._set_interactivity = set_interactivity(state)

    # popup TikTok (cek konten otomatis, fitur baru, dsb.) muncul setelah video terunggah dan menghalangi klik:
    # tutup sebelum dan sesudah setiap langkah formulir
    def guarded(fn):
        def run(pg, *a, **k):
            check_captcha(pg, headless)
            dismiss_popups(pg)
            out = fn(pg, *a, **k)
            check_captcha(pg, headless)
            dismiss_popups(pg)
            return out

        return run

    tup._set_schedule_video = set_schedule_factory(state)
    if job.get("jadwalUTC"):  # konfirmasi untuk video terjadwal berbunyi "scheduled", bukan "uploaded"
        up = tup.config.selectors.upload
        if "scheduled" not in up.post_confirmation:
            up.post_confirmation = up.post_confirmation[:-1] + " or contains(text(), 'scheduled') or contains(text(), 'Scheduled')]"

    for name in ("_set_video", "_set_cover", "_remove_split_window", "_set_interactivity", "_set_description", "_set_visibility", "_set_schedule_video"):
        if hasattr(tup, name):
            setattr(tup, name, guarded(getattr(tup, name)))
    original_post = tup._post_video

    def post(pg):
        check_captcha(pg, headless)
        dismiss_popups(pg)
        state["form"] = True  # video terunggah ke formulir, caption/sampul/jadwal sudah diisi
        if state.get("sampul") is not True:  # pengaman kedua: tanpa sampul khusus tidak pernah sampai ke Post
            state["sampul"] = False
            state.setdefault("sampulPesan", "sampul khusus belum terpasang")
            raise SampulGagal(state["sampulPesan"])
        if job.get("labelAI"):
            say("  label konten AI ...")
            set_ai_label(pg)
            state["labelAI"] = True
        if job.get("jadwalUTC") and (not state.get("jadwalTerbaca") or not pg.locator(SCHED_RADIO).is_checked()):
            state.setdefault("jadwalGagal", "jadwal tidak terpasang di formulir")
            raise JadwalGagal(state["jadwalGagal"])  # jangan pernah tayang langsung
        if job.get("latihan"):
            shot = job.get("screenshot")
            if shot:
                pg.screenshot(path=shot, full_page=True)
            raise Latihan()
        say("  klik Post ...")
        original_post(pg)
        state["posted"] = True

    tup._post_video = post
    return tup


class Collect(logging.Handler):
    def __init__(self):
        super().__init__(logging.ERROR)
        self.msgs: list[str] = []

    def emit(self, record):
        try:
            msg = str(record.getMessage()).strip()
        except Exception:
            return
        if not msg:
            return
        if "cookie" in msg.lower():
            msg = "(pesan tentang cookie disembunyikan)"
        self.msgs.append(msg.splitlines()[0][:200])


def cmd_upload(a) -> int:
    from playwright.sync_api import sync_playwright

    job = json.loads(Path(a.job).read_text())
    acc = Path(job["dir"])
    meta = json.loads((acc / "akun.json").read_text()) if (acc / "akun.json").exists() else {}
    # bawaan: browser tersembunyi (headless); --jendela = terlihat (untuk CAPTCHA). Tanpa layar selalu tersembunyi.
    headless = True if job.get("headless") is None else bool(job["headless"])
    if not headless and headless_default():
        say("Tidak ada layar di komputer ini: memakai browser tersembunyi.")
        headless = True
    state: dict = {}
    SCHED_DIAG.clear()
    if job.get("screenshotGagal"):
        SCHED_DIAG.update(html=str(Path(job["screenshotGagal"]).with_name("tiktok-jadwal-gagal.html")), png=job["screenshotGagal"])
    col = Collect()
    logging.getLogger("tiktok_uploader").addHandler(col)
    with sync_playwright() as pw:
        ctx, browser = open_profile(pw, acc / "profil", headless=headless, browser=meta.get("browser"))
        mock = install_mock(ctx)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        try:
            page.goto(MAIN, wait_until="domcontentloaded")
            check_captcha(page, headless)
            if not has_session(ctx):
                result(ok=False, alasan="login", pesan="sesi login TikTok tidak ada/kedaluwarsa")
                return 4
            akun = account_name(page) or meta.get("akun")
            if job.get("akunDiharapkan") and akun and akun.lower() != job["akunDiharapkan"].lower():
                result(ok=False, alasan="akun", pesan=f"browser login sebagai {akun}, bukan {job['akunDiharapkan']}")
                return 4
            tup = patch_library(page, job, state, headless)
            # tiktok-uploader hanya menerima jam naif (dianggap jam lokal komputer) atau UTC naif-pytz; jam ber-tzinfo UTC
            # dari datetime standar ditolak pytz.localize ("Not naive datetime"). Kirim jam lokal tanpa tzinfo.
            sched = dt.datetime.fromisoformat(job["jadwalUTC"]).astimezone().replace(tzinfo=None) if job.get("jadwalUTC") else None
            up = tup.TikTokUploader(cookies_list=[c for c in ctx.cookies(MAIN)], browser="chromium", headless=headless)
            say(f"Mengunggah ke TikTok {akun or ''} ({'jadwal ' + job['jadwalLokal'] if sched else 'tayang sekarang'}"
                f"{', privat' if job.get('privat') else ''}{', LATIHAN tanpa klik Post' if job.get('latihan') else ''}) ...")
            failed = up.upload_videos(
                [{"path": job["video"], "description": job["caption"], **({"schedule": sched} if sched else {}),
                  **({"cover": job["cover"]} if job.get("cover") else {}),
                  **({"visibility": "only_you"} if job.get("privat") else {})}],
                comment=job.get("comment", True), stitch=job.get("stitch", True), duet=job.get("duet", True),
            )
            errs = [m for m in col.msgs if m]
            if CAPTCHA_STOP or (not state.get("posted") and captcha_visible(page)):
                result(ok=False, alasan="captcha", akun=akun, headless=headless, pesan=(CAPTCHA_STOP or ["TikTok meminta CAPTCHA"])[-1])
                try:
                    if job.get("screenshotGagal"):
                        page.screenshot(path=job["screenshotGagal"], full_page=True)
                except Exception:
                    pass
                return 5
            if job.get("latihan") and not state.get("posted"):
                # Latihan dilempar sebagai pengecualian -> dicatat pustaka sebagai gagal; itu yang diharapkan
                ok = bool(state.get("form")) and state.get("sampul") is True and (bool(state.get("labelAI")) or not job.get("labelAI"))
                if state.get("jadwalGagal"):
                    result(ok=False, alasan="jadwal", latihan=True, akun=akun, pesan=state["jadwalGagal"])
                    return 5
                result(ok=ok, latihan=True, akun=akun, jadwalTerbaca=state.get("jadwalTerbaca"), labelAI=bool(state.get("labelAI")), sampul=state.get("sampul"), sampulPesan=state.get("sampulPesan"), interaksi=state.get("interaksi"), screenshot=job.get("screenshot"),
                       pesan=None if ok else "; ".join(errs[-3:]))
                return 0 if ok else 5
            if failed or not state.get("posted"):
                if state.get("jadwalGagal"):
                    result(ok=False, alasan="jadwal", akun=akun, pesan=state["jadwalGagal"])
                elif state.get("sampul") is False:
                    result(ok=False, alasan="sampul", akun=akun, sampul=False, pesan=state.get("sampulPesan") or "sampul khusus tidak terpasang")
                elif job.get("labelAI") and state.get("form") and not state.get("labelAI"):
                    result(ok=False, alasan="labelAI", akun=akun, pesan="label konten AI tidak bisa dicentang; unggah video ini manual")
                else:
                    result(ok=False, alasan="unggah", akun=akun, pesan="; ".join(errs[-3:]) or "unggahan gagal")
                try:
                    if job.get("screenshotGagal"):
                        page.screenshot(path=job["screenshotGagal"], full_page=True)
                except Exception:
                    pass
                return 5
            extra = {"tiruan": page.evaluate("window.__posted || null")} if mock else {}
            result(ok=True, akun=akun, jadwalTerbaca=state.get("jadwalTerbaca"), labelAI=bool(state.get("labelAI")), sampul=state.get("sampul"), sampulPesan=state.get("sampulPesan"), interaksi=state.get("interaksi"), browser=browser, **extra)
            return 0
        except Exception as e:
            msg = (str(e).strip().splitlines() or [type(e).__name__])[0][:200]
            alasan = "login" if "InsufficientAuth" in type(e).__name__ or "Authentication failed" in msg else "unggah"
            if isinstance(e, CaptchaPerlu) or CAPTCHA_STOP or captcha_visible(page):
                alasan = "captcha"
            result(ok=False, alasan=alasan, headless=headless, pesan=msg)
            try:
                if job.get("screenshotGagal"):
                    page.screenshot(path=job["screenshotGagal"], full_page=True)
            except Exception:
                pass
            return 5
        finally:
            try:
                ctx.close()
            except Exception:
                pass


def cmd_selfcheck(_a) -> int:
    import importlib.metadata as md

    import tiktok_uploader.auth as tauth
    import tiktok_uploader.upload as tup
    from tiktok_uploader import config

    need = ["get_browser", "_post_video", "_set_description", "complete_upload_form", "TikTokUploader", "_set_cover", "_set_schedule_video", "_set_visibility"]
    miss = [n for n in need if not hasattr(tup, n)]
    if not hasattr(tauth, "AuthBackend"):
        miss.append("auth.AuthBackend")
    # cookie tidak tercetak setelah dibungkam
    import contextlib
    import io

    buf = io.StringIO()
    tauth.print = lambda *x, **k: None
    with contextlib.redirect_stdout(buf):
        tauth.print("DEBUG: Adding cookie: {'value': 'rahasia'}")
    leak = "rahasia" in buf.getvalue()
    tmp = Path(os.environ.get("TMPDIR", "/tmp")) / "cc-tiktok-selfcheck.txt"
    tmp.write_text("# Netscape HTTP Cookie File\n.tiktok.com\tTRUE\t/\tTRUE\t4102444800\tsessionid\tx\n#HttpOnly_.tiktok.com\tTRUE\t/\tTRUE\t0\ttt\ty\n.example.com\tTRUE\t/\tFALSE\t0\ta\tb\n")
    parsed = netscape_cookies(tmp)
    tmp.unlink()
    ok = not miss and not leak and [c["name"] for c in parsed] == ["sessionid", "tt"] and "upload" in str(config.paths.upload) and bool(config.selectors.upload.description) and bool(config.selectors.upload.mention_box)
    result(ok=ok, versi=md.version("tiktok-uploader"), hilang=miss, bocorCookie=leak, cookieTerbaca=len(parsed))
    return 0 if ok else 6


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    lg = sub.add_parser("login")
    lg.add_argument("--dir", required=True)
    lg.add_argument("--cookies")
    lg.add_argument("--timeout", type=int, default=600)
    upl = sub.add_parser("upload")
    upl.add_argument("job")
    sub.add_parser("selfcheck")
    a = ap.parse_args()
    return {"login": cmd_login, "upload": cmd_upload, "selfcheck": cmd_selfcheck}[a.cmd](a)


if __name__ == "__main__":
    sys.exit(main())
