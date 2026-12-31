// A sea of dunes, and a caravan that walks all the way round its small world once a day.
// The dunes are a real height field, and every pixel looks at one spot of it. That is worked out
// when the world opens; after that mostly the light moves: the sun, the shadows it throws from
// dune to dune, and the colours of the day.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, fbm, hex, pack, BAYER, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const DAY = 120; // seconds from one late morning to the next
  const DITHER = 0.55; // how much neighbouring colours are mixed. 0 = flat patches
  const WIND = 24; // art pixels a second, always to the right

  // The colours of the day. `at` is in seconds. Each has
  //   sky: from the top down to the horizon,
  //   lit: sand in the sun, from light that only grazes it to light that falls straight on it,
  //   dark: sand in the shade, from the deepest to where the ground around it lights it up,
  //   haze: what everything far away turns into, and how much of it,
  //   dust: sand in the air,  sun: its disc,  stone: from the shade to the sun.
  const COLOURS = [
    {
      at: 0, // late morning
      sky: ["#3f9dbb", "#5cb0c2", "#80c4c9", "#a6d6cf", "#cbe5d6", "#e8f0dd", "#f9f5e4"],
      lit: ["#b9663f", "#d58548", "#eaa65a", "#f6c67c", "#fce0a6", "#fff3d0"],
      dark: ["#2a2a6c", "#393a86", "#504f9e", "#7468b0"],
      haze: ["#f0e6d2", 0.8], dust: "#ffe9bd", sun: "#fffbe8",
      stone: ["#2f3163", "#4f5488", "#8d8aa8", "#c6b9ae", "#efe2c6"],
    },
    {
      at: 22, // the white middle of the day
      sky: ["#58abc4", "#7bbfcb", "#9dd0d1", "#bfdfd8", "#dbeadf", "#eff3e5", "#fbf8ec"],
      lit: ["#cd8a5c", "#e2aa70", "#f1c88e", "#f9dfb0", "#fdf0cf", "#fffae8"],
      dark: ["#3b3f8c", "#4e53a0", "#686bb2", "#8f86c0"],
      haze: ["#f8f1e0", 1], dust: "#fff4d8", sun: "#fffdf2",
      stone: ["#43477c", "#676c9c", "#a19fb6", "#d6cbbd", "#f8efda"],
    },
    {
      at: 45, // the long afternoon
      sky: ["#4f8db4", "#7ba9bb", "#a8c0b6", "#cfcfa9", "#ebd69a", "#f7dd96", "#fce7a6"],
      lit: ["#a24a2b", "#c6652f", "#e08439", "#f1a54b", "#fac566", "#ffe28f"],
      dark: ["#2a2064", "#3c2d7e", "#574293", "#80599c"],
      haze: ["#f3cf93", 0.75], dust: "#ffd98a", sun: "#fff6c9",
      stone: ["#2f285f", "#524478", "#8f6f86", "#cf9f78", "#f7cf8c"],
    },
    {
      at: 61, // a red sun in the dust
      sky: ["#56487f", "#80558a", "#ad6181", "#d2726c", "#e98a58", "#f5a751", "#fbc35d"],
      lit: ["#7e2638", "#a83639", "#cd4c3a", "#e6693f", "#f58c4a", "#ffb660"],
      dark: ["#1d1652", "#2c1f68", "#472b79", "#6e3c82"],
      haze: ["#dc8257", 0.75], dust: "#fba352", sun: "#ffdf86",
      stone: ["#211848", "#3c2860", "#6e3c68", "#b4585a", "#f3935a"],
    },
    {
      at: 72, // dusk
      sky: ["#171d4e", "#272a64", "#40387a", "#634789", "#91588a", "#c07083", "#e2957f"],
      lit: ["#4a2a62", "#5c3468", "#76406f", "#985075", "#bd6878", "#dc8880"],
      dark: ["#121142", "#1b1853", "#2a2163", "#402c70"],
      haze: ["#8a5583", 0.7], dust: "#c07a86", sun: "#f0503c",
      stone: ["#12113a", "#211b4c", "#3a2a62", "#66406f", "#a35c7c"],
    },
    {
      at: 81, // night
      sky: ["#060a22", "#090f2e", "#0d163b", "#131f4a", "#1b2a59", "#273968", "#374d79"],
      lit: ["#1a2356", "#212d65", "#2b3a76", "#384b88", "#49609b", "#6480b2"],
      dark: ["#090c2b", "#0d1238", "#121945", "#192253"],
      haze: ["#22325f", 0.6], dust: "#5a72a4", sun: "#b03040",
      stone: ["#090d2a", "#10163c", "#1c2654", "#33447a", "#5d74a6"],
    },
    {
      at: 99,
      sky: ["#070b26", "#0b1233", "#111a42", "#1a2653", "#273464", "#3b4675", "#565b86"],
      lit: ["#1a2356", "#212d65", "#2b3a76", "#384b88", "#49609b", "#6480b2"],
      dark: ["#090c2b", "#0d1238", "#121945", "#192253"],
      haze: ["#2b3a68", 0.6], dust: "#5a72a4", sun: "#e06a60",
      stone: ["#090d2a", "#10163c", "#1c2654", "#33447a", "#5d74a6"],
    },
    {
      at: 107, // a pink dawn
      sky: ["#3a4c8e", "#6568a5", "#9684b5", "#c69eb9", "#ebb7b4", "#fad0b4", "#ffe6c2"],
      lit: ["#99496a", "#bd6476", "#dc8682", "#f1aa92", "#fbccab", "#ffe8cc"],
      dark: ["#23235f", "#353179", "#504590", "#745da6"],
      haze: ["#efb9b0", 0.75], dust: "#ffd2b4", sun: "#fff0d0",
      stone: ["#282758", "#474176", "#86709a", "#c999a0", "#f8d0b4"],
    },
  ];

  // Where the light comes from: [seconds, degrees to the right of straight ahead, degrees up].
  // The night has a moon that never comes into the picture.
  const SUN = [[-18, -58, -3], [-13, -63, 1], [-6, -70, 11], [0, -76, 19], [10, -88, 29], [22, -180, 44],
    [34, -268, 33], [45, -290, 23], [55, -322, 13], [63, -336, 5.5], [72, -341.5, -2.5]];
  const MOON = [[72, -60, -2], [80, -58, 14], [90, -52, 27], [102, -44, 36]];

  const SKY = 40, STONE = 48, WARM = 54, DUST = 58, DISC = 59; // where their colours start.
  // Sand has the first forty: four distances of ten each, four in the shade and then six in the sun.

  // ---- the lie of the land -----------------------------------------------
  // The crest of a dune is a line of points [right, away, height], and the sand falls off on both
  // sides: steeply on the side away from the wind, gently on the other. One unit is about a metre.
  const WIDE = {
    zoom: 1.333, horizon: 0.36, eye: [0, 26],
    // what lies over the hand and can be blown away
    cover: { points: [[-150, 222, 0], [-96, 196, 16], [-48, 160, 29], [-12, 134, 40], [6, 120, 33], [2, 108, 25], [-3, 98, 18], [8, 88, 12], [22, 80, 7], [40, 72, 0]], gentle: 2.3 },
    crests: [
      { points: [[-190, 92, 0], [-130, 80, 7], [-84, 74, 9], [-54, 84, 9], [-24, 76, 8], [2, 68, 6], [22, 74, 7], [46, 86, 11], [72, 78, 10], [112, 88, 8], [170, 82, 0]], gentle: 3.2 },
      { points: [[-110, 76, 0], [-64, 62, 9], [-38, 56, 9], [-20, 45, 7], [-14, 34, 4], [-6, 20, 0]], gentle: 3 },
      { points: [[30, 236, 0], [66, 200, 24], [92, 172, 33], [84, 150, 22], [100, 132, 14], [118, 112, 0]], gentle: 2.6 },
      { points: [[-330, 330, 0], [-220, 290, 34], [-178, 256, 44], [-186, 226, 30], [-156, 200, 16], [-140, 176, 0]], gentle: 2.6 },
    ],
    hand: [-7, 126],
  };

  // Smooth curve through values, at `t` from 0 to their number - 1.
  function through(values, t) {
    const i = clamp(Math.floor(t), 0, values.length - 2);
    const f = t - i;
    const b = values[i], c = values[i + 1];
    const a = values[i - 1] ?? 2 * b - c, d = values[i + 2] ?? 2 * c - b;
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }

  const CUTS = 160;
  function makeDune({ points, gentle }) {
    const [x0, z0] = points[0], [x1, z1] = points[points.length - 1];
    const length = Math.hypot(x1 - x0, z1 - z0);
    const dx = (x1 - x0) / length, dz = (z1 - z0) / length;
    const across = new Float32Array(CUTS + 2), high = new Float32Array(CUTS + 2), lean = new Float32Array(CUTS + 2);
    const [xs, zs, hs] = [0, 1, 2].map((k) => points.map((p) => p[k]));
    // the curve is walked in small steps and noted down at even distances along the straight line
    for (let i = 0, next = 0; i <= 2000 && next <= CUTS; i++) {
      const t = (i / 2000) * (points.length - 1);
      const x = through(xs, t) - x0, z = through(zs, t) - z0;
      const u = x * dx + z * dz;
      while (next <= CUTS && u >= (next / CUTS) * length - 1e-3) {
        across[next] = z * dx - x * dz;
        high[next++] = Math.max(0, through(hs, t));
      }
    }
    across[CUTS + 1] = across[CUTS];
    for (let i = 0; i <= CUTS; i++) {
      const slope = ((across[Math.min(CUTS, i + 1)] - across[Math.max(0, i - 1)]) * CUTS) / (2 * length);
      lean[i] = 1 / Math.sqrt(1 + slope * slope);
    }
    return { x0, z0, dx, dz, length, across, high, lean, gentle, steep: 1.75 };
  }

  MOTES.add({
    id: "dunes",
    title: "a very long walk",
    hint: "ask the wind what the sand is holding",
    glow: "#ffd08a",
    open(canvas, { w, h, reduced, done, found }) {
      const pic = screen(canvas);
      const data = pic.data;
      const all = w * h;
      const view = WIDE;
      const focal = h * view.zoom * Math.pow(w / h / 1.6, 0.35);
      const horizon = Math.round(h * view.horizon);
      const [eyeX, eyeY] = view.eye;
      const dunes = view.crests.map(makeDune);
      const cover = makeDune(view.cover);

      // How high the sand is at a place. It also leaves in `fromCrest` how far the nearest crest
      // is: below zero on the gentle side.
      let fromCrest = 0;
      function dune(o, x, z) {
        const px = x - o.x0, pz = z - o.z0;
        const u = px * o.dx + pz * o.dz;
        if (u <= 0 || u >= o.length) return 0;
        // a mix of three neighbours that has no corners, or the light would show them
        const at = (u / o.length) * CUTS + 0.5, i = at | 0, f = at - i;
        const a = 0.5 * (1 - f) * (1 - f), c = 0.5 * f * f, b = 1 - a - c;
        const p = i > 0 ? i - 1 : 0;
        const high = o.high[p] * a + o.high[i] * b + o.high[i + 1] * c;
        const line = o.across[p] * a + o.across[i] * b + o.across[i + 1] * c;
        const d = (pz * o.dx - px * o.dz - line) * (o.lean[p] * a + o.lean[i] * b + o.lean[i + 1] * c);
        const away = d < 0 ? -d / (high * o.gentle) : d / (high * o.steep);
        if (away >= 1) return 0;
        fromCrest = d;
        return high * (d < 0 ? (1 - away) * Math.sqrt(1 - away) : Math.pow(1 - away, 1.15));
      }
      const swell = (x, z) => 1.3 * Math.sin(x * 0.031 + 1.3 * Math.sin(z * 0.023)) + 0.8 * Math.sin(z * 0.05 + x * 0.013);
      function ground(x, z) {
        let top = 0, near = 99;
        for (let n = 0; n < dunes.length; n++) {
          const here = dune(dunes[n], x, z);
          if (here > top) {
            top = here;
            near = fromCrest;
          }
        }
        // the sea of dunes behind: wave after wave, each a little bigger, with a sharp edge
        if (z > 130) {
          const wave = Math.log(z) * 7.5 + 0.55 * Math.sin((x / z) * 9 + z * 0.004) + 0.3 * Math.sin((x / z) * 23 + 1.7);
          const n = Math.floor(wave), f = wave - n;
          const big = 0.5 + 0.5 * Math.sin((x / z) * (5 + (n % 3)) + n * 2.4);
          const saw = f < 0.62 ? f / 0.62 : (1 - f) / 0.38;
          const sea = smooth(130, 230, z) * z * 0.03 * (0.25 + 0.75 * big) * saw * Math.sqrt(saw);
          if (sea > top) {
            top = sea;
            near = (0.62 - f) * z * 0.13;
          }
        }
        fromCrest = near;
        return swell(x, z) + top;
      }
      const dug = () => 0;
      const surface = (x, z) => {
        const a = ground(x, z), near = fromCrest;
        const b = dune(cover, x, z) - dug(x, z) + swell(x, z);
        if (b > a) return b;
        fromCrest = near;
        return a;
      };

      // ---- what every pixel looks at ----------------------------------------
      const X = new Float32Array(all), Y = new Float32Array(all), Z = new Float32Array(all).fill(1e6);
      const NX = new Float32Array(all), NY = new Float32Array(all), NZ = new Float32Array(all);
      const kind = new Uint8Array(all); // 0 sky, 1 sand, 2 stone
      const far = new Uint8Array(all); // which of the four distances, times ten
      const edge = new Float32Array(all).fill(99); // pixels to the crest
      function column(x) {
        const side = (x + 0.5 - w / 2) / focal;
        let top = h; // the highest row that has sand already
        let z = (eyeY - 12) / ((h - horizon) / focal), was = z, wasY = 1e9, wasH = 0;
        while (z < 1500 && top > 0) {
          const high = surface(eyeX + side * z, z);
          const y = horizon + ((eyeY - high) * focal) / z;
          while (y <= top - 0.5 && top > 0) {
            top--;
            const f = wasY > 1e8 ? 1 : clamp((wasY - top - 0.5) / (wasY - y));
            const i = top * w + x;
            Z[i] = was + (z - was) * f;
            X[i] = eyeX + side * Z[i];
            Y[i] = wasH + (high - wasH) * f;
            kind[i] = 1;
          }
          was = z;
          wasY = y;
          wasH = high;
          z *= 1.0045;
        }
      }
      function feel(i) {
        const px = X[i], pz = Z[i], e = 0.0008 * pz;
        const high = surface(px, pz);
        const d = fromCrest;
        let sx = (surface(px + e, pz) - high) / e, sz = (surface(px, pz + e) - high) / e;
        edge[i] = (d * focal) / pz;
        // ripples, as long as they are bigger than a few pixels
        const size = smooth(150, 60, pz) * (d < 0 ? 1 : 0.2) * 0.16;
        if (size > 0) {
          const bend = 2.2 * Math.sin(px * 0.13 + Math.sin(pz * 0.17)) + 1.1 * Math.sin(pz * 0.31 + px * 0.07);
          const wave = Math.cos((px * 0.55 + pz * 0.83) * 2.2 + bend) * size;
          sx += wave * 0.6;
          sz += wave * 0.8;
        }
        const n = 1 / Math.sqrt(1 + sx * sx + sz * sz);
        NX[i] = -sx * n;
        NY[i] = n;
        NZ[i] = -sz * n;
        const [x, y] = [i % w, (i / w) | 0];
        const away = clamp(Math.log(pz / 90) / Math.log(10)) * 3;
        far[i] = 10 * Math.min(3, Math.floor(away + 0.5 + (BAYER[((y + 3) & 7) * 8 + ((x + 5) & 7)] - 0.5) * 0.4));
      }
      for (let x = 0; x < w; x++) column(x);
      for (let i = 0; i < all; i++) if (kind[i] === 1) feel(i);

      // ---- the hand ----------------------------------------------------------
      // Balls of stone in rows, each drawn as a disc that knows how far away its surface is.
      // `open` goes from 0, a fist with one finger that never quite closed, to 1.
      const [HZ, HX, HY, HN, HT] = [1e6, 0, 0, 0, 0].map((v) => new Float32Array(all).fill(v));
      const [handX, handZ] = view.hand, handY = 3, BIG = 1.22;
      const TILT = 0.9, TURN = 0.3;
      const FINGERS = [ // where it starts across the palm and along it, how long, how thick, and its bends shut and open
        [-7.4, 18.6, 16.5, 2.9, [0.35, 1.0, 1.5], [-0.12, 0.1, 0.3], -0.2],
        [-2.5, 20, 18.8, 3.1, [1.25, 2.9, 4.1], [-0.18, 0.02, 0.2], -0.05],
        [2.6, 19.4, 17.6, 3, [1.35, 3.0, 4.2], [-0.12, 0.1, 0.32], 0.08],
        [7.2, 17, 13.6, 2.6, [1.45, 3.1, 4.2], [-0.02, 0.22, 0.45], 0.26],
      ];
      const stone = { left: w, right: 0, top: h, bottom: 0 };
      // a place in the hand (across, along, out of the palm) as a place in the world
      const place = (a, b, c) => {
        const up = b * Math.sin(TILT) + c * Math.cos(TILT), back = b * Math.cos(TILT) - c * Math.sin(TILT);
        return [handX + BIG * (a * Math.cos(TURN) + back * Math.sin(TURN)), handY + BIG * up, handZ + BIG * (back * Math.cos(TURN) - a * Math.sin(TURN))];
      };
      function ball([cx, cy, cz], r, tone) {
        const k = focal / cz, sx = w / 2 + (cx - eyeX) * k, sy = horizon + (eyeY - cy) * k, pr = r * k;
        const x0 = Math.max(0, Math.ceil(sx - pr - 0.5)), x1 = Math.min(w - 1, Math.floor(sx + pr - 0.5));
        const y0 = Math.max(0, Math.ceil(sy - pr - 0.5)), y1 = Math.min(h - 1, Math.floor(sy + pr - 0.5));
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const nx = (x + 0.5 - sx) / pr, ny = (sy - y - 0.5) / pr, rest = 1 - nx * nx - ny * ny;
            if (rest <= 0) continue;
            const nz = -Math.sqrt(rest), z = cz + r * nz, i = y * w + x;
            if (z >= HZ[i]) continue;
            [HZ[i], HX[i], HY[i], HN[i], HT[i]] = [z, nx, ny, nz, tone];
          }
        }
        stone.left = Math.min(stone.left, x0);
        stone.right = Math.max(stone.right, x1);
        stone.top = Math.min(stone.top, y0);
        stone.bottom = Math.max(stone.bottom, y1);
      }
      const layers = (v) => 0.16 * noise(v * 0.9, 3.7) + 0.1 * noise(v * 2.7, 9.1); // the stone was laid down in layers
      function drawHand(open) {
        for (let y = stone.top; y <= stone.bottom; y++) HZ.fill(1e6, y * w + stone.left, y * w + stone.right + 1);
        for (let b = -4; b <= 19; b += 0.8) {
          for (let a = -8.6; a <= 8.6; a += 0.9) {
            const side = a / 8.6, end = clamp((b - 13) / 6);
            const lowest = 19 - 3.2 * side * side - (side > 0 ? 1.4 * side : 0);
            if (b > lowest) continue;
            const wide = 0.72 + 0.28 * smooth(-4, 12, b);
            ball(place(a * wide, b, -3.6 - 1.6 * (1 - side * side) * smooth(0, 8, b) * (1 - end)), BIG * 3.3, layers(b));
          }
        }
        for (const [a, b, long, thick, shut, wide, lean] of FINGERS) {
          let [x, y, z] = [a, b - 1.5, -2.6], at = 0;
          for (let part = 0; part < 3; part++) {
            const bend = lerp(shut[part], wide[part], open), span = long * [0.44, 0.31, 0.25][part];
            const steps = Math.ceil(span / 0.55);
            for (let n = 0; n < steps; n++) {
              const f = n / steps, whole = (at + f * span) / long;
              const joint = part > 0 && n < 1 ? -0.5 : 0;
              ball(place(x, y, z), BIG * thick * (1 - 0.2 * whole + 0.06 * Math.cos(f * TAU)), layers(a * 7 + whole * long) + joint);
              x += (Math.sin(lean * open) * span) / steps;
              y += (Math.cos(bend) * span) / steps;
              z += (Math.sin(bend) * span) / steps;
            }
            at += span;
          }
        }
        // the thumb, and the soft part of the palm it grows from
        let [x, y, z] = [-6.5, 2, -1.5];
        for (let part = 0; part < 3; part++) {
          const span = [7.5, 7, 5.5][part], steps = Math.ceil(span / 0.55);
          const out = lerp([-0.5, 0.35, 1.0][part], [-1.0, -0.62, -0.42][part], open), fore = lerp([0.4, 0.9, 0.5][part], [0.25, 0.2, 0.1][part], open);
          for (let n = 0; n < steps; n++) {
            const f = n / steps;
            ball(place(x, y, z), BIG * (part === 0 ? 4.6 - 1.3 * f : 3.3 - 0.35 * part - 0.3 * f + 0.15 * Math.cos(f * TAU)), layers(60 + part * 6 + f * 6) + (part > 1 && n < 1 ? -0.5 : 0));
            x += (Math.sin(out) * Math.cos(fore) * span) / steps;
            y += (Math.cos(out) * Math.cos(fore) * span) / steps;
            z += (Math.sin(fore) * span) / steps;
          }
        }
      }
      drawHand(window.OPEN ?? 0);
      for (let i = 0; i < all; i++) {
        if (HZ[i] >= Z[i] && !window.BARE || HZ[i] > 1e5) continue;
        kind[i] = 2;
        Z[i] = HZ[i];
        X[i] = eyeX + ((i % w) + 0.5 - w / 2) * HZ[i] / focal;
        Y[i] = eyeY + (horizon - ((i / w) | 0) - 0.5) * HZ[i] / focal;
        [NX[i], NY[i], NZ[i]] = [HX[i], HY[i], HN[i]];
      }

      // ---- shadows -----------------------------------------------------------
      // A map of the land from above. The light is swept across it row by row, and each place
      // keeps how high the shadow stands over it.
      const GRID = 1.1;
      const mapZ = 40, deep = 270;
      const mapX = -Math.ceil((w / 2 / focal) * 320) - 10, broad = Math.ceil((-2 * mapX) / GRID);
      const [land, shade, cast] = [0, 1, 2].map(() => new Float32Array(broad * deep));
      function survey(k, j) {
        const x = mapX + k * GRID, z = mapZ + j * GRID;
        const high = surface(x, z);
        // a crest runs between the places of this map, so its neighbours stand in for it
        land[j * broad + k] = high + (Math.abs(fromCrest) < GRID * 0.75 ? Math.abs(fromCrest) * 0.5 : 0);
      }
      for (let j = 0; j < deep; j++) for (let k = 0; k < broad; k++) survey(k, j);
      function sweep() {
        const sideways = Math.abs(light.x) > Math.abs(light.z);
        const [lines, count, step, next] = sideways ? [broad, deep, 1, broad] : [deep, broad, broad, 1];
        const main = sideways ? light.x : light.z, other = sideways ? light.z : light.x;
        const back = main > 0 ? 1 : -1; // the light comes from there
        const shift = other / Math.abs(main), drop = (light.y / Math.abs(main)) * GRID;
        for (let n = 0; n < lines; n++) {
          const line = back > 0 ? lines - 1 - n : n;
          const row = line * step, before = (line + back) * step;
          for (let k = 0; k < count; k++) {
            const i = row + k * next;
            let v = land[i];
            if (n > 0) {
              const at = k + shift, a = Math.floor(at);
              const p = a < 0 ? 0 : a > count - 2 ? count - 2 : a;
              const q = before + p * next;
              const s = shade[q] + (shade[q + next] - shade[q]) * (at - p < 0 ? 0 : at - p > 1 ? 1 : at - p) - drop;
              cast[i] = s;
              if (s > v) v = s;
            } else cast[i] = -99;
            shade[i] = v;
          }
        }
      }

      // ---- light -------------------------------------------------------------
      const index = new Uint8Array(all); // the colour of every pixel, as a place in the palette
      const palette = new Uint32Array(64);
      const light = { x: 0, y: 1, z: 0, up: 0, night: 0, sunX: 0, sunY: 0, sun: true };
      function aim(clock) {
        const list = clock > 72 && clock < 102 ? MOON : SUN;
        const c = list === SUN && clock > 72 ? clock - DAY : clock;
        let i = 0;
        while (i < list.length - 2 && c > list[i + 1][0]) i++;
        const t = i + clamp((c - list[i][0]) / (list[i + 1][0] - list[i][0]));
        const az = (through(list.map((p) => p[1]), t) * TAU) / 360, up = (through(list.map((p) => p[2]), t) * TAU) / 360;
        light.x = Math.sin(az) * Math.cos(up);
        light.y = Math.sin(up);
        light.z = Math.cos(az) * Math.cos(up);
        light.up = up;
        light.sunX = w / 2 + (light.z > 0.2 ? (focal * light.x) / light.z : 9999);
        light.sunY = horizon - (focal * light.y) / Math.max(0.2, light.z);
        light.night = smooth(74, 82, clock) * smooth(105, 99, clock);
        light.sun = list === SUN;
      }

      function shadeRows(from, by) {
        const { x: lx, y: ly, z: lz, up } = light;
        const most = 1 / Math.sin(Math.min(1.5, Math.max(0, up) + 0.42));
        for (let y = from; y < h; y += by) {
          for (let x = 0, i = y * w; x < w; x++, i++) {
            const mix = 0.5 + (BAYER[(y & 7) * 8 + (x & 7)] - 0.5) * DITHER;
            if (kind[i] === 0) {
              let v = Math.pow((y + 0.5) / (horizon + 8), 1.1);
              if (light.sun && light.sunX < w * 2) {
                const dx = (x - light.sunX) * 0.7, dy = y - light.sunY;
                v += 0.3 * Math.exp(-(dx * dx + dy * dy) / 1800);
              }
              index[i] = SKY + Math.min(6, Math.floor(clamp(v) * 6 + mix));
              continue;
            }
            const dot = NX[i] * lx + NY[i] * ly + NZ[i] * lz;
            let lit = dot > 0 && up > -0.02;
            const px = X[i], py = Y[i], pz = Z[i];
            if (lit) {
              const gx = (px - mapX) / GRID, gz = (pz - mapZ) / GRID;
              if (gx >= 0 && gz >= 0 && gx < broad - 1 && gz < deep - 1) {
                const a = gx | 0, b = gz | 0, f = gx - a, g = gz - b, q = b * broad + a;
                const s = (cast[q] * (1 - f) + cast[q + 1] * f) * (1 - g) + (cast[q + broad] * (1 - f) + cast[q + broad + 1] * f) * g;
                if (s > py + 0.3) lit = false;
              }
            }
            if (kind[i] === 2) {
              const v = lit ? 0.42 + dot * 0.75 + HT[i] : 0.1 + 0.3 * (NY[i] * 0.5 + 0.5) + HT[i] * 0.6;
              index[i] = STONE + Math.min(4, Math.floor(clamp(v) * 4 + mix));
              continue;
            }
            if (lit) {
              index[i] = far[i] + 4 + Math.min(5, Math.floor(clamp(dot * most) * 5 + mix));
            } else {
              const d = Math.abs(edge[i]);
              const v = 0.1 + 0.55 * Math.min(1, d / 60) + (NY[i] - 0.8) * 1.2;
              index[i] = far[i] + Math.min(3, Math.floor(clamp(v) * 3 + mix));
            }
          }
        }
      }

      const keys = COLOURS.map((c) => ({
        at: c.at,
        list: [...c.sky, ...c.lit, ...c.dark, c.haze[0], c.dust, c.sun, ...c.stone].map(hex),
        haze: c.haze[1],
      }));
      const now = Array.from({ length: 25 }, () => [0, 0, 0]);
      const blend = (a, b, t) => pack([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]);
      function paint(clock) {
        let i = keys.length - 1;
        while (i > 0 && keys[i].at > clock) i--;
        const a = keys[i], b = keys[(i + 1) % keys.length];
        const t = smooth(0, 1, (clock - a.at) / ((b.at || DAY) - a.at));
        for (let k = 0; k < now.length; k++) for (let c = 0; c < 3; c++) now[k][c] = lerp(a.list[k][c], b.list[k][c], t);
        const haze = lerp(a.haze, b.haze, t);
        const fog = now[17];
        for (let band = 0; band < 4; band++) {
          const much = [0, 0.3, 0.58, 0.8][band] * haze;
          for (let k = 0; k < 10; k++) palette[band * 10 + k] = blend(now[k < 4 ? 13 + k : 3 + k], fog, much);
        }
        for (let k = 0; k < 7; k++) palette[SKY + k] = blend(now[k], now[k], 0);
        for (let k = 0; k < 5; k++) palette[STONE + k] = blend(now[20 + k], fog, haze * 0.12);
        palette[DUST] = blend(now[18], now[18], 0);
        palette[DISC] = blend(now[19], now[19], 0);
      }

      let count = 0;
      aim(0);
      sweep();
      shadeRows(0, 1);

      return {
        frame(t, dt, pointer) {
          const clock = t % DAY;
          aim(clock);
          if (count++ % 8 === 0) sweep();
          shadeRows([0, 4, 2, 6, 1, 5, 3, 7][count & 7], 8);
          paint(clock);
          for (let i = 0; i < all; i++) data[i] = palette[index[i]];
          pic.show();
        },
      };
    },
  });
})();
