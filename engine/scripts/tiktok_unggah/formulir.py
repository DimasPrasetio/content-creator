"""Formulir unggah: captcha, label konten AI, caption, pengaturan interaksi, sampul, popup."""
from __future__ import annotations

import os
import re
import sys
import time
from pathlib import Path

from .dasar import say


class Latihan(Exception):
    """Mode latihan: formulir terisi, tombol Post tidak diklik."""


class LabelAIGagal(Exception):
    pass


class SampulGagal(Exception):
    """Sampul khusus (thumbnail.jpg) tidak terpasang -> unggahan dibatalkan; video tidak boleh tayang tanpa sampul."""


CAPTCHA_STOP: list[str] = []  # pustaka menelan pengecualian langkah formulir -> CAPTCHA dicatat di sini


class CaptchaPerlu(Exception):
    """TikTok meminta CAPTCHA. Tidak pernah ditembus: browser tersembunyi berhenti, browser berjendela menunggu pengguna."""

    def __init__(self, msg: str):
        super().__init__(msg)
        CAPTCHA_STOP.append(msg)


CAPTCHA_SEL = "[id*='captcha' i], [class*='captcha' i], iframe[src*='captcha' i]"
CAPTCHA_WAIT = int(os.environ.get("CC_TIKTOK_CAPTCHA_WAIT", "300"))


def captcha_visible(page) -> bool:
    try:
        loc = page.locator(CAPTCHA_SEL)
        return any(loc.nth(i).is_visible() for i in range(min(loc.count(), 10)))
    except Exception:
        return False


def check_captcha(page, headless: bool) -> None:
    """CAPTCHA muncul: tersembunyi -> berhenti (ulangi dengan --jendela); berjendela -> tunggu pengguna menyelesaikannya."""
    if not captcha_visible(page):
        return
    if headless:
        raise CaptchaPerlu("TikTok meminta CAPTCHA di browser tersembunyi")
    say(f"  TikTok meminta CAPTCHA: selesaikan sendiri di jendela browser (menunggu {CAPTCHA_WAIT // 60} menit) ...")
    end = time.time() + CAPTCHA_WAIT
    while time.time() < end:
        time.sleep(2)
        if not captcha_visible(page):
            say("  CAPTCHA selesai, lanjut")
            time.sleep(1.5)
            return
    raise CaptchaPerlu(f"CAPTCHA tidak diselesaikan dalam {CAPTCHA_WAIT // 60} menit")


def set_ai_label(page) -> None:
    """Centang 'AI-generated content' di formulir unggah TikTok web. Gagal -> LabelAIGagal (unggahan dibatalkan)."""
    try:
        for t in ("Show more", "More options", "Advanced settings"):
            loc = page.get_by_text(t, exact=True)
            if loc.count() and loc.first.is_visible():
                loc.first.click()
                time.sleep(1)
                break
        label = page.get_by_text(re.compile(r"AI-generated content", re.I)).first
        label.wait_for(state="visible", timeout=15000)
        label.scroll_into_view_if_needed()
        box = label.locator("xpath=ancestor::*[.//input[@type='checkbox'] or .//*[@role='switch']][1]")
        sw = box.locator("input[type='checkbox'], [role='switch']").first

        def on() -> bool:
            try:
                return sw.is_checked()
            except Exception:
                return (sw.get_attribute("aria-checked") or "") == "true"

        if not on():
            sw.click(force=True)
            try:  # dialog konfirmasi
                page.get_by_role("button", name=re.compile(r"^(Turn on|Confirm|OK|Got it)$", re.I)).first.click(timeout=4000)
            except Exception:
                pass
            time.sleep(0.8)
        if not on():
            raise LabelAIGagal("sakelar label AI tidak berubah")
    except LabelAIGagal:
        raise
    except Exception as e:
        raise LabelAIGagal((str(e).strip().splitlines() or [type(e).__name__])[0][:160])


def set_description(page, text: str) -> None:
    """Ketik caption baris per baris. Tagar diketik lalu diakhiri spasi (tanpa memilih saran, agar tagar tidak berubah)."""
    from tiktok_uploader import config

    box = page.locator(f"xpath={config.selectors.upload.description}").first
    box.wait_for(state="visible", timeout=config.implicit_wait * 1000)
    box.click()
    box.press("Meta+A" if sys.platform == "darwin" else "Control+A")
    box.press("Backspace")
    time.sleep(0.5)
    popup = page.locator(f"xpath={config.selectors.upload.mention_box}")
    lines = text.split("\n")
    for i, line in enumerate(lines):
        words = [w for w in line.split(" ") if w]
        for j, w in enumerate(words):
            box.press_sequentially(w, delay=40 if w.startswith(("#", "@")) else 8)
            if w.startswith(("#", "@")):
                time.sleep(0.6)
            box.press_sequentially(" " if j < len(words) - 1 or w.startswith(("#", "@")) else "")
            try:
                if popup.first.is_visible():
                    box.press("Escape")
            except Exception:
                pass
        if i < len(lines) - 1:
            box.press("Enter")
    time.sleep(0.5)


def expand_settings(page) -> None:
    """Buka 'Show more' di bagian Settings (komentar/reuse/label AI tersembunyi di sana sejak tampilan TikTok 2026)."""
    for t in ("Show more", "More options", "Advanced settings"):
        try:
            loc = page.get_by_text(t, exact=True)
            if loc.count() and loc.first.is_visible():
                loc.first.scroll_into_view_if_needed()
                loc.first.click(timeout=5000)
                time.sleep(1)
                return
        except Exception:
            continue


def _checkbox(page, text: str):
    """Kotak centang TikTok (label.Checkbox__root berisi teks) atau gaya lama (label + input saudara)."""
    new = page.locator("label[class*='Checkbox__root']").filter(has_text=re.compile(rf"^\s*{re.escape(text)}\s*$", re.I))
    if new.count():
        lab = new.first
        state = lambda: (lab.get_attribute("data-checked") or lab.get_attribute("aria-checked") or "") == "true"  # noqa: E731
        disabled = (lab.get_attribute("data-disabled") or lab.get_attribute("aria-disabled") or "") == "true"
        return lab, state, disabled
    old = page.locator(f"xpath=//label[.='{text}']/following-sibling::div/input")
    if old.count():
        inp = old.first
        return inp, inp.is_checked, inp.is_disabled()
    return None, None, False


def set_interactivity(state_out: dict):
    """Komentar & reuse (duet/stitch digabung TikTok jadi 'Reuse of content'; tidak tersedia untuk video > 60 dtk)."""

    def run(page, comment: bool = True, stitch: bool = True, duet: bool = True, *a, **k) -> None:
        expand_settings(page)
        want = {"Comment": comment}
        if page.locator("label[class*='Checkbox__root']").filter(has_text=re.compile(r"Reuse of content", re.I)).count():
            want["Reuse of content"] = duet or stitch
        else:
            want.update({"Duet": duet, "Stitch": stitch})
        done = {}
        for text, on in want.items():
            try:
                el, checked, disabled = _checkbox(page, text)
                if el is None:
                    done[text] = "tidak ada"
                    continue
                if disabled:
                    done[text] = "tidak tersedia"
                    continue
                if checked() != on:
                    el.scroll_into_view_if_needed()
                    el.click(timeout=5000)
                    time.sleep(0.5)
                done[text] = "ya" if checked() else "tidak"
            except Exception as e:
                done[text] = "gagal: " + (str(e).strip().splitlines() or [type(e).__name__])[0][:60]
        state_out["interaksi"] = done

    return run


def cover_signature(edit_btn):
    """Ciri gambar sampul di formulir (src <img> di kotak Cover, cadangan: hash tangkapan kotak itu)."""
    import hashlib

    try:
        box = edit_btn.locator("xpath=ancestor::*[.//img or .//canvas][1]")
        img = box.locator("img")
        if img.count():
            src = img.first.get_attribute("src") or ""
            if src:
                return "src:" + hashlib.sha1(src.encode()).hexdigest()
        return "shot:" + hashlib.sha1(box.first.screenshot(timeout=5000)).hexdigest()
    except Exception:
        return None


def set_cover(state_out: dict):
    """Sampul khusus lewat editor 'Edit cover': tombol Upload cover (pemilih file) -> Save -> sampul formulir harus
    berubah. Gagal -> SampulGagal (unggahan dibatalkan)."""

    def run(page, cover_path: str) -> None:
        dbg = os.environ.get("TIKTOK_DEBUG_DIR")

        def shot(tag):
            if dbg:
                try:
                    page.screenshot(path=str(Path(dbg) / f"sampul-{tag}.png"), full_page=False)
                except Exception:
                    pass

        try:
            if not cover_path or not Path(cover_path).exists():
                raise RuntimeError("file sampul tidak ada")
            btn = page.get_by_text("Edit cover", exact=True)
            if not btn.count():
                btn = page.locator("xpath=//div[contains(@class, 'edit-container')]")
            btn.first.scroll_into_view_if_needed()
            sebelum = cover_signature(btn.first)
            btn.first.click(timeout=15000)
            time.sleep(1.5)
            shot("1-editor")
            # Editor baru (2026-11): "Upload cover" = tombol di samping strip frame, membuka pemilih file.
            # input[type=file] yang tersembunyi diabaikan editor, jadi pakai file chooser dari tombol itu.
            up = page.get_by_text("Upload cover", exact=True).filter(visible=True)
            up.first.wait_for(state="visible", timeout=30000)  # editor selesai memuat frame
            time.sleep(1)
            shot("1b-editor-siap")
            try:
                with page.expect_file_chooser(timeout=8000) as fc:
                    up.first.click(timeout=5000)
                fc.value.set_files(cover_path)
                cara = "pemilih file"
            except Exception:
                inp = page.locator("input[type='file'][accept*='image']")
                inp.last.wait_for(state="attached", timeout=10000)
                inp.last.set_input_files(cover_path)
                cara = "input tersembunyi"
            if dbg:
                say(f"  [debug] sampul dipilih lewat {cara}")
            time.sleep(4)
            shot("2-setelah-pilih-file")
            save = page.get_by_role("button", name=re.compile(r"^\s*(Save|Confirm|Done)\s*$", re.I))
            for i in range(save.count()):
                b = save.nth(i)
                if b.is_visible():
                    for _ in range(30):  # tombol aktif setelah gambar diproses
                        if b.is_enabled() and (b.get_attribute("aria-disabled") or "false") != "true":
                            break
                        time.sleep(0.5)
                    shot("3-sebelum-save")
                    b.click(timeout=10000)
                    break
            else:
                raise RuntimeError("tombol Save sampul tidak ditemukan")
            for _ in range(30):  # editor tertutup = tersimpan
                if not page.get_by_text("Upload cover", exact=True).filter(visible=True).count():
                    break
                time.sleep(0.5)
            else:
                raise RuntimeError("editor sampul tidak tertutup setelah Save")
            time.sleep(1)
            shot("4-setelah-save")
            # Bukti nyata: gambar sampul di formulir harus berubah (editor tertutup saja belum tentu tersimpan).
            sesudah = None
            for _ in range(20):
                b2 = page.get_by_text("Edit cover", exact=True)
                sesudah = cover_signature(b2.first) if b2.count() else None
                if sebelum and sesudah and sesudah != sebelum:
                    break
                time.sleep(0.5)
            if dbg:
                say(f"  [debug] sampul formulir: sebelum {str(sebelum)[:60]!r} · sesudah {str(sesudah)[:60]!r}")
            if not sebelum or not sesudah:
                raise RuntimeError("gambar sampul di formulir tidak terbaca, tidak bisa memastikan sampul terpasang")
            if sesudah == sebelum:
                raise RuntimeError("sampul di formulir tidak berubah setelah Save (TikTok tetap memakai frame video)")
            state_out["sampul"] = True
        except Exception as e:
            state_out["sampul"] = False
            state_out["sampulPesan"] = (str(e).strip().splitlines() or [type(e).__name__])[0][:160]
            say(f"  sampul khusus gagal ({state_out['sampulPesan']}): unggahan DIBATALKAN")
            for name in ("Cancel", "Discard"):  # tutup editor agar formulir bisa lanjut
                try:
                    c = page.get_by_role("button", name=name, exact=True)
                    if c.count() and c.first.is_visible():
                        c.first.click(timeout=3000)
                        time.sleep(0.8)
                        break
                except Exception:
                    pass
            raise SampulGagal(state_out["sampulPesan"])

    return run


POPUP_SCOPES = "[data-floating-ui-portal], [role='dialog'], [class*='TUXModal'], [class*='modal']"
# Tombol yang MENOLAK/menutup popup info TikTok (mis. "Turn on automatic content checks?" -> Cancel, tooltip fitur baru
# -> Got it). Tidak pernah "Turn on"/"Post now"/"Discard": pengaturan akun tidak diubah dan unggahan tidak dibuang.
POPUP_BUTTONS = re.compile(r"^\s*(Got it|Cancel|Not now|Skip|Dismiss|Close|Maybe later|OK)\s*$", re.I)


def dismiss_popups(page, rounds: int = 4) -> int:
    """Tutup popup/tooltip TikTok yang menghalangi klik formulir. Mengembalikan jumlah popup yang ditutup."""
    closed = 0
    for _ in range(rounds):
        hit = False
        for loc in (
            page.locator(POPUP_SCOPES).get_by_role("button", name=POPUP_BUTTONS),
            page.get_by_role("button", name=re.compile(r"^\s*Got it\s*$", re.I)),
        ):
            try:
                n = loc.count()
            except Exception:
                n = 0
            for i in range(n):
                b = loc.nth(i)
                try:
                    if b.is_visible():
                        b.click(timeout=3000)
                        hit = True
                        closed += 1
                        time.sleep(0.7)
                        break
                except Exception:
                    continue
            if hit:
                break
        if not hit:
            break
    if closed:
        say(f"  popup TikTok ditutup ({closed})")
    return closed


# Pemilih jadwal TikTok Studio. TikTok sering mengganti tampilan ini per akun (A/B test), jadi:
#  1. tampilan dikenali dulu (combobox 2026-11 atau kolom input lama), tidak menebak dari satu selektor;
#  2. tiap tampilan dicoba sampai 2 kali (popup/tooltip TikTok kadang menutupi pemilih);
#  3. hasil akhirnya DIBACA ULANG dari formulir dan dibandingkan dengan jadwal yang diminta (bukan sekadar "sudah diklik");
#  4. gagal di langkah mana pun -> exception (video tidak pernah terposting langsung) + diagnostik HTML & tangkapan
