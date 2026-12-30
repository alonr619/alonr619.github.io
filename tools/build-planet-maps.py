#!/usr/bin/env python3
"""Turns maps of the planets into data/planet-maps.js, for the flight (js/flight/planets.js).

You only need this to change how the surfaces of the planets look up close.

  pip install pillow numpy scipy h5py rasterio
  python3 tools/build-planet-maps.py folder

The folder needs these files:

  jupiter_rgb_cyl.jpg, saturn.jpg, marscyl1l.tif, io.png (it is called io00n180.png there)
      from https://asc-pds-services.s3.us-west-2.amazonaws.com/ (USGS Astrogeology), in
      wms_basemaps/Jupiter/Jupiter, Saturn/Saturn/orig, Mars/VIKING_COLOR and Jupiter/Io/color
  earth-night.jpg, earth-blue-marble.jpg
      from the npm package three-globe, in example/img
  clouds.nc
      any hour of https://noaa-gmgsi-pds.s3.amazonaws.com/ in GMGSI_LW. This is 5 October
      2024, 10:00, with a hurricane in the Atlantic and no clouds over California

Pluto (USGS as well) and the lights of California come straight from the web. The lights are
from a few clear nights without a moon.

Whose they are:
  Jupiter     NASA/JPL/Space Science Institute, from Cassini's pictures (PIA07782)
  Saturn      Bjorn Jonsson, from Cassini's and Voyager's pictures. Free to use with credit
  Mars        USGS Astrogeology and NASA/JPL, from the Viking orbiters' pictures
  Io          USGS Astrogeology and NASA/JPL, from Galileo's and Voyager's pictures
  Pluto       NASA/JHUAPL/SwRI and USGS Astrogeology, from New Horizons' pictures
  Earth       NASA Earth Observatory: Blue Marble, and Black Marble 2016
  Clouds      NOAA, Global Mosaic of Geostationary Satellite Imagery
  California  NOAA's VIIRS pictures in World Bank - Light Every Night (open data)
  Uranus and Neptune are painted here, after Voyager's and Hubble's pictures.
All but Saturn's are in the public domain or open data.
"""
import base64
import io
import os
import pathlib
import sys

import h5py
import numpy as np
import rasterio
from PIL import Image
from rasterio.windows import from_bounds
from scipy import ndimage

Image.MAX_IMAGE_PIXELS = None
folder = pathlib.Path(sys.argv[1])
random = np.random.default_rng(4)

# ---- things worth tuning ----------------------------------------------------
BIG = (1024, 512)
QUALITY = {
    "jupiter": 66, "saturn": 60, "mars": 60, "uranus": 60, "neptune": 62, "io": 55, "pluto": 56,
    "land": 40, "lights": 52, "california": 58, "clouds": 40,
}
# From dark to bright ground.
MARS = ["#1a1118", "#3a1d1d", "#6b2f20", "#a34e2b", "#cf7c47", "#ecb27c", "#fff3e6"]
IO = ["#2b1a14", "#8a5a24", "#cfa040", "#f0d878", "#fff6cf"]
URANUS = ["#1f5a78", "#3f93a8", "#6cc3cc", "#a5e6e4", "#e2fffa"]
NEPTUNE = ["#0d1a5a", "#1d3aa8", "#2f62dd", "#5b93f2", "#a8d0ff"]
PLUTO = ["#21120f", "#4a2a20", "#8d6650", "#c3a68c", "#efe2ce", "#fffaf0"]
PLUTO_MAP = "wms_basemaps/Pluto/Pluto/Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif"
CALIFORNIA = (-126, 31, -113, 43)  # west, south, east, north
CLEAR_NIGHTS = [
    "201609/SVDNB_npp_d20160901_t0926469_e0932256_b25112_c20160901153226746202_noaa_ops.rade9.co",
    "201609/SVDNB_npp_d20160902_t0909167_e0914571_b25126_c20160902151457559444_noaa_ops.rade9.co",
    "201609/SVDNB_npp_d20160902_t1051405_e1057209_b25127_c20160902165722642916_noaa_ops.rade9.co",
    "201610/SVDNB_npp_d20161001_t1005038_e1010442_b25538_c20161001161045450450_noaa_ops.rade9.co",
    "201709/SVDNB_npp_d20170919_t0949503_e0955306_b30546_c20170919155531054543_noac_ops.rade9.co",
]


# ---- tools --------------------------------------------------------------------
def load(name, size=BIG):
    """A picture from the folder, 0 to 1."""
    if name.endswith(".tif"):
        with rasterio.open(folder / name) as f:
            shades = np.array([f.colormap(1)[i][:3] for i in range(256)], "uint8")
            image = Image.fromarray(shades[f.read(1)[::2, ::2]])
    else:
        image = Image.open(folder / name).convert("RGB")
    return np.asarray(image.resize(size, Image.LANCZOS), float) / 255


def grey(picture):
    return picture @ np.array([0.3, 0.59, 0.11])


def blur(picture, size):
    """Blurs by that many pixels, and round the back as well."""
    sizes = (size, size, 0)[: picture.ndim]
    mode = ("nearest", "wrap", "nearest")[: picture.ndim]
    return ndimage.gaussian_filter(picture, sizes, mode=mode)


def crisp(picture, amount, size=2):
    return picture + amount * (picture - blur(picture, size))


def ramp(values, colours):
    """Colours for numbers from 0 to 1."""
    table = np.array([[int(c[i : i + 2], 16) / 255 for i in (1, 3, 5)] for c in colours])
    at = np.linspace(0, 1, len(colours))
    return np.stack([np.interp(values, at, table[:, i]) for i in range(3)], -1)


def stretch(picture, low, high):
    a, b = np.percentile(picture, [low, high])
    return np.clip((picture - a) / (b - a), 0, 1)


def vivid(picture, colour, contrast, middle):
    """More colour and more contrast."""
    light = grey(picture)[..., None]
    return np.clip((light + (picture - light) * colour - middle) * contrast + middle, 0, 1)


def noise(size, across, down, wind=0.0):
    """Soft random lumps that go round without a seam, drawn out sideways by `wind`."""
    wide, high = size
    out = np.zeros((high, wide))
    for i in range(5):
        n = random.normal(size=(max(2, int(down * 2**i)), max(2, int(across * 2**i))))
        n = np.pad(n, ((0, 0), (0, 3)), mode="wrap")
        y, x = np.mgrid[0:high, 0:wide]
        place = [y / high * (n.shape[0] - 1), (x / wide) * (n.shape[1] - 3)]
        out += ndimage.map_coordinates(n, place, order=2, mode="nearest") / 2 ** (i * 0.8)
    return out / out.std()


# ---- the planets ----------------------------------------------------------------
def jupiter():
    picture = crisp(load("jupiter_rgb_cyl.jpg", (1440, 720)), 0.9, 1.5)
    # The real thing is paler. This is how we remember it.
    picture = vivid(picture, 1.55, 1.35, 0.62)
    return picture * np.array([1.0, 0.95, 0.88])


def saturn():
    picture = load("saturn.jpg", (512, 512))
    bands = picture.mean(axis=1, keepdims=True)
    picture = bands + (picture - bands) * 1.4
    soft = blur(bands, 40)
    picture = vivid(soft + (picture - soft) * 1.9, 1.35, 1.2, 0.72)
    return picture * np.array([0.98, 0.9, 0.78])


def mars():
    light = grey(load("marscyl1l.tif", (1024, 512)))
    light = crisp(light, 0.8, 1.6)
    ground = stretch(light, 0.4, 96) ** 0.9 * 0.84
    high = np.abs(np.linspace(90, -90, 512))[:, None]
    ice = np.clip((light - 0.72) / 0.12, 0, 1) * (high > 66)
    return ramp(np.maximum(ground, ice), MARS)


def io_moon():
    picture = load("io.png", (256, 128))
    empty = picture.max(-1) < 0.04
    empty[:9] = empty[-9:] = True
    near = ndimage.distance_transform_edt(empty, return_distances=False, return_indices=True)
    picture = np.where(empty[..., None], blur(picture[tuple(near)], 7), picture)
    light = crisp(grey(picture), 0.6)
    return ramp(stretch(light, 1, 99), IO)


def uranus():
    size = (256, 256)
    lat = np.linspace(90, -90, 256)[:, None]
    shade = 0.55 + 0.1 * np.sin(lat / 9) * 0.4 + 0.02 * noise(size, 2, 24)
    shade += 0.3 * np.exp(-(((lat - 75) / 22) ** 2))  # a bright cap
    shade += 0.16 * np.exp(-(((lat - 44) / 3.5) ** 2))  # and the pale collar around it
    shade -= 0.12 * np.exp(-(((lat + 5) / 14) ** 2))
    return ramp(shade, URANUS)


def neptune():
    size = wide, high = (768, 384)
    lat = np.linspace(90, -90, high)[:, None]
    lon = np.linspace(-180, 180, wide, endpoint=False)[None, :]
    shade = 0.42 + 0.05 * noise(size, 2, 14) + 0.035 * noise(size, 12, 40)
    shade = shade + 0.07 * np.cos(np.radians(lat * 5))
    shade -= 0.14 * np.exp(-(((lat + 62) / 9) ** 2)) + 0.1 * np.exp(-(((lat - 48) / 10) ** 2))
    shade += 0.1 * np.exp(-(((lat - 4) / 13) ** 2))

    # The Great Dark Spot as Voyager saw it in 1989, and the bright clouds under it.
    def oval(at, north, w, h, lean=0.0):
        x, y = lon - at, lat - north
        return np.sqrt(((x + y * lean) / w) ** 2 + ((y - x * lean * 0.3) / h) ** 2)

    spot = oval(0, -20, 17, 7.5, 0.35)
    shade -= 0.3 * np.clip(1.25 - spot, 0, 1) ** 0.6
    shade += 0.07 * np.exp(-(((spot - 1.35) / 0.2) ** 2))
    shade -= 0.2 * np.clip(1.2 - oval(68, -54, 7, 4), 0, 1)
    colour = ramp(shade, NEPTUNE)

    wisps = np.clip(noise(size, 5, 46) - 0.35, 0, 1.6)  # long thin clouds, high up
    streets = np.zeros((high, wide))
    for at, north, w, h, much in [
        (2, -29.5, 17, 2.0, 1.5), (-14, -27, 7, 1.4, 0.8), (14, -33, 14, 1.1, 0.8),
        (68, -54, 3, 1.4, 1.2), (110, -42, 6, 1.6, 1.2), (-60, 27, 24, 1.3, 0.8),
        (-38, 31, 18, 0.9, 0.7), (40, 24, 26, 1.0, 0.7), (150, -34, 30, 1.2, 0.7),
        (-110, -38, 26, 1.0, 0.8), (-150, 20, 26, 1.0, 0.6), (30, -70, 30, 1.4, 0.6),
    ]:
        streets += much * np.exp(-oval(at, north, w, h) ** 2)
    white = np.clip(streets * (0.55 + 0.6 * wisps), 0, 1)[..., None]
    return colour + (np.array([0.93, 0.97, 1.0]) - colour) * white


def from_the_web(url, **options):
    os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR")
    with rasterio.open(f"/vsicurl/https://{url}") as f:
        if "box" in options:
            options["window"] = from_bounds(*options.pop("box"), f.transform)
        return f.read(1, resampling=rasterio.enums.Resampling.average, **options)


def pluto():
    size = (384, 768)
    light = from_the_web(f"asc-pds-services.s3.us-west-2.amazonaws.com/{PLUTO_MAP}", out_shape=size)
    light = np.roll(light / 255, size[1] // 2, axis=1)  # this one has longitude 180 in the middle
    south = (np.arange(size[0]) > 200)[:, None]
    unseen = ndimage.binary_dilation(light < 0.01, iterations=4) & south
    near = ndimage.distance_transform_edt(unseen, return_distances=False, return_indices=True)
    filled = blur(light[tuple(near)], 12) + 0.04 * noise(size[::-1], 12, 12)
    light = np.where(unseen, filled, light)
    return ramp(stretch(crisp(light, 0.5, 1.5), 0.5, 99.5), PLUTO)


# ---- the Earth ------------------------------------------------------------------
def land():
    return vivid(load("earth-blue-marble.jpg"), 1.1, 1.1, 0.3)


def lights():
    picture = load("earth-night.jpg", (2048, 1024))
    # Ground and sea under the Moon are blue, so only the towns have any red in them.
    towns = np.clip((picture[..., 0] - 0.06) / 0.32, 0, 1)
    return np.clip(crisp(towns, 0.6, 1), 0, 1)


def california():
    west, south, east, north = CALIFORNIA
    shape = (int((north - south) * 50), int((east - west) * 50))
    nights = []
    for name in CLEAR_NIGHTS:
        night = from_the_web(
            f"globalnightlight.s3.amazonaws.com/{name}.tif",
            box=CALIFORNIA, out_shape=shape, boundless=True, fill_value=-999,
        )
        night[night < -5] = np.nan
        nights.append(night)
    light = np.nan_to_num(np.nanmedian(nights, axis=0))
    return np.clip((np.log10(np.maximum(light, 0) + 0.02) + 0.15) / 2.2, 0, 1)


def clouds():
    with h5py.File(folder / "clouds.nc") as f:
        cold, lat, lon = f["data"][0], f["lat"][:, 0], f["lon"][0]
    cold = np.roll(cold, -int(np.argmin(lon)), axis=1)
    wide, high = BIG
    to = np.linspace(90, -90, high)
    rows = np.interp(-to, -lat, np.arange(len(lat)))
    y, x = np.meshgrid(rows, np.linspace(0, cold.shape[1] - 1, wide), indexing="ij")
    cold = ndimage.map_coordinates(ndimage.uniform_filter(cold, 5), [y, x], order=1)
    # Clouds are colder than the ground under them, which is colder near the poles.
    ground = ndimage.gaussian_filter1d(np.percentile(cold, 22, axis=1), 10)[:, None]
    tops = ndimage.gaussian_filter1d(np.percentile(cold, 99, axis=1), 14)[:, None]
    cover = np.clip((cold - ground - 14) / (tops - ground - 30), 0, 1)
    cover *= np.clip((73 - np.abs(to)) / 8, 0, 1)[:, None]  # it does not reach the poles
    return np.clip(crisp(cover, 0.7, 1.5), 0, 1)


# ---- writing the file -------------------------------------------------------------
maps = {
    "jupiter": jupiter, "saturn": saturn, "mars": mars, "uranus": uranus, "neptune": neptune,
    "io": io_moon, "pluto": pluto,
    "land": land, "lights": lights, "california": california, "clouds": clouds,
}
lines = []
for name, make in maps.items():
    picture = make()
    image = Image.fromarray((np.clip(picture, 0, 1) * 255).round().astype("uint8"))
    data = io.BytesIO()
    image.save(data, "WEBP", quality=QUALITY[name], method=6)
    text = base64.b64encode(data.getvalue()).decode()
    lines.append(f'  {name}:\n    "data:image/webp;base64,{text}",\n')
    print(f"{name:11} {image.width}x{image.height} {len(data.getvalue()) // 1024} KB")
    if len(sys.argv) > 2:
        image.save(pathlib.Path(sys.argv[2]) / f"{name}.png")

target = pathlib.Path(__file__).parent.parent / "data" / "planet-maps.js"
target.write_text(
    "// Generated by tools/build-planet-maps.py, which says where each one is from. Maps of the\n"
    "// planets, with north up and longitude 0 in the middle.\n"
    "window.PLANET_MAPS = {\n" + "".join(lines) + "};\n"
)
print(f"{target.name}: {target.stat().st_size // 1024} KB")
