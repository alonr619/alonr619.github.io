// A clear winter night by a half frozen lake, with northern lights. The lights are ribbons that
// wander over the sky in three dimensions, with a ray standing on every point of them; the snow,
// the ice and the water take their light from whatever those ribbons do.
// The puzzle: a skier with a head lamp is high on the far slope, and along the way home stand
// lanterns that only burn in light of their own colour. Four times the visitor hangs curtains
// of northern lights so that what falls from them reaches every lantern.
(function () {
  const { clamp, lerp, smooth, random, hex, pack, BAYER, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const DRAMA = 104; // seconds from one great display to the next
  const LEAN = [0.05, 0.4]; // how far rays lean to the right and away from us as they go up
  const NODES = 620; // points along one ribbon
  const PULL = 0.72; // how far the ribbons come to the pointer. 1 = all the way
  const SPEED = 12; // of the skier on a night out, in pixels a second
  const HURRY = 42; // and on the way home
  const LIT = 0.015; // how strongly the snow answers to the lights
  const TURNS = 0.62; // how tight their turns are
  const GAP = [20, 32]; // seconds from one small event to the next

  // From dark to bright. Which row a pixel of the lights gets depends on how high up the ray it is.
  const LIGHTS = [
    ["#091a26", "#0a2a30", "#0d4039", "#165c43", "#28804d", "#4fac5c", "#8bd57a", "#c9f2a6", "#f0fcd6"],
    ["#0b1828", "#112635", "#1b3944", "#2d5358", "#4a726f", "#74978c", "#a5bfaa", "#d2dec6", "#f0f5de"],
    ["#0f1328", "#1b1935", "#2f2246", "#4c2d57", "#723d68", "#9d5378", "#c67689", "#e6a6a3", "#f8d6c8"],
    ["#0b0e26", "#151436", "#241f4e", "#382c6a", "#534488", "#755fa8", "#9c84c6", "#c5b0de", "#ebdff4"],
    // a bluer green, for the third curtain of the puzzle
    ["#081c2a", "#092c36", "#0b4247", "#106257", "#1b8a72", "#3cb894", "#7fe0ba", "#bdf5dc", "#eafdf0"],
  ];
  const NIGHT = ["#04060d", "#060a15", "#090f1f", "#0c162a", "#111f36", "#192c45", "#263f5a", "#3b5871"];
  const STARS = ["#33496a", "#5b7694", "#93abc0", "#d3e0ea", "#f6f9f4"];
  // Snow under the lights: rose, a hint of it, starlight, a hint of green, green. The last two are
  // for the strips under the curtains: violet, white where violet and green meet, and bluer green.
  const SNOW = [
    ["#090b1b", "#121329", "#211a3b", "#38254e", "#563562", "#7c4a78", "#a8688a", "#d195a0", "#f0cdc4"],
    ["#080b19", "#0e1428", "#181c38", "#27284c", "#3d3a63", "#5b527c", "#817595", "#aea2b0", "#dccfd0"],
    ["#060b17", "#0a1424", "#101e33", "#182c46", "#243f5d", "#365877", "#527797", "#7e9fb6", "#b9d0d8"],
    ["#060b19", "#0a1826", "#0d2736", "#123b49", "#1c5459", "#2f7569", "#54997f", "#8abf9e", "#c6e6c8"],
    ["#06101a", "#0a1c28", "#0d2f35", "#114844", "#196652", "#2d8a5e", "#54b06e", "#92d58a", "#d5f3b8"],
    ["#0b0c20", "#151532", "#242050", "#383070", "#544692", "#7763b2", "#9f8acc", "#c9b6e2", "#eee4f6"],
    ["#0c1424", "#1b2a3e", "#31475c", "#4f6a7d", "#7891a0", "#a3b8bf", "#c9d8d8", "#e6eee6", "#fbfdf0"],
    ["#06121a", "#0a2029", "#0b3239", "#0d4c4e", "#137060", "#219a80", "#48c2a0", "#90e2c4", "#d2f6e6"],
  ];
  const STRIP = [0, 4, 5, 6, 7, 7, 6, 6]; // the row of snow for each mixture of strips
  const DARK = ["#03060c", "#050b14", "#08121d", "#0c1b28", "#122634", "#1a3542"]; // rock and needles
  const WARM = ["#33201f", "#6b3a22", "#b4581f", "#ee8a2c", "#ffc765", "#fff0b8"]; // the cabin's light
  const WRONG = "#b0443f"; // the rim of a lantern in the wrong light
  const LAMP = ["#f5d391", "#fffae6", "#a98f66"]; // gold, the light itself, and gold that breathes out
  // The glass of a lantern, [empty, its rim, burning]: green, violet, and both at once
  const GLASS = {
    g: ["#103a2b", "#45b56a", "#a6f28c"],
    v: ["#2b2158", "#8f6fdc", "#cdb0ff"],
    w: ["#31475c", "#a3b8bf", "#fdfdf2"],
  };
  const BANDS = { g: "#45b56a", v: "#8f6fdc", third: "#35b898" }; // hold the pieces of a curtain together

  // ---- the four rounds ----------------------------------------------------
  // lanterns: from left to right: g wants green, v violet, w both at once.
  // curtains, from the highest to the lowest: [colour, cut, place]. Every letter of the cut is as
  // wide as the way from one lantern to the next: # is light and . a gap. The place is the lantern
  // that its left end hangs over at first.
  // rope: pulling a curtain by two lanterns moves its neighbours one lantern the other way.
  // Every position was tried out: each round has one solution that can be reached, from everywhere,
  // and somebody who always leaves a curtain where most lanterns burn gets there.
  const ROUNDS = [
    { lanterns: "ggg", curtains: [["g", "###", 2]], rope: false },
    { lanterns: "ggvgw", curtains: [["v", "#.#", -1], ["g", "##.##", -2]], rope: false },
    { lanterns: "vgww", curtains: [["v", "#.##", 0], ["g", "###", 4]], rope: true },
    { lanterns: "vgwvwgg", curtains: [["g", "#.#", 7], ["v", "#.###", -1], ["g", "##..##", -2]], rope: true },
  ];
  const ROOM = 3; // lanterns that a curtain can go beyond the row on both sides
  const NEAR = 0.95; // how much being near the solution counts beside one lit lantern
  // What the page says in each round: what to do, and how to think about it
  const WORDS = [
    ["drag the green light over the three lanterns", "the light falls straight down: hang it above the lanterns"],
    ["give every lantern the light of its colour", "two-coloured lanterns need both lights, one on top of the other"],
    ["pull one curtain and its neighbour slides half as far back", "pull one a little too far: the other one pulls it back"],
    ["pull one curtain and its neighbours slide half as far back", "stop a lantern short or too far: the neighbours do the rest"],
  ];
  const COUNT = ["no", "one", "two", "three", "four", "five", "six", "seven"];

  // a to c are walls and frames, digits are snow, W and V the windows, D the door.
  const HOUSE = [
    "..................66.....",
    "..................aa.....",
    "......66666666666.aa.....",
    ".....66666666666666666...",
    "....6666666666666666666..",
    "...66666666666666666666..",
    "..5555555555555555555555.",
    ".444444444444444444444444",
    ".3a333a33333a33333a333a3.",
    "...aaaaaaaaaaaaaaaaaaa...",
    "...bbbbbbbbbbbbbbbbbbb...",
    "...ccaaaaaacaaaaacaaaa...",
    "...bbaWWWWabaDDDabaVVa...",
    "...ccaWWWWacaDDDacaVVa...",
    "...bbaWWWWabaDDDabaVVa...",
    "...ccaaaaaacaDDDacaaaa...",
    "...bbbbbbbbbaDDDabbbbb...",
    "...cccccccccaDDDaccccc...",
  ];
  const FOX = [
    ["......a.a", "a.aaaaaaa", "aaaaaaa..", "..a.a.a..", ".a..a..a."],
    ["......a.a", "a.aaaaaaa", "aaaaaaa..", "..aa.aa..", "..a...a.."],
    [".....a.a.", ".....aaaa", "....aaa..", "..aaaaa..", "aaa.a.a.."], // sits and looks up
  ];

  const PERSON = [
    ["fh.", "hh.", "ccc", "ccc", "ccc", "hh.", "h.h"],
    [".fh", ".hh", "ccc", "ccc", "ccc", ".hh", ".hh"], // looks up
  ];

  // What a pixel of the land is made of
  const SKY = 0, SNOWY = 1, DARKISH = 2, WATER = 3, MIRROR = 4, ICE = 5, WALL = 6;

  const inks = (list) => Uint32Array.from(list.flat(), (c) => pack(hex(c)));
  const lights = inks(LIGHTS);
  const night = inks(NIGHT);
  const starry = inks(STARS);
  const snow = inks(SNOW);
  const dark = inks(DARK);
  const warm = inks(WARM);
  const lamp = inks(LAMP);
  const walls = inks(["#05070d", "#141b25", "#0c121b", "#090d15", "#070b12"]);
  const STEPS = LIGHTS[0].length;

  // The dithering pattern, but with flat stretches between the mixed ones, for calm snow
  const CALM = BAYER.map((v) => clamp(0.5 + (v - 0.5) * 0.62));

  // ---- waves and hills -----------------------------------------------------
  // Smooth random waves along a line, ready made: wave(which, x) goes from -1 to 1.
  const curve = (a, b, c, d, t) =>
    b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const WAVES = new Float32Array(4096 * 4);
  {
    const r = random(41);
    for (let n = 0; n < 4; n++) {
      const at = Array.from({ length: 256 }, () => r() * 2 - 1);
      for (let i = 0; i < 4096; i++) {
        const [a, b, c, d] = [-1, 0, 1, 2].map((k) => at[((i >> 4) + k) & 255]);
        WAVES[n * 4096 + i] = curve(a, b, c, d, (i & 15) / 16);
      }
    }
  }
  const wave = (n, x) => {
    x = (x + 1000) * 16;
    const i = Math.floor(x);
    const a = WAVES[n * 4096 + (i & 4095)];
    return a + (WAVES[n * 4096 + ((i + 1) & 4095)] - a) * (x - i);
  };

  // Smooth random hills from -1 to 1. Rougher than the noise in tools.js, but the land needs
  // half a million of them before it can be shown.
  const HILLS = Float32Array.from({ length: 4096 }, random(5)).map((v) => v * 2 - 1);
  const hills = (x, y) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    let [u, v] = [x - i, y - j];
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const [a, b] = [(j & 63) << 6, ((j + 1) & 63) << 6];
    const [k, l] = [i & 63, (i + 1) & 63];
    const top = HILLS[a + k] + (HILLS[a + l] - HILLS[a + k]) * u;
    return top + (HILLS[b + k] + (HILLS[b + l] - HILLS[b + k]) * u - top) * v;
  };
  const rough = (x, y, layers) => {
    let [sum, size] = [0, 0.5];
    for (let i = 0; i < layers; i++, size /= 2) sum += hills(x * 2 ** i + i * 9.7, y * 2 ** i) * size;
    return sum;
  };

  // A smooth line through the points, as points that are 1 apart by `ruler(from, to)`
  const follow = (points, ruler) => {
    const line = [];
    let [was, left] = [null, 0];
    for (let n = 0; n < points.length - 1; n++) {
      const [a, b, c, d] = [-1, 0, 1, 2].map((k) => points[clamp(n + k, 0, points.length - 1)]);
      for (let t = 0; t < 1; t += 0.002) {
        const p = [curve(a[0], b[0], c[0], d[0], t), curve(a[1], b[1], c[1], d[1], t)];
        if (was) left -= ruler(was, p);
        was = p;
        if (left > 0) continue;
        line.push(p);
        left += 1;
      }
    }
    return line;
  };

  // How bright a ray is along its height, for its green and its red light
  const GREEN = new Float32Array(257);
  const RED = new Float32Array(257);
  for (let i = 0; i < 256; i++) {
    const a = i / 256;
    GREEN[i] = Math.min(1, 0.4 + a * 20) * Math.exp(-a * 4.6) * (1 - smooth(0.45, 0.8, a));
    RED[i] = 0.3 * smooth(0.16, 0.5, a) * Math.exp(-Math.max(0, a - 0.4) * 2.2) * (1 - smooth(0.7, 1, a));
  }

  MOTES.add({
    id: "aurora",
    title: "northern lights over a cabin",
    glow: "#7fe0a0",
    open(canvas, { w, h, reduced, done, from = 0, sing, tell, found }) {
      const pic = screen(canvas);
      const out = pic.data;
      const upright = h > w;
      const shore = Math.round(h * (upright ? 0.63 : 0.62)); // the far side of the lake
      const f = shore * 1.24; // how strong the lens is
      const middle = w / 2;
      const rand = random(11);

      // ---- the land, painted once ------------------------------------------
      // For each pixel: what it is, how light it is under the stars, and how much light it
      // takes from the left and from the right half of the sky.
      const layer = () => ({
        kind: new Uint8Array(w * h),
        tone: new Uint8Array(w * h),
        left: new Uint8Array(w * h),
        right: new Uint8Array(w * h),
      });
      const put = (to, x, y, kind, tone, left = tone, right = left) => {
        x = Math.floor(x);
        y = Math.floor(y);
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        const i = y * w + x;
        to.kind[i] = kind;
        to.tone[i] = clamp(tone) * 255;
        to.left[i] = clamp(left) * 255;
        to.right[i] = clamp(right) * 255;
      };
      const copy = (from, i, to, j, kind = from.kind[i], dim = 1) => {
        to.kind[j] = kind;
        to.tone[j] = from.tone[i] * dim;
        to.left[j] = from.left[i] * dim;
        to.right[j] = from.right[i] * dim;
      };
      const far = layer(); // the mountains
      const near = layer(); // the point with the cabin
      const front = layer(); // the firs beside us
      const land = layer(); // everything together, with the lake

      // The mountains are a roof held up by ridges: each point is as high as the highest ridge
      // around it lets it be. [across, height as a part of the sky, how far away]
      const PEAKS = upright
        ? [[0.4, 0.4, 6], [0.86, 0.3, 6.8], [0.02, 0.24, 5.6], [1.2, 0.36, 5.8]]
        : [[0.41, 0.43, 6], [0.62, 0.27, 7.2], [0.17, 0.29, 5.7], [0.83, 0.33, 6.4], [1.02, 0.26, 5.6], [-0.03, 0.22, 6]];
      const ridges = [];
      const ridge = (x, z, high, way, long, fall, parts) => {
        for (let i = 0; i < parts; i++) {
          const [x1, z1] = [x + Math.cos(way) * long, z + Math.sin(way) * long];
          const end = high - fall * long * (0.7 + rand() * 0.6) * (i ? 0.8 : 1.35);
          ridges.push([x, z, high, x1 - x, z1 - z, end - high, long * long, long, ridges.length * 5.3]);
          if (parts > 1) {
            const side = i % 2 ? 1 : -1;
            ridge(x1, z1, end - 0.02, way + side * (0.8 + rand() * 0.4), long * 0.75, fall * 1.35, parts - 2);
          }
          way += (rand() - 0.5) * 0.9;
          [x, z, high] = [x1, z1, end];
        }
      };
      for (const [across, tall, z] of PEAKS) {
        const [x, high] = [((across * w - middle) * z) / f, (tall * shore * z) / f];
        for (const way of [-2.75, -2.1, -1.35, -0.55, 0.3, 2.9]) {
          ridge(x, z, high, way + (rand() - 0.5) * 0.4, high * 0.42, 0.62, 4);
        }
      }
      let [along, away] = [0, 0]; // where on the ridge the last answer of slope() was
      const slope = (r, x, z) => {
        const [a, b] = [x - r[0], z - r[1]];
        along = clamp((a * r[3] + b * r[4]) / r[6]);
        const [c, d] = [a - along * r[3], b - along * r[4]];
        away = Math.sqrt(c * c + d * d);
        return r[2] + along * r[5] - away * (away < 3 ? 1.45 - 0.16 * away : 0.97);
      };
      const [Z0, DZ, DEEP] = [3.9, 0.04, 100];
      const height = new Float32Array((w + 2) * (DEEP + 1));
      const flute = new Float32Array(height.length); // furrows down the faces, from the ridge
      const under = new Float32Array(height.length); // how far below the ridge
      const [WIDE, LONG] = [24, 6]; // worked out in tiles, as only a few ridges matter in each
      for (let j0 = 0; j0 <= DEEP; j0 += LONG) {
        for (let i0 = 0; i0 < w + 2; i0 += WIDE) {
          const zm = Z0 + (j0 + LONG / 2) * DZ;
          const xm = ((i0 + WIDE / 2 - middle) * zm) / f;
          const tops = ridges.map((r) => slope(r, xm, zm));
          const enough = Math.max(...tops) - 2.9 * (0.2 + Math.hypot(((WIDE / 2) * zm) / f, (LONG / 2) * DZ));
          const close = ridges.filter((_, n) => tops[n] > enough);
          for (let j = j0; j < j0 + LONG && j <= DEEP; j++) {
            for (let i = i0; i < i0 + WIDE && i < w + 2; i++) {
              const z = Z0 + j * DZ;
              const x = ((i - 1 - middle) * z) / f;
              const wx = x + hills(x * 1.7, z * 1.7) * 0.12 + hills(x * 5, z * 5) * 0.03;
              const wz = z + hills(x * 1.7 + 40, z * 1.7) * 0.12;
              let [top, a1, d1] = [-1, 0, 0];
              for (const r of close) {
                const v = slope(r, wx, wz);
                if (v > top) [top, a1, d1] = [v, along * r[7] + r[8], away];
              }
              const k = j * (w + 2) + i;
              flute[k] = hills(a1 * 11, d1 * 1.3) + 0.5 * hills(a1 * 27, d1 * 3);
              under[k] = d1;
              height[k] = (top + flute[k] * 0.02) * smooth(Z0, Z0 + 0.9, z);
            }
          }
        }
      }
      for (let x = 0; x < w; x++) {
        let reached = shore;
        for (let j = 1; j < DEEP && reached > 0; j++) {
          const z = Z0 + j * DZ;
          const k = j * (w + 2) + x + 1;
          const y = Math.ceil(shore - (height[k] * f) / z);
          if (y >= reached) continue;
          const sx = ((height[k + 1] - height[k - 1]) * f) / (2 * z);
          const sz = (height[k + w + 2] - height[k - w - 2]) / (2 * DZ) - (sx * (x - middle)) / f;
          const n = 1 / Math.sqrt(1 + sx * sx + sz * sz);
          const lit = (lx, ly, lz) => Math.max(0, (-sx * lx + ly - sz * lz) * n);
          const haze = smooth(5.6, 7.6, z);
          const bare = flute[k] * 1.1 + 0.62 - under[k] * 1.5 - haze * 0.25 - 0.3 * smooth(1.2, 0.3, height[k]);
          for (let at = reached - 1; at >= y; at--) {
            if (bare > 0.3) put(far, x, at, DARKISH, 0.42 + haze * 0.3 + lit(-0.7, 0.4, -0.4) * 0.35 - (bare > 0.75) * 0.2);
            else {
              const [l, r] = [lit(-0.92, 0.3, -0.25), lit(0.92, 0.3, -0.25)];
              put(far, x, at, SNOWY, 0.17 + 0.2 * lit(-0.5, 0.8, -0.3) + haze * 0.08, l * l * 1.3 + 0.06, r * r * 1.3 + 0.06);
            }
          }
          reached = y;
        }
        // the forest on the far shore
        const trees = 2 + 2.5 * (hills(x / 23, 3) + 0.6) + ((x * 7919) % 5) * 0.5 * (x % 3 ? 1 : 0.2);
        for (let y = 0; y < trees; y++) put(far, x, shore - y, DARKISH, 0.25 + y * 0.03);
      }

      // ---- the way home ----------------------------------------------------
      // The point on the right reaches into the lake, with the cabin on it.
      const cabin = { x: Math.round(w * (upright ? 0.64 : 0.515)), y: shore + Math.round(shore * 0.075) };
      const ground = cabin.y + 1;
      const tip = cabin.x - Math.round(shore * 0.13);
      const edge = (x) => cabin.y + 4 + shore * 0.03 * smooth(tip - 2, tip + 40, x) + hills(x / 17, 9) * 1.4 - 3 * smooth(tip + 9, tip, x);
      const crest = (x) => cabin.y - shore * 0.045 * smooth(tip + 5, tip + 90, x) + hills(x / 31, 5) * 1.5;

      // Each round is one leg of the way down, with its lanterns in a row: the slope to the left,
      // the slope to the right, back to the left, and the ice. `left` is the left end of the place of
      // the first lantern, and STEP is from one lantern to the next.
      const STEP = 2 * (upright ? Math.round(w * 0.036) : Math.round(shore * 0.054));
      const peak = PEAKS[0][0] * w;
      const door = cabin.x + 14;
      const yard = cabin.x + 29; // open snow beside the cabin, where one can see the sky
      const rounds = ROUNDS.map(({ lanterns, curtains, rope }, n) => {
        const left = Math.round([
          peak + shore * 0.03 - STEP * 2.5,
          peak - shore * (upright ? 0.1 : 0.29) - STEP * 0.5,
          peak - shore * (upright ? 0.08 : 0.25) - STEP * 0.5,
          cabin.x + (upright ? 1 : -4) - STEP * 6.5,
        ][n]);
        // how far down the lanterns on the left and on the right are
        const [a, b] = [[0.745, 0.7], [0.815, 0.865], [0.965, 0.935], [1 + 4 / shore, (ground + 1) / shore]][n];
        const last = lanterns.length - 1;
        const posts = [...lanterns].map((need, i) => ({
          need,
          x: left + (i + 0.5) * STEP,
          y: Math.round(shore * (lerp(a, b, i / last) + (n < 3 ? 0.01 * Math.sin(i * 2.2) : 0))),
          at: 0, // where on the way it stands
          state: "", // what it gets
          lit: 0, // how brightly it burns, and how upset it is
          upset: 0,
        }));
        const hung = curtains.map(([colour, cut, place], i) => {
          const low = [0.53, lerp(0.4, 0.55, i), lerp(0.37, 0.57, i / 2)][curtains.length - 1];
          return { colour, cut, start: place, place, shown: place, low: shore * low, near: 0, third: i === 2 };
        });
        return { lanterns, left, posts, rope, curtains: hung, most: lanterns.length + ROOM };
      });
      const [one, two, three, four] = rounds.map((r) => r.posts.map((p) => [p.x, p.y + 1]));
      const legs = [
        [peak + shore * 0.095, shore * 0.685],
        ...one.reverse(),
        [lerp(one.at(-1)[0], two[0][0], 0.5) - shore * 0.05, shore * 0.78],
        ...two,
        [two.at(-1)[0] + shore * 0.03, shore * 0.9],
        ...three.reverse(),
        [lerp(three.at(-1)[0], four[0][0], 0.5), shore * 0.99],
        ...four,
        [yard, ground + 2],
      ];
      const path = follow(legs, (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]));
      const way = path.map(([x, y], i, line) => {
        const [nx, ny] = line[Math.min(i + 1, line.length - 1)];
        const steep = y < shore ? smooth(0.4, 0.9, ny - y) : 0;
        const swing = 3 * steep * Math.sin(i * TURNS) * smooth(0, 6, i);
        return [x - (ny - y) * swing, y + (nx - x) * swing * 0.5];
      });
      for (const post of rounds.flatMap((r) => r.posts)) {
        let near = 1e9;
        for (const [i, [x, y]] of path.entries()) {
          const d = Math.hypot(x - post.x, y - post.y - 1);
          if (d < near) [near, post.at] = [d, i];
        }
      }
      // Snow has filled the rock where the way goes, and there is a gap in the forest.
      for (const [x, y] of way) {
        for (let dy = -3; dy <= 3; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            const [px, py] = [Math.round(x) + dx, Math.round(y) + dy];
            if (py > shore || dx * dx + dy * dy * 2 > 9 + 8 * hills(px / 3, py / 3)) continue;
            const i = py * w + px;
            if (far.kind[i] === DARKISH) put(far, px, py, SNOWY, 0.24, 0.2, 0.24);
          }
        }
      }

      // A fir with snow on every bough: skirts from the bottom to the top, each a white pad on
      // dark needles.
      const fir = (to, x, base, tall, wide = 0.21) => {
        const skirts = Math.max(4, Math.round(tall / (4 + tall * 0.035)));
        const step = tall / skirts;
        const seed = rand() * 60;
        for (let y = 0; y < tall * 0.1; y++) put(to, x, base - y, DARKISH, 0.1);
        for (let s = 0; s < skirts; s++) {
          const up = s / skirts;
          const top = base - tall * 0.07 - tall * 0.93 * up - step * 1.1;
          const half = tall * wide * Math.pow(1 - up, 0.85) + 0.8;
          const [l, r] = [half * (0.85 + rand() * 0.3), half * (0.85 + rand() * 0.3)];
          for (let dx = -Math.round(l); dx <= Math.round(r); dx++) {
            const reach = Math.abs(dx) / (dx < 0 ? l : r);
            if (reach > 1) continue;
            const lump = hills(dx * 0.33 + seed, s * 3.7) * 0.7;
            const y0 = top + step * (1.35 * Math.pow(reach, 1.3) + 0.3 * lump);
            const pad = Math.max(tall > 24 ? 1 : 0.6, step * (0.5 + 0.35 * lump) * (1 - reach * 0.45));
            const drop = step * (1.5 - reach * 0.9) + ((dx * 13 + s * 7) & 3) * step * 0.12;
            for (let y = 0; y < drop; y++) {
              if (y < pad) {
                const round = 1 - y / (pad + 0.5);
                const side = dx / half;
                put(to, x + dx, y0 + y, SNOWY, 0.16 + 0.3 * round, 0.2 + 0.7 * round - side * 0.35, 0.2 + 0.7 * round + side * 0.35);
              } else put(to, x + dx, y0 + y, DARKISH, 0.32 - 0.22 * (y / drop) + 0.08 * lump);
            }
          }
        }
      };

      for (let n = 0; n < (upright ? 10 : 24); n++) {
        const x = cabin.x + 27 + rand() * (w - cabin.x) * 1.02;
        fir(near, Math.round(x), crest(x) + 2, shore * (0.13 + 0.12 * rand()) * (1 + smooth(cabin.x + 20, w, x) * 0.5));
      }
      fir(near, cabin.x + 1, cabin.y - 1, shore * 0.21);
      fir(near, cabin.x + 9, cabin.y - 2, shore * 0.16);
      for (let x = tip; x < w; x++) {
        const [a, b] = [crest(x), edge(x)];
        for (let y = Math.round(a); y <= b; y++) {
          const down = (y - a) / (b - a + 1);
          put(near, x, y, SNOWY, 0.36 - 0.2 * down, 0.66 - 0.45 * down + hills(x / 9, y / 3) * 0.12);
        }
      }
      const holes = []; // the pixels of the windows and the door: [x, y, letter]
      for (const [r, line] of HOUSE.entries()) {
        for (const [c, mark] of [...line].entries()) {
          const [x, y] = [cabin.x + c, ground - HOUSE.length + r];
          if (mark === ".") continue;
          if (mark < "9") put(near, x, y, SNOWY, mark * 0.075, mark * 0.13 - c * 0.008, mark * 0.1 + c * 0.008);
          else {
            put(near, x, y, WALL, 0);
            if (mark < "a") holes.push([x, y, mark]);
            else near.tone[y * w + x] = mark.charCodeAt(0) - 97;
          }
        }
      }

      // ---- the lake ----------------------------------------------------------
      const bank = (x) => {
        const a = x / w;
        return upright
          ? h * (0.905 - 0.05 * smooth(0.45, 0, a) + 0.02 * Math.sin(a * 5 + 1) - 0.02 * smooth(0.7, 1, a))
          : h * (0.905 - 0.075 * smooth(0.42, 0, a) + 0.012 * Math.sin(a * 9) - 0.035 * smooth(0.72, 1, a));
      };
      // Mirrored, the sky is squeezed a little, so that more of it fits into the lake.
      const source = new Int16Array(h);
      for (let y = 0; y < h; y++) source[y] = y < shore ? y : Math.max(0, Math.round(shore - 1 - (y - shore) * 1.45));
      // Open water is left between the ice by the far shore and the ice on our side.
      const farIce = (x) => (x >= tip ? cabin.y : shore + 3 + (ground + 1 - shore) * smooth(w * (upright ? -0.3 : 0.24), tip, x) + hills(x / 9, 4) * 1.5);
      const nearIce = (x) => {
        const a = x / w;
        return lerp(shore * (upright ? 1.25 : 1.05), h * (upright ? 0.85 : 0.862), smooth(upright ? -0.1 : 0.08, 0.6, a)) - smooth(0.75, 1.05, a) * h * 0.05
          + hills(x / 21, 1) * 3 + hills(x / 6, 2) * 1.6;
      };
      const lake = (x, y) => {
        const i = y * w + x;
        const top = farIce(x);
        const low = nearIce(x);
        if (y < top || y >= low) {
          const close = (y - shore) / (h - shore);
          const drift = rough(x / (26 + 80 * close), (y - shore) / (1.6 + 7 * close), 3) + (y < top ? 0.14 : 0);
          const rim = (y >= low && y < low + 1) || (y < top && y >= top - 1);
          if (drift > 0.1) put(land, x, y, SNOWY, 0.2 + 0.1 * smooth(0.1, 0.3, drift), 0.28 + 0.3 * smooth(0.1, 0.3, drift));
          else put(land, x, y, ICE, rim ? 0.36 : drift > 0.07 ? 0.06 : 0.12, rim ? 0.5 : 0.1);
          return;
        }
        const j = (Math.round(2 * edge(x)) - y) * w + x;
        const k = source[y] * w + x;
        if (y - 1 < (x < tip ? top : edge(x))) put(land, x, y, DARKISH, 0);
        else if (x >= tip && near.kind[j]) copy(near, j, land, i, MIRROR, near.kind[j] === SNOWY ? 0.42 : 0);
        else if (far.kind[k]) copy(far, k, land, i, MIRROR, far.kind[k] === DARKISH ? 0.25 : 0.6);
        else put(land, x, y, WATER, 0);
      };
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (near.kind[i]) copy(near, i, land, i);
          else if (y > shore) lake(x, y);
          else if (far.kind[i]) copy(far, i, land, i);
        }
      }

      // ---- the bank we stand on ------------------------------------------------
      for (let x = 0; x < w; x++) {
        const top = bank(x);
        for (let y = Math.round(top); y < h; y++) {
          const down = (y - top) / (h * 0.16);
          const soft = rough(x / 60, y / 16, 2);
          put(land, x, y, SNOWY, 0.34 - 0.2 * down + soft * 0.1, 0.72 - 0.42 * down + soft * 0.6, 0.72 - 0.42 * down - soft * 0.5);
        }
      }
      const stand = upright
        ? [[0.3, 0.2, 5], [-0.02, 0.5, 6], [0.13, 0.36, 12], [1.0, 0.3, 14]]
        : [[0.235, 0.17, 4], [0.03, 0.52, 4], [0.16, 0.34, 9], [0.095, 0.62, 12], [0.965, 0.3, 8], [1.01, 0.42, 14]];
      for (const [a, tall, low] of stand) fir(front, Math.round(a * w), bank(a * w) + low, tall * h, 0.17);
      for (let i = 0; i < w * h; i++) if (front.kind[i]) copy(front, i, land, i);

      // ---- the stars -----------------------------------------------------------
      // The milky way is a slanting band with a dark lane in it.
      const milky = new Uint8Array(w * shore);
      const stars = [];
      const span = Math.hypot(w, shore) * 0.5;
      for (let y = 0; y < shore; y++) {
        for (let x = 0; x < w; x++) {
          const across = ((x - w * 0.6) * 0.8 + (y - shore * 0.35) * 0.6) / span;
          const along = ((x - w * 0.6) * -0.6 + (y - shore * 0.35) * 0.8) / span;
          const bend = across + 0.05 * hills(along * 3, 8);
          const cloud = rough(along * 5, bend * 9, 4);
          const lane = smooth(0.12, 0, Math.abs(bend - 0.03 + 0.06 * hills(along * 5, 20)) - 0.02 + cloud * 0.1);
          const band = Math.exp(-bend * bend * 28);
          const v = clamp(band * (0.75 + cloud * 0.9) - lane * band * 0.6);
          milky[y * w + x] = v * 255;
          if (land.kind[y * w + x] === SKY && rand() < 0.0035 + v * 0.02) {
            stars.push({ x, y, size: Math.pow(rand(), 4) * (1 - v * 0.4), beat: rand() * 99 });
          }
        }
      }

      // ---- the lights --------------------------------------------------------------
      // Rays are parallel lines in space, so in the picture they all point at one far spot. The
      // lights are drawn as if every ray was a straight column (`slot`), which is quick, and
      // each row of the picture then looks up its columns through that spot.
      const spot = [middle + (f * LEAN[0]) / LEAN[1], shore - f / LEAN[1]];
      const level = shore * 0.55; // the row where a slot is as wide as a pixel
      const slots = Math.ceil(w * 1.5);
      const shift = (slots - w) / 2;
      const squeeze = Float32Array.from({ length: h }, (_, y) => (level - spot[1]) / (source[y] - spot[1]));
      const toSlot = (x, y) => (x - spot[0]) * ((level - spot[1]) / (y - spot[1])) + spot[0] + shift;
      const green = new Float32Array(slots * shore);
      const red = new Float32Array(slots * shore);
      const bluer = new Uint8Array(slots * shore); // where the green is of the other shade
      // A coarse copy, smeared, for the glow around the ribbons and the light on the snow
      const CELL = 8;
      const cw = Math.ceil(slots / CELL) + 1;
      const ch = Math.ceil(shore / CELL) + 1;
      const glowG = new Float32Array(cw * ch);
      const glowR = new Float32Array(cw * ch);
      const spare = new Float32Array(cw * ch);

      // Where the lower edge of each ribbon runs, in parts of the width and of the sky, from
      // which its place in space follows. tall: its rays, calm: how much is left in quiet times.
      const RIBBONS = [
        // the quiet arc that is always there
        { way: [[-0.25, 0.66], [0.15, 0.6], [0.55, 0.58], [0.9, 0.62], [1.25, 0.7]], tall: 0.8, calm: 0.8, seed: 1 },
        // the great curtain: from behind the mountains in an S to right above us
        { way: upright
            ? [[2.2, 0.66], [1.2, 0.62], [0.55, 0.56], [0.1, 0.5], [0.3, 0.4], [0.95, 0.33], [0.9, 0.18], [0.2, 0.16], [-0.8, 0.3]]
            : [[1.35, 0.7], [0.95, 0.66], [0.66, 0.6], [0.47, 0.5], [0.56, 0.38], [0.76, 0.3], [0.66, 0.16], [0.35, 0.16], [0.12, 0.3], [-0.2, 0.32]],
          tall: 1.5, calm: 0.02, seed: 2 },
        // one more overhead, only for the greatest moment
        { way: upright
            ? [[-0.7, 0.6], [0, 0.54], [0.42, 0.46], [0.36, 0.3], [0.05, 0.2], [-0.5, 0.1]]
            : [[-0.2, 0.5], [0.15, 0.44], [0.32, 0.3], [0.2, 0.12], [0.5, 0.04], [0.8, 0.14], [1.2, 0.3]],
          tall: 1.9, calm: 0, seed: 3 },
      ];
      for (const r of RIBBONS) {
        const points = r.way.map(([a, b]) => {
          const z = f / Math.max(4, shore * (1 - b));
          return [((a * w - middle) * z) / f, z];
        });
        const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / b[1]; // as it looks from here
        let long = 0;
        follow(points, (a, b) => ((long += apart(a, b)), 0));
        r.path = new Float32Array(follow(points, (a, b) => (apart(a, b) / long) * NODES).slice(0, NODES).flat());
        r.count = r.path.length / 2;
        for (const name of ["slot", "foot", "size", "light", "long", "along"]) r[name] = new Float32Array(NODES);
        for (const name of ["pullX", "pullY", "goX", "goY", "held"]) r[name] = new Float32Array((NODES >> 3) + 2);
      }

      const magnet = { x: 0, y: 0, slot: 0, on: 0 }; // where the pointer pulls, and how much
      const REACH = Math.min(shore * 0.38, w * 0.3);
      let glory = 0; // the great moment at the end, from 0 to 1
      const runs = []; // pulses after a press: { from: [along each ribbon], age }

      const drawRibbon = (r, t, dt, power, overall) => {
        const { path, slot, foot, size, light, long, seed, tall, count } = r;
        const wild = 0.2 + Math.min(1.2, overall) * 0.7; // how much it folds
        let [ox, oz, px, pz] = [0, 0, 0, 0];
        let s = seed * 37;
        const rays = clamp(overall * 1.2 - 0.1);
        const rosy = Math.min(power, overall); // quiet light is only green
        for (let i = 1; i < count; i++) {
          const gx = path[i * 2] - path[i * 2 - 2];
          const gz = path[i * 2 + 1] - path[i * 2 - 1];
          const ds = Math.sqrt(gx * gx + gz * gz) + 1e-6;
          s += ds;
          // The ribbon turns away from its path to both sides, like a river, and is slowly
          // drawn back to it.
          const turn = wild * (1.5 * wave(0, s * 0.62 + t * 0.016) + 1.1 * wave(1, s * 1.7 - t * 0.035) + 0.35 * wave(2, s * 6 + t * 0.1));
          const [c, n] = [Math.cos(turn), Math.sin(turn)];
          const longer = 1 + 0.55 * wild;
          ox = (ox + longer * (gx * c - gz * n) - gx) * (1 - ds * 0.9);
          oz = (oz + longer * (gx * n + gz * c) - gz) * (1 - ds * 0.9);
          const x = path[i * 2] + ox;
          const z = Math.max(0.7, path[i * 2 + 1] + oz);
          const y = shore - f / z;
          slot[i] = toSlot(middle + (x * f) / z, y);
          foot[i] = y;
          r.along[i] = s;
          // rays: fine ones that drift along the ribbon, gathered in bundles, gathered in patches
          const fine = wave(3, s * 15 + t * 0.55) * 0.5 + wave(2, s * 33 - t * 0.4) * 0.35 + wave(1, s * 71 + t * 0.3) * 0.25;
          const bundle = 0.5 + 0.5 * wave(1, s * 3.1 + t * 0.12);
          const patch = clamp(0.55 + 0.75 * wave(0, s * 0.9 - t * 0.05 + 50), Math.max(glory * 0.5, seed === 1 ? 0.45 : 0));
          const ray = clamp(0.5 + 0.9 * fine);
          const pulse = Math.pow(0.5 + 0.5 * wave(3, s * 0.8 - t * 0.35), 3) * 2.2;
          let shine = power * patch * lerp(1, 0.35 + 1.5 * ray * ray * (0.4 + bundle), rays) * (0.7 + pulse * power);
          let high = tall * lerp(1, 0.45 + 0.4 * bundle + 0.6 * ray, rays);
          for (const run of runs) {
            const d = (Math.abs(s - run.from[seed - 1]) - run.age * 1.3) / 0.2;
            if (d * d > 6) continue;
            const kick = Math.exp(-d * d - run.age * 0.55);
            shine += kick * (0.8 + ray);
            high *= 1 + kick * 0.25;
          }
          const step = Math.sqrt((x - px) * (x - px) + (z - pz) * (z - pz));
          size[i] = i > 1 ? (step * f * 0.36) / z : 0;
          light[i] = shine;
          long[i] = y - shore + (f * (1 + high)) / (z + LEAN[1] * high);
          [px, pz] = [x, z];
        }

        // The magnet: every eighth point hangs on a soft spring, the ones between follow.
        const { pullX, pullY, goX, goY, held } = r;
        for (let i = 1, k = 0; k <= (count >> 3); k++, i = Math.min(count - 1, k * 8)) {
          const off = (magnet.slot - slot[i]) / REACH;
          const top = foot[i] - long[i];
          const over = (magnet.y > foot[i] ? magnet.y - foot[i] : magnet.y < top ? top - magnet.y : 0) / (REACH * 1.6);
          const hold = magnet.on * Math.exp(-off * off - over * over);
          held[k] += (hold - held[k]) * Math.min(1, dt * 4);
          goX[k] += ((hold * PULL * off * REACH - pullX[k]) * 16 - goX[k] * 4.2) * dt;
          goY[k] += ((hold * 0.45 * (Math.min(magnet.y, shore * 0.62) - foot[i]) - pullY[k]) * 16 - goY[k] * 4.2) * dt;
          pullX[k] += goX[k] * dt;
          pullY[k] += goY[k] * dt;
        }
        for (let i = 1; i < count; i++) {
          const k = i >> 3;
          const part = (i & 7) / 8;
          const hold = held[k] + (held[k + 1] - held[k]) * part;
          slot[i] += pullX[k] + (pullX[k + 1] - pullX[k]) * part;
          foot[i] += pullY[k] + (pullY[k + 1] - pullY[k]) * part;
          const much = size[i] * (light[i] * (1 + hold * 0.7) + hold * 0.45);
          if (i > 1) raise(slot[i - 1], slot[i], foot[i - 1], foot[i], long[i] * (1 + hold * 0.3), much, rosy + hold * 0.5);
        }
      };

      // Draws the rays between two points of a ribbon into the columns they cover.
      const raise = (a, b, ya, yb, long, light, power, shade = 0) => {
        if (light < 0.002) return;
        if (a > b) [a, b, ya, yb] = [b, a, yb, ya];
        if (b - a < 2) { // where a fold is seen from the side: not all of it into one column
          const more = 0.75 - (b - a) * 0.375;
          a -= more;
          b += more;
        }
        const wide = b - a;
        const first = Math.max(0, Math.floor(a));
        const last = Math.min(slots - 1, Math.floor(b));
        for (let c = first; c <= last; c++) {
          const part = (Math.min(b, c + 1) - Math.max(a, c)) / wide;
          const y0 = ya + ((yb - ya) * (clamp(c + 0.5, a, b) - a)) / wide;
          const much = light * part;
          const greens = shade === 1 ? 0 : much;
          const violets = much - greens;
          const reds = much * (0.35 + 0.8 * power);
          const step = 256 / long;
          let y = Math.floor(y0);
          let at = (y0 - y) * step;
          if (y >= shore) {
            at += (y - shore + 1) * step;
            y = shore - 1;
          }
          const base = c * shore;
          const cell = (c / CELL) | 0;
          for (let yy = y, k = at; yy >= 0 && k < 256; yy -= CELL, k += step * CELL) {
            const j = ((yy / CELL) | 0) * cw + cell;
            glowG[j] += greens * GREEN[k | 0];
            glowR[j] += reds * RED[k | 0] + violets * GREEN[k | 0];
          }
          for (; y >= 0 && at < 256; y--, at += step) {
            const k = at | 0;
            green[base + y] += greens * GREEN[k];
            red[base + y] += reds * RED[k] + violets * GREEN[k];
            if (shade === 2 && much * GREEN[k] > 0.04) bluer[base + y] = 1;
          }
        }
      };

      const smear = (grid) => {
        for (let pass = 0; pass < 3; pass++) {
          for (let y = 0; y < ch; y++) {
            for (let x = 0; x < cw; x++) {
              const i = y * cw + x;
              spare[i] = (grid[i] * 2 + grid[x ? i - 1 : i] + grid[x < cw - 1 ? i + 1 : i]) / 4;
            }
          }
          for (let y = 0; y < ch; y++) {
            for (let x = 0; x < cw; x++) {
              const i = y * cw + x;
              grid[i] = (spare[i] * 2 + spare[y ? i - cw : i] + spare[y < ch - 1 ? i + cw : i]) / 4;
            }
          }
        }
      };

      // The light that reaches the snow in each column, from the left and from the right
      const fromLeft = new Float32Array(w);
      const fromRight = new Float32Array(w);
      const strips = new Uint8Array(w); // what falls from the curtains: 1 green + 2 violet + 4 bluer green
      const tinge = new Float32Array(w); // -2 rose, 2 green
      const lineG = new Float32Array(slots + CELL);
      const lineR = new Float32Array(slots + CELL);
      const sumG = new Float32Array(cw);
      const sumR = new Float32Array(cw);
      const answer = (much) => {
        for (let x = 0; x < cw; x++) {
          let [g, r] = [0, 0];
          for (let y = 0; y < ch; y++) {
            g += glowG[y * cw + x];
            r += glowR[y * cw + x];
          }
          sumG[x] = g;
          sumR[x] = r;
        }
        // Half of it comes from far around, half from the curtain right above. In a taller picture
        // the curtains are taller too, and would give more light.
        const each = (LIT * 186 * much) / shore;
        const [keep, keen] = [Math.exp(-1 / (w * 0.17)), Math.exp(-1 / (shore * 0.09))];
        for (const [to, start, step] of [[fromLeft, 0, 1], [fromRight, w - 1, -1]]) {
          let wide = (sumG[((start + shift) / CELL) | 0] / (1 - keep)) * 0.6;
          let close = 0;
          for (let x = start; x >= 0 && x < w; x += step) {
            const at = (x + shift) / CELL - 0.5;
            const c = at | 0;
            const now = lerp(sumG[c] + sumR[c] * 0.7, sumG[c + 1] + sumR[c + 1] * 0.7, at - c);
            wide = wide * keep + now;
            close = close * keen + now;
            to[x] = 1.5 * (1 - Math.exp(-(wide * (1 - keep) * 0.55 + close * (1 - keen) * 0.75) * each));
          }
        }
        for (let x = 0; x < w; x++) {
          const c = ((x + shift) / CELL) | 0;
          tinge[x] = lerp(2, -2, smooth(0.36, 0.72, sumR[c] / (sumG[c] + sumR[c] + 0.01)));
        }
      };

      // Which step of the colours so much light makes, for the sky and for the snow. The brighter
      // it gets, the less is added, as in an eye.
      const TONE = Float32Array.from({ length: 1025 }, (_, i) => (1 - Math.exp(-i / 340)) * (STEPS + 0.3));
      const SHADE = Float32Array.from({ length: 1024 }, (_, v) => 7.4 * (1 - Math.exp(-v / 195)));

      const { kind: kinds, tone: tones, left: lefts, right: rights } = land;

      // The rows that need the glow: the ones with sky, water or ice in them
      const glows = Array.from({ length: h }, (_, y) => {
        const row = kinds.subarray(y * w, y * w + w);
        return row.includes(SKY) || row.includes(WATER) || row.includes(ICE);
      });

      const paint = (t, clear) => {
        for (let y = 0; y < h; y++) {
          const from = source[y];
          const mirrored = y >= shore;
          const gy = from / CELL;
          const row = Math.min(ch - 2, gy | 0) * cw;
          const part = gy - (gy | 0);
          const step = squeeze[y];
          let at = (0.5 - spot[0]) * step + spot[0] + shift;
          const until = glows[y] ? Math.min(cw - 1, (at + step * w) / CELL + 1) : 0;
          for (let c = (at / CELL) | 0; c < until; c++) {
            const a = glowG[row + c] + (glowG[row + cw + c] - glowG[row + c]) * part;
            const b = glowG[row + c + 1] + (glowG[row + cw + c + 1] - glowG[row + c + 1]) * part;
            const d = glowR[row + c] + (glowR[row + cw + c] - glowR[row + c]) * part;
            const e = glowR[row + c + 1] + (glowR[row + cw + c + 1] - glowR[row + c + 1]) * part;
            for (let k = 0, i = c * CELL; k < CELL; k++, i++) {
              lineG[i] = (a + ((b - a) * k) / CELL) * 0.012;
              lineR[i] = (d + ((e - d) * k) / CELL) * 0.012;
            }
          }
          const deep = from / shore;
          const base = 0.6 + 2.9 * deep * deep * deep + deep * 0.6 - (mirrored ? 0.7 : 0);
          const dim = mirrored ? 0.62 : 1;
          const strong = 1.25 * smooth(h * 0.93, shore * 1.12, y); // the strips, which fade towards us
          const dots = (y & 7) << 3;
          const others = ((y + 3) & 7) << 3;
          const ripple = mirrored ? Math.round(wave(1, y * 0.43 + t * 0.35) * (0.6 + ((y - shore) / (h - shore)) * 1.6)) : 0;
          for (let x = 0, here = y * w; x < w; x++, here++, at += step) {
            let i = here;
            if (ripple && (kinds[i] === MIRROR || kinds[i] === WATER)) {
              const kind = kinds[i + ripple];
              if (kind === MIRROR || kind === WATER) i += ripple;
            }
            const kind = kinds[i];
            if (kind === SKY || kind === WATER) {
              const dot = BAYER[dots | (x & 7)];
              const c = at | 0;
              const j = c * shore + from;
              const g = green[j] + lineG[c];
              const r = red[j] + lineR[c];
              const all = (g + r) * dim;
              const bright = (TONE[all > 2 ? 1024 : (all * 512) | 0] + dot) | 0;
              if (bright < 1) {
                const v = base + milky[from * w + x] * clear * 0.014 * dim + dot;
                out[here] = night[v < 0 ? 0 : v | 0];
              } else {
                const hue = ((r / (g + r)) * 3 + BAYER[others | ((x + 5) & 7)]) | 0;
                out[here] = lights[(hue || !bluer[j] ? hue : 4) * STEPS + (bright > STEPS ? STEPS : bright) - 1];
              }
              continue;
            }
            const own = tones[i];
            if (kind === WALL) {
              out[here] = walls[own];
              continue;
            }
            const sky = lefts[i] * fromLeft[x] + rights[i] * fromRight[x];
            const strip = strips[x] && !front.kind[i] ? strips[x] : 0;
            if (kind === DARKISH || (kind === MIRROR && own < 1)) {
              const v = (own + sky * 0.12) * 0.0196 + (strip ? 0.9 * clamp(strong) : 0) + BAYER[dots | (x & 7)];
              out[here] = dark[v > 5 ? 5 : v | 0];
              continue;
            }
            let v = own * 0.8 + sky;
            let tint = sky;
            if (kind === ICE) {
              const c = at | 0;
              const j = c * shore + from;
              const more = (lineG[c] + lineR[c]) * 170 + (green[j] + red[j]) * 30;
              v += more;
              tint += more;
            }
            if (strip && strong > BAYER[others | ((x + 5) & 7)]) {
              v += (own * 0.9 + (lefts[i] + rights[i]) * 0.35 + (STRIP[strip] === 6 ? 90 : 45)) * clamp(strong + 0.2);
              const tone = (SHADE[v > 1023 ? 1023 : v | 0] + CALM[dots | (x & 7)]) | 0;
              out[here] = snow[STRIP[strip] * STEPS + tone];
              continue;
            }
            const tone = (SHADE[v > 1023 ? 1023 : v | 0] + CALM[dots | (x & 7)]) | 0;
            const share = tint / (v + 1); // what is hardly lit stays blue
            const hue = (2 + (share > 0.35 ? (share - 0.35) * 1.5 : 0) * tinge[x] + BAYER[others | ((x + 5) & 7)]) | 0;
            out[here] = snow[hue * STEPS + tone];
          }
        }
      };

      // ---- small things that move ------------------------------------------------
      const dot = (x, y, colour) => pic.set(Math.round(x), Math.round(y), colour);
      const mixed = (x, y, much) => much > BAYER[((Math.round(y) & 7) << 3) | (Math.round(x) & 7)];

      const drawStars = (t, clear) => {
        for (const s of stars) {
          const c = toSlot(s.x + 0.5, s.y) | 0;
          const hidden = (green[c * shore + s.y] + red[c * shore + s.y]) * 6;
          const v = s.size * 4 + 0.5 + clear * 1.2 - 0.6 - hidden + 0.35 * Math.sin(t * 1.3 + s.beat);
          if (v < 0) continue;
          dot(s.x, s.y, starry[Math.min(4, v | 0)]);
          if (v < 4.3) continue;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (land.kind[(s.y + dy) * w + s.x + dx] === SKY) dot(s.x + dx, s.y + dy, starry[1]);
          }
        }
      };

      // The speck of light: the same in every world. Its halo is woven around it, not around the
      // screen, so that it does not shimmer when it moves.
      const speck = (x, y, breath) => {
        [x, y] = [Math.round(x), Math.round(y)];
        for (let dy = -5; dy <= 6; dy++) {
          for (let dx = -5; dx <= 6; dx++) {
            const d = Math.hypot(dx - 0.5, dy - 0.5) / (0.4 + 0.6 * breath);
            if (d < 2 || (d < 3.6 && (dx + dy) & 1) || (d < 5.2 && dx & 1 && (dx + dy + 12) % 4 === 0)) dot(x + dx, y + dy, lamp[0]);
          }
        }
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) dot(x + dx, y + dy, lamp[breath > 0.4 ? 1 : 0]);
      };

      // The colour of something white in the air or on the snow at x, up to `tone` in strong light
      const snowAt = (x, tone) => {
        const c = clamp(x, 0, w - 1) | 0;
        const lit = clamp((fromLeft[c] + fromRight[c]) * 1.3);
        return snow[Math.round(2 + lit * tinge[c]) * STEPS + Math.round(tone * lerp(0.55, 1, lit))];
      };

      // Smoke goes straight up in such cold, until it meets warmer air and lies down flat.
      const chimney = { x: cabin.x + 18.5, y: ground - HOUSE.length - 1, high: shore * 0.3 };
      const drawSmoke = (t) => {
        for (let k = 0; k < chimney.high; k++) {
          const up = k / chimney.high;
          const x = chimney.x + wave(0, k * 0.05 - t * 0.35) * 2.2 * up;
          const wide = 0.5 + up * 1.6 + 0.6 * wave(1, k * 0.13 - t * 0.9);
          for (let dx = -Math.round(wide); dx <= wide; dx++) {
            if (mixed(x + dx, chimney.y - k, 0.85 - up * 0.5)) dot(x + dx, chimney.y - k, snowAt(x, dx < 0 ? 5 : 4));
          }
        }
        const top = chimney.y - chimney.high;
        for (let dx = -10; dx < 46; dx++) {
          const thin = dx < 0 ? 1 + dx / 10 : 1 - dx / 46;
          const y = top + wave(2, dx * 0.05 - t * 0.12) * 1.4;
          for (let dy = 0; dy < 2 + thin; dy++) {
            if (mixed(chimney.x + dx, y - dy, thin * 0.55 - dy * 0.08)) dot(chimney.x + dx, y - dy, snowAt(chimney.x + dx, 4));
          }
        }
      };

      // The cabin: its windows, the light they throw, and the skis at the door
      const home = { open: 0, both: done || from > 1, skis: done ? 2 : 1 };
      const drawCabin = (t) => {
        for (const [x, y, mark] of holes) {
          const lit = mark === "D" ? home.open * 3.2 > door + 2 - x : mark === "W" || home.both;
          dot(x, y, lit ? warm[(x - cabin.x) % 11 === 8 ? 3 : 4] : walls[mark === "D" ? 1 : 4]);
          if (!lit) continue;
          // the same light in the snow in front of it, and broken up in the water
          const [low, deep] = [ground + ((ground - y) >> 1) - 1, Math.round(2 * edge(x)) - y];
          if (mixed(x, low, 0.75)) dot(x, low, warm[2]);
          if (mark === "D" && mixed(x - 1, low + 2, 0.6 * home.open)) dot(x - 1, low + 2, warm[1]);
          for (const [down, colour] of [[0, 3], [4, 2], [8, 1]]) {
            const at = deep + down;
            if (Math.sin(at * 2.1 + t * 0.9) > down * 0.12 - 0.5 && land.kind[at * w + x] !== SNOWY) {
              dot(x + Math.round(wave(1, at * 0.7 + t * 0.4)), at, warm[colour]);
            }
          }
        }
        for (let n = 0; n < home.skis; n++) {
          const x = n ? cabin.x + 11 : cabin.x + 17;
          for (let y = 1; y < 9; y++) dot(x + (y > 6 ? 1 : 0), ground - y, snow[(n ? 0 : 2) * STEPS + (y % 8 ? 6 : 7)]);
        }
      };

      // Somebody standing in the snow at x, looking up or not
      const person = (t, x, y, up, coat) => {
        for (const [r, line] of PERSON[up ? 1 : 0].entries()) {
          for (let c = 0; c < 3; c++) {
            if (line[c] !== ".") dot(x + c - 1, y + r - 6, line[c] === "f" ? warm[1] : line[c] === "c" ? coat : dark[0]);
          }
        }
        const breath = (t * 0.32 + x * 0.1) % 1;
        if (up && breath < 0.6) dot(x - 2 - breath * 4, y - 7 - breath * 5, snow[2 * STEPS + (breath < 0.3 ? 7 : 5)]);
      };
      const COATS = [dark[2], warm[0]]; // of the skier, and of whoever lives in the cabin

      // Presses the snow down for good
      const mark = (x, y, deep) => {
        const i = Math.round(y) * w + Math.round(x);
        if (i < 0 || i >= w * h || (land.kind[i] !== SNOWY && land.kind[i] !== ICE)) return;
        if (near.kind[i] && y < shore) return; // that is a fir
        for (const list of [land.tone, land.left, land.right]) list[i] = Math.min(list[i], deep);
      };

      // ---- the skier -------------------------------------------------------------
      // there: seconds since they came home
      const skier = { at: 0, speed: 0, there: -1 };
      const spray = Array.from({ length: 24 }, () => ({ x: 0, y: 0, goX: 0, goY: 0, left: 0 }));
      let nextSpray = 0;
      const ski = (dt, to, speed) => {
        const left = to - skier.at;
        const wish = left > 0.5 ? speed * clamp(left / 9, 0.3, 1) : 0;
        skier.speed += (wish - skier.speed) * Math.min(1, dt * (wish ? 3 : 9));
        const last = skier.at | 0;
        skier.at = Math.min(to, way.length - 1, skier.at + skier.speed * dt);
        for (let k = last; k < (skier.at | 0); k++) {
          const [x, y] = way[k];
          mark(x, y, 22);
          if (y > shore || k % 2) continue;
          const s = spray[nextSpray++ % spray.length];
          const side = Math.cos(k * TURNS) < 0 ? 1 : -1;
          Object.assign(s, { x, y: y - 1, goX: side * 5, goY: -4 - (k % 3) * 2, left: 0.7 });
        }
      };
      const drawSpray = (dt) => {
        for (const s of spray) {
          if (s.left <= 0) continue;
          dot(s.x, s.y, snowAt(s.x, s.left > 0.35 ? 8 : 6));
          s.left -= dt;
          s.x += s.goX * dt;
          s.y += s.goY * dt;
          s.goY += 14 * dt;
        }
      };
      const drawSkier = (t, quiet) => {
        const [x, y] = way[skier.at | 0];
        const [ax] = way[Math.min(way.length - 1, (skier.at | 0) + 3)];
        const size = y < shore ? 2 : lerp(2, 5, smooth(shore, ground + 1, y));
        const going = Math.sign(ax - x) || 1;
        if (size >= 5) person(t, x, y, false, COATS[0]);
        else for (let k = 0; k <= size; k++) dot(x, y - k, dark[0]);
        for (let k = -1; k <= 2; k++) dot(x + k * going, y + 0.5, dark[0]);
        if (quiet) {
          dot(x, y - size - 1, lamp[1]);
          dot(x + going, y - size, lamp[0]);
          return;
        }
        // While they wait, the lamp only glimmers.
        const moves = clamp(skier.speed / 12);
        for (let k = 2; k < 9; k++) {
          if (mixed(x + k * going, y + 0.5 + k * 0.2, moves * (0.8 - k * 0.09))) dot(x + k * going, y + 0.5 + k * 0.2, warm[2]);
        }
        speck(x, y - size - 1, lerp(0.5 + 0.25 * Math.sin(t * 1.7), 1, moves));
      };

      // Home: the door opens, the sky breaks out, both look up and the light rises.
      const FLIGHT = [2.6, 6.2];
      const arrive = (t, dt) => {
        const before = skier.there;
        skier.there += dt;
        const now = skier.there;
        for (const at of [0.8, 2.4, 4, 9]) if (before < at && now >= at) pulseFrom(cabin.x, shore * 0.5);
        home.open = smooth(0.2, 1.4, now) * (1 - smooth(23, 24.5, now));
        if (now > 22.5) home.skis = 2;
        if (now > 23) return;
        const [x, y] = way.at(-1);
        const [come, go] = [smooth(1, 3, now), smooth(21, 23, now)];
        if (now > 1) person(t + 1, lerp(door, yard + 6, come - go), ground + 2 * come * (1 - go), come === 1 && !go, COATS[1]);
        person(t, lerp(x, door + 1, go), y - go * 2, now > 1.6 && !go, COATS[0]);
        if (before > FLIGHT[1]) return;
        const up = smooth(FLIGHT[0], FLIGHT[1] + 0.6, now);
        const at = [x + Math.sin(now * 1.6) * 5 * up, y - 6 - up * shore * 0.36];
        speck(...at, 1);
        if (now > FLIGHT[1]) found(...at);
      };

      // ---- the curtains and the lanterns ---------------------------------------------
      let round = done ? ROUNDS.length : from; // the one that is being solved
      let since = 0; // seconds since it was solved, or 0
      let fresh = 0; // seconds since it began
      let held = null; // { curtain, x, places } while one is being dragged
      let pressed = false; // was the pointer down a moment ago?
      let last = null; // the curtain that was touched last
      let told = null; // the curtain that the hint on the page is about

      // Where a curtain hangs in the picture: the left end of letter k of its cut
      const endOf = (r, c, k) => r.left + (c.shown + k) * STEP;
      // What lantern i gets if the curtains hang in these places: "", "g", "v" or "w"
      const gets = (r, places, i) => {
        let [g, v] = [false, false];
        r.curtains.forEach((c, n) => {
          if (c.cut[i - places[n]] !== "#") return;
          if (c.colour === "g") g = true;
          else v = true;
        });
        return g && v ? "w" : g ? "g" : v ? "v" : "";
      };
      const right = (r, places) => r.posts.filter((p, i) => gets(r, places, i) === p.need).length;
      const fits = (r, places) => places.every((p, n) => p >= -ROOM && p + r.curtains[n].cut.length <= r.most);
      // The places after curtain n was pushed `by` times, or as often as there is room for. On the
      // rope it goes two lanterns at a time.
      const push = (r, places, n, by) => {
        for (let i = 0; i < Math.abs(by); i++) {
          const next = places.map((p, m) => {
            if (m === n) return p + Math.sign(by) * (r.rope ? 2 : 1);
            return r.rope && Math.abs(m - n) === 1 ? p - Math.sign(by) : p;
          });
          if (!fits(r, next)) break;
          places = next;
        }
        return places;
      };

      // How many pushes each position is away from the solution, for every position that there is:
      // counted outwards from the solution, so a good push can always be found.
      for (const r of rounds) {
        let edge = [];
        const all = (places) => {
          if (places.length < r.curtains.length) for (let p = -ROOM; p < r.most; p++) all([...places, p]);
          else if (fits(r, places) && right(r, places) === r.posts.length) edge.push(places);
        };
        all([]);
        r.farthest = 1;
        r.away = new Map(edge.map((places) => [places.join(), 0]));
        for (let away = 1; edge.length; away++) {
          edge = edge.flatMap((places) => places.flatMap((_, n) => [push(r, places, n, -1), push(r, places, n, 1)])).filter((places) => {
            const known = r.away.has(places.join());
            if (!known) r.away.set(places.join(), (r.farthest = away));
            return !known;
          });
        }
      }
      // The next good push: curtain n, `by` so many lanterns, as far as it helps. The longest one.
      const nextPush = (r) => {
        const start = r.curtains.map((c) => c.place);
        let best = { by: 0 };
        for (const n of start.keys()) {
          for (const way of [-1, 1]) {
            let [places, next] = [start, start];
            do [places, next] = [next, push(r, next, n, way)];
            while (r.away.get(next.join()) < r.away.get(places.join()));
            const by = places[n] - start[n];
            if (Math.abs(by) > Math.abs(best.by)) best = { n, by };
          }
        }
        return best;
      };

      // Which curtain is meant at x, y: in the sky the one whose lower edge comes next below, on
      // the ground one whose light falls there.
      const whose = (r, x, y) => {
        const low = r.curtains.at(-1).low;
        let [best, near] = [null, 1e9];
        for (const c of r.curtains) {
          const [a, b] = [endOf(r, c, 0), endOf(r, c, c.cut.length)];
          if (x < a - 10 || x > b + 10) continue;
          let far;
          if (y < low + 12) far = y < c.low + 3 ? c.low + 3 - y : (y - c.low) * 2;
          else {
            far = c === last ? -1 : 0;
            if (c.cut[Math.floor((x - a) / STEP)] !== "#") far += 20;
          }
          if (c === told) far -= 12; // the one that the hint names is easier to get
          if (far < near) [best, near] = [c, far];
        }
        return best;
      };

      // On the rope a curtain only stops at every second lantern. This gives all the spots, across
      // the picture, that the piece that was taken can stop over.
      const stopsOf = (r, { c, x, places }) => {
        const n = r.curtains.indexOf(c);
        const from = endOf(r, c, 0);
        const pieces = [...c.cut].flatMap((mark, k) => (mark === "#" ? [k + 0.5] : []));
        const piece = pieces.sort((a, b) => Math.abs(from + a * STEP - x) - Math.abs(from + b * STEP - x))[0];
        const stops = [places[n]];
        for (const way of [-1, 1]) {
          for (let at = places, next; (next = push(r, at, n, way)) !== at; at = next) stops.push(next[n]);
        }
        return stops.map((place) => ({ place, x: r.left + (place + piece) * STEP }));
      };

      const drag = (r, pointer, dt) => {
        if (!pointer?.down) held = null;
        else if (!held && !pressed) {
          const c = whose(r, pointer.x, pointer.y);
          if (c) held = { c, x: pointer.x, places: r.curtains.map((c) => c.place) };
          if (c && r.rope) held.stops = stopsOf(r, held);
          last = c || last;
        }
        pressed = !!pointer?.down;
        const over = held?.c || (pointer && whose(r, pointer.x, pointer.y));
        let lean = 0;
        if (held) {
          const size = r.rope ? 2 : 1;
          const far = (pointer.x - held.x) / STEP;
          const n = r.curtains.indexOf(held.c);
          const places = push(r, held.places, n, Math.round(far / size));
          lean = clamp(far - places[n] + held.places[n], -1, 1) * (r.rope ? 0.1 : 0.3);
          r.curtains.forEach((c, m) => (c.place = places[m]));
          held.way = Math.abs(far) > 0.25 ? Math.sign(far) : 0;
        }
        const at = held && r.curtains.indexOf(held.c);
        for (const [n, c] of r.curtains.entries()) {
          const beside = held && r.rope && Math.abs(n - at) === 1;
          const to = c.place + (c === held?.c ? lean : beside ? -lean / 2 : 0);
          c.shown += (to - c.shown) * Math.min(1, dt * 16);
          c.near += ((c === over ? (held ? 1 : 0.7) : 0) - c.near) * Math.min(1, dt * 8);
        }
      };

      // Lights the lanterns, and says how many burn
      const check = (r, quiet) => {
        const places = r.curtains.map((c) => c.place);
        let [lit, came, wrong] = [0, false, false];
        r.posts.forEach((post, i) => {
          const state = gets(r, places, i);
          const good = state === post.need;
          if (good) lit++;
          if (state !== post.state) {
            if (good) came = true;
            else if (state && post.need !== "w") [wrong, post.upset] = [true, 1];
            post.state = state;
          }
        });
        if (!quiet && came) sing(lit);
        else if (!quiet && wrong) tell("bad");
        r.lit = lit;
        // For the lamp of the page: every lantern counts one, and being near the solution less than
        // one, so the lamp never rises while fewer lanterns burn.
        r.worth = lit + NEAR * (1 - r.away.get(places.join()) / r.farthest);
      };

      // The glass of the lanterns as inks
      const glass = Object.fromEntries(Object.entries(GLASS).map(([k, v]) => [k, inks(v)]));

      // A curtain, the third one with a zigzag edge, as there are two green ones: rays on every pixel of its lower edge, and the same again a little behind, so
      // that each piece is a fold with a back.
      const hem = (c, x, t) =>
        c.low + wave(0, x * 0.03 + c.low) * 2 + wave(1, x * 0.05 - t * 0.12 + c.low) * 1.5 - (c.third ? Math.abs((x % 7) - 3) : 0);
      const drawCurtain = (r, c, t, bright) => {
        const from = endOf(r, c, 0);
        const violet = c.colour === "v";
        const shade = violet ? 1 : c.third ? 2 : 0;
        for (let k = 0; k < c.cut.length; k++) {
          if (c.cut[k] !== "#") continue;
          const a = k * STEP;
          const open = c.cut[k - 1] !== "#";
          const shut = c.cut[k + 1] !== "#";
          for (let i = 0; i < STEP; i++) {
            const x = a + i;
            const end = Math.min(open ? i : 99, shut ? STEP - 1 - i : 99);
            const ray = clamp(0.5 + 0.5 * wave(3, x * 0.21 + t * 0.35 + c.low) + 0.35 * wave(2, x * 0.47 - t * 0.28) + 0.2 * wave(1, x * 0.9));
            const shine = (0.42 + 0.95 * ray * ray + (end < 2 ? 0.7 : 0) + c.near * 0.25) * bright * (violet ? 1.2 : 1);
            const long = shore * (0.34 + 0.2 * ray + 0.12 * wave(0, x * 0.06 + t * 0.1));
            const [y, y1] = [hem(c, x, t), hem(c, x + 1, t)];
            const [s, s1] = [toSlot(from + x, y), toSlot(from + x + 1, y1)];
            raise(s, s1, y, y1, long, shine * 0.85, 0.1, shade);
            if (end > 1) raise(s, s1, y - 7, y1 - 7, long * 0.9, shine * 0.22, 0.1, shade);
          }
        }
      };
      // What falls from them, and the gold thread along the lower edge that says: take me
      const layStrips = (r, bright) => {
        strips.fill(0);
        if (bright < 0.5) return;
        for (const c of r.curtains) {
          for (let k = 0; k < c.cut.length; k++) {
            if (c.cut[k] !== "#") continue;
            const [a, b] = [Math.round(endOf(r, c, k)), Math.round(endOf(r, c, k + 1))];
            for (let x = Math.max(0, a); x < Math.min(w, b); x++) strips[x] |= c.third ? 4 : c.colour === "g" ? 1 : 2;
          }
        }
      };
      const bands = Object.fromEntries(Object.entries(BANDS).map(([k, v]) => [k, inks([v])[0]]));
      const drawHems = (r, t) => {
        for (const c of r.curtains) {
          const band = bands[c.third ? "third" : c.colour];
          const from = Math.round(endOf(r, c, 0));
          // Gold marks the curtain that one would take, or the one that the hint is about.
          const mine = told ? told === c : c.near > 0.3;
          const gold = mine || Math.sin(t * 2.2) > 0 ? lamp[0] : lamp[2];
          const light = (x) => c.cut[Math.floor(x / STEP)] === "#";
          for (let x = 0; x < c.cut.length * STEP; x++) {
            const y = Math.round(hem(c, x, t)) + 1;
            for (const k of [0, 1]) inSky(from + x, y + k, band);
            if (mine || (!told && x & 1)) inSky(from + x, y + 2, gold);
            // where the light falls: a dotted line down from both ends of each piece
            if (!light(x) || (light(x - 1) && light(x + 1))) continue;
            for (let k = y + 4; k < shore && inSky(from + x, k, mine ? lamp[0] : band); k += mine ? 2 : 3);
            if (!mine) continue;
            const lean = (spot[0] - from - x) / (y - spot[1]);
            for (let k = 1; k < shore * 0.16; k++) inSky(Math.round(from + x + k * lean), y - k, lamp[0]);
          }
        }
      };
      const inSky = (x, y, colour) => {
        if (x < 0 || x >= w || y < 0 || land.kind[y * w + x] !== SKY) return false;
        dot(x, y, colour);
        return true;
      };

      // The rope runs from the right end of the first curtain over a star to the second, and from
      // the left end of that one over another star to the third. It is tight while one is pulled,
      // and arrows show who goes where: a long one on the curtain that is pulled, short ones beside.
      const drawRope = (r, t) => {
        const ends = (c, k) => [endOf(r, c, k), hem(c, k * STEP, t) + 1];
        const tight = !!held?.way;
        for (let n = 0; n < r.curtains.length - 1; n++) {
          const [a, b] = [r.curtains[n], r.curtains[n + 1]];
          const [start, end] = n ? [ends(a, 0), ends(b, 0)] : [ends(a, a.cut.length), ends(b, b.cut.length)];
          const x = n ? Math.max(6, r.left - (ROOM + 0.4) * STEP) : Math.min(w - 7, r.left + (r.most + 0.4) * STEP);
          const turn = [Math.round(x), Math.round(lerp(start[1], end[1], 0.5)) - 3];
          let k = 0;
          for (const [[x0, y0], [x1, y1]] of [[start, turn], [turn, end]]) {
            const long = Math.hypot(x1 - x0, y1 - y0);
            for (; k < long; k += tight ? 2 : 4) {
              dot(lerp(x0, x1, k / long), lerp(y0, y1, k / long), tight ? lamp[0] : starry[((k / 4) & 1) + 2]);
            }
            k -= long;
          }
          for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) dot(turn[0] + dx, turn[1] + dy, starry[dx || dy ? 3 : 4]);
          for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) dot(turn[0] + dx, turn[1] + dy, starry[1]);
        }
        if (!held) return;
        // the spots where the curtain in the hand can stop, each with a line down to its lantern
        const ground = Math.min(...r.posts.map((p) => p.y)) - POST - SIZE - 4;
        for (const { place, x } of held.stops) {
          const here = place === held.c.place;
          const y = Math.round(held.c.low) + 9;
          for (let k = y; k < ground; k += 3) dot(x, k, lamp[here ? 0 : 2]);
          const size = here ? 3 : 2;
          for (let dy = -size - 1; dy <= size + 1; dy++) {
            for (let dx = -size - 1; dx <= size + 1; dx++) {
              const d = Math.abs(dx) + Math.abs(dy);
              if (d <= size + 1) dot(x + dx, y + dy, d > size ? dark[0] : lamp[here ? 1 : 0]);
            }
          }
        }
        if (!tight) return;
        const at = r.curtains.indexOf(held.c);
        r.curtains.forEach((c, n) => {
          const far = Math.abs(n - at);
          if (far > 1) return;
          const way = far ? -held.way : held.way;
          const long = far ? 7 : 14;
          const y = Math.round(c.low) - 7;
          const x = Math.round(endOf(r, c, c.cut.length / 2) - (way * long) / 2);
          for (const [colour, fat] of [[dark[0], 1], [lamp[1], 0]]) {
            for (let k = 0; k <= long; k++) for (let d = -fat; d <= fat + 1; d++) dot(x + k * way, y + d, colour);
            for (let k = 0; k < 5 + fat; k++) for (let d = -k - fat; d <= k + 1 + fat; d++) dot(x + (long + 4 - k) * way, y + d, colour);
          }
        });
      };

      // A lantern on its post. Two colours in the glass mean that it wants both.
      const SIZE = STEP > 16 ? 10 : 8; // of the glass
      const alarm = inks([WRONG])[0];
      const POST = shore < 150 ? 4 : 6;
      const drawPost = (post, t, dt) => {
        const { x, need, state } = post;
        const good = state === need;
        post.lit += ((good ? 1 : 0) - post.lit) * Math.min(1, dt * 9);
        post.upset = Math.max(0, post.upset - dt * 1.4);
        const top = post.y - POST - SIZE;
        const shake = Math.round(Math.sin(post.upset * 16) * post.upset * 1.4);
        for (let y = top + SIZE; y <= post.y; y++) dot(x, y, y & 1 ? dark[1] : dark[3]);
        const from = x - SIZE / 2 + shake;
        if (post.lit > 0.1) {
          const far = SIZE * (0.7 + 0.5 * post.lit);
          for (let dy = -SIZE - 3; dy <= SIZE + 3; dy++) {
            for (let dx = -SIZE - 3; dx <= SIZE + 3; dx++) {
              const d = Math.hypot(dx + 0.5, dy + 0.5) / far;
              if (d < 1 && (dx + dy) & 1 && (d < 0.8 || dx & 1)) dot(x + dx, top + SIZE / 2 + dy, glass[need][2]);
            }
          }
        }
        for (let r = -1; r <= SIZE; r++) {
          for (let c = -1; c <= SIZE; c++) {
            const [side, lid] = [c === -1 || c === SIZE, r === -1 || r === SIZE];
            if (side && lid) continue;
            // One that wants both has a window for each.
            const both = need === "w";
            const half = both ? (c < SIZE / 2 ? "g" : "v") : need;
            const rim = r === 0 || r === SIZE - 1 || c === 0 || c === SIZE - 1 || (both && Math.abs(c + 0.5 - SIZE / 2) < 1);
            let colour = glass[half][rim ? 1 : 0];
            if (good) colour = Math.hypot(c + 0.5 - SIZE / 2, r + 0.5 - SIZE / 2) < SIZE * 0.3 ? lamp[1] : glass[need][2];
            else if (both && state === half) colour = glass[half][2];
            dot(from + c, top + r, side || lid ? dark[0] : colour);
          }
        }
        // In light that it does not want it stays dark, with a red rim.
        const wrong = state && !good && need !== "w";
        for (let c = wrong ? -1 : 1; c < SIZE + (wrong ? 1 : -1); c++) {
          dot(from + c, top - 2, wrong ? alarm : dark[0]);
          if (!wrong) continue;
          dot(from + c, top + SIZE + 1, alarm);
          dot(from - 2, top + c, alarm);
          dot(from + SIZE + 1, top + c, alarm);
        }
      };
      // The lanterns that have been lit stay on for good, in gold.
      const drawOld = (post, t) => {
        const y = post.y - 6;
        for (let k = y; k <= post.y; k++) dot(post.x, k, dark[1]);
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-2, -1], [2, 1], [1, -2], [-1, 2]]) {
          if (Math.abs(dx) < 2 && Math.abs(dy) < 2 || Math.sin(t * 1.1 + post.x) > 0) dot(post.x + dx, y + dy, warm[Math.abs(dx) + Math.abs(dy) > 1 ? 2 : 4]);
        }
        dot(post.x, y, lamp[1]);
      };
      // The way to the next lanterns, before it has been skied
      const drawWay = (r) => {
        const to = Math.max(...r.posts.map((p) => p.at));
        for (let k = Math.ceil((skier.at + 4) / 5) * 5; k < to; k += 5) dot(way[k][0], way[k][1], snow[2 * STEPS + 7]);
      };

      const begin = () => {
        fresh = since = 0;
        held = last = null;
        for (const c of rounds[round].curtains) c.shown = c.place = c.start;
        check(rounds[round], true);
        rounds[round].first = rounds[round].worth;
      };
      const play = (t, dt, pointer) => {
        const r = rounds[round];
        fresh += dt;
        if (!since) {
          drag(r, pointer, dt);
          check(r);
          if (r.lit === r.posts.length) since = 1e-3;
        } else {
          since += dt;
          held = null;
          drag(r, null, dt);
        }
        // The skier goes as far as the lanterns burn without a gap.
        const order = [...r.posts].sort((a, b) => a.at - b.at);
        let to = skier.at;
        for (const p of order) {
          if (p.state !== p.need) break;
          to = Math.max(to, p.at - 2);
        }
        if (since && round === ROUNDS.length - 1) to = way.length - 1;
        ski(dt, to, HURRY);
      };
      // Solved rounds are as if the skier had just come through them.
      const reached = done ? way.length - 1 : round ? Math.max(...rounds[round - 1].posts.map((p) => p.at)) : 0;
      for (let k = 0; k < reached; k++) mark(...way[k], 22);
      if (!done) {
        skier.at = reached;
        begin();
      }

      // ---- small rare things ------------------------------------------------------
      // Each makes a function that draws it, given for how long it has been going on, and says
      // whether there is more to come.
      const shootingStar = () => {
        const [x, y] = [w * (0.25 + 0.65 * Math.random()), shore * (0.05 + 0.25 * Math.random())];
        const side = Math.random() < 0.5 ? -1 : 1;
        return (s) => {
          for (let k = 0; k < 26; k++) {
            const d = Math.min(s, 0.9) * 95 - k;
            const [px, py] = [Math.round(x + side * d), Math.round(y + d * 0.42)];
            const v = 4.6 - k * 0.17 - Math.max(0, s - 0.6) * 7;
            if (d > 0 && v > 0 && py < shore && land.kind[py * w + px] === SKY) dot(px, py, starry[Math.min(4, v | 0)]);
          }
          return s < 1.3;
        };
      };
      const fox = () => {
        const [from, to, stop] = [w * 1.03, w * 0.2, w * (0.45 + 0.2 * Math.random())];
        const walk = (from - stop) / 15;
        return (s) => {
          const sits = s > walk && s < walk + 5;
          const x = Math.round(sits ? stop : from - (s < walk ? s : s - 5) * 15);
          const shape = FOX[sits ? 2 : ((s * 5) | 0) & 1];
          const y = Math.round(lerp(nearIce(x + 4), bank(x + 4), 0.55)) - 3;
          for (const [r, line] of shape.entries()) {
            for (let c = 0; c < 9; c++) {
              const [px, py] = [x + 8 - c, y + r];
              if (line[c] !== "a" || px < 0 || px >= w || front.kind[py * w + px]) continue;
              dot(px, py, r < 3 && shape[r - 1]?.[c] !== "a" ? snowAt(px, 4) : dark[0]);
            }
          }
          if (!sits && x % 4 === 0 && x > 0 && x < w - 8) mark(x + 5, y + 5, 26);
          return x > to;
        };
      };
      const crack = () => {
        let [x, lean] = [w * (0.3 + 0.5 * Math.random()), Math.random() < 0.5 ? -1 : 1];
        let y = nearIce(x) + 1;
        const line = [];
        for (let k = 0; k < w * 0.24; k++) {
          if (Math.random() < 0.16) lean = -lean * (0.4 + Math.random());
          x += Math.sign(lean) * (Math.random() < 0.85 ? 1 : 0);
          y += 0.16 + Math.abs(lean) * 0.12;
          const i = Math.round(y) * w + Math.round(x);
          if (y >= bank(x) || x < 1 || x >= w - 1 || front.kind[i]) break;
          line.push(i);
        }
        return (s) => {
          for (const [k, i] of line.entries()) {
            const since = s - k / 55;
            if (since < 0) break;
            const v = 8.4 - since * 1.4;
            if (v > 3) out[i] = snow[3 * STEPS + (v | 0)];
            else land.left[i] = land.right[i] = land.tone[i] = 96;
          }
          return s < 7;
        };
      };
      const lookOut = () => (s) => {
        home.open = smooth(0, 1.3, s) * (1 - smooth(17.5, 18.8, s));
        if (s > 1.4 && s < 17.4) {
          const out = smooth(1.4, 4.4, s) * smooth(17.4, 14.6, s);
          person(s, lerp(door, yard, out), ground + 2 * out, out === 1, COATS[1]);
        }
        return s < 19;
      };
      // Once the skier has a home, they go out again on some nights, with a smaller lamp.
      const again = () => {
        Object.assign(skier, { at: 0, speed: SPEED });
        let back = 0;
        return (s, dt) => {
          ski(dt, way.length - 1, SPEED);
          const left = way.length - 2 - skier.at;
          if (left > 0) drawSkier(s, true);
          else back += dt;
          home.open = smooth(30, 14, left) * (1 - smooth(0.4, 1.6, back));
          return back < 2;
        };
      };
      const EVENTS = reduced ? [fox, lookOut] : [shootingStar, fox, crack, lookOut, shootingStar];
      let bag = reduced ? [] : [crack, fox, shootingStar];
      let [event, eventAt, nextEvent] = [null, 0, 7];

      const pulseFrom = (x, y) => {
        const from = RIBBONS.map((r) => {
          const c = toSlot(x, Math.min(y, shore - 2));
          let [best, near] = [1, 1e9];
          for (let i = 1; i < r.count; i++) {
            const d = Math.abs(r.slot[i] - c) + Math.abs(r.foot[i] - y) * 0.4;
            if (d < near) [best, near] = [i, d];
          }
          return r.along[best];
        });
        runs.push({ from, age: 0 });
        if (runs.length > 4) runs.shift();
      };

      // Strong at first, then quiet, so that the stars come out, and strong again
      const drama = (t) => {
        const c = (t / DRAMA + 0.1) % 1;
        const v = c < 0.65 ? 1 - smooth(0.38, 0.56, c) : smooth(0.76, 0.98, c);
        return lerp(0.06, 0.92 + 0.12 * wave(0, t * 0.05), v);
      };

      const free = () => round === ROUNDS.length; // nothing left to solve
      return {
        frame(t, dt, pointer) {
          green.fill(0);
          red.fill(0);
          bluer.fill(0);
          glowG.fill(0);
          glowR.fill(0);
          const slow = reduced ? 0.3 : 1;
          const open = !free();
          if (open) {
            play(t, dt, pointer);
            if (since > 2.1 && round < ROUNDS.length - 1) {
              round++;
              if (round > 1) home.both = true;
              begin();
            } else if (skier.at >= way.length - 1) {
              round++;
              skier.there = 0;
            }
          } else if (pointer) {
            const y = pointer.y < shore ? pointer.y : source[Math.min(h - 1, pointer.y | 0)];
            if (magnet.on < 0.02) [magnet.x, magnet.y] = [pointer.x, y];
            magnet.x += (pointer.x - magnet.x) * Math.min(1, dt * 5);
            magnet.y += (y - magnet.y) * Math.min(1, dt * 5);
          }
          magnet.on += ((pointer && !open ? 1 : 0) - magnet.on) * Math.min(1, dt * 2.5);
          magnet.slot = toSlot(magnet.x, magnet.y);
          for (const run of runs) run.age += dt;
          if (runs.length && runs[0].age > 7) runs.shift();

          // While there is something to solve, the other lights keep out of the way.
          const back = skier.there >= 0; // at home
          glory = back ? smooth(0, 3, skier.there) * (1 - 0.8 * smooth(24, 44, skier.there)) : 0;
          const power = open ? 0.06 : Math.max(done || skier.there > 24 ? Math.max(drama(t), 0.22) : 0.06, glory * 1.25);
          for (const r of RIBBONS) {
            const own = r.seed === 3 ? glory * 1.1 : open ? (r.seed === 1 ? round * 0.1 : 0) : lerp(r.calm, 1, power);
            if (own > 0.01) drawRibbon(r, t * slow + 210, dt, own, power);
          }
          const r = rounds[Math.min(round, ROUNDS.length - 1)];
          // They come softly, flare up when all is well, and go again.
          const bright = done ? 0 : back ? 1 - smooth(0, 1.6, skier.there)
            : smooth(0, 0.7, fresh) * (1 + 0.8 * smooth(0, 0.3, since) - (round < ROUNDS.length - 1 ? 1.8 : 0.8) * smooth(0.9, 2.1, since));
          if (bright > 0.01) for (const c of r.curtains) drawCurtain(r, c, t * slow, bright);
          layStrips(r, bright);
          smear(glowG);
          smear(glowR);
          answer(lerp(0.4, 1, done ? 1 : glory));
          const clear = clamp(1 - 0.85 * power);
          paint(t * slow, clear);
          drawStars(t, clear);
          drawSmoke(t * slow);
          drawCabin(t);

          for (const old of rounds.slice(0, round)) for (const post of old.posts) drawOld(post, t);
          if (open) {
            if (!since && fresh > 0.4) drawHems(r, t);
            if (r.rope && bright > 0.5) drawRope(r, t * slow);
            drawWay(r);
            for (const post of r.posts) drawPost(post, t, dt);
          }
          drawSpray(dt);
          if (open) drawSkier(t, false);
          else if (back && skier.there < 30) arrive(t, dt);

          const idle = done || skier.there > 30;
          if (!event && idle && t > nextEvent) {
            if (!bag.length) bag = [...EVENTS, again].sort(() => Math.random() - 0.5);
            [event, eventAt] = [bag.pop()(), t];
          }
          if (event && !event(t - eventAt, dt)) [event, nextEvent] = [null, t + lerp(...GAP, Math.random())];
          pic.show();
        },
        press(x, y) {
          if (free()) pulseFrom(x, y);
        },
        goal() {
          if (free()) return { round, of: ROUNDS.length, part: 1 };
          const r = rounds[round];
          return { round, of: ROUNDS.length, part: since ? 1 : clamp((r.worth - r.first) / (r.posts.length + NEAR - r.first)) };
        },
        help(level) {
          told = null;
          if (free() || since) return "";
          if (level < 2) return WORDS[round][level];
          const r = rounds[round];
          // It waits until a curtain is let go before it thinks again.
          if (!held || !r.advice) r.advice = nextPush(r);
          const { n, by } = r.advice;
          told = r.curtains[n];
          const far = Math.abs(by);
          const which = r.curtains.length < 3 ? "" : ["top ", "middle ", "lowest "][n];
          const colour = told.colour === "g" ? "green" : "violet";
          return `drag the ${which}${colour} curtain ${COUNT[far]} lantern${far > 1 ? "s" : ""} to the ${by < 0 ? "left" : "right"}`;
        },
        demo() {
          if (free() || since) return null;
          const r = rounds[round];
          const { n, by } = nextPush(r);
          const c = r.curtains[n];
          const pieces = [...c.cut].flatMap((mark, k) => (mark === "#" ? [endOf(r, c, k + 0.5)] : []));
          const x = pieces.sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0];
          const y = Math.round(c.low - 4);
          return [[x, y - 14, false], [x, y, false], [x, y, true], [x + by * STEP, y, true], [x + by * STEP, y, false]];
        },
        again() {
          if (!free() && !since) begin();
        },
      };
    },
  });
})();
