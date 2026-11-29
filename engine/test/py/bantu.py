"""Pembantu uji unit Python: jalur engine/scripts + lewati modul yang dependensinya tidak terpasang.

Fungsi yang diuji hanya fungsi murni (keputusan, parsing, hitungan): tanpa jaringan, browser, atau ffmpeg.
Modul yang butuh numpy/scipy/soundfile/Pillow dilewati (skip) bila Python yang dipakai tidak memilikinya; jalankan
lewat `npm run test:py`, yang memakai Python .venv engine bila ada.
"""
import importlib
import importlib.util
import sys
import unittest
from pathlib import Path

ENGINE = Path(__file__).resolve().parents[2]
SCRIPTS = ENGINE / "scripts"
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))


def ada(*mods: str) -> bool:
    return all(importlib.util.find_spec(m) is not None for m in mods)


def butuh(*mods: str):
    """Dekorator kelas uji: dilewati bila salah satu modul tidak terpasang."""
    return unittest.skipUnless(ada(*mods), f"perlu {', '.join(mods)} (pakai Python .venv engine)")


def muat(nama: str, *mods: str):
    """Impor modul engine/scripts bila dependensinya ada; selain itu None (kelas ujinya dilewati)."""
    return importlib.import_module(nama) if ada(*mods) else None
