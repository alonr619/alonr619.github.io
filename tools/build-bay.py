#!/usr/bin/env python3
"""Makes data/bay.js: the land, the water and the lights around Berkeley, for js/flight/hills.js.

You only need this to change the view from the hills. It wants a folder for its downloads,
about 30 MB, and fetches what is not there yet.

  pip install pillow numpy scipy
  python3 tools/build-bay.py path/to/a/folder

Heights: Terrain Tiles on AWS (https://registry.opendata.aws/terrain-tiles), which come from
the U.S. Geological Survey's 3DEP and SRTM here, public domain. Where there are towns: Natural
Earth's urban areas (https://www.naturalearthdata.com), public domain. The roads, streets,
bridges, towers and parks below were written down by hand.

Everything is measured from where you sit, in metres. The pictures are not maps but wrap
around that spot: across is the compass direction, twice as fine in the west, and down is the
distance, every row a little further than the one before. So near things have more detail.
"""
import base64
import io
import json
import math
import pathlib
import sys
import urllib.request

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

HERE = (37.8680, -122.2390)  # upper Jordan fire trail, 356 m up
WEST = 262  # the compass direction in the middle of the pictures
NEAR, FAR = 100, 110_000  # metres, the first and the last row
TOP = 1200  # metres, the highest there is
GROUND = (512, 256)  # pixels, for the heights
WATER = (1024, 640)
TOWNS = (256, 160)
KX, KY = 111_320 * math.cos(math.radians(HERE[0])), 110_990  # metres per degree

if len(sys.argv) < 2:
    sys.exit(__doc__)
folder = pathlib.Path(sys.argv[1])
folder.mkdir(parents=True, exist_ok=True)


def fetch(url, name):
    if not (folder / name).exists():
        with urllib.request.urlopen(url, timeout=60) as answer:
            (folder / name).write_bytes(answer.read())
    return folder / name


# ---- heights ----------------------------------------------------------------
def tile_at(lat, lon, zoom):
    n = 2**zoom
    return (lon + 180) / 360 * n, (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n


class Heights:
    """The part of the world between two corners, from tiles of this zoom."""

    def __init__(self, zoom, north, west, south, east):
        x0, y0 = [int(n) for n in tile_at(north, west, zoom)]
        x1, y1 = [int(n) for n in tile_at(south, east, zoom)]
        self.zoom, self.x0, self.y0 = zoom, x0, y0
        self.map = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256))
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{x}/{y}.png"
                tile = Image.open(fetch(url, f"{zoom}_{x}_{y}.png"))
                rgb = np.asarray(tile.convert("RGB"), float)
                at = np.s_[(y - y0) * 256 : (y - y0 + 1) * 256, (x - x0) * 256 : (x - x0 + 1) * 256]
                self.map[at] = rgb @ [256, 1, 1 / 256] - 32768

    def spot(self, lat, lon):
        x, y = tile_at(lat, lon, self.zoom)
        return (y - self.y0) * 256 - 0.5, (x - self.x0) * 256 - 0.5

    def at(self, lat, lon, what=None):
        """What is there, and where this map has anything to say about it."""
        y, x = self.spot(lat, lon)
        what = self.map if what is None else what
        inside = (x > 1) & (y > 1) & (x < what.shape[1] - 2) & (y < what.shape[0] - 2)
        return ndimage.map_coordinates(what, [y, x], order=1, mode="nearest"), inside


maps = [
    Heights(10, 38.25, -122.95, 37.15, -121.6),
    Heights(12, 37.96, -122.58, 37.68, -122.2),
    Heights(13, 37.94, -122.38, 37.80, -122.2),
]


def best(lat, lon, whats=None):
    out = None
    for i, m in enumerate(maps):
        found, inside = m.at(lat, lon, whats[i] if whats else None)
        out = found if out is None else np.where(inside, found, out)
    return out


# Water is what is no higher than the sea and hangs together with the bay. The salt marshes
# and the farmland inland that lie as low do not count.
def water_of(m):
    low = m.map <= (0.4 if m.zoom < 12 else 0.05)
    low = ndimage.binary_opening(low, iterations=2 if m.zoom < 12 else 1)
    parts, _ = ndimage.label(low)
    y, x = m.spot(np.array([37.835]), np.array([-122.345]))
    sea = parts == parts[int(y[0]), int(x[0])]
    if m.zoom < 12:
        y, x = m.spot(np.array([37.7]), np.array([-122.6]))
        sea |= parts == parts[int(y[0]), int(x[0])]
        rows, columns = np.indices(m.map.shape)
        lon = (columns / 256 + m.x0) / 2**m.zoom * 360 - 180
        lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * (rows / 256 + m.y0) / 2**m.zoom))))
        sea &= ~((lon > -122.02) & (lat > 37.6))  # the delta
        sea &= ~((lat > 38.115) & (lon > -122.52))  # the marshes of Sonoma and Napa
        sea = ndimage.binary_opening(sea, iterations=2)
        sea = ndimage.binary_closing(sea, iterations=4)  # salt ponds, with dikes in between
    return ndimage.gaussian_filter(sea.astype(float), 0.8)


waters = [water_of(m) for m in maps]


# ---- the pictures around us -------------------------------------------------
def around(size, sub):
    """Latitudes and longitudes of sub x sub spots in every pixel of a picture."""
    wide, high = size
    u = (np.arange(wide * sub) + 0.5) / (wide * sub) - 0.5
    v = (np.arange(high * sub) + 0.5) / sub - 0.5  # rows are at whole numbers
    turn = np.radians(WEST) + 2 * math.pi * u - 0.5 * np.sin(2 * math.pi * u)
    far = NEAR * (FAR / NEAR) ** (v / (high - 1))
    far, turn = np.meshgrid(far, turn, indexing="ij")
    return HERE[0] + far * np.cos(turn) / KY, HERE[1] + far * np.sin(turn) / KX


def blocks(a, sub):
    return a.reshape(a.shape[0] // sub, sub, a.shape[1] // sub, sub)


lat, lon = around(GROUND, 4)
fine = blocks(np.maximum(best(lat, lon), 0), 4)
mean, peak = fine.mean((1, 3)), fine.max((1, 3))
ground = mean + 0.6 * (peak - mean)  # so that far ridges keep their peaks
wet = blocks(best(lat, lon, waters), 4).mean((1, 3))
ground = np.where(wet > 0.6, 0, np.maximum(ground, 2))
middle = blocks(lat, 4).mean((1, 3))
ground *= np.clip((38.24 - middle) / 0.05, 0.1, 1)  # there is no map north of this

lat, lon = around(WATER, 2)
water = blocks(best(lat, lon, waters), 2).mean((1, 3)) > 0.5

# ---- where there are lights -------------------------------------------------
CELL = 100  # metres
X0, X1, Y0, Y1 = -52_000, 50_000, -76_000, 40_000


def cells(places):
    return [
        (((lo - HERE[1]) * KX - X0) / CELL, (Y1 - (la - HERE[0]) * KY) / CELL) for la, lo in places
    ]


towns = Image.new("F", ((X1 - X0) // CELL, (Y1 - Y0) // CELL), 0)
draw = ImageDraw.Draw(towns)
urban = fetch(
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
    "ne_10m_urban_areas.geojson",
    "urban.geojson",
)
for feature in json.loads(urban.read_text())["features"]:
    shape = feature["geometry"]
    for part in shape["coordinates"] if shape["type"] == "MultiPolygon" else [shape["coordinates"]]:
        if any(-123 < x < -121.5 and 37 < y < 38.4 for x, y in part[0]):
            draw.polygon(cells([(y, x) for x, y in part[0]]), fill=1.0)
towns = ndimage.gaussian_filter(np.asarray(towns), 2.5)

rows, columns = np.indices(towns.shape)
lat = HERE[0] + (Y1 - (rows + 0.5) * CELL) / KY
lon = HERE[1] + (X0 + (columns + 0.5) * CELL) / KX
high = ndimage.gaussian_filter(np.maximum(best(lat, lon), 0), 1)
steep = np.hypot(*np.gradient(high, CELL))
towns *= np.exp(-((steep / 0.24) ** 2)) * np.clip((420 - high) / 200, 0, 1)

# How much of the light is left in some places: parks, hills, a campus.
LESS = [
    (0.0, [(37.7712, -122.511), (37.7745, -122.4535), (37.7665, -122.453), (37.764, -122.51)]),
    (0.12, [(37.808, -122.477), (37.806, -122.448), (37.788, -122.447), (37.788, -122.485)]),
    (0.2, [(37.764, -122.46), (37.763, -122.446), (37.75, -122.446), (37.75, -122.46)]),
    (0.0, [(37.738, -122.507), (37.738, -122.487), (37.709, -122.487), (37.709, -122.503)]),
    (0.0, [(37.702, -122.46), (37.702, -122.405), (37.68, -122.4), (37.677, -122.43)]),
    (0.4, [(37.8755, -122.2655), (37.8755, -122.257), (37.869, -122.252), (37.869, -122.26),
           (37.87, -122.2655)]),
    (0.05, [(37.8752, -122.2545), (37.883, -122.246), (37.894, -122.246), (37.9, -122.225),
            (37.85, -122.21), (37.8555, -122.238), (37.8635, -122.248), (37.869, -122.252)]),
    (0.0, [(37.874, -122.323), (37.874, -122.313), (37.867, -122.311), (37.867, -122.321)]),
    (0.3, [(37.79, -122.332), (37.79, -122.298), (37.776, -122.298), (37.776, -122.328)]),
    (0.25, [(37.74, -122.25), (37.732, -122.2), (37.7, -122.19), (37.695, -122.245)]),
    (0.25, [(37.636, -122.405), (37.636, -122.36), (37.605, -122.355), (37.605, -122.385)]),
    (0.0, [(37.8115, -122.262), (37.8085, -122.249), (37.799, -122.256), (37.803, -122.265)]),
]
for left, corners in LESS:
    mask = Image.new("F", towns.shape[::-1], 1)
    ImageDraw.Draw(mask).polygon(cells(corners), fill=left)
    towns *= ndimage.gaussian_filter(np.asarray(mask), 0.7)

# And where there is more of it: (how much, how wide in metres, where).
MORE = [
    (1.1, 700, 37.7915, -122.3995), (0.6, 1100, 37.783, -122.409), (0.6, 600, 37.807, -122.268),
    (0.35, 450, 37.87, -122.268), (0.5, 600, 37.838, -122.293), (0.7, 700, 37.803, -122.32),
    (0.8, 500, 37.7965, -122.283), (0.6, 900, 37.335, -121.89), (0.8, 500, 37.945, -122.395),
    (0.8, 600, 38.028, -122.065), (0.5, 600, 37.9, -122.063), (0.5, 500, 37.8235, -122.3705),
    (0.5, 700, 37.616, -122.386), (0.4, 600, 37.712, -122.213), (0.4, 500, 37.563, -122.32),
    (0.4, 500, 37.486, -122.228), (0.5, 700, 37.37, -121.925), (0.4, 600, 37.973, -122.527),
    (0.25, 260, 37.8757, -122.2505), (0.4, 500, 38.1, -122.255), (0.35, 700, 37.751, -122.2),
]
for much, wide, la, lo in MORE:
    towns += much * np.exp(-(((lat - la) * KY) ** 2 + ((lon - lo) * KX) ** 2) / wide**2)
towns *= best(lat, lon, waters) < 0.5

lat, lon = around(TOWNS, 3)
spot = [((HERE[0] - lat) * KY + Y1) / CELL - 0.5, ((lon - HERE[1]) * KX - X0) / CELL - 0.5]
lit = blocks(ndimage.map_coordinates(towns, spot, order=1), 3).mean((1, 3))

# ---- roads ------------------------------------------------------------------
FREEWAYS = [
    # I-80 from Vallejo along the shore, over the Bay Bridge, and into San Francisco
    [(38.19, -122.15), (38.14, -122.215), (38.105, -122.23), (38.066, -122.226), (38.05, -122.23),
     (38.015, -122.27), (37.985, -122.308), (37.96, -122.325), (37.923, -122.312),
     (37.899, -122.307), (37.885, -122.3085), (37.8795, -122.308), (37.8655, -122.3035),
     (37.849, -122.2985), (37.8385, -122.295), (37.827, -122.292), (37.8255, -122.302),
     (37.8245, -122.315)],
    [(37.7895, -122.3865), (37.784, -122.393), (37.771, -122.405), (37.769, -122.407)],
    # I-580: Marin, the Richmond bridge, Oakland, Livermore
    [(37.965, -122.515), (37.955, -122.5), (37.943, -122.483), (37.943, -122.465),
     (37.937, -122.425), (37.931, -122.395), (37.925, -122.37), (37.918, -122.335),
     (37.899, -122.307)],
    [(37.827, -122.292), (37.8275, -122.266), (37.821, -122.256), (37.811, -122.248),
     (37.801, -122.229), (37.795, -122.213), (37.784, -122.18), (37.76, -122.15),
     (37.725, -122.125), (37.693, -122.075), (37.698, -122.0), (37.701, -121.928),
     (37.7, -121.8), (37.715, -121.71)],
    # I-880
    [(37.826, -122.295), (37.813, -122.301), (37.803, -122.295), (37.796, -122.277),
     (37.7915, -122.264), (37.78, -122.24), (37.772, -122.225), (37.749, -122.208),
     (37.72, -122.185), (37.695, -122.155), (37.67, -122.113), (37.635, -122.085),
     (37.59, -122.055), (37.54, -122.015), (37.495, -121.96), (37.43, -121.915),
     (37.38, -121.91), (37.345, -121.925), (37.317, -121.94), (37.26, -121.953),
     (37.225, -121.975)],
    # 980, 24, 13
    [(37.802, -122.279), (37.826, -122.267), (37.848, -122.261), (37.8445, -122.252),
     (37.8545, -122.218)],
    [(37.8625, -122.205), (37.8785, -122.18), (37.893, -122.118), (37.8955, -122.067)],
    [(37.85, -122.225), (37.827, -122.202), (37.795, -122.185)],
    # 101
    [(38.2, -122.61), (38.09, -122.556), (38.002, -122.538), (37.97, -122.521), (37.925, -122.513),
     (37.888, -122.5175), (37.869, -122.506), (37.845, -122.497), (37.8325, -122.4805)],
    [(37.807, -122.475), (37.803, -122.45), (37.8, -122.425), (37.775, -122.42), (37.769, -122.407),
     (37.756, -122.404), (37.733, -122.406), (37.709, -122.395), (37.68, -122.39),
     (37.617, -122.398), (37.59, -122.36), (37.56, -122.303), (37.52, -122.265), (37.49, -122.22),
     (37.46, -122.145), (37.418, -122.083), (37.406, -122.05), (37.385, -121.99), (37.37, -121.93),
     (37.35, -121.89), (37.339, -121.852), (37.29, -121.805), (37.22, -121.748)],
    # 280
    [(37.776, -122.393), (37.75, -122.393), (37.733, -122.406), (37.722, -122.445), (37.7, -122.47),
     (37.665, -122.462), (37.625, -122.433), (37.565, -122.39), (37.515, -122.345), (37.48, -122.3),
     (37.435, -122.245), (37.405, -122.185), (37.365, -122.135), (37.333, -122.06),
     (37.323, -121.98),
     (37.317, -121.94), (37.33, -121.89), (37.339, -121.852)],
    # 680
    [(37.339, -121.852), (37.385, -121.86), (37.43, -121.875), (37.49, -121.923), (37.53, -121.94),
     (37.59, -121.88), (37.66, -121.9), (37.7, -121.928), (37.77, -121.975), (37.82, -121.995),
     (37.855, -122.035), (37.895, -122.065), (37.96, -122.06), (38.015, -122.1), (38.045, -122.123),
     (38.07, -122.115), (38.15, -122.115), (38.21, -122.14)],
    # 92 and 84, over their bridges
    [(37.633, -122.09), (37.62, -122.145), (37.595, -122.22), (37.57, -122.26), (37.56, -122.295),
     (37.533, -122.34), (37.515, -122.345)],
    [(37.545, -122.05), (37.52, -122.095), (37.5, -122.13), (37.485, -122.15), (37.483, -122.18)],
    # 4, 85, 237, 87
    [(37.995, -122.04), (38.015, -121.95), (38.017, -121.89), (37.995, -121.8), (37.99, -121.75)],
    [(37.4, -122.07), (37.333, -122.06), (37.28, -122.01), (37.25, -121.94), (37.255, -121.86),
     (37.23, -121.76)],
    [(37.406, -122.05), (37.418, -121.97), (37.43, -121.915)],
    [(37.38, -121.93), (37.33, -121.9), (37.26, -121.86)],
]
AVENUES = [
    # Berkeley and Albany
    # University
    [(37.8722, -122.2665), (37.869, -122.292), (37.866, -122.3045), (37.864, -122.314)],
    # Shattuck
    [(37.88, -122.2692), (37.8722, -122.2685), (37.855, -122.2665), (37.848, -122.2655)],
    [(37.915, -122.31), (37.89, -122.2985), (37.869, -122.292), (37.85, -122.2868),
     (37.827, -122.279), (37.808, -122.2735)],  # San Pablo
    # Telegraph
    [(37.8688, -122.259), (37.8555, -122.2598), (37.833, -122.263), (37.808, -122.269)],
    [(37.8655, -122.254), (37.858, -122.253), (37.844, -122.2515), (37.837, -122.252)],  # College
    [(37.8585, -122.244), (37.857, -122.253), (37.855, -122.2665), (37.852, -122.2868),
     (37.85, -122.2975)],  # Ashby
    [(37.8665, -122.25), (37.8645, -122.268), (37.861, -122.29)],  # Dwight
    [(37.875, -122.26), (37.874, -122.2685), (37.871, -122.291)],  # Hearst
    [(37.8811, -122.2841), (37.8549, -122.279), (37.844, -122.277)],  # Sacramento
    [(37.88, -122.2735), (37.87, -122.2732), (37.855, -122.271), (37.827, -122.2675)],  # King
    [(37.892, -122.279), (37.8905, -122.299)],  # Solano
    [(37.89, -122.272), (37.8868, -122.2985)],  # Marin
    [(37.884, -122.292), (37.8795, -122.3065)],  # Gilman
    # Oakland
    [(37.795, -122.2775), (37.8115, -122.2675), (37.833, -122.252), (37.842, -122.242)],  # Broadway
    [(37.799, -122.265), (37.785, -122.236), (37.771, -122.215), (37.745, -122.17),
     (37.725, -122.155)],  # International
    [(37.8, -122.255), (37.79, -122.225), (37.775, -122.18), (37.76, -122.16)],  # MacArthur
    [(37.779, -122.29), (37.765, -122.245), (37.755, -122.228)],  # Alameda
    # San Francisco
    [(37.794, -122.395), (37.7625, -122.435)],  # Market
    # Embarcadero
    [(37.808, -122.415), (37.8065, -122.405), (37.7955, -122.3935), (37.782, -122.388)],
    [(37.804, -122.4245), (37.775, -122.419)],  # Van Ness
    [(37.788, -122.403), (37.78, -122.511)],  # Geary
    [(37.784, -122.4765), (37.72, -122.475)],  # 19th
    [(37.775, -122.511), (37.735, -122.507)],  # Great Highway
    [(37.79, -122.4), (37.765, -122.42), (37.74, -122.424), (37.708, -122.455)],  # Mission
    # El Camino Real, and Stevens Creek
    [(37.7, -122.46), (37.63, -122.41), (37.58, -122.345), (37.53, -122.28), (37.48, -122.225),
     (37.44, -122.16), (37.39, -122.08), (37.352, -122.0), (37.35, -121.95), (37.333, -121.905)],
    [(37.323, -122.05), (37.323, -121.94), (37.333, -121.89)],
]

# ---- buildings: latitude, longitude, height and width in metres -------------
TOWERS = [
    (37.7899, -122.3969, 326, 50), (37.7952, -122.4028, 260, 44), (37.7897, -122.3954, 245, 36),
    (37.7919, -122.4038, 237, 52), (37.7926, -122.4, 212, 40), (37.7905, -122.3961, 197, 34),
    (37.7857, -122.3922, 195, 34), (37.7863, -122.3916, 165, 32), (37.7929, -122.3981, 183, 40),
    (37.7906, -122.397, 183, 44), (37.7895, -122.4001, 167, 44), (37.7952, -122.3961, 174, 34),
    (37.7945, -122.3995, 173, 36), (37.7897, -122.402, 172, 38), (37.7934, -122.3945, 172, 44),
    (37.7905, -122.401, 168, 44), (37.7914, -122.399, 164, 40), (37.7887, -122.4027, 161, 38),
    (37.7913, -122.3982, 160, 42), (37.7893, -122.4026, 152, 36), (37.7914, -122.4028, 133, 40),
    (37.7858, -122.4105, 150, 36), (37.7861, -122.4015, 148, 30), (37.785, -122.404, 133, 50),
    (37.7876, -122.3955, 184, 34), (37.7886, -122.3937, 148, 32), (37.7892, -122.3917, 122, 34),
    (37.7942, -122.3972, 150, 34), (37.7873, -122.3929, 128, 34), (37.776, -122.4177, 115, 34),
    (37.7925, -122.4102, 99, 34), (37.8024, -122.4058, 64, 14),
    # Oakland, Emeryville and Berkeley
    (37.8098, -122.2637, 123, 44), (37.809, -122.264, 119, 60), (37.8086, -122.2655, 113, 36),
    (37.8035, -122.2725, 100, 40), (37.8031, -122.2708, 93, 22), (37.8053, -122.2726, 97, 26),
    (37.8055, -122.2747, 99, 34), (37.8049, -122.2751, 99, 34), (37.8035, -122.2683, 123, 32),
    (37.8068, -122.27, 116, 32), (37.8045, -122.2711, 112, 32), (37.8395, -122.299, 95, 60),
    (37.8375, -122.303, 60, 50), (37.8405, -122.2935, 70, 40),
    (37.8703, -122.2683, 53, 34), (37.8712, -122.2683, 57, 30), (37.8695, -122.2675, 48, 34),
]


def metres(places, step):
    """East, north, east, north..., each as the step from the one before."""
    out, last = [], (0, 0)
    for la, lo in places:
        now = round((lo - HERE[1]) * KX / step), round((la - HERE[0]) * KY / step)
        out += [now[0] - last[0], now[1] - last[1]]
        last = now
    return out


# ---- writing the file -------------------------------------------------------
def pack(array, kind, **options):
    data = io.BytesIO()
    Image.fromarray(array).save(data, kind, **options)
    return f"data:image/{kind.lower()};base64,{base64.b64encode(data.getvalue()).decode()}"


pictures = {
    "ground": pack(
        (np.sqrt(ground / TOP) * 255).round().astype("uint8"), "WEBP", quality=88, method=6
    ),
    "water": pack(water, "PNG", optimize=True),
    "towns": pack((np.clip(lit / 2, 0, 1) ** 0.5 * 255).round().astype("uint8"), "WEBP", quality=80,
                  method=6),
}
for name, data in pictures.items():
    print(name, len(data))
flat = lambda lists: json.dumps(lists, separators=(",", ":"))
towers = [[*metres([t[:2]], 1), *t[2:]] for t in TOWERS]
seat = best(np.array([HERE[0]]), np.array([HERE[1]]))[0]  # how high you sit
target = pathlib.Path(__file__).resolve().parent.parent / "data" / "bay.js"
target.write_text(
    "// Generated by tools/build-bay.py, which says what is in it. The land and the lights around\n"
    "// Berkeley. Heights: U.S. Geological Survey. Towns: Natural Earth. Both public domain.\n"
    "window.BAY = {\n"
    f"  near: {NEAR}, far: {FAR}, west: {WEST}, top: {TOP}, up: {seat:.0f},\n"
    + "".join(f'  {name}: "{data}",\n' for name, data in pictures.items())
    + f"  freeways: {flat([metres(r, 10) for r in FREEWAYS])},\n"
    f"  avenues: {flat([metres(r, 10) for r in AVENUES])},\n"
    f"  towers: {flat(towers)},\n"
    "};\n"
)
if len(sys.argv) > 2:  # a folder to look at the pictures in
    show = pathlib.Path(sys.argv[2])
    Image.fromarray((np.sqrt(ground / TOP) * 255).astype("uint8")).save(show / "ground.png")
    Image.fromarray(water).save(show / "water.png")
    Image.fromarray((np.clip(lit / 2, 0, 1) ** 0.5 * 255).astype("uint8")).save(show / "towns.png")
    Image.fromarray((np.clip(towns / 2, 0, 1) ** 0.5 * 255).astype("uint8")).save(show / "map.png")
print(f"{target.name}: {target.stat().st_size / 1024:.1f} KB")
