// A sea of dunes, and a caravan that walks all the way round its small world once a day.
// The dunes are a real height field, and every pixel looks at one spot of it. That is worked out
// when the world opens; after that mostly the light moves: the sun, the shadows it throws from
// dune to dune, and the colours of the day.
//
// Under the big dune a stone hand holds the light. The pointer is wind: it draws in the sand
// everywhere, but over the hand it really carries the sand away.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, fbm, hex, pack, BAYER, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const DAY = 120; // seconds from one early morning to the next
  const START = 7; // where in it the world opens
  const DITHER = 0.55; // how much neighbouring colours are mixed. 0 = flat patches
  const WIND = 26; // art pixels a second, always to the right
  const REACH = 16; // art pixels around the pointer
  const DIG = 0.011; // how much sand a stroke takes
  const BACK = 0.008; // how much of the dune comes back in a second, and
  const KEEP = 0.8; // how much of a hole always stays open
  const ENOUGH = 0.72; // how much of the hand has to come out
  const OPENING = 7; // seconds the hand takes to open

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
      lit: ["#bd7a50", "#d69a63", "#eabd80", "#f6d6a2", "#fceac6", "#fff8e2"],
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
  const SUN = [[-18, -56, -3], [-13, -64, 1], [-6, -84, 11], [0, -102, 20], [10, -122, 29], [22, -190, 40],
    [32, -250, 36], [45, -288, 23], [55, -320, 13], [63, -335, 5.5], [72, -341.5, -2.5]];
  const MOON = [[72, -60, -2], [80, -58, 14], [90, -52, 27], [102, -44, 36]];

  const SKY = 40, STONE = 48, GIANT = 53, WARM = 55, DUST = 59, THIN = 60, DISC = 61; // where their colours start.
  // Sand has the first forty: four distances of ten each, four in the shade and then six in the sun.
  const EMBERS = ["#6d3350", "#b0573f", "#e59a55", "#f5d391"].map(hex); // the light on sand and stone
  const SPECK = pack(hex("#fffae6"));

  // ---- the lie of the land -----------------------------------------------
  // The crest of a dune is a line of points [right, away, height], and the sand falls off on both
  // sides: steeply on one, `gentle` times longer than high on the other. One unit is about a metre.
  const WIDE = {
    zoom: 1.333, horizon: 0.36, eye: [0, 26],
    // what lies over the hand and can be blown away
    cover: { points: [[-150, 222, 0], [-96, 196, 16], [-50, 160, 30], [-18, 140, 39], [2, 126, 33], [-3, 115, 25], [-8, 106, 17], [-1, 97, 10], [14, 91, 5], [36, 90, 0]], gentle: 2.3 },
    // the first one is the ridge the caravan walks on
    crests: [
      { points: [[-190, 80, 0], [-120, 68, 7], [-74, 62, 9], [-46, 70, 9], [-20, 68, 7], [2, 63, 6], [20, 69, 7], [44, 84, 11], [70, 78, 10], [112, 88, 8], [170, 82, 0]], gentle: 3.2 },
      { points: [[-90, 70, 0], [-56, 54, 9], [-36, 46, 10], [-22, 38, 8], [-10, 27, 5], [2, 14, 0]], gentle: 2.6 },
      { points: [[30, 236, 0], [66, 200, 24], [92, 172, 33], [84, 150, 22], [100, 132, 14], [118, 112, 0]], gentle: 2.6 },
      { points: [[-330, 330, 0], [-220, 290, 34], [-178, 256, 44], [-186, 226, 30], [-156, 200, 16], [-140, 176, 0]], gentle: 2.6 },
    ],
    hand: [-7, 126],
    giant: { at: 0.555, size: 1 }, // the sleeper on the horizon: where the head starts, in widths
    devil: [[104, 26], [150, 176]], // from where to where it goes, right and away
    mirage: [0.6, 0.82], // in widths
    camp: 0.42, // where the night is spent, in widths
    turn: 0, // how much farther left the sun goes down, in degrees
  };
  // A phone held upright sees less to the sides and more of the sand in front, so another dune winds
  // down there.
  const TALL = {
    ...WIDE,
    crests: [
      WIDE.crests[0],
      { points: [[-44, 72, 0], [-20, 58, 7], [-5, 50, 10], [3, 43, 9], [-3, 36, 8], [4, 29, 5], [16, 20, 0]], gentle: 2.4 },
      ...WIDE.crests.slice(2),
    ],
    giant: { at: 0.38, size: 1 },
    devil: [[30, 6], [150, 176]],
    mirage: [0.72, 0.98],
    camp: 0.5,
    turn: 13,
  };

  // ---- the caravan, drawn by hand, all walking to the right ---------------
  const CLOTH = { b: "#9c6b45", d: "#6d4634", c: "#c23a4c", o: "#2f7f9c", w: "#fbf1dc", r: "#3a4fb0", m: "#8c3a5e", k: "#2b2440", t: "#e2cfa4", T: "#b98f6a" };
  const CAMEL = [
    "..........bb.", ".....cc...bbb", "....cwcc..b..", "...bccccb.b..", "..bbbbbbbbb..", ".b.bbbbbbb...",
  ];
  const LEGS = [
    ["...b.d..b.d..", "...b.d..b.d..", "...b.d..b.d.."],
    ["...bd...bd...", "..b..d.b..d..", "..b..d.b..d.."],
    ["....bd...bd..", "....bd...bd..", "...d.b..d.b.."],
  ];
  const RIDER = [".....ww......", ".....rr......"];
  const KNEELING = [".........bb.", ".........bbb", "...cc....b..", "..cwcc..bb..", ".bccccbbbb..", "bbbbbbbbb...", ".ddddddd...."];
  const PERSON = [".w.", ".rr", ".rr", "rrr", "rrr"], STEPS = [["d.d"], [".d."], ["dd."]];
  const SITTING = ["...", ".w.", ".rr", "rrr", "rrr"];
  const TENT = [".....k......", "....tT......", "...ttTT.....", "..tttTTT....", ".tttttTTTT..", "ttttkktTTTT.", "ttttkktTTTTT"];
  const recolour = (rows, from, to) => rows.map((row) => row.replaceAll(from, to));

  // Smooth curve through values, at `t` from 0 to their number - 1.
  function through(values, t) {
    const i = clamp(Math.floor(t), 0, values.length - 2);
    const f = t - i;
    const b = values[i], c = values[i + 1];
    const a = values[i - 1] ?? 2 * b - c, d = values[i + 2] ?? 2 * c - b;
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }

  // Reads a net of numbers between its knots: a mix of three by three that has no corners.
  function soften(net, wide, gx, gz) {
    const i = gx | 0, j = gz | 0, f = gx - i, g = gz - j, q = j * wide + i;
    const a = 0.5 * (1 - f) * (1 - f), c = 0.5 * f * f, b = 1 - a - c;
    const p = q - wide, r = q + wide;
    return (net[p - 1] * a + net[p] * b + net[p + 1] * c) * 0.5 * (1 - g) * (1 - g) +
      (net[q - 1] * a + net[q] * b + net[q + 1] * c) * (0.5 + g - g * g) +
      (net[r - 1] * a + net[r] * b + net[r + 1] * c) * 0.5 * g * g;
  }

  const CUTS = 160, LEAST = 0.45;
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
      lean[i] = Math.max(LEAST, 1 / Math.sqrt(1 + slope * slope));
    }
    const steep = 1.75;
    const from = across.reduce((low, v, i) => Math.min(low, v - (high[i] * gentle) / LEAST), 0), to = across.reduce((top, v, i) => Math.max(top, v + (high[i] * steep) / LEAST), 0);
    return { x0, z0, dx, dz, length, across, high, lean, gentle, steep, from, to };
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
      const view = w > h ? WIDE : TALL;
      const focal = h * view.zoom * Math.pow(w / h / 1.6, 0.35);
      const horizon = Math.round(h * view.horizon);
      const [eyeX, eyeY] = view.eye;
      const dunes = view.crests.map(makeDune);
      const cover = makeDune(view.cover);
      const [handX, handZ] = view.hand;
      let count = 0, turn = 0; // frames, and turns of the light
      const story = { phase: done ? 3 : 0, t: 0, stirred: 0, veil: 0 }; // 0 buried, 1 the rest blows away, 2 it opens, 3 free

      // ---- the sand that is gone ---------------------------------------------
      // Which part of the dune the wind took, from 0 to 1, on a coarse net around the hand. `most` is
      // all it can take: everything over the hand, and less and less farther away.
      const NET = 2, netX = handX - 66, netZ = handZ - 70, netW = 66, netD = 68;
      const gone = new Float32Array(netW * netD), most = new Float32Array(netW * netD), record = new Float32Array(netW * netD);
      const pile = new Float32Array(netW * netD); // how much sand lies there at first
      const inner = new Uint8Array(netW * netD); // the part right above the hand, where it goes faster
      let taken = 0; // how much of the hand has come out, from 0 to 1
      function dug(x, z) {
        const gx = (x - netX) / NET + 0.5, gz = (z - netZ) / NET + 0.5;
        return gx < 1 || gz < 1 || gx >= netW - 1 || gz >= netD - 1 ? 0 : soften(gone, netW, gx, gz);
      }

      // ---- how high the sand is at a place ------------------------------------
      // It also leaves in `fromCrest` how far the nearest crest is: below zero on the gentle side.
      let fromCrest = 0;
      function dune(o, x, z) {
        const px = x - o.x0, pz = z - o.z0;
        const u = px * o.dx + pz * o.dz;
        if (u <= 0 || u >= o.length) return 0;
        const v = pz * o.dx - px * o.dz;
        if (v < o.from || v > o.to) return 0;
        // a mix of three neighbours that has no corners, or the light would show them
        const at = (u / o.length) * CUTS + 0.5, i = at | 0, f = at - i;
        const a = 0.5 * (1 - f) * (1 - f), c = 0.5 * f * f, b = 1 - a - c;
        const p = i > 0 ? i - 1 : 0;
        const high = o.high[p] * a + o.high[i] * b + o.high[i + 1] * c;
        const line = o.across[p] * a + o.across[i] * b + o.across[i + 1] * c;
        const d = (v - line) * (o.lean[p] * a + o.lean[i] * b + o.lean[i + 1] * c);
        const away = d < 0 ? -d / (high * o.gentle) : d / (high * o.steep);
        if (away >= 1) return 0;
        fromCrest = d;
        return high * (d < 0 ? (1 - away) * Math.sqrt(1 - away) : Math.pow(1 - away, 1.15));
      }
      // The hand's dune ends before the caravan's ridge begins.
      const heap = (x, z) => (z < 67 ? 0 : dune(cover, x, z) * (1 - clamp((84 - z) / 17) ** 2));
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
      function surface(x, z) {
        const a = ground(x, z), near = fromCrest;
        let b = heap(x, z);
        if (b > 0) {
          b = b * (1 - dug(x, z)) + swell(x, z);
          if (b > a) return b;
        }
        fromCrest = near;
        return a;
      }
      for (let j = 0, q = 0; j < netD; j++) {
        for (let i = 0; i < netW; i++, q++) {
          const x = netX + i * NET, z = netZ + j * NET;
          const r = Math.hypot(x - handX, z - handZ + 4);
          pile[q] = heap(x, z);
          most[q] = 1 - smooth(13, 62, r);
          if (r < 24) inner[q] = 1;
          if (done) gone[q] = record[q] = most[q];
        }
      }

      // ---- what every pixel looks at ----------------------------------------
      // Only how far away that is, and which way the sand leans there. Where it is follows from that.
      const Z = new Float32Array(all).fill(1e6), behind = new Float32Array(all).fill(1e6);
      const NX = new Float32Array(all), NY = new Float32Array(all), NZ = new Float32Array(all);
      const far = new Uint8Array(all); // which of the four distances, times ten
      const edge = new Float32Array(all).fill(99); // pixels to the crest
      const across = Float32Array.from({ length: w }, (_, x) => (x + 0.5 - w / 2) / focal);
      const down = Float32Array.from({ length: h }, (_, y) => (y + 0.5 - horizon) / focal);
      const nearZ = (eyeY - 12) / down[h - 1];
      // Walks away from us along one column of pixels, and fills it from the bottom up.
      function column(x, into, high, from, to) {
        const side = across[x];
        let top = h; // the highest row that has sand already
        while (top > 0 && into[(top - 1) * w + x] < from) top--;
        let z = from, was = z, wasY = 1e9, side1 = 0;
        while (z < to && top > 0) {
          let at = z, up = high(eyeX + side * z, z);
          const side2 = fromCrest;
          // a crest since the last look: look right in front of it first, so that it is sharp
          const crossed = side1 * side2 < 0 && Math.abs(side1 - side2) < 6;
          if (crossed) {
            at = z - ((z - was) * side2) / (side2 - side1) - 0.001;
            up = high(eyeX + side * at, at);
          }
          const y = horizon + ((eyeY - up) * focal) / at;
          while (y <= top - 0.5 && top > 0) {
            top--;
            const f = wasY > 1e8 ? 1 : clamp((wasY - top - 0.5) / (wasY - y));
            into[top * w + x] = was + (at - was) * f;
          }
          was = at;
          wasY = y;
          side1 = crossed ? 0 : side2;
          if (!crossed) z *= y > top + 5 ? 1.012 : 1.0045; // hidden ground can be passed over quickly
        }
        return top;
      }
      function feel(i, x, y) {
        const pz = Z[i], px = eyeX + across[x] * pz, e = 0.0008 * pz;
        const high = surface(px, pz);
        const d = fromCrest;
        // how steep it is, without looking across the crest
        let sx = (surface(px + e, pz) - high) / e;
        if (fromCrest * d < 0) sx = (high - surface(px - e, pz)) / e;
        let sz = (surface(px, pz + e) - high) / e;
        if (fromCrest * d < 0) sz = (high - surface(px, pz - e)) / e;
        edge[i] = (d * focal) / pz;
        // ripples, as long as they are bigger than a few pixels, and not everywhere
        const calm = 0.5 + 0.5 * Math.sin(px * 0.071 + 2 * Math.sin(pz * 0.043 + 1) + 0.6);
        const size = smooth(125, 45, pz) * smooth(10, 44, pz) * (d < 0 || d > 30 ? 1 : 0.12) * (0.05 + 0.13 * calm);
        const bend = 2.2 * Math.sin(px * 0.11 + Math.sin(pz * 0.15)) + 1.3 * Math.sin(pz * 0.29 + px * 0.09);
        const wave = Math.cos((px * 0.5 + pz * 0.86) * 3 + bend) * size;
        sx += wave * 0.6;
        sz += wave * 0.8;
        const n = 1 / Math.sqrt(1 + sx * sx + sz * sz);
        NX[i] = -sx * n;
        NY[i] = n;
        NZ[i] = -sz * n;
        const away = clamp(Math.log(pz / 90) / Math.log(10)) * 3;
        far[i] = 10 * Math.min(3, Math.floor(away + 0.5 + (BAYER[((y + 3) & 7) * 8 + ((x + 5) & 7)] - 0.5) * 0.3));
      }
      // The dune that can go is drawn in front of everything that never changes.
      const coverNear = 62, coverFar = 230;
      function dress(x) {
        const top = (() => {
          for (let y = 0, i = x; y < h; y++, i += w) Z[i] = behind[i];
          const from = Math.max(coverNear, nearZ);
          return column(x, Z, surface, from, coverFar);
        })();
        return top;
      }
      for (let x = 0; x < w; x++) {
        column(x, behind, ground, nearZ, 1500);
        dress(x);
      }
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (Z[i] < 1e5) feel(i, x, y);

      // ---- the hand ----------------------------------------------------------
      // Balls of stone in rows, each drawn as a disc that knows how far away its surface is.
      // `open` goes from 0, closed like a bud around the light, to 1.
      const [HZ, HX, HY, HN, HT] = [1e6, 0, 0, 0, 0].map((v) => new Float32Array(all).fill(v));
      const handY = 5, BIG = 1.32, TILT = 0.72, TURN = 0.42;
      const FINGERS = [ // where it starts across the palm and along it, how long, how thick, its bends shut and open, and how it leans out
        { a: -6.6, b: 18.6, long: 19, thick: 2.35, shut: [0.5, 1.3, 2.2], wide: [0.2, 0.5, 0.95], lean: -0.17 },
        { a: -2.2, b: 20, long: 21.5, thick: 2.45, shut: [0.62, 1.3, 2.0], wide: [0.12, 0.42, 0.85], lean: -0.04 },
        { a: 2.3, b: 19.2, long: 20, thick: 2.35, shut: [0.72, 1.5, 2.3], wide: [0.2, 0.58, 1.1], lean: 0.07 },
        { a: 6.4, b: 16.8, long: 15.5, thick: 2, shut: [0.8, 1.75, 2.7], wide: [0.32, 0.8, 1.4], lean: 0.2 },
      ];
      const box = { left: w, right: -1, top: h, bottom: -1 };
      const cosUp = Math.cos(TILT), sinUp = Math.sin(TILT), cosTurn = Math.cos(TURN), sinTurn = Math.sin(TURN);
      // a place in the hand (across, along, out of the palm) as a place in the world
      const place = (a, b, c) => {
        const up = b * sinUp + c * cosUp, back = b * cosUp - c * sinUp;
        return [handX + BIG * (a * cosTurn + back * sinTurn), handY + BIG * up, handZ + BIG * (back * cosTurn - a * sinTurn)];
      };
      const toScreen = (x, y, z) => [w / 2 + ((x - eyeX) * focal) / z, horizon + ((eyeY - y) * focal) / z, z];
      // its shape from above, for the shadow it throws
      const GRID = 1.1;
      const mapZ = Math.floor(nearZ) - 2, deep = Math.ceil((336 - mapZ) / GRID);
      const mapX = -Math.ceil((w / 2 / focal) * 320) - 10, broad = Math.ceil((-2 * mapX) / GRID);
      const tower = new Float32Array(broad * deep).fill(-99);
      function ball([cx, cy, cz], r, tone) {
        const k = focal / cz, sx = w / 2 + (cx - eyeX) * k, sy = horizon + (eyeY - cy) * k, pr = r * k;
        const x0 = Math.max(0, Math.ceil(sx - pr - 0.5)), x1 = Math.min(w - 1, Math.floor(sx + pr - 0.5));
        const y0 = Math.max(0, Math.ceil(sy - pr - 0.5)), y1 = Math.min(h - 1, Math.floor(sy + pr - 0.5));
        for (let y = y0; y <= y1; y++) {
          const ny = (sy - y - 0.5) / pr;
          for (let x = x0, i = y * w + x0; x <= x1; x++, i++) {
            const nx = (x + 0.5 - sx) / pr, rest = 1 - nx * nx - ny * ny;
            if (rest <= 0) continue;
            const nz = -Math.sqrt(rest), z = cz + r * nz;
            if (z >= HZ[i]) continue;
            HZ[i] = z;
            HX[i] = nx;
            HY[i] = ny;
            HN[i] = nz;
            HT[i] = tone;
          }
        }
        box.left = Math.min(box.left, x0);
        box.right = Math.max(box.right, x1);
        box.top = Math.min(box.top, y0);
        box.bottom = Math.max(box.bottom, y1);
        const reach = (r * 0.8) / GRID, gx = (cx - mapX) / GRID, gz = (cz - mapZ) / GRID;
        for (let j = Math.ceil(gz - reach); j <= gz + reach; j++) {
          for (let i = Math.ceil(gx - reach); i <= gx + reach; i++) {
            if (Math.hypot(i - gx, j - gz) > reach) continue;
            const q = j * broad + i;
            if (cy + r * 0.8 > tower[q]) tower[q] = cy + r * 0.8;
          }
        }
      }
      const layers = (v) => 0.14 * noise(v * 0.9, 3.7) + 0.1 * noise(v * 2.7, 9.1); // the stone was laid down in layers
      const tips = [];
      function drawHand(open) {
        tips.length = 0;
        for (let y = box.top; y <= box.bottom; y++) HZ.fill(1e6, y * w + box.left, y * w + box.right + 1);
        tower.fill(-99);
        for (let b = -9; b <= 19.5; b += 0.9) {
          for (let a = -7.6; a <= 7.6; a += 0.95) {
            const side = a / 7.6;
            if (b > 19.6 - 3 * side * side - (side > 0 ? 1.6 * side : 0)) continue;
            const wide = 0.7 + 0.3 * smooth(-3, 12, b), hollow = (1 - side * side) * smooth(0, 7, b) * smooth(21, 13, b);
            ball(place(a * wide, b, -3 - 1.9 * hollow), BIG * 2.7, layers(b));
          }
        }
        for (const { a, b, long, thick, shut, wide, lean } of FINGERS) {
          let [x, y, z] = [a, b - 2, -2.6];
          const total = Math.ceil(long / 0.5);
          for (let n = 0; n < total; n++) {
            const f = n / total;
            // three bones: the bend goes over from one to the next around the joints
            const one = smooth(0.4, 0.5, f), two = smooth(0.7, 0.79, f);
            const [p, q, r] = [0, 1, 2].map((k) => lerp(shut[k], wide[k], open));
            const bend = p + (q - p) * one + (r - q) * two;
            const joint = Math.exp(-Math.pow((f - 0.45) * 22, 2)) + Math.exp(-Math.pow((f - 0.745) * 22, 2));
            const thin = thick * (1.06 - 0.32 * f + 0.05 * joint) * (f > 0.9 ? Math.sqrt(1 - Math.pow((f - 0.9) * 7, 2)) : 1);
            ball(place(x, y, z), BIG * thin, layers(a * 7 + f * long) - 0.2 * joint);
            const step = long / total;
            x += Math.sin(lean * (0.25 + 0.75 * open)) * step;
            y += Math.cos(bend) * step;
            z += Math.sin(bend) * step;
          }
          tips.push(toScreen(...place(x, y, z)));
        }
        // the thumb, and the soft part of the palm it grows from
        let [x, y, z] = [-5.6, 3, -1.6];
        const total = 38, out = [lerp(-0.45, -0.95, open), lerp(0.55, -0.5, open), lerp(1.1, -0.2, open)];
        const fore = [lerp(0.45, 0.35, open), lerp(1.0, 0.5, open), lerp(0.5, 0.8, open)];
        for (let n = 0; n < total; n++) {
          const f = n / total, one = smooth(0.32, 0.44, f), two = smooth(0.66, 0.76, f);
          const turn = out[0] + (out[1] - out[0]) * one + (out[2] - out[1]) * two;
          const lift = fore[0] + (fore[1] - fore[0]) * one + (fore[2] - fore[1]) * two;
          const joint = Math.exp(-Math.pow((f - 0.7) * 20, 2));
          const thin = (4.1 - 1.5 * smooth(0, 0.42, f) - 0.5 * f + 0.1 * joint) * (f > 0.9 ? Math.sqrt(1 - Math.pow((f - 0.9) * 7, 2)) : 1);
          ball(place(x, y, z), BIG * thin, layers(60 + f * 18) - 0.2 * joint);
          x += Math.sin(turn) * Math.cos(lift) * 0.5;
          y += Math.cos(turn) * Math.cos(lift) * 0.5;
          z += Math.sin(lift) * 0.5;
        }
        tips.unshift(toScreen(...place(x, y, z)));
      }
      let open = done ? 1 : 0;
      drawHand(open);
      const [lightX, lightY] = toScreen(...place(0.5, 10, 0.5)); // where it lies in the palm

      // ---- shadows -----------------------------------------------------------
      // A map of the land from above. The light is swept across it row by row, and each place
      // keeps how high the shadow over it is.
      const [land, shade, cast] = [0, 1, 2].map(() => new Float32Array(broad * deep));
      // A crest runs between the places of this map, so it is rounded a little here, or its shadow
      // would have teeth.
      function survey(j, from, to) {
        for (let k = from; k < to; k++) {
          const high = surface(mapX + k * GRID, mapZ + j * GRID);
          land[j * broad + k] = high - 0.6 * (Math.sqrt(fromCrest * fromCrest + 1.6) - Math.abs(fromCrest));
        }
      }
      for (let j = 0; j < deep; j++) survey(j, 0, broad);
      const beam = { x: 0, y: 0, z: 1 };
      // One of `of` parts of it, so that it can be spread over several frames.
      function sweep(part, of) {
        if (part === 0) Object.assign(beam, { x: light.x, y: light.y, z: light.z });
        const sideways = Math.abs(beam.x) > Math.abs(beam.z);
        const [lines, count, step, next] = sideways ? [broad, deep, 1, broad] : [deep, broad, broad, 1];
        const main = sideways ? beam.x : beam.z, other = sideways ? beam.z : beam.x;
        const back = main > 0 ? 1 : -1; // the light comes from there
        const shift = other / Math.abs(main), drop = (beam.y / Math.abs(main)) * GRID;
        for (let n = Math.floor((lines * part) / of), end = Math.floor((lines * (part + 1)) / of); n < end; n++) {
          const line = back > 0 ? lines - 1 - n : n;
          const row = line * step, before = (line + back) * step;
          for (let k = 0; k < count; k++) {
            const i = row + k * next;
            let v = land[i];
            if (tower[i] > v) v = tower[i];
            if (n > 0) {
              const at = k + shift, a = Math.floor(at);
              const p = a < 0 ? 0 : a > count - 2 ? count - 2 : a;
              const q = before + p * next, f = at < p ? 0 : at > p + 1 ? 1 : at - p;
              const s = shade[q] + (shade[q + next] - shade[q]) * f - drop;
              cast[i] = s;
              if (s > v) v = s;
            } else cast[i] = -99;
            shade[i] = v;
          }
        }
      }
      // how high the shadow stands at a place
      function shadowAt(x, z) {
        const gx = (x - mapX) / GRID + 0.5, gz = (z - mapZ) / GRID + 0.5;
        if (gx < 1 || gz < 1 || gx >= broad - 1 || gz >= deep - 1) return -99;
        return soften(cast, broad, gx, gz);
      }

      // ---- the sleeper on the horizon ------------------------------------------
      // At noon it is a pale hill. When the sun is low one sees that it is somebody.
      const giant = new Uint8Array(all);
      {
        // from the crown of the head over brow, nose, lips and chin to the chest. The face is 100 long.
        const face = [0, 0, 2, 20, 7, 35, 15, 46, 24, 52, 34, 55, 42, 55, 46, 54.5, 49, 52, 52, 49.5, 55, 50.5, 59, 55, 63, 60, 66, 62.5, 68.5, 62, 70, 59, 71, 54.5, 74, 54.5, 76.5, 57.5, 78.5, 57, 79.5, 54,
          81, 56.5, 83.5, 56.5, 86, 52.5, 89, 54.5, 93, 55, 96.5, 52, 100, 45, 104, 36, 109, 30, 116, 28, 124, 31, 134, 37, 148, 42, 166, 42, 184, 34, 200, 20, 212, 0];
        const size = view.giant.size * focal / 400, from = Math.round(view.giant.at * w);
        for (let x = 0, k = 0; x < 212 * size && from + x < w; x++) {
          const u = x / size;
          while (u > face[k + 2]) k += 2;
          const high = lerp(face[k + 1], face[k + 3], (u - face[k]) / (face[k + 2] - face[k]));
          const top = Math.round(horizon + 7 - high * size);
          for (let y = Math.max(0, top); y < h; y++) giant[y * w + from + x] = y - top < 2 ? 2 : 1;
        }
      }

      // ---- the night sky -------------------------------------------------------
      const roll = random(11);
      const stars = Array.from({ length: Math.round((w * horizon) / 58) }, (_, i) => {
        // more of them along the milky way, which goes up from the left to the right
        let x = roll() * 1.3 - 0.15, y = roll() * 1.05;
        if (i % 3) y = 0.98 - x * 0.9 + (roll() + roll() - 1) * 0.3;
        return { x, y, size: Math.pow(roll(), 4), beat: roll() * TAU, warm: roll() < 0.18 };
      }).sort((a, b) => b.size - a.size);
      const milk = new Float32Array(all);
      let poured = 0; // it is worked out during the day, a row at a time
      function pour() {
        const y = poured;
        poured += 2;
        if (y > horizon + 10 || y >= h - 1) return;
        for (let x = 0; x < w - 1; x += 2) {
          const off = y / horizon - (0.98 - (x / w) * 0.9);
          const lane = Math.exp(-Math.pow((off + 0.03 + 0.2 * noise(x / 30, y / 30, 2)) * 13, 2)); // the dark river in its middle
          const v = Math.max(0, Math.exp(-off * off * 34) * (1.1 + 1.5 * fbm(x / 26, y / 18, 5, 3)) - 0.8 * lane) * 2.4;
          const i = y * w + x;
          milk[i] = milk[i + 1] = milk[i + w] = milk[i + w + 1] = v;
        }
      }

      // ---- light -------------------------------------------------------------
      const index = new Uint8Array(all); // the colour of every pixel, as a place in the palette
      const palette = new Uint32Array(64);
      const light = { x: 0, y: 1, z: 0, up: 0, there: 1, night: 0, sunX: 0, sunY: 0, sun: true };
      function aim(clock) {
        const list = clock > 72 && clock < 102 ? MOON : SUN;
        light.sun = list === SUN;
        const c = list === SUN && clock > 72 ? clock - DAY : clock;
        let i = 0;
        while (i < list.length - 2 && c > list[i + 1][0]) i++;
        const t = i + clamp((c - list[i][0]) / (list[i + 1][0] - list[i][0]));
        const [az, up] = [1, 2].map((k) => ((through(list.map((p) => p[k]), t) - (k === 1 && light.sun ? view.turn * smooth(46, 60, clock) : 0)) * TAU) / 360);
        light.x = Math.sin(az) * Math.cos(up);
        light.y = Math.sin(up);
        light.z = Math.cos(az) * Math.cos(up);
        light.up = up;
        light.sunX = w / 2 + (light.z > 0.2 ? (focal * light.x) / light.z : 9999);
        light.sunY = horizon - (focal * light.y) / Math.max(0.2, light.z);
        light.night = smooth(74, 82, clock) * smooth(105, 98, clock);
        light.there = light.sun ? 1.1 : 1.1 * smooth(102, 98.5, clock);
      }

      // Finds the colour of every pixel of a part of the picture, every `by` rows.
      function shadePart(x0, x1, y0 = 0, y1 = h - 1, part = -1) {
        const { x: lx, y: ly, z: lz, up, night, there } = light;
        const full = 1 / Math.sin(Math.min(1.5, Math.max(0, up) + 0.42));
        const shine = light.sun && light.sunX < w * 2;
        const shining = up > -0.02, soft = 0.4 + 3 * Math.max(0, 0.3 - ly); // low light has soft edges
        const bend = 1.25 + 0.9 * Math.max(0, ly); // keeps the shapes in high light, when nothing has a shadow
        const step = part < 0 ? 1 : 8;
        for (let y = y0; y <= y1; y++) {
          const height = clamp(Math.pow((y + 0.5) / (horizon + 8), 1.1)) * 6;
          const start = part < 0 ? x0 : (part + y * 3) & 7;
          for (let x = start, i = y * w + start; x < x1; x += step, i += step) {
            const raw = BAYER[(y & 7) * 8 + (x & 7)], mix = 0.5 + (raw - 0.5) * DITHER;
            const stone = HZ[i] < Z[i];
            const pz = stone ? HZ[i] : Z[i];
            if (pz > 1e5) {
              if (giant[i]) {
                index[i] = GIANT + giant[i] - 1;
                continue;
              }
              let v = height;
              if (shine) {
                const dx = (x - light.sunX) * 0.7, dy = y - light.sunY;
                v += 1.8 * Math.exp(-(dx * dx + dy * dy) / 1800);
              }
              if (night > 0) v += milk[i] * night;
              v += mix;
              index[i] = SKY + (v >= 6 ? 6 : v | 0);
              continue;
            }
            const px = eyeX + across[x] * pz, py = eyeY - down[y] * pz;
            if (stone) {
              const dot = HX[i] * lx + HY[i] * ly + HN[i] * lz;
              const lit = dot > 0 && shining && raw < there && shadowAt(px + HX[i] * 4, pz + HN[i] * 4) < py + 1;
              const v = lit ? 0.3 + dot * 0.8 + HT[i] : 0.06 + 0.3 * (HY[i] * 0.5 + 0.5) + HT[i] * 0.7;
              index[i] = STONE + Math.min(4, Math.floor(clamp(v) * 4 + mix));
              continue;
            }
            const dot = NX[i] * lx + NY[i] * ly + NZ[i] * lz;
            // whether a slope lies in the shadow of its own crest is already in `dot`, and more exactly
            const off = Math.abs(edge[i]) * pz / focal, slack = off < 45 ? 1 - off / 45 : 0;
            if (dot > raw * 0.07 && shining && raw < there && shadowAt(px, pz) < py + 0.05 + raw * soft + slack) {
              index[i] = far[i] + 4 + Math.min(5, Math.floor(clamp(Math.pow(dot * full, bend)) * 5 + mix));
            } else {
              // darkest right under the crest, and lighter where the ground around shines on it
              const v = 0.1 + 0.55 * Math.min(1, Math.abs(edge[i]) / 60) + (NY[i] - 0.8) * 1.2;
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
      const cloth = {}; // the colours of the caravan in the sun and in the shade
      for (const c in CLOTH) cloth[c] = { base: hex(CLOTH[c]), sun: 0, shade: 0 };
      function paint(clock) {
        let i = keys.length - 1;
        while (i > 0 && keys[i].at > clock) i--;
        const a = keys[i], b = keys[(i + 1) % keys.length];
        const t = smooth(0, 1, (clock - a.at) / ((b.at || DAY) - a.at));
        for (let k = 0; k < now.length; k++) for (let c = 0; c < 3; c++) now[k][c] = lerp(a.list[k][c], b.list[k][c], t);
        // when the hand comes free the air is full of dust, whatever the hour
        const veil = story.veil * 0.8 * (1 - light.night), red = keys[3].list;
        if (veil > 0) for (let k = 0; k < now.length; k++) for (let c = 0; c < 3; c++) now[k][c] = lerp(now[k][c], red[k][c], veil);
        const haze = lerp(a.haze, b.haze, t), fog = now[17];
        for (let band = 0; band < 4; band++) {
          const much = [0, 0.3, 0.58, 0.8][band] * haze;
          for (let k = 0; k < 10; k++) palette[band * 10 + k] = blend(now[k < 4 ? 13 + k : 3 + k], fog, much);
        }
        for (let k = 0; k < 7; k++) palette[SKY + k] = pack(now[k]);
        for (let k = 0; k < 5; k++) palette[STONE + k] = blend(now[20 + k], fog, haze * 0.1);
        // the sleeper: hardly there in white light, a dark shape in red light
        const seen = Math.max(veil, smooth(30, 62, clock) * smooth(DAY - 4, DAY - 14, clock));
        palette[GIANT] = blend(fog, now[15], 0.2 + 0.5 * seen);
        palette[GIANT + 1] = blend(fog, now[15], 0.08 + 0.5 * seen);
        const day = 1 - smooth(68, 80, clock) * smooth(108, 101, clock);
        for (let k = 0; k < 4; k++) palette[WARM + k] = blend(EMBERS[k], EMBERS[3], day * (0.42 - 0.14 * k));
        palette[DUST] = pack(now[18]);
        palette[THIN] = blend(now[18], now[15], 0.5);
        palette[DISC] = pack(now[19]);
        for (const c in cloth) {
          const { base } = cloth[c];
          cloth[c].sun = pack(base.map((v, k) => Math.min(255, (v * now[12][k]) / 235)));
          cloth[c].shade = pack(base.map((v, k) => (v * lerp(now[16][k], now[13][k], 0.35)) / 190));
        }
      }

      const sky = (i) => Z[i] > 1e5 && HZ[i] > 1e5;
      const nearest = (i) => (HZ[i] < Z[i] ? HZ[i] : Z[i]);
      const hidden = (x, y, z) => nearest(clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)) < z * 0.965;
      // the same place in the shade, or a little darker if it is there already
      const darker = (i) => {
        const k = index[i];
        if (k >= SKY) return k;
        return k % 10 > 3 ? k - (k % 10) + 1 : k % 10 > 0 ? k - 1 : k;
      };

      // ---- the way the caravan goes --------------------------------------------
      // Along the first ridge, a little on our side of the crest: one place for every pixel walked.
      const way = []; // [right, down, distance]
      {
        const o = dunes[0];
        for (let n = 0; n <= 3000; n++) {
          const at = (n / 3000) * CUTS, i = Math.min(CUTS - 1, at | 0), u = (n / 3000) * o.length;
          const v = lerp(o.across[i], o.across[i + 1], at - i);
          const x = o.x0 + o.dx * u - o.dz * v, z = o.z0 + o.dz * u + o.dx * v - 2;
          const p = toScreen(x, ground(x, z), z), last = way[way.length - 1];
          if (p[0] < -20 || p[0] > w + 20) continue;
          if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= 1) way.push(p);
        }
      }
      const long = way.length;
      const wayAt = (s) => way[(((s | 0) % long) + long) % long];
      const MIDDLE = 45; // from the first of them to the middle
      const home = way.findIndex((p) => p[0] >= view.camp * w) + MIDDLE;
      // who walks where behind the first one, where they rest around the fire on the ridge, and
      // where they rest in the hand (across the palm and along it)
      const WALKERS = [
        { off: 0, rest: 13, palm: [3.4, 7.4], sort: PERSON, staff: true },
        { off: 14, rest: 57, palm: [5.2, 3], sort: CAMEL },
        { off: 25, rest: 7, palm: [2.2, 5.6], sort: recolour(PERSON, "r", "w") },
        { off: 40, rest: 43, palm: null, sort: recolour(CAMEL, "c", "o"), rider: true },
        { off: 57, rest: -43, palm: null, sort: recolour(CAMEL, "c", "m") },
        { off: 68, rest: -7, palm: [-2.6, 6.6], sort: recolour(PERSON, "r", "m") },
        { off: 75, rest: -12, palm: [-0.6, 4.8], sort: recolour(PERSON, "r", "c") },
        { off: 90, rest: -58, palm: [-4.4, 3.6], sort: CAMEL },
      ];
      const TENTS = [{ rest: 27, palm: [4.6, 12.4] }, { rest: -26, palm: [-3.4, 13] }];
      const palmAt = ([a, b]) => toScreen(...place(a, b, -0.9 - 1.2 * (1 - (a / 7.6) ** 2)));
      const walk = { at: home + 100, speed: 6, rest: 0, look: 0 };

      function travel(dt, clock) {
        const night = clock > 75 && clock < 103;
        walk.rest = clamp(walk.rest + (night ? dt / 7 : -dt / 5));
        const left = Math.max(1, clock < 75 ? 75 - clock : 75 + DAY - clock);
        const middle = wayAt(walk.at - MIDDLE)[0];
        const watching = story.phase > 0 && story.phase < 3 ? 1 : story.phase === 0 && story.stirred > 0 && taken > 0.12 ? 1 : 0;
        walk.look = clamp(walk.look + (watching && middle > 0.1 * w && middle < 0.9 * w ? dt : -dt) / 1.2);
        const to = (((home - walk.at) % long) + long) % long;
        const pace = night || walk.rest > 0 || walk.look > 0.5 ? 0 : clamp(to / left, 2.5, 10);
        walk.speed += clamp(pace - walk.speed, -dt * 6, dt * 6);
        walk.at += walk.speed * dt;
      }

      // Draws a small picture standing at x, y. `side` 1 looks to the right, -1 to the left.
      function stamp(rows, x, y, z, side, { shaded = false, fire = null, from = 0, lamp = false } = {}) {
        const wide = rows[0].length, high = rows.length;
        const left = Math.round(x - wide / 2), top = Math.round(y) - high + 1;
        const sunward = light.x < 0 ? -1 : 1, backlit = light.z > 0.25;
        for (let r = from; r < high; r++) {
          for (let c = 0; c < wide; c++) {
            const get = (k) => rows[r][side > 0 ? k : wide - 1 - k];
            const ink = get(c);
            if (!ink || ink === ".") continue;
            const px = left + c, py = top + r, i = py * w + px;
            if (px < 0 || py < 0 || px >= w || py >= h || hidden(px, py, z)) continue;
            const open = (k) => k < 0 || k >= wide || get(k) === ".";
            const above = r === 0 || (rows[r - 1][side > 0 ? c : wide - 1 - c] || ".") === ".";
            let lit = backlit ? open(c + sunward) || above : !open(c - sunward) || open(c + sunward);
            if (shaded || light.night > 0.5) lit = false;
            data[i] = lit ? cloth[ink].sun : cloth[ink].shade;
            if (lamp && ink !== "k") data[i] = palette[WARM + (ink === "t" ? 2 : 1)];
            else if (fire && open(c + Math.sign(fire[0] - px)) && Math.abs(fire[0] - px) < 34) data[i] = palette[WARM + (Math.abs(fire[0] - px) < 16 ? 2 : 1)];
          }
        }
      }
      // The shadow of such a picture: every sunny pixel around looks towards the sun, and sees
      // whether the picture is in the way.
      function throwShadow(rows, x, y, z, side) {
        if (light.up < 0.03 || light.night > 0.3) return;
        const flat = Math.hypot(light.x, light.z), lx = light.x / flat, lz = light.z / flat, rise = light.y / flat;
        const scale = focal / z, mx = eyeX + (x - w / 2) / scale, my = eyeY - (y + 1 - horizon) / scale;
        const high = rows.length, wide = rows[0].length;
        const reach = Math.min(46, high / scale / rise);
        const ex = mx - lx * reach, ez = z - lz * reach;
        const [tx, ty] = toScreen(ex, surface(ex, ez), Math.max(20, ez));
        const x0 = Math.max(0, Math.min(x, tx) - wide | 0), x1 = Math.min(w - 1, Math.max(x, tx) + wide);
        const y0 = Math.max(0, Math.min(y, ty) - 5 | 0), y1 = Math.min(h - 1, Math.max(y, ty) + 6);
        let ax = lz, az = -lx;
        if (ax < 0) [ax, az] = [-ax, -az];
        for (let py = y0; py <= y1; py++) {
          for (let px = x0, i = py * w + x0; px <= x1; px++, i++) {
            if (index[i] >= SKY || index[i] % 10 < 4 || HZ[i] < Z[i]) continue;
            const qz = Z[i], qx = eyeX + across[px] * qz, qy = eyeY - down[py] * qz;
            const to = (mx - qx) * lx + (z - qz) * lz;
            if (to < -0.6 || to > reach) continue;
            const r = high - 1 - Math.floor((qy + to * rise - my) * scale);
            let c = Math.floor(((qx - mx) * ax + (qz - z) * az) * scale + wide / 2);
            if (side < 0) c = wide - 1 - c;
            if (r >= 0 && r < high && c >= 0 && c < wide && rows[r][c] !== ".") data[i] = palette[darker(i)];
          }
        }
      }

      function caravan(t, clock) {
        const { rest, look } = walk;
        const middle = walk.at - MIDDLE, inPalm = story.phase === 3;
        const ease = smooth(0, 1, rest);
        // footprints: a dot for every step, that the wind fills one by one
        for (let n = 1, from = Math.floor((walk.at - 92) / 3) * 3; n < 110; n++) {
          const s = from - n * 3, [x, y, z] = wayAt(s);
          const place = Math.floor((((s % long) + long) % long) / 3);
          if ((place * 0.618034) % 1 < n / 110) continue;
          const i = (Math.round(y) + 1 + (place & 1)) * w + Math.round(x);
          if (x < 1 || x > w - 1 || i >= all || Z[i] < z * 0.97 || HZ[i] < Z[i]) continue;
          data[i] = palette[index[i] < SKY && index[i] % 10 > 5 ? index[i] - 2 : darker(i)];
        }
        const fireAt = inPalm ? palmAt([0.6, 8.6]) : wayAt(middle);
        const burning = smooth(0.75, 1, rest);
        const fire = burning > 0.5 ? fireAt : null;
        const cast = [];
        if (rest > 0.45) {
          const up = Math.round((1 - smooth(0.45, 0.9, rest)) * TENT.length);
          TENTS.forEach((tent, n) => {
            const [x, y, z] = inPalm ? palmAt(tent.palm) : wayAt(middle + tent.rest);
            cast.push({ rows: TENT, x, y: y + (inPalm ? 0 : 1), z, side: n ? -1 : 1, from: up });
          });
        }
        for (const one of WALKERS) {
          const camel = one.sort.length > 5, s = walk.at - one.off;
          let [x, y, z] = wayAt(s), moving = walk.speed > 0.4;
          let side = 1;
          if (ease > 0) {
            const there = inPalm && one.palm ? palmAt(one.palm) : wayAt(middle + one.rest);
            if (Math.abs(there[0] - x) > 60 && !inPalm) continue;
            side = there[0] < x ? -1 : 1;
            if (clock > 95) side = -side;
            [x, y, z] = [0, 1, 2].map((k) => lerp([x, y, z][k], there[k], ease));
            moving = rest < 0.97 && rest > 0.03;
            if (rest > 0.97) side = fireAt[0] < x ? -1 : 1;
          } else if (look > 0.3) side = (story.phase || taken > 0 ? lightX : x) < x ? -1 : 1;
          const step = moving ? Math.floor((walk.at + t * (ease > 0 ? 6 : 0)) / 2.4 + one.off) % 4 : 0;
          let rows = camel ? [...one.sort, ...LEGS[step === 3 ? 1 : step]] : [...one.sort, ...STEPS[moving ? step % 3 : 0]];
          if (one.rider && ease < 0.3) rows = [...RIDER, ...one.sort, ...LEGS[step === 3 ? 1 : step]];
          if (rest > 0.97) rows = camel ? KNEELING : [...SITTING.slice(0, 1), ...one.sort.slice(0, 1), ...one.sort.slice(2)];
          cast.push({ rows, x, y, z, side, from: 0, staff: one.staff && rest < 0.9 });
        }
        for (const o of cast) throwShadow(o.rows, o.x, o.y, o.z, o.side);
        for (const o of cast.sort((a, b) => b.z - a.z)) {
          const wx = eyeX + ((o.x - w / 2) / focal) * o.z, wy = eyeY - ((o.y - horizon) / focal) * o.z;
          stamp(o.rows, o.x, o.y, o.z, o.side, { shaded: light.up < 0.01 || shadowAt(wx, o.z) > wy + 1.4, fire, from: o.from, lamp: fire && o.rows === TENT });
          if (o.staff) for (let k = 0; k < 7; k++) if (!hidden(o.x + 2.6 * o.side, o.y - k, o.z)) dot(o.x + 2.6 * o.side, o.y - k, cloth.d.shade);
        }
        // whoever sleeps in the hand hangs lamps between its fingers
        for (let n = 1; n < tips.length && inPalm && fire; n++) {
          const [a, b] = [tips[n - 1], tips[n]], lamps = Math.max(2, Math.round(Math.abs(b[0] - a[0]) / 6));
          for (let k = 0; k <= lamps * 3; k++) {
            const f = k / lamps / 3, x = lerp(a[0], b[0], f), y = lerp(a[1], b[1], f) + 3 + 26 * f * (1 - f) * Math.min(1, lamps / 4);
            const on = k % 3 === 1 && Math.sin(t * 0.9 + k * 2 + n * 5) > -0.85;
            dot(x, y, palette[on ? WARM + 3 : STONE + 1]);
            if (on) dot(x, y + 1, palette[WARM + 2]);
          }
        }
        if (fire) {
          const flicker = 0.9 + 0.1 * Math.sin(t * 5) * Math.sin(t * 3.1);
          shine(fire[0], fire[1] - 1, fire[2] - 2, (inPalm ? 40 : 34) * flicker, burning);
          const f = Math.floor(t * 4) % 3;
          for (const [dx, dy, k] of [[-1, 0, 2], [0, 0, 3], [1, 0, 2], [0, -1, 3], [f - 1, -2, 2], [f === 1 ? 0 : 1 - f, -3, 1]]) dot(fire[0] + dx, fire[1] + dy, palette[WARM + k]);
          if (Math.random() < 0.05) grain(fire[0], fire[1] - 3, WIND * 0.25, -9 - Math.random() * 6, 1.6, WARM + 2, -4);
        }
      }
      function dot(x, y, colour) {
        x = Math.round(x);
        y = Math.round(y);
        if (x >= 0 && y >= 0 && x < w && y < h) data[y * w + x] = colour;
      }

      // Warm light from a small thing: on the sand, on the stone, and on nothing else.
      function shine(x, y, z, r, much) {
        const x0 = Math.max(0, x - r | 0), x1 = Math.min(w - 1, x + r | 0), y0 = Math.max(0, y - r | 0), y1 = Math.min(h - 1, y + r | 0);
        const lx = eyeX + ((x - w / 2) / focal) * z, ly = eyeY - ((y - horizon) / focal) * z;
        for (let py = y0; py <= y1; py++) {
          for (let px = x0, i = py * w + x0; px <= x1; px++, i++) {
            const pz = nearest(i);
            if (pz > 1e5) continue;
            const dx = lx - (eyeX + across[px] * pz), dy = ly - (eyeY - down[py] * pz), dz = z - pz;
            const d = Math.hypot(dx, dy, dz) + 0.5, reach = (r * z) / focal;
            if (d > reach) continue;
            const [nx, ny, nz] = HZ[i] < Z[i] ? [HX[i], HY[i], HN[i]] : [NX[i], NY[i], NZ[i]];
            const v = much * Math.pow(1 - d / reach, 1.3) * (0.35 + 0.9 * Math.max(0, (nx * dx + ny * dy + nz * dz) / d)) * 4.2;
            const k = Math.floor(v + BAYER[(py & 7) * 8 + (px & 7)] * 0.9) - 1;
            if (k < 0) continue;
            // it shows in the shade. In the sun only what is brighter than the sand does
            const bright = index[i] < SKY ? index[i] % 10 : index[i] - STONE + 4;
            if (light.night < 0.3 && bright > 5 && k < (story.phase === 2 ? 1 : 3)) continue;
            data[i] = palette[WARM + Math.min(3, k)];
          }
        }
      }
      // The light everybody is looking for. It looks the same in every world.
      function speck(x, y, r, breath) {
        x = Math.round(x);
        y = Math.round(y);
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const d = Math.hypot(dx, dy) / (r + 0.5), i = (y + dy) * w + x + dx;
            if (d >= 1 || x + dx < 0 || x + dx >= w || (1 - d) * (1 - d) * breath * 1.3 < BAYER[((y + dy) & 7) * 8 + ((x + dx) & 7)]) continue;
            data[i] = palette[WARM + (d > 0.45 && index[i] < SKY && index[i] % 10 > 6 ? 2 : 3)]; // amber where the sand is bright
          }
        }
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], ...(breath > 0.75 ? [[0, -1], [-1, 0], [2, 1], [1, 2]] : [])]) dot(x + dx, y + dy, SPECK);
      }

      // ---- sand in the air -----------------------------------------------------
      // How much of it, in cells of two by two pixels, carried by the wind and by the pointer.
      const cols = w >> 1, lines = h >> 1;
      let air = new Float32Array(cols * lines), next = new Float32Array(cols * lines);
      const dusty = new Uint8Array(lines + 2);
      const PUSH = 6, pushW = Math.ceil(cols / PUSH) + 1, pushH = Math.ceil(lines / PUSH) + 1;
      const pushX = new Float32Array(pushW * pushH), pushY = new Float32Array(pushW * pushH);
      const wobble = Float32Array.from({ length: 256 }, (_, i) => Math.sin((i / 256) * TAU));
      function addDust(x, y, much) {
        const c = x >> 1, l = y >> 1;
        if (c < 1 || l < 1 || c >= cols - 1 || l >= lines - 1) return;
        const i = l * cols + c;
        air[i] = Math.min(1.3, air[i] + much);
        dusty[l] = 1;
      }
      function blow(t, dt) {
        const calm = Math.exp(-dt * 2.6), keep = Math.exp(-dt * 1.5);
        for (let i = 0; i < pushX.length; i++) {
          pushX[i] *= calm;
          pushY[i] *= calm;
        }
        const turn = (t * 34) | 0;
        for (let l = 0; l < lines; l++) {
          const on = dusty[l] || dusty[l + 1] || (l && dusty[l - 1]) || (l > 1 && dusty[l - 2]) || dusty[l + 2];
          const row = l * cols, pushRow = ((l / PUSH) | 0) * pushW;
          if (!on) {
            next.fill(0, row, row + cols);
            continue;
          }
          for (let c = 0; c < cols; c++) {
            const p = pushRow + ((c / PUSH) | 0);
            const vx = WIND / 2 + pushX[p], vy = -1.2 + 2.6 * wobble[(c * 3 + l * 7 - turn) & 255] + pushY[p];
            const x = c - vx * dt, y = l - vy * dt;
            if (x < 0 || y < 0 || x >= cols - 1 || y >= lines - 1) {
              next[row + c] = 0;
              continue;
            }
            const a = x | 0, b = y | 0, f = x - a, g = y - b, q = b * cols + a;
            const v = ((air[q] * (1 - f) + air[q + 1] * f) * (1 - g) + (air[q + cols] * (1 - f) + air[q + cols + 1] * f) * g) * keep;
            next[row + c] = v < 0.012 ? 0 : v;
          }
        }
        [air, next] = [next, air];
        for (let l = 0; l < lines; l++) {
          let on = 0;
          for (let i = l * cols, end = i + cols; i < end; i++) if (air[i] > 0) { on = 1; break; }
          dusty[l] = on;
        }
      }
      // Thin sand in the air is drawn as grains that run with the wind, not as a still pattern.
      const RUN = 128, streaks = new Float32Array(RUN * 32);
      {
        const r = random(3);
        for (let i = 0; i < streaks.length; i++) streaks[i] = i % RUN && r() < 0.8 ? streaks[i - 1] : r();
      }
      function drawDust(t) {
        const full = palette[DUST], thin = palette[THIN], ran = RUN * 1000 - Math.floor(t * WIND * 1.4);
        for (let l = 0; l < lines; l++) {
          if (!dusty[l]) continue;
          for (let c = 0, q = l * cols; c < cols; c++, q++) {
            const v = air[q] - 0.07; // the thinnest rest would only be scattered dashes
            if (v < 0.03) continue;
            const x = c * 2, y = l * 2, i = y * w + x, colour = v > 0.3 || index[i] >= SKY || index[i] % 10 > 3 ? full : thin, run = (x + ran) & (RUN - 1), b = ((y * 7) & 31) * RUN, d = ((y * 7 + 7) & 31) * RUN;
            if (v > streaks[b + run]) data[i] = colour;
            if (v > streaks[b + ((run + 1) & (RUN - 1))]) data[i + 1] = colour;
            if (v > streaks[d + run]) data[i + w] = colour;
            if (v > streaks[d + ((run + 1) & (RUN - 1))]) data[i + w + 1] = colour;
          }
        }
      }
      // where the crests are, up to three in a column of pixels
      const crests = new Int16Array(w * 3);
      function findCrests(x) {
        let n = 0;
        crests.fill(0, x * 3, x * 3 + 3);
        for (let y = 2; y < h - 2 && n < 3; y++) {
          const i = y * w + x;
          if (Z[i] < 270 && HZ[i] > Z[i] && nearest(i - w) > Z[i] * 1.05) crests[x * 3 + n++] = y;
        }
      }
      for (let x = 0; x < w; x++) findCrests(x);
      function smoke(t, dt, strength) {
        for (let q = 0; q < w * 3; q++) {
          const y = crests[q];
          if (!y) continue;
          const x = (q / 3) | 0, i = y * w + x, z = Z[i];
          const high = eyeY - down[y] * z; // the wind is stronger higher up
          // a few places smoke for a while, and the places wander along the crest
          const gust = noise(x * 0.03 - t * 0.05, z * 0.04, t * 0.07) + 0.3 * noise(x * 0.11 - t * 0.6, z * 0.1, t * 0.3);
          if (gust > 0.24 && high > 10) addDust(x, y - 1, (gust - 0.24) * dt * strength * clamp((high - 8) / 20) * 32);
        }
      }

      // single grains, for sand that runs off stone, for sparks, and for what a press throws up
      const GRAINS = 320;
      const grains = Array.from({ length: GRAINS }, () => ({ life: 0, x: 0, y: 0, vx: 0, vy: 0, colour: 0, fall: 0 }));
      let newest = 0;
      function grain(x, y, vx, vy, life, colour, fall = 46) {
        if (reduced) return;
        Object.assign(grains[(newest = (newest + 1) % GRAINS)], { x, y, vx, vy, life, colour, fall });
      }
      function moveGrains(dt) {
        for (const g of grains) {
          if (g.life <= 0) continue;
          g.life -= dt;
          g.vy += g.fall * dt;
          g.x += g.vx * dt;
          g.y += g.vy * dt;
          if (g.x > 0 && g.y > 0 && g.x < w - 1 && g.y < h - 1) dot(g.x, g.y, palette[g.colour]);
        }
      }

      // ---- the pointer is the wind -----------------------------------------------
      const mark = new Float32Array(all); // the ripples it draws, as heights
      const drawn = new Uint8Array(h); // rows that have some
      const wind = { gone: 0 }; // how far it has come
            const stale = new Uint8Array(w); // columns whose sand has changed
      function stroke(p, dt) {
        const flat = 0.62; // the ground is seen from the side
        const dx = p.dx, dy = p.dy / flat, far = Math.hypot(dx, dy);
        if (far < 0.4) return;
        const ux = dx / far, uy = dy / far;
        wind.gone += far;
        const force = Math.min(1, far / 5);
        const x0 = Math.max(1, Math.ceil(p.x - REACH)), x1 = Math.min(w - 2, Math.floor(p.x + REACH));
        const y0 = Math.max(1, Math.ceil(p.y - REACH * flat)), y1 = Math.min(h - 2, Math.floor(p.y + REACH * flat));
        for (let y = y0; y <= y1; y++) {
          drawn[y] = 1;
          for (let x = x0; x <= x1; x++) {
            const ex = x - p.x, ey = (y - p.y) / flat, r = (ex * ex + ey * ey) / (REACH * REACH);
            if (r >= 1) continue;
            const i = y * w + x, fall = (1 - r) * (1 - r);
            const along = ex * ux + ey * uy, side = ex * uy - ey * ux;
            const wave = Math.sin(((wind.gone + along + side * side * 0.035) * TAU) / 7.5) * Math.sqrt(fall);
            mark[i] += (wave - mark[i]) * Math.min(1, fall * force * 0.8);
          }
        }
        // and it takes some of the sand along
        const c = clamp((p.x / 2 / PUSH) | 0, 0, pushW - 1), l = clamp((p.y / 2 / PUSH) | 0, 0, pushH - 1);
        for (let j = Math.max(0, l - 1); j <= Math.min(pushH - 1, l + 1); j++) {
          for (let i = Math.max(0, c - 1); i <= Math.min(pushW - 1, c + 1); i++) {
            const q = j * pushW + i;
            pushX[q] = clamp(pushX[q] + p.dx * 1.6, -34, 34);
            pushY[q] = clamp(pushY[q] + p.dy * 1.1, -20, 20);
          }
        }
        const deep = dig(p.x, p.y, far * (p.down ? 1.5 : 1));
        const much = Math.min(0.5, far * 0.03) * (deep ? 1.6 : 0.7);
        for (let n = 0; n < 9; n++) {
          const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * REACH * 0.8;
          const x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r * flat;
          if (x > 0 && y > 0 && x < w && y < h && Z[(y | 0) * w + (x | 0)] < 400) addDust(x, y, much);
        }
        if (deep && Math.random() < 0.5) grain(p.x + (Math.random() - 0.5) * REACH, p.y, p.dx * 5 + WIND * 0.6, -14 - Math.random() * 14, 0.8, 8);
      }
      // Takes sand away around a place in the picture, and says whether there was any to take.
      function dig(x, y, far) {
        if (story.phase > 0) return false;
        let some = 0;
        for (let ey = -REACH; ey <= REACH; ey += 3) {
          for (let ex = -REACH; ex <= REACH; ex += 3) {
            const r = (ex * ex + ey * ey) / (REACH * REACH), px = Math.round(x + ex), py = Math.round(y + ey);
            if (r > 1 || px < 0 || py < 0 || px >= w || py >= h) continue;
            const pz = nearest(py * w + px);
            const i = Math.round((eyeX + across[px] * pz - netX) / NET), j = Math.round((pz - netZ) / NET);
            if (i < 1 || j < 1 || i >= netW - 1 || j >= netD - 1) continue;
            for (let n = -1; n <= 2; n++) {
              const q = Math.min(netD - 1, j + n) * netW + i, left = most[q] - gone[q];
              if (left <= 0.002 || pile[q] < 0.5) continue;
              gone[q] += Math.min(left, far * DIG * (1 - r) * (n ? 0.5 : 1) * (inner[q] ? 1 : 0.45) * (0.8 / pile[q] + 0.08 * left));
              if (!some++ || n === 0) touch(i, j);
            }
          }
        }
        if (some) story.stirred = 3;
        return some > 4;
      }
      // The columns of pixels that look at a knot of the net have to look again.
      function touch(i, j) {
        const at = w / 2 + ((netX + i * NET - eyeX) * focal) / (netZ + j * NET), wide = focal * 0.03;
        for (let c = Math.max(0, Math.floor(at - wide)); c < Math.min(w, at + wide); c++) stale[c] = 1;
      }
      const slide = new Float32Array(netW * netD);
      function settle(dt) {
        // what stands too steep slides after, and the wind brings some of it back
        let moved = false;
        slide.set(gone);
        for (let j = 1; j < netD - 1; j++) {
          for (let i = 1; i < netW - 1; i++) {
            const q = j * netW + i;
            if (most[q] === 0) continue;
            const around = (slide[q - 1] + slide[q + 1] + slide[q - netW] + slide[q + netW]) / 4;
            let v = slide[q];
            if (story.stirred > 0) {
              v += (around - v) * 0.12;
              const high = pile[q] * (1 - slide[q]);
              for (const n of [q - 1, q + 1, q - netW, q + netW]) v += Math.max(0, high - pile[n] * (1 - slide[n]) - NET * 0.8) * 0.06 / (pile[q] + 1);
            }
            if (story.phase === 1) v += (most[q] - v) * Math.min(1, dt * 2);
            else if (v > KEEP * record[q]) v -= BACK * dt;
            v = clamp(v, 0, most[q]);
            if (v > record[q]) record[q] = v;
            if (Math.abs(v - gone[q]) > 1e-6) moved = true;
            if (Math.abs(v - gone[q]) * pile[q] > 0.02) touch(i, j);
            gone[q] = v;
          }
        }
        return moved;
      }
      // How much of the hand can be seen, of all that stands above the ground.
      function seen() {
        let out = 0, of = 0;
        for (let y = box.top; y <= box.bottom; y++) {
          for (let x = box.left, i = y * w + x; x <= box.right; x++, i++) {
            if (HZ[i] > 1e5 || eyeY - down[y] * HZ[i] < 5) continue;
            of++;
            if (HZ[i] < Z[i]) out++;
          }
        }
        return out / of;
      }
      const tip = seen(); // the part that sticks out from the beginning
      // Looks again at columns whose sand has changed, a few at a time.
      const netLeft = clamp(Math.floor(w / 2 + ((netX - eyeX) * focal) / (netZ + 10)), 0, w - 1);
      const netRight = clamp(Math.ceil(w / 2 + ((netX + netW * NET - eyeX) * focal) / (netZ + 10)), 0, w - 1);
      const before = new Float32Array(h);
      let cursor = netLeft, line = 0;
      function renew(count) {
        for (let n = netLeft; n <= netRight && count > 0; n++) {
          cursor = cursor >= netRight ? netLeft : cursor + 1;
          const x = cursor;
          if (!stale[x]) continue;
          stale[x] = 0;
          count--;
          for (let y = 0, i = x; y < h; y++, i += w) before[y] = Z[i];
          dress(x);
          for (let y = 0, i = x; y < h; y++, i += w) if (Z[i] < 1e5 && Math.abs(Z[i] - before[y]) > 0.002) feel(i, x, y);
          findCrests(x);
          shadePart(x, x + 1);
        }
        const from = Math.max(1, Math.floor((netZ - mapZ) / GRID)), rows = Math.ceil((netD * NET) / GRID);
        const k0 = Math.max(0, Math.floor((netX - mapX) / GRID)), k1 = Math.min(broad, Math.ceil((netX + netW * NET - mapX) / GRID));
        for (let n = 0; n < 6; n++) {
          line = (line + 1) % rows;
          survey(from + line, k0, k1);
        }
      }

      function tell(t, dt) {
        story.t += dt;
        story.stirred -= dt;
        story.veil = clamp(story.veil + (story.phase === 1 || story.phase === 2 ? dt / 4 : -dt / 9));
        if (story.phase === 3) return;
        const [x, y] = [lightX, lightY];
        if (settle(dt) && story.stirred <= 0 && Math.floor(t * 2) !== Math.floor((t - dt) * 2)) stale.fill(1, netLeft, netRight + 1);
        if (story.phase === 0 && (count & 7) === 0) taken = clamp((seen() - tip) / (1 - tip));
        if (story.phase === 0 && taken > ENOUGH) [story.phase, story.t] = [1, 0];
        if (story.phase === 1) {
          // the wind takes over
          story.stirred = 1;
          stale.fill(1, netLeft, netRight + 1);
          for (let n = 0; n < 26; n++) {
            const px = x + (Math.random() - 0.5) * box.right * 0.4, py = y + (Math.random() - 0.3) * 70;
            addDust(px, py, 0.3 * (1 - story.t / 3.2));
          }
          for (let i = 0; i < pushX.length; i++) pushX[i] += 40 * dt;
          if (story.t > 3) {
            gone.set(most);
            [story.phase, story.t] = [2, 0];
          }
        }
        if (story.phase === 2) {
          open = smooth(0.4, OPENING, story.t);
          if (open < 1) {
            drawHand(open);
            // sand runs off the fingers
            for (let n = 0; n < 5; n++) {
              const px = Math.floor(lerp(box.left, box.right, Math.random()));
              for (let py = box.top; py < box.bottom; py++) {
                const i = py * w + px;
                if (HZ[i] > 1e5 || HY[i] < 0.3) continue;
                if (Math.random() < 0.8 - open * 0.6) grain(px, py, 3 + Math.random() * 5, 4, 1.4, 6 + Math.floor(Math.random() * 3), 60);
                break;
              }
            }
          }
          shadePart(box.left, box.right + 1, box.top, box.bottom);
          if (story.t > OPENING + 1.4) {
            [story.phase, story.t] = [3, 0];
            found?.(x, y);
          }
        }
      }
      // Light that comes out between the fingers and lies in the dust behind them.
      function rays(much) {
        const reach = 0.3 * focal * much;
        for (let y = Math.max(0, lightY - reach | 0); y < Math.min(h, lightY + 0.12 * focal); y++) {
          for (let x = Math.max(0, lightX - reach | 0), i = y * w + x; x < Math.min(w, lightX + reach); x++, i++) {
            if (HZ[i] < Z[i]) continue;
            const dx = x - lightX, dy = y - lightY, d = Math.hypot(dx, dy) / reach;
            if (d >= 1) continue;
            const beam = smooth(-0.05, 0.3, noise(Math.atan2(dy, dx) * 6.5, story.t * 0.3));
            const v = Math.sqrt(1 - d) * (0.03 + 0.85 * beam) * much, b = BAYER[(y & 7) * 8 + (x & 7)];
            if (v > b) data[i] = palette[WARM + (d < 0.6 ? 3 : 2)];
          }
        }
      }
      function lostLight(t) {
        if (story.phase === 3) return;
        const breath = 0.72 + 0.28 * Math.sin(t * 1.5);
        const [, , z] = toScreen(...place(0.5, 10, 0.5));
        if (story.phase < 2) {
          const near = nearest((lightY | 0) * w + (lightX | 0));
          shine(lightX, lightY, near - 1.5, 13 + 26 * taken, breath * (0.75 + 0.4 * taken));
          speck(lightX, lightY, 4 + Math.round(3 * taken), breath * (0.55 + 0.45 * taken));
        } else {
          rays(smooth(1, 4, story.t));
          shine(lightX, lightY, z - 1, 24 + 46 * open, 0.8 + 0.5 * open);
          speck(lightX, lightY, 5 + Math.round(4 * open), breath);
        }
      }

      // ---- the sky -----------------------------------------------------------------
      const [pale, white, amber] = ["#b9c8ee", "#fbfaff", "#ffd9a8"].map((c) => pack(hex(c)));
      function heaven(t, clock) {
        if (light.sun && light.up > -0.06 && light.sunX > -20 && light.sunX < w + 20) {
          const r = 0.036 * focal, cx = Math.round(light.sunX), cy = light.sunY;
          for (let y = Math.max(0, Math.floor(cy - r)); y <= cy + r && y < h; y++) {
            const half = Math.sqrt(Math.max(0, r * r - (y - cy) * (y - cy)));
            // bars of dust lie across its lower part when it is low
            if (light.up < 0.1 && y > cy + 1 && (y & 3) === 0) continue;
            for (let x = Math.max(0, Math.round(cx - half)); x <= cx + half && x < w; x++) if (sky(y * w + x) && !giant[y * w + x]) data[y * w + x] = palette[DISC];
          }
        }
        if (light.night <= 0) return;
        const drift = (clock - 90) * 0.0012;
        for (let n = 0; n < stars.length; n++) {
          const s = stars[n];
          if (n / stars.length > light.night * 1.3 - 0.2) break;
          const x = Math.round((s.x + drift) * w), y = Math.round((s.y + drift * (s.x - 0.3) * 0.8) * horizon);
          const i = y * w + x;
          if (x < 1 || y < 1 || x >= w - 1 || y >= h || !sky(i) || giant[i]) continue;
          const beat = Math.sin(t * 1.1 + s.beat);
          data[i] = n < 14 ? (s.warm ? amber : white) : n < stars.length * 0.3 ? (beat > -0.6 ? pale : palette[SKY + 6]) : palette[SKY + (beat > -0.3 ? 6 : 5)];
          if (n < 5) for (const k of [-1, 1, -w, w]) if (sky(i + k)) data[i + k] = palette[SKY + 6];
        }
      }

      // ---- once in a while -----------------------------------------------------------
      // A hawk is only a shadow on the sand, and a small dark bird against the sky.
      const HAWK = ["...x...", "...x...", "xxxxxxx", ".xxxxx.", "...x...", "..xxx.."];
      function hawk(at) {
        const x = lerp(-0.9, 0.9, at) * 100, z = lerp(120, 84, at) + 9 * Math.sin(at * 7);
        // every pixel near it asks whether its own bit of sand lies in the shadow, so it has no holes
        const [cx, cy] = toScreen(x, surface(x, z), z).map(Math.round), much = Math.round(5 * focal / z);
        for (let py = Math.max(1, cy - much); py < Math.min(h, cy + much); py++) {
          for (let px = Math.max(0, cx - much); px < Math.min(w, cx + much); px++) {
            const i = py * w + px;
            const c = Math.floor((eyeX + across[px] * Z[i] - x) / 1.26 + 3.5), r = Math.floor((z - Z[i]) / 1.9 + 3);
            if (HZ[i] > Z[i] && r >= 0 && r < 6 && HAWK[r][c] === "x") data[i] = palette[darker(i)];
          }
        }
        const by = Math.round(horizon * (0.62 - 0.25 * at)), bx = Math.round(lerp(-0.05, 1.05, at) * w), flap = Math.sin(at * 60) > 0.75 ? -1 : 0;
        for (const [dx, dy] of [[-3, flap - 1], [-2, flap], [-1, 0], [0, 0], [1, 0], [2, flap], [3, flap - 1]]) dot(bx + dx, by + dy, palette[2]);
      }
      // A dust devil walks over the plain behind.
      function devil(at, t) {
        const much = smooth(0, 0.15, at) * smooth(1, 0.8, at);
        const wx = lerp(...view.devil[0], at), wz = lerp(...view.devil[1], at);
        const [x, y] = toScreen(wx, surface(wx, wz), wz);
        const high = 0.23 * focal;
        for (let r = 0; r < high * much; r++) {
          const f = r / high, py = Math.round(y - r);
          const middle = x + Math.sin(r * 0.07 - t * 1.6) * (2 + 7 * f) + 10 * f * f, half = 1.6 + 9 * f * f + 2 * f + (r < 5 ? 5 - r : 0);
          for (let px = Math.ceil(middle - half); px <= middle + half; px++) {
            if (px < 0 || px >= w || py < 0 || py >= h) continue;
            const i = py * w + px, u = (px - middle) / half;
            if (nearest(i) < wz * 0.98) continue;
            const swirl = 0.5 + 0.5 * Math.sin(u * 3 + r * 0.45 - t * 9);
            if ((0.35 + 0.55 * swirl) * (1 - 0.65 * f) * (1 - u * u * 0.6) > BAYER[(py & 7) * 8 + (px & 7)]) data[i] = palette[u * light.x > 0.1 ? 8 : 5];
          }
        }
      }
      // Water that is not there: the sky, upside down, where the air is hot over the farthest sand.
      function mirage(much, t) {
        const [from, to] = view.mirage, base = horizon + 6;
        for (let r = 0; r < 7; r++) {
          const y = base + r, reach = much * (1 - Math.abs(r - 3) / 6);
          const middle = (from + to) / 2, half = ((to - from) / 2) * reach;
          const sway = Math.round(Math.sin(t * 1.4 + r * 1.3) * 1.2);
          for (let x = Math.ceil((middle - half) * w); x < (middle + half) * w; x++) {
            const i = y * w + x;
            if (x < 2 || x >= w - 2 || nearest(i) < 235) continue;
            const above = data[(base - 5 - r * 2) * w + x + sway];
            data[i] = r === 0 || (r + ((x / 9 + t * 0.5) | 0)) % 5 === 0 ? palette[SKY + 6] : above;
          }
        }
      }
      // Somebody in the caravan flies a kite.
      function kite(much, t) {
        const [x, y] = wayAt(walk.at - 68);
        const kx = x + 34 * much + 4 * Math.sin(t * 0.8), ky = y - 8 - 44 * much + 3 * Math.sin(t * 1.3 + 1);
        for (let f = 0; f <= 1; f += 0.024) dot(lerp(x + 1, kx, f), lerp(y - 5, ky, f) + 7 * f * (1 - f), palette[index[clamp(Math.round(lerp(y, ky, f)), 0, h - 1) * w + clamp(Math.round(lerp(x, kx, f)), 0, w - 1)] >= SKY ? 3 : 8]);
        for (let n = 1; n < 8; n++) dot(kx - 1 - n, ky + 2 + n * 0.6 + 1.2 * Math.sin(n * 0.9 - t * 4), n % 3 ? cloth.w.sun : cloth.c.sun);
        for (let r = -3; r <= 3; r++) for (let c = Math.abs(r) - 3; c <= 3 - Math.abs(r); c++) dot(kx + c, ky + r, c + r < 0 ? cloth.c.sun : cloth.o.sun);
      }
      function fallingStar(at) {
        const x = lerp(0.72, 0.4, at) * w, y = lerp(0.1, 0.42, at) * horizon;
        for (let n = 0; n < 26 * Math.sin(at * Math.PI); n++) {
          const px = Math.round(x + n * 1.1), py = Math.round(y - n * 0.32), i = py * w + px;
          if (px > 0 && px < w && py > 0 && sky(i)) data[i] = n < 3 ? white : n < 11 ? pale : palette[SKY + 6];
        }
      }

      // ---- the drawn ripples, laid over the picture ------------------------------------
      function drawMarks(dt, beat) {
        const fade = Math.exp((-8 * dt) / 11);
        for (let y = 1; y < h - 1; y++) {
          if (!drawn[y]) continue;
          let some = 0;
          const fading = (y & 7) === beat;
          for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
            const m = mark[i];
            if (m === 0 && mark[i - 1] === 0 && mark[i + 1] === 0) continue;
            some = 1;
            if (fading) mark[i] = Math.abs(m) < 0.03 ? 0 : m * fade;
            const k = index[i];
            if (k >= SKY || HZ[i] < Z[i]) continue;
            const v = (mark[i - 1] - mark[i + 1]) * light.x + (mark[i + w] - mark[i - w]) * light.z * 0.8 + (mark[i - w] - mark[i + w]) * 0.35;
            const step = Math.round(v * 1.7 + (BAYER[(y & 7) * 8 + (x & 7)] - 0.5) * 0.5);
            if (!step) continue;
            const low = k % 10, dark = low < 4;
            data[i] = palette[k - low + (dark ? clamp(low + step, 0, 3) : clamp(low + step, 4, 9))];
          }
          if (!some) drawn[y] = 0;
        }
      }

      // ---- the first frame is not the first moment ----------------------------------------
      aim(START);
      sweep(0, 1);
      shadePart(0, w);
      for (let i = 0; i < 24; i++) {
        smoke(i / 6 - 4, 1 / 6, 1);
        blow(i / 6 - 4, 1 / 6);
      }

      return {
        frame(t, dt, pointer) {
          const clock = (t + START) % DAY, day = Math.floor((t + START) / DAY);
          aim(clock);
          paint(clock);
          if (pointer) stroke(pointer, dt);
          tell(t, dt);
          travel(dt, clock);
          if (story.phase < 3) renew(story.phase === 1 ? 24 : 10);
          count++;
          pour();
          sweep(count & 7, 8);
          // the light moves slowly, so every eighth pixel at a time is enough
          for (let n = 0; n < Math.max(1, Math.round(dt * 60)); n++) shadePart(0, w, 0, h - 1, (turn++ * 3) & 7);
          for (let i = 0; i < all; i++) data[i] = palette[index[i]];
          drawMarks(dt, count & 7);
          heaven(t, clock);
          const during = (from, to) => (clock > from && clock < to ? (clock - from) / (to - from) : 0);
          const hot = smooth(11, 18, clock) * smooth(40, 33, clock);
          if (hot > 0.02) mirage(hot, t);
          if (!reduced && day % 2 === 0 && during(25, 41)) devil(during(25, 41), t);
          if (during(day % 2 ? 26 : 10, day % 2 ? 34 : 18)) hawk(during(day % 2 ? 26 : 10, day % 2 ? 34 : 18));
          if (!reduced && during(88, 89.3)) fallingStar(during(88, 89.3));
          smoke(t, dt, 1 - 0.75 * light.night);
          blow(t, dt);
          drawDust(t);
          lostLight(t);
          caravan(t, clock);
          const flying = smooth(43, 47, clock) * smooth(61, 57, clock);
          if (flying > 0.02 && walk.rest === 0) kite(flying, t);
          moveGrains(dt);
          pic.show();
        },
        press(x, y) {
          wind.gone = 0;
          for (let dy = -22; dy <= 22; dy++) {
            for (let dx = -30; dx <= 30; dx++) {
              const px = Math.round(x + dx), py = Math.round(y + dy), r = Math.hypot(dx, dy / 0.62);
              if (r > 30 || px < 1 || py < 1 || px >= w - 1 || py >= h - 1) continue;
              drawn[py] = 1;
              const much = 1 - r / 30;
              mark[py * w + px] += (Math.sin((r * TAU) / 7.5) * Math.sqrt(much) - mark[py * w + px]) * Math.min(1, much * 2);
            }
          }
          if (Z[clamp(y | 0, 0, h - 1) * w + clamp(x | 0, 0, w - 1)] > 400) return;
          dig(x, y, 60);
          for (let n = 0; n < 46; n++) {
            const a = Math.random() * TAU, r = 4 + Math.random() * 12;
            addDust(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.6, 0.5);
            if (n < 22) grain(x + Math.cos(a) * r * 0.5, y, Math.cos(a) * 16 + WIND * 0.5, -18 - Math.random() * 26, 1.1, 6 + (n % 4));
          }
        },
      };
    },
  });
})();
