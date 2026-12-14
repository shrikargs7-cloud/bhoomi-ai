"""Portable Kannada font discovery. No downloading or hidden substitution."""
import os
from pathlib import Path


def kannada_font_path():
    candidates = [os.environ.get("BHOOMI_KANNADA_FONT", ""),
                  "/usr/share/fonts/truetype/noto/NotoSansKannada-Regular.ttf",
                  "/usr/share/fonts/truetype/noto/NotoSansKannada-VariableFont_wdth,wght.ttf",
                  "/usr/share/fonts/truetype/noto/NotoSansKannada.ttf",
                  "/System/Library/Fonts/Supplemental/Kannada Sangam MN.ttc"]
    return next((p for p in candidates if p and Path(p).is_file()), None)
