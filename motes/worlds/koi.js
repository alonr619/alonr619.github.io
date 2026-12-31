// A pond seen from straight above on a bright morning. The water is a real height field at half
// size: it carries the rings, bends what is below, and throws the net of light on the bottom.
// Koi with hand-drawn skins swim through it on flexible spines, and one of them is very old.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, fbm, hex, mix, BAYER, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const SUN = { x: 0.62, y: -0.78 }; // where the light comes from, on the picture: upper right
  const WAVE_SPEED = 0.2; // of the rings, up to 0.5
  const WAVE_LIFE = 0.991; // how much of a ring is left after 1/60 second
  const BEND = 26; // how far a ring moves what is below it, in pixels
  const GLINT = 13; // how strongly a ring mirrors the sky on one side and the dark on the other
  const NET = 20; // how strongly the swell gathers the light on the bottom
  const RING_LIGHT = 9; // and how strongly the rings do
  const DITHER = 0.5; // 0: hard steps between colours, 1: fully mixed
  const RARE = 27; // seconds between small events
  // The old one: how many seconds of stillness make the water calm, and how many win its trust.
  const CALM = 11;
  const TRUST = 21;
  const TREMBLE = 4; // pixels a still hand may move
  const CIRCLE = 17; // seconds that all of them swim in one circle when it is won

  // ---- colours -----------------------------------------------------------
  // The bottom seen through the water, from deep shade to the brightest line of light: as it
  // is, and near the old one.
  const SAND = [
    "#0a3a40", "#0e4a4a", "#135b52", "#1b6e5b", "#2a8265", "#42976f", "#67ae7c", "#98c78c", "#cbe0a3", "#f3f3c6",
  ];
  const WARM = [
    "#2a4a35", "#3f5f3a", "#5a7540", "#7c8a45", "#a09d4c", "#c2ac55", "#dfbd62", "#f3cf78", "#fbe09a", "#fff2c4",
  ];
  // What a koi is painted with: outline, shaded side, plain, sunny side.
  const SKIN = {
    white: ["#7f9c98", "#c6d1c4", "#f4efdf", "#fffdf2"],
    red: ["#8c2424", "#c93a22", "#ee5a2b", "#ff8a55"],
    black: ["#0f1420", "#191f2c", "#262d3a", "#46505c"],
    gold: ["#8d5a18", "#cd8d22", "#f3ba3c", "#ffe388"],
    blue: ["#34546c", "#587d93", "#86a7b4", "#b9d0d0"],
    fin: ["#7ba79c", "#a8c9b8", "#dce5d2", "#fbf8e8"],
    dark: ["#142b33", "#1d3a40", "#0f1420", "#3a4852"],
  };
  const FAMILIES = Object.keys(SKIN);
  const FAMILY = FAMILIES.length;
  const DEPTHS = 6; // steps in which a koi takes on the colour of the water as it dives
  const MURK = "#1c6f60";
  const LAMP = [ // the old one: scales, fins, eyes
    "#a8541a", "#e8922a", "#ffc53d", "#fff0a0", "#e0a040", "#f4c25a", "#ffe9a8", "#fff6d0", "#3a2418", "#3a2418", "#3a2418", "#3a2418",
  ];
  // Things on top of the water.
  const PAD = ["#123f38", "#1f5b3a", "#357a3c", "#5a9a3f", "#8cbb48", "#c6da6a"];
  const PINK = ["#8a2f55", "#cf5c83", "#f08fa6", "#fbbfc4", "#ffe7dd"];
  const LILY = ["#6d9a8f", "#b3cbbb", "#e4ead6", "#f7f5e4", "#fffef4"];
  const STAMEN = ["#c9741a", "#f0a828", "#ffd95a"];
  const STONE = ["#1b2a33", "#33434a", "#55635f", "#7f8a7c", "#aeb39b", "#dcdabd"];
  const MOSS = ["#1a3d2c", "#2c5a2e", "#4a7a2f", "#739a34", "#a4bd44", "#d9de72"];
  const RED = ["#7a1f24", "#b83224", "#e2512b", "#f7894a"];

  // What the mirror of the water does to a colour below it: how much of which other colour comes
  // over it. 0 is the dark side of a wave, 1 plain, then more and more sky, then the maple.
  const SKY = [
    ["#062a35", 0.34], ["#000000", 0], ["#8fd0c4", 0.26], ["#b4e0d6", 0.5], ["#d9efe4", 0.74], ["#fdf9e6", 0.93],
    ["#1d2a35", 0.72], ["#8c3038", 0.6], ["#c8553a", 0.6],
  ];
  const [BARK, LEAF] = [6, 7];

  const names = ["#000000"]; // number 0 is "nothing here" in a sprite
  const add = (list) => names.push(...list) - list.length;
  const [SAND0, WARM0] = [add(SAND), add(WARM)];
  const FISH0 = names.length; // + depth * FAMILY * 4 + family * 4 + tone
  for (let d = 0; d < DEPTHS; d++) {
    for (const f of FAMILIES) add(SKIN[f].map((c) => mix(hex(c), hex(MURK), 0.04 + (d / (DEPTHS - 1)) * 0.62)));
  }
  const FISH1 = names.length;
  const LAMP0 = add(LAMP); // the sky never covers this one: it shines through
  const [PAD0, PINK0, LILY0, STAMEN0, STONE0, MOSS0, RED0] = [PAD, PINK, LILY, STAMEN, STONE, MOSS, RED].map(add);
  const BASE = names.map((c) => (typeof c === "string" ? hex(c) : c));
  const SKY_RGB = SKY.map(([c, much]) => [hex(c), much]);
  const SHELF = 512; // the look-up table has one shelf of this many colours for each step of SKY
  const SHADE = hex("#1b4a5c"); // what everything leans to under a cloud
  const GILD = hex("#ffc94d"); // and what it leans to when the light is found
  const ink = (c) => (0xff000000 | (hex(c)[2] << 16) | (hex(c)[1] << 8) | hex(c)[0]) >>> 0;
  const [CORE, HALO] = [ink("#fffae6"), ink("#f5d391")];

  // ---- the koi, by hand ----------------------------------------------------
  // Nose to the left, seen from above. A letter is a patch: . white, r red, b black, g gold, s blue.
  const KOI = {
    kohaku: [
      "..........rrrrr..........rrrr...........",
      "........rrrrrrrr........rrrrrrr.........",
      ".....rrrrrrrrrrr.......rrrrrrrrr.....r..",
      "....rrrrrrrrrrrrr......rrrrrrrr.....rrr.",
      "....rrrrrrrrrrrrr.....rrrrrrrr......rrr.",
      "....rrrrrrrrrrrr......rrrrrrr.......rrr.",
      ".....rrrrrrrrrrr.......rrrrrrr.......r..",
      ".......rrrrrrrrr........rrrrrrr.........",
      "..........rrrr...........rrrrrr.........",
    ],
    showa: [
      "bbb....rrrrbbbb..rrrrrbbbb.....rrbbb....",
      "bbbb..rrrrrrbbb.rrrrrrrbbbb...rrrbbb...b",
      "bbbb.rrrrrrrrbbbrrrrrrrrbbb..rrrrrbb..bb",
      "..bbbrrrrrrrrbbbbrrrrrrr.bbb.rrrr.bbbbbb",
      "...bbbrrrrrr..bbbb.rrrr...bbbbrr...bbbbb",
      "..rrbbbbrrr....bbbb......bbbbbb....bbbb.",
      ".rrrr.bbb....bbbbbbb.rrrbbbbb.rrr..bbb..",
      "..rrr.bbbb..rbbbb.bbrrrrrbbb.rrrr.bbb...",
      "...r...bbb.rrrbb...rrrrrrbb...rrr.bb....",
    ],
    tancho: [
      "........................................",
      "........................................",
      "...rrr..................................",
      "..rrrrr.................................",
      "..rrrrr.................................",
      "..rrrrr.................................",
      "...rrr..................................",
      "........................................",
      "........................................",
    ],
    asagi: [
      "...rrrrrrrrrrrrrrrrrrrrrrrrrrrrr........",
      "..rr...srrrrsssssssssssssssrrrrssss.....",
      ".......ssssssssssssssssssssssssssssss...",
      "......ssssssssssssssssssssssssssssssss..",
      "......sssssssssssssssssssssssssssssssss.",
      "......ssssssssssssssssssssssssssssssss..",
      ".......ssssssssssssssssssssssssssssss...",
      "..rr...srrrrsssssssssssssssrrrrssss.....",
      "...rrrrrrrrrrrrrrrrrrrrrrrrrrrrr........",
    ],
    sanke: [
      ".........rrrrrrrr...bb.....rrrr.........",
      "......rrrrrrrrrrrr.bbb..rrrrrrrr........",
      "....rrrrrrrrrbbrrr.....rrrrrrrrrr..bb...",
      "....rrrrrrrrbbbbrr....rrrrrrbbrrr.bbb...",
      ".....rrrrrrr.bbb......rrrrrbbbb.....rr..",
      "......rrrrr......bb....rrrr.bb.....rrrr.",
      ".......rrr......bbbb....rrr.........rr..",
      "...............rrbb..............bb.....",
      "..............rrrr..............bbb.....",
    ],
    utsuri: [
      "bbb.....bbbbbb.....bbbbb......bbbb......",
      "bbbb...bbbbbbb....bbbbbbb....bbbbbb...b.",
      ".bbb..bbbbbbb.....bbbbbbbb...bbbbb...bbb",
      "..bbbbbbbb.......bbbbbbbbbb..bbb....bbbb",
      "...bbbbb......bbbbbbbb.bbbbbbb.....bbbb.",
      "..bbbbb.....bbbbbbbb....bbbbbb....bbbb..",
      ".bbb......bbbbbbbb.......bbbbbb..bbbb...",
      ".bb.......bbbbbb..........bbbbb..bbb....",
      ".b........bbbb.............bbbb..bb.....",
    ],
    hariwake: [
      ".......ggggg.........ggggggg............",
      ".....gggggggg.......ggggggggg....gg.....",
      "...ggggggggggg.....ggggggggg....gggg....",
      "..gggggggggggg......ggggggg.....ggggg...",
      "..ggggggggggg.........gggg.......gggg...",
      "...ggggggggg.....gg..............ggg....",
      ".....ggggg......ggggg.......gg..........",
      "...............ggggggg....ggggg.........",
      "...............gggggg.....gggg..........",
    ],
    beni: ["r"],
  };
  const LETTERS = { ".": "white", r: "red", b: "black", g: "gold", s: "blue", l: "white" };
  const FINS = { showa: "dark", utsuri: "dark" };
  const SIDE_FIN = [0.94, 1, 0.97, 0.85, 0.66]; // how long a fin is along its edge
  const TAIL = [1, 0.95, 0.72, 0.56, 0.72, 0.95, 1];
  const [LONG, WIDE] = [160, 48]; // of a skin, in dots

  // Makes a skin smooth: every dot takes the letter that has the most weight around it. An odd
  // number is a dot in a darker line: the gills, and the scales of the old one.
  function paintSkin(rows, seed) {
    const skin = new Uint8Array(LONG * WIDE);
    const [m, n] = [rows[0].length, rows.length];
    const old = rows[0] === "l";
    const weight = {};
    for (let y = 0; y < WIDE; y++) {
      const v0 = ((y + 0.5) / WIDE) * 2 - 1;
      for (let x = 0; x < LONG; x++) {
        const u = ((x + 0.5) / LONG) * m - 0.5 + noise(x / 9, y / 9, seed) * 0.9;
        const v = ((y + 0.5) / WIDE) * n - 0.5 + noise(x / 9, y / 9, seed + 9) * 0.5;
        const [i, j] = [Math.floor(u), Math.floor(v)];
        for (const c in weight) weight[c] = 0;
        for (let k = 0; k < 4; k++) {
          const [a, b] = [k & 1, k >> 1];
          const c = rows[clamp(j + b, 0, n - 1)][clamp(i + a, 0, m - 1)];
          weight[c] = (weight[c] || 0) + (a ? u - i : 1 - u + i) * (b ? v - j : 1 - v + j);
        }
        let best = rows[0][0];
        for (const c in weight) if (weight[c] > (weight[best] || 0)) best = c;
        const gill = Math.abs(x / LONG - 0.2 + 0.05 * v0 * v0) < 0.006 && Math.abs(v0) > 0.3;
        const row = Math.floor(y / 6);
        const scale = old && x > LONG * 0.22 && x < LONG * 0.94 && (x + (row & 1) * 4 + Math.abs((y % 6) - 2.5) * 0.9) % 8 < 1.6;
        skin[y * LONG + x] = FAMILIES.indexOf(LETTERS[best]) * 4 + (gill || scale ? 1 : 0);
      }
    }
    return skin;
  }

  // Half the width of a koi from its nose to the root of its tail, as a part of the widest place.
  const BONES = 22;
  const GIRTH = Float32Array.from({ length: BONES }, (_, i) => {
    const at = [0.3, 0.62, 0.82, 0.94, 1, 0.99, 0.93, 0.83, 0.7, 0.55, 0.4, 0.28, 0.22];
    const u = (i / (BONES - 1)) * (at.length - 1);
    const k = Math.min(at.length - 2, Math.floor(u));
    return lerp(at[k], at[k + 1], u - k);
  });

  // ---- where everything is -------------------------------------------------
  // Two compositions, wide and upright. Places are parts of the width and the height; sizes are
  // for a 480 by 300 picture and are scaled.
  //   sky: middle and size of the part that mirrors the sky   home: where the koi like to be
  //   hide: the shade in which the old one lives
  //   stones: x, y, half width, half height, turned by, how tall
  //   pads: x, y, radius, where the notch points
  //   flowers: number of the pad, x and y on it, radius, white or not, opens only when the light is found
  //   limbs: of the maple in the mirror: x, y, heading, length, thickness
  //   koi: name, x, y, heading, length, depth
  const PLACES = {
    wide: {
      sky: [1.03, 0.06, 0.84],
      home: [0.52, 0.56, 0.3, 0.34],
      hide: [0.15, 0.04],
      stones: [
        [0.0, 0.98, 74, 50, 0.3, 1], [0.03, 0.62, 40, 34, -0.4, 0.8], [0.235, 1.03, 42, 24, 0.1, 0.62],
        [0.115, 0.735, 15, 11, 0.5, 0.45],
      ],
      pads: [
        [0.16, 0.05, 50, 1.0], [0.325, 0.125, 25, 2.6], [0.055, 0.29, 25, 0.2], [0.25, 0.295, 16, 5.2],
        [0.42, 0.03, 17, 1.9], [0.79, 0.86, 21, 3.9], [0.865, 0.94, 13, 5.4],
      ],
      flowers: [[1, -26, 0, 17, 0, 0], [5, 21, -5, 12, 1, 0], [2, 18, -15, 12, 0, 0], [3, 10, 9, 11, 0, 1], [4, 13, 7, 12, 1, 1], [6, 6, -10, 10, 0, 1]],
      limbs: [[1.02, 0.3, 3.5, 190, 3.6], [0.86, -0.03, 2.2, 90, 2.2], [1.02, 0.62, 3.0, 90, 2], [0.55, 1.03, -1.2, 80, 1.8]],
      koi: [
        ["asagi", 0.4, 0.8, 2.7, 84, 0.8], ["utsuri", 0.66, 0.33, -2.5, 82, 0.72], ["beni", 0.29, 0.52, -0.9, 44, 0.6],
        ["hariwake", 0.72, 0.7, -2.7, 70, 0.5], ["showa", 0.52, 0.68, -0.35, 104, 0.45],
        ["sanke", 0.61, 0.9, 3.0, 66, 0.35], ["kohaku", 0.47, 0.43, -2.55, 116, 0.12], ["tancho", 0.57, 0.2, 2.5, 72, 0.2],
      ],
    },
    tall: {
      sky: [1.0, 0.1, 0.42],
      home: [0.52, 0.5, 0.32, 0.3],
      hide: [0.2, 0.04],
      stones: [[0.0, 0.99, 80, 62, 0.4, 1], [0.0, 0.83, 38, 34, -0.3, 0.8], [0.46, 1.02, 44, 24, 0.1, 0.6]],
      pads: [
        [0.2, 0.045, 50, 1.2], [0.6, 0.07, 22, 2.6], [0.08, 0.2, 25, 0.2], [0.4, 0.185, 15, 5.2],
        [0.93, 0.72, 22, 3.6], [0.86, 0.79, 12, 5.4],
      ],
      flowers: [[1, -24, 2, 17, 0, 0], [4, -5, -14, 12, 1, 0], [3, 9, 9, 11, 0, 1], [2, 14, -14, 12, 0, 1]],
      limbs: [[1.05, 0.2, 2.9, 110, 3], [1.05, 0.42, 3.5, 80, 2]],
      koi: [
        ["asagi", 0.4, 0.75, 2.7, 84, 0.8], ["utsuri", 0.7, 0.36, -2.3, 82, 0.72], ["beni", 0.24, 0.36, -0.9, 44, 0.6],
        ["showa", 0.55, 0.6, -0.8, 104, 0.45], ["sanke", 0.72, 0.87, 3.0, 66, 0.35],
        ["kohaku", 0.5, 0.47, -2.1, 112, 0.12], ["tancho", 0.6, 0.25, 2.5, 72, 0.2],
      ],
    },
  };

  MOTES.add({
    id: "koi",
    title: "koi under the maple",
    hint: "the oldest one is shy of ripples",
    glow: "#5fc79a",
    open(canvas, { w, h, reduced, done, found }) {
      const pic = screen(canvas);
      const roll = random(12);
      const place = h > w ? PLACES.tall : PLACES.wide;
      const S = clamp(Math.sqrt(w * h) / 380, 0.74, 1.24); // the size of things
      const px = w * h;
      const pace = reduced ? 0.5 : 1;
      const [homeX, homeY] = [place.home[0] * w, place.home[1] * h];

      // ---- the water: a height field with a border of one cell around the picture ----
      const [W, H] = [((w + 1) >> 1) + 2, ((h + 1) >> 1) + 2];
      const cells = W * H;
      const cell = (x, y) => (clamp(y >> 1, 0, H - 3) + 1) * W + clamp(x >> 1, 0, W - 3) + 1;
      let now = new Float32Array(cells);
      let before = new Float32Array(cells);
      const keep = new Float32Array(cells).fill(1); // 0 where something solid throws the rings back

      function drop(x, y, size, strength) {
        const [cx, cy, r] = [x / 2 + 0.75, y / 2 + 0.75, size * 2.4];
        for (let j = Math.max(1, Math.ceil(cy - r)); j <= Math.min(H - 2, cy + r); j++) {
          for (let i = Math.max(1, Math.ceil(cx - r)); i <= Math.min(W - 2, cx + r); i++) {
            const d = ((i - cx) * (i - cx) + (j - cy) * (j - cy)) / (size * size);
            now[j * W + i] += strength * (1 - d) * Math.exp(-d) * keep[j * W + i];
          }
        }
      }
      function stepWater(life) {
        const [a, b] = [now, before];
        for (let j = 1; j < H - 1; j++) {
          for (let k = j * W + 1, end = k + W - 2; k < end; k++) {
            const v = a[k];
            b[k] = (v + (v - b[k]) * life + (a[k - 1] + a[k + 1] + a[k - W] + a[k + W] - 4 * v) * WAVE_SPEED) * keep[k];
          }
        }
        now = b;
        before = a;
      }

      // The swell that is always there: a dozen long waves, worked out at half the size again.
      const [W4, H4] = [(W >> 1) + 3, (H >> 1) + 3];
      const longX = new Float32Array(W4 * H4);
      const longY = new Float32Array(W4 * H4);
      const waves = Array.from({ length: 12 }, (_, n) => {
        const angle = n * 2.4 + roll() * 0.6;
        const k = TAU / (lerp(9, 19, roll()) * lerp(1, S, 0.5));
        const [kx, ky] = [Math.cos(angle) * k, Math.sin(angle) * k];
        return {
          mx: Math.cos(angle) * 0.086, my: Math.sin(angle) * 0.086, ky, speed: Math.sqrt(k) * 1.3 * pace, phase: roll() * TAU,
          sin: Float32Array.from({ length: W4 }, (_, x) => Math.sin(kx * x)),
          cos: Float32Array.from({ length: W4 }, (_, x) => Math.cos(kx * x)),
        };
      });
      const swellX = new Float32Array(cells); // its slope in every cell
      const swellY = new Float32Array(cells);
      let light = new Float32Array(cells).fill(1); // on the bottom, 1 on average
      let nextLight = new Float32Array(cells);
      const blur = new Float32Array(cells);

      // The net of light: every cell of the surface sends its light down, bent by the slope, and
      // where a lot of it arrives it is bright. That takes a while, so each frame does one half.
      let swellTime = 0;
      function throwLight(half, t, rough) {
        if (!half) swellTime = t;
        const [y0, y1] = half ? [H4 >> 1, H4] : [0, (H4 >> 1) + 1];
        longX.fill(0, y0 * W4, y1 * W4);
        longY.fill(0, y0 * W4, y1 * W4);
        for (let n = 0; n < waves.length; n++) {
          const { mx, my, ky, speed, phase, sin, cos } = waves[n];
          for (let y = y0; y < y1; y++) {
            const at = ky * y + phase - speed * swellTime;
            const s = Math.sin(at) * rough;
            const c = Math.cos(at) * rough;
            for (let x = 0, k = y * W4; x < W4; x++, k++) {
              const v = sin[x] * c + cos[x] * s;
              longX[k] += v * mx;
              longY[k] += v * my;
            }
          }
        }
        const from = half ? (y0 - 1) * 2 : 1;
        const to = half ? H - 1 : (y1 - 2) * 2;
        for (let j = from; j < to; j++) {
          const r1 = ((j >> 1) + 1) * W4;
          const r2 = j & 1 ? r1 + W4 : r1 - W4;
          for (let i = 1; i < W - 1; i++) {
            const a = (i >> 1) + 1;
            const o = i & 1 ? a + 1 : a - 1;
            const k = j * W + i;
            const ax = (longX[r1 + a] * 9 + (longX[r1 + o] + longX[r2 + a]) * 3 + longX[r2 + o]) / 16;
            const ay = (longY[r1 + a] * 9 + (longY[r1 + o] + longY[r2 + a]) * 3 + longY[r2 + o]) / 16;
            swellX[k] = ax;
            swellY[k] = ay;
            const tx = i + ax * NET + (now[k + 1] - now[k - 1]) * RING_LIGHT;
            const ty = j + ay * NET + (now[k + W] - now[k - W]) * RING_LIGHT;
            if (tx >= 1 && ty >= 1 && tx < W - 2 && ty < H - 2) {
              const u = tx - (tx | 0);
              const v = ty - (ty | 0);
              const q = (ty | 0) * W + (tx | 0);
              nextLight[q] += (1 - u) * (1 - v);
              nextLight[q + 1] += u * (1 - v);
              nextLight[q + W] += (1 - u) * v;
              nextLight[q + W + 1] += u * v;
            }
          }
        }
        if (!half) return;
        for (let k = W; k < cells - W; k++) blur[k] = nextLight[k] * 2 + nextLight[k - 1] + nextLight[k + 1];
        for (let k = W; k < cells - W; k++) light[k] = (blur[k] * 2 + blur[k - W] + blur[k + W]) / 16;
        nextLight.fill(0);
      }

      // ---- the parts that never move -------------------------------------------
      const base = new Float32Array(px); // how light the bottom is, as a place in SAND
      const solid = new Uint16Array(px); // stones and moss above the water
      const openSky = new Float32Array(cells); // how much sky the water mirrors when it is not calm
      const dim = new Float32Array(cells); // shadows of what never moves
      const reach = new Float32Array(cells); // how clearly the net of light shows here
      const stones = place.stones.map(([x, y, rx, ry, turn, tall]) => ({
        x: x * w, y: y * h, rx: rx * S, ry: ry * S, cos: Math.cos(turn), sin: Math.sin(turn), tall: tall * 30 * S,
      }));
      const inStone = (s, x, y) => {
        const dx = x - s.x;
        const dy = y - s.y;
        return Math.hypot((dx * s.cos + dy * s.sin) / s.rx, (dy * s.cos - dx * s.sin) / s.ry);
      };
      function softSpot(into, x, y, r, much) {
        const cx = x / 2 + 0.75;
        const cy = y / 2 + 0.75;
        const R = r / 2 + 1.5;
        for (let j = Math.max(1, Math.ceil(cy - R)); j <= Math.min(H - 2, cy + R); j++) {
          for (let i = Math.max(1, Math.ceil(cx - R)); i <= Math.min(W - 2, cx + R); i++) {
            const d = R - Math.sqrt((i - cx) * (i - cx) + (j - cy) * (j - cy));
            const v = d > 3 ? much : (d / 3) * much;
            if (v > into[j * W + i]) into[j * W + i] = v;
          }
        }
      }
      {
        const tall = new Float32Array(px);
        const shore = new Float32Array(px).fill(200);
        for (let y = 0, i = 0; y < h; y++) {
          for (let x = 0; x < w; x++, i++) {
            let close = 1e9;
            for (const s of stones) close = Math.min(close, inStone(s, x, y));
            if (close > 3) continue;
            const rough = noise(x / 23, y / 23, 3) * 0.12 + noise(x / 9, y / 9, 5) * 0.035;
            for (const s of stones) {
              const d = inStone(s, x, y) + rough;
              shore[i] = Math.min(shore[i], (d - 1) * Math.min(s.rx, s.ry));
              if (d < 1) tall[i] = Math.max(tall[i], s.tall * Math.pow(1 - d * d * d, 0.55) + 0.5);
            }
          }
        }
        for (let y = 0, i = 0; y < h; y++) {
          for (let x = 0; x < w; x++, i++) {
            const near = Math.exp(-Math.max(0, shore[i]) / (34 * S));
            base[i] = 2.9 + near * 2 + noise(x / 150 / S, y / 120 / S, 8) * 1.7;
            if (!tall[i]) continue;
            const dx = (x < w - 1 ? tall[i + 1] : tall[i]) - (x ? tall[i - 1] : tall[i]);
            const dy = (y < h - 1 ? tall[i + w] : tall[i]) - (y ? tall[i - w] : tall[i]);
            const th = (BAYER[(y & 7) * 8 + (x & 7)] - 0.5) * 0.4;
            let l = 0.5 - (dx * SUN.x + dy * SUN.y) * 0.2 + noise(x / 11, y / 11, 1) * 0.1;
            const mossy = noise(x / 31, y / 31, 12) + tall[i] / (46 * S) - 0.35;
            if (mossy > 0) {
              l += noise(x / 2.6, y / 2.6, 2) * 0.32 + 0.1;
              solid[i] = MOSS0 + clamp(Math.round(l * 5 + th), 0, 5);
            } else solid[i] = STONE0 + clamp(Math.round(l * 5 + th), 0, 5);
          }
        }
        for (let j = 0; j < H; j++) {
          for (let i = 0; i < W; i++) {
            const x = clamp(i * 2 - 2, 0, w - 1);
            const y = clamp(j * 2 - 2, 0, h - 1);
            const rim = Math.min(i, j, W - 1 - i, H - 1 - j);
            keep[j * W + i] = solid[y * w + x] ? 0 : rim < 8 ? 0.9 + rim * 0.0125 : 1;
            const [sx, sy, sr] = place.sky;
            const far = Math.hypot((x / w - sx) * Math.min(1.6, w / h), y / h - sy) + noise(x / 70 / S, y / 50 / S, 21) * 0.12;
            const much = clamp((sr - far) / (sr * 0.55), 0, 1);
            openSky[j * W + i] = much * 2.4;
            reach[j * W + i] = clamp(1.05 + noise(x / 120 / S, y / 90 / S, 31) * 0.7 - 0.6 * much, 0.2, 1.1);
          }
        }
      }

      // ---- the maple overhead, which only shows in the mirror of the water ---------
      const mirror = new Uint8Array(px); // 0 sky, or the step of SKY for bark and leaves
      function maple(dot, x, y, r, turn) {
        const R = Math.ceil(r);
        for (let dy = -R; dy <= R; dy++) {
          for (let dx = -R; dx <= R; dx++) {
            for (let k = -3; k <= 3; k++) {
              const a = turn + k * 0.62;
              const long = r * [1, 0.92, 0.72, 0.42][Math.abs(k)];
              const u = (dx * Math.cos(a) + dy * Math.sin(a)) / long;
              const v = Math.abs(dy * Math.cos(a) - dx * Math.sin(a));
              if (u >= -0.05 && u <= 1 && v <= r * 0.2 * Math.min(1, (1 - u) * 1.7) + 0.2) {
                dot(Math.round(x) + dx, Math.round(y) + dy, k, v);
                break;
              }
            }
          }
        }
      }
      {
        const set = (x, y, c) => {
          if (x >= 0 && y >= 0 && x < w && y < h) mirror[y * w + x] = c;
        };
        const leaves = [];
        const twig = (x, y, angle, long, thick) => {
          const steps = Math.ceil(long / 2);
          let bend = 0;
          for (let i = 0; i < steps; i++) {
            bend = clamp(bend + (roll() - 0.5) * 0.09, -0.08, 0.08);
            angle += bend;
            x += Math.cos(angle) * 2;
            y += Math.sin(angle) * 2;
            const r = Math.max(0.6, thick * (1 - (i / steps) * 0.75));
            for (let dy = -Math.ceil(r); dy <= r; dy++) {
              for (let dx = -Math.ceil(r); dx <= r; dx++) if (dx * dx + dy * dy <= r * r) set(Math.round(x + dx), Math.round(y + dy), BARK);
            }
            if (thick > 0.9 && i > 4 && i % 9 === 4) {
              twig(x, y, angle + (i % 2 ? 1 : -1) * (0.5 + roll() * 0.5), long * (0.3 + roll() * 0.25), r * 0.55);
            }
            if (thick < 1.6 && roll() < 0.26) leaves.push([x, y, angle + (roll() - 0.5) * 2.4]);
          }
          leaves.push([x, y, angle]);
        };
        for (const [x, y, angle, long, thick] of place.limbs) twig(x * w, y * h, angle, long * S, thick * S);
        for (const [x, y, angle] of leaves) {
          const tone = roll() < 0.4 ? LEAF : LEAF + 1;
          const r = (6 + roll() * 4.5) * S;
          maple((a, b) => set(a, b, tone), x + Math.cos(angle) * r * 0.5, y + Math.sin(angle) * r * 0.5, r, angle);
        }
      }
      // Clouds, as a picture of 256 by 256 that repeats: how white the sky is, from 0 to 20.
      const clouds = new Uint8Array(65536);
      for (let y = 0, i = 0; y < 256; y++) {
        for (let x = 0; x < 256; x++, i++) {
          const [a, b] = [x / 256, y / 256]; // two copies faded into each other hide the seam
          const at = (u, v) => fbm(u * 3.2, v * 5, 40, 3);
          const n = lerp(lerp(at(a, b), at(a - 1, b), a), lerp(at(a, b - 1), at(a - 1, b - 1), a), b);
          clouds[i] = clamp(n * 5 + 0.35, 0, 1) * 20;
        }
      }

      // ---- lily pads and flowers -------------------------------------------------
      function sprite(size, dot) {
        const n = Math.ceil(size) * 2 + 1;
        const dots = new Uint16Array(n * n);
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) dots[y * n + x] = dot(x - (n >> 1), y - (n >> 1), x, y);
        return { n, dots };
      }
      const pads = place.pads.map(([x, y, r, notch], n) => {
        const R = r * S;
        const veins = r > 30 ? 17 : 13;
        const look = sprite(R + 2, (dx, dy, x, y) => {
          const d = Math.hypot(dx, dy);
          const angle = Math.atan2(dy, dx);
          const rim = R * (1 + 0.025 * Math.sin(angle * 3 + n) + 0.015 * Math.sin(angle * 7 + n * 2)) - d;
          const off = Math.abs(((angle - notch + TAU * 1.5) % TAU) - Math.PI);
          if (rim < 0 || (d > 2 && (off < 0.17 || off * d < 1))) return 0;
          const facing = (dx * SUN.x + dy * SUN.y) / R;
          const vein = (Math.abs(((((angle - notch) / TAU) * veins + veins * 4) % 1) - 0.5) / veins) * TAU * d;
          let l = 2.5 + facing * 0.9 + noise(dx / 9, dy / 9, n) * 0.5;
          if (vein < 0.55 && d < R * 0.88) l += 1;
          if (rim < 1.1) l = facing > 0.1 ? 5 : 1;
          if (d < 1.6) l = 5;
          return PAD0 + clamp(Math.round(l + (BAYER[(y & 7) * 8 + (x & 7)] - 0.5) * 0.4), 0, 5);
        });
        softSpot(dim, x * w - SUN.x * 17 * S, y * h - SUN.y * 17 * S, R, 1);
        return { x: x * w, y: y * h, r: R, look, n };
      });
      // A water lily: rings of pointed petals. `wide` from 0, a bud, to 1, fully open.
      const lily = (R, white, wide) => {
        const ink = white ? LILY0 : PINK0;
        const petals = [];
        for (const [ring, count, long, thick] of [[0, 9, 1, 0.3], [1, 8, 0.78, 0.27], [2, 7, 0.52, 0.22]]) {
          for (let k = 0; k < count; k++) {
            petals.push([((k + ring * 0.5) / count) * TAU + ring * 0.2, long * R * lerp(0.42, 1, wide), thick * R * lerp(0.7, 1, wide), ring]);
          }
        }
        return sprite(R + 1, (dx, dy) => {
          const d = Math.hypot(dx, dy) / R;
          if (d < 0.2 * wide) return STAMEN0 + (d < 0.1 ? 2 : (dx + dy) & 1);
          let c = 0;
          for (const [angle, long, thick, ring] of petals) {
            const ax = Math.cos(angle);
            const ay = Math.sin(angle);
            const u = (dx * ax + dy * ay) / long;
            const v = dy * ax - dx * ay;
            if (u < 0 || u > 1) continue;
            const half = thick * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.75)), 0.8);
            if (Math.abs(v) > half) continue;
            const lit = (v / half) * (ax * SUN.y - ay * SUN.x) + (ax * SUN.x + ay * SUN.y) * 0.5;
            const edge = half - Math.abs(v) < 0.8 && lit < 0;
            c = ink + clamp(Math.round(2.4 + ring * 0.4 + lit * 1.2 - (edge ? 1.4 : 0) - (u < 0.35 ? 0.8 : 0)), 0, 4);
          }
          return c;
        });
      };
      const flowers = place.flowers.map(([pad, x, y, r, white, late]) => ({
        pad: pads[pad], x: x * S, y: y * S, looks: [0, 0.33, 0.66, 1].map((o) => lily(r * S, white, o)), late, wide: late && !done ? 0 : 1,
      }));

      // ---- colours of this moment ------------------------------------------------
      // Three tables: as it is, in a ring of gold, and after the light was found.
      const tables = [0, 1, 2].map(() => new Uint32Array(SHELF * SKY.length));
      function fillTable(table, sun, gold) {
        for (let n = 0; n < SKY.length; n++) {
          const [c, much] = SKY_RGB[n];
          for (let i = 0; i < BASE.length; i++) {
            let out = 0;
            for (let part = 2; part >= 0; part--) {
              let v = lerp(BASE[i][part], c[part], much);
              v = lerp(v, SHADE[part], (1 - sun) * 0.3);
              v = lerp(v, GILD[part], gold * (0.1 + (v / 255) * 0.35)) * (1 + gold * 0.16);
              out = (out << 8) | clamp(v, 0, 255);
            }
            table[n * SHELF + i] = out | 0xff000000;
          }
        }
      }
      let table = tables[0];

      // ---- koi -------------------------------------------------------------------
      const floor = new Uint16Array(px); // the bottom, as numbers of colours
      const under = new Uint16Array(px); // the bottom and the koi
      const shade = new Float32Array(cells); // of the koi, on the bottom
      const newKoi = (name, x, y, heading, long, depth, n) => ({
        name, n, x, y, heading, long, depth, layer: depth, wide: long * (name === "lamp" ? 0.135 : 0.128),
        skin: paintSkin(KOI[name] || ["l"], n * 3), fin: FAMILIES.indexOf(FINS[name] || "fin"),
        angles: Float32Array.from({ length: BONES }, (_, i) => heading + Math.sin(i / 8 + n * 1.3) * 0.4 * (i / BONES)),
        px: new Float32Array(BONES), py: new Float32Array(BONES), nx: new Float32Array(BONES), ny: new Float32Array(BONES),
        beat: n * 1.7, power: 0.5, kick: n % 2 > 0, speed: long * 0.2, turn: 0, open: [0.6, 0.6], goalX: homeX, goalY: homeY, bored: n * 1.3,
      });
      const shoal = place.koi.map(([name, x, y, heading, long, depth], n) => newKoi(name, x * w, y * h, heading, long * S, depth, n));
      const [hideX, hideY] = [place.hide[0] * w, place.hide[1] * h];
      const old = done
        ? newKoi("lamp", w * 0.62, h * 0.36, 2.4, 124 * S, 0.22, 11)
        : newKoi("lamp", hideX + 34 * S, hideY + 26 * S, 0.9, 124 * S, 0.4, 11);
      const all = [...shoal, old];

      const SHOULDER = 5;
      const direction = (k, i) => {
        const u = i / (BONES - 1);
        return k.angles[i] + k.power * (0.04 + 0.6 * u * u) * Math.sin(k.beat - u * 4.6);
      };
      function pose(k) {
        const step = k.long / (BONES - 1);
        const { px, py, nx, ny } = k;
        px[SHOULDER] = k.x;
        py[SHOULDER] = k.y;
        for (let i = SHOULDER; i > 0; i--) {
          const a = direction(k, i);
          px[i - 1] = px[i] + Math.cos(a) * step;
          py[i - 1] = py[i] + Math.sin(a) * step;
        }
        for (let i = SHOULDER; i < BONES - 1; i++) {
          const a = direction(k, i + 1);
          px[i + 1] = px[i] - Math.cos(a) * step;
          py[i + 1] = py[i] - Math.sin(a) * step;
        }
        for (let i = 0; i < BONES; i++) {
          const a = i ? i - 1 : 0;
          const b = i < BONES - 1 ? i + 1 : i;
          const dx = px[a] - px[b];
          const dy = py[a] - py[b];
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          nx[i] = -dy / d;
          ny[i] = dx / d;
        }
      }

      // One triangle, with two numbers u and v that run across it. paint(at, x, y, u, v)
      // colours a pixel. Neighbouring triangles share their edges without a gap.
      let left = 0;
      let right = 0;
      function edge(c, ax, ay, bx, by) {
        if (ay > by ? c < by || c >= ay : c < ay || c >= by) return;
        const x = ay > by ? bx + ((c - by) / (ay - by)) * (ax - bx) : ax + ((c - ay) / (by - ay)) * (bx - ax);
        if (x < left) left = x;
        if (x > right) right = x;
      }
      function triangle(x0, y0, u0, v0, x1, y1, u1, v1, x2, y2, u2, v2, paint) {
        const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        if (Math.abs(area) < 0.01) return;
        const ux = ((u1 - u0) * (y2 - y0) - (u2 - u0) * (y1 - y0)) / area;
        const uy = ((u2 - u0) * (x1 - x0) - (u1 - u0) * (x2 - x0)) / area;
        const vx = ((v1 - v0) * (y2 - y0) - (v2 - v0) * (y1 - y0)) / area;
        const vy = ((v2 - v0) * (x1 - x0) - (v1 - v0) * (x2 - x0)) / area;
        const top = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5));
        const bottom = Math.min(h - 1, Math.ceil(Math.max(y0, y1, y2) - 0.5) - 1);
        for (let y = top; y <= bottom; y++) {
          const c = y + 0.5;
          left = 1e9;
          right = -1e9;
          edge(c, x0, y0, x1, y1);
          edge(c, x1, y1, x2, y2);
          edge(c, x2, y2, x0, y0);
          const from = Math.max(0, Math.ceil(left - 0.5));
          const to = Math.min(w, Math.ceil(right - 0.5));
          let u = u0 + (from + 0.5 - x0) * ux + (c - y0) * uy;
          let v = v0 + (from + 0.5 - x0) * vx + (c - y0) * vy;
          for (let x = from, i = y * w + from; x < to; x++, i++, u += ux, v += vx) paint(i, x, y, u, v);
        }
      }

      let ink = 0; // where the colours of the koi being painted start, for its depth
      let finInk = 0;
      let skin = null;
      let side = 0; // 1 when its left is the sunny side, -1 when its right is
      let girth = 1;
      const paintBody = (i, x, y, u, v) => {
        const a = v < 0 ? -v : v;
        const s = skin[Math.min(WIDE - 1, ((v + 1) * 0.5 * WIDE) | 0) * LONG + Math.min(LONG - 1, (u * LONG) | 0)];
        const lit = v * side;
        let tone = 2;
        if ((1 - a) * girth < 0.9) tone = lit > 0.3 ? 1 : 0;
        else if (lit < -0.42) tone = 1;
        else if (lit > 0.2 && lit < 0.55) tone = 3;
        if (tone === 2 && light[((y >> 1) + 1) * W + (x >> 1) + 1] > 1.7) tone = 3;
        under[i] = ink + (s & 60) + (s & 1 && tone > 0 ? tone - 1 : tone);
      };
      const paintFin = (i, x, y, u, v) => {
        const ray = (u * 9) % 1;
        under[i] = finInk + (u < 0.12 || v > 0.94 ? 2 : ray < 0.4 ? 1 : 0);
      };
      const paintOver = (i) => { // the shadow of a koi on another one below it
        const c = under[i];
        if (c >= FISH0 && c < FISH1 && ((c - FISH0) & 3) > 0) under[i] = c - 1;
      };

      function fan(x, y, angle, spread, long, shape, flip) {
        const n = shape.length - 1;
        for (let k = 0; k < n; k++) {
          const a = angle + spread * (k / n - 0.5) * flip;
          const b = angle + spread * ((k + 1) / n - 0.5) * flip;
          const [r, q] = [long * shape[k], long * shape[k + 1]];
          triangle(x, y, (k + 0.5) / n, 0, x + Math.cos(a) * r, y + Math.sin(a) * r, k / n, 1,
            x + Math.cos(b) * q, y + Math.sin(b) * q, (k + 1) / n, 1, paintFin);
        }
      }
      function body(k, dx, dy, paint) {
        const { px, py, nx, ny } = k;
        for (let i = 0; i < BONES - 1; i++) {
          const a = GIRTH[i] * k.wide;
          const b = GIRTH[i + 1] * k.wide;
          const u = i / (BONES - 1);
          const u2 = (i + 1) / (BONES - 1);
          girth = (a + b) / 2;
          side = nx[i] * SUN.x + ny[i] * SUN.y;
          const ax = px[i] + dx, ay = py[i] + dy, bx = px[i + 1] + dx, by = py[i + 1] + dy;
          const lx = ax + nx[i] * a, ly = ay + ny[i] * a, rx = ax - nx[i] * a, ry = ay - ny[i] * a;
          const mx = bx + nx[i + 1] * b, my = by + ny[i + 1] * b, sx = bx - nx[i + 1] * b, sy = by - ny[i + 1] * b;
          triangle(lx, ly, u, 1, mx, my, u2, 1, rx, ry, u, -1, paint);
          triangle(mx, my, u2, 1, sx, sy, u2, -1, rx, ry, u, -1, paint);
        }
      }
      const spot = (k, u, v, colour) => {
        const at = u * (BONES - 1);
        const i = Math.min(BONES - 2, at | 0);
        const f = at - i;
        const g = lerp(GIRTH[i], GIRTH[i + 1], f) * k.wide * v;
        const x = Math.floor(lerp(k.px[i], k.px[i + 1], f) + k.nx[i] * g);
        const y = Math.floor(lerp(k.py[i], k.py[i + 1], f) + k.ny[i] * g);
        if (x >= 0 && y >= 0 && x < w && y < h) under[y * w + x] = colour;
      };
      function drawKoi(k) {
        ink = FISH0 + Math.min(DEPTHS - 1, Math.floor(k.depth * DEPTHS)) * FAMILY * 4;
        finInk = ink + k.fin * 4;
        skin = k.skin;
        const { px, py, nx, ny } = k;
        body(k, -SUN.x * 6 * S, -SUN.y * 6 * S, paintOver);
        for (let n = 0; n < 4; n++) { // two pairs of fins, under the body
          const bone = n < 2 ? 5 : 12;
          const s = n & 1 ? -1 : 1;
          const open = k.open[n & 1];
          const g = GIRTH[bone] * k.wide * 0.8 * s;
          const back = Math.atan2(py[bone + 1] - py[bone], px[bone + 1] - px[bone]);
          fan(px[bone] + nx[bone] * g, py[bone] + ny[bone] * g, back - s * (n < 2 ? 0.4 + open * 0.85 : 0.35 + open * 0.3),
            (n < 2 ? 0.7 : 0.6) + open * 0.45, k.long * (n < 2 ? 0.21 : 0.11), SIDE_FIN, s);
        }
        const e = BONES - 1;
        const tail = Math.atan2(py[e] - py[e - 1], px[e] - px[e - 1]) + k.power * 0.5 * Math.sin(k.beat - 5.6);
        fan(px[e - 1], py[e - 1], tail, 0.95 + 0.25 * Math.sin(k.beat - 5), k.long * 0.28, TAIL, 1);
        body(k, 0, 0, paintBody);
        // The fin along the back, which leans over in a turn, and the eyes.
        const lean = clamp(k.turn * 0.16 + k.power * 0.1 * Math.sin(k.beat - 2.6), -0.22, 0.22);
        for (let u = 0.34; u < 0.68; u += 0.5 / k.long) {
          spot(k, u, lean * Math.sin(((u - 0.34) / 0.34) * 2.6), finInk + (u < 0.4 ? 2 : 1));
        }
        for (let u = 0.085; u < (k.long > 60 ? 0.11 : 0.09); u += 0.015) {
          spot(k, u, 0.84, ink + 2 * 4);
          spot(k, u, -0.84, ink + 2 * 4);
        }
      }
      function shadowOf(k) {
        const off = (1 - k.depth) * 20 * S + 3;
        for (let i = 1; i < BONES; i += 2) softSpot(shade, k.px[i] - SUN.x * off, k.py[i] - SUN.y * off, GIRTH[i] * k.wide, 0.8);
      }

      // ---- how they swim ------------------------------------------------------------
      let calm = 0; // how still the water is, from 0 to 1
      let won = done ? 1e3 : -1; // seconds since the old one touched the pointer
      let touchX = homeX;
      let touchY = homeY;
      const wrap = (a) => a - TAU * Math.round(a / TAU);
      // The way to go to swim around x, y at a distance r.
      const around = (k, x, y, r, spin) => {
        const far = Math.hypot(k.x - x, k.y - y);
        return Math.atan2(k.y - y, k.x - x) + spin * (Math.PI / 2 + Math.atan(((far - r) / r) * 1.8));
      };
      function swim(k, want, hurry, dt) {
        // Away from the stones and from others at the same depth.
        let [ax, ay] = [Math.cos(want), Math.sin(want)];
        const [nose, noseY] = [k.x + Math.cos(k.heading) * k.long * 0.35, k.y + Math.sin(k.heading) * k.long * 0.35];
        for (const s of stones) {
          const d = inStone(s, nose, noseY);
          if (d < 1.5) {
            const far = Math.hypot(nose - s.x, noseY - s.y) || 1;
            ax += ((nose - s.x) / far) * (1.5 - d) * 4;
            ay += ((noseY - s.y) / far) * (1.5 - d) * 4;
          }
        }
        for (const o of all) {
          if (o === k || Math.abs(o.depth - k.depth) > 0.16) continue;
          const [dx, dy] = [k.x - o.x, k.y - o.y];
          const near = 1 - Math.hypot(dx, dy) / ((k.long + o.long) * 0.36);
          if (near <= 0) continue;
          const d = Math.hypot(dx, dy) || 1;
          ax += (dx / d) * near * 1.4;
          ay += (dy / d) * near * 1.4;
        }
        const sharp = lerp(0.55, 2.1, hurry) * Math.sqrt(90 / k.long);
        const turn = clamp(wrap(Math.atan2(ay, ax) - k.heading) * 1.5, -sharp, sharp);
        k.turn += (turn - k.turn) * (1 - Math.exp(-dt * lerp(2.2, 6, hurry)));
        k.heading += k.turn * dt;

        // A few strokes of the tail, then a glide.
        const cruise = k.long * lerp(0.24, 1.15, hurry) * lerp(1, 0.55, calm) * pace;
        if (k.speed < cruise * 0.72) k.kick = true;
        if (k.speed > cruise * 1.3) k.kick = false;
        const power = k.kick ? lerp(0.85, 1.25, hurry) : 0.14 + Math.abs(k.turn) * 0.2;
        k.power += (power - k.power) * (1 - Math.exp(-dt * (k.kick ? 4 : 2)));
        k.speed += ((k.kick ? cruise * k.power * 1.7 : 0) - k.speed * 0.5) * dt;
        k.beat += dt * TAU * (0.45 + (k.speed / k.long) * 1.5 + k.power * 0.35);
        k.x += Math.cos(k.heading) * k.speed * dt;
        k.y += Math.sin(k.heading) * k.speed * dt;
        const pull = 1 - Math.exp(-dt * ((k.speed / k.long) * BONES + 0.4));
        k.angles[0] = k.heading;
        for (let i = 1; i < BONES; i++) k.angles[i] += (k.angles[i - 1] - k.angles[i]) * pull;

        // The fins at its sides fold for a stroke, open for a glide, and brake on the inside of a turn.
        for (let n = 0; n < 2; n++) {
          const inside = Math.max(0, k.turn * (n ? -1 : 1));
          const open = (k.kick ? 0.15 : 0.75) + inside * 0.7 + 0.18 * Math.sin(k.beat * 0.45 + n * 2.4);
          k.open[n] += (open - k.open[n]) * (1 - Math.exp(-dt * 2.5));
        }
      }

      const food = []; // { x, y, age }, eaten or gone after a while
      const mouse = { on: 0, x: homeX, y: homeY, restX: 0, restY: 0, moved: 0, rest: 0 };
      function think(k, dt) {
        let hurry = 0;
        let want = 0;
        let layer = k.layer;
        let best = null;
        let near = 1e9;
        for (const f of food) {
          const d = Math.hypot(f.x - k.px[0], f.y - k.py[0]);
          if (d < near) [near, best] = [d, f];
        }
        if (won >= 0 && won < CIRCLE) {
          const slot = around(k, touchX, touchY, (62 + (k.n % 3) * 17) * S, 1);
          want = slot;
          hurry = clamp(1 - won / 3) * 0.25;
        } else if (best && best.age > 0.35 + k.n * 0.12 && near < 260 * S) {
          want = Math.atan2(best.y - k.py[0], best.x - k.px[0]);
          hurry = clamp(near / (60 * S), 0.25, 0.9);
          layer = 0.04 + k.layer * 0.3;
          if (near < 5 + 3 * S) {
            food.splice(food.indexOf(best), 1);
            drop(best.x, best.y, 1.8, 1.1);
            k.speed *= 0.5;
          }
        } else if (mouse.on > 0.05 + k.n * 0.07) {
          // Curious: they gather in a slow whirl, and make room when the water grows calm.
          want = around(k, mouse.x, mouse.y, lerp(30 + (k.n % 4) * 14, 74 + (k.n % 4) * 18, calm) * S, 1);
          hurry = clamp((Math.hypot(k.x - mouse.x, k.y - mouse.y) - 130 * S) / 300) * (1 - calm);
        } else {
          k.bored -= dt;
          if (k.bored < 0 || Math.hypot(k.goalX - k.x, k.goalY - k.y) < 26 * S) {
            // Somewhere new, of a few places the one that is most straight ahead.
            let straight = 9;
            for (let n = 0; n < 4; n++) {
              const [a, r] = [roll() * TAU, Math.sqrt(roll())];
              const x = homeX + Math.cos(a) * r * place.home[2] * w;
              const y = homeY + Math.sin(a) * r * place.home[3] * h;
              const off = Math.abs(wrap(Math.atan2(y - k.y, x - k.x) - k.heading));
              if (off < straight) [straight, k.goalX, k.goalY] = [off, x, y];
            }
            k.bored = 7 + roll() * 6;
            if (roll() < 0.12) k.speed += k.long * 0.7 * pace; // a sudden small burst
          }
          want = Math.atan2(k.goalY - k.y, k.goalX - k.x);
        }
        k.depth += clamp(layer - k.depth, -0.5 * dt, 0.18 * dt);
        swim(k, want, hurry, dt);
      }

      // ---- the old golden one ----------------------------------------------------------
      // It circles in the shade of the largest leaf. Stillness makes the water calm, calm water
      // makes it trust, and with trust its circles move out to the pointer and grow narrow.
      let trust = 0;
      let shy = 0; // seconds until it dares to come out again
      let fed = 0; // seconds for which it remembers that there was food
      function watch(pointer, dt) {
        mouse.moved = 0;
        if (pointer) {
          if (mouse.on < 0.02) [mouse.restX, mouse.restY] = [pointer.x, pointer.y];
          // The resting place is dragged along by the pointer, so a trembling hand is still a still one.
          const dx = pointer.x - mouse.restX;
          const dy = pointer.y - mouse.restY;
          const far = Math.hypot(dx, dy);
          if (far > TREMBLE) {
            mouse.moved = far - TREMBLE;
            mouse.restX += (dx / far) * mouse.moved;
            mouse.restY += (dy / far) * mouse.moved;
          }
          mouse.x = pointer.x;
          mouse.y = pointer.y;
          mouse.rest = mouse.moved ? 0 : mouse.rest + dt;
          const speed = Math.hypot(pointer.dx, pointer.dy);
          if (mouse.moved) drop(pointer.x, pointer.y, 1.7, clamp(speed / 14, 0.05, 0.5));
        } else mouse.rest = 0;
        mouse.on = clamp(mouse.on + (pointer ? dt / 2 : -dt / 3));
        if (done || won >= 0) return;
        const still = pointer && mouse.rest > 0.4;
        calm = clamp(calm + (still ? dt / CALM : pointer ? 0 : -dt / 14) - (mouse.moved / S) * 0.004);
        trust = clamp(trust + (still && calm > 0.2 ? (dt / TRUST) * (0.5 + calm * 0.8) : pointer ? 0 : -dt / 40) - (mouse.moved / S) * 0.0014,
          0, fed > 0 ? 1 : 0.42);
        fed -= dt;
        shy = mouse.moved > 2.5 * S ? 2.5 : shy - dt;
      }
      function thinkOld(dt) {
        const k = old;
        if (won >= 0) {
          if (won < CIRCLE) {
            k.depth += (0.12 - k.depth) * dt;
            swim(k, around(k, touchX, touchY, 70 * S, 1), 0, dt);
          } else think(k, dt);
          return;
        }
        const out = shy > 0 ? 0 : smooth(0.16, 0.75, trust);
        const x = lerp(hideX, mouse.x, out);
        const y = lerp(hideY, mouse.y, out);
        const r = lerp(36 + trust * 60, 74, out) * lerp(1, 0.35, smooth(0.75, 1, trust)) * S;
        let want = around(k, x, y, r, 1);
        const nose = Math.hypot(k.px[0] - mouse.x, k.py[0] - mouse.y);
        if (trust >= 1 && shy <= 0) want = Math.atan2(mouse.y - k.py[0], mouse.x - k.px[0]);
        k.depth += (lerp(0.42, 0.1, out) - k.depth) * dt * 0.6;
        const away = Math.hypot(k.x - hideX, k.y - hideY) / (90 * S);
        swim(k, want, shy > 0 ? clamp(away - 1, 0, 0.8) : 0.12 * out, dt);
        if (trust >= 1 && mouse.on > 0 && nose < 14 * S) {
          won = 0;
          touchX = lerp(mouse.x, homeX, 0.35);
          touchY = lerp(mouse.y, homeY, 0.35);
          speck.x = k.px[4];
          speck.y = k.py[4];
          drop(mouse.x, mouse.y, 4, 2.2);
        }
      }

      // ---- the lost light, inside the old one ----------------------------------------------
      const speck = { x: 0, y: 0, told: done };
      function drawSpeck(t) {
        if (speck.told) return;
        if (won < 0) {
          speck.x = old.px[6];
          speck.y = old.py[6];
        } else {
          speck.x += (touchX - speck.x) * 0.02;
          speck.y += (touchY - speck.y) * 0.02;
        }
        const size = (won < 0 ? 5.5 : 9) * (1 + 0.16 * Math.sin(t * 1.7));
        const [cx, cy] = [Math.round(speck.x), Math.round(speck.y)];
        for (let y = -11; y <= 11; y++) {
          for (let x = -11; x <= 11; x++) {
            const d = Math.hypot(x, y);
            if (d > size || cx + x < 0 || cx + x >= w || cy + y < 0 || cy + y >= h) continue;
            const i = (cy + y) * w + cx + x;
            if (d < 1.5) pic.data[i] = CORE;
            else if ((1 - d / size) * 1.1 > BAYER[((cy + y) & 7) * 8 + ((cx + x) & 7)]) pic.data[i] = HALO;
          }
        }
      }
      // ---- painting ----------------------------------------------------------------
      let sun = 1;
      function paintFloor(half) {
        const from = half ? h >> 1 : 0;
        const to = half ? h : h >> 1;
        const j0 = from >> 1;
        const j1 = Math.min(H, (to >> 1) + 3);
        for (let k = j0 * W; k < j1 * W; k++) {
          const dark = shade[k] > dim[k] ? shade[k] : dim[k];
          const l = light[k] - 1;
          blur[k] = (l < 0 ? l * 0.8 : l > 2.2 ? 3.1 : l * 1.4) * reach[k] * (1 - dark * 0.85) * (0.4 + 0.6 * sun) - dark * 1.7 * sun;
        }
        for (let y = from, i = from * w; y < to; y++) {
          const r1 = ((y >> 1) + 1) * W;
          const r2 = y & 1 ? r1 + W : r1 - W;
          const row = (y & 7) * 8;
          for (let x = 0; x < w; x++, i++) {
            const c = (x >> 1) + 1;
            const o = x & 1 ? c + 1 : c - 1;
            const v = (blur[r1 + c] * 9 + (blur[r1 + o] + blur[r2 + c]) * 3 + blur[r2 + o]) / 16;
            const tone = (base[i] + v + (BAYER[row + (x & 7)] - 0.5) * DITHER + 0.5) | 0;
            floor[i] = SAND0 + (tone < 0 ? 0 : tone > 9 ? 9 : tone);
          }
        }
      }
      // The old one is a lamp: the bottom around it turns warm.
      function warmFloor() {
        const r = (won >= 0 ? 58 : 34 + trust * 22) * S;
        for (let n = 3; n < BONES; n += 7) {
          const [cx, cy] = [old.px[n], old.py[n]];
          for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(h - 1, cy + r); y++) {
            for (let x = Math.max(0, Math.ceil(cx - r)); x <= Math.min(w - 1, cx + r); x++) {
              const i = y * w + x;
              const c = under[i];
              if (c >= WARM0) continue;
              const d = ((x - cx) * (x - cx) + (y - cy) * (y - cy)) / (r * r);
              if (1 - d > BAYER[(y & 7) * 8 + (x & 7)] * 0.8 + 0.15) under[i] = c + WARM0 - SAND0;
            }
          }
        }
      }

      const glass = new Float32Array(cells); // how much sky each cell mirrors now
      function spreadGlass() {
        // Around a still pointer the water turns into a mirror. Straight below you still see in.
        const R = calm * Math.hypot(w, h) * 0.8;
        for (let j = 1, k = W; j < H; j++) {
          for (let i = 0; i < W; i++, k++) {
            let v = openSky[k];
            if (calm > 0) {
              const dx = i * 2 - 2 - mouse.x;
              const dy = j * 2 - 2 - mouse.y;
              const d = Math.sqrt(dx * dx + dy * dy);
              const g = Math.min(2.1, Math.min((R - d) / 26, (d - 14) / 40));
              if (g > v) v = g;
            }
            glass[k] = v;
          }
        }
      }
      function paintSurface(t) {
        const out = pic.data;
        const drift = Math.floor(t * 2.2 * pace);
        const rowEnd = w - 1;
        for (let j = 1; j < H - 1; j++) {
          for (let i = 1; i < W - 1; i++) {
            const k = j * W + i;
            const x0 = i * 2 - 2;
            const y0 = j * 2 - 2;
            const gx = now[k + 1] - now[k - 1];
            const gy = now[k + W] - now[k - W];
            const sx = swellX[k];
            const sy = swellY[k];
            const rough = gx > 0.006 || gx < -0.006 || gy > 0.006 || gy < -0.006;
            const sky = glass[k];
            let T = table;
            if (won >= 0 && won < 8) T = tables[goldAt(x0, y0)];
            for (let n = 0; n < 4; n++) {
              const x = x0 + (n & 1);
              const y = y0 + (n >> 1);
              if (x >= w || y >= h) continue;
              const p = y * w + x;
              if (solid[p]) {
                out[p] = T[SHELF + solid[p]];
                continue;
              }
              let ax = gx;
              let ay = gy;
              if (rough) { // between the cells, so that the rings are fine lines
                const o = n & 1 ? k + 1 : k - 1;
                const q = n > 1 ? W : -W;
                ax = (gx * 9 + (now[o + 1] - now[o - 1] + now[k + q + 1] - now[k + q - 1]) * 3 + now[o + q + 1] - now[o + q - 1]) / 16;
                ay = (gy * 9 + (now[o + W] - now[o - W] + now[k + q + W] - now[k + q - W]) * 3 + now[o + q + W] - now[o + q - W]) / 16;
              }
              let u = (x + ax * BEND + sx * 4 + 0.5) | 0;
              let v = (y + ay * BEND + sy * 4 + 0.5) | 0;
              u = u < 0 ? 0 : u > rowEnd ? rowEnd : u;
              v = v < 0 ? 0 : v >= h ? h - 1 : v;
              const c = under[v * w + u];
              const th = BAYER[(y & 7) * 8 + (x & 7)] - 0.5;
              let leaf = 0;
              let step = 1.5 + (ax * SUN.x + ay * SUN.y) * GLINT + th * DITHER;
              if (sky > 0.2 && c < LAMP0) {
                let mx = (x + ax * 40 + sx * 16) | 0;
                let my = (y + ay * 40 + sy * 16) | 0;
                mx = mx < 0 ? 0 : mx > rowEnd ? rowEnd : mx;
                my = my < 0 ? 0 : my >= h ? h - 1 : my;
                const m = mirror[my * w + mx];
                if (m) {
                  if (sky + th > 0.8) leaf = m;
                } else step += sky * (0.62 + clouds[((my & 255) << 8) | ((mx + drift) & 255)] * 0.045);
              }
              step = leaf || (step < 0 ? 0 : step > 5 ? 5 : step | 0);
              out[p] = T[step * SHELF + c];
            }
          }
        }
      }
      // Which table colours the water when the rings of gold run over it.
      let reachAll = 1; // pixels from the touch to the farthest corner
      function goldAt(x, y) {
        const behind = (won / 4.6) * reachAll - Math.hypot(x - mouse.goldX, y - mouse.goldY) + (BAYER[((y >> 1) & 7) * 8 + ((x >> 1) & 7)] - 0.5) * 6;
        if (behind < 0) return 0;
        return behind < 20 || (behind > 44 && behind < 56) || (behind > 82 && behind < 89) ? 1 : 2;
      }
      function put(look, x, y, shadow) {
        const { n, dots } = look;
        const x0 = Math.round(x) - (n >> 1);
        const y0 = Math.round(y) - (n >> 1);
        for (let j = Math.max(0, -y0); j < n && y0 + j < h; j++) {
          for (let i = Math.max(0, -x0); i < n && x0 + i < w; i++) {
            const c = dots[j * n + i];
            if (!c) continue;
            const p = (y0 + j) * w + x0 + i;
            pic.data[p] = shadow ? table[under[p]] : table[SHELF + c];
          }
        }
      }

      fillTable(tables[0], 1, 0);
      fillTable(tables[1], 1, 1);
      fillTable(tables[2], 1, 0.22);
      if (done) table = tables[2];
      drop(w * 0.7, h * 0.4, 3, 1.2);
      for (let i = 0; i < 50; i++) stepWater(WAVE_LIFE);
      drop(w * 0.36, h * 0.6, 3, 1);
      for (let i = 0; i < 30; i++) stepWater(WAVE_LIFE);
      throwLight(0, 0, 1);
      throwLight(1, 0, 1);
      for (const k of all) {
        pose(k);
        shadowOf(k);
      }
      paintFloor(0);
      paintFloor(1);
      let clock = 0;
      let half = 0;

      return {
        frame(t, dt, pointer) {
          watch(pointer, dt);
          if (won >= 0) {
            if (won === 0) {
              mouse.goldX = mouse.x;
              mouse.goldY = mouse.y;
              reachAll = Math.hypot(Math.max(mouse.x, w - mouse.x), Math.max(mouse.y, h - mouse.y)) + 90;
            }
            won += dt;
            if (won > 0.5 && won < 6) calm = Math.max(0, calm - dt * 0.3);
            if (won > 8) table = tables[2];
            if (won > 5 && !speck.told) {
              speck.told = true;
              found(speck.x, speck.y);
            }
          }
          clock += dt;
          for (; clock >= 1 / 60; clock -= 1 / 60) stepWater(lerp(WAVE_LIFE, 0.97, won < 0 ? calm : 0));
          for (const k of shoal) think(k, dt);
          thinkOld(dt);
          for (const k of all) pose(k);
          if (!half) {
            shade.fill(0);
            for (const k of all) shadowOf(k);
          }
          throwLight(half, t, lerp(1, 0.2, calm));
          paintFloor(half);
          half = 1 - half;
          under.set(floor);
          warmFloor();
          all.sort((a, b) => b.depth - a.depth);
          for (const k of all) drawKoi(k);
          spreadGlass();
          paintSurface(t);
          if (won < 0) drawSpeck(t);
          for (const p of pads) {
            const x = p.x + 1.3 * Math.sin(t * 0.21 + p.n * 2);
            const y = p.y + 1.3 * Math.sin(t * 0.17 + p.n * 3);
            put(p.look, x - 1.5, y + 2, true);
            put(p.look, x, y);
          }
          for (const f of flowers) {
            if (f.late && won > 1) f.wide = Math.min(1, f.wide + dt * 0.4);
            put(f.looks[Math.round(f.wide * 3)], f.pad.x + f.x, f.pad.y + f.y);
          }
          for (let n = food.length - 1; n >= 0; n--) {
            const f = food[n];
            f.age += dt;
            if (f.age > 25) food.splice(n, 1);
            else if (f.age > 0) pic.set(f.x, f.y, table[SHELF + STAMEN0 + (n % 3)]);
          }
          if (won >= 0) drawSpeck(t);
          pic.show();
        },
        press(x, y) {
          fed = 60;
          for (let n = 0; n < 9 && food.length < 40; n++) {
            const [a, r] = [roll() * TAU, Math.sqrt(roll()) * 24 * S];
            const fx = clamp(x + Math.cos(a) * r, 4, w - 5);
            const fy = clamp(y + Math.sin(a) * r, 4, h - 5);
            if (!keep[cell(fx, fy)]) continue;
            food.push({ x: fx, y: fy, age: 0 });
            drop(fx, fy, 1.2, 0.7);
          }
        },
      };
    },
  });
})();
