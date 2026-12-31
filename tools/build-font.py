"""Redraws letters of the two fonts that are easy to mistake for others. It also puts all
letters of Pixelify Sans on the pixel grid, so that their edges are not blurred.

    pip install fonttools brotli
    python3 tools/build-font.py

It changes the files in fonts/ where they are, and can run again and again. To change a
letter, change its drawing below.
"""

import unicodedata
from pathlib import Path

from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.scaleUpem import scale_upem

FONTS = Path(__file__).parent.parent / "fonts"
PIXEL = 100  # units. The font is 11 pixels tall, so at 22px a pixel is 2 CSS pixels
SPACE = 250  # between words
HALF = PIXEL // 2  # everything sits on halves: 1 CSS pixel at 22px

LETTERS = {
    "B": "####. #...# #...# ####. #...# #...# ####.",
    "C": ".###. #...# #.... #.... #.... #...# .###.",
    "E": "##### #.... #.... ####. #.... #.... #####",
    "F": "##### #.... #.... ####. #.... #.... #....",
    "G": ".###. #...# #.... #.### #...# #...# .###.",
    "H": "#...# #...# #...# ##### #...# #...# #...#",
    "L": "#.... #.... #.... #.... #.... #.... #####",
    "P": "####. #...# #...# #...# ####. #.... #....",
    "R": "####. #...# #...# #...# ####. #.##. #...#",
    "T": "##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..",
    "Z": "##### ....# ...#. ..#.. .#... #.... #####",
    "c": ".#### #.... #.... #.... .####",
    "e": ".###. #...# ##### #.... .####",
    "0": ".###. #...# #..## #.#.# ##..# #...# .###.",
    "1": ".#. ##. .#. .#. .#. .#. ###",
    "2": ".###. #...# ....# .###. #.... #.... #####",
    "5": "##### #.... ####. ....# ....# #...# .###.",
    "7": "##### ....# ....# ...#. ...#. ..#.. ..#..",
    "(": "..# .#. #.. #.. #.. #.. #.. .#. ..#",
    ")": "#.. .#. ..# ..# ..# ..# ..# .#. #..",
    ".": "#",
    ",": ".# #.",
    ":": "# . . #",
    "\u2026": "#.#.#",
    "\u00b7": "#",
    "-": "###",
    "+": "..#.. ..#.. ##### ..#.. ..#..",
    "'": "# #",
    "\u2019": ".# #.",
    '"': "#.# #.#",
}
# How many pixels above the line these start. The rest stand on it.
RAISED = {
    "(": -1, ")": -1, ",": -1, ":": 1, "\u00b7": 3, "-": 2, "+": 1, "'": 5, "\u2019": 5, '"': 5,
}

SMALL = {"0": ".##. #.## #..# ##.# .##."}  # Silkscreen, the small capitals
SMALL_PIXEL = 125


def cells_of(drawing, raised=0):
    rows = drawing.split()
    top = len(rows) - 1 + raised
    return {(x, top - y) for y, row in enumerate(rows) for x, c in enumerate(row) if c == "#"}


def outline(cells, pixel=PIXEL, left=HALF):
    """The outline of some pixels, as one shape without seams."""
    edges = set()
    for x, y in cells:
        corners = [(x, y), (x, y + 1), (x + 1, y + 1), (x + 1, y)]
        for a, b in zip(corners, corners[1:] + corners[:1]):
            if (b, a) in edges:
                edges.remove((b, a))  # two pixels touch here
            else:
                edges.add((a, b))
    pen = TTGlyphPen(None)
    while edges:
        a, b = edges.pop()
        loop = [a, b]
        while b != loop[0]:
            (a, b) = next(e for e in sorted(edges) if e[0] == b)
            edges.remove((a, b))
            loop.append(b)
        loop.pop()
        around = zip(loop[-1:] + loop[:-1], loop, loop[1:] + loop[:1])
        corners = [q for p, q, r in around if not (p[0] == q[0] == r[0] or p[1] == q[1] == r[1])]
        for i, (x, y) in enumerate(corners):
            point = (left + x * pixel, y * pixel)
            pen.lineTo(point) if i else pen.moveTo(point)
        pen.closePath()
    return pen.glyph()


def pixels_of(glyph, glyphs):
    """The pixels of a letter as it came, or nothing if it is not made of whole ones."""
    points = glyph.getCoordinates(glyphs)[0]
    near = lambda v: abs(v / PIXEL - round(v / PIXEL)) < 0.14
    if not all(near(x - START[0]) and near(y - START[1]) for x, y in points):
        return None
    pen = RecordingPen()
    glyph.draw(pen, glyphs)
    lines, first, last = [], None, None
    for kind, args in pen.value:
        if kind == "moveTo":
            first = last = args[0]
        elif kind == "lineTo":
            lines.append((last, args[0]))
            last = args[0]
        elif kind == "closePath":
            lines.append((last, first))

    def inside(x, y):
        turns = 0
        for (x0, y0), (x1, y1) in lines:
            if (y0 <= y) != (y1 <= y) and x0 + (y - y0) * (x1 - x0) / (y1 - y0) > x:
                turns += 1 if y1 > y0 else -1
        return turns != 0

    middle = lambda n, start: start + (n + 0.5) * PIXEL
    return {
        (x, y)
        for x in range(-2, 14)
        for y in range(-4, 12)
        if inside(middle(x, START[0]), middle(y, START[1]))
    }


def half(v):
    return round(v / HALF) * HALF


def build(file):
    global START
    font = TTFont(file)
    fresh = font["head"].unitsPerEm != 11 * PIXEL
    START = (66, -13) if fresh else (HALF, 0)  # where the first pixel of a letter begins
    if fresh:
        scale_upem(font, 11 * PIXEL)
    glyphs, widths, names = font["glyf"], font["hmtx"], font.getBestCmap()

    # The second file has no plain letters, but uses them under its accents.
    drawn = {}
    for code, name in names.items():
        letter = unicodedata.normalize("NFD", chr(code))[0]
        if letter not in LETTERS:
            continue
        if glyphs[name].isComposite():
            name = glyphs[name].components[0].glyphName
        elif chr(code) != letter:
            continue
        drawn[name] = letter

    for name in font.getGlyphOrder():
        glyph = glyphs[name]
        width = widths[name][0]
        if name in drawn:
            cells = cells_of(LETTERS[drawn[name]], RAISED.get(drawn[name], 0))
            width = (max(x for x, y in cells) + 1) * PIXEL + 3 * HALF
        elif glyph.isComposite():
            for part in glyph.components[1:]:  # accents
                box = glyphs[part.glyphName]
                part.x = half(part.x + box.xMin) - box.xMin
                part.y = half(part.y + box.yMin) - box.yMin
            widths[name] = (half(width), 0)
            continue
        elif glyph.numberOfContours > 0:
            cells = pixels_of(glyph, glyphs)
        else:
            widths[name] = (half(width), 0)
            continue
        if cells:
            glyphs[name] = outline(cells)
        elif fresh:  # smaller signs keep their shape, and only move along with the letters
            glyph.coordinates.translate((HALF - START[0], -START[1]))
        glyphs[name].recalcBounds(glyphs)
        widths[name] = (half(width), glyphs[name].xMin)

    for name in font.getGlyphOrder():
        if glyphs[name].isComposite():
            under = glyphs[name].components[0].glyphName
            glyphs[name].recalcBounds(glyphs)
            widths[name] = (widths[under][0], glyphs[name].xMin)

    widths["space"] = (SPACE, 0)
    if "GPOS" in font:
        for lookup in font["GPOS"].table.LookupList.Lookup:
            for table in lookup.SubTable:
                table = getattr(table, "ExtSubTable", table)
                if table.LookupType != 2:
                    continue
                pairs = [r.Value1 for s in getattr(table, "PairSet", []) for r in s.PairValueRecord]
                pairs += [r.Value1 for s in getattr(table, "Class1Record", []) for r in s.Class2Record]
                for value in filter(None, pairs):
                    if hasattr(value, "XAdvance"):
                        value.XAdvance = half(value.XAdvance)

    font.flavor = "woff2"
    font.save(file)
    print(f"{file.name}: drew {''.join(sorted(set(drawn.values())))}")


def build_small(file):
    font = TTFont(file)
    for letter, drawing in SMALL.items():
        name = font.getBestCmap()[ord(letter)]
        cells = cells_of(drawing)
        font["glyf"][name] = outline(cells, SMALL_PIXEL, SMALL_PIXEL)
        font["glyf"][name].recalcBounds(font["glyf"])
        wide = max(x for x, y in cells) + 3  # one more pixel on either side
        font["hmtx"][name] = (wide * SMALL_PIXEL, SMALL_PIXEL)
    font.save(file)
    print(f"{file.name}: drew {''.join(SMALL)}")


for file in sorted(FONTS.glob("pixelify-sans-*.woff2")):
    build(file)
build_small(FONTS / "silkscreen-latin-400-normal.woff2")
