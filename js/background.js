// The dark blue night behind the stars, in both scenes: soft patches of haze and the
// pale band of the Milky Way where it really is, as flat colours dithered together,
// and some faint stars in the field scene.
//
// How it works: the light of the whole sky is worked out once, at startup, on the
// six sides of a box around us. Every frame then looks up which bit of that box is
// behind each pixel and picks one of the colours below.
(function () {
  // ---- things worth tuning -----------------------------------------------
  // The only colours used, dark to bright. The last three are for the Milky Way: its
  // light is a slightly blue white, laid thinly over the night.
  const COLORS = [...Sky.palette.night.slice(0, 4), "#22305c", "#2d3c69", "#3b4a75"];
  const HAZE = 1.6; // how bright the haze gets, in steps of the colours above
  const MILKY_WAY = 4.2; // how many steps the brightest part of the Milky Way adds
  const ZOOMED = 0.6; // how much of it is left when zoomed in

  const FAINT_STARS = 700; // tiny extra stars over the whole sky
  const FAINT_STARS_ZOOMED = 6000; // the same when zoomed in, where only a few fit on screen
  const FAINT_STAR_COLORS = ["#36467a", "#44548c", "#5b5c90"];

  const SIDE = 64; // detail of the sky, per side of the box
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
  const slope = (h, x, y, z) => {
    h &= 15;
    const u = h < 8 ? x : y;
    const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
    return (h & 1 ? -u : u) + (h & 2 ? -v : v);
  };

  // Perlin noise, about -1 to 1.
  function noise(x, y, z) {
    const [X, Y, Z] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    x -= X;
    y -= Y;
    z -= Z;
    // The random slope at one of the eight corners around this point.
    const at = (i, j, k) => {
      const n = hash[(hash[(hash[(X + i) & 255] + Y + j) & 255] + Z + k) & 255];
      return slope(n, x - i, y - j, z - k);
    };
    const across = (j, k) => Sky.lerp(at(0, j, k), at(1, j, k), smooth(x));
    const up = (k) => Sky.lerp(across(0, k), across(1, k), smooth(y));
    return Sky.lerp(up(0), up(1), smooth(z));
  }

  // ---- how bright the sky is in a direction, in colour steps -------------
  const GALAXY_NORTH = Sky.vec(192.86, 27.13);
  const GALAXY_CENTRE = Sky.vec(266.4, -28.94);
  const GALAXY_EAST = Sky.cross(GALAXY_NORTH, GALAXY_CENTRE);
  const bump = (x, width) => Math.exp(-(x * x) / (width * width));

  function lightAt(v) {
    const [x, y, z] = v;
    const lumps = noise(x * 1.5, y * 1.5, z * 1.5) + 0.55 * noise(x * 3.15 + 9, y * 3.15, z * 3.15);
    const haze = Sky.clamp(0.55 + 0.85 * lumps, 0.1, 1.2);

    // Degrees along the Milky Way from its centre, and away from its middle line,
    // which wanders a little.
    const along = Math.atan2(Sky.dot(v, GALAXY_EAST), Sky.dot(v, GALAXY_CENTRE)) / Sky.RAD;
    const away = Math.asin(Sky.clamp(Sky.dot(v, GALAXY_NORTH), -1, 1)) / Sky.RAD
      + 3 * noise(x * 3, y * 3, z * 3 + 5);
    // Widest and brightest at the centre, with bright stretches in Cygnus and Carina.
    const width = 9 + 7 * bump(along, 40);
    const bright =
      0.42 + 0.58 * bump(along, 60) + 0.14 * bump(along - 75, 16) + 0.2 * bump(along + 73, 18);
    return HAZE * haze + MILKY_WAY * bright * bump(away, width);
  }

  // ---- painting it onto the box ------------------------------------------
  // Each side holds (SIDE + 1)² points, so neighbouring sides share their edges.
  const ROW = SIDE + 1;
  const box = new Float32Array(6 * ROW * ROW);

  function paintBox() {
    for (let side = 0, o = 0; side < 6; side++) {
      const s = side & 1 ? -1 : 1;
      for (let j = 0; j <= SIDE; j++) {
        for (let i = 0; i <= SIDE; i++, o++) {
          const a = (i / SIDE) * 2 - 1;
          const b = (j / SIDE) * 2 - 1;
          box[o] = lightAt(Sky.unit(side < 2 ? [s, a, b] : side < 4 ? [a, s, b] : [a, b, s]));
        }
      }
    }
  }

  // ---- drawing -----------------------------------------------------------
  // Every colour as a canvas pixel: a single number, 0xAABBGGRR.
  const inks = Uint32Array.from(COLORS, (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return 0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16);
  });

  const screen = document.createElement("canvas");
  const sg = screen.getContext("2d");
  let image, pixels;
  let across, down; // how many cell corners fit on screen
  let light; // what the box holds at each of them

  function resize(view) {
    screen.width = view.w;
    screen.height = view.h;
    image = sg.createImageData(view.w, view.h);
    pixels = new Uint32Array(image.data.buffer);
    across = Math.ceil(view.w / CELL) + 1;
    down = Math.ceil(view.h / CELL) + 1;
    light = new Float32Array(across * down);
  }

  // Look up the box for one row of cell corners.
  function lookUpRow(view, j) {
    const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = view.R;
    const k = 1 / (2 * view.scale);
    const keep = Sky.lerp(1, ZOOMED, view.focus);
    const { chart } = view;

    for (let i = 0, o = j * across; i < across; i++, o++) {
      // The direction behind this point: view.unproject, written out. Its length
      // does not matter here.
      let a = (i * CELL - view.cx) * k;
      let b = (view.cy - j * CELL) * k;
      const d = a * a + b * b;
      let z = (1 - d) / 2;
      if (chart) {
        const near = Sky.unstretch(d, chart);
        const n = 2 * (chart === 1 ? Math.sqrt(near) : near ** (1 - chart / 2));
        a *= n;
        b *= n;
        z = 2 * near - 1;
      }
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
      const p = (side * ROW + iv) * ROW + iu;
      const q = p + ROW;
      light[o] = keep * (
        (box[p] * (1 - u) + box[p + 1] * u) * (1 - v) +
        (box[q] * (1 - u) + box[q + 1] * u) * v
      );
    }
  }

  // Repaint rows of cells from j0 up to j1.
  function paint(view, j0, j1) {
    const { w, h } = view;
    for (let j = j0; j <= j1; j++) lookUpRow(view, j);

    for (let y = j0 * CELL; y < Math.min(h, j1 * CELL); y++) {
      const t = (y % CELL) / CELL;
      const row = (y & 3) * 4; // of BAYER
      let o = ((y / CELL) | 0) * across;
      let l = light[o] + (light[o + across] - light[o]) * t;
      for (let x = 0, p = y * w; x < w; ) {
        o++;
        const next = light[o] + (light[o + across] - light[o]) * t;
        const step = (next - l) / CELL;
        for (const end = Math.min(w, x + CELL); x < end; x++, p++, l += step) {
          pixels[p] = inks[(l + BAYER[row + (x & 3)]) | 0];
        }
        l = next;
      }
    }
    sg.putImageData(image, 0, 0, 0, j0 * CELL, w, (j1 - j0) * CELL);
  }

  // ---- faint stars -------------------------------------------------------
  const faint = [];
  function scatter() {
    const random = Sky.random(11);
    while (faint.length < Math.max(FAINT_STARS, FAINT_STARS_ZOOMED)) {
      faint.push(Sky.vec(random() * 360, Math.asin(random() * 2 - 1) / Sky.RAD));
    }
  }

  // ---- the layer ---------------------------------------------------------
  let last = ""; // screen size on the last frame
  let band = 0; // which band to repaint next
  let before = null; // where the view was on the last frame
  const spot = { x: 0, y: 0 };

  Sky.addLayer({
    name: "background",
    z: 0,
    init() {
      paintBox();
      scatter();
    },
    draw(g, view) {
      const now = [view.w, view.h].join();
      if (now !== last) {
        resize(view);
        last = now;
        before = null;
      }

      // Roughly how many pixels has the picture moved since the last frame?
      const place = [
        ...view.R.map((n) => n * view.scale * 1.5),
        view.scale * 2,
        view.cx,
        view.cy,
        view.focus * 20,
        view.chart * view.scale * 4,
      ];
      const moved = before ? Math.max(...place.map((n, i) => Math.abs(n - before[i]))) : 99;
      before = place;

      // More bands at once when the sky turns faster, so they never drift apart.
      const rows = down - 1;
      const count = Math.min(BANDS, Math.ceil((moved * BANDS) / 0.6));
      for (let i = 0; i < count; i++) {
        paint(view, Math.floor((rows * band) / BANDS), Math.floor((rows * (band + 1)) / BANDS));
        band = (band + 1) % BANDS;
      }
      g.drawImage(screen, 0, 0);

      // The chart is full enough without them.
      const shown = Sky.lerp(FAINT_STARS, FAINT_STARS_ZOOMED, view.focus) * (1 - view.chart);
      for (let i = 0; i < shown; i++) {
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
