// The night sky behind the stars in the field scene: dark blue haze, the Milky
// Way where it really is, and the two Magellanic Clouds, all as flat colours
// dithered together. (The chart scene has js/photo-sky.js instead.)
//
// How it works: the whole sky is painted once, at startup, onto the six sides of
// a box around us (light and hue only, no colours yet). Every frame then looks up
// which bit of that box is behind each pixel and picks one of the colours below.
(function () {
  // ---- things worth tuning -----------------------------------------------
  // The only colours used, each row dark to bright. Rows go from cool to warm;
  // the centre of the Milky Way uses the last one.
  const night = Sky.palette.night;
  const COLORS = [
    [night[0], night[1], night[2], night[3], night[4], night[5], "#365088", "#45619b"], // blue
    [night[0], night[1], night[2], "#1e2350", "#2b2b64", "#3b3678", "#4d438c", "#61539f"], // violet
    [night[0], night[1], "#171c3c", "#26224e", "#392d60", "#503b70", "#6b4d7c", "#886587"], // warm
  ];
  const HAZE = 2; // how bright the empty sky gets, in steps of the rows above
  const MILKY_WAY = 5.6; // how many steps the brightest part of the Milky Way adds
  const DARK_LANES = 0.85; // how dark the dust lanes in it are, 0 to 1
  const CLOUDS = 3.4; // how many steps the Magellanic Clouds add
  const ZOOMED = 0.6; // how much of all that light is left when zoomed in

  const FAINT_STARS = 1100; // tiny extra stars over the whole sky, mostly in the Milky Way
  const FAINT_STARS_ZOOMED = 6000; // the same when zoomed in, where only a few fit on screen
  const FAINT_STAR_COLORS = ["#36467a", "#44548c", "#5b5c90"];

  const SIDE = 132; // detail of the painted sky, per side of the box
  const CELL = 4; // look up the sky every this many pixels, and blend between
  const BANDS = 8; // while the sky only turns slowly, repaint 1/8 of it per frame

  const DITHER = 0.62; // how much of each step is dithered. 0 = flat bands, 1 = dots everywhere

  // Which pixels of a 4x4 block switch to the next colour first.
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
    (n) => 0.5 + ((n + 0.5) / 16 - 0.5) * DITHER
  );

  // ---- noise: soft random lumps, the same on every visit -----------------
  const random = Sky.random(7);
  const hash = Uint8Array.from({ length: 256 }, () => random() * 256);
  const smooth = (t) => t * t * (3 - 2 * t);
  const between = (lo, hi, x) => smooth(Sky.clamp((x - lo) / (hi - lo), 0, 1));
  const slope = (h, x, y, z) => {
    h &= 15;
    const u = h < 8 ? x : y;
    const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
    return (h & 1 ? -u : u) + (h & 2 ? -v : v);
  };

  // Perlin noise, about -1 to 1. Written out in full because it runs a million
  // times.
  function noise(x, y, z) {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    x -= X; y -= Y; z -= Z;
    const u = smooth(x), v = smooth(y), w = smooth(z);

    // Where to find the random slopes at the eight corners around this point.
    const k = Z & 255;
    const A = hash[X & 255] + (Y & 255);
    const B = hash[(X + 1) & 255] + (Y & 255);
    const a = hash[A & 255] + k;
    const b = hash[B & 255] + k;
    const c = hash[(A + 1) & 255] + k;
    const d = hash[(B + 1) & 255] + k;

    // Blend them along x on the near side (n) and the far side (m), then y, then z.
    let n0 = slope(hash[a & 255], x, y, z);
    let n1 = slope(hash[c & 255], x, y - 1, z);
    n0 += (slope(hash[b & 255], x - 1, y, z) - n0) * u;
    n1 += (slope(hash[d & 255], x - 1, y - 1, z) - n1) * u;
    let m0 = slope(hash[(a + 1) & 255], x, y, z - 1);
    let m1 = slope(hash[(c + 1) & 255], x, y - 1, z - 1);
    m0 += (slope(hash[(b + 1) & 255], x - 1, y, z - 1) - m0) * u;
    m1 += (slope(hash[(d + 1) & 255], x - 1, y - 1, z - 1) - m1) * u;
    n0 += (n1 - n0) * v;
    m0 += (m1 - m0) * v;
    return n0 + (m0 - n0) * w;
  }

  // Several layers of noise on top of each other, each finer and fainter.
  const lumps = (v, size, octaves) => {
    let sum = 0;
    for (let i = 0, f = size, a = 1; i < octaves; i++, f *= 2.1, a *= 0.55) {
      sum += a * noise(v[0] * f + 9 * i, v[1] * f, v[2] * f);
    }
    return sum;
  };

  // ---- what the sky looks like in each direction -------------------------
  const GALAXY_NORTH = Sky.vec(192.86, 27.13);
  const GALAXY_CENTRE = Sky.vec(266.4, -28.94);
  const GALAXY_EAST = Sky.cross(GALAXY_NORTH, GALAXY_CENTRE);
  const bump = (x, width) => Math.exp(-(x * x) / (width * width));

  // A Magellanic Cloud: an oval smudge. Sizes in degrees.
  const cloud = (ra, dec, long, short, angle) => {
    const c = Sky.vec(ra, dec);
    const east = Sky.unit(Sky.cross([0, 0, 1], c));
    const north = Sky.cross(c, east);
    const [cos, sin] = [Math.cos(angle * Sky.RAD), Math.sin(angle * Sky.RAD)];
    return (v) => {
      if (Sky.dot(v, c) < 0.9) return 0;
      const x = Sky.dot(v, east) / Sky.RAD;
      const y = Sky.dot(v, north) / Sky.RAD;
      return bump(Math.hypot((x * cos + y * sin) / long, (y * cos - x * sin) / short), 1);
    };
  };
  const LARGE_CLOUD = cloud(80.9, -69.8, 5.4, 3.4, 20);
  const LARGE_CLOUD_BAR = cloud(80.9, -69.8, 3.2, 1.2, 20);
  const SMALL_CLOUD = cloud(13.2, -72.8, 3.4, 2, 45);

  // Returns [light in colour steps, hue from 0 (blue) to 2 (warm)].
  function skyAt(v) {
    const wobble = lumps(v, 3.1, 2);
    // Galactic longitude (0 = the centre) and latitude, in degrees.
    const lon = Math.atan2(Sky.dot(v, GALAXY_EAST), Sky.dot(v, GALAXY_CENTRE)) / Sky.RAD;
    const lat = Math.asin(Sky.clamp(Sky.dot(v, GALAXY_NORTH), -1, 1)) / Sky.RAD + wobble * 3;

    const middle = bump(lon, 40);
    const width = 8 + 8 * middle;
    // Brightest at the centre, with the Cygnus and Carina star clouds either side.
    const along =
      0.45 + 0.55 * bump(lon, 62) + 0.16 * bump(lon - 75, 14) + 0.22 * bump(lon + 73, 15);
    const smudge = 0.62 * LARGE_CLOUD(v) + 0.5 * LARGE_CLOUD_BAR(v) + 1.05 * SMALL_CLOUD(v);
    let band = along * Math.exp(-Math.pow(Math.abs(lat) / width, 1.5));

    let mottle = 0;
    if (band + smudge > 0.02) {
      mottle = lumps(v, 6.5, 3);
      const ragged = lumps([v[0] + 5, v[1], v[2]], 8, 3);
      // The Great Rift: a ragged dark lane from Cygnus down past the centre.
      const laneWidth =
        (1.6 + 2.6 * middle) * (1 + 1.1 * ragged) *
        between(-75, -40, lon) * between(100, 70, lon);
      const lane = laneWidth > 0.05
        ? bump(lat - 1.5 - 2.5 * between(0, 40, lon) - 2 * ragged, laneWidth * 1.3)
        : 0;
      // Thin wisps of dust branching off it, and the Coalsack by the Southern Cross.
      const wisps = Math.pow(1 - Math.min(1, Math.abs(ragged) * 2.4), 3) * bump(lat, width) * 0.55;
      const coalsack = 0.9 * bump(Math.hypot(lon + 57, lat + 1), 3.6);
      band *= (0.95 + 0.75 * mottle) * (1 - DARK_LANES * Math.min(1, lane + wisps + coalsack));
    }

    const haze = Sky.clamp(0.55 + 0.85 * lumps(v, 1.5, 2), 0.1, 1.2);
    const light =
      HAZE * haze +
      MILKY_WAY * Math.max(0, band) +
      CLOUDS * smudge * (1 + 0.8 * mottle);
    const hue =
      0.45 +
      0.9 * noise(v[0] * 2 + 3, v[1] * 2, v[2] * 2) +
      1.9 * middle * bump(lat, width * 0.9) +
      0.4 * band;
    return [light, Sky.clamp(hue, 0, 1.99)];
  }

  // ---- painting it onto the box ------------------------------------------
  // Each side holds (SIDE + 1)² points, so neighbouring sides share their edges.
  const ROW = SIDE + 1;
  const box = new Float32Array(6 * ROW * ROW * 2);

  // The direction of a point on a side; a and b run from -1 to 1 across it.
  const direction = (side, a, b) => {
    const s = side & 1 ? -1 : 1;
    return Sky.unit(side < 2 ? [s, a, b] : side < 4 ? [a, s, b] : [a, b, s]);
  };

  function paintBox() {
    for (let side = 0, o = 0; side < 6; side++) {
      for (let j = 0; j <= SIDE; j++) {
        for (let i = 0; i <= SIDE; i++, o += 2) {
          const found = skyAt(direction(side, (i / SIDE) * 2 - 1, (j / SIDE) * 2 - 1));
          box[o] = found[0];
          box[o + 1] = found[1];
        }
      }
    }
  }

  // ---- drawing -----------------------------------------------------------
  // Every colour as a canvas pixel: a single number, 0xAABBGGRR.
  const lookup = new Uint32Array(COLORS.length * 8);
  COLORS.flat().forEach((hex, i) => {
    const n = parseInt(hex.slice(1), 16);
    lookup[i] = 0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16);
  });

  const screen = document.createElement("canvas");
  const sg = screen.getContext("2d");
  let image, pixels;
  let across, down; // how many cell corners fit on screen
  let light, hue; // what the box holds at each of them

  function resize(view) {
    screen.width = view.w;
    screen.height = view.h;
    image = sg.createImageData(view.w, view.h);
    pixels = new Uint32Array(image.data.buffer);
    across = Math.ceil(view.w / CELL) + 1;
    down = Math.ceil(view.h / CELL) + 1;
    light = new Float32Array(across * down);
    hue = new Float32Array(across * down);
  }

  // Look up the box for one row of cell corners. This is view.unproject for the
  // field scene, written out.
  function lookUpRow(view, j) {
    const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = view.R;
    const k = 1 / (2 * view.scale);
    const keep = Sky.lerp(1, ZOOMED, view.focus);
    const b = (view.cy - j * CELL) * k;

    for (let i = 0, o = j * across; i < across; i++, o++) {
      const a = (i * CELL - view.cx) * k;
      const z = (1 - a * a - b * b) / 2; // direction, not to unit length: no need
      const x0 = r0 * a + r3 * b + r6 * z;
      const x1 = r1 * a + r4 * b + r7 * z;
      const x2 = r2 * a + r5 * b + r8 * z;

      // Which side of the box that hits, and where on it.
      const m0 = Math.abs(x0), m1 = Math.abs(x1), m2 = Math.abs(x2);
      let side, u, v;
      if (m0 >= m1 && m0 >= m2) {
        side = x0 < 0 ? 1 : 0;
        u = x1 / m0;
        v = x2 / m0;
      } else if (m1 >= m2) {
        side = x1 < 0 ? 3 : 2;
        u = x0 / m1;
        v = x2 / m1;
      } else {
        side = x2 < 0 ? 5 : 4;
        u = x0 / m2;
        v = x1 / m2;
      }

      // Blend the four points around it.
      u = (u + 1) * (SIDE / 2);
      v = (v + 1) * (SIDE / 2);
      const iu = Math.min(SIDE - 1, u | 0), iv = Math.min(SIDE - 1, v | 0);
      u -= iu;
      v -= iv;
      const p = ((side * ROW + iv) * ROW + iu) * 2;
      const q = p + ROW * 2;
      const top = (1 - v) * (1 - u), topRight = (1 - v) * u;
      const low = v * (1 - u), lowRight = v * u;
      light[o] = keep * (
        box[p] * top + box[p + 2] * topRight +
        box[q] * low + box[q + 2] * lowRight
      );
      hue[o] =
        box[p + 1] * top + box[p + 3] * topRight +
        box[q + 1] * low + box[q + 3] * lowRight;
    }
  }

  // Repaint rows of cells from j0 up to j1.
  function paint(view, j0, j1) {
    const { w, h } = view;
    for (let j = j0; j <= j1; j++) lookUpRow(view, j);

    for (let y = j0 * CELL; y < Math.min(h, j1 * CELL); y++) {
      const t = (y % CELL) / CELL;
      const row = (y & 3) * 4; // of BAYER, for the light
      const row2 = ((y + 2) & 3) * 4; // the hue uses another, so they do not line up
      let o = ((y / CELL) | 0) * across;
      let l = light[o] + (light[o + across] - light[o]) * t;
      let c = hue[o] + (hue[o + across] - hue[o]) * t;
      for (let x = 0, p = y * w; x < w; ) {
        o++;
        const l1 = light[o] + (light[o + across] - light[o]) * t;
        const c1 = hue[o] + (hue[o + across] - hue[o]) * t;
        const dl = (l1 - l) / CELL, dc = (c1 - c) / CELL;
        for (const end = Math.min(w, x + CELL); x < end; x++, p++, l += dl, c += dc) {
          let step = (l + BAYER[row + (x & 3)]) | 0;
          if (step > 7) step = 7;
          pixels[p] = lookup[(((c + BAYER[row2 + ((x + 1) & 3)]) | 0) << 3) + step];
        }
        l = l1;
        c = c1;
      }
    }
    sg.putImageData(image, 0, 0, 0, j0 * CELL, w, (j1 - j0) * CELL);
  }

  // ---- faint stars, scattered where the sky is bright --------------------
  const faint = [];
  function scatter() {
    const random = Sky.random(11);
    while (faint.length < Math.max(FAINT_STARS, FAINT_STARS_ZOOMED)) {
      const side = Math.floor(random() * 6);
      const a = random(), b = random();
      const brightness =
        box[((side * ROW + Math.round(b * SIDE)) * ROW + Math.round(a * SIDE)) * 2];
      const [x, y] = [a * 2 - 1, b * 2 - 1];
      // The box's corners are further away, so they would otherwise get too many.
      if (random() < (brightness / 6) * Math.pow(1 + x * x + y * y, -1.5)) {
        faint.push(direction(side, x, y));
      }
    }
  }

  // ---- the layer ---------------------------------------------------------
  let last = ""; // screen size on the last frame
  let band = 0; // which band to repaint next
  let before = null; // where three points of the screen pointed on the last frame
  let focus = -1;
  const spot = { x: 0, y: 0 };

  Sky.addLayer({
    name: "background",
    scene: "field",
    z: 0,
    init() {
      paintBox();
      scatter();
    },
    draw(g, view) {
      const size = view.w + "x" + view.h;
      const fresh = size !== last;
      if (fresh) {
        resize(view);
        last = size;
      }

      // Has the picture moved noticeably since the last frame (zooming, dragging)?
      const now = [
        view.unproject(0, 0),
        view.unproject(view.w, view.h),
        view.unproject(view.w / 2, view.h / 2),
      ];
      const moved = !before || Math.max(
        ...now.map((v, i) =>
          Math.hypot(v[0] - before[i][0], v[1] - before[i][1], v[2] - before[i][2])
        )
      ) * view.scale;

      const rows = down - 1;
      if (fresh || moved > 0.3 || focus !== view.focus) {
        paint(view, 0, rows);
      } else {
        // More bands at once when the sky turns faster, so they never drift apart.
        const count = Sky.clamp(Math.ceil((moved * BANDS) / 0.6), 1, BANDS);
        for (let i = 0; i < count; i++) {
          paint(view, Math.floor((rows * band) / BANDS), Math.floor((rows * (band + 1)) / BANDS));
          band = (band + 1) % BANDS;
        }
      }
      before = now;
      focus = view.focus;
      g.drawImage(screen, 0, 0);

      const count = Sky.lerp(FAINT_STARS, FAINT_STARS_ZOOMED, view.focus);
      for (let i = 0; i < count; i++) {
        if (!view.project(faint[i], spot)) continue;
        const x = Math.round(spot.x);
        const y = Math.round(spot.y);
        if (x < 0 || y < 0 || x >= view.w || y >= view.h) continue;
        g.fillStyle = FAINT_STAR_COLORS[i % 3];
        g.fillRect(x, y, 1, 1);
      }
    },
  });
})();
