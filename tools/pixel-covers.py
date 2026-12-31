#!/usr/bin/env python3
"""Turns covers of books and movies into pixel art for covers/ (the `cover` option of an item).

The site makes any picture in covers/ small by itself, so you do not need this. It just looks
better: crisper, with fewer colours, and only a few KB.

  pip install pillow
  python3 tools/pixel-covers.py arrival.jpg sapiens.png ...

makes covers/arrival.png, covers/sapiens.png and so on.
"""
import pathlib
import sys

from PIL import Image, ImageEnhance, ImageFilter

AREA = 48 * 72  # how many pixels a cover gets, whatever its shape (as in js/pictures.js)
COLOURS = 28

for name in sys.argv[1:]:
    cover = Image.open(name).convert("RGB")
    times = (cover.width * cover.height / AREA) ** 0.5
    size = (round(cover.width / times), round(cover.height / times))
    small = cover.resize(size, Image.Resampling.LANCZOS)
    small = small.filter(ImageFilter.UnsharpMask(radius=0.8, percent=70, threshold=2))
    small = ImageEnhance.Color(ImageEnhance.Contrast(small).enhance(1.06)).enhance(1.12)
    small = small.quantize(COLOURS, Image.Quantize.MEDIANCUT, kmeans=4, dither=Image.Dither.NONE)
    out = pathlib.Path(__file__).parent.parent / "covers" / (pathlib.Path(name).stem + ".png")
    out.parent.mkdir(exist_ok=True)
    small.save(out, optimize=True)
    print(f"covers/{out.name}  {size[0]}x{size[1]}  {out.stat().st_size} bytes")
