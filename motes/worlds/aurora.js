// A clear winter night by a half frozen lake, with northern lights. The lights are ribbons that
// wander over the sky in three dimensions, with a ray standing on every point of them; the snow,
// the ice and the water take their light from whatever those ribbons do. High on the far slope
// waits a skier with a head lamp, who can only ski where the pointer has pulled the lights to.
(function () {
  const { clamp, lerp, smooth, random, hex, pack, BAYER, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const DRAMA = 104; // seconds from one great display to the next
  const LEAN = [0.05, 0.4]; // how far rays lean to the right and away from us as they go up
  const NODES = 620; // points along one ribbon
  const PULL = 0.72; // how far the ribbons come to the pointer. 1 = all the way
  const SPEED = 12; // of the skier, in pixels a second
  const LIT = 0.015; // how strongly the snow answers to the lights
  const TURNS = 0.62; // how tight their turns are
  const GAP = [20, 32]; // seconds from one small event to the next

  // From dark to bright. Which row a pixel of the lights gets depends on how high up the ray it is.
  const LIGHTS = [
    ["#091a26", "#0a2a30", "#0d4039", "#165c43", "#28804d", "#4fac5c", "#8bd57a", "#c9f2a6", "#f0fcd6"],
    ["#0b1828", "#112635", "#1b3944", "#2d5358", "#4a726f", "#74978c", "#a5bfaa", "#d2dec6", "#f0f5de"],
    ["#0f1328", "#1b1935", "#2f2246", "#4c2d57", "#723d68", "#9d5378", "#c67689", "#e6a6a3", "#f8d6c8"],
    ["#0a1024", "#111532", "#1c1c43", "#2c2656", "#42336a", "#5c447e", "#7c5c92", "#a07fa8", "#c4a9c2"],
  ];
  const NIGHT = ["#04060d", "#060a15", "#090f1f", "#0c162a", "#111f36", "#192c45", "#263f5a", "#3b5871"];
  const STARS = ["#33496a", "#5b7694", "#93abc0", "#d3e0ea", "#f6f9f4"];
  // Snow under the lights: rose, a hint of it, starlight, a hint of green, green.
  const SNOW = [
    ["#090b1b", "#121329", "#211a3b", "#38254e", "#563562", "#7c4a78", "#a8688a", "#d195a0", "#f0cdc4"],
    ["#080b19", "#0e1428", "#181c38", "#27284c", "#3d3a63", "#5b527c", "#817595", "#aea2b0", "#dccfd0"],
    ["#060b17", "#0a1424", "#101e33", "#182c46", "#243f5d", "#365877", "#527797", "#7e9fb6", "#b9d0d8"],
    ["#060b19", "#0a1826", "#0d2736", "#123b49", "#1c5459", "#2f7569", "#54997f", "#8abf9e", "#c6e6c8"],
    ["#06101a", "#0a1c28", "#0d2f35", "#114844", "#196652", "#2d8a5e", "#54b06e", "#92d58a", "#d5f3b8"],
  ];
  const DARK = ["#03060c", "#050b14", "#08121d", "#0c1b28", "#122634", "#1a3542"]; // rock and needles
  const WARM = ["#33201f", "#6b3a22", "#b4581f", "#ee8a2c", "#ffc765", "#fff0b8"]; // the cabin's light
  const LAMP = ["#f5d391", "#fffae6"];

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
    hint: "someone up there cannot see the way",
    glow: "#7fe0a0",
    open(canvas, { w, h, reduced, done, found }) {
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
      const cabin = { x: Math.round(w * (upright ? 0.5 : 0.515)), y: shore + Math.round(shore * 0.075) };
      const ground = cabin.y + 1;
      const tip = cabin.x - Math.round(shore * 0.13);
      const edge = (x) => cabin.y + 4 + shore * 0.03 * smooth(tip - 2, tip + 40, x) + hills(x / 17, 9) * 1.4 - 3 * smooth(tip + 9, tip, x);
      const crest = (x) => cabin.y - shore * 0.045 * smooth(tip + 5, tip + 90, x) + hills(x / 31, 5) * 1.5;

      // The skier's way down: long traverses, linked turns where it is steep, then over the ice.
      const door = cabin.x + 14;
      const yard = cabin.x + 29; // open snow beside the cabin, where one can see the sky
      // [to the side of the highest peak, down], both in heights of the sky
      const legs = (upright
        ? [[0.05, 0.685], [0.035, 0.75], [-0.13, 0.785], [-0.147, 0.87], [0.06, 0.91], [0.044, 0.965], [-0.06, 0.985], [-0.08, 1.01]]
        : [[0.09, 0.685], [0.065, 0.76], [-0.194, 0.79], [-0.22, 0.885], [0.14, 0.915], [0.115, 0.975], [0, 0.99], [-0.026, 1.015]]
      ).map(([a, b]) => [PEAKS[0][0] * w + a * shore, b * shore]);
      legs.push([(legs.at(-1)[0] + tip) / 2, shore + (ground - shore) * 0.6], [tip + 6, ground + 1], [cabin.x + 6, ground + 2], [yard, ground + 2]);
      const way = follow(legs, (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])).map(([x, y], i, line) => {
        const [nx, ny] = line[Math.min(i + 1, line.length - 1)];
        const steep = y < shore ? smooth(0.4, 0.9, ny - y) : 0;
        const swing = 3 * steep * Math.sin(i * TURNS) * smooth(0, 6, i);
        return [x - (ny - y) * swing, y + (nx - x) * swing * 0.5];
      });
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
      const raise = (a, b, ya, yb, long, light, power) => {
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
            glowG[j] += much * GREEN[k | 0];
            glowR[j] += reds * RED[k | 0];
          }
          for (; y >= 0 && at < 256; y--, at += step) {
            const k = at | 0;
            green[base + y] += much * GREEN[k];
            red[base + y] += reds * RED[k];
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
      const beneath = new Float32Array(w); // the light right under the magnet
      const tinge = new Float32Array(w); // -2 rose, 2 green
      const lineG = new Float32Array(slots + CELL);
      const lineR = new Float32Array(slots + CELL);
      const sumG = new Float32Array(cw);
      const sumR = new Float32Array(cw);
      const POOL = Math.max(17, shore * 0.11); // half the width of the light under the magnet
      const pool = (x) => {
        const d = (x - magnet.x) / POOL;
        return magnet.on * Math.exp(-d * d);
      };
      const answer = () => {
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
        const each = (LIT * 186) / shore;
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
          beneath[x] = pool(x);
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
          const strong = 0.5 * smooth(h, shore, y) + 0.06; // the far slopes are right under it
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
                out[here] = lights[hue * STEPS + (bright > STEPS ? STEPS : bright) - 1];
              }
              continue;
            }
            const own = tones[i];
            if (kind === WALL) {
              out[here] = walls[own];
              continue;
            }
            const sky = lefts[i] * (fromLeft[x] + beneath[x] * strong) + rights[i] * (fromRight[x] + beneath[x] * strong);
            if (kind === DARKISH || (kind === MIRROR && own < 1)) {
              const v = (own + sky * 0.12) * 0.0196 + BAYER[dots | (x & 7)];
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
        const lit = clamp((fromLeft[c] + fromRight[c] + beneath[c]) * 1.3);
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
      const home = { open: 0, both: done, skis: done ? 2 : 1 };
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
      const skier = { at: 0, speed: 0, seen: 0, home: false, there: 0 }; // there: seconds since they came home
      if (done) for (const [x, y] of way) mark(x, y, 22);
      const spray = Array.from({ length: 24 }, () => ({ x: 0, y: 0, goX: 0, goY: 0, left: 0 }));
      let nextSpray = 0;
      const ski = (dt, seen) => {
        // Faster where it is steep. Nobody stops at once.
        const i = Math.min(way.length - 2, skier.at | 0);
        const steep = way[Math.min(way.length - 1, i + 6)][1] - way[i][1];
        const wish = seen > 0.42 ? SPEED * (way[i][1] < shore ? 0.8 + clamp(steep / 6) * 0.6 : 0.85) : 0;
        skier.speed += (wish - skier.speed) * Math.min(1, dt * (wish ? 1.6 : 3));
        const last = skier.at | 0;
        skier.at = Math.min(way.length - 1, skier.at + skier.speed * dt);
        for (let k = last; k < (skier.at | 0); k++) {
          const [x, y] = way[k];
          mark(x, y, 22);
          if (y > shore || k % 2) continue;
          const s = spray[nextSpray++ % spray.length];
          const side = Math.cos(k * TURNS) < 0 ? 1 : -1;
          Object.assign(s, { x, y: y - 1, goX: side * 5, goY: -4 - (k % 3) * 2, left: 0.7 });
        }
      };
      const drawSkier = (t, quiet) => {
        const [x, y] = way[skier.at | 0];
        const [ax] = way[Math.min(way.length - 1, (skier.at | 0) + 3)];
        const size = y < shore ? 2 : lerp(2, 5, smooth(shore, ground + 1, y));
        for (const s of spray) if (s.left > 0) dot(s.x, s.y, snowAt(s.x, s.left > 0.35 ? 8 : 6));
        const going = Math.sign(ax - x) || 1;
        if (size >= 5) person(t, x, y, false, COATS[0]);
        else for (let k = 0; k <= size; k++) dot(x, y - k, dark[0]);
        for (let k = -1; k <= (size > 1 ? 2 : 1); k++) dot(x + k * going, y + 0.5, dark[0]);
        if (quiet) {
          dot(x, y - size - 1, lamp[1]);
          dot(x + going, y - size, lamp[0]);
          return;
        }
        // In the dark the lamp only glimmers, as if it was about to go out.
        const breath = lerp(0.42 + 0.34 * Math.sin(t * 1.7), 0.95 + 0.1 * Math.sin(t * 1.7), smooth(0.2, 0.6, skier.seen));
        for (let k = 2; k < 9; k++) {
          if (mixed(x + k * going, y + 0.5 + k * 0.2, skier.seen * (0.8 - k * 0.09))) dot(x + k * going, y + 0.5 + k * 0.2, warm[2]);
        }
        const behind = y < shore && near.kind[Math.round(y) * w + Math.round(x)];
        speck(x, y - size - 1, behind ? breath * 0.4 : breath);
      };

      // Home: the door opens, the sky breaks out, both look up and the light rises.
      const FLIGHT = [2.6, 6.2];
      const arrive = (t, dt) => {
        const before = skier.there;
        skier.there += dt;
        const now = skier.there;
        for (const at of [0.8, 2.4, 4, 9]) if (before < at && now >= at) pulseFrom(cabin.x, shore * 0.5);
        home.open = smooth(0.2, 1.4, now) * (1 - smooth(23, 24.5, now));
        if (now > 23) home.both = true;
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
        if (skier.home && skier.there < 30) return false;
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
          ski(dt, 1);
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

      return {
        frame(t, dt, pointer) {
          green.fill(0);
          red.fill(0);
          glowG.fill(0);
          glowR.fill(0);
          if (pointer) {
            const y = pointer.y < shore ? pointer.y : source[Math.min(h - 1, pointer.y | 0)];
            if (magnet.on < 0.02) [magnet.x, magnet.y] = [pointer.x, y];
            magnet.x += (pointer.x - magnet.x) * Math.min(1, dt * 5);
            magnet.y += (y - magnet.y) * Math.min(1, dt * 5);
          }
          magnet.on += ((pointer ? 1 : 0) - magnet.on) * Math.min(1, dt * 2.5);
          magnet.slot = toSlot(magnet.x, magnet.y);
          for (const run of runs) run.age += dt;
          if (runs.length && runs[0].age > 7) runs.shift();

          if (!done && skier.at >= way.length - 1) skier.home = true;
          const arrived = skier.home;
          glory = arrived ? smooth(0.8, 3, skier.there) * (1 - 0.8 * smooth(24, 44, skier.there)) : 0;
          const quiet = done || skier.there > 24 ? 0.22 : 0;
          const power = Math.max(drama(t), quiet, glory * 1.25);
          const slow = reduced ? 0.3 : 1;
          for (const r of RIBBONS) {
            const own = r.seed === 3 ? glory * 1.1 : lerp(r.calm, 1, power);
            if (own > 0.01) drawRibbon(r, t * slow + 210, dt, own, power);
          }
          smear(glowG);
          smear(glowR);
          answer();
          const clear = clamp(1 - 0.85 * power);
          paint(t * slow, clear);
          drawStars(t, clear);
          drawSmoke(t * slow);
          drawCabin(t);

          for (const s of spray) {
            if (s.left <= 0) continue;
            s.left -= dt;
            s.x += s.goX * dt;
            s.y += s.goY * dt;
            s.goY += 14 * dt;
          }
          if (!done && !arrived) {
            const seen = pool(way[skier.at | 0][0]);
            skier.seen += (seen - skier.seen) * Math.min(1, dt * 4);
            ski(dt, skier.seen);
            drawSkier(t, false);
          } else if (arrived && skier.there < 30) arrive(t, dt);

          if (!event && t > nextEvent && !(arrived && skier.there < 30)) {
            if (!bag.length) bag = [...EVENTS, ...(done || arrived ? [again] : [])].sort(() => Math.random() - 0.5);
            [event, eventAt] = [bag.pop()(), t];
          }
          if (event && !event(t - eventAt, dt)) [event, nextEvent] = [null, t + lerp(...GAP, Math.random())];
          pic.show();
        },
        press: pulseFrom,
      };
    },
  });
})();
