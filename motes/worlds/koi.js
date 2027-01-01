// A pond seen from straight above on a bright morning. The water is a real height field at half
// size: it carries the rings, bends what is below, and throws the net of light on the bottom.
// Koi with hand-drawn skins swim through it on flexible spines.
//
// The puzzle: open all the lotuses. A tap on a leaf flips its own flower and those of every leaf
// it is joined to by a stem. An open flower calls a koi, which swims around it.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, fbm, hex, mix, BAYER, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const SUN = { x: 0.62, y: -0.78 }; // where the light comes from, on the picture: upper right
  const WAVE_SPEED = 0.2; // of the rings, up to 0.5
  const WAVE_LIFE = 0.991; // how much of a ring is left after 1/60 second
  const BEND = 26; // how far a ring moves what is below it, in pixels
  const GLINT = 13; // how strongly a ring mirrors the sky on one side and the dark on the other
  const NET = 25; // how strongly the swell gathers the light on the bottom
  const RING_LIGHT = 9; // and how strongly the rings do
  const DITHER = 0.5; // 0: hard steps between colours, 1: fully mixed
  const SKY_DITHER = 0.3; // the same for the mirrored clouds
  const RARE = 27; // seconds between small events
  const REACH = 6; // pixels around a leaf where it still feels a finger
  const TRAVEL = 0.2; // seconds a tap needs to run along a stem
  const CHEER = 1.1; // seconds of joy after a round
  const GLIDE = 1.3; // and for the leaves to drift to their next places
  const CIRCLE = 17; // seconds that all of them swim in one circle when it is won
  const AFTER = 0.1; // how much gold stays in the light for good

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
  const STEM = ["#3c2028", "#8a4636", "#cf8a58", "#8a5a1c", "#f5d391", "#fffae6"]; // edge, middle, light; and lit

  // What the mirror of the water does to a colour below it: how much of which other colour comes
  // over it. 0 is the dark side of a wave, 1 plain, then more and more sky, then the maple.
  const SKY = [
    ["#062a35", 0.34], ["#000000", 0], ["#8fd0c4", 0.26], ["#b4e0d6", 0.5], ["#d9efe4", 0.74], ["#fdf9e6", 0.93],
    ["#1b2b38", 0.78], ["#7d2436", 0.74], ["#b8433a", 0.74],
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
  const LAMP0 = add(LAMP); // the sky never covers this one and what follows: they shine through
  const [PAD0, PINK0, LILY0, STAMEN0, STONE0, MOSS0, RED0, STEM0] = [PAD, PINK, LILY, STAMEN, STONE, MOSS, RED, STEM].map(add);
  const GOLD = STEM0 + 4;
  const BASE = names.map((c) => (typeof c === "string" ? hex(c) : c));
  const SKY_RGB = SKY.map(([c, much]) => [hex(c), much]);
  const DOTS = {
    r: RED0, o: RED0 + 2, n: STONE0, w: LILY0 + 2, d: MOSS0 + 1, g: MOSS0 + 3, l: MOSS0 + 5, y: STAMEN0 + 1,
  };
  const SHELF = 512; // the look-up tables have one shelf of this many colours for each step of SKY
  const SHADE = hex("#1b4a5c"); // what everything leans to under a cloud
  // and what it turns to when the light is found, from the darkest to the brightest colour
  const GILD = ["#4a2c10", "#b8691c", "#f6ad32", "#ffe07a", "#fff8d8"].map(hex);
  const ink = (c) => (0xff000000 | (hex(c)[2] << 16) | (hex(c)[1] << 8) | hex(c)[0]) >>> 0;
  const [CORE, HALO, GREY, PALE] = ["#fffae6", "#f5d391", "#6b8294", "#cfe6da"].map(ink);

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
  // Visitors, facing right: only one half, from the middle line outwards.
  const DRAGONFLY = [
    "rorororororroonn", "..........oooon.", ".........ww.ww..", ".........ww.ww..", "........www.ww..",
    "........ww..ww..", "........ww..www.", ".......www...ww.", ".......ww....w..",
  ];
  const FROG = ["...ggllllggg.", "...gglllggg..", "....gglgggy..", "..ddgggd.g...", ".dggdgg.gg...", "..dgg........"];
  const LEAP = [".....glllllgg", ".....gllllgg.", "....ggggggy..", ".ddggg..gg...", "gg.......g...", "..........g.."];
  // Who swims here and how long they are. Each belongs to the leaf with its number.
  const SHOAL = [
    ["kohaku", 96], ["showa", 90], ["tancho", 68], ["sanke", 62], ["asagi", 74], ["hariwake", 66], ["utsuri", 72], ["beni", 46],
  ];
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
    const patches = rows.map((row) => Array.from(row, (c) => FAMILIES.indexOf(LETTERS[c])));
    const weight = new Float32Array(FAMILY);
    for (let y = 0; y < WIDE; y++) {
      const v0 = ((y + 0.5) / WIDE) * 2 - 1;
      for (let x = 0; x < LONG; x++) {
        const u = ((x + 0.5) / LONG) * m - 0.5 + 0.35 * Math.sin(y / 3.1 + seed) + 0.25 * Math.sin(x / 5.3 + y / 4.1);
        const v = ((y + 0.5) / WIDE) * n - 0.5 + 0.3 * Math.sin(x / 6.7 + seed * 2);
        const i = Math.floor(u);
        const j = Math.floor(v);
        weight.fill(0);
        for (let k = 0; k < 4; k++) {
          const a = k & 1;
          const b = k >> 1;
          weight[patches[clamp(j + b, 0, n - 1)][clamp(i + a, 0, m - 1)]] += (a ? u - i : 1 - u + i) * (b ? v - j : 1 - v + j);
        }
        let best = 0;
        for (let c = 1; c < FAMILY; c++) if (weight[c] > weight[best]) best = c;
        const gill = Math.abs(x / LONG - 0.2 + 0.05 * v0 * v0) < 0.006 && Math.abs(v0) > 0.3;
        const row = Math.floor(y / 6);
        const scale = old && x > LONG * 0.22 && x < LONG * 0.94 && (x + (row & 1) * 4 + Math.abs((y % 6) - 2.5) * 0.9) % 8 < 1.6;
        skin[y * LONG + x] = best * 4 + (gill || scale ? 1 : 0);
      }
    }
    return skin;
  }

  // Rounded cells of about `size` pixels: cushions of moss, or pebbles. Leaves in `lump` how far
  // to the right and down of its middle this place is, and how deep inside.
  const lump = { x: 0, y: 0, inside: 0, tint: 0 };
  function lumpAt(x, y, size) {
    const u = x / size;
    const v = y / size;
    let first = 9;
    let second = 9;
    for (let j = Math.floor(v) - 1; j <= v + 1; j++) {
      for (let i = Math.floor(u) - 1; i <= u + 1; i++) {
        const a = Math.sin(i * 127.1 + j * 311.7) * 43758.5;
        const b = a * 7.13;
        const dx = u - i - 0.15 - (a - Math.floor(a)) * 0.7;
        const dy = v - j - 0.15 - (b - Math.floor(b)) * 0.7;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < first) {
          second = first;
          first = d;
          lump.x = dx;
          lump.y = dy;
          lump.tint = b * 3 - Math.floor(b * 3);
        } else if (d < second) second = d;
      }
    }
    lump.inside = (second - first) * size;
  }

  // A picture of a slow function, worked out only at every `step`th pixel and smooth in between.
  function coarse(w, h, step, value) {
    const out = new Float32Array(w * h);
    const across = Math.ceil(w / step) + 1;
    const grid = new Float32Array(across * (Math.ceil(h / step) + 1));
    for (let k = 0; k < grid.length; k++) grid[k] = value((k % across) * step, Math.floor(k / across) * step);
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const k = Math.floor(y / step) * across + Math.floor(x / step);
        const u = (x % step) / step;
        out[i] = lerp(lerp(grid[k], grid[k + 1], u), lerp(grid[k + across], grid[k + across + 1], u), (y % step) / step);
      }
    }
    return out;
  }

  // Half the width of a koi from its nose to the root of its tail, as a part of the widest place.
  const BONES = 22;
  const GIRTH = Float32Array.from({ length: BONES }, (_, i) => {
    const at = [0.3, 0.62, 0.82, 0.94, 1, 0.99, 0.93, 0.83, 0.7, 0.55, 0.4, 0.28, 0.22];
    const u = (i / (BONES - 1)) * (at.length - 1);
    const k = Math.min(at.length - 2, Math.floor(u));
    return lerp(at[k], at[k + 1], u - k);
  });

  // ---- the puzzle ----------------------------------------------------------
  // Each round adds leaves to those of the round before. Leaf 0 is the largest. `taps` are the
  // leaves that solve it: the flowers start as if all were open and these had been tapped, and the
  // stems are such that nothing else solves it. In rounds 2 and 3 the trick is to let a closed
  // flower wander along the stems until it falls off at an end.
  // Places are parts of the free water between the words above and below, wide and upright.
  const ROUNDS = [
    {
      stems: [[0, 1], [0, 2]],
      taps: [0],
      wide: [[0.5, 0.46], [0.25, 0.28], [0.75, 0.68]],
      tall: [[0.5, 0.46], [0.24, 0.16], [0.76, 0.76]],
    },
    {
      stems: [[0, 1], [0, 2], [1, 3], [0, 4]],
      taps: [0, 1, 3],
      wide: [[0.5, 0.46], [0.27, 0.25], [0.3, 1], [0.06, 0], [0.75, 0.36]],
      tall: [[0.5, 0.5], [0.22, 0.27], [0.16, 0.74], [0.5, 0], [0.84, 0.7]],
    },
    {
      stems: [[0, 1], [0, 2], [1, 3], [0, 4], [0, 5], [5, 6], [6, 7]],
      taps: [0, 1, 3, 5, 6],
      wide: [[0.48, 0.48], [0.25, 0.25], [0.29, 1], [0.05, 0], [0.62, 0], [0.67, 0.78], [0.84, 0.4], [0.98, 0]],
      tall: [[0.5, 0.45], [0.18, 0.24], [0.06, 0.6], [0.36, 0], [0.86, 0.2], [0.84, 0.6], [0.44, 0.78], [0.82, 0.98]],
    },
  ];
  // radius, white or pink, where the notch points
  const LEAVES = [[36, 0, 1], [26, 0, 2.6], [25, 1, 3.9], [23, 0, 0.3], [23, 0, 1.9], [24, 1, 4.6], [22, 0, 5.4], [22, 0, 3.4]];

  // Which leaves each leaf flips, as the bits of a number.
  const flipsOf = ({ stems, wide }) => wide.map((_, i) => stems.reduce((v, [a, b]) => v | (a === i && 1 << b) | (b === i && 1 << a), 1 << i));
  const bits = (v) => {
    let n = 0;
    for (; v; v &= v - 1) n++;
    return n;
  };
  // The leaves that are left to tap when the flowers of `closed` are closed, as bits again.
  function solve(flips, closed) {
    for (let taps = 0; taps < 1 << flips.length; taps++) {
      let v = closed;
      for (let i = 0; i < flips.length; i++) if ((taps >> i) & 1) v ^= flips[i];
      if (!v) return taps;
    }
    return 0;
  }

  // ---- where everything else is --------------------------------------------
  // Two compositions, wide and upright. Places are parts of the width and the height; sizes are
  // for a 480 by 300 picture and are scaled.
  //   sky: middle and size of the part that mirrors the sky   sunny: of the part with the net of light
  //   home: where the koi like to be
  //   stones: x, y, half width, half height, turned by, how tall
  //   rest: where the lotus leaves lie when all is done
  //   fallen: x and y of the maple leaves   frog: its two places, and where it looks
  //   limbs: of the maple in the mirror: x, y, heading, length, thickness
  const PLACES = {
    wide: {
      sky: [1.03, 0.06, 0.84],
      sunny: [0.3, 0.62, 0.62],
      home: [0.52, 0.55, 0.36, 0.37],
      stones: [
        [0.0, 0.98, 74, 50, 0.3, 1], [0.03, 0.62, 40, 34, -0.4, 0.8], [0.235, 1.03, 42, 24, 0.1, 0.62],
        [0.115, 0.735, 15, 11, 0.5, 0.45],
      ],
      rest: [[0.16, 0.07], [0.325, 0.13], [0.79, 0.84], [0.055, 0.3], [0.25, 0.31], [0.44, 0.04], [0.88, 0.93], [0.93, 0.73]],
      fallen: [[0.63, 0.5], [0.9, 0.62], [0.36, 0.86]],
      frog: [[0.115, 0.725, 0.4], [0.05, 0.545, -0.3]],
      limbs: [[1.02, 0.1, 2.75, 205, 4], [1.02, 0.5, 3.3, 130, 2.6], [0.62, 1.03, -1.9, 90, 2]],
    },
    tall: {
      sky: [1.0, 0.1, 0.42],
      sunny: [0.35, 0.56, 0.34],
      home: [0.5, 0.52, 0.32, 0.34],
      stones: [[0.0, 0.99, 80, 62, 0.4, 1], [0.0, 0.83, 38, 34, -0.3, 0.8], [0.46, 1.02, 44, 24, 0.1, 0.6]],
      rest: [[0.2, 0.06], [0.58, 0.08], [0.9, 0.7], [0.07, 0.19], [0.38, 0.19], [0.85, 0.05], [0.8, 0.79], [0.97, 0.79]],
      fallen: [[0.8, 0.6], [0.3, 0.7], [0.62, 0.3]],
      frog: [[0.055, 0.805, -0.3], [0.17, 0.915, -0.5]],
      limbs: [[1.05, 0.12, 2.6, 150, 3.4], [1.05, 0.5, 3.5, 90, 2.2]],
    },
  };

  MOTES.add({
    id: "koi",
    title: "koi under the maple",
    glow: "#5fc79a",
    open(canvas, { w, h, reduced, done, from, safe, sing, tell, found }) {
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
        for (let k = W; k < cells - W; k++) blur[k] = nextLight[k] * 4 + nextLight[k - 1] + nextLight[k + 1];
        for (let k = W; k < cells - W; k++) light[k] = (blur[k] * 4 + blur[k - W] + blur[k + W]) / 36;
        nextLight.fill(0);
      }

      // ---- the parts that never move -------------------------------------------
      const base = new Float32Array(px); // how light the bottom is, as a place in SAND
      const solid = new Uint16Array(px); // stones and moss above the water
      const land = new Uint8Array(cells); // 1 where a cell has some of it, or is at the edge of the picture
      const openSky = new Float32Array(cells); // how much sky the water mirrors when it is not calm
      const reach = new Float32Array(cells); // how clearly the net of light shows here
      const stones = place.stones.map(([x, y, rx, ry, turn, tall]) => ({
        x: x * w, y: y * h, rx: rx * S, ry: ry * S, cos: Math.cos(turn), sin: Math.sin(turn), tall: tall * 30 * S,
      }));
      const inStone = (s, x, y) => {
        const dx = x - s.x;
        const dy = y - s.y;
        const u = (dx * s.cos + dy * s.sin) / s.rx;
        const v = (dy * s.cos - dx * s.sin) / s.ry;
        return Math.sqrt(u * u + v * v);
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
        const deep = coarse(w, h, 8, (x, y) => noise(x / 150 / S, y / 120 / S, 8) * 1.5);
        const tall = new Float32Array(px);
        const shore = new Float32Array(px).fill(200);
        for (let y = 0, i = 0; y < h; y++) {
          for (let x = 0; x < w; x++, i++) {
            let close = 1e9;
            for (const s of stones) close = Math.min(close, inStone(s, x, y));
            if (close > 3) continue;
            const rough = close > 1.3 ? 0 : (noise(x / 23, y / 23, 3) * 0.12 + noise(x / 9, y / 9, 5) * 0.035) * Math.min(1, (1.3 - close) * 6);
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
            base[i] = 3.3 + near * 1.9 + deep[i];
            if (!tall[i]) {
              if (near > 0.3) { // pebbles in the shallows
                lumpAt(x, y, 7);
                const much = Math.min(1, (near - 0.3) * 3);
                base[i] += lump.inside < 1.2 ? -1.3 * much : (lump.tint * 1.3 - 0.5 + (lump.x * SUN.x + lump.y * SUN.y) * 0.9) * much;
              }
              if (shore[i] < 1.6) base[i] = 0.5;
              continue;
            }
            const dx = (x < w - 1 ? tall[i + 1] : tall[i]) - (x ? tall[i - 1] : tall[i]);
            const dy = (y < h - 1 ? tall[i + w] : tall[i]) - (y ? tall[i - w] : tall[i]);
            const th = (BAYER[(y & 7) * 8 + (x & 7)] - 0.5) * 0.4;
            let l = 0.5 - (dx * SUN.x + dy * SUN.y) * 0.2 + noise(x / 11, y / 11, 1) * 0.1;
            const mossy = noise(x / 31, y / 31, 12) + tall[i] / (46 * S) - 0.35;
            if (mossy > 0) {
              // Cushions, each round in the light, and darker where they meet and at their edge.
              lumpAt(x + noise(x / 5, y / 5, 9) * 4, y + noise(x / 5, y / 5, 19) * 4, 7.5);
              l = lerp(0.5, l, 0.7) + (lump.x * SUN.x + lump.y * SUN.y) * 0.42 + (lump.tint - 0.5) * 0.12;
              if (lump.inside < 0.6 || mossy < 0.035) l -= 0.2;
              solid[i] = MOSS0 + clamp(Math.round(l * 5 + th), 0, 5);
            } else {
              const crack = Math.abs(noise(x / 46, y / 17, 6)) < 0.016;
              solid[i] = STONE0 + clamp(Math.round(Math.min(l, 0.84) * 5 + th - (crack ? 1.4 : 0)), 0, 5);
            }
          }
        }
        const ragged = coarse(W, H, 8, (i, j) => noise(i / 35 / S, j / 25 / S, 21) * 0.12);
        const patchy = coarse(W, H, 8, (i, j) => noise(i / 30 / S, j / 30 / S, 31) * 0.3);
        for (let j = 0; j < H; j++) {
          for (let i = 0; i < W; i++) {
            const x = clamp(i * 2 - 2, 0, w - 1);
            const y = clamp(j * 2 - 2, 0, h - 1);
            const rim = Math.min(i, j, W - 1 - i, H - 1 - j);
            keep[j * W + i] = solid[y * w + x] ? 0 : rim < 8 ? 0.9 + rim * 0.0125 : 1;
            for (let n = 0; n < 4; n++) if (rim < 4 || solid[Math.min(y + (n >> 1), h - 1) * w + Math.min(x + (n & 1), w - 1)]) land[j * W + i] = 1;
            const [sx, sy, sr] = place.sky;
            const far = Math.hypot((x / w - sx) * Math.min(1.6, w / h), y / h - sy) + ragged[j * W + i];
            const much = clamp((sr - far) / (sr * 0.55), 0, 1);
            openSky[j * W + i] = much * 2.5;
            // The net of light only shows where the sun gets through the trees. The rest is calm.
            const [nx, ny, nr] = place.sunny;
            const off = Math.hypot((x / w - nx) * Math.min(1.6, w / h), y / h - ny) / nr + patchy[j * W + i];
            reach[j * W + i] = 1.15 * smooth(1, 0.55, off) + 0.05;
          }
        }
      }

      // ---- the maple overhead, which only shows in the mirror of the water ---------
      const mirror = new Uint8Array(px); // 0 sky, or the step of SKY for bark and leaves
      function maple(dot, x, y, r, turn) {
        const R = Math.ceil(r);
        const lobes = [0.42, 0.72, 0.92, 1, 0.92, 0.72, 0.42].map((long, k) => ({
          long: r * long, c: Math.cos(turn + (k - 3) * 0.62), s: Math.sin(turn + (k - 3) * 0.62),
        }));
        for (let dy = -R; dy <= R; dy++) {
          for (let dx = -R; dx <= R; dx++) {
            for (let k = 0; k < 7; k++) {
              const { long, c, s } = lobes[k];
              const u = (dx * c + dy * s) / long;
              const v = Math.abs(dy * c - dx * s);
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
            bend = clamp(bend + (roll() - 0.5) * 0.05, -0.03, 0.03);
            angle += bend;
            x += Math.cos(angle) * 2;
            y += Math.sin(angle) * 2;
            const r = Math.max(0.6, thick * (1 - (i / steps) * 0.75));
            for (let dy = -Math.ceil(r); dy <= r; dy++) {
              for (let dx = -Math.ceil(r); dx <= r; dx++) if (dx * dx + dy * dy <= r * r) set(Math.round(x + dx), Math.round(y + dy), BARK);
            }
            if (thick > 0.9 && i > 8 && i % 9 === 4) {
              twig(x, y, angle + (i % 2 ? 1 : -1) * (0.5 + roll() * 0.4), long * (0.22 + roll() * 0.2), r * 0.5);
            }
            if (thick < 1.8 && i > steps * 0.3 && roll() < 0.2) leaves.push([x, y, angle + (roll() - 0.5) * 2.4]);
          }
          leaves.push([x, y, angle]);
        };
        for (const [x, y, angle, long, thick] of place.limbs) twig(x * w, y * h, angle, long * S, thick * S);
        for (const [x, y, angle] of leaves) {
          const tone = roll() < 0.4 ? LEAF : LEAF + 1;
          const r = (6.5 + roll() * 5) * S;
          maple((a, b) => set(a, b, tone), x + Math.cos(angle) * r * 0.5, y + Math.sin(angle) * r * 0.5, r, angle);
        }
      }
      // Clouds, as a picture of 256 by 256 that repeats: how white the sky is, from 0 to 20.
      const puff = (u, v) => fbm(u * 3.2, v * 5, 40, 3);
      const clouds = Uint8Array.from(coarse(256, 256, 4, (x, y) => {
        const a = x / 256; // two copies faded into each other hide the seam
        const b = y / 256;
        return lerp(lerp(puff(a, b), puff(a - 1, b), a), lerp(puff(a, b - 1), puff(a - 1, b - 1), a), b);
      }), (n) => clamp(n * 6 + 0.2, 0, 1) * 20);

      // ---- lotus leaves and flowers ---------------------------------------------
      function sprite(size, dot) {
        const n = Math.ceil(size) * 2 + 1;
        const dots = new Uint16Array(n * n);
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) dots[y * n + x] = dot(x - (n >> 1), y - (n >> 1), x, y);
        return { n, dots };
      }
      // The line of pixels around a sprite, as a sprite: its gold edge.
      function edgeOf({ n, dots }) {
        const full = (x, y) => x >= 0 && y >= 0 && x < n && y < n && dots[y * n + x] > 0;
        return sprite((n + 1) / 2, (dx, dy, i, j) => {
          const [x, y] = [dx + (n >> 1), dy + (n >> 1)];
          return !full(x, y) && (full(x - 1, y) || full(x + 1, y) || full(x, y - 1) || full(x, y + 1)) ? GOLD : 0;
        });
      }
      const leafLook = (R, notch, seed) => sprite(R + 2, (dx, dy, x, y) => {
        const veins = R > 30 * S ? 17 : 13;
        const d = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const rim = R * (1 + 0.025 * Math.sin(angle * 3 + seed) + 0.015 * Math.sin(angle * 7 + seed * 2)) - d;
        const off = Math.abs(((angle - notch + TAU * 1.5) % TAU) - Math.PI);
        if (rim < 0 || (d > 2 && (off < 0.17 || off * d < 1))) return 0;
        const facing = (dx * SUN.x + dy * SUN.y) / R;
        const vein = (Math.abs(((((angle - notch) / TAU) * veins + veins * 4) % 1) - 0.5) / veins) * TAU * d;
        let l = 2.5 + facing * 0.9 + noise(dx / 9, dy / 9, seed) * 0.5;
        if (vein < 0.55 && d < R * 0.88) l += 1;
        if (rim < 1.1) l = facing > 0.1 ? 5 : 1;
        return PAD0 + clamp(Math.round(l + (BAYER[(y & 7) * 8 + (x & 7)] - 0.5) * 0.4), 0, 5);
      });
      // A lotus: rings of pointed petals in four green ones. `wide` from 0, a bud, to 1, fully open.
      function lotusLook(R, white, wide) {
        const petals = [];
        for (const [ring, count, long, thick] of [[-1, 4, 0.66, 0.27], [0, 9, 1, 0.3], [1, 8, 0.78, 0.27], [2, 7, 0.52, 0.22]]) {
          for (let k = 0; k < count; k++) {
            const angle = ((k + ring * 0.5) / count) * TAU + ring * 0.2;
            const grow = ring < 0 ? 1 : lerp(0.36, 1, wide);
            petals.push({
              ax: Math.cos(angle), ay: Math.sin(angle), ring, long: long * R * grow, thick: thick * R * lerp(0.75, 1, wide),
              ink: ring < 0 ? PAD0 + 1 : white ? LILY0 : PINK0,
            });
          }
        }
        return sprite(R + 1, (dx, dy) => {
          const d = Math.hypot(dx, dy) / R;
          if (wide > 0.4 && d < 0.2 * wide) return STAMEN0 + (d < 0.1 ? 2 : (dx + dy) & 1);
          let c = 0;
          for (const { ax, ay, long, thick, ring, ink } of petals) {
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
      }
      const blooms = [[19, 0], [15, 0], [15, 1]].map(([r, white]) => {
        const looks = [0, 0.3, 0.6, 1].map((wide) => lotusLook(r * S, white, wide));
        return { looks, edges: looks.map(edgeOf) };
      });
      // size: 0 when it is not there yet. wide: how far its flower is open. due: seconds until the
      // flower answers a tap. dip, glow, shiver: seconds left of being pressed, and of a right or wrong tap.
      const lotus = LEAVES.map(([r, white, notch], n) => {
        const look = leafLook(r * S, notch, n);
        return {
          r: r * S, look, edge: edgeOf(look), bloom: blooms[n ? 1 + white : 0], notch, n,
          x: 0, y: 0, toX: 0, toY: 0, nowX: 0, nowY: 0, size: 0, open: true, wide: 1, due: 0, dip: 0, glow: 0, shiver: 0,
        };
      });

      // ---- the state of the puzzle ------------------------------------------------
      const LAST = ROUNDS.length;
      let round = done ? LAST : Math.min(from || 0, LAST - 1);
      let mode = done ? "end" : "play"; // then "cheer" and "glide" to the next round, or "end"
      let since = 0; // seconds in this mode
      let flips = []; // for every leaf the flowers it flips, as bits
      let closed = 0; // the flowers that are closed, as bits
      let todo = 0; // the leaves that are left to tap, as bits
      let answer = 0; // all of them at the beginning of the round
      let asked = 0; // the level of help on the page
      let near = -1; // the leaf under the pointer
      let held = -1; // the leaf a press began on, or has slid to
      let pressing = false;
      const runs = []; // taps on their way along a stem
      const rings = []; // on the water after a tap: gold, grey, or pale when it says nothing
      const shown = (i) => !((closed >> i) & 1); // whether the flower is open
      const inRound = (i) => round < LAST && i < flips.length;
      // How near this round is to its end, from 0 to 1. The number of open flowers would mislead:
      // a right tap often closes some. What counts is how many right taps are left.
      // In the last round it only moves in steps of two taps, and the leaves do not tell either,
      // unless somebody asked for the next step: else one could solve it by trying every leaf.
      const verdict = () => round < LAST - 1 || asked > 1;
      function part() {
        const all = bits(answer);
        const good = all - bits(todo); // right taps less wrong ones
        return clamp((verdict() || good === all ? good : Math.floor(good / 2) * 2) / all);
      }
      function spotOf(i) {
        const [u, v] = h > w ? ROUNDS[round].tall[i] : ROUNDS[round].wide[i];
        const edge = 27 * S + 3;
        return [lerp(edge, w - edge, u), lerp(safe.top + edge, h - safe.bottom - edge, v)];
      }
      function reset() {
        closed = ROUNDS[round].taps.reduce((v, i) => v ^ flips[i], 0);
        answer = todo = solve(flips, closed);
        lotus.forEach((l, i) => i < flips.length && (l.due = 0.01));
      }
      function begin() {
        flips = flipsOf(ROUNDS[round]);
        flips.forEach((_, i) => {
          const l = lotus[i];
          [l.toX, l.toY] = spotOf(i);
          if (!l.size) [l.x, l.y, l.open, l.wide] = [l.toX, l.toY, false, 0];
        });
        reset();
      }
      // The next good tap: of the right ones the one that opens most.
      function nextLeaf() {
        let [best, least] = [-1, 99];
        for (let i = 0; i < flips.length; i++) {
          if (((todo >> i) & 1) && bits(closed ^ flips[i]) < least) [best, least] = [i, bits(closed ^ flips[i])];
        }
        return best;
      }
      function leafAt(x, y) {
        let [best, close] = [-1, REACH];
        for (let i = 0; i < flips.length; i++) {
          const far = Math.hypot(x - lotus[i].nowX, y - lotus[i].nowY) - lotus[i].r;
          if (far < close) [best, close] = [i, far];
        }
        return best;
      }
      function tap(i) {
        const was = bits(todo);
        closed ^= flips[i];
        todo = solve(flips, closed);
        since = 0;
        const l = lotus[i];
        lotus.forEach((o, j) => ((flips[i] >> j) & 1) && (o.due = j === i ? 0.01 : TRAVEL));
        ROUNDS[round].stems.forEach((ends, n) => ends.includes(i) && runs.push({ n, from: i, age: 0 }));
        l.dip = 0.25;
        const right = bits(todo) < was;
        const told = verdict();
        drop(l.nowX, l.nowY, l.r * 0.2, !told ? 0.6 : right ? 0.9 : 0.3);
        rings.push({ x: l.nowX, y: l.nowY, r: l.r, age: 0, kind: !told ? "pale" : right ? "gold" : "grey" });
        if (right || !told) {
          if (told) l.glow = 0.8;
          sing(Math.round(part() * 7));
        } else {
          l.shiver = 0.45;
          tell("bad");
        }
      }
      function play(pointer, dt) {
        since += dt;
        near = -1;
        if (mode === "play") {
          if (pressing && pointer && pointer.down) held = leafAt(pointer.x, pointer.y);
          else if (pressing) {
            if (held >= 0 && closed) tap(held);
            pressing = false;
            held = -1;
          }
          near = pressing ? held : pointer && !pointer.down ? leafAt(pointer.x, pointer.y) : -1;
          if (!closed && since > 0.6) {
            since = 0;
            pressing = false;
            if (round < LAST - 1) mode = "cheer";
            else finish();
            goldWave(lotus[0].nowX, lotus[0].nowY, mode === "end");
          }
        } else if (mode === "cheer" && since > CHEER) {
          [mode, since] = ["glide", 0];
          round++;
          begin();
        } else if (mode === "glide" && since > GLIDE) [mode, since] = ["play", 0];
        for (let i = runs.length - 1; i >= 0; i--) if ((runs[i].age += dt) > TRAVEL) runs.splice(i, 1);
        for (let i = rings.length - 1; i >= 0; i--) if ((rings[i].age += dt) > 1) rings.splice(i, 1);
      }
      function moveLotus(t, dt) {
        for (const l of lotus) {
          if (!inRound(l.n) && won < 0) continue;
          const k = 1 - Math.exp(-dt * (mode === "glide" ? 3.4 : 1.2));
          l.x += (l.toX - l.x) * k;
          l.y += (l.toY - l.y) * k;
          l.size = Math.min(1, l.size + dt * 1.4);
          l.nowX = l.x + 1.2 * Math.sin(t * 0.21 + l.n * 2);
          l.nowY = l.y + 1.2 * Math.sin(t * 0.17 + l.n * 3);
          if (l.due > 0 && (l.due -= dt) <= 0) l.open = shown(l.n);
          l.wide = clamp(l.wide + (l.open ? dt : -dt) * 3.2);
          l.dip -= dt;
          l.glow -= dt;
          l.shiver -= dt;
        }
      }

      // Fallen leaves of the maple, that drift and turn. Each look is one direction.
      const fallen = Array.from({ length: 24 }, (_, n) => {
        const R = 8.5 * S;
        const look = sprite(R + 1, () => 0);
        const mid = look.n >> 1;
        maple((x, y, k, v) => {
          const c = RED0 + (v < 0.5 ? 3 : (k - 3) * Math.sign(SUN.x + 0.1) > 0 ? 1 : 2);
          if (Math.abs(x) <= mid && Math.abs(y) <= mid) look.dots[(y + mid) * look.n + x + mid] = c;
        }, 0, 0, R, (n / 24) * TAU);
        return look;
      });
      const fallenOnes = place.fallen.map(([x, y], n) => ({ x: x * w, y: y * h, turn: n * 1.9, spin: 0.1 - 0.07 * n }));
      function driftLeaf(leaf, dt) {
        const k = cell(leaf.x, leaf.y);
        leaf.x += (-2.1 * pace - clamp((now[k + 1] - now[k - 1]) * 60, -14, 14)) * dt;
        leaf.y += (1.3 * pace - clamp((now[k + W] - now[k - W]) * 60, -14, 14)) * dt;
        leaf.turn += leaf.spin * pace * dt;
        if (!keep[k]) leaf.x += 6 * dt;
        if (leaf.x < -9) leaf.x = w + 8;
        if (leaf.y > h + 9) leaf.y = -8;
      }

      // ---- colours of this moment ------------------------------------------------
      // Three tables: as it is, in a ring of gold, and behind the last ring.
      const tables = [0, 1, 2].map(() => new Uint32Array(SHELF * SKY.length));
      const gilt = [0, 0, 0];
      function fillTable(table, sun, gold) {
        for (let n = 0; n < SKY.length; n++) {
          const [c, much] = SKY_RGB[n];
          for (let i = 0; i < BASE.length; i++) {
            let out = 0;
            const bright = lerp(BASE[i][0] * 0.3 + BASE[i][1] * 0.6 + BASE[i][2] * 0.1, c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1, much) / 64;
            const at = Math.min(GILD.length - 2, bright | 0);
            for (let part = 0; part < 3; part++) gilt[part] = lerp(GILD[at][part], GILD[at + 1][part], bright - at);
            for (let part = 2; part >= 0; part--) {
              const v = lerp(lerp(BASE[i][part], c[part], much), SHADE[part], (1 - sun) * 0.3);
              out = (out << 8) | clamp(lerp(v, gilt[part], gold), 0, 255);
            }
            table[n * SHELF + i] = out | 0xff000000;
          }
        }
      }
      const table = tables[0];

      // ---- koi -------------------------------------------------------------------
      const floor = new Uint16Array(px); // the bottom, as numbers of colours
      const under = new Uint16Array(px); // the bottom and the koi
      const shade = new Float32Array(cells); // of the koi, on the bottom
      const newKoi = (name, x, y, heading, long, depth, n) => ({
        n, x, y, heading, long, depth, layer: depth, wide: long * (name === "lamp" ? 0.135 : 0.128),
        skin: paintSkin(KOI[name] || ["l"], n * 3), fin: FAMILIES.indexOf(FINS[name] || "fin"),
        angles: Float32Array.from({ length: BONES }, (_, i) => heading + Math.sin(i / 8 + n * 1.3) * 0.4 * (i / BONES)),
        px: new Float32Array(BONES), py: new Float32Array(BONES), nx: new Float32Array(BONES), ny: new Float32Array(BONES),
        bones: BONES, // that can be seen
        beat: n * 1.7, power: 0.5, kick: n % 2 > 0, speed: long * 0.2, turn: 0, open: [0.6, 0.6], call: -1, haste: 1, nimble: 0, goalX: homeX, goalY: homeY, bored: n * 1.3,
      });
      const shoal = SHOAL.map(([name, long], n) => {
        const a = n * 2.4 - 1.9; // spread around the middle of the pond
        const r = 0.25 + (n / SHOAL.length) * 0.75;
        const x = homeX + Math.cos(a) * r * place.home[2] * w;
        return newKoi(name, x, homeY + Math.sin(a) * r * place.home[3] * h, a + 1.9, long * S, 0.12 + n * 0.08, n);
      });
      const old = newKoi("lamp", w * 0.62, h * 0.36, 2.4, 124 * S, 0.14, 11); // the old golden one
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
        for (let i = 0; i < Math.min(BONES, k.bones) - 1; i++) {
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
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        const i2 = y * w + x;
        if (colour > 0) under[i2] = colour;
        else under[i2] = ink + ((under[i2] - ink) & 60) + 1; // the shaded colour of the scales there
      };
      function drawKoi(k) {
        if (!k.bones) return;
        ink = k === old ? LAMP0 : FISH0 + Math.min(DEPTHS - 1, Math.floor(k.depth * DEPTHS)) * FAMILY * 4;
        finInk = k === old ? LAMP0 + 4 : ink + k.fin * 4;
        skin = k.skin;
        const { px, py, nx, ny } = k;
        body(k, -SUN.x * 6 * S, -SUN.y * 6 * S, paintOver);
        for (let n = 0; n < 4; n++) { // two pairs of fins, under the body
          const bone = n < 2 ? 5 : 12;
          if (bone > k.bones) continue;
          const s = n & 1 ? -1 : 1;
          const open = k.open[n & 1];
          const g = GIRTH[bone] * k.wide * 0.8 * s;
          const back = Math.atan2(py[bone + 1] - py[bone], px[bone + 1] - px[bone]);
          fan(px[bone] + nx[bone] * g, py[bone] + ny[bone] * g, back - s * (n < 2 ? 0.4 + open * 0.85 : 0.35 + open * 0.3),
            (n < 2 ? 0.7 : 0.6) + open * 0.45, k.long * (n < 2 ? 0.21 : 0.11), SIDE_FIN, s);
        }
        const e = BONES - 1;
        const tail = Math.atan2(py[e] - py[e - 1], px[e] - px[e - 1]) + k.power * 0.5 * Math.sin(k.beat - 5.6);
        if (k.bones > e) fan(px[e - 1], py[e - 1], tail, 0.95 + 0.25 * Math.sin(k.beat - 5), k.long * 0.28, TAIL, 1);
        body(k, 0, 0, paintBody);
        // The fin along the back, which leans over in a turn, and the eyes.
        const lean = clamp(k.turn * 0.16 + k.power * 0.1 * Math.sin(k.beat - 2.6), -0.22, 0.22);
        for (let u = 0.34; u < Math.min(0.68, k.bones / BONES); u += 0.5 / k.long) {
          spot(k, u, lean * Math.sin(((u - 0.34) / 0.34) * 2.6), -1);
        }
        for (let u = 0.085; u < (k.long > 60 ? 0.11 : 0.09); u += 0.015) {
          spot(k, u, 0.84, ink + 2 * 4);
          spot(k, u, -0.84, ink + 2 * 4);
        }
      }
      function shadowOf(k) {
        const off = (1 - k.depth) * 20 * S + 3;
        for (let i = 1; i < Math.min(BONES, k.bones); i += 2) softSpot(shade, k.px[i] - SUN.x * off, k.py[i] - SUN.y * off, GIRTH[i] * k.wide, 0.8);
      }

      // ---- how they swim ------------------------------------------------------------
      const ringSize = Math.min(92 * S, w * 0.36, h * 0.33); // of the great circle at the end
      let won = done ? 1e3 : -1; // seconds since the last round was solved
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
        if (k.call < 0) { // and back into the picture
          ax += 3 * (clamp(1 - nose / (24 * S)) - clamp(1 - (w - nose) / (24 * S)));
          ay += 3 * (clamp(1 - noseY / (24 * S)) - clamp(1 - (h - noseY) / (24 * S)));
        }
        for (const s of stones) {
          const d = inStone(s, nose, noseY);
          if (d < 1.5) {
            const far = Math.hypot(nose - s.x, noseY - s.y) || 1;
            ax += ((nose - s.x) / far) * (1.5 - d) * 4;
            ay += ((noseY - s.y) / far) * (1.5 - d) * 4;
          }
        }
        for (const o of all) {
          if (o === k || !o.bones || Math.abs(o.depth - k.depth) > 0.16) continue;
          const [dx, dy] = [k.x - o.x, k.y - o.y];
          const near = 1 - Math.hypot(dx, dy) / ((k.long + o.long) * 0.36);
          if (near <= 0) continue;
          const d = Math.hypot(dx, dy) || 1;
          ax += (dx / d) * near * 1.4;
          ay += (dy / d) * near * 1.4;
        }
        const sharp = lerp(0.55, 2.1, Math.max(hurry, k.nimble)) * Math.sqrt(90 / k.long);
        const turn = clamp(wrap(Math.atan2(ay, ax) - k.heading) * 1.5, -sharp, sharp);
        k.turn += (turn - k.turn) * (1 - Math.exp(-dt * lerp(2.2, 6, hurry)));
        k.heading += k.turn * dt;

        // A few strokes of the tail, then a glide.
        const cruise = k.long * lerp(0.24, 1.15, hurry) * pace * k.haste;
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
      const mouse = { on: 0, x: homeX, y: homeY };
      function think(k, dt) {
        k.call = won < 0 && inRound(k.n) && lotus[k.n].open ? k.n : -1;
        k.haste = 1;
        k.nimble = 0;
        let hurry = 0;
        let want = 0;
        let layer = won < 0 ? 0.6 + k.n * 0.03 : k.layer; // those that nobody called stay deep down
        let best = null;
        let close = 1e9;
        for (const f of food) {
          const d = Math.hypot(f.x - k.px[0], f.y - k.py[0]);
          if (d < close) [close, best] = [d, f];
        }
        if (won >= 0 && won < CIRCLE) {
          // One great circle, with the same space between all of them, led by the old one.
          want = around(k, touchX, touchY, ringSize * (1 + 0.1 * Math.sin(k.n * 2.4)), 1);
          const place = Math.atan2(old.y - touchY, old.x - touchX) - ((k.slot + 1) / all.length) * TAU;
          k.haste = 1.25 + clamp(wrap(place - Math.atan2(k.y - touchY, k.x - touchX)), -0.8, 1.6);
          layer = k.layer;
        } else if (k.call >= 0) {
          const l = lotus[k.n];
          const r = l.r + 15 * S;
          want = around(k, l.nowX, l.nowY, r, 1);
          hurry = clamp((Math.hypot(k.x - l.nowX, k.y - l.nowY) - r * 1.4) / (70 * S));
          k.nimble = 0.55;
          k.haste = 1.15;
          layer = 0.04 + k.n * 0.035;
        } else if (best && best.age > 0.35 + k.n * 0.12 && close < 260 * S) {
          want = Math.atan2(best.y - k.py[0], best.x - k.px[0]);
          hurry = clamp(close / (60 * S), 0.25, 0.9);
          layer = 0.04 + k.layer * 0.3;
          if (close < 5 + 3 * S) {
            food.splice(food.indexOf(best), 1);
            drop(best.x, best.y, 1.8, 1.1);
            k.speed *= 0.5;
          }
        } else if (won >= 0 && mouse.on > 0.05 + k.n * 0.07) { // curious: a slow whirl around the pointer
          want = around(k, mouse.x, mouse.y, (34 + (k.n % 4) * 15) * S, 1);
          hurry = clamp((Math.hypot(k.x - mouse.x, k.y - mouse.y) - 130 * S) / 300);
        } else {
          k.bored -= dt;
          if (k.bored < 0 || Math.hypot(k.goalX - k.x, k.goalY - k.y) < 26 * S) {
            // Somewhere new: of a few places one that is straight ahead and where nobody else goes.
            let least = 1e9;
            for (let n = 0; n < 6; n++) {
              const [a, r] = [roll() * TAU, Math.sqrt(roll())];
              const x = homeX + Math.cos(a) * r * place.home[2] * w;
              const y = homeY + Math.sin(a) * r * place.home[3] * h;
              let bad = Math.abs(wrap(Math.atan2(y - k.y, x - k.x) - k.heading));
              for (const o of shoal) if (o !== k) bad += 1.2 * Math.max(0, 1 - Math.hypot(o.goalX - x, o.goalY - y) / (90 * S));
              if (bad < least) [least, k.goalX, k.goalY] = [bad, x, y];
            }
            k.bored = 7 + roll() * 6;
            if (roll() < 0.12) k.speed += k.long * 0.7 * pace; // a sudden small burst
          }
          want = Math.atan2(k.goalY - k.y, k.goalX - k.x);
        }
        k.depth += clamp(layer - k.depth, -0.9 * dt, 0.35 * dt);
        swim(k, want, hurry, dt);
      }

      // ---- the end: the old golden one ----------------------------------------------
      let touchX = homeX; // the middle of the great circle
      let touchY = homeY;
      let way = 0; // how far the old one has come out from under the largest leaf
      if (!done) old.bones = 0;
      function finish() {
        [mode, round, won, way] = ["end", LAST, 0, 0];
        const { nowX, nowY, notch } = lotus[0];
        touchX = clamp(nowX, ringSize * 1.2, w - ringSize * 1.2);
        touchY = clamp(nowY, ringSize * 1.2, h - ringSize * 1.2);
        [old.x, old.y, old.heading, old.speed, old.turn] = [nowX, nowY, notch, 30 * S, 0];
        old.angles.fill(notch);
        [speck.x, speck.y] = [nowX, nowY];
        const behind = (o) => (notch - Math.atan2(o.y - touchY, o.x - touchX) + TAU * 2) % TAU;
        [...shoal].sort((a, b) => behind(a) - behind(b)).forEach((o, n) => (o.slot = n));
      }
      function thinkOld(dt) {
        if (won < 0) return;
        if (won > CIRCLE) return think(old, dt);
        // Only the bones that have passed the middle of the leaf are there.
        const step = old.long / (BONES - 1);
        way += old.speed * dt;
        old.bones = Math.min(BONES, 6 + Math.floor(way / step));
        old.haste = old.bones < BONES ? 1.6 : 1.1;
        old.nimble = 0.3;
        swim(old, old.bones < BONES * 0.6 ? old.heading : around(old, touchX, touchY, ringSize, 1), 0, dt);
      }

      // ---- the lost light: under the largest leaf, and then free ----------------------
      const speck = { x: 0, y: 0, told: done };
      function drawSpeck(t, dt) {
        if (speck.told) return;
        speck.x += (touchX - speck.x) * dt;
        speck.y += (touchY - speck.y) * dt;
        const size = lerp(3, 15, clamp(won / 2)) * (1 + 0.14 * Math.sin(t * 1.7));
        const [cx, cy] = [Math.round(speck.x), Math.round(speck.y)];
        for (let y = -17; y <= 17; y++) {
          for (let x = -17; x <= 17; x++) {
            const d = Math.hypot(x, y);
            if (d > size || cx + x < 0 || cx + x >= w || cy + y < 0 || cy + y >= h) continue;
            const i = (cy + y) * w + cx + x;
            const th = BAYER[((cy + y) & 7) * 8 + ((cx + x) & 7)];
            if (d < 1.5 || 1 - d / size > th * 0.6 + 0.4) pic.data[i] = CORE;
            else if ((1 - d / size) * 1.1 > th) pic.data[i] = HALO;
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
          const dark = shade[k];
          const l = light[k] - 1;
          blur[k] = (l < 0 ? l * 0.7 : l > 2 ? 3.8 : l * 1.9) * reach[k] * (1 - dark * 0.85) * (0.4 + 0.6 * sun) - dark * 1.7 * sun;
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
      function warmFloor(cx, cy, r) {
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

      // The stems from leaf to leaf, just under the surface. They reach out from both ends.
      function paintStems() {
        const out = mode === "play" ? 1 : mode === "cheer" ? smooth(CHEER, CHEER - 0.4, since) : mode === "glide" ? smooth(0.5, GLIDE, since) : smooth(13.3, 12.3, won);
        if (!out) return;
        ROUNDS[Math.min(round, LAST - 1)].stems.forEach(([a, b], n) => {
          const p = lotus[a];
          const q = lotus[b];
          const far = Math.hypot(q.nowX - p.nowX, q.nowY - p.nowY);
          const ux = (q.nowX - p.nowX) / far;
          const uy = (q.nowY - p.nowY) / far;
          const bow = (n & 1 ? 0.08 : -0.08) * far;
          const run = runs.find((r) => r.n === n);
          for (let d = p.r - 4; d < far - q.r + 4; d += 0.7) {
            const t = d / far;
            if (t > out / 2 && t < 1 - out / 2) continue;
            const arch = 4 * t * (1 - t) * bow;
            const tilt = (4 * (1 - 2 * t) * bow) / far;
            let nx = -uy - ux * tilt;
            let ny = ux - uy * tilt;
            const x = p.nowX + ux * d - uy * arch;
            const y = p.nowY + uy * d + ux * arch;
            if (nx * SUN.x + ny * SUN.y < 0) [nx, ny] = [-nx, -ny];
            const passing = run && Math.abs((run.from === a ? t : 1 - t) - run.age / TRAVEL) < 0.16;
            const tone = STEM0 + (passing || a === near || b === near ? 3 : 0);
            const wide = passing ? 1.1 : 0.75;
            for (let o = -2; o <= 2; o++) {
              const i = Math.floor(y + ny * o * wide) * w + Math.floor(x + nx * o * wide);
              if (i >= 0 && i < px) under[i] = tone + (o === 1 ? 2 : o > -2 && o < 2 ? 1 : 0);
            }
          }
        });
      }
      function paintSurface(t) {
        const out = pic.data;
        const a = now; // held here because that makes the loops below a lot faster
        const plain = table;
        const drift = Math.floor(t * 2.2 * pace);
        const golden = wave.on;
        for (let j = 1; j < H - 1; j++) {
          for (let i = 1; i < W - 1; i++) {
            const k = j * W + i;
            const x0 = i * 2 - 2;
            const y0 = j * 2 - 2;
            const gx = a[k + 1] - a[k - 1];
            const gy = a[k + W] - a[k - W];
            const sx = swellX[k];
            const sy = swellY[k];
            const sky = openSky[k];
            const T = golden ? tables[goldAt(x0, y0)] : plain;
            const rough = (gx > 0.014 || gx < -0.014 || gy > 0.014 || gy < -0.014) && j > 1 && j < H - 2;
            if (!rough && !land[k]) { // most of the water: one bend for four pixels
              const p = y0 * w + x0;
              const q = p + Math.floor(sy * 4 + 0.5) * w + Math.floor(sx * 4 + 0.5);
              if (sky < 0.2) {
                out[p] = T[SHELF + under[q]];
                out[p + 1] = T[SHELF + under[q + 1]];
                out[p + w] = T[SHELF + under[q + w]];
                out[p + w + 1] = T[SHELF + under[q + w + 1]];
                continue;
              }
              const mx = x0 + Math.floor(sx * 16);
              const my = y0 + Math.floor(sy * 16);
              const m0 = clamp(my, 0, h - 2) * w + clamp(mx, 0, w - 2);
              const tilt = 1.5 + (gx * SUN.x + gy * SUN.y) * GLINT;
              for (let n = 0; n < 4; n++) {
                const o = n > 1 ? w + n - 2 : n;
                const c = under[q + o];
                const m = mirror[m0 + o];
                const th = BAYER[((y0 + (n >> 1)) & 7) * 8 + ((x0 + (n & 1)) & 7)] - 0.5;
                let step = 1;
                if (c >= LAMP0) step = 1;
                else if (m) step = sky + th * 0.3 > 0.9 ? m : 1;
                else {
                  const white = clouds[(((my + (n >> 1)) & 255) << 8) | ((mx + drift + (n & 1)) & 255)];
                  step = Math.min(5, (tilt + th * SKY_DITHER + sky * (0.38 + white * 0.055)) | 0);
                }
                out[p + o] = T[step * SHELF + c];
              }
              continue;
            }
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
                ax = (gx * 9 + (a[o + 1] - a[o - 1] + a[k + q + 1] - a[k + q - 1]) * 3 + a[o + q + 1] - a[o + q - 1]) / 16;
                ay = (gy * 9 + (a[o + W] - a[o - W] + a[k + q + W] - a[k + q - W]) * 3 + a[o + q + W] - a[o + q - W]) / 16;
              }
              let u = Math.floor(x + ax * BEND + sx * 4 + 0.5);
              let v = Math.floor(y + ay * BEND + sy * 4 + 0.5);
              u = u < 0 ? 0 : u >= w ? w - 1 : u;
              v = v < 0 ? 0 : v >= h ? h - 1 : v;
              const c = under[v * w + u];
              const th = BAYER[(y & 7) * 8 + (x & 7)] - 0.5;
              let leaf = 0;
              let step = 1.5 + (ax * SUN.x + ay * SUN.y) * GLINT + th * DITHER;
              if (sky > 0.2 && c < LAMP0) {
                let mx = Math.floor(x + ax * 40 + sx * 16);
                let my = Math.floor(y + ay * 40 + sy * 16);
                mx = mx < 0 ? 0 : mx >= w ? w - 1 : mx;
                my = my < 0 ? 0 : my >= h ? h - 1 : my;
                const m = mirror[my * w + mx];
                if (!m) step += sky * (0.38 + clouds[((my & 255) << 8) | ((mx + drift) & 255)] * 0.055) - th * (DITHER - SKY_DITHER);
                else if (sky + th * 0.3 > 0.9) leaf = m;
              }
              step = leaf || (step < 0 ? 0 : step > 5 ? 5 : step | 0);
              out[p] = T[step * SHELF + c];
            }
          }
        }
      }
      // ---- gold -----------------------------------------------------------------------
      // A wave of gold that runs over everything: a short one after a round, and at the end one that
      // turns the whole pond to gold until the morning comes back from the middle, a little warmer.
      const wave = { on: false, last: false, x: 0, y: 0, age: 0, far: 1 };
      let warmth = done ? AFTER : ((from || 0) / LAST) * AFTER;
      function goldWave(x, y, last) {
        const far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) + 60; // to the farthest corner
        Object.assign(wave, { on: true, last, x, y, age: 0, far });
        warmth += AFTER / LAST;
        fillTable(tables[2], 1, warmth);
        drop(x, y, 4, last ? 2.2 : 1);
      }
      function goldAt(x, y) {
        const far = Math.hypot(x - wave.x, y - wave.y) - BAYER[((y >> 1) & 7) * 8 + ((x >> 1) & 7)] * 6;
        const behind = (wave.age / (wave.last ? 4.4 : 1.4)) * wave.far - far;
        if (!wave.last) return behind < 0 ? 0 : behind < 18 || (behind > 38 && behind < 50) ? 1 : 2;
        if (far < ((wave.age - 7) / 4) * wave.far) return 2;
        return behind > 78 || (behind > 36 && behind < 58) || (behind > 0 && behind < 16) ? 1 : 0;
      }
      // A ring of dots on the water, from a tap or around the leaf of a hint.
      function dotRing(x, y, r, much, colour = HALO, half = 1.2) {
        const R = Math.ceil(r + 1);
        const [cx, cy] = [Math.round(x), Math.round(y)];
        for (let j = Math.max(-R, -cy); j <= R && cy + j < h; j++) {
          for (let i = Math.max(-R, -cx); i <= R && cx + i < w; i++) {
            const d = Math.hypot(i, j) - r;
            if (d > -half && d < half && BAYER[((cy + j) & 7) * 8 + ((cx + i) & 7)] < much) pic.data[(cy + j) * w + cx + i] = colour;
          }
        }
      }

      // ---- drawing what floats --------------------------------------------------------
      // colour: 0 for its own, WET for its shadow on the water, GILT for gold, DULL for the shade of
      // a wrong tap, or one colour for all of it. much: how many of its pixels, for a soft edge.
      // size: 1 when it is fully grown.
      const [WET, GILT, DULL] = [-1, -2, -3];
      function put(look, x, y, colour = 0, much = 1, size = 1) {
        const { n, dots } = look;
        const m = Math.round(n * size);
        const x0 = Math.round(x) - (m >> 1);
        const y0 = Math.round(y) - (m >> 1);
        for (let j = Math.max(0, -y0); j < m && y0 + j < h; j++) {
          const row = Math.floor(j / size) * n;
          for (let i = Math.max(0, -x0); i < m && x0 + i < w; i++) {
            const c = dots[row + Math.floor(i / size)];
            if (!c || (much < 1 && BAYER[((y0 + j) & 7) * 8 + ((x0 + i) & 7)] > much)) continue;
            const p = (y0 + j) * w + x0 + i;
            const T = wave.on ? tables[goldAt(x0 + i, y0 + j)] : table;
            if (colour === WET) pic.data[p] = T[under[p]];
            else if (colour === DULL) pic.data[p] = T[c]; // from the shelf of the dark side of a wave
            else pic.data[p] = (colour === GILT ? tables[1] : T)[SHELF + (colour > 0 ? colour : c)];
          }
        }
      }
      function drawLotus(t) {
        const hinted = asked > 1 && mode === "play" ? nextLeaf() : -1;
        for (const l of lotus) {
          if (!l.size) continue;
          const x = l.nowX + (l.shiver > 0 ? Math.round(Math.sin(l.shiver * 40) * 1.6) : 0);
          const y = l.nowY + (l.dip > 0 || (pressing && held === l.n) ? 1 : 0);
          put(l.look, x - 1.5, y + 2, WET, 1, l.size);
          // Tapped and right: a gold rim that stays. Tapped and wrong: in the shade until the next
          // tap. Where the leaves do not tell, every tapped one has the same pale rim.
          const tapped = mode === "play" && ((answer ^ todo) >> l.n) & 1;
          const wrong = tapped && verdict() && !((answer >> l.n) & 1);
          put(l.look, x, y, wrong ? DULL : 0, 1, l.size);
          if (l.glow > 0) put(l.look, x, y, GILT, l.glow / 0.5, l.size);
          if (near === l.n) put(l.edge, x, y, STEM0 + 5);
          else if (wrong) put(l.edge, x, y, STONE0);
          else if (mode === "play") put(l.edge, x, y, tapped && !verdict() ? LILY0 + 2 : 0, tapped ? 1 : 0.3 + 0.2 * Math.sin(t * 2.4), l.size);
          if (l.n === hinted) for (let r = 3; r < 9; r += 2) dotRing(x, y, l.r + r + 1.5 * Math.sin(t * 3), 1 - r * 0.09);
          // The flowers that a tap here would flip tremble in a gold edge.
          const touched = near >= 0 && (flips[near] >> l.n) & 1;
          const look = Math.round(l.wide * (l.bloom.looks.length - 1));
          const fx = x + (touched ? Math.round(Math.sin(t * 19 + l.n * 2)) : 0);
          put(l.bloom.looks[look], x - 1, y + 2, PAD0, 1, l.size);
          put(l.bloom.looks[look], fx, y, 0, 1, l.size);
          if (touched) put(l.bloom.edges[look], fx, y);
        }
      }

      // One of the small visitors, turned and at any size. `into` is the picture, or what is under water.
      function stamp(rows, x, y, angle, size, into, shelf) {
        const c = Math.cos(angle) / size;
        const s = Math.sin(angle) / size;
        const R = Math.ceil(10 * size);
        const [x0, y0] = [Math.round(x), Math.round(y)];
        for (let dy = -R; dy <= R; dy++) {
          for (let dx = -R; dx <= R; dx++) {
            if (x0 + dx < 0 || x0 + dx >= w || y0 + dy < 0 || y0 + dy >= h) continue;
            const row = rows[Math.round(Math.abs(dy * c - dx * s))];
            const letter = row && row[Math.round(dx * c + dy * s + row.length / 2 - 0.5)];
            if (!letter || letter === ".") continue;
            const i = (y0 + dy) * w + x0 + dx;
            const T = wave.on ? tables[goldAt(x0, y0)] : table;
            if (into === under) under[i] = DOTS[letter];
            else if (shelf) pic.data[i] = T[SHELF + DOTS[letter]];
            else pic.data[i] = T[under[i]];
          }
        }
      }

      // ---- small rare things ---------------------------------------------------------
      const rare = { kind: -1, next: 0, age: 0, wait: reduced ? 1e9 : 14 };
      const LASTS = [24, 9, 12, 14]; // a dragonfly, the frog, a shower, a cloud
      const rain = [];
      const fly = { x: 0, y: 0, angle: 0, up: 1 };
      const frogs = place.frog.map(([x, y, heading]) => ({ x: x * w, y: y * h, heading }));
      const frog = { at: 0, x: frogs[0].x, y: frogs[0].y, angle: frogs[0].heading, art: FROG, size: S, wet: false };
      function rareThings(dt) {
        if (rare.kind < 0) {
          rare.wait -= dt;
          if (rare.wait > 0 || mode === "cheer" || mode === "glide" || (won >= 0 && won < CIRCLE)) return;
          [rare.kind, rare.age, rare.next] = [rare.next, 0, (rare.next + 1) % 4];
          if (rare.kind === 2 && won < 0) rare.kind = 3; // no rain on somebody who is thinking
          return;
        }
        rare.age += dt;
        const age = rare.age;
        if (rare.kind === 0) {
          // It darts from place to place, stands in the air, sits on a leaf, and leaves.
          const leaf = lotus[won < 0 ? 0 : 2];
          const perch = [leaf.nowX - leaf.r * 0.66, leaf.nowY - leaf.r * 0.2];
          const stops = [
            [w + 20, h * 0.3], [w * 0.8, h * 0.42], [w * 0.66, h * 0.7], perch, perch, [w * 0.72, h * 0.5], [w * 0.55, -30],
          ];
          const legs = [0, 1.8, 3.8, 5.8, 18, 20, 22.5];
          let n = 0;
          while (n < 5 && age > legs[n + 1]) n++;
          const go = smooth(0, n === 3 ? 1 : 0.6, (age - legs[n]) / (legs[n + 1] - legs[n]));
          const [from, to] = [stops[n], stops[n + 1]];
          if (n !== 3) fly.angle += wrap(Math.atan2(to[1] - from[1], to[0] - from[0]) - fly.angle) * Math.min(1, dt * 6);
          fly.x = lerp(from[0], to[0], go);
          fly.y = lerp(from[1], to[1], go) + (n === 3 ? 0 : Math.sin(age * 5) * 1.2);
          fly.up = n === 3 ? 0 : n === 2 ? 1 - go : n === 4 ? go : 1;
        } else if (rare.kind === 1) {
          const [from, to] = [frogs[frog.at], frogs[1 - frog.at]];
          const dive = [from.x + (homeX - from.x) * 0.3, from.y + (homeY - from.y) * 0.3];
          const hop = (ax, ay, bx, by, at) => {
            [frog.x, frog.y, frog.angle] = [lerp(ax, bx, at), lerp(ay, by, at), Math.atan2(by - ay, bx - ax)];
            frog.size = S * (1 + 0.5 * Math.sin(at * Math.PI));
            frog.art = LEAP;
          };
          const wasWet = frog.wet;
          const shore = [lerp(to.x, dive[0], 0.35), lerp(to.y, dive[1], 0.35)];
          frog.wet = age > 0.55 && age < 7;
          if (age <= 0.55) hop(from.x, from.y, dive[0], dive[1], age / 0.55);
          else if (frog.wet) {
            hop(dive[0], dive[1], shore[0], shore[1], smooth(0.4, 6.6, age));
            frog.size = S;
            frog.art = Math.sin(age * 5) > 0 ? LEAP : FROG;
          } else if (age < 7.4) hop(shore[0], shore[1], to.x, to.y, (age - 7) / 0.4);
          else [frog.x, frog.y, frog.angle, frog.art, frog.size] = [to.x, to.y, to.heading, FROG, S];
          if (wasWet !== frog.wet) drop(frog.x, frog.y, frog.wet ? 3 : 2, frog.wet ? 1.9 : 0.8);
        } else if (rare.kind === 2) {
          const much = smooth(0, 3, age) * smooth(11, 8, age) * 17 * dt * (px / 144000);
          for (let n = much; n > roll(); n--) {
            const [x, y] = [roll() * w, roll() * h];
            drop(x, y, 1.9, 0.75);
            if (rain.length > 9) rain.shift();
            rain.push(Math.floor(y) * w + Math.floor(x));
          }
        }
        if (rare.age < LASTS[rare.kind]) return;
        if (rare.kind === 1) frog.at = 1 - frog.at;
        rare.kind = -1;
        rare.wait = RARE - 12 + roll() * 8;
        rain.length = 0;
      }
      let filled = 1;
      function changeLight(dt) {
        const dull = [1, 1, 0.5, 0.25][rare.kind] || 1;
        sun += ((rare.age > LASTS[rare.kind] - 4 ? 1 : dull) - sun) * dt * 0.8;
        if (wave.on || Math.abs(sun - filled) < 0.02) return;
        filled = sun;
        fillTable(table, sun, warmth);
      }

      fillTable(table, 1, warmth);
      fillTable(tables[1], 1, 0.92);
      if (!done) begin();
      lotus.forEach((l, i) => {
        if (done) [l.toX, l.toY] = [place.rest[i][0] * w, place.rest[i][1] * h];
        else if (!inRound(i)) return;
        [l.x, l.y, l.size] = [l.toX, l.toY, 1];
      });
      moveLotus(0, 0);
      drop(w * 0.7, h * 0.4, 3, 1.2);
      for (let i = 0; i < 40; i++) stepWater(WAVE_LIFE);
      drop(w * 0.36, h * 0.6, 3, 1);
      for (let i = 0; i < 25; i++) stepWater(WAVE_LIFE);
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
          play(pointer, dt);
          moveLotus(t, dt);
          if (pointer) { // a furrow from the last place to this one, in small steps
            const steps = Math.ceil(Math.hypot(pointer.dx, pointer.dy) / 4);
            for (let n = 0; n < steps; n++) drop(pointer.x - (pointer.dx * n) / steps, pointer.y - (pointer.dy * n) / steps, 2.1, 0.1);
            [mouse.x, mouse.y] = [pointer.x, pointer.y];
          }
          mouse.on = clamp(mouse.on + (pointer ? dt / 2 : -dt / 3));
          if (won >= 0) {
            won += dt;
            if (won > 5 && !speck.told) {
              speck.told = true;
              found(speck.x, speck.y);
            }
            if (won > 13 && won - dt <= 13) lotus.forEach((l, i) => ([l.toX, l.toY] = [place.rest[i][0] * w, place.rest[i][1] * h]));
          }
          if (wave.on && (wave.age += dt) > (wave.last ? 12 : 1.8)) {
            wave.on = false;
            fillTable(table, sun, warmth);
          }
          clock += dt;
          for (; clock >= 1 / 60; clock -= 1 / 60) stepWater(WAVE_LIFE);
          rareThings(dt);
          changeLight(dt);
          for (const k of shoal) think(k, dt);
          thinkOld(dt);
          for (const k of all) pose(k);
          if (!half) {
            shade.fill(0);
            for (const k of all) shadowOf(k);
            for (const l of lotus) if (l.size) softSpot(shade, l.nowX - SUN.x * 17 * S, l.nowY - SUN.y * 17 * S, l.r * l.size, 1);
          }
          throwLight(half, t, 1);
          paintFloor(half);
          half = 1 - half;
          under.set(floor);
          if (old.bones) for (let n = 3; n < old.bones; n += 7) warmFloor(old.px[n], old.py[n], 52 * S);
          else warmFloor(lotus[0].nowX, lotus[0].nowY, lotus[0].r + (5 + 24 * part()) * S); // it sleeps there
          if (frog.wet) stamp(LEAP, frog.x, frog.y, frog.angle, S, under);
          all.sort((a, b) => b.depth - a.depth);
          for (const k of all) drawKoi(k);
          paintStems();
          paintSurface(t);

          for (const leaf of fallenOnes) {
            driftLeaf(leaf, dt);
            const look = fallen[((Math.round((leaf.turn / TAU) * 24) % 24) + 24) % 24];
            put(look, leaf.x - 1, leaf.y + 2, WET);
            put(look, leaf.x, leaf.y);
          }
          for (const { x, y, r, age, kind } of rings) {
            if (kind !== "gold") dotRing(x, y, r + age * (kind === "grey" ? 24 : 40) * S, 1.3 - age * 1.3, kind === "grey" ? GREY : PALE, 1.6);
            else for (const lag of [0, 11]) dotRing(x, y, r + 4 + age * 52 * S - lag, 1.6 - age * 1.5, HALO, 1.9);
          }
          if (rare.kind === 0) stamp(DRAGONFLY, fly.x - 14 * S * fly.up, fly.y + 18 * S * fly.up, fly.angle, 1, pic, false);
          drawLotus(t);
          for (let n = food.length - 1; n >= 0; n--) {
            const f = food[n];
            f.age += dt;
            if (f.age > 25) food.splice(n, 1);
            else for (let k = 0; k < 4; k++) pic.set(f.x + (k & 1), f.y + (k >> 1), table[SHELF + STAMEN0 + [2, 1, 1, 0][k]]);
          }
          if (!frog.wet) stamp(frog.art, frog.x, frog.y, frog.angle, frog.size, pic, true);
          if (rare.kind === 0) stamp(DRAGONFLY, fly.x, fly.y, fly.angle, 1, pic, true);
          for (const i of rain) pic.data[i] = table[SHELF + LILY0 + 4];
          if (won >= 0) drawSpeck(t, dt);
          pic.show();
        },
        press(x, y) {
          if (mode === "play" && leafAt(x, y) >= 0) {
            held = leafAt(x, y);
            pressing = true;
            return;
          }
          for (let n = 0; n < 9 && food.length < 40; n++) { // a pinch of food on open water
            const [a, r] = [roll() * TAU, Math.sqrt(roll()) * 20 * S];
            const fx = clamp(x + Math.cos(a) * r, 4, w - 5);
            const fy = clamp(y + Math.sin(a) * r, 4, h - 5);
            if (!keep[cell(fx, fy)]) continue;
            food.push({ x: fx, y: fy, age: 0 });
            drop(fx, fy, 1.2, 0.7);
          }
        },
        goal: () => ({ round, of: LAST, part: round === LAST || mode === "cheer" ? 1 : part() }),
        help(level) {
          asked = level;
          if (!closed) return ""; // the round is won
          if (level > 1) {
            const more = bits(todo) - 1;
            return more > 0 ? `tap the glowing leaf, then ${more} more` : "tap the glowing leaf";
          }
          if (!level) {
            return ["tap the leaves until all the flowers are open", "a tap flips that flower and every joined one", "open all eight: now only the lamp tells you"][round];
          }
          if (todo & ~answer) return verdict() ? "the dark leaf was a wrong tap: tap it again" : "one tap too many: tap one of the pale rims again";
          if (!round) return "a tap flips that flower and every joined one";
          if (todo === answer) return "begin with the leaf that has the most stems";
          return [
            "one left: tap beside it, on a side with two leaves",
            `tap the closed flower without a ${verdict() ? "gold" : "pale"} rim`,
          ][bits(closed) - 1] || "no leaf needs two taps: try one without a rim";
        },
        // Where the little hand goes: to the next right leaf.
        demo(level) {
          if (mode !== "play" || level === 1 || nextLeaf() < 0) return null;
          const { nowX: x, nowY: y } = lotus[nextLeaf()];
          return [[x + 30, y + 36], [x, y], [x, y, true], [x, y, true]];
        },
        again() {
          if (mode === "play") reset();
        },
      };
    },
  });
})();
