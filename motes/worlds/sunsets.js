// One evening by the water that never ends. Its light goes from one photo in the star river
// (content/eridanus.js) to the next, in the order they were taken, and starts over. The colours
// come from the photos, and so do the kind of cloud and what stands on the far shore.
//
// The puzzle: a photo hangs on a string, not developed yet. Make the evening, the sun and the
// boat like in the photo, and it gets its colours, gets sharp, and gets its clouds. Three photos.
//
// Every pixel is first the number of a colour (see "colour numbers"). The clouds, the shores and
// the hill in front are painted once like that, so all that changes from evening to evening
// is a short list of colours.
(function () {
  const { clamp, lerp, smooth, random, hex, pack, BAYER, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const PACE = 18; // a sunset and the way to the next one take about 1.3 times these seconds
  const HORIZON = 0.615; // how far down the window
  const SUN = 0.455; // how far from the left
  const TURN = 5; // sunsets that go by when a drag crosses the window

  // The puzzle: three photos to match. evening: its place in SUNSETS. sun: how high, in units, which
  // are art pixels in a window of 480 by 300. boat: how far to the right of the sun. twin: an
  // evening that looks nearly the same, but has another far shore. Only the eye can fall for it.
  const ROUNDS = [
    { evening: 3, sun: 14 },
    { evening: 6, sun: 36 },
    { evening: 10, sun: 5, boat: -32, twin: 8 },
  ];
  const BEGIN = { evening: 0, sun: 14, boat: 100 };
  const CLOSER = [1, 0.62, 0.42, 0.26, 0.12, 0]; // the colour in the photo when it is 0, 1, 2 … evenings away
  const NEAR = { sun: 5, boat: 10 }; // so many units away they snap, and twice as far when they are let go
  const SIZE = 10; // of the sun, from its middle to its rim
  const REACH = 26; // so near to the pointer things can be taken
  const ARRIVES = 5; // seconds from the green flash until the light has come ashore

  // sky: from the top down to the horizon. hot: around the sun, further in. cloud: from the
  // shadow to where the sun hits it. far: the other shore, dark, middle and lit. deep: the
  // water between the waves. road: the glitter. land: rock dark and light, then grass or snow
  // dark, middle and lit, then the edge that catches the sun, then the top of the tree.
  // up: how high the sun is by itself. open: only sea under it. glow: how far its light reaches.
  const SUNSETS = [
    {
      name: "san luis reservoir", up: 25, open: true, glow: 2.6, stars: 0, snow: 0,
      sky: ["#5a88c4", "#6f9cd2", "#88b3de", "#a6c7dd", "#c6d0c4", "#e8d5a2"],
      hot: ["#f3d78c", "#fae29a", "#fff0b8"], disc: "#fffbe0",
      cloud: ["#7ba2d0", "#94b6dc", "#b4cbdf", "#d9dacd", "#f5e2ae", "#fff3c8"],
      far: ["#6c7c90", "#a37d4e", "#eaad45"], deep: "#416a96", road: ["#f0cd7c", "#fff3c0"],
      land: ["#17191f", "#39312c", "#4b3c26", "#8a6530", "#d99a3c", "#ffcf62", "#2c3530"],
    },
    {
      name: "eastlake high school", up: 13, glow: 3.6, stars: 0, snow: 0,
      sky: ["#51425e", "#6d4a62", "#93504f", "#c4623b", "#ea842c", "#fbab3a"],
      hot: ["#fdbf48", "#fed45c", "#fee878"], disc: "#fff6a8",
      cloud: ["#3f2f3f", "#5b3f4c", "#7d4448", "#b4532f", "#ee8424", "#fdb94a"],
      far: ["#170c10", "#2c1417", "#7a3420"], deep: "#3b2838", road: ["#f58d28", "#fed86a"],
      land: ["#0c090c", "#1f1318", "#1a1216", "#37201f", "#7a3a22", "#f08a2c", "#2a1a20"],
    },
    {
      name: "sammamish library", up: -7, glow: 2.2, stars: 0.4, snow: 0,
      sky: ["#4f5c8c", "#6977a6", "#8a95bf", "#b0aebb", "#dcb698", "#f8ac5e"],
      hot: ["#fbaa52", "#fdb85a", "#ffc868"], disc: "#ffe0a0",
      cloud: ["#4a4a6c", "#6a6285", "#94798c", "#c98c78", "#f0a062", "#ffc27a"],
      far: ["#12131c", "#1d2028", "#3b2f35"], deep: "#2b3556", road: ["#e79a5c", "#ffcf8c"],
      land: ["#08090d", "#12151b", "#0f1512", "#1c261b", "#3a4426", "#c98a52", "#1c2530"],
    },
    {
      name: "alameda beach", up: 14, open: true, glow: 3.4, stars: 0, snow: 0,
      sky: ["#a39a80", "#bba27a", "#d3a663", "#e6a24a", "#f28e38", "#f77a2c"],
      hot: ["#fba334", "#fdc142", "#fee05a"], disc: "#fff5a0",
      cloud: ["#4b332f", "#6b4636", "#8d5a3c", "#b97a45", "#e6a95a", "#fcd488"],
      far: ["#1c1518", "#33211f", "#6d3a26"], deep: "#5a3a30", road: ["#f79a3e", "#fed67c"],
      land: ["#0d0a0c", "#231a1b", "#1c1413", "#3d261c", "#80492a", "#f5973f", "#33251f"],
    },
    {
      name: "fremont", up: -5, glow: 2.4, stars: 0.6, snow: 0,
      sky: ["#4d4f72", "#6a6889", "#8b84a2", "#b09fae", "#d8b0a0", "#f6bd7a"],
      hot: ["#fbbb66", "#fdc566", "#ffd272"], disc: "#ffe6a4",
      cloud: ["#5c5878", "#7b6d90", "#a3839d", "#cd9a9f", "#ecb298", "#ffd0a0"],
      far: ["#14131c", "#24202c", "#443240"], deep: "#34324f", road: ["#e8aa7c", "#ffd9a0"],
      land: ["#09090e", "#16151c", "#12130f", "#23241a", "#4b4526", "#dba36c", "#211f2c"],
    },
    {
      name: "palisades tahoe", up: 18, glow: 1.8, stars: 0, snow: 1,
      sky: ["#c4c9cc", "#d2d5d2", "#dfdbcb", "#eed7ac", "#ecc9a0", "#dcb8a0"],
      hot: ["#f6dcae", "#fde8bc", "#fff3d4"], disc: "#fffdf0",
      cloud: ["#566e92", "#6d85a4", "#8a9cb2", "#adb7bf", "#d3d4cc", "#f5ecd2"],
      far: ["#2b3850", "#8094b0", "#d3dfec"], deep: "#435b7c", road: ["#f0dab0", "#fffae4"],
      land: ["#141b28", "#2c3850", "#6b81a4", "#a5b8d2", "#d6e2f0", "#fff0d2", "#dfe9f5"],
    },
    {
      name: "cabo", up: 13, open: true, glow: 2.8, stars: 0.15, snow: 0,
      sky: ["#554a6a", "#6a5c7c", "#857591", "#ad8590", "#e29a80", "#fbb469"],
      hot: ["#fcbc5e", "#fdcc62", "#fee07c"], disc: "#fff0a8",
      cloud: ["#6b4a6e", "#944f74", "#c0566e", "#e4635e", "#f87f57", "#ffae70"],
      far: ["#1a1118", "#33191f", "#7c3d38"], deep: "#46304a", road: ["#f58f66", "#ffd08c"],
      land: ["#0d0a10", "#23161f", "#1b1218", "#3a1f27", "#7e3b3c", "#fa8f62", "#33202c"],
    },
    {
      name: "mission dolores park", up: 10, glow: 3, stars: 0, snow: 0,
      sky: ["#737f98", "#8b93aa", "#a8aebd", "#c9cbc9", "#e8dfbe", "#fbdc98"],
      hot: ["#fde39a", "#feecaa", "#fff5c4"], disc: "#fffde4",
      cloud: ["#7f88a0", "#9c9fae", "#bdb6b2", "#dcc9a8", "#f5dca0", "#fff2c8"],
      far: ["#4d5468", "#6e7080", "#c0a183"], deep: "#58667f", road: ["#f4d694", "#fff6cc"],
      land: ["#11130f", "#26251d", "#1e2612", "#38451f", "#6f7a34", "#f0cf7a", "#28331f"],
    },
    {
      name: "potrero hill", up: 21, glow: 3, stars: 0, snow: 0,
      sky: ["#a9b3b4", "#c0c0b0", "#d9cda6", "#edd592", "#f3cb7c", "#f0b56a"],
      hot: ["#f9d66c", "#fee57c", "#fff2a4"], disc: "#ffffff",
      cloud: ["#5c6a7c", "#75808c", "#959897", "#bcb096", "#ead08a", "#fff0b4"],
      far: ["#2f3037", "#4e4d50", "#a08058"], deep: "#4f5b69", road: ["#f5cd68", "#fff4b4"],
      land: ["#100f12", "#2a2828", "#211f16", "#423a22", "#7d6630", "#fbd56a", "#33332c"],
    },
    {
      name: "gateway berkeley", up: -8, glow: 1.7, stars: 1, snow: 0,
      sky: ["#141524", "#1e2032", "#2f364a", "#515a6c", "#948a82", "#e07a44"],
      hot: ["#ea6a38", "#f06a34", "#f8803c"], disc: "#ffb070",
      cloud: ["#1a1b2c", "#2a2b40", "#47435a", "#7a4c50", "#c2553c", "#f27a44"],
      far: ["#0c0b13", "#16141e", "#ffcf86"], deep: "#161a2c", road: ["#b95c3e", "#f79a5c"],
      land: ["#050509", "#0e0e16", "#0a0a10", "#15161a", "#282624", "#a8523a", "#12131f"],
    },
    {
      name: "gull rock", up: 23, open: true, glow: 2.6, stars: 0, snow: 0,
      sky: ["#4c74a6", "#6189b8", "#7fa0c0", "#a9b6b8", "#dccca0", "#f6d38c"],
      hot: ["#f8da8c", "#feeaa6", "#fff6c8"], disc: "#ffffff",
      cloud: ["#474d57", "#5e6269", "#7f7f7e", "#aba292", "#e0cfa2", "#fff3c6"],
      far: ["#33373f", "#4a4b50", "#8d8068"], deep: "#474e58", road: ["#e4c98c", "#fff6d0"],
      land: ["#0d0e10", "#25262a", "#1a1b16", "#35331f", "#6a6038", "#f4dc9c", "#2a2e2c"],
    },
  ];

  // ---- colour numbers ----------------------------------------------------
  const STEPS = 12; // of the sky, and three more around the sun
  const SKY = 0, DISC = 15, FLASH = 16, STAR = 17, CLOUD = 18, FAR = 24, LAMP = 27, BIRD = 28;
  const MIRROR = 32; // the same again, seen in the water
  const DEEP = 64, ROAD = 65, LAND = 67, FAINT = 74, SNOW = 75, SPECK = 76, HALO = 77, COUNT = 78;

  // Mixing in Oklab keeps the way from blue to gold from going grey or green.
  function toLab([r, g, b]) {
    const [R, G, B] = [r, g, b].map((v) => (v / 255) ** 2.2);
    const l = Math.cbrt(0.4122 * R + 0.5363 * G + 0.0515 * B);
    const m = Math.cbrt(0.2119 * R + 0.6807 * G + 0.1074 * B);
    const s = Math.cbrt(0.0883 * R + 0.2817 * G + 0.63 * B);
    return [
      0.2105 * l + 0.7936 * m - 0.0041 * s,
      1.978 * l - 2.4286 * m + 0.4506 * s,
      0.0259 * l + 0.7828 * m - 0.8087 * s,
    ];
  }
  const level = (v) => Math.round(255 * clamp(v) ** (1 / 2.2));
  function fromLab(L, a, b) {
    const l = (L + 0.3963 * a + 0.2158 * b) ** 3;
    const m = (L - 0.1056 * a - 0.0639 * b) ** 3;
    const s = (L - 0.0894 * a - 1.2915 * b) ** 3;
    return pack([
      level(4.0767 * l - 3.3077 * m + 0.231 * s),
      level(-1.2684 * l + 2.6098 * m - 0.3413 * s),
      level(-0.0042 * l - 0.7034 * m + 1.7076 * s),
    ]);
  }
  const between = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  // The colours of a sunset, three numbers for each colour number.
  function palette(s) {
    const lab = (list) => list.map((c) => toLab(hex(c)));
    const all = [];
    const stops = lab(s.sky);
    for (let i = 0; i < STEPS; i++) {
      const at = (i / (STEPS - 1)) * (stops.length - 1);
      const n = Math.min(stops.length - 2, Math.floor(at));
      all.push(between(stops[n], stops[n + 1], at - n));
    }
    all.push(...lab(s.hot), ...lab([s.disc, "#9dffb0", "#f4f1ff"]), ...lab(s.cloud));
    all.push(...lab([...s.far, "#ffd98a", s.far[0]]));
    const deep = toLab(hex(s.deep));
    while (all.length < MIRROR) all.push(deep);
    // The bright ones are mixed with the glitter, or yellow over blue would turn green
    const glitter = toLab(hex(s.road[0]));
    for (let i = 0; i < MIRROR; i++) all.push(i >= STEPS - 2 && i <= DISC ? between(all[i], glitter, 0.45) : between(all[i], deep, 0.24));
    all.push(deep, ...lab(s.road), ...lab(s.land), between(stops[0], [1, 0, 0], 0.4));
    all.push(...lab(["#ffffff", "#fffae6", "#f5d391"]));
    return Float32Array.from(all.flat());
  }

  // ---- noise -------------------------------------------------------------
  // The same soft hills as in tools.js, written out so that it leaves nothing to clean up:
  // painting eleven skies asks for it some ten million times.
  const HASH = new Uint8Array(512);
  {
    const r = random(7);
    for (let i = 0; i < 256; i++) HASH[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const v = HASH[i];
      HASH[i] = HASH[j];
      HASH[j] = v;
    }
    HASH.copyWithin(256, 0, 256);
  }
  function slope(h, x, y, z) {
    const u = (h & 15) < 8 ? x : y;
    const v = (h & 15) < 4 ? y : (h & 13) === 12 ? x : z;
    return (h & 1 ? -u : u) + (h & 2 ? -v : v);
  }
  function layer(a, b, k, x, y, z, u, v) {
    const p = slope(HASH[HASH[a] + k], x, y, z);
    const q = slope(HASH[HASH[a + 1] + k], x, y - 1, z);
    const top = p + (slope(HASH[HASH[b] + k], x - 1, y, z) - p) * u;
    return top + (q + (slope(HASH[HASH[b + 1] + k], x - 1, y - 1, z) - q) * u - top) * v;
  }
  function noise(x, y = 0, z = 0) {
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const fz = Math.floor(z);
    x -= fx;
    y -= fy;
    z -= fz;
    const u = x * x * x * (x * (x * 6 - 15) + 10);
    const v = y * y * y * (y * (y * 6 - 15) + 10);
    const a = HASH[fx & 255] + (fy & 255);
    const b = HASH[(fx & 255) + 1] + (fy & 255);
    const k = fz & 255;
    const here = layer(a, b, k, x, y, z, u, v);
    if (z === 0) return here;
    return here + (layer(a, b, k + 1, x, y, z - 1, u, v) - here) * z * z * z * (z * (z * 6 - 15) + 10);
  }
  function fbm(x, y, z, layers) {
    let sum = 0;
    let size = 1;
    for (let i = 0; i < layers; i++) {
      sum += noise(x, y, z) * size;
      size /= 2;
      x *= 2.03;
      y *= 2.03;
      z *= 2.03;
    }
    return sum / (2 - 2 * size);
  }

  // ---- clouds ------------------------------------------------------------
  // A sky full of cloud is W by H bytes twice: how much light a place gets, and how long it
  // stays when the cloud dissolves (0 is open sky). It is a bit wider than the window and goes
  // around. First a sheet or two say how thick the cloud is everywhere, then `light` works out
  // where the sun gets to. All of them stop now and then (yield), so that no frame has to wait.
  function painter(W, H, sunX, sunY) {
    const thick = new Float32Array(W * H);
    const unit = H / 184;

    // Everywhere at once: how(x, y, up) gives the thickness, and up is 0 at the horizon and 1 at the top.
    function* sheet(how, from = 0, to = H) {
      for (let y = Math.max(0, Math.round(from)); y < Math.min(H, to); y++) {
        const up = (H - 1 - y) / H;
        for (let x = 0; x < W; x++) {
          const t = how(x, y, up);
          const i = y * W + x;
          if (t > thick[i]) thick[i] = Math.min(1, t);
        }
        if (y % 3 === 2) yield;
      }
    }

    // The sheet meets itself where it goes around: fade one end into the other.
    const round = (f) => (x, y, up) => {
      const over = x - (W - 60);
      return over < 0 ? f(x, y, up) : lerp(f(x, y, up), f(x - W, y, up), over / 60);
    };

    // How dark it gets, and how much light comes through, falls on what faces the sun, and shines in thin places
    function* light([base, through, facing, thin]) {
      const lit = new Uint8Array(W * H);
      const hold = new Uint8Array(W * H);
      const reach = [3, 7, 12, 19, 28, 40].map((v) => v * unit);
      const at = (x, y) => (y < 0 || y >= H ? 0 : thick[Math.round(y) * W + ((Math.round(x) + W * 2) % W)] || 0);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          const t = thick[i];
          if (t <= 0) continue;
          // one step towards the sun
          const left = smooth(W - 115, W - 5, x); // the right end comes in again on the left
          const aside = sunX - x + left * W;
          const far = Math.sqrt(aside * aside + (sunY - y) ** 2) + 1e-6;
          const dx = aside / far;
          const dy = (sunY - y) / far;
          let behind = 0;
          for (let k = 0; k < 6 && reach[k] < far; k++) behind += at(x + dx * reach[k], y + dy * reach[k]);
          const wide = 7 * unit;
          const towards =
            0.6 * (at(x - dx * 2, y - dy * 2) - at(x + dx * 2, y + dy * 2)) +
            0.5 * (at(x - dx * wide, y - dy * wide) - at(x + dx * wide, y + dy * wide));
          const v = base + through * Math.exp(-0.75 * behind) + facing * towards + thin * (1 - t);
          lit[i] = clamp(v) * 255;
          hold[i] = 24 + 231 * clamp(0.72 * t + 0.28 * (0.5 + noise((x - left * W) / 26, y / 13, 5)));
        }
        if (y % 3 === 2) yield;
      }
      thick.fill(0);
      return { lit, hold };
    }
    return { W, H, unit, sunX, sunY, thick, sheet, round, light };
  }

  // Rounded lumps with sharp creases between them, like the top of a cauliflower. 0 to about 1
  function lumps(x, y, z, layers = 3) {
    let [sum, size] = [0, 1];
    for (let i = 0; i < layers; i++) {
      sum += Math.abs(noise(x, y, z + i * 3)) * size;
      size *= 0.55;
      x *= 2.1;
      y *= 2.1;
    }
    return sum;
  }

  // Small round clouds side by side, like sheep: 1 in the middle of one, 0 between them
  const jitter = Float32Array.from({ length: 512 }, random(17));
  function flock(x, y) {
    const [cx, cy] = [Math.floor(x), Math.floor(y)];
    let near = 9;
    for (let j = cy - 1; j <= cy + 1; j++) {
      for (let i = cx - 1; i <= cx + 1; i++) {
        const n = ((i * 73 + j * 151) & 255) * 2;
        const d = (i + 0.5 + 0.75 * (jitter[n] - 0.5) - x) ** 2 + (j + 0.5 + 0.75 * (jitter[n + 1] - 0.5) - y) ** 2;
        if (d < near) near = d;
      }
    }
    return clamp(1.05 - near * 1.7);
  }

  // Heap clouds: [where, how high, how wide, how tall, how thick], and `lace` thin bright cloud
  // between them. The lumps eat into the edges, flat below and round on top.
  function* heaps(p, list, seed, lace = null) {
    const blobs = list.map(([at, up, wide, tall, much]) => [at * p.W, p.H * (1 - up), wide * p.unit, tall * p.unit, much]);
    yield* p.sheet((x, y, up) => {
      let body = -1;
      for (let n = 0; n < blobs.length; n++) {
        const [cx, cy, wide, tall, much] = blobs[n];
        let u = x - cx;
        if (u > p.W / 2) u -= p.W;
        else if (u < -p.W / 2) u += p.W;
        const v = (y - cy) / (y > cy ? tall * 0.45 : tall);
        const d = much * (1 - (u / wide) ** 2 - v * v);
        if (d > body) body = d;
      }
      const small = 0.35 + up; // clouds far away are smaller
      const q = lumps(x / 46 / small / p.unit, y / 26 / small / p.unit, seed);
      const heavy = body > -0.25 ? body + 1.5 * q - 0.55 : 0;
      return Math.max(heavy, lace ? lace(x, y, up) : 0);
    });
  }

  // How each evening's clouds are made, by the name of the evening. p.light turns them to the sun.
  const CLOUDS = {
    *"san luis reservoir"(p) {
      yield* p.sheet(p.round(wisps(p, 0.34, 13, 0.34)), 0, p.H * 0.62);
      yield* heaps(p, [[0.12, 0.13, 34, 5, 0.8], [0.7, 0.2, 40, 6, 0.8], [0.8, 0.16, 26, 4, 0.7]], 4);
      return yield* p.light([0.12, 0.5, 0.5, 0.05]);
    },
    *"eastlake high school"(p) {
      yield* p.sheet(p.round((x, y, up) => {
        const z = 1 / (up + 0.17);
        const X = ((x - p.sunX) * z) / 150 / p.unit;
        const big = noise(X * 0.8 + 3.1, z * 1.1, 11) + 0.5 * noise(X * 1.9, z * 2.4, 12);
        const q = lumps(X * 1.7, z * 2.2, 14, 4);
        return (big * 0.9 + q * 0.95 - 0.28 + 0.34 * smooth(0.12, 0.6, up)) * 1.25;
      }));
      return yield* p.light([0.02, 0.8, 1.5, 0.12]);
    },
    *"sammamish library"(p) {
      yield* bars(p, [[0.36, 0.1, 0.5, 2.4], [0.62, 0.15, 0.34, 1.8], [0.2, 0.22, 0.3, 1.6]]);
      return yield* p.light([0.1, 0.8, 0.8, 0.2]);
    },
    *"alameda beach"(p) {
      yield* p.sheet(p.round((x, y, up) => {
        const bend = y / p.unit + 7 * noise(x / 120 / p.unit, 2) + 0.06 * x;
        const long = x / p.unit;
        const layers = 0.75 * Math.exp(-(((up - 0.44) / 0.13) ** 2)) + 0.5 * Math.exp(-(((up - 0.17) / 0.035) ** 2)) + 0.36 * smooth(0.6, 0.95, up);
        const silk = noise(long / 130, bend / 13, 21) + 0.6 * noise(long / 60, bend / 5.5, 22) + 0.35 * noise(long / 24, bend / 2.6, 23);
        return (silk * 1.25 + layers - 0.22) * 1.1;
      }));
      return yield* p.light([0.04, 0.55, 1.1, 0.28]);
    },
    *"fremont"(p) {
      yield* p.sheet(p.round(wisps(p, 0.12, 21, 0.38)));
      return yield* p.light([0.04, 0.6, 0.7, 0.16]);
    },
    *"palisades tahoe"(p) {
      yield* p.sheet(p.round((x, y, up) => {
        const z = 1 / (up + 0.1);
        const n = fbm(((x - p.sunX) * z) / 95 / p.unit, z * 2.6, 31, 5);
        return (n + 0.24) * 1.8 * smooth(0.27, 0.32, up + 0.03 * noise(x / 40, 3));
      }));
      return yield* p.light([0.05, 0.6, 0.9, 0.5]);
    },
    *"cabo"(p) {
      yield* p.sheet(p.round(wisps(p, 0.26, 41, 0.16)));
      return yield* p.light([0.12, 0.68, 0.7, 0.24]);
    },
    *"mission dolores park"(p) {
      yield* heaps(p, [[0.12, 0.36, 60, 13, 0.9], [0.21, 0.33, 44, 9, 0.8], [0.02, 0.33, 30, 8, 0.7]], 8);
      yield* bars(p, [[0.55, 0.62, 0.3, 1.8], [0.7, 0.56, 0.2, 1.4]]);
      return yield* p.light([0.12, 0.7, 0.9, 0.12]);
    },
    *"potrero hill"(p) {
      yield* p.sheet(p.round((x, y, up) => {
        const z = 1 / (up + 0.24);
        const [X, Z] = [((x - p.sunX) * z) / 13 / p.unit, z * 15];
        const cover = noise(X / 9, Z / 9, 3) + 0.5 * noise(X / 4, Z / 4, 4) + 0.42;
        return flock(X + 0.8 * noise(X / 3, Z / 3, 6), Z) * clamp(cover * 2.2) * 0.75 * smooth(0.42, 0.55, up);
      }), 0, p.H * 0.6);
      yield* bars(p, [[0.6, 0.5, 0.8, 8], [0.12, 0.4, 0.7, 9], [0.72, 0.33, 0.6, 6], [0.3, 0.2, 0.7, 4], [0.85, 0.16, 0.4, 2.6]]);
      return yield* p.light([0.08, 0.62, 1.1, 0.3]);
    },
    *"gateway berkeley"(p) {
      yield* bars(p, [[0.3, 0.12, 0.6, 2.4], [0.75, 0.17, 0.5, 2], [0.5, 0.25, 0.3, 1.6]]);
      return yield* p.light([0.05, 0.9, 0.8, 0.15]);
    },
    *"gull rock"(p) {
      const lace = p.round((x, y, up) => {
        const z = 1 / (up + 0.25);
        const X = ((x - p.sunX) * z) / 60 / p.unit;
        return Math.min(0.34, (fbm(X, z * 3.2, 65, 4) + 0.1) * 0.9) * smooth(0.1, 0.25, up);
      });
      yield* heaps(p, [
        [0.13, 0.92, 120, 50, 1.3], [0.3, 0.8, 50, 26, 1], [0.8, 0.95, 110, 40, 1.2],
        [0.22, 0.32, 96, 26, 1.2], [0.36, 0.3, 48, 24, 1.1], [0.6, 0.5, 40, 20, 0.9], [0.68, 0.3, 60, 16, 1], [0.93, 0.36, 70, 22, 1.1],
        [0.1, 0.13, 70, 7, 0.9], [0.45, 0.12, 60, 5, 0.8], [0.75, 0.14, 90, 7, 0.9],
      ], 60, lace);
      return yield* p.light([0.0, 0.62, 1.1, 0.42]);
    },
  };

  // Long flat clouds: [where, how high, how wide, how thick], the first three from 0 to 1.
  function* bars(p, list) {
    for (const [i, [at, up, wide, deep]] of list.entries()) {
      const [cx, cy] = [at * p.W, p.H * (1 - up)];
      const half = (wide * p.W) / 2;
      const T = deep * p.unit;
      const f = (x, y) => {
        let u = (x - cx + p.W * 1.5) % p.W - p.W / 2;
        u /= half;
        if (Math.abs(u) >= 1) return 0;
        const body = (1 - u * u) ** 0.8;
        const middle = cy + 5 * p.unit * noise(x / 80, i * 7) + T * 0.4 * noise(x / 25, i * 7 + 3);
        const v = (y - middle) / T;
        return body - Math.abs(v) + 0.9 * fbm(x / 34, y / 4.5, i * 5, 3);
      };
      yield* p.sheet(p.round(f), cy - 2.4 * T - 6, cy + 2.4 * T + 6);
    }
  }

  // Ice clouds, combed by the wind: lean says how steeply they rise to the right, less how rare they are.
  function wisps(p, lean, seed, less) {
    return (x, y, up) => {
      const along = (x - lean * y) / 130 / p.unit;
      const across = (y + lean * x) / p.unit;
      const big = fbm(along * 0.8, across / 34, seed, 3);
      const hair = noise(along * 1.6, across / 3.4, seed + 9);
      return (big * 1.6 + hair * 0.4 - less) * 1.5 * smooth(0.06, 0.2, up);
    };
  }

  // ---- the far shore -------------------------------------------------------
  // What stands on the other side, from the photo of that evening: the gold hills, the firs, Twin
  // Peaks with the tower. A strip as wide as the window and `up` rows high that ends at the
  // horizon: 0 is nothing, then dark, middle, lit, and a lamp. Where `open` is said above, there
  // has to be a gap of 30 units on both sides of the sun.
  function shoreline(w, up, unit, sunX) {
    const strip = new Uint8Array(w * up);
    const [DARK, MID, LIT, LIGHT] = [1, 2, 3, 4];
    const set = (x, y, c) => {
      x = Math.round(x);
      y = Math.round(y);
      if (x >= 0 && x < w && y >= 0 && y < up) strip[(up - 1 - y) * w + x] = c;
    };
    // x in units from the sun, so that a shore keeps its place in every window
    const X = (x) => sunX + x * unit;
    const at = (x) => (x - sunX) / unit;
    const column = (x, high, c) => {
      for (let y = 0; y < high; y++) set(x, y, c);
    };
    // The height of land at x: humps are [where, how high, how wide].
    const humps = (list, rough = 1.2) => (x) => {
      let high = 0;
      for (const [cx, top, wide] of list) high = Math.max(high, top * Math.exp(-(((x - cx) / wide) ** 2)));
      return (high + rough * noise(x / 9, high) + rough * 0.6 * noise(x / 3.1, 7)) * unit;
    };
    const land = (height, paint) => {
      for (let x = 0; x < w; x++) {
        const high = height(at(x));
        if (high < 1.3) continue; // open sea
        for (let y = 0; y < high; y++) set(x, y, typeof paint === "function" ? paint(at(x), y / unit, high / unit) : paint);
      }
    };
    // A conifer: a jagged triangle around a stem.
    const fir = (x, foot, tall, r) => {
      x = Math.round(X(x));
      tall *= unit;
      for (let y = 0; y < tall; y++) {
        const near = 1 - y / tall;
        const reach = near * tall * 0.2 * (0.55 + 0.45 * ((y * 0.45 + r) % 1)) + (y % 3 === 0 ? 0.6 : 0);
        for (let k = -Math.floor(reach); k <= reach; k++) set(x + k, foot * unit + y, DARK);
      }
      column(x, (foot + 1) * unit + tall, DARK);
    };
    const palm = (x, foot, tall) => {
      x = Math.round(X(x));
      for (let y = 0; y < tall * unit; y++) set(x, foot * unit + y, DARK);
      const y = Math.round((foot + tall) * unit);
      for (const [dx, dy] of [[0, 1], [-1, 1], [1, 1], [-2, 1], [2, 1], [-3, 0], [3, 0], [-1, 0], [1, 0], [-1, 2], [1, 2], [-2, -1], [2, -1], [0, 2], [-3, -1], [3, -1]]) set(x + dx, y + dy, DARK);
    };
    return { strip, unit, DARK, MID, LIT, LIGHT, set, X, column, humps, land, fir, palm };
  }

  const SHORES = {
    "san luis reservoir"(s) {
      s.land((x) => s.humps([[-110, 9, 70], [150, 10, 80]], 0.8)(x) * smooth(34, 60, Math.abs(x)), s.DARK);
      const folds = (cx) => (x, y, high) => {
        const fold = Math.sin((x + y * 1.6 + cx) / 9 + 2 * noise(x / 21, 4)) + (y / high) * 1.6 - 0.9;
        return fold > 0 ? s.LIT : s.MID;
      };
      s.land(s.humps([[-160, 17, 50], [-100, 9, 26], [-235, 26, 60]], 0.8), folds(0));
      s.land(s.humps([[175, 15, 42], [240, 24, 60], [122, 6, 26]], 0.8), folds(30));
    },
    "eastlake high school"(s) {
      s.land(s.humps([[-200, 13, 130], [160, 9, 160], [0, 5, 80]]), s.DARK);
      const r = random(12);
      for (let x = -340; x < 420; x += 3 + 6 * r()) {
        const crowd = 0.55 + 0.45 * noise(x / 37, 2) + 0.35 * smooth(-20, -120, x);
        if (Math.abs(x) < 16) continue;
        s.fir(x, 3, (13 + 24 * r()) * crowd, r());
      }
    },
    "sammamish library"(s) {
      s.land(s.humps([[-260, 13, 110], [0, 6, 400], [260, 11, 90]]), s.DARK);
      const r = random(9);
      for (let x = -340; x < 420; x += 2 + 4 * r()) s.fir(x, 3, 5 + 6 * r() + 22 * smooth(70, 230, Math.abs(x)) * r(), r());
    },
    "alameda beach"(s) {
      s.land((x) => s.humps([[-150, 25, 52], [-225, 21, 60], [-100, 17, 34], [-66, 10, 24]])(x) * smooth(-34, -50, x), s.DARK);
      s.land((x) => s.humps([[190, 9, 60], [260, 13, 50]])(x) * smooth(90, 130, x), s.DARK);
      for (const [x, y] of [[-190, 28], [-166, 34], [-161, 33], [-132, 30], [-126, 29]]) s.column(Math.round(s.X(x)), y * s.unit, s.DARK);
    },
    "fremont"(s) {
      s.land((x) => (7 + 5 * Math.abs(noise(x / 13, 3)) + 3 * noise(x / 4, 8) + 13 * smooth(60, 190, Math.abs(x + 20)) * (0.7 + 0.5 * noise(x / 30, 5))) * s.unit, s.DARK);
      for (const [x, y] of [[-88, 5], [46, 4], [52, 4], [118, 6]]) s.set(s.X(x), y * s.unit, s.LIGHT);
      s.fir(62, 5, 17, 0.3);
      s.fir(71, 5, 11, 0.6);
    },
    "palisades tahoe"(s) {
      const snow = (x, y, high) => {
        const trees = noise(x / 7, y / 3.4, 2) + 0.5 * noise(x / 2.2, y / 1.7, 4) + 0.75 - (y / high) * 1.15;
        if (trees > 0.22) return s.DARK;
        return noise(x / 11 + y / 6, 3) > 0.02 ? s.MID : s.LIT;
      };
      s.land(s.humps([[60, 12, 200]], 0.7), s.DARK);
      s.land(s.humps([[-175, 34, 62], [-95, 19, 40], [-270, 25, 60]], 1.6), snow);
      s.land(s.humps([[96, 25, 26], [150, 15, 60], [240, 27, 50], [20, 8, 40]], 1.6), snow);
    },
    "cabo"(s) {
      const hill = s.humps([[-150, 33, 46], [-205, 25, 50], [-95, 19, 34], [-55, 8, 22]], 1);
      const stepped = (x) => Math.max(hill(x), Math.floor(hill(x) / 4 + 0.4) * 4) * smooth(-28, -40, x);
      s.land(stepped, (x, y) => (noise(x / 5, y / 2.5, 6) > 0.27 ? s.MID : s.DARK));
      // the last rocks of the land, with the arch that the sea has made in them
      s.land(s.humps([[74, 22, 12], [90, 15, 12], [108, 7, 14]], 1.6), (x, y) => (((x - 91) / 4.2) ** 2 + (y / 8.5) ** 2 < 1 ? 0 : noise(x / 4, y / 6, 6) > 0.2 ? s.MID : s.DARK));
      const r = random(3);
      for (let i = 0; i < 22; i++) s.set(s.X(-250 + 200 * r()), (1 + 9 * r() * r()) * s.unit, s.LIGHT);
      for (const [x, y] of [[-118, 21], [-86, 25], [-64, 17]]) s.column(Math.round(s.X(x)), y * s.unit, s.DARK);
    },
    "mission dolores park"(s) {
      const r = random(21);
      s.land(s.humps([[-240, 17, 90], [-150, 10, 60], [150, 5, 200]], 0.6), s.DARK);
      let x = 44;
      while (x < 330) {
        const core = Math.exp(-(((x - 128) / 34) ** 2));
        const [high, wide] = [5 + 5 * r() + core * (6 + 17 * r()), 2 + Math.floor(4 * r())];
        for (let k = 0; k < wide * s.unit; k++) s.column(Math.round(s.X(x)) + k, high * s.unit, k < 1 ? s.LIT : s.MID);
        x += wide + (r() > 0.6 ? 3 * r() : 0);
      }
      for (let y = 0; y < 38; y++) {
        const half = 2.6 * (1 - (y / 38) ** 3);
        for (let k = -half; k <= half; k++) s.set(s.X(112) + k * s.unit, y * s.unit, k < -1 ? s.LIT : s.MID);
      }
      for (let y = 0; y < 30; y++) s.set(s.X(146) + (y < 24 ? ((y * 7) % 3) - 1 : 0), y * s.unit, s.MID);
      for (const [px, foot, tall] of [[-190, 13, 17], [-172, 11, 14], [-128, 7, 15], [-104, 5, 11]]) s.palm(px, foot, tall);
    },
    "potrero hill"(s) {
      // houses all the way up the slope, thinning out below the top
      const town = (x, y, high) => {
        const b = Math.floor(y / 2);
        const a = Math.floor((x + 9 * jitter[b]) / 2.4);
        const roof = jitter[(a * 37 + b * 101) & 511];
        return y > high - 5 - 3 * noise(x / 14, 3) || roof < 0.62 ? s.DARK : roof > 0.93 ? s.LIT : s.MID;
      };
      s.land(s.humps([[-112, 18, 70], [-128, 24, 19], [-90, 23, 17], [-40, 18, 44], [-220, 15, 90], [-5, 8, 40]], 1.5), town);
      s.land(s.humps([[150, 12, 60], [240, 16, 70]], 1), town);
      // Sutro Tower
      const [foot, x0] = [18, -48];
      for (let y = 0; y < 34; y++) {
        const waist = y < 15 ? 3 - y / 9 : y < 24 ? 1.4 + (y - 15) / 9 : 2.4;
        for (const side of [-1, 1]) s.set(s.X(x0) + side * waist * s.unit, (foot + y) * s.unit, s.DARK);
        if (y < 25 || y > 31) s.set(s.X(x0), (foot + y) * s.unit, s.DARK);
        if (y === 8 || y === 15 || y === 24) for (let k = -waist; k <= waist; k += 0.5) s.set(s.X(x0) + k * s.unit, (foot + y) * s.unit, s.DARK);
      }
    },
    "gateway berkeley"(s) {
      s.land(s.humps([[70, 17, 46], [20, 9, 60], [-90, 8, 60], [-190, 11, 80], [160, 7, 80], [250, 10, 60]], 0.7), s.DARK);
      const r = random(8);
      for (let i = 0; i < 60; i++) s.set(s.X(-300 + 640 * r()), 1 + 3 * r() * r() * s.unit, s.LIGHT);
    },
    "gull rock"(s) {
      s.land(s.humps([[330, 14, 60]], 1), s.MID);
      s.land(s.humps([[-74, 12, 8], [-66, 10, 9], [-88, 5, 8], [-108, 3.2, 4]], 1.6), (x, y, high) => (noise(x / 4 - y / 5, y / 9, 4) + y / high > 0.75 ? s.LIT : noise(x / 4 - y / 5, y / 9, 4) > -0.05 ? s.MID : s.DARK));
    },
  };

  // ---- the hill in front ---------------------------------------------------
  // Painted once, over everything, in numbers of `land`, plus one: 0 is nothing.
  const [INK, ROCK, SHADE, GRASS, SUNNY, EDGE, CROWN] = [1, 2, 3, 4, 5, 6, 7];

  // Those who sit there, and somebody who may come along later
  const SITTER = [
    "....hhhh......",
    "...hhhhhh.....",
    "...hhhhhh.....",
    "...hhhhhh.....",
    "....hhhh......",
    ".....hhh......",
    "....hhhhh.....",
    "...hhhhhhh....",
    "...hhhhhhhh...",
    "...hhhhhhhh...",
    ".hhhhhhhhhhh..",
    "hhhhhhhhh.hh..",
    "hhh.hhhhh..hh.",
    "hh..hhhhhh.hh.",
    "hh.hhhhhhh..hh",
    "hhhhhhhhhhh.hh",
  ];
  const FRIEND = [
    "...hhhh......",
    "..hhhhhh.....",
    "..hhhhhhh....",
    "..hhhhhhh....",
    "...hhhhhh....",
    "...hhhhhh....",
    "...hhhhhhh...",
    "..hhhhhhhh...",
    "..hhhhhhhhh..",
    "..hhhhhhhhh..",
    ".hhhhhhhhhh..",
    "hhhhhhhhhhh..",
    "hhh.hhhhhhh..",
    "hh.hhhhhhhh..",
    "hhhhhhhhhhhh.",
  ];
  const DOG = [
    "....h.......",
    "...hhhh.....",
    "..hhhhh.....",
    "hhhhhhh.....",
    "hhhhhhhh....",
    "...hhhhhh...",
    "...hhhhhhh..",
    "...hhhhhhhh.",
    "...hhhhhhhh.",
    "...hh.hhhhh.",
    "...hh.hhhhh.",
    "..hhhhhhhhh.",
  ];
  const WALK = [
    ["..hhh..", ".hhhhh.", ".hhhhh.", ".hhhhh.", "..hhh..", ".hhhh..", ".hhhhh.", ".hhhhh.", "hhhhhhh", "..hhh.h", "..hhh..", "..hhhh.", ".hh.hh.", ".hh..hh", ".h....h", "hh...hh"],
    ["..hhh..", ".hhhhh.", ".hhhhh.", ".hhhhh.", "..hhh..", ".hhhh..", ".hhhhh.", ".hhhhh.", ".hhhhh.", ".hhhhh.", "..hhh..", "..hhh..", "..hhh..", "..hhh..", "..hh...", ".hhh..."],
  ];

  // l is the lit side of the sail
  const BOAT = ["......d......", "......dl.....", ".....ddl.....", ".....ddll....", "....dddll....", "....dddlll...", "...ddddlll...", "...ddddllll..", "..dddddllll..", "..dddddlllll.", "......d......", "ddddddddddddd", ".ddddddddddd.", "..ddddddddd.."];
  function foreground(w, h, unit) {
    const front = new Uint8Array(w * h);
    const set = (x, y, c) => {
      x = Math.round(x);
      y = Math.round(y);
      if (x >= 0 && y >= 0 && x < w && y < h) front[y * w + x] = c;
    };
    // On an upright phone the hill is higher, steeper and not so wide, and the tree is smaller
    const [lift, squeeze, treeX, treeSize] = h > w ? [22, 0.86, 40, 0.78] : [0, 1, 82, 1];
    // The top of the hill: how far from the right edge, and how high, in units
    const PATH = [[0, 97], [36, 95], [78, 89], [112, 79], [134, 71], [148, 67], [176, 65], [183, 55], [189, 41], [201, 29], [210, 13], [226, 0], [999, -90]];
    const top = (x) => {
      const X = (w - x) / unit / squeeze;
      const n = PATH.findIndex((q) => q[0] > X);
      if (n <= 0) return h - (PATH[0][1] + lift) * unit;
      const [a, b] = [PATH[n - 1], PATH[n]];
      const high = lerp(a[1], b[1], (X - a[0]) / (b[0] - a[0])) + lift * (1 - smooth(180, 270, X));
      const flat = 1 - 0.8 * smooth(140, 150, X) * (1 - smooth(172, 180, X));
      return h - (high + flat * (1.6 * noise(X / 11, 3) + 0.8 * noise(X / 3, 5))) * unit;
    };
    // How deep the grass hangs over the rock
    const turf = (x) => 20 + 9 * noise(x / 15, 2) + 4 * noise(x / 5, 4) - 0.1 * ((w - x) / unit - 60);
    for (let x = 0; x < w; x++) {
      const y0 = top(x);
      const X = (w - x) / unit / squeeze;
      for (let y = Math.max(0, Math.round(y0)); y < h; y++) {
        const d = (y - y0) / unit;
        let c;
        if (X > 180 || d > turf(x)) {
          // big slabs that lean to the right. Those that look to the left get some light
          const [a, b] = [(x + y * 0.45) / unit, y / unit];
          const slab = (q) => noise(q / 15, b / 34, 1) + 0.45 * noise(q / 6, b / 12, 2);
          const facing = slab(a + 2.2) - slab(a - 2.2);
          c = facing > 0.2 && d < 74 + 20 * noise(x / 20, 9) ? (facing > 0.46 && d < 40 ? GRASS : ROCK) : INK;
        } else {
          const blade = noise(x / 2.2, y / 5, 7) * 7;
          c = d + blade < 3 ? SUNNY : d + blade < 9 ? GRASS : SHADE;
        }
        set(x, y, c);
      }
    }
    const r = random(33);
    for (let x = w; x > w - 178 * unit * squeeze; x -= 1 + 2 * r()) {
      const X = (w - x) / unit / squeeze;
      const tall = 1 + (X > 128 ? 1.5 : 4) * r() * unit;
      const c = r() > 0.45 ? SUNNY : GRASS;
      for (let k = 0; k < tall; k++) set(x + (k * k) / (tall * 5), top(x) + 1 - k, c);
    }

    // A cypress that has stood in the wind from the sea all its life
    {
      const tree = new Uint8Array(w * h);
      const [bx, by] = [w - treeX * unit, top(w - treeX * unit) + 3];
      const size = unit * treeSize;
      const dot = (x, y, c) => {
        [x, y] = [Math.round(bx + x * size), Math.round(by - y * size)];
        if (x >= 0 && y >= 0 && x < w && y < h) tree[y * w + x] = c;
      };
      const limb = (points, thick, thin) => {
        for (let n = 0; n + 1 < points.length; n++) {
          const [[x0, y0], [x1, y1]] = [points[n], points[n + 1]];
          const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * size * 1.4);
          for (let i = 0; i <= steps; i++) {
            const q = i / steps;
            const half = lerp(thick, thin, (n + q) / (points.length - 1)) / 2;
            for (let k = -half; k <= half; k += 0.7 / size) dot(lerp(x0, x1, q) + k, lerp(y0, y1, q), k < -half + 1.4 && thick > 4 ? GRASS : INK);
          }
        }
      };
      limb([[-3, -3], [-1, 8], [5, 20], [8, 32]], 10, 6.5);
      limb([[-9, -3], [-1, 6]], 4, 4);
      limb([[8, 30], [2, 42], [-12, 52], [-22, 60]], 5, 2);
      limb([[8, 32], [16, 46], [18, 60], [30, 78]], 5.5, 2.4);
      limb([[15, 44], [32, 54], [50, 60], [70, 72]], 4.5, 2);
      limb([[6, 26], [22, 36], [42, 40], [60, 48]], 4, 1.6);
      limb([[-10, 51], [-20, 50], [-30, 53]], 2, 1.4);
      const leaves = (cx, cy, rx, ry, seed) => {
        for (let y = -ry * 1.3; y <= ry * 1.5; y += 0.7 / size) {
          for (let x = -rx * 1.25; x <= rx * 1.25; x += 0.7 / size) {
            const flat = y < 0 ? 1.9 : 1;
            const d = (x / rx) ** 2 + ((y * flat) / ry) ** 2 + 0.7 * noise(x / 8, y / 5, seed) + 0.5 * noise(x / 2.6, y / 2, seed + 4);
            if (d < 0.88) dot(cx + x, cy + y, INK);
          }
        }
      };
      for (const [n, plate] of [
        [-24, 61, 17, 8], [-10, 70, 21, 9], [10, 78, 24, 10], [30, 86, 27, 11], [54, 92, 30, 11], [80, 90, 24, 10],
        [24, 70, 20, 7], [48, 74, 26, 9], [72, 74, 26, 9], [-33, 54, 9, 4], [58, 52, 22, 8], [80, 56, 20, 8], [38, 45, 11, 4],
      ].entries()) leaves(...plate, n);
      // the sun gets in from the left and from below, the sky lies on top
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w; x++) {
          const i = y * w + x;
          if (!tree[i]) continue;
          let c = tree[i];
          if (c === INK && y < by - 40 * size) {
            const patch = noise(x / 8, y / 6, 3) > -0.12;
            if (!tree[i - 1] && !tree[i + w] && patch) c = EDGE;
            else if ((!tree[i - 1] || !tree[i - 2]) && patch) c = SUNNY;
            else if (!tree[i - w] || (!tree[Math.max(0, i - 2 * w)] && noise(x / 3, y / 3, 8) > 0)) c = CROWN;
          }
          front[i] = c;
        }
      }
    }

    // the bank on the left
    for (let x = 0; x < w; x++) {
      const high = (27 * (1 - (x / unit / 165) ** 1.4) + 2.5 * noise(x / 9, 8) + (lift ? 10 : 0)) * unit;
      for (let k = 0; k < high; k++) {
        const c = k > high - 2 - 2 * noise(x / 3, 2) ? GRASS : k + 9 * noise(x / 2.5, k / 7) > high * 0.62 ? SHADE : INK;
        set(x, h - 1 - k, c);
      }
    }
    const bank = (x) => h - (27 * (1 - (x / unit / 165) ** 1.4) + (lift ? 10 : 0)) * unit;
    return { front, top, bank, seat: Math.round(w - 175 * unit * squeeze) };
  }

  // Dry fennel and long grass that stand in front of it all, as loose pixels: x, y, how much
  // the wind moves it, colour.
  function meadow(upright, unit, bank) {
    const list = [];
    const r = random(71);
    const stalk = (x0, tall, bend, c) => {
      const y0 = bank(x0) + 3;
      const at = (q) => [x0 + bend * q * q * unit, y0 - tall * q * unit];
      for (let k = 0; k <= tall * unit; k++) {
        const q = k / (tall * unit);
        list.push([...at(q), q * q * tall * 0.05, c]);
      }
      return at;
    };
    const umbel = (x, y, size, move) => {
      // rays from one point to a flat, broken top
      for (let k = -size; k <= size; k++) {
        const high = size * 0.75 - (k * k) / (size * 3.2);
        for (let q = 0.25; q < 1; q += 0.34) if ((k + size) % 2 === 0) list.push([x + k * q, y - high * q, move, INK]);
        if (r() > 0.18) list.push([x + k, y - high, move, k < 0 && r() > 0.35 ? EDGE : INK]);
      }
    };
    const wide = upright ? 0.5 : 1; // there is less room for it
    for (let i = 0; i < 90 * wide; i++) stalk(r() * 150 * wide * unit, 7 + 16 * r() * r(), 3 + 5 * r(), r() > 0.7 ? GRASS : INK);
    for (const [x, tall, bend, size] of [
      [15, 88, 5, 5], [27, 118, 9, 7], [41, 76, 7, 5], [6, 62, 3, 4], [58, 56, 6, 4], [80, 38, 5, 3], [101, 30, 4, 3],
    ]) {
      if (upright && x > 45) continue;
      const at = stalk(x * wide * unit, tall * (upright ? 0.8 : 1), bend, INK);
      umbel(...at(1), Math.round(size * unit), tall * 0.05);
      let side = 1;
      for (let q = 0.5; q < 0.9; q += 0.15 + 0.05 * r()) {
        side = -side;
        const [sx, sy] = at(q);
        const [long, up] = [(1 - q) * tall * 0.3 + 5, (1 - q) * tall * 0.34 + 6];
        for (let k = 0; k <= 1; k += 1 / (up * unit)) list.push([sx + side * long * unit * k ** 0.7, sy - up * unit * k, q * q * tall * 0.05, INK]);
        umbel(sx + side * long * unit, sy - up * unit, Math.max(2, Math.round((size - 1.5) * unit)), q * q * tall * 0.05);
      }
    }
    return list;
  }

  // ---- photo paper ---------------------------------------------------------
  // What is drawn over the picture has colours of its own, not those of the evening.
  const ink = (text) => pack(hex(text));
  const [GOLD, DARK, PAPER, FOLD, DIM, WARM] = ["#f5d391", "#241a24", "#f4ecdc", "#cfc2b0", "#5b4c58", "#dd6f35"].map(ink);
  // Letters for the names, five rows of three: only those that are needed
  const LETTERS = {
    a: "25755", b: "65656", c: "34443", d: "65556", e: "74647", g: "34553", h: "55755",
    k: "55655", l: "44447", m: "57755", o: "25552", r: "65655", u: "55557",
  };
  // What has to be right: the evening, the sun, the boat
  const SIGNS = {
    sky: ["..##...", ".####..", "######.", "#######", "......."],
    sun: ["..###..", ".#####.", ".#####.", ".#####.", "..###.."],
    boat: ["...#...", "..##...", ".###...", "#######", ".#####."],
  };

  // ---- the world -----------------------------------------------------------
  MOTES.add({
    id: "sunsets",
    title: "one endless sunset",
    glow: "#ff8f6b",
    open(canvas, { w, h, reduced, done, from, safe, sing, tell, found }) {
      const pic = screen(canvas);
      const unit = h > w ? w / 225 : clamp(h / 300, 0.68, 1.25); // one art pixel in a window of 480 by 300
      const horizon = Math.round(h * HORIZON);
      const sunX = Math.round(w * SUN);
      const N = SUNSETS.length;
      const calm = reduced ? 0.35 : 1;
      const lab = new Float32Array(COUNT * 3); // the colours of what was painted last, for mixing

      const colours = SUNSETS.map(palette);
      const now = new Uint32Array(COUNT); // the colours of this moment
      const dots = new Uint8Array(w * h); // the picture, in colour numbers
      const plain = new Uint8Array(w * horizon); // the sky without dithering, for the water
      const { front, top, bank, seat } = foreground(w, h, unit); // seat: where somebody sits
      const grass = Float32Array.from(meadow(h > w, unit, bank).flatMap(([x, y, move, c]) => [x, Math.round(y), move, c]));
      const gusts = new Float32Array(w / 8 + 40);
      const up = Math.round(62 * unit);
      const shores = [];

      // Which step of the sky's colours a row has, and how near the sun a place is (0 to 1). The
      // sun is in row `horizon` of that list, so that it can go up and down.
      const rise = Float32Array.from({ length: horizon }, (_, y) => (y / (horizon - 1)) ** 1.25 * (STEPS - 1));
      const near = new Float32Array(w * horizon * 2);
      for (let y = 0; y < horizon * 2; y++) {
        for (let x = 0; x < w; x++) near[y * w + x] = Math.exp(-Math.hypot((x - sunX) / 1.5, (y - horizon) * 1.1) / (38 * unit));
      }

      // Clouds take a while to paint, so it is done a little in every frame
      const W = w + 120;
      const paint = painter(W, horizon, sunX, horizon - 10 * unit);
      const skies = [];
      const age = SUNSETS.map(() => 0); // for how long each sky has been drifting
      let work = null;
      function paintSome(i) {
        if (work?.i !== i) {
          paint.thick.fill(0);
          work = { i, steps: CLOUDS[SUNSETS[i].name](paint) };
        }
        const { done: ready, value } = work.steps.next();
        if (!ready) return;
        skies[i] = value;
        work = null;
      }
      const need = (i) => {
        while (!skies[i]) paintSome(i);
      };
      // The waves: a square of 256 by 256 heights that meets itself at every side
      const waves = new Int8Array(65536);
      {
        const r = random(4);
        const sine = Float32Array.from({ length: 256 }, (_, i) => Math.sin((i / 128) * Math.PI));
        const sum = new Float32Array(65536);
        for (let n = 0; n < 26; n++) {
          const [a, b, c] = [Math.round((r() - 0.5) * 14), 3 + Math.round(r() * 15), Math.floor(r() * 256)];
          for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) sum[y * 256 + x] += sine[(a * x + b * y + c) & 255];
        }
        for (let i = 0; i < 65536; i++) waves[i] = clamp(sum[i] * 15, -127, 127);
      }
      const bump = new Float32Array(w * (h - horizon)); // what rings add to them
      const rings = []; // { x, y, born, strong }
      const ring = (x, y, t, strong = 1) => {
        if (y < horizon + 3) return;
        rings.push({ x, y, born: t, strong });
        if (rings.length > 14) rings.shift();
      };

      const r = random(5);
      const stars = Array.from({ length: 110 }, () => [Math.floor(r() * w), Math.floor(r() ** 1.3 * horizon * 0.75), r()]);
      const flakes = Array.from({ length: Math.round((w * h) / 1100) }, () => [r() * w, r() * h, r()]);
      const ground = (x) => Math.round(top(x)) + 1;

      // ---- the photos on the string
      const COMES = 3.1; // seconds until a finished photo hangs in its place. It stays large for 2.3 of them
      const IMAGE = h < 230 || w < 250 ? { w: 72, h: 56 } : { w: 88, h: 66 };
      const CARD = { w: IMAGE.w + 8, h: IMAGE.h + 18 };
      // the string hangs through a little
      const sag = (x) => safe.top + 11 + 12 * 4 * (x / w) * (1 - x / w);
      const SLOT = { x: h > w ? 5 : 9, y: Math.round(sag(CARD.w / 2 + 7)) + 4 }; // for the one that is not done yet
      const METER = h > w ? { x: SLOT.x + 4, y: SLOT.y + CARD.h + 4 } : { x: SLOT.x + CARD.w + 6, y: SLOT.y + 2 };
      const place = (n) => w - (n + 1) * (CARD.w / 2 + 5) - 3; // and the small ones, from the right
      const album = []; // the finished ones: { card, came }
      let film = null; // the one to match: { full, bare, lab, card, came, look }
      let leaving = null; // the one that was just done
      // What a photo shows: every so many pixels, and how many of its own lie above the horizon and left of the sun
      const [step, high, left] = [2.5 * unit, Math.round(IMAGE.h * 0.68), Math.round(IMAGE.w * SUN)];
      const spread = random(23);
      const grain = Float32Array.from({ length: IMAGE.w * IMAGE.h * 2 }, () => spread() * 2 - 1);
      const table = new Uint32Array(COUNT);

      // ---- where everything is
      let round = done ? ROUNDS.length : from || 0; // how many photos are done
      let free = !!done; // nothing is left to solve, and the evenings go by
      const limits = { sun: [0, 60], boat: [(14 - sunX) / unit, Math.min(BEGIN.boat, (w * 0.71 - sunX) / unit)] };
      const begin = (n) => {
        const last = n ? ROUNDS[n - 1] : BEGIN;
        return { sky: last.evening, sun: last.sun, boat: limits.boat[1] };
      };
      // is: what one sees. want: where it goes to. Evenings are counted on and on, so that 11 is 0 again.
      const is = begin(Math.min(round, ROUNDS.length));
      const want = { ...is };
      if (free) is.sun = want.sun = SUNSETS[is.sky % N].up;
      const evening = () => ((is.sky % N) + N) % N;
      need(evening());

      let grip = null; // what the pointer holds: { what, x, y, from, like, moved }
      let wasDown = false;
      let used = free; // somebody has turned the sky once
      let rest = 9; // seconds since something was let go
      const warm = { sun: 0, boat: 0 }; // they feel a pointer that comes near
      const fits = { sky: false, sun: false, boat: false };
      const heard = {}; // how near each was when it last sang, in six steps
      let together = 0; // for how long all of it has been right
      let shake = 0; // the photo swings when something got worse
      let lastT = 0;
      let solved = null; // when the last photo was done
      let green = 0; // how far the green rim has got, from 0 to 1
      let flash = null; // when the green flash began
      let friend = free ? 0 : null; // when somebody came along to sit there too

      const sunAt = () => [sunX, horizon - is.sun * unit];
      const boatAt = () => [sunX + is.boat * unit, horizon + 2];
      const canTake = (what) => (what === "sun" ? round > 0 || free : what === "boat" && round === ROUNDS.length - 1);
      const away = (n, sky = is.sky) => {
        const d = (((sky - n) % N) + N) % N;
        return Math.min(d, N - d);
      };
      const arrows = () => {
        const y = Math.round(Math.max(h * 0.42, SLOT.y + CARD.h + (h > w ? 50 : 18)));
        return [[9, y], [w - 10, y]];
      };

      return {
        frame(t, dt, pointer) {
          t += 40; // as if it had been going for a while
          lastT = t;
          takePhotos(t);
          if (dt > 0) {
            handle(t, dt, pointer);
            if (round === ROUNDS.length) finale(t, dt);
          }
          const since = flash === null ? 99 : t - flash;
          paintSkies(dt);
          scene(t, { ...is, sky: evening(), boat: round < ROUNDS.length - 1 ? null : is.boat }, since);

          const moving = pointer && Math.hypot(pointer.dx, pointer.dy) > 0.5;
          if (moving && (!grip || grip.what === "sky") && t - (rings.at(-1)?.born ?? 0) > 0.16) ring(pointer.x, pointer.y, t, 0.7);
          if (Math.floor(t / 11) !== Math.floor((t - dt) / 11)) ring(w * (0.3 + 0.3 * r()), lerp(horizon, h, 0.25 + 0.6 * r()), t, 0.8); // a fish

          for (let i = 0, k = 0; i < COUNT; i++, k += 3) now[i] = fromLab(lab[k], lab[k + 1], lab[k + 2]);
          const { data } = pic;
          for (let i = 0; i < data.length; i++) data[i] = now[dots[i]];
          if (!free && round < ROUNDS.length) drawHandles(t);
          drawString(t);
          drawPhotos(t, dt);
          pic.show();
        },
        // a round that was won is the one that counts until the next photo is there
        goal: () => ({ round: resting() ? round - 1 : round, of: ROUNDS.length, part: resting() ? 1 : alike() }),
        help,
        demo,
        again() {
          if (round === ROUNDS.length) return;
          Object.assign(want, begin(round));
          want.sky += N * Math.round((is.sky - want.sky) / N); // the short way
          grip = null;
        },
        caption: () => (free ? SUNSETS[Math.round(evening()) % N].name : ""),
      };

      // ---- the picture, from: which evening, how high the sun, where the boat (null: none), and for a
      // photo, still: nothing has drifted yet, and bare: without clouds
      function scene(t, view, since = 99) {
        const one = Math.floor(view.sky);
        const two = (one + 1) % N;
        const m = view.sky - one;
        need(one);
        if (m > 0.2) need(two);
        const [A, B] = [SUNSETS[one], SUNSETS[two]];
        const go = smooth(0.1, 0.9, m);
        const part = (name) => lerp(A[name], B[name], go);
        // How dark it is because the sun is lower than usual, and how light if it is higher
        const dusk = clamp((Math.min(part("up"), 8) - view.sun) / 17);
        const day = clamp((view.sun - part("up")) / 45);
        const bloom = smooth(0, 1.6, since) * (1 - smooth(3.6, 7.5, since));
        const there = 1 - smooth(0.2, 0.47, m) + smooth(0.53, 0.8, m); // the far shore, or only haze
        mixColours(colours[one], colours[two], go, dusk, day, bloom, there);
        const sunY = horizon - view.sun * unit;
        drawSky(one, two, m, (part("glow") * 2 + warm.sun * 1.4) * (1 - 0.35 * dusk), sunY, dusk * 1.4 + day * 2.2, dusk, view.still, view.bare);
        drawStars(t, part("stars") + dusk * 0.35);
        drawSun(sunY, (SIZE + (view.still ? 0 : warm.sun * 1.2)) * unit);
        drawShore(m < 0.5 ? one : two, there * 5);
        if (!view.still) drawFar(t);
        drawBloom(bloom);
        drawWater(t * calm, t, since, view.sun);
        if (view.boat !== null) drawBoat(t, view.boat, view.still);
        if (since < 99) drawLight(t, since);
        drawFront(t, since);
        if (!view.still) drawSnow(t, part("snow"));
      }

      // Skies are painted ahead of time: the ones that are needed next first
      function paintSkies(dt) {
        const here = Math.round(evening()) % N;
        const order = [ROUNDS[round]?.evening ?? here, (here + 1) % N, ...ROUNDS.map((q) => q.evening)];
        const next = [...order, ...SUNSETS.map((_, i) => (here + i) % N)].find((i) => !skies[i]);
        const waiting = (round < ROUNDS.length && !film) || Object.keys(album).length < round;
        const stop = performance.now() + (waiting ? 4 : 1.5);
        while (next !== undefined && !skies[next] && performance.now() < stop) paintSome(next);
        const one = Math.floor(evening());
        for (let i = 0; i < N; i++) age[i] = i === one || (i === (one + 1) % N && evening() - one > 0.2) ? age[i] + dt * calm : 0;
      }

      // ---- what one can do
      function resting() {
        return !!leaving || (solved !== null && round < ROUNDS.length && !film);
      }
      function playing() {
        return film && lastT - film.came > 0.5;
      }
      function thingNear(p) {
        let [best, what] = [Math.max(15, REACH * unit), "sky"];
        for (const [name, [x, y]] of [["sun", sunAt()], ["boat", boatAt()]]) {
          const d = Math.hypot(p.x - x, p.y - y);
          if (canTake(name) && d < best) [best, what] = [d, name];
        }
        return what;
      }

      function handle(t, dt, pointer) {
        const down = !!pointer?.down;
        const close = grip?.what || (pointer && thingNear(pointer));
        for (const what of ["sun", "boat"]) warm[what] += ((close === what ? 1 : 0) - warm[what]) * Math.min(1, dt * 6);
        const allowed = free ? flash === null : playing();
        if (down && !wasDown && allowed) grip = { what: close, x: pointer.x, y: pointer.y, from: want[close], like: alike(), moved: 0 };
        if (grip && !down) letGo();
        wasDown = down;
        rest += dt;
        if (grip) {
          rest = 0;
          const [dx, dy] = [pointer.x - grip.x, pointer.y - grip.y];
          grip.moved = Math.max(grip.moved, Math.hypot(dx, dy));
          if (grip.what === "sky") want.sky = grip.from + (dx / w) * TURN;
          if (grip.what === "sun") want.sun = clamp(grip.from - dy / unit, free ? -SIZE - 2 : limits.sun[0], limits.sun[1]);
          if (grip.what === "boat") want.boat = clamp(grip.from + dx / unit, ...limits.boat);
          if (grip.what === "sky" && grip.moved > 12) used = true;
        } else if (free) byItself(dt);
        if (free || flash !== null) {
          // the boat sails home, and comes by again
          want.boat = want.boat < limits.boat[0] - 130 ? limits.boat[1] + 200 : want.boat - dt * 2.5;
        }

        // Everything snaps: the sky to an evening, the sun and the boat to where they are in the photo
        const goal = ROUNDS[round];
        const whole = Math.floor(want.sky);
        const sky = whole + smooth(0.25, 0.75, want.sky - whole);
        is.sky += (sky - is.sky) * Math.min(1, dt * 12);
        for (const what of ["sun", "boat"]) {
          const to = goal && canTake(what) && Math.abs(want[what] - goal[what]) < NEAR[what] ? goal[what] : want[what];
          is[what] += (to - is[what]) * Math.min(1, dt * (!grip && Math.abs(to - is[what]) > 30 ? 3 : 14));
        }
        shake = Math.max(0, shake - dt * 1.4);
        if (!goal || !playing()) return;

        // Say at once if it got warmer, and if something is right
        let all = true;
        for (const what of parts()) {
          const like = likeness(what);
          const step = Math.floor(like * 6);
          if (step > (heard[what] ?? 9)) sing(step + (what === "sky" ? 0 : 1));
          heard[what] = step;
          const right = like === 1;
          if (right && !fits[what]) tell("good");
          fits[what] = right;
          all = all && right;
        }
        together = all ? together + dt : 0;
        if (together > 0.35) solve(t);
      }
      function letGo() {
        if (grip.what === "sky") {
          // a press on one of the two arrows is a turn too
          const arrow = arrows().findIndex(([x, y]) => Math.hypot(grip.x - x, grip.y - y) < 16);
          if (grip.moved < 5 && arrow >= 0) want.sky += arrow ? 1 : -1;
          want.sky = Math.round(want.sky);
          if (arrow >= 0) used = true;
        } else {
          // let go not quite there: it goes the last bit by itself
          const goal = ROUNDS[round]?.[grip.what];
          if (goal !== undefined && Math.abs(want[grip.what] - goal) < NEAR[grip.what] * 1.8) want[grip.what] = goal;
        }
        if (playing() && alike() < grip.like - 0.02) {
          tell("bad");
          shake = 1;
        }
        grip = null;
      }
      // Afterwards the evenings go by, and a sun that was moved goes back
      function byItself(dt) {
        if (flash !== null || rest < 4) return;
        const natural = SUNSETS[Math.round(evening()) % N].up;
        want.sun += clamp((natural - want.sun) * 0.8, -6, 6) * dt;
        if (Math.abs(want.sun - natural) < 6) want.sky += (dt * calm * (0.35 + 1.3 * Math.sin(Math.PI * (want.sky % 1)) ** 2)) / PACE;
      }

      // ---- how alike the sky and the photo are, each from 0 to 1
      function parts() {
        return ["sky", "sun", "boat"].slice(0, round + 1);
      }
      function likeness(what, at = is) {
        const goal = ROUNDS[round];
        if (what === "sky") {
          const d = away(goal.evening, at.sky);
          if (d < 0.06) return 1;
          const near = Math.floor(Math.min(4.999, d));
          return lerp(CLOSER[near], CLOSER[near + 1], Math.min(1, d - near));
        }
        const d = Math.abs(at[what] - goal[what]);
        return d < 0.6 ? 1 : clamp(1 - d / (1.25 * Math.abs(begin(round)[what] - goal[what]))) * 0.97;
      }
      function alike() {
        if (round === ROUNDS.length) return 1;
        const list = parts();
        // from where the round began, so that its lamp begins at 0
        const start = begin(round);
        const gain = (what) => clamp((likeness(what) - likeness(what, start)) / (1 - likeness(what, start)));
        return list.reduce((sum, what) => sum + gain(what), 0) / list.length;
      }

      // ---- words, and the little hand
      function help(level) {
        if (resting() || round === ROUNDS.length) return "";
        if (level === 0) return ["drag the sky until it matches the photo", "match the photo: drag the sky and the sun", "match the photo: sky, sun and the little boat"][round];
        const goal = ROUNDS[round];
        const wrong = parts().find((what) => likeness(what) < 1);
        if (level === 1) {
          const twin = goal.twin !== undefined && away(goal.twin) < 0.3;
          if (twin) return "nearly the same colours, but compare the far shore";
          if (wrong === "sky") return "the photo gets its colours when the evening gets closer";
          if (wrong === "sun") return "the evening is right. the sun makes the photo sharp";
          return "only the boat is left. it brings back the clouds";
        }
        if (wrong === "sky") {
          const way = toGoal();
          const many = ["none", "one evening", "two evenings", "three evenings", "four evenings", "five evenings"];
          return `drag the sky to the ${way > 0 ? "right" : "left"}, ${many[Math.abs(way)]} on`;
        }
        const more = goal[wrong] - is[wrong];
        const bit = Math.abs(more) < 24 ? "a little further " : "";
        if (wrong === "sun") return `pull the sun ${bit}${more > 0 ? "up" : "down"}, until the photo is sharp`;
        return `sail the boat ${bit}to the ${more > 0 ? "right" : "left, past the sun"}`;
      }
      // So many evenings the shortest way, to the right if more than 0
      function toGoal() {
        const d = (((ROUNDS[round].evening - Math.round(want.sky)) % N) + N) % N;
        return d > N / 2 ? d - N : d;
      }
      function demo(level) {
        if (round === ROUNDS.length) return null;
        const goal = ROUNDS[round];
        const wrong = level ? parts().find((what) => likeness(what) < 1) : "sky";
        if (wrong === "sun") return [[...sunAt(), true], [sunX, horizon - goal.sun * unit, true]];
        if (wrong === "boat") return [[...boatAt(), true], [sunX + goal.boat * unit, horizon + 2, true]];
        if (!wrong) return null;
        const long = clamp(((level ? toGoal() : 1.6) / TURN) * w, -0.7 * w, 0.7 * w);
        const y = Math.max(h * 0.4, SLOT.y + CARD.h + 14);
        return [[w / 2 - long / 2, y, true], [w / 2 + long / 2, y, true]];
      }

      // ---- the end of a round
      function solve(t) {
        const goal = ROUNDS[round];
        want.sky = Math.round(want.sky);
        if (canTake("sun")) want.sun = goal.sun;
        if (canTake("boat")) want.boat = goal.boat;
        grip = null;
        together = 0;
        solved = t;
        leaving = { film, n: round };
        film = null;
        round++;
        for (const what in fits) {
          fits[what] = false;
          delete heard[what];
        }
        if (round === ROUNDS.length - 1) {
          is.boat = limits.boat[1] + 70; // it comes sailing in
          want.boat = limits.boat[1];
        }
      }
      // The last photo is done: the sun goes down all by itself, and the last of it is green. Later
      // anybody can pull it down and see that again, where there is only sea under it.
      function finale(t, dt) {
        if (flash === null) {
          let gone = false;
          if (friend === null) {
            const down = smooth(COMES + 0.2, COMES + 3, t - solved);
            want.sun = is.sun = lerp(ROUNDS.at(-1).sun, -SIZE - 0.6, down);
            green = smooth(0.1, 0.9, down);
            gone = down === 1;
          } else {
            const may = grip?.what === "sun" && SUNSETS[Math.round(evening()) % N].open;
            green = may ? smooth(7, -9, is.sun) : Math.max(0, green - dt);
            gone = may && is.sun < 0.5 - SIZE;
          }
          if (!gone) return;
          flash = t;
          grip = null;
          rings.length = 0;
        }
        if (friend === null && t - flash > ARRIVES) {
          friend = t + 1.2;
          found(...lightAt(1));
        }
        if (t - flash > ARRIVES + 2.5) {
          flash = null;
          free = true;
          rest = 3;
        }
      }

      function mixColours(ca, cb, go, dusk, day, bloom, there) {
        const haze = [0, 1, 2].map((n) => lerp(ca[30 + n], cb[30 + n], go)); // the sky low down
        const tint = green * 0.4;
        for (let i = 0, k = 0; i < COUNT; i++, k += 3) {
          let L = lerp(ca[k], cb[k], go);
          let a = lerp(ca[k + 1], cb[k + 1], go);
          let b = lerp(ca[k + 2], cb[k + 2], go);
          if (there < 1 && ((i >= FAR && i <= LAMP) || (i >= FAR + MIRROR && i <= LAMP + MIRROR))) {
            L = lerp(haze[0], L, there);
            a = lerp(haze[1], a, there);
            b = lerp(haze[2], b, there);
          }
          if (i < SNOW && i !== FLASH) {
            const n = i >= MIRROR && i < DEEP ? i - MIRROR : i;
            const dim = n === DISC ? 0 : n >= STEPS && n < DISC ? dusk * 0.5 : dusk; // the sun itself stays bright
            L *= 1 - 0.27 * dim + 0.05 * day;
            a += 0.006 * dim;
            b -= 0.02 * dim + 0.01 * day;
            // The flash turns the lit side of everything green, and leaves how light it is
            let much = 0;
            if (n <= DISC) much = smooth(3, 11, n) * 0.95;
            else if (n >= CLOUD && n < FAR) much = 0.3 + (n - CLOUD) * 0.14;
            else if (i === ROAD || i === ROAD + 1) much = 1;
            else if (i >= LAND) much = i === LAND + 5 ? 1 : 0.15;
            much *= bloom;
            if (i === ROAD + 1 && tint > much) much = tint;
            a = lerp(a, -0.115, much);
            b = lerp(b, 0.055, much);
            L += (n <= DISC ? 0.02 + 0.14 * smooth(7, 13, n) : 0.06) * much * bloom;
          } else if (i === FLASH) {
            const pale = clamp(1.1 - green * 1.1) * 0.8;
            L = lerp(L, ca[DISC * 3], pale);
            a = lerp(a, ca[DISC * 3 + 1], pale);
            b = lerp(b, ca[DISC * 3 + 2], pale);
          }
          lab[k] = L;
          lab[k + 1] = a;
          lab[k + 2] = b;
        }
      }

      function drawSky(one, two, m, glow, sunY, shift, dusk, still, bare) {
        const goneA = 255 * smooth(0.05, 0.8, m);
        const goneB = 255 * (1 - smooth(0.2, 0.95, m));
        const [sa, sb] = [skies[one], m > 0.2 ? skies[two] : null];
        const wind = still ? 0 : 1.7 * unit;
        const centre = horizon - Math.round(Math.min(sunY, horizon));
        for (let y = 0; y < horizon; y++) {
          const speed = wind * (1 - (0.75 * y) / horizon);
          let ja = W - 1 - (Math.floor(age[one] * speed) % W);
          let jb = W - 1 - (Math.floor(age[two] * speed) % W);
          const row = y * W;
          const base = Math.max(0, rise[y] - shift);
          let i = y * w;
          let n = (y + centre) * w;
          for (let x = 0; x < w; x++, i++, n++) {
            if (++ja >= W) ja = 0;
            if (++jb >= W) jb = 0;
            const b = BAYER[(y & 7) * 8 + (x & 7)];
            const ragged = (b - 0.5) * 30;
            let lit = -1;
            if (bare) lit = -1;
            else if (sb && sb.hold[row + jb] > Math.max(0, goneB + ragged)) lit = sb.lit[row + jb];
            else if (sa.hold[row + ja] > Math.max(0, goneA + ragged)) lit = sa.lit[row + ja];
            let v;
            let first;
            let soft = 0.5 + (b - 0.5) * 0.7; // calm steps: dithered only where two colours meet
            if (lit >= 0) {
              soft = 0.5 + (b - 0.5) * 0.45;
              v = Math.max(0, Math.min(5, (lit / 255 + near[n] * 0.4 - dusk * 0.2) * 5));
              first = CLOUD;
            } else {
              v = Math.min(14, base + near[n] * glow);
              first = SKY;
            }
            const low = v | 0;
            plain[i] = first + ((v + 0.5) | 0);
            dots[i] = first + low + (v - low > soft ? 1 : 0);
          }
        }
      }

      function drawStars(t, much) {
        for (const [x, y, size] of stars) {
          const i = y * w + x;
          const hidden = rise[y] / 9 + size * 0.75;
          if (much <= hidden || plain[i] >= CLOUD) continue;
          dots[i] = size < 0.3 && Math.sin(t * 0.9 + x) > -0.85 ? STAR : FAINT;
        }
      }

      // The disc, with the green rim on top
      function drawSun(sunY, R) {
        const rim = green > 0.04 ? unit + green * 2.6 * unit : 0;
        const halo = green * 5 * unit;
        for (let y = Math.max(0, Math.floor(sunY - R - halo)); y < Math.min(horizon, sunY + R); y++) {
          for (let x = Math.ceil(sunX - R - halo); x < sunX + R + halo; x++) {
            const i = y * w + x;
            const d = Math.hypot(x - sunX, y - sunY);
            if (d < R) plain[i] = dots[i] = d > R - rim && y < sunY ? FLASH : DISC;
            else if (y < sunY && plain[i] < CLOUD && (1 - (d - R) / halo) * green > 0.25 + BAYER[(y & 7) * 8 + (x & 7)]) dots[i] = plain[i] = FLASH;
          }
        }
      }

      function drawShore(which, there) {
        if (!shores[which]) {
          const s = shoreline(w, up, unit, sunX);
          SHORES[SUNSETS[which].name](s);
          shores[which] = s.strip;
        }
        const shore = shores[which];
        for (let y = 0, i = 0, j = (horizon - up) * w; y < up; y++) {
          for (let x = 0; x < w; x++, i++, j++) {
            if (shore[i] && there > BAYER[(y & 7) * 8 + (x & 7)]) plain[j] = dots[j] = FAR - 1 + shore[i];
          }
        }
      }

      // Pelicans in a line, far out
      function drawFar(t) {
        const dot = (x, y, c) => {
          x = Math.round(x);
          y = Math.round(y);
          if (x >= 0 && x < w && y >= 0 && y < horizon) plain[y * w + x] = dots[y * w + x] = c;
        };
        const flight = Math.floor(t / 41);
        const along = (t % 41) * 26 * unit - 30;
        for (let n = 0; n < 5 + (flight % 3); n++) {
          const x = along - n * 11 * unit;
          const y = horizon - (30 + (flight % 4) * 9) * unit + 4 * unit * Math.sin(x / (46 * unit)) + (n % 2);
          const beat = Math.sin(t * 5.5 - n * 0.75) * smooth(-0.3, 0.4, Math.sin(t * 0.8 - n * 0.16));
          for (let k = -4; k <= 4; k++) dot((flight % 2 ? w - x : x) + k, y - Math.round((Math.abs(k) / 4) * beat * 2.6 - (k === 0 ? 0.6 : 0)), BIRD);
          dot((flight % 2 ? w - x : x) + (flight % 2 ? -1 : 1), y + 1, BIRD);
        }
      }

      // Where the last of the sun was, the green opens like an eye, and closes again
      function drawBloom(much) {
        if (much < 0.02) return;
        const [rx, ry] = [44 * unit * much, 11 * unit * much];
        for (let y = Math.max(0, Math.ceil(horizon - ry)); y < horizon; y++) {
          for (let x = Math.ceil(sunX - rx); x < sunX + rx; x++) {
            const d = Math.hypot((x - sunX) / rx, (y - horizon) / ry);
            const i = y * w + x;
            if (d < 1 && 1.35 - 1.5 * d > BAYER[(y & 7) * 8 + (x & 7)]) dots[i] = plain[i] = FLASH;
          }
        }
      }

      // The water shows the sky upside down, pulled about by the waves. Waves that lean towards
      // us show the deep, and some of those near the road show the sun.
      function drawWater(t, clock, since, high) {
        for (let n = rings.length - 1; n >= 0; n--) {
          const { x, y, born, strong } = rings[n];
          const old = clock - born;
          if (old > 5) {
            rings.splice(n, 1);
            continue;
          }
          const d = (y - horizon) / unit;
          const flat = 0.2 + d * 0.0022;
          const wide = (2 + old * (5 + d * 0.06)) * unit;
          const line = (1.6 + d * 0.02) * unit;
          const amp = 330 * strong * (1 - old / 5) ** 1.5;
          const reach = wide + line * 4;
          for (let py = Math.max(horizon, Math.floor(y - reach * flat)); py < Math.min(h, y + reach * flat); py++) {
            for (let px = Math.max(0, Math.floor(x - reach)); px < Math.min(w, x + reach); px++) {
              const q = (Math.hypot(px - x, (py - y) / flat) - wide) / line;
              if (q > -4 && q < 1) bump[(py - horizon) * w + px] += amp * Math.sin(q * Math.PI) * (1 + q / 4) ** 2 * (q > 0 ? 1 - q : 1);
            }
          }
        }
        // The one long wave of the green flash starts under the sun and gets everywhere
        const wave = since < 9 ? smooth(0.7, 7.5, since) * 330 * (h > w ? 1.4 : 1) : -99;
        const shine = 0.35 + 0.65 * smooth(-10, 2, high);
        for (let y = horizon; y < h; y++) {
          const d = (y - horizon + 1) / unit;
          const close = 110 / (30 + d) / unit;
          const v = 360 * Math.log(1 + d / 30);
          const row1 = ((v + t * 6) & 255) << 8;
          const row2 = ((v * 0.8 - t * 4 + 90) & 255) << 8;
          const row3 = ((v * 0.17 + t * 0.6) & 255) << 8;
          const swing = (0.7 + d * 0.045) / 60;
          const narrow = 1 / (7 + d * 0.27) / unit;
          const lowest = 128 - d * 0.6 - 190 * Math.exp(-d / 1.6); // the last water before the sky is dark
          for (let x = 0, i = y * w, k = (y - horizon) * w; x < w; x++, i++, k++) {
            const u = (x - sunX) * close + 512;
            const lane = 0.72 + waves[row3 | ((u * 0.33 + t * 0.8) & 255)] / 270; // calm and ruffled patches
            const s = (waves[row1 | ((u + t * 2) & 255)] + waves[row2 | ((u * 1.4 - t * 1.5) & 255)]) * lane + bump[k];
            let from = horizon - 1 - Math.round((d * 1.3 + s * swing) * unit);
            if (from < 0) from = 0;
            else if (from >= horizon) from = horizon - 1;
            let c = MIRROR + plain[from * w + x];
            if (s > lowest) c = DEEP;
            const e = (x - sunX) * narrow;
            const g = e > -3 && e < 3 ? Math.exp(-e * e) * shine : 0;
            if (-s > 150 - g * 170) c = ROAD + (-s > 200 - g * 180 ? 1 : 0);
            if (wave > 0) {
              const q = (wave - Math.hypot((x - sunX) / unit, d * 2.7)) / (9 + d * 0.22);
              if (q > 0 && q < 5) {
                const light = q < 1 ? q : 1 - (q - 1) / 4;
                if (light * 190 - s > 175) c = light * 190 - s > 235 ? FLASH : MIRROR + FLASH;
              }
            }
            dots[i] = c;
          }
        }
        if (rings.length) bump.fill(0);
      }

      function drawBoat(t, place, photo) {
        const size = photo ? 1.8 : 1; // larger and all dark in a photo, or it would be a speck there
        const x0 = Math.round(sunX + place * unit) - Math.round(6 * size);
        const y0 = horizon + 8 - Math.round(BOAT.length * size);
        for (let j = 0; j < BOAT.length * size; j++) {
          for (let i = 0; i < 13 * size; i++) {
            const [x, y, c] = [x0 + i, y0 + j, BOAT[Math.floor(j / size)][Math.floor(i / size)]];
            if (c === "." || x < 0 || x >= w) continue;
            dots[y * w + x] = c === "l" && !photo ? CLOUD + 5 : LAND;
            if (y < horizon) plain[y * w + x] = dots[y * w + x];
          }
        }
        if (photo) return;
        // and upside down in the water, broken by the waves
        for (let j = 0; j < 9; j++) {
          const x = x0 + 2 + Math.round(1.4 * Math.sin(j * 1.7 + t * 1.6));
          for (let i = 0; i < 9 - j * 0.6; i++) if ((j * 3 + i) % 5 && x + i >= 0 && x + i < w) dots[(y0 + BOAT.length + j) * w + x + i] = j < 3 ? LAND : DEEP;
        }
      }

      // The way of the light, from 0 to 1: from under the sun, down its road and over to the one who sits there
      function lightAt(q) {
        const [x3, y3] = [seat + 2, ground(seat) - 9];
        const [x1, y1, x2, y2] = [sunX - 6 * unit, lerp(horizon, h, 0.55), lerp(sunX, seat, 0.7), y3 + 18 * unit];
        const p = 1 - q;
        const mixed = (a, b, c, d) => p * p * p * a + 3 * p * p * q * b + 3 * p * q * q * c + q * q * q * d;
        return [mixed(sunX, x1, x2, x3), mixed(horizon - 4 * unit, y1, y2, y3)];
      }
      function drawLight(t, since) {
        if (friend !== null) return;
        const [x, y] = lightAt(smooth(2, ARRIVES, since)).map(Math.round);
        const R = 7 * (0.8 + 0.2 * Math.sin(t * 2.2)) * smooth(0.9, 2, since);
        for (let j = -7; j <= 7; j++) {
          for (let i = -7; i <= 7; i++) {
            const [px, py] = [x + i, y + j];
            if (px < 0 || px >= w || py < 0 || py >= h) continue;
            const d = Math.hypot(i, j);
            if (d < 1.5 && R > 3) dots[py * w + px] = SPECK;
            else if ((1 - d / R) * 0.95 > BAYER[(py & 7) * 8 + (px & 7)]) dots[py * w + px] = HALO;
          }
        }
      }

      function stamp(rows, x, y) {
        for (let j = 0; j < rows.length; j++) {
          const row = rows[j];
          for (let i = 0; i < row.length; i++) {
            const [px, py] = [x + i, y - rows.length + 1 + j];
            if (row[i] === "." || px < 0 || px >= w || py < 0 || py >= h) continue;
            dots[py * w + px] = LAND - 1 + (i === 0 || row[i - 1] === "." ? EDGE : INK);
          }
        }
      }

      function drawFront(t, since) {
        for (let i = 0; i < front.length; i++) if (front[i]) dots[i] = LAND - 1 + front[i];
        stamp(SITTER, seat, ground(seat + 5));
        // The dog keeps a place free. It wags its tail for the light, and for whoever comes
        const dog = seat + 30;
        const coming = friend === null ? 0 : Math.max(0, t - friend);
        const glad = since < 9 || (coming > 0 && coming < 14 && !done) || t % 23 < 1.6;
        stamp(DOG, dog, ground(dog + 5));
        const tail = glad ? Math.round(1 + Math.sin(t * 9)) : 0;
        for (let k = 0; k < 4; k++) {
          const [x, y] = [dog + 11 + k, ground(dog + 5) - 1 - Math.round((k * tail) / 2)];
          if (x < w) dots[y * w + x] = LAND - 1 + INK;
        }
        if (friend !== null && coming > 0) {
          const from = w - seat - 60 * unit; // they come from behind the tree
          const way = done ? 0 : Math.max(0, from - coming * 11);
          const x = Math.round(seat + 15 + way);
          if (way > 0) stamp(WALK[Math.floor(coming * 3.2) % 2], x, ground(x + 3));
          else stamp(FRIEND, x, ground(x + 5));
        }
        // gusts go through the meadow from left to right
        for (let i = 0; i < gusts.length; i++) {
          const x = i * 8;
          gusts[i] = unit * (0.4 + 1.6 * (noise(x / (60 * unit) - t * 0.35 * calm, t * 0.12) + 0.35 * noise(t * 0.7 * calm, x / 20)));
        }
        for (let i = 0; i < grass.length; i += 4) {
          const x = grass[i];
          const px = Math.round(x + grass[i + 2] * gusts[Math.max(0, x) >> 3]);
          const py = grass[i + 1];
          if (px >= 0 && px < w && py >= 0 && py < h) dots[py * w + px] = LAND - 1 + grass[i + 3];
        }
      }

      function drawSnow(t, much) {
        for (let i = 0; i < flakes.length * much; i++) {
          const [x, y, size] = flakes[i];
          const px = (((x - t * (3 + 3 * size) + 6 * Math.sin(t * 0.5 + y)) % w) + w) % w;
          const py = (y + t * (7 + 8 * size)) % h;
          dots[(py | 0) * w + (px | 0)] = SNOW;
        }
      }
      // ---- the photos
      // Takes a real photo: paints the evening as it should be, and keeps every so many pixels of the
      // middle of it, as colour numbers. Twice, with and without clouds.
      function shoot(n, t) {
        const goal = ROUNDS[n];
        const view = { sky: goal.evening, sun: goal.sun, boat: goal.boat ?? null, still: true };
        const far = (c) => c >= FAR && c <= BIRD;
        const keep = () => {
          const kept = new Uint8Array(IMAGE.w * IMAGE.h);
          for (let y = 0, i = 0; y < IMAGE.h; y++) {
            const row = y < high ? horizon - 1 - Math.floor((high - 1 - y) * step) : horizon + Math.floor((y - high) * step);
            for (let x = 0; x < IMAGE.w; x++, i++) {
              const j = row * w + clamp(sunX + Math.round((x - left) * step), 0, w - 2);
              // thin things on the far shore have to stay, such as a mast
              kept[i] = y >= high ? dots[j] : front[j] ? LAND - 1 + front[j] : far(plain[j + 1]) ? plain[j + 1] : plain[j];
            }
          }
          return kept;
        };
        scene(t, { ...view, bare: true });
        const bare = keep();
        scene(t, view);
        return { bare, full: keep(), lab: lab.slice(), card: new Uint32Array(CARD.w * CARD.h), came: t, look: null };
      }
      function takePhotos(t) {
        if (film || leaving) return;
        if (round < ROUNDS.length && skies[ROUNDS[round].evening]) {
          film = shoot(round, t);
          return;
        }
        // those of an earlier visit
        const n = ROUNDS.findIndex((goal, i) => i < round && !album[i] && skies[goal.evening]);
        if (n < 0) return;
        const old = shoot(n, t);
        develop(old, { sky: 1, sun: 1, boat: 1 }, n);
        album[n] = { card: old.card, came: t };
      }

      // Puts a photo on its paper. look says how far it has come, from 0 to 1: sky brings the colours, sun
      // makes it sharp, and boat lets the clouds come. white: it has just been done.
      function develop(photo, look, n, letters = 0, white = 0) {
        for (let i = 0, k = 0; i < COUNT; i++, k += 3) {
          const like = i >= MIRROR && i < DEEP ? i - MIRROR : i;
          const L = photo.lab[k];
          // grey paper, on which the sun is white, and what stands on the water is dark
          const grey = i === DISC ? 1 : like >= FAR ? 0.1 + 0.3 * L : 0.42 + 0.3 * L;
          table[i] = fromLab(lerp(grey, L, look.sky), photo.lab[k + 1] * look.sky, lerp(0.016, photo.lab[k + 2], look.sky));
        }
        const { card, bare, full } = photo;
        card.fill(PAPER);
        for (let y = 0; y < CARD.h; y++) card[y * CARD.w + CARD.w - 1] = FOLD;
        card.fill(FOLD, CARD.w * (CARD.h - 1));
        // The sky and the water crumble, but not the sun and what is dark in front of them
        const solid = (c) => c === DISC || (c >= FAR && c <= BIRD) || c >= LAND;
        const sand = (1 - look.sun) * 4;
        for (let y = 0, i = 0; y < IMAGE.h; y++) {
          for (let x = 0; x < IMAGE.w; x++, i++) {
            const rough = solid(bare[i]) ? sand * 0.2 : sand;
            let from = clamp(Math.round(y + grain[i * 2] * rough), 0, IMAGE.h - 1) * IMAGE.w + clamp(Math.round(x + grain[i * 2 + 1] * rough), 0, IMAGE.w - 1);
            if (solid(bare[from]) && !solid(bare[i])) from = i;
            const cloud = look.boat >= 1 || look.boat > 0.55 + 0.9 * noise(x / 13, y / 6, n);
            card[(y + 4) * CARD.w + x + 4] = white > BAYER[(y & 7) * 8 + (x & 7)] ? PAPER : table[(cloud ? full : bare)[from]];
          }
        }
        const line = IMAGE.h + 8;
        const name = SUNSETS[ROUNDS[n].evening].name;
        const x0 = Math.round((CARD.w - name.length * 4) / 2);
        for (let c = 0; c < Math.min(Math.floor(letters), name.length); c++) {
          [...(LETTERS[name[c]] || "")].forEach((row, j) => {
            for (let i = 0; i < 3; i++) if (row & (4 >> i)) card[(line + j) * CARD.w + x0 + c * 4 + i] = DARK;
          });
        }
      }
      // Next to the photo, a row for each thing that has to be right: a bar that fills as it gets
      // nearer, and a tick when it is there
      function drawMeter(x0) {
        const list = parts();
        const high = list.length * 9 + 5;
        for (let y = 0; y < high; y++) for (let x = 0; x < 72; x++) put(x0 + x, METER.y + y, x % 71 && y % (high - 1) ? DARK : FOLD);
        list.forEach((what, n) => {
          const [x, y] = [x0 + 5, METER.y + 5 + n * 9];
          SIGNS[what].forEach((row, j) => {
            for (let i = 0; i < 7; i++) if (row[i] === "#") put(x + i, y + j, GOLD);
          });
          const full = Math.round(likeness(what) * 43);
          for (let i = 0; i < 43; i++) for (let j = 0; j < 5; j++) put(x + 11 + i, y + j, i < full ? GOLD : DIM);
          if (fits[what]) for (const [i, j] of [[0, 2], [1, 3], [2, 4], [3, 3], [4, 2], [5, 1], [6, 0]]) for (const k of [0, 1]) put(x + 56 + i, y + j - k, GOLD);
        });
      }
      function hang(card, x, y, size) {
        [x, y] = [Math.round(x), Math.round(y)];
        const [cw, ch] = [Math.round(CARD.w * size), Math.round(CARD.h * size)];
        for (let j = 0; j < ch; j++) {
          for (let i = 0; i < cw; i++) put(x + i, y + j, card[Math.floor(j / size) * CARD.w + Math.floor(i / size)]);
          put(x + cw, y + j + 1, DARK);
        }
        for (let i = 0; i < cw; i++) put(x + i + 1, y + ch, DARK);
        for (let j = -4; j < 3; j++) for (let i = -1; i < 1; i++) put(x + cw / 2 + i, y + j, j < -2 ? DARK : WARM);
      }
      function drawPhotos(t, dt) {
        const aside = (came) => (1 - clamp((t - came) / 0.7)) ** 3 * (CARD.w + 90); // they come in along the string
        album.forEach(({ card, came }, n) => hang(card, place(n) + aside(came), sag(place(n) + CARD.w / 4) + 4, 0.5));
        if (leaving) {
          const since = t - solved;
          const { n } = leaving;
          develop(leaving.film, { sky: 1, sun: 1, boat: 1 }, n, (since - 0.45) * 20, 1.1 - 1.1 * smooth(0.05, 1, since));
          const go = smooth(2.3, COMES, since);
          const y = lerp(SLOT.y, sag(place(n) + CARD.w / 4) + 4, go) + 14 * Math.sin(Math.PI * go);
          hang(leaving.film.card, lerp(SLOT.x, place(n), go), y, lerp(1, 0.5, go));
          if (since > COMES) {
            develop(leaving.film, { sky: 1, sun: 1, boat: 1 }, n); // without its name, which would be too small to read
            album[n] = { card: leaving.film.card, came: 0 };
            leaving = null;
          }
        }
        if (!film) return;
        const aim = { sky: 1, sun: 1, boat: 1 };
        for (const what of parts()) aim[what] = likeness(what);
        film.look ||= aim;
        for (const what in aim) film.look[what] += clamp(aim[what] - film.look[what], -dt * 4, dt * 4);
        develop(film, film.look, round);
        hang(film.card, SLOT.x - aside(film.came) + shake * 2.5 * Math.sin(t * 24), SLOT.y, 1);
        drawMeter(Math.round(METER.x - aside(film.came)));
      }

      // ---- drawn over the picture, in colours of its own
      function put(x, y, c) {
        x = Math.round(x);
        y = Math.round(y);
        if (x >= 0 && x < w && y >= 0 && y < h) pic.data[y * w + x] = c;
      }
      // An arrowhead that points in the direction dx, dy, gold with a dark edge
      function arrow(x, y, dx, dy, size) {
        for (const [c, more] of [[DARK, 1], [GOLD, 0]]) {
          for (let k = -size; k <= size; k++) {
            for (let q = -more; q <= 1 + more; q++) {
              const back = Math.abs(k) + q;
              for (let e = -more; e <= more; e++) put(x - dx * back + (dy ? k + e : 0), y - dy * back + (dx ? k + e : 0), c);
            }
          }
        }
      }
      // What can be taken has a gold edge that breathes, and arrows that say which way it goes
      function drawHandles(t) {
        if (!playing()) return;
        const breath = Math.sin(t * 2.6);
        // the corners of a viewfinder, around the part of the picture that is in the photo
        const [x0, x1] = [sunX - left * step, sunX + (IMAGE.w - left) * step];
        const [y0, y1] = [horizon - high * step, horizon + (IMAGE.h - high) * step];
        for (const [x, y, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
          for (let k = 0; k < 11; k++) {
            for (const [i, j] of [[k, 0], [0, k]]) {
              put(x + dx * i + 1, y + dy * j + 1, DARK);
              put(x + dx * i, y + dy * j, PAPER);
            }
          }
        }
        arrows().forEach(([x, y], i) => arrow(x + (i ? 1 : -1) * (used ? 0 : Math.round(1 + breath)), y, i ? 1 : -1, 0, used ? 3 : 5));
        if (canTake("sun")) {
          const [x, y] = sunAt();
          const R = (SIZE + warm.sun * 1.2) * unit + 2.5 + 0.6 * breath;
          for (let j = -Math.ceil(R + 2); j <= R + 2; j++) {
            for (let i = -Math.ceil(R + 2); i <= R + 2; i++) {
              const d = Math.hypot(i, j) - R;
              if (y + j < horizon && d >= 0 && d < 2.2) put(x + i, y + j, d < 1.5 ? GOLD : DARK);
            }
          }
          if (!fits.sun) {
            arrow(x, y - R - 7 - breath, 0, -1, 3);
            arrow(x, y + R + 7 + breath, 0, 1, 3);
          }
        }
        if (canTake("boat")) {
          const [x, y] = boatAt().map(Math.round);
          const at = (i, j) => (BOAT[j]?.[i] ?? ".") !== ".";
          for (let j = -1; j <= BOAT.length; j++) {
            for (let i = -1; i <= 13; i++) {
              if (!at(i, j) && (at(i - 1, j) || at(i + 1, j) || at(i, j - 1) || at(i, j + 1))) put(x - 6 + i, horizon + 8 - BOAT.length + j, GOLD);
            }
          }
          if (!fits.boat) {
            arrow(x - 13 - breath, y, -1, 0, 3);
            arrow(x + 13 + breath, y, 1, 0, 3);
          }
        }
      }

      // The string with its little lamps, from one end of the window to the other
      function drawString(t) {
        for (let x = 0; x < w; x++) put(x, sag(x), now[LAND]);
        const count = Math.round(w / 30);
        for (let n = 0; n < count; n++) {
          const x = Math.round(((n + 0.5) / count) * w);
          const y = Math.round(sag(x)) + 2;
          // a third of them for every photo, mixed
          const on = free || (n * 2) % 3 < round - (solved !== null && t - solved < 1 ? 1 : 0);
          if (on) {
            for (let j = -4; j <= 5; j++) for (let i = -4; i <= 4; i++) if (1 - Math.hypot(i, j - 0.5) / (4.2 + 0.5 * Math.sin(t * 1.3 + n)) > BAYER[((y + j) & 7) * 8 + ((x + i) & 7)]) put(x + i, y + j, GOLD);
          }
          for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]]) put(x + i, y + j, on && j ? now[SPECK] : now[LAND + 1]);
        }
      }
    },
  });
})();
