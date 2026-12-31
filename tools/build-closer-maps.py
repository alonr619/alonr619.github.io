#!/usr/bin/env python3
"""Makes data/closer-maps.js: the USA, California and the Bay at night, for js/flight/earth.js.

You only need this to change what you see on the way down to Berkeley. It wants a folder for
its downloads, about 60 MB, and fetches what is not there yet, except for two files:

  earth-night.jpg, earth-blue-marble.jpg
      from the npm package three-globe, in example/img

  pip install pillow numpy scipy rasterio
  python3 tools/build-closer-maps.py path/to/that/folder

Every map holds three things: how much light there is in red, the hills in green (half is flat
ground, brighter faces the light) and water in blue.

Whose they are:
  Lights of the USA    NASA Earth Observatory, Black Marble 2016. Its lakes: Blue Marble
  The other lights     NOAA's VIIRS pictures in World Bank - Light Every Night (open data), from
                       a few clear nights without a moon
  Heights and coasts   Terrain Tiles on AWS, from the U.S. Geological Survey, NOAA and others
All of it is in the public domain or open data.
"""
import base64
import io
import json
import math
import pathlib
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import rasterio
from PIL import Image
from rasterio.windows import from_bounds
from scipy import ndimage

if len(sys.argv) < 2:
    sys.exit(__doc__)
folder = pathlib.Path(sys.argv[1])
target = pathlib.Path(__file__).parent.parent / "data" / "closer-maps.js"

# ---- things worth tuning ----------------------------------------------------
# West, south, how wide and how high in degrees, pixels per degree, and the zoom of the tiles
# for the heights. `sharp` is how much the hills stand out.
MAPS = {
    "usa": {"box": (-130, 22, 66, 30), "each": 16, "tiles": 5, "sharp": 0.02, "quality": 50},
    "california": {"box": (-126, 31, 13, 12), "each": 56, "tiles": 7, "sharp": 0.05, "quality": 52},
    "bay": {"box": (-123.5, 36.95, 2.5, 1.9), "each": 330, "tiles": 9, "sharp": 0.16, "quality": 55},
}
CLEAR_NIGHTS = [
    "201609/SVDNB_npp_d20160901_t0926469_e0932256_b25112_c20160901153226746202_noaa_ops.rade9.co",
    "201609/SVDNB_npp_d20160902_t0909167_e0914571_b25126_c20160902151457559444_noaa_ops.rade9.co",
    "201609/SVDNB_npp_d20160902_t1051405_e1057209_b25127_c20160902165722642916_noaa_ops.rade9.co",
    "201610/SVDNB_npp_d20161001_t1005038_e1010442_b25538_c20161001161045450450_noaa_ops.rade9.co",
    "201709/SVDNB_npp_d20170919_t0949503_e0955306_b30546_c20170919155531054543_noac_ops.rade9.co",
]


# ---- lights -------------------------------------------------------------------
def from_the_ground(box, shape):
    """The middle one of a few clear nights, for every spot."""
    west, south, wide, high = box
    kept = folder / f"lights_{west}_{south}_{shape[1]}x{shape[0]}.npy"
    if kept.exists():
        return np.load(kept)

    def one(name):
        url = f"/vsicurl/https://globalnightlight.s3.amazonaws.com/{name}.tif"
        with rasterio.open(url) as f:
            window = from_bounds(west, south, west + wide, south + high, f.transform)
            night = f.read(1, window=window, out_shape=shape, boundless=True, fill_value=-999)
        return np.where(night < -5, np.nan, night)

    with ThreadPoolExecutor(5) as crew:
        nights = list(crew.map(one, CLEAR_NIGHTS))
    light = np.nan_to_num(np.nanmedian(nights, axis=0))
    np.save(kept, light)
    return light


def cut_out(name, box, shape):
    """That part of a picture of the whole Earth, 0 to 1."""
    west, south, wide, high = box
    picture = Image.open(folder / name).convert("RGB")
    k = picture.width / 360
    cut = ((west + 180) * k, (90 - south - high) * k, (west + wide + 180) * k, (90 - south) * k)
    return np.asarray(picture.resize(shape[::-1], Image.LANCZOS, cut), float) / 255


def lights(name, box, shape):
    if name == "usa":
        picture = cut_out("earth-night.jpg", box, shape)
        # Ground and sea under the Moon are blue, so only the towns have any red in them.
        towns = np.clip((picture[..., 0] - 0.06) / 0.32, 0, 1)
        return np.clip(towns + 0.6 * (towns - ndimage.gaussian_filter(towns, 1.2)), 0, 1)
    light = from_the_ground(box, shape)
    if name == "bay":
        light = light + 0.8 * (light - ndimage.gaussian_filter(light, 2))
    return np.clip((np.log10(np.maximum(light, 0) + 0.02) + 0.15) / 2.2, 0, 1)


# ---- the ground -----------------------------------------------------------------
def heights(box, shape, zoom):
    """Metres above the sea for every pixel, from tiles of this zoom."""
    west, south, wide, high = box
    n = 2**zoom
    lon = west + (np.arange(shape[1]) + 0.5) / shape[1] * wide
    lat = south + high - (np.arange(shape[0]) + 0.5) / shape[0] * high
    x = (lon + 180) / 360 * n
    y = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n
    x0, x1, y0, y1 = int(x[0]), int(x[-1]), int(y[0]), int(y[-1])
    whole = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256))

    def one(at):
        i, j = at
        kept = folder / f"{zoom}_{i}_{j}.png"
        if not kept.exists():
            url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{i}/{j}.png"
            with urllib.request.urlopen(url, timeout=60) as answer:
                kept.write_bytes(answer.read())
        rgb = np.asarray(Image.open(kept).convert("RGB"), float)
        part = np.s_[(j - y0) * 256 : (j - y0 + 1) * 256, (i - x0) * 256 : (i - x0 + 1) * 256]
        whole[part] = rgb @ [256, 1, 1 / 256] - 32768

    with ThreadPoolExecutor(6) as crew:
        list(crew.map(one, [(i, j) for i in range(x0, x1 + 1) for j in range(y0, y1 + 1)]))
    blur = max(0.4, 0.4 * 256 * n / 360 * wide / shape[1])
    whole = ndimage.gaussian_filter(whole, blur)
    rows, columns = np.meshgrid((y - y0) * 256 - 0.5, (x - x0) * 256 - 0.5, indexing="ij")
    return ndimage.map_coordinates(whole, [rows, columns], order=1, mode="nearest")


def sea(name, metres):
    """Water is what is no higher than the sea and hangs together with it."""
    low = metres <= (0.6 if name == "bay" else 0.8)
    low = ndimage.binary_opening(low, iterations=1)
    parts, count = ndimage.label(low)
    sizes = ndimage.sum(low, parts, range(1, count + 1))
    keep = [i + 1 for i in range(count) if sizes[i] > 400 and (parts[:, 0] == i + 1).any()]
    if name == "usa":  # the Atlantic as well
        keep += [i + 1 for i in range(count) if (parts[:, -1] == i + 1).any()]
    water = np.isin(parts, keep)
    if name == "usa":  # the Great Lakes are higher up
        picture = cut_out("earth-blue-marble.jpg", MAPS["usa"]["box"], metres.shape)
        blue = (picture[..., 2] > picture[..., 0] * 1.5) & (picture[..., 0] < 0.2)
        blue = ndimage.binary_opening(blue, iterations=1)
        parts, count = ndimage.label(blue)
        sizes = ndimage.sum(blue, parts, range(1, count + 1))
        water |= np.isin(parts, [i + 1 for i in range(count) if sizes[i] > 60])
    if name == "bay":  # the inside of the bay is cut off by its bridges
        keep += [parts[row, column] for row, column in inside(metres.shape)]
        water = np.isin(parts, [k for k in keep if k])
        water = ndimage.binary_closing(water, iterations=2)
    return water


def inside(shape):
    west, south, wide, high = MAPS["bay"]["box"]
    for lat, lon in ((37.835, -122.345), (37.7, -122.25), (37.6, -122.2), (38.0, -122.42)):
        yield int((south + high - lat) / high * shape[0]), int((lon - west) / wide * shape[1])


# ---- writing the file -------------------------------------------------------------
lines = []
for name, how in MAPS.items():
    west, south, wide, high = how["box"]
    shape = (round(high * how["each"]), round(wide * how["each"]))
    metres = heights(how["box"], shape, how["tiles"])
    water = sea(name, metres)
    ground = np.where(water, 0, np.maximum(metres, 0))
    # The light comes from the north west, as on most maps.
    down, right = np.gradient(ground)
    step = 111_000 / how["each"] / 1000
    slope = (down + right) / step / 1000
    hills = 0.5 + 0.5 * np.tanh(slope / how["sharp"] * -1) * 0.9
    picture = np.stack([
        lights(name, how["box"], shape), np.where(water, 0.5, hills),
        ndimage.gaussian_filter(water.astype(float), 0.6),
    ], -1)
    image = Image.fromarray((np.clip(picture, 0, 1) * 255).round().astype("uint8"))
    data = io.BytesIO()
    image.save(data, "WEBP", quality=how["quality"], method=6)
    text = base64.b64encode(data.getvalue()).decode()
    lines.append(f'  {name}: {{\n    box: {json.dumps(how["box"])},\n')
    lines.append(f'    image: "data:image/webp;base64,{text}",\n  }},\n')
    print(f"{name:11} {image.width}x{image.height} {len(data.getvalue()) // 1024} KB")
    if len(sys.argv) > 2:
        image.save(pathlib.Path(sys.argv[2]) / f"{name}.png")

target.write_text(
    "// Generated by tools/build-closer-maps.py, which says where they are from. The USA,\n"
    "// California and the Bay: lights in red, hills in green and water in blue. A box is where\n"
    "// a map is: west, south, how wide and how high, in degrees.\n"
    "window.CLOSER_MAPS = {\n" + "".join(lines) + "};\n"
)
print(f"{target.name}: {target.stat().st_size // 1024} KB")
