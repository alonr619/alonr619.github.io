#!/usr/bin/env python3
"""Makes data/campus.js: the buildings, fields, trees and lamps of the campus of UC Berkeley and
the streets around it, for js/flight/campus.js.

You only need this to change what is there. The maps are from OpenStreetMap, by way of Overture
Maps, and are fetched like this into some folder:

  pip install overturemaps numpy pyarrow shapely
  for t in building building_part land_use land segment; do
    overturemaps download --bbox=-122.275,37.860,-122.236,37.884 -f geoparquet --type=$t \\
      -o path/to/that/folder/$t.parquet
  done
  python3 tools/build-campus.py path/to/that/folder

Maps: (c) OpenStreetMap contributors, Overture Maps Foundation, under the Open Database License
(https://opendatacommons.org/licenses/odbl/). Some heights are from Microsoft ML Buildings, under
the same license. The heights below, and what a building is made of, were written down by hand.
"""
import json
import math
import pathlib
import sys

import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely import affinity
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import split, unary_union
from shapely.prepared import prep

if len(sys.argv) < 2:
    sys.exit(__doc__)
folder = pathlib.Path(sys.argv[1])
target = pathlib.Path(__file__).resolve().parent.parent / "data" / "campus.js"
random = np.random.default_rng(4)

# ---- things worth tuning ----------------------------------------------------
HERE = (37.868, -122.239)  # where you sit, as in js/flight/hills.js
KX, KY = 111320 * math.cos(math.radians(HERE[0])), 110990
PATCH = (37.8640, -122.2705, 37.8795, -122.2450)  # what is real: south, west, north, east
SMALL = 300  # square metres. Smaller buildings are left out unless they are on or near campus
STREET, PATH = 36, 27  # metres from lamp to lamp
TREES = 620

# What stands out: its height in metres, and what it is made of.
#   granite  pale stone under a roof of red tiles, with light on it
#   tiles    plaster or stone under red tiles
#   brick    red brick, also with a roof
#   concrete, glass
NAMED = {
    "Doe Memorial Library": (25, "granite"), "Wheeler Hall": (26, "granite"),
    "California Hall": (17, "granite"), "Hearst Memorial Mining Building": (22, "granite"),
    "Durant Hall": (17, "granite"), "Sproul Hall": (19, "granite"),
    "Bancroft Library": (24, "granite"), "Valley Life Sciences Building": (27, "granite"),
    "Gilman Hall": (18, "tiles"), "Hilgard Hall": (18, "tiles"), "Giannini Hall": (18, "tiles"),
    "Wellman Hall": (16, "tiles"), "Haviland Hall": (15, "tiles"), "Dwinelle Hall": (21, "tiles"),
    "Physics North & Physics South": (18, "tiles"), "North Gate Hall": (9, "brick"),
    "C V Starr East Asian Library": (18, "granite"), "Mulford Hall": (17, "tiles"), "Stephens Hall": (18, "tiles"),
    "Philosophy Hall": (17, "tiles"), "Lewis Hall": (20, "tiles"),
    "McLaughlin Hall": (17, "tiles"), "Birge Hall": (20, "tiles"), "Bowles Hall": (20, "tiles"),
    "International House": (20, "tiles"), "Faculty Club": (9, "tiles"),
    "Hearst Memorial Gymnasium": (11, "granite"), "Stern Hall": (13, "tiles"),
    "South Hall": (20, "brick"), "Senior Hall": (6, "brick"),
    "Evans Hall": (48, "concrete"), "Bauer Wurster Hall": (14, "concrete"),
    "Social Sciences Building": (34, "concrete"), "Latimer Hall": (36, "concrete"),
    "Hildebrand Hall": (16, "concrete"), "Tan Hall": (32, "concrete"),
    "Etcheverry Hall": (26, "concrete"), "Davis Hall": (25, "concrete"),
    "Cory Hall": (23, "concrete"), "Moffitt Undergraduate Library": (20, "concrete"),
    "McCone Hall": (26, "concrete"), "Hertz Hall": (13, "concrete"),
    "Morrison Hall": (10, "concrete"), "Zellerbach Hall": (27, "concrete"),
    "Martin Luther King Jr. Student Union": (19, "glass"),
    "César E. Chavez Student Center": (13, "concrete"), "Weill Hall": (27, "concrete"),
    "Koshland Hall": (26, "concrete"), "Haas Pavilion": (26, "glass"),
    "Stanley Hall": (33, "glass"), "Sutardja Dai Hall (CITRIS)": (31, "glass"),
    "Soda Hall": (24, "concrete"), "Campbell Hall": (28, "glass"), "Li Ka Shing Center": (25, "glass"),
    "The Gateway": (27, "glass"), "Grimes Engineering Center": (14, "glass"),
    "Hearst Field Annex": (6, "concrete"), "Undergraduate Academic Building": (21, "glass"),
    "Anthropology and Art Practice Building": (14, "concrete"), "The Law Building": (17, "concrete"),
    "Minor Hall": (17, "concrete"), "Minor Hall Addition": (15, "concrete"),
    "Chou Hall (North Academic Building)": (27, "glass"), "Earl F. Cheit Hall": (17, "concrete"),
    "Student Services Building": (18, "concrete"), "Gerson Bakar Faculty Building": (22, "concrete"),
}
KINDS = ["town", "granite", "tiles", "brick", "concrete", "glass"]
# js/flight/campus.js builds the stadium and the theatre itself, js/flight/hills.js the tower,
# and the stacks of the library are underground.
LEFT_OUT = {"Hearst Greek Theatre", "The Campanile (Sather Tower)", "Main Stacks", "O'Brien Breezeway"}


# ---- reading the maps -------------------------------------------------------
def metres(shape):
    """East and north of where you sit."""
    return affinity.affine_transform(shape, [KX, 0, 0, KY, -HERE[1] * KX, -HERE[0] * KY])


def read(name, *columns):
    table = pq.read_table(folder / f"{name}.parquet", columns=["geometry", "names", *columns])
    for row in table.to_pylist():
        shape = shapely.make_valid(metres(shapely.from_wkb(row["geometry"])))
        yield shape, (row["names"] or {}).get("primary"), row


south, west, north, east = PATCH
patch = metres(box(west, south, east, north))
uses = list(read("land_use", "subtype", "class"))
buildings = list(read("building", "height", "num_floors", "class", "has_parts"))
parts = list(read("building_part", "height", "num_floors", "roof_shape", "min_height"))

# The campus itself: between Hearst, Bancroft, Oxford and Piedmont, roughly.
CAMPUS = [(37.8753, -122.2660), (37.8757, -122.2560), (37.8745, -122.2530), (37.8705, -122.2515),
          (37.8690, -122.2520), (37.8679, -122.2656)]
campus = metres(Polygon([(lo, la) for la, lo in CAMPUS]))


def named(name):
    return next(shape for shape, n, _ in uses + buildings if n == name)


stadium = next(s for s, n, r in buildings if r["class"] == "stadium" and s.area > 2e4
               and s.distance(named("FTX Field").centroid) < 100)


# ---- buildings --------------------------------------------------------------
def whole(shape):
    """Pieces without holes: a building around a yard is cut in two."""
    for piece in getattr(shape, "geoms", [shape]):
        if piece.geom_type != "Polygon" or piece.area < 25:
            continue
        if piece.interiors:
            middle = Polygon(piece.interiors[0]).centroid
            cut = LineString([(middle.x, middle.y - 999), (middle.x, middle.y + 999)])
            for half in split(piece, cut).geoms:
                yield from whole(half)
        else:
            yield piece


def tall(row, name, on_campus):
    if name in NAMED:
        return NAMED[name][0]
    floors = (row["num_floors"] or 0) * (4 if on_campus else 3.3)
    return max(row["height"] or 0, floors) or (10 if on_campus else 8)


solids, roofs, missing = [], [], set(NAMED)


def corners(ring):
    """The corners in whole metres, each as the step from the one before."""
    out, last = [], (0, 0)
    for x, y in ring:
        now = (round(x), round(y))
        if now != last or not out:
            out += [now[0] - last[0], now[1] - last[1]]
            last = now
    return out


def add(shape, high, kind):
    for piece in whole(shape.simplify(1.4)):
        ring = list(orient(piece).exterior.coords)[:-1]
        solids.append([KINDS.index(kind), round(high), *corners(ring)])
        if kind in ("granite", "tiles", "brick"):
            hip(piece, high, kind)


def hip(piece, high, kind):
    """A roof that rises from the walls to a ridge, or to a flat bit in the middle."""
    levels = [(piece, 0)]
    for inside, up in ((3.5, 2.2), (7, 4.2), (10, 5.6)):
        smaller = piece.buffer(-inside, join_style="mitre").simplify(1)
        if smaller.is_empty or smaller.area < 12:
            break
        levels.append((smaller, up))
    spots, triangles = {}, []

    def spot(x, y, up):
        return spots.setdefault((round(x), round(y), round(up)), len(spots))

    for (low, up), (top, upper) in zip(levels, levels[1:] + [(None, 0)]):
        flat = low if top is None else low.difference(top)
        edge = None if top is None else top.boundary
        for t in shapely.constrained_delaunay_triangles(flat).geoms:
            three = [
                spot(x, y, upper if edge is not None and edge.distance(Point(x, y)) < 0.05 else up)
                for x, y in orient(t).exterior.coords[:3]
            ]
            if len(set(three)) == 3:
                triangles += three
    if len(levels) > 1:
        roofs.append([KINDS.index(kind), round(high), [n for s in spots for n in s], triangles])


near = unary_union([campus.buffer(60), stadium.buffer(120)])
lbl = named("Lawrence Berkeley National Laboratory")
for shape, name, row in sorted(buildings, key=lambda b: -b[0].area):
    if shape is stadium or name in LEFT_OUT or not shape.centroid.within(patch):
        continue
    if row["class"] == "stadium" and shape.area < 3000:
        continue
    on_campus = shape.centroid.within(campus)
    if shape.area < (40 if shape.centroid.within(near) else SMALL):
        continue
    missing.discard(name)
    kind = NAMED.get(name, (0, "concrete" if on_campus or row["class"] == "university" else "town"))[1]
    high = tall(row, name, on_campus)
    own = [p for p in parts if p[0].centroid.within(shape)] if row["has_parts"] else []
    if own and name not in NAMED:
        high = min([high, *(p[2]["num_floors"] * 3.6 for p in own if p[2]["num_floors"])])
    add(shape, high, kind)
    for part_, _, p in own:
        up = max(p["min_height"] or 0, (p["num_floors"] or 0) * 3.7)
        if up > high + 2 and part_.area > 60:
            add(part_, up, kind if kind != "granite" else "concrete")

# ---- lawns, fields and squares -----------------------------------------------
GROUNDS = {"grass": 0, "garden": 0, "recreation_ground": 0, "pitch": 1, "track": 2, "pedestrian": 3}
grounds = []
for shape, name, row in uses:
    if row["class"] not in GROUNDS or name == "FTX Field" or shape.area < 120:
        continue
    if not shape.centroid.within(near):
        continue
    for piece in whole(shape.simplify(1)):
        ring = list(orient(piece).exterior.coords)[:-1]
        grounds.append([GROUNDS[row["class"]], *corners(ring)])

# ---- lamps along the streets and the paths ------------------------------------
covered = prep(unary_union([s.buffer(1) for s, _, _ in buildings if s.intersects(patch)]))
STREETS = {"residential", "tertiary", "secondary", "unclassified"}
WALKS = {"footway", "pedestrian", "path", "steps", "service", "cycleway"}
lamps, cells = [], {}


def light(x, y, room, kind):
    cell = (int(x // 40), int(y // 40))
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            for a, b in cells.get((cell[0] + i, cell[1] + j), ()):
                if math.hypot(a - x, b - y) < room:
                    return
    if covered.contains(Point(x, y)):
        return
    cells.setdefault(cell, []).append((x, y))
    lamps.append((round(x), round(y), kind))


roads = [(s, r) for s, _, r in read("segment", "class") if s.intersects(patch)]
for classes, step, area, kind in ((STREETS, STREET, patch, 0), (WALKS, PATH, campus, 1)):
    for shape, row in roads:
        if row["class"] not in classes:
            continue
        for line in getattr(shape, "geoms", [shape]):
            if not isinstance(line, LineString):
                continue
            for k, s in enumerate(np.arange(step / 2, max(line.length, step * 0.6), step)):
                a, b = line.interpolate(s), line.interpolate(s + 1)
                off = (4 if k % 2 else -4) if kind == 0 else 1.5
                x, y = a.x - (b.y - a.y) * off, a.y + (b.x - a.x) * off
                if Point(x, y).within(area) and not Point(x, y).within(stadium):
                    light(x, y, step * 0.72, kind)

# ---- trees --------------------------------------------------------------------
walks = unary_union([s for s, r in roads if s.intersects(campus)]).buffer(3)
open_ = unary_union([s for s, n, r in uses if r["class"] in ("pitch", "track", "pedestrian")]
                    + [named("Memorial Glade"), walks])
taken = prep(unary_union([open_] + [s.buffer(3) for s, _, _ in buildings if s.intersects(near)]))
trees = []


def grow(x, y, size):
    if not taken.contains(Point(x, y)) and all(math.hypot(x - a, y - b) > 7 for a, b, _ in trees):
        trees.append((round(x), round(y), round(size)))


woods = []
for shape, name, row in read("land", "subtype", "class"):
    if row["class"] == "tree" and shape.within(near):
        grow(shape.x, shape.y, 11 + 6 * random.random())
    elif row["class"] == "wood" and shape.intersects(near):
        woods.append(shape.intersection(near))
woods = unary_union(woods)
x0, y0, x1, y1 = near.bounds
for much, area, size in ((0.5, woods, 19), (1, near.difference(stadium), 12)):
    for _ in range(20000):
        if len(trees) >= TREES * much:
            break
        x, y = random.uniform(x0, x1), random.uniform(y0, y1)
        if Point(x, y).within(area):
            grow(x, y, size * (0.75 + 0.5 * random.random()))


# ---- writing the file ----------------------------------------------------------
def steps(rows):
    """East, north and one more, where east and north are steps from the row before."""
    out, last = [], (0, 0)
    for x, y, more in sorted(rows, key=lambda r: (r[0] // 100, r[1])):
        out += [x - last[0], y - last[1], more]
        last = (x, y)
    return out


field = named("FTX Field").minimum_rotated_rectangle
bowl = orient(stadium.simplify(1))
theatre = named("Hearst Greek Theatre").simplify(1)
stage = unary_union([p for p, _, _ in parts if p.centroid.within(theatre)]).centroid
flat = lambda data: json.dumps(data, separators=(",", ":"))
text = f"""// Generated by tools/build-campus.py, which says what is in it. The campus of UC Berkeley.
// Maps: (c) OpenStreetMap contributors, Overture Maps Foundation and Microsoft, under the Open
// Database License (https://opendatacommons.org/licenses/odbl/).
window.CAMPUS = {{
  patch: {flat([round(n) for n in patch.bounds])}, // where the streets are real: west, south, east, north
  campus: {flat(corners(list(orient(campus).exterior.coords)[:-1]))},
  kinds: {flat(KINDS)},
  buildings: {flat(solids)},
  roofs: {flat(roofs)},
  grounds: {flat(grounds)},
  lamps: {flat(steps(lamps))},
  trees: {flat(steps(trees))},
  theatre: {flat(corners(list(orient(theatre).exterior.coords)[:-1]))},
  stage: {flat([round(n) for n in stage.coords[0]])},
  stadium: {{
    rim: {flat(corners(list(bowl.exterior.coords)[:-1]))},
    inside: {flat(corners(list(orient(Polygon(bowl.interiors[0])).exterior.coords)[:-1]))},
    field: {flat(corners(list(orient(field).exterior.coords)[:-1]))},
  }},
}};
"""
target.write_text(text)
print(f"{len(solids)} buildings, {len(roofs)} roofs, {len(grounds)} lawns and fields, "
      f"{len(lamps)} lamps, {len(trees)} trees")
if missing:
    print("not on the map:", ", ".join(sorted(missing)))
for name, data in (("buildings", solids), ("roofs", roofs), ("grounds", grounds)):
    print(f"{name}: {len(flat(data)) // 1024} KB")
print(f"{target.name}: {target.stat().st_size // 1024} KB")
