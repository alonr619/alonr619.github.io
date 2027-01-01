// One big old tree on a hill, and the year around it. The puzzle: turn the year back and forth to
// climb. A blossom, a leaf, an apple and a cushion of snow only carry the light in their season.
//
// Everything is painted in roles ("the third green", "the lit side of the second hill"), and the
// season decides which colour each role has right now.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, fbm, hex, pack, BAYER, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const YEAR = 96; // seconds, once the puzzle is solved and the year runs by itself
  const SEASONS = [15.5, 45, 70, 90.5]; // where it stops while somebody turns it. In hundredths of a year, like every date here
  const EVENINGS = [28.2, 55.8, 79.3, 95.5]; // and the light it has then in the last round
  const LEAVES = 0.27; // for each art pixel a tuft covers
  const REACH = 15; // how far from the middle of a perch a tap still counts, in art pixels
  const TURN = 2.2; // seasons a second, at most
  const WIND = { calm: 0.15, pointer: 0.02, travels: 135, reach: 36 };
  const CELL = 12; // the wind is worked out on squares this big

  // What happens when, in hundredths of a year from the end of winter.
  const DATES = {
    bud: [3, 10], bloom: [9.5, 15], shed: [19.5, 29], sprout: [21, 30], turn: [61, 71],
    fall: [71.5, 84], snowfall: [83.5, 92.5], thaw: [0, 6], fireflies: [53, 64],
  };

  // ---- colours -----------------------------------------------------------
  // The year goes from one of these moments to the next. The rows are the sky from top to
  // bottom; clouds from shadow to light, and the hills (light, shade; light, shade; light, shade,
  // woods) from far to near; the meadow from dark to light, and the tall grass in front.
  // Leaves, bark, people and so on have daylight colours (THINGS), which `air` tints:
  // multiplied by the first colour, then mixed with the second as much as the number says.
  // light: where it comes from. cast: how far shadows lean right and down, and how dark.
  const FRESH = "#2c7550 #4f9a4c #86c04c #bcdc5e #eef59a";
  const DEEP = "#113c40 #1b5843 #347a40 #66a340 #b4d04e";
  const TIRED = "#2b4238 #4a613a #747f3c #a3a146 #d3c65e";
  const MOMENTS = [
    { // the thaw: wet, pale and clear
      at: [3], green: FRESH, air: ["#f4f0f4", "#8fa3c4", 0.06], light: [-0.75, -0.66], cast: [0.7, 0.16, 0.8],
      colours: `#7598c8 #8dacd4 #a7c0dd #c1d3e2 #d9e0e0 #efe7d6 #fdf0cb
        #a6b3d0 #c5cddf #e6e7e8 #fff8e6  #b3c0d6 #a2b0cd #adb3b4 #919cac #aeab84 #868f7a #67726e
        #47524a #69724f #95965a #c0b76c #e4d692  #2a383b #404f43 #6d6d42 #b5a866`,
    },
    { // blossom
      at: [14, 23.5], green: FRESH, air: ["#ffffff", "#ffffff", 0], light: [-0.7, -0.71], cast: [0.55, 0.16, 1.5],
      colours: `#3f93d6 #58a6e0 #76bae8 #97ceee #b9e0f1 #d8eeee #f4f7e2
        #a8bfe4 #cbdaf0 #edf3fa #fffef6  #a4cbe2 #92badb #8cc2b6 #75abb2 #94c67c #67a67e #478676
        #2c7459 #489656 #78b852 #aad358 #dcec7c  #1b4f49 #2a7050 #5aa44e #c0e068`,
    },
    { // a rose evening
      at: [28.5], green: FRESH, air: ["#ffd8cc", "#5a4a94", 0.2], light: [-0.95, -0.3], cast: [1.25, 0.16, 1.2],
      colours: `#4a5cac #6e74bc #9a8cc8 #c8a4ca #edbac0 #ffd2b0 #ffecb2
        #8f86c2 #c49cc8 #f6b7bd #ffe3c2  #ab98c8 #9886bc #8c88b4 #7374a6 #73918c #577481 #3e5a72
        #284a5c #3a6662 #5e8b66 #98b06f #e2d58c  #17344a #23504f #3f7258 #b4be78`,
    },
    { // a short spring night
      at: [32], green: FRESH, air: ["#5f7ab8", "#142560", 0.34], light: [0.5, -0.86], cast: [-0.4, 0.15, 0.7], stars: 0.8,
      colours: `#0e1a4e #14255f #1c3271 #274382 #365893 #4b71a3 #688db0
        #1e3069 #2b4581 #41619b #6a8cb9  #2d4a83 #264179 #223e6d #1c3563 #1c3c5b #163150 #112844
        #0d2444 #133150 #1d455c #2d5d6a #4d807e  #08162f #0d2240 #15344d #315f68`,
    },
    { // summer
      at: [38, 51], green: DEEP, air: ["#ffffff", "#ffffff", 0], light: [-0.62, -0.78], cast: [0.4, 0.17, 1.7],
      colours: `#2272c8 #3488d6 #4fa0e2 #70b7ea #96cdf0 #bce1f2 #dff1ee
        #86a9da #b7cfec #e8f1f9 #ffffff  #7fb4dc #6ea3d2 #6cae9e #53919a #74ae50 #488a56 #2c6853
        #195340 #2b7243 #559843 #8dbb46 #c9d95a  #0e3937 #185340 #3b7f40 #aec750`,
    },
    { // the long summer evening
      at: [56], green: DEEP, air: ["#ffcca4", "#3a3a7c", 0.2], light: [-0.96, -0.27], cast: [1.4, 0.16, 1.3],
      colours: `#2f4c94 #5064a6 #817cb0 #bb93ac #eeaa96 #ffc87e #ffea98
        #6b6bab #a981ab #f2a18e #ffd998  #9186b4 #7e77aa #6a779d #566691 #527d70 #3d6269 #2b4a5c
        #173a4b #255651 #48774f #8d9a4e #e8c260  #0d2638 #153d42 #2f5d48 #b4a851`,
    },
    { // summer night
      at: [60, 62], green: DEEP, air: ["#4f70a6", "#0d1e52", 0.36], light: [0.5, -0.86], cast: [-0.4, 0.15, 0.6], stars: 1,
      colours: `#080f38 #0c1848 #122458 #1a3369 #25487b #35628d #50809b
        #14265a #1f3a72 #34558c #5a7dab  #223e69 #1c3661 #193657 #142d4d #13344a #0f2a40 #0b2135
        #081d32 #0d2b3e #143d48 #205452 #3d7463  #050f23 #091b31 #102b3b #28534e`,
    },
    { // autumn, a clear gold day
      at: [66.5, 75], green: TIRED, air: ["#fffaf0", "#ffffff", 0], light: [-0.82, -0.57], cast: [0.8, 0.17, 1.4],
      colours: `#3a83c4 #589dd0 #7eb7da #a5cfe0 #cae1de #e9eacc #fcf2c4
        #a3b9d6 #ccd8e3 #f4f1e4 #fffef2  #a3bfd6 #90adcb #b8b28a #97987f #dbb45c #b48c50 #87684a
        #5a4835 #87703a #b99a44 #e2c156 #fae78e  #3d2d2c #6b4b30 #a97d38 #f5d274`,
    },
    { // when the sun has just gone, in spring and in summer
      at: [30.3, 58.3], green: DEEP, air: ["#b08fae", "#2c2f74", 0.3], light: [-0.6, -0.6], cast: [0.6, 0.16, 0.5], stars: 0.35,
      colours: `#1b2a66 #2c3a7c #4c4d92 #7a639f #ab7ba2 #dd9a9a #ffc79c
        #3d3f7e #6a5590 #a4709a #e29a98  #5f63a0 #4f5592 #474f88 #394378 #365470 #28415f #1c3050
        #13294a #1c3d52 #2f5a5c #57796a #9c9c78  #0a1c36 #12303f #244a4c #6b8068`,
    },
    { // the last red evening
      at: [79.5], green: TIRED, air: ["#ffc49c", "#4a2a60", 0.14], light: [-0.96, -0.28], cast: [1.5, 0.16, 1.3],
      colours: `#374380 #5d5692 #8e699c #c57d95 #f2977c #ffbc67 #ffe48c
        #705b98 #b06e93 #f48c72 #ffcd7c  #8c76a4 #7a6793 #816487 #69507a #985b4a #724149 #4c2f42
        #3a2a40 #603d42 #935d42 #d08b46 #ffcb6a  #241a32 #3c263a #6d4338 #e09648`,
    },
    { // bare and grey
      at: [83], green: TIRED, air: ["#dedeea", "#6b7898", 0.14], light: [-0.6, -0.8], cast: [0.5, 0.15, 0.3],
      colours: `#66769c #7b8aac #949fb9 #adb4c5 #c6c8cd #ded9d0 #f2e7d2
        #7a86a5 #99a2b9 #bfc3cd #e9e3d7  #a3acc0 #919cb4 #90949b #7b808d #8d8271 #6e6864 #504e55
        #3e3d43 #5b554d #7f7359 #a7976b #d0bf8d  #27282f #3d3a3b #665947 #b09d6f`,
    },
    { // snow, and a bright white sky
      at: [87, 90.5], green: TIRED, air: ["#e6ecfa", "#a9c0e0", 0.12], light: [-0.6, -0.8], cast: [0.6, 0.16, 0.7],
      snow: "#86a3d2 #adc4e6 #d0dff3 #edf4fc #ffffff",
      colours: `#8fb0d8 #a5c0e1 #bad0e8 #ceddec #dfe8ef #eef1ee #fbf7ea
        #b0c4de #c9d8e9 #e3ecf4 #fafbfb  #b9cade #a6bad4 #b6c7da #98adc8 #d3dfeb #96a9c0 #5f748e
        #5a5d68 #7a7670 #a09578 #c4b78f #e2d8b4  #38435a #5a6474 #8d866a #d3c391`,
    },
    { // one cold blue evening
      at: [94.5, 97.5], green: TIRED, air: ["#6c86c6", "#1b2b6e", 0.28], light: [0.85, -0.5], cast: [-1.2, 0.17, 1], stars: 0.6,
      snow: "#22397e #37559a #587bb8 #8bb0dc #d3e6f6",
      colours: `#122060 #1b2f75 #28448c #3b60a3 #5a84ba #8aabcc #c9c8d4
        #304e90 #4a6da9 #7a9cc6 #bac8da  #6083b9 #5173ab #4a6aa3 #3b5894 #5878ac #344e85 #20366b
        #1f2f62 #33467a #546691 #8290ac #b3bccb  #111c48 #1f3168 #3d5486 #8d9eb9`,
    },
  ];
  const THINGS = {
    snow: "#86a3d2 #adc4e6 #d0dff3 #edf4fc #ffffff",
    green: FRESH,
    gold: "#8c4a26 #c47c22 #eaa82a #fbd048 #fff394",
    rust: "#5c1e2e #94302a #c84c26 #ec782c #fdb04e",
    bloom: "#9c6496 #cf8cb6 #f0b2cb #fdd8e0 #fffaf4",
    bark: "#271b28 #453037 #6b4c42 #997355 #d4b080",
    haze: "#7d6a70 #a08c86",
    other: "#d8433c #3f6fae #f3c9a0 #3a2632 #e8772e #fff4e2 #2b2637 #cfa25e",
  };
  // These shine by themselves, so nothing tints them: sun, moon and its seas, stars, fireflies,
  // a window, the lost light and its halo; wood and blossom lit from inside, and grass by them; then
  // the perches, four colours each: blossom, leaf, apple, snow, bare wood, golden leaf; and their edge
  const LAMPS = `#fff6c8 #fdf3d6 #d9cdbd #fdfbe8 #9fb4dc #f6ff9a #a8c85a #ffd27a #fffae6 #f5d391
    #7c3a34 #c8703a #f3ad54 #ffdd8e #fffae6  #a8557e #ea8f9c #ffbfae #ffe4c6 #fffdf0  #2f5a50 #6d8f55 #c9b866
    #6a3a60 #e87fae #ffc4da #fff6fa  #1e5038 #4fae3f #a4e04e #f2ffa0  #6a2026 #c22a34 #f04a3c #ffd9b0
    #3f5f96 #8fb8ee #dcecff #ffffff  #3a2030 #80523a #c08a56 #f0c890  #7c4a1a #dc9a20 #ffd84a #fff4a8  #140d1e`;

  // The roles, each group starting where the one before ends. 0 is nothing.
  const [SKY, CLOUD, FAR, GROUND, FRONT, SNOW, GREEN, GOLD, RUST, BLOOM, BARK, HAZE] =
    [1, 8, 12, 19, 24, 28, 33, 38, 43, 48, 53, 58];
  const [RED, BLUE, SKIN, HAIR, FOX, WHITE, BIRD, STRAW] = [60, 61, 62, 63, 64, 65, 66, 67];
  const [SUN, MOON, MOONSEA, STAR, DIMSTAR, FLY, DIMFLY, WINDOW] = [68, 69, 70, 71, 72, 73, 74, 75];
  const [LIGHT, HALO, LITWOOD, LITBLOOM, LITGRASS, PERCH, EDGE, ROLES] = [76, 77, 78, 83, 88, 91, 115, 116];
  const [WOOD, GOLDEN] = [4, 5]; // after the four seasons
  const SHADED = Uint8Array.from({ length: ROLES }, (_, i) => i); // what a cloud's shadow makes of them
  for (const lit of [FAR, FAR + 2, FAR + 4, FAR + 5]) SHADED[lit] = lit + 1;

  const list = (text) => text.trim().split(/\s+/).map(hex);
  const PALETTES = MOMENTS.map(({ colours, green, snow, air }) => {
    const [times, into] = [hex(air[0]), hex(air[1])];
    const tint = (c) => c.map((v, i) => lerp((v * times[i]) / 255, into[i], air[2]));
    const things = Object.entries(THINGS).flatMap(([name, text]) => {
      if (name === "snow" && snow) return list(snow);
      return list(name === "green" ? green : text).map(tint);
    });
    return [[0, 0, 0], ...list(colours), ...things, ...list(LAMPS)];
  });
  const NIGHT = 3; // the moment that the tree shines in when the light comes home
  // Every date with its moment, and one more on both sides so that the year is a ring.
  const STOPS = MOMENTS.flatMap((m, i) => m.at.map((at) => ({ at, i })));
  STOPS.sort((a, b) => a.at - b.at);
  STOPS.unshift({ at: STOPS.at(-1).at - 100, i: STOPS.at(-1).i });
  STOPS.push({ at: STOPS[1].at + 100, i: 0 });

  // ---- the tree ----------------------------------------------------------
  // Drawn by hand, in art pixels from the foot of the trunk: the big limbs, with how thick they
  // are at both ends, and the masses of leaves [x, y, half width, half height, behind or before].
  const LIMBS = [
    { r: [13, 10], at: [[1, 6], [-3, -14], [3, -36], [-1, -58]] },
    { r: [9.5, 1.6], at: [[-1, -54], [5, -80], [-5, -104], [4, -130], [-3, -156], [3, -182]] },
    { r: [7.5, 1.4], at: [[2, -50], [22, -65], [48, -69], [76, -65], [102, -72], [124, -84]] },
    { r: [8, 1.4], at: [[-2, -52], [-18, -73], [-42, -83], [-60, -101], [-84, -108], [-104, -122]] },
    { r: [5.6, 1.2], at: [[3, -80], [20, -97], [36, -119], [60, -130], [80, -150]] },
    { r: [4.6, 1.2], at: [[-4, -102], [-20, -119], [-31, -141], [-50, -154], [-58, -168]] },
    { r: [4.4, 1.1], at: [[-42, -83], [-62, -80], [-86, -84], [-108, -78], [-124, -84]] },
    { r: [3.6, 1.1], at: [[2, -128], [18, -143], [24, -164], [40, -178]] },
    { r: [3.6, 1], at: [[48, -69], [66, -84], [88, -96], [108, -112]] },
    { r: [3, 1], at: [[-60, -101], [-68, -120], [-82, -138]] },
    { r: [4.6, 2.6], at: [[-6, -36], [-15, -43], [-19, -51]] }, // an old broken stump
    { r: [8, 1.5], at: [[-7, -9], [-17, -1], [-34, 3]] }, // roots
    { r: [8, 1.5], at: [[7, -9], [18, 0], [37, 3]] },
    { r: [6, 2], at: [[2, -8], [6, 3], [13, 7]] },
  ];
  const BARE = 10; // from this limb on nothing grows on them
  const CLUMPS = [
    [4, -188, 33, 19, 1], [-34, -170, 31, 19, 0], [42, -172, 32, 18, 0], [-66, -147, 33, 19, 1],
    [78, -150, 35, 20, 1], [14, -152, 32, 17, 1], [-22, -136, 29, 16, 0], [44, -128, 31, 15, 0],
    [-100, -122, 31, 17, 1], [110, -116, 32, 17, 1], [-56, -114, 27, 13, 1], [-118, -86, 27, 13, 0],
    [128, -86, 28, 13, 1], [76, -96, 27, 12, 0], [-84, -90, 22, 10, 1], [8, -118, 22, 10, 0],
  ];
  const HOLE = [-2, -32]; // in the trunk. Someone lives there
  const ROPES = [58, 70]; // where the swing hangs from the long limb

  // ---- the three ways up -------------------------------------------------
  // Perches [x, y, the seasons it is there in], 0 to 3 from spring to winter. "" is bare wood, which
  // is always there and safe. The way up is the first `way` of them in this order, from the root to
  // the nest; the others lead nowhere. links: between which ones one can hop.
  const ROUTES = [
    {
      way: 5, links: "0-1 1-2 2-3 3-4",
      perches: [[2, -14, ""], [-22, -54, "0"], [-42, -85, ""], [-70, -107, "1"], [-99, -124, ""]],
    },
    { // the leaf that turns gold lasts through two seasons. One fork, and back in time once
      way: 8, links: "0-1 1-2 2-3 3-4 4-5 5-6 6-7 2-8 8-9",
      perches: [
        [2, -14, ""], [26, -44, "1"], [43, -71, ""], [66, -92, "12"], [97, -89, "2"], [115, -115, ""], [107, -147, "0"], [76, -158, ""],
        [22, -102, "3"], [47, -129, ""],
      ],
    },
    { // back and forth. The right side is a dead end
      way: 9, links: "0-1 1-2 2-3 3-4 4-5 5-6 6-7 7-8 0-9 9-10 10-11 11-12 12-13",
      perches: [
        [2, -14, ""], [-22, -54, "3"], [-44, -85, ""], [-78, -109, "1"], [-82, -140, "12"], [-52, -158, "2"], [-27, -131, ""],
        [-24, -173, "0"], [9, -141, ""], [26, -50, "0"], [46, -71, ""], [82, -95, "2"], [62, -132, ""], [43, -166, "3"],
      ],
    },
  ];
  const NESTS = ROUTES.map(({ perches, way }) => perches[way - 1]); // no leaf hides them

  // A smooth line through points: calls back with x, y and how far along it is, from 0 to 1.
  function along(points, step, each) {
    const at = (i) => points[clamp(i, 0, points.length - 1)];
    const spans = points.length - 1;
    for (let i = 0; i < spans; i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step);
      for (let j = 0; j < n + (i === spans - 1); j++) {
        const t = j / n;
        const [x, y] = [0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t));
        each(x, y, (i + t) / spans);
      }
    }
  }

  // Nodes are points on branches, each with the node it grew from (`from`). The limbs are the ones
  // above. Twigs then grow towards crumbs of light scattered in the leaf masses, a step at a time,
  // each crumb pulling at the twig nearest to it, until every crumb is reached.
  function growTree(kx, ky, rnd) {
    const k = Math.sqrt(kx * ky);
    const [x, y, r, from, depth, tips] = [[], [], [], [], [], []];
    const add = (...node) => {
      [x, y, r, from, depth, tips].forEach((l, i) => l.push(node[i]));
      return x.length - 1;
    };
    const nearest = (px, py) => {
      let [best, at] = [1e9, 0];
      for (let i = 0; i < x.length; i++) {
        const d = (x[i] - px) ** 2 + (y[i] - py) ** 2;
        if (d < best) [best, at] = [d, i];
      }
      return at;
    };
    const growing = []; // the nodes twigs may start from
    LIMBS.forEach((limb, l) => {
      let last = -1;
      along(limb.at.map(([a, b]) => [a * kx, b * ky]), 2, (px, py, t) => {
        if (last < 0) last = l ? nearest(px, py) : 0;
        let thick = lerp(limb.r[0], limb.r[1], t ** 0.8) * k;
        if (l === 0) thick *= 1 + 0.55 * Math.exp(-t * 9); // the foot is wider
        last = add(px, py, thick, last, 0, 0);
        // Only now and then, or the limbs would look like combs
        if (l > 0 && l < BARE && t > 0.3 && (t === 1 || rnd() < 0.17)) growing.push(last);
      });
    });
    const hand = x.length;

    const crumbs = [];
    for (const [cx, cy, rx, ry, z] of CLUMPS) {
      for (let n = (rx * ry * kx * ky) / 4.5; n > 0; n--) {
        const [a, d] = [rnd() * TAU, Math.sqrt(rnd())];
        crumbs.push({ x: (cx + Math.cos(a) * d * rx) * kx, y: (cy + Math.sin(a) * d * ry) * ky, z, node: 0, d: 1e9 });
      }
    }
    const look = (i) => {
      for (const c of crumbs) {
        const d = (x[i] - c.x) ** 2 + (y[i] - c.y) ** 2;
        if (d < c.d) [c.d, c.node] = [d, i];
      }
    };
    growing.forEach(look);
    const STEP = 2.6;
    for (let round = 0; round < 90 && crumbs.length; round++) {
      const pulls = new Map();
      for (const c of crumbs) {
        const p = pulls.get(c.node) || [0, 0, 0];
        const d = Math.sqrt(c.d) + 1e-3;
        pulls.set(c.node, [p[0] + (c.x - x[c.node]) / d, p[1] + (c.y - y[c.node]) / d, c.z]);
      }
      for (const [i, [px, py, z]] of pulls) {
        const f = from[i];
        const own = Math.hypot(x[i] - x[f], y[i] - y[f]) || 1;
        const pull = Math.hypot(px, py) || 1;
        // Twigs keep their direction for a while, wander a little, and like to rise
        const dx = px / pull + (1.15 * (x[i] - x[f])) / own + (rnd() - 0.5) * 0.6;
        const dy = py / pull + (1.15 * (y[i] - y[f])) / own + (rnd() - 0.5) * 0.6 - 0.12;
        const d = Math.hypot(dx, dy) || 1;
        look(add(x[i] + (dx / d) * STEP, y[i] + (dy / d) * STEP, 0, i, z, 0));
      }
      for (let i = crumbs.length - 1; i >= 0; i--) if (crumbs[i].d < 9) crumbs.splice(i, 1);
    }
    // A branch is as thick as all the twigs it carries need
    for (let i = x.length - 1; i >= hand; i--) {
      tips[i] = tips[i] || 1;
      r[i] = Math.min(0.42 * tips[i] ** 0.42, 2.6 * k);
      tips[from[i]] += tips[i];
    }
    for (let i = hand; i < x.length; i++) r[i] = Math.min(r[i], r[from[i]] * 0.92);
    return {
      count: x.length, hand,
      x: Float32Array.from(x), y: Float32Array.from(y), r: Float32Array.from(r),
      from: Int32Array.from(from), depth: Int8Array.from(depth), tips: Float32Array.from(tips),
    };
  }

  // Leaves sit in tufts, and tufts in the big masses, so that light falls on round things and
  // not on noise. nx, ny say where each leaf looks; tuft and height decide when it changes.
  function growLeaves(tree, kx, ky, rnd) {
    const leaves = [];
    CLUMPS.forEach(([cx, cy, rx, ry, z]) => {
      [cx, rx, cy, ry] = [cx * kx, rx * kx, cy * ky, ry * ky];
      const tufts = [];
      const size = Math.max(6, 9.5 * Math.sqrt(kx * ky));
      for (let tries = 0; tries < 160; tries++) {
        const [a, d] = [rnd() * TAU, Math.sqrt(rnd())];
        const [tx, ty] = [Math.cos(a) * d, Math.sin(a) * d];
        const [px, py] = [cx + tx * (rx - size * 0.5), cy + ty * (ry - size * 0.2)];
        if (tufts.some((t) => Math.hypot(t.px - px, (t.py - py) * 1.5) < size * 0.95)) continue;
        tufts.push({ px, py, tx, ty, r: size * (0.8 + rnd() * 0.5), luck: rnd() });
      }
      tufts.sort((a, b) => a.py - b.py); // lower ones hang over the shadows of the higher ones
      tufts.forEach((t, order) => {
        const near = [];
        for (let i = tree.hand; i < tree.count; i++) {
          if (Math.abs(tree.x[i] - t.px) < t.r * 1.8 && Math.abs(tree.y[i] - t.py) < t.r * 1.6) near.push(i);
        }
        if (!near.length) return;
        const [wide, high] = [t.r * 1.25, t.r * 0.85];
        const mine = [];
        for (let n = wide * high * Math.PI * LEAVES; n > 0; n--) {
          const a = rnd() * TAU;
          const d = Math.sqrt(rnd()) * (1 + 0.22 * Math.sin(a * 5 + t.luck * 40)) * (rnd() < 0.06 ? 1.25 : 1);
          const [ox, oy] = [Math.cos(a) * d, Math.sin(a) * d];
          const [x, y] = [t.px + ox * wide, t.py + oy * high];
          if (NESTS.some((n) => Math.hypot((x / kx - n[0]) / 15, (y / ky - n[1] + 3) / 10) < 1)) continue;
          let [best, node] = [1e9, 0];
          for (let j = 0; j < near.length; j++) {
            const dx = tree.x[near[j]] - x;
            const dy = tree.y[near[j]] - y;
            const far = dx * dx + dy * dy;
            if (far < best) [best, node] = [far, near[j]];
          }
          mine.push({
            x, y, node, z, order, tuft: t.luck,
            nx: 0.62 * ox + 0.3 * t.tx + (0.28 * x) / (130 * kx),
            ny: 0.62 * oy + 0.36 * t.ty + (0.3 * (y + 130 * ky)) / (75 * ky),
            flowers: rnd() < 0.66,
            extra: (rnd() - 0.5) * 0.16 + (z ? 0.02 : -0.13),
            height: clamp((-y / ky - 70) / 130),
          });
        }
        leaves.push(...mine.sort((a, b) => b.ny - a.ny)); // the dark ones first
      });
    });
    return leaves.sort((a, b) => a.z - b.z); // the masses behind the branches first
  }

  // ---- the land and the sky ------------------------------------------------
  // A soft pattern that repeats every 256 by 64 pixels: soft(x, y) is between -1 and 1. Gusts,
  // the shadows of clouds and the lie of the meadow all come from it.
  const pattern = new Float32Array(256 * 64);
  for (const [across, down, much, rnd] of [[8, 6, 0.75, random(8)], [18, 13, 0.4, random(9)]]) {
    const knots = Float32Array.from({ length: across * down }, () => rnd() * 2 - 1);
    for (let i = 0; i < pattern.length; i++) {
      const [x, y] = [((i & 255) / 256) * across, ((i >> 8) / 64) * down];
      const [xi, yi, fx, fy] = [x | 0, y | 0, smooth(0, 1, x % 1), smooth(0, 1, y % 1)];
      const knot = (a, b) => knots[((yi + b) % down) * across + ((xi + a) % across)];
      pattern[i] += much * lerp(lerp(knot(0, 0), knot(1, 0), fx), lerp(knot(0, 1), knot(1, 1), fx), fy);
    }
  }
  const soft = (x, y) => pattern[((y & 63) << 8) + (x & 255)];

  // A heap of round puffs on a flat floor. `inside` is how deep in the cloud a pixel is, so that
  // clouds can grow and melt away from their edges.
  function growCloud(w, h, rnd) {
    const [front, tone, inside] = [0, 1, 2].map(() => new Float32Array(w * h));
    const seed = rnd() * 99;
    for (let n = 0; n < 110; n++) {
      const u = rnd() * 2 - 1;
      const top = (1 - u * u) ** 0.8 * (0.62 + 0.6 * noise(u * 2.2 + seed));
      const up = rnd() ** 0.8 * Math.max(0, top);
      const r = h * (0.09 + 0.2 * rnd() ** 2) * (1.15 - 0.4 * up);
      const [cx, cy] = [w / 2 + u * (w / 2 - r - 1), h - r * 0.55 - up * (h - 1.6 * r)];
      for (let y = Math.max(0, Math.ceil(cy - r)); y < Math.min(h, cy + r); y++) {
        for (let x = Math.max(0, Math.ceil(cx - r)); x < Math.min(w, cx + r); x++) {
          const dx = (x - cx) / r;
          const dy = (y - cy) / r;
          const i = y * w + x;
          const d = dx * dx + dy * dy;
          if (d >= 1) continue;
          const z = 100 + cy * 0.6 + Math.sqrt(1 - d) * r;
          inside[i] += (1 - d) * 0.3;
          if (z < front[i]) continue;
          front[i] = z;
          tone[i] = 0.66 - 0.26 * dx - 0.34 * dy - 0.62 * (y / h) ** 1.7 + (0.3 * (w / 2 - x)) / w;
        }
      }
    }
    return { w, h, inside, tone };
  }

  // Thin high streaks.
  function growVeil(w, h, rnd) {
    const [tone, inside] = [new Float32Array(w * h), new Float32Array(w * h)];
    const seed = rnd() * 99;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x / w) * 2 - 1;
        const v = (y / h) * 2 - 1;
        const streak = 0.75 * soft(x * 0.6 + seed, y * 2.4 + x * 0.16) + 0.45 * soft(x * 1.3, y * 5 + x * 0.3 + seed);
        inside[y * w + x] = Math.max(0, 0.75 * (1 - u * u) * (1 - v * v) + streak - 0.12) * 1.4;
        tone[y * w + x] = 0.55 + streak * 0.6 - v * 0.25;
      }
    }
    return { w, h, inside, tone };
  }

  // The hills behind, from the blue ones to the near ones with woods and a small house.
  // The side of every fold that looks to the left is the lit one.
  function paintHills(w, h, horizon, k, houseX, seed) {
    const land = new Uint8Array(w * h);
    const layers = [
      { top: -17, tall: 21, wide: 74, folds: 0.9, role: FAR, blur: 0.5 },
      { top: -3, tall: 13, wide: 105, folds: 1.6, role: FAR + 2, blur: 0.8 },
      { top: 12, tall: 12, wide: 88, folds: 2.4, role: FAR + 4, blur: 1 },
    ];
    layers.forEach(({ top, tall, wide, folds, role, blur }, l) => {
      const skyline = Float32Array.from({ length: w + 440 }, (_, x) => horizon + (top + tall * fbm((x - 420) / (wide * k) + seed + l * 31.7, l * 5, 0, 3) * 1.5) * k);
      const line = (x) => skyline[clamp(Math.round(x) + 420, 0, w + 439)];
      for (let x = 0; x < w; x++) {
        const start = Math.round(line(x));
        for (let y = Math.max(0, start); y < h; y++) {
          const at = x - (y - start) * folds;
          const slope = (line(at - 3) - line(at + 3)) / k + soft(at * 3.6, y * 1.5 + l * 20) * 0.75 * blur;
          land[y * w + x] = role + (slope + (BAYER[(y & 7) * 8 + (x & 7)] - 0.5) * blur < 0);
        }
      }
      const tree = (x, y, r) => {
        for (let dy = -r; dy <= 1; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const [px, py] = [Math.round(x + dx), Math.round(y + dy)];
            if (dx * dx + dy * dy * 0.8 > r * r + 0.4 || px < 0 || px >= w || py >= h) continue;
            land[py * w + px] = l < 2 ? role + 1 : dx + dy < -r * 0.5 ? FAR + 5 : FAR + 6;
          }
        }
      };
      const rnd = random(seed * 10 + l);
      if (l === 0) return;
      for (let n = 0; n < (w / k) * (l === 1 ? 0.09 : 0.05); n++) { // hedges, copses and single trees
        const x = rnd() * w;
        const down = rnd() ** 1.5 * (l === 1 ? 11 : 20) * k;
        const many = rnd() < 0.6 ? 2 + rnd() * 6 : 1;
        for (let m = 0; m < many; m++) {
          const at = x + m * (l + 0.9) * k * 1.4;
          tree(at, line(at) + down + m * 0.35, Math.round((l === 1 ? 0.8 : 1.5 + rnd() * 1.6) * k));
        }
      }
      if (l === 2) {
        const y = Math.round(line(houseX) + 2 * k);
        [".....d...", "..rrrdr..", ".rrrrrrr.", "rrrrrrrrr", ".wwwwwww.", ".wowwdww."].forEach((row, dy) => {
          [...row].forEach((c, dx) => {
            const role = { r: RUST + 2, w: WHITE, o: WINDOW, d: FAR + 6 }[c];
            if (role) land[(y + dy) * w + houseX + dx] = role;
          });
        });
        land.house = y;
      }
    });
    return land;
  }

  // ---- small pictures ------------------------------------------------------
  const INK = { r: RED, b: BLUE, s: SKIN, h: HAIR, f: FOX, w: WHITE, k: BIRD, y: STRAW, m: BARK + 1, n: BARK + 2, l: BARK + 3 };
  const GLOWS = { h: LITWOOD, r: LITWOOD + 1, w: LITWOOD + 4, k: LITWOOD + 4, y: LITWOOD + 3, m: LITWOOD, n: LITWOOD + 1, l: LITWOOD + 2 };
  const FIGURES = {
    walker: [
      ["..hh.", "..hs.", ".rrr.", ".rrrr", ".rrrr", ".rrr.", "..bb.", "..bb.", ".b.b.", ".b..b", "k...k"],
      ["..hh.", "..hs.", ".rrr.", ".rrr.", ".rrrr", ".rrr.", "..bb.", "..bb.", "..bb.", "..bb.", "..kk."],
    ],
    swinging: [[".hh..", ".hs..", ".rrr.", ".rr..", ".bbb.", "...b.", "...k."]],
    reading: [["hh....", "hs....", "rr.ww.", "rrrsw.", "rrbb..", "bbbbbk"]],
    dog: [
      [".....y.", "y....yy", ".yyyyy.", ".yyyyy.", ".y.y.y."],
      [".....y.", ".y...yy", "yyyyyy.", ".yyyyy.", "y.y.y.."],
    ],
    fox: [
      ["..........f.f", "..........fff", "ww......fffhf", "fff.fffffffww", ".ffffffffww..", "...fffffff...", "...h.h..h.h..", "..h..h.h...h."],
      ["..........f.f", "..........fff", "w.......fffhf", "ww..fffffffww", "ffffffffffw..", ".ffffffffff..", "....hh..hh...", "....hh...hh.."],
    ],
    nest: [["y..l.........y...", ".ylyylyylyylyyly.", "yllynyylnyylnylyy", ".ynylynmylynmlyl.", "..mnynlynmynlnm..", "...mmnmnmmnmnm...", ".....m.mm.m......"]],
    robin: [["..hhh...", ".hkhhh..", "yrrrhhh.", ".rrrrhhh", ".rrrrhhh", "..wwrhh."]],
    foxlooking: [["....f.f.", "....fff.", "...fhfhf", "...ffwff", "..ffww..", ".fffww..", "wffffw..", "wwffhh.."]],
  };
  // The perches, which also stand for the seasons on the dial. 0 to 3 are their own colours, y is gold, b wood, g green.
  const picture = (rows) => {
    const [wide, tall] = [Math.max(...rows.map((r) => r.length)), rows.length];
    const has = (x, y) => (rows[y]?.[x] || ".") !== ".";
    const cells = [];
    const layer = [new Map(), new Map()]; // a dark edge around it, and a ring around that
    const sides = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    rows.forEach((row, y) => [...row].forEach((tone, x) => {
      if (tone !== ".") cells.push([x - (wide >> 1), y - (tall >> 1), tone, sides.some(([a, b]) => !has(x + a, y + b))]);
    }));
    const taken = new Set(cells.map(([x, y]) => x + " " + y));
    let last = cells;
    for (const around of layer) {
      for (const [x, y] of last) {
        for (const [a, b] of sides) if (!taken.has(x + a + " " + (y + b))) around.set(x + a + " " + (y + b), [x + a, y + b]);
      }
      for (const key of around.keys()) taken.add(key);
      last = [...around.values()];
    }
    return { cells, edge: [...layer[0].values()], ring: last };
  };
  const PICTURES = [
    [".....33333.....", "....3333222....", "....1332221....", ".3331222221332.", "333321222133222", "333222221322222", "322222yyy222221", "222221yyy222211", ".21113yyy31111.", "..13322233221..", ".3332221222222.", ".3222221222211.", "..22221122211..", "...221112111..."],
    [".......222233", "......2222231", "....223222321", "...2222223221", "...2222232211", "..22222322211", "..2222322211.", "..233322211..", "..223122111..", "..33211111...", ".bb11111.....", "bbb..........", ".b..........."],
    [".......bb.gggg.", ".......bbggggg.", ".......bbgggg..", "...2221b1gg2...", "..22222b22222..", ".2233222222222.", "222332222222221", "222222222222211", "222222222222111", "222222222211111", "222222222111111", ".2222222111111.", "..22222111111..", "...222111111..."],
    [".....33333.....", "....3333333....", "...333333333...", ".3333333333333.", "333333333323333", "333333322233333", "333332222233332", "332222221133222", "111111111111111", "bbbbbbbbbbbbbbb"],
    ["...2222222...", "..222222222..", ".22220002222.", "2220022200211", "2220222220221", "2202200011021", "2202203011011", "2202200011011", "2220211110111", "2220011100111", ".22220001111.", "..212211111..", "...1111111..."],
  ].map(picture);
  const CROSSED = picture(["22...11", "222.111", ".22111.", "..121..", ".11222.", "111.222", "11...22"]); // two twigs: no way on
  const EMPTY = picture(FIGURES.nest[0]);

  // ---- helpers for things that change over the year ------------------------
  // A value that goes smoothly through [date, value] pairs.
  const curve = (...points) => (u) => {
    let i = 0;
    while (i < points.length - 1 && points[i + 1][0] < u) i++;
    const [a, b] = [points[i], points[Math.min(i + 1, points.length - 1)]];
    return lerp(a[1], b[1], smooth(a[0], b[0], u));
  };
  const heaps = curve([0, 0.35], [8, 0.5], [20, 0.62], [33, 0.2], [40, 0.95], [52, 0.8], [58, 0.1], [66, 0.35], [76, 0.5], [83, 0.3], [90, 0], [98, 0], [100, 0.35]);
  const veils = curve([0, 0.7], [9, 0.3], [26, 0.55], [33, 0.1], [40, 0.12], [54, 0.7], [60, 0.05], [66, 0.5], [79, 0.85], [84, 1], [91, 0.7], [95, 0.4], [100, 0.7]);
  const windy = curve([0, 1], [16, 0.9], [30, 0.6], [45, 0.8], [58, 0.35], [66, 0.8], [76, 1.5], [82, 1.6], [87, 0.5], [95, 0.25], [100, 1]);
  const grassy = curve([0, 0.34], [14, 0.6], [40, 1], [66, 1], [80, 0.8], [90, 0.42], [100, 0.34]);
  const leafy = curve([0, 0], [10, 0.05], [15, 0.6], [20, 0.6], [28, 0.7], [34, 1], [71, 1], [83, 0.1], [87, 0], [100, 0]);
  const during = ([a, b], u) => clamp((u - a) / (b - a));

  function open(canvas, { w, h, reduced, done, from = 0, safe = { top: 17, bottom: 38 }, sing, tell, found }) {
    const pic = screen(canvas);
    const { data } = pic;
    const paint = new Uint8Array(w * h); // the picture, in roles
    const colours = new Uint32Array(ROLES);
    const visit = Math.floor(Math.random() * 1e6);
    const rnd = random(visit);
    const year = YEAR * (reduced ? 1.7 : 1);

    // ---- where things are: an upright window gets a slimmer, taller tree -----
    const upright = h > w;
    const footY = Math.round(Math.min(h * (upright ? 0.735 : 0.815), h - safe.bottom + 6));
    const k0 = Math.min(footY / 244, w / 420);
    const kx = upright ? w / 262 : k0;
    const ky = upright ? Math.min(kx * 1.36, h / 400) : k0;
    const k = Math.sqrt(kx * ky);
    const footX = Math.round(w * (upright ? 0.46 : 0.475));
    const horizon = footY - (upright ? 26 : 30) * k;
    const crest = new Int16Array(w); // where the near hill begins
    for (let x = 0; x < w; x++) {
      const far = (x - footX) / (upright ? w : w * 0.55);
      crest[x] = Math.round(footY - 5 * k + 26 * k * Math.abs(far) ** 1.7 * (far < 0 ? 1.25 : 0.8) + noise(x / 40, 3) * 2 * k);
    }
    const groundTop = Math.min(...crest);
    const path = (x) => crest[clamp(Math.round(x), 0, w - 1)] + Math.round(9 * k); // where people walk

    const tree = growTree(kx, ky, random(11));
    const crown = growLeaves(tree, kx, ky, random(5));
    const N = tree.count;
    const [nodeX, nodeY] = [tree.x, tree.y];
    for (let i = 0; i < N; i++) {
      nodeX[i] += footX;
      nodeY[i] += footY;
    }

    // ---- the wind -------------------------------------------------------------
    // It only blows sideways. `stirred` is what the pointer adds. It travels on by itself and fades.
    // `bend` is how far things lean: they swing after the wind like a spring, so they have weight.
    const cols = Math.ceil(w / CELL) + 2;
    const rows = Math.ceil(h / CELL) + 2;
    const [stirred, before, bend, speed] = Array.from({ length: 4 }, () => new Float32Array(cols * rows));
    const gusts = []; // big ones that cross the picture by themselves: { x, much }
    const cellOf = (x, y) => clamp(Math.floor(y / CELL), 0, rows - 2) * cols + clamp(Math.floor(x / CELL), 0, cols - 2);
    function blow(clock, u, dt, pointer) {
      if (pointer?.dx) {
        for (let c = 0; c < cols * rows; c++) {
          const d = Math.hypot((c % cols) * CELL - pointer.x + pointer.dx / 2, Math.floor(c / cols) * CELL - pointer.y) / (WIND.reach * Math.max(0.8, k));
          if (d < 1.6) stirred[c] = clamp(stirred[c] + pointer.dx * WIND.pointer * Math.exp(-d * d * 1.6), -1.8, 1.8);
        }
      }
      before.set(stirred);
      const fade = Math.exp(-dt * 0.75);
      const calm = WIND.calm * windy(u) * (reduced ? 0.4 : 1);
      const drift = clock * 23; // it comes over the hills from the left
      for (const g of gusts) g.x += dt * 150;
      if (gusts[0]?.x > w + 200) gusts.shift();
      for (let c = 0; c < cols * rows; c++) {
        const [i, j] = [c % cols, Math.floor(c / cols)];
        const x = clamp(i - (before[c] * WIND.travels * dt) / CELL, 0, cols - 1.001);
        const from = c - i + (x | 0);
        stirred[c] = lerp(before[from], before[from + 1], x % 1) * fade;
        let wind = calm * (1.1 + soft(i * 4 - drift, j)) + stirred[c];
        for (const g of gusts) wind += g.much * Math.exp(-(((i * CELL + j * 5 - g.x) / 60) ** 2));
        speed[c] += (75 * (clamp(wind, -1.5, 1.5) - bend[c]) - 7.5 * speed[c]) * dt;
        bend[c] += speed[c] * dt;
      }
    }

    // Every node leans a little more than the one it grew from: thick wood hardly, twigs a lot.
    const [leanX, leanY, flex, side] = Array.from({ length: 4 }, () => new Float32Array(N));
    const nodeCell = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      const f = tree.from[i];
      const [dx, dy] = [nodeX[i] - nodeX[f], nodeY[i] - nodeY[f]];
      nodeCell[i] = cellOf(nodeX[i], nodeY[i]);
      flex[i] = tree.r[i] < 3 && i > 0 ? 0.23 * Math.hypot(dx, dy) * Math.min(1, 0.5 / tree.r[i]) ** 1.15 : 0;
      side[i] = clamp(Math.abs(dx) / (Math.hypot(dx, dy) || 1)); // 1: lies flat, so it bobs up and down
    }
    function lean() {
      for (let i = 1; i < N; i++) {
        if (!flex[i]) continue;
        const [f, c] = [tree.from[i], nodeCell[i]];
        leanX[i] = leanX[f] + flex[i] * bend[c] * (1.1 - 0.5 * side[i]);
        leanY[i] = leanY[f] + flex[i] * (bend[c] * side[i] * 0.35 + Math.abs(bend[c]) * 0.2);
      }
    }

    const lit = new Uint8Array(N); // 1 while there is light in a branch. It flowers then, in any season
    const ways = new Uint8Array(N); // 1, 2 or 3: the way up that comes past this branch
    let solved = done ? 3 : clamp(from, 0, 2); // how many of them are climbed. They stay in blossom
    let free = !!done; // the year runs by itself
    let moved = 0; // how far the date has moved since the last picture, back or forth

    // ---- the thick wood, worked out once ----------------------------------------
    // For every pixel of it which way the bark faces and how rough it is there.
    const wood = [];
    {
      const best = new Map();
      for (let i = 1; i < tree.hand; i++) {
        if (tree.r[i] < 2.2) continue;
        const f = tree.from[i];
        const long = Math.hypot(nodeX[i] - nodeX[f], nodeY[i] - nodeY[f]);
        const [ax, ay] = long ? [(nodeX[i] - nodeX[f]) / long, (nodeY[i] - nodeY[f]) / long] : [0, -1];
        for (let s = 0; s < long; s += 0.7) {
          const [cx, cy] = [lerp(nodeX[f], nodeX[i], s / long), lerp(nodeY[f], nodeY[i], s / long)];
          const r = long > 4 ? tree.r[i] : lerp(tree.r[f], tree.r[i], s / long);
          for (let y = Math.ceil(cy - r); y <= cy + r; y++) {
            for (let x = Math.ceil(cx - r); x <= cx + r; x++) {
              const dx = (x - cx) / r;
              const dy = (y - cy) / r;
              const q = dx * dx + dy * dy;
              if (q > 1 || x < 0 || y < 0 || x >= w || y >= h) continue;
              const at = y * w + x;
              const p = best.get(at) || { at, x, y, q: 2 };
              if (p.q <= q) continue;
              if (y > footY + (5 - ((x - footX) / (16 * k)) ** 2) * k) continue; // below is the meadow
              if (p.q === 2) best.set(at, p);
              Object.assign(p, { q, nx: dx, ny: dy, node: i, r });
              p.across = (dx * -ay + dy * ax) * r;
              p.on = i + s;
            }
          }
        }
      }
      wood.push(...best.values());
      const [hx, hy] = [footX + HOLE[0] * kx, footY + HOLE[1] * ky];
      for (const p of wood) {
        p.top = !best.has(p.at - w) && p.ny < -0.3;
        const grain = noise(p.across * 0.42 + 9, p.on * 0.075 + p.across / p.r, 5) + 0.45 * noise(p.across * 0.9, p.on * 0.16, 2);
        p.grain = p.r > 4 * k ? grain : grain * 0.5;
        const d = Math.hypot((p.x - hx) / 2.7, (p.y - hy) / 4.2) / Math.max(0.75, k);
        p.hole = d < 0.95 ? 2 : d < 1.6 ? 1 : 0;
      }
    }
    const woodRole = new Uint8Array(wood.length);

    // ---- leaves -------------------------------------------------------------------
    const L = crown.length;
    const firstBefore = crown.findIndex((l) => l.z > 0); // from here on in front of the branches
    const floats = (pick, list = new Float32Array(L)) => { // one number for each leaf
      for (let i = 0; i < L; i++) list[i] = pick(crown[i], i);
      return list;
    };
    const [leafX, leafY, faceX, faceY, extra] = [floats((l) => l.x + footX), floats((l) => l.y + footY), floats((l) => l.nx), floats((l) => l.ny), floats((l) => l.extra)];
    const leafNode = floats((l) => l.node, new Int32Array(L));
    const luck = floats(() => rnd());
    const leafRole = new Uint8Array(L);
    const leafSize = new Uint8Array(L);
    const lost = new Uint8Array(L); // 1: its petals are gone, 2: the leaf too
    // Shapes of one to seven pixels, four of each size
    const SHAPES = [
      [], ["0,0", "0,0", "0,0", "0,0"], ["0,0 1,0", "0,0 0,1", "0,0 1,1", "0,0 1,0"],
      ["0,0 1,0 0,1", "0,0 1,0 1,1", "-1,0 0,0 1,1", "0,0 1,0 0,-1"],
      ["-1,0 0,0 1,0 0,1 1,1", "-1,0 0,0 1,0 0,-1", "0,-1 0,0 1,0 1,1 -1,0", "0,0 1,0 0,1 1,1 2,1"],
      ["-1,0 0,0 1,0 2,0 0,1 1,1 0,-1", "-1,0 0,0 1,0 0,1 1,1 2,1", "-1,-1 0,-1 -1,0 0,0 1,0 0,1 1,1", "-1,0 0,0 1,0 2,0 0,-1 1,-1"],
    ].map((size) => size.map((text) => text.split(" ").map((p) => p.split(",").map(Number)).map(([x, y]) => y * w + x)));

    // What this year is like. Everything that is not the same every time comes from here.
    let now = {};
    function newYear(number) {
      const r = random(visit + number * 131);
      now = {
        number,
        late: (r() - 0.5) * 3, // autumn comes early or late
        red: 0.25 + r() * 0.6, // more gold or more rust
        gusts: [17 + r() * 2, 21.5 + r() * 2, 25 + r(), 46 + r() * 4, 71.5 + r(), 75 + r() * 1.5, 79 + r(), 81.5 + r(), 88 + r() * 4],
        cloudy: 0.75 + r() * 0.4,
      };
      if (number) lost.fill(0);
    }

    // Looks at some of the leaves (a sixth of them each time): is it a bud, a blossom or a leaf by now,
    // which colour, and how much light does it get?
    const spread = ([a, b], how) => floats((l, i) => lerp(a, b, how(l, luck[i])));
    const late = (l, own) => 0.6 * l.tuft + 0.4 * own;
    const buds = spread(DATES.bud, late);
    const opens = spread(DATES.bloom, (l, own) => (l.flowers ? late(l, own) : 99));
    const sheds = spread(DATES.shed, (l, own) => 0.3 * l.tuft + 0.7 * own);
    const sprouts = spread(DATES.sprout, late);
    const turns = spread(DATES.turn, (l, own) => 0.62 * (1 - l.height) + 0.28 * l.tuft + 0.1 * own); // the top first
    const falls = spread(DATES.fall, (l, own) => 0.15 * (1 - l.height) + 0.3 * l.tuft + 0.55 * own + (own > 0.985 ? 0.4 : 0));
    const behind = new Uint8Array(L); // 1: behind a perch. It stays dark, so that one can see the perch
    function dress(u, [lx, ly], part, parts) {
      for (let i = part; i < L; i += parts) {
        const n = leafNode[i];
        const c = nodeCell[n];
        const shine = 0.5 + 0.6 * (faceX[i] * lx + faceY[i] * ly) + extra[i];
        const gust = Math.abs(bend[c]);
        let tone = shine < 0.2 ? 0 : shine < 0.42 ? 1 : shine < 0.66 ? 2 : shine < 0.88 ? 3 : 4;
        if (gust > 0.4 + luck[i] && tone < 4) tone++; // wind turns the light side of the leaves up
        if (behind[i]) tone = 0;
        // While the year runs by itself, gusts take some of them early
        const turn = turns[i] + now.late;
        if (free && gust > 0.6 && u >= opens[i] && rnd() < 0.05) lost[i] |= 1;
        if (free && gust > 0.75 && u > turn + 3 && rnd() < 0.035) lost[i] |= 2;
        const was = leafSize[i] > 1 ? leafRole[i] : 0;
        let [role, size] = [0, 0];
        if (u >= sprouts[i] && u < falls[i] + now.late * 0.5 && !(lost[i] & 2)) {
          size = Math.min(5, 1 + (u - sprouts[i]) * 0.55) | 0;
          role = (u < turn ? GREEN : u > turn + 4 + 7 * luck[i] && luck[i ^ 1] < now.red ? RUST : GOLD) + tone;
        }
        if (ways[n] && ways[n] <= solved && luck[i] < 0.7) [role, size] = [BLOOM + tone, 3];
        else if (u >= opens[i] && u < sheds[i] && !(lost[i] & 1)) {
          size = Math.min(3, 1 + (u - opens[i]) * 1.4) | 0;
          role = BLOOM + tone;
        } else if (!role && u >= buds[i] && u < DATES.sprout[1]) {
          [role, size] = [opens[i] < 90 ? BLOOM + 1 + (tone > 2) : GREEN + 2 + (tone > 1), 1];
        }
        // What is gone now flies away
        const petal = was >= BLOOM;
        if (was && moved >= 0 && (petal ? role < BLOOM : !role) && rnd() < (petal ? 0.4 : 0.2)) shed(petal ? 0 : 1, i, was);
        leafRole[i] = role;
        leafSize[i] = size;
      }
    }

    // ---- everything that flies and falls ----------------------------------------------
    // kinds: 0 petal, 1 leaf, 2 snow shaken off, 3 snow from the sky
    const MANY = 1500;
    const [bitX, bitY, bitVX, bitVY, bitLand, bitPhase] = Array.from({ length: 6 }, () => new Float32Array(MANY));
    const bitKind = new Int8Array(MANY).fill(-1);
    const bitRole = new Uint8Array(MANY);
    const litter = new Uint8Array(w * h); // what lies on the ground, in roles
    let nextBit = 0;
    function drop(kind, role, x, y) {
      for (let tries = 0; tries < 8; tries++) {
        nextBit = (nextBit + 1) % MANY;
        if (bitKind[nextBit] < 0) break;
      }
      const i = nextBit;
      if (bitKind[i] >= 0) return;
      const ground = crest[clamp(x | 0, 0, w - 1)];
      [bitKind[i], bitRole[i], bitX[i], bitY[i]] = [kind, role, x, y];
      [bitVX[i], bitVY[i], bitPhase[i]] = [0, 0, rnd() * TAU];
      bitLand[i] = ground + 1 + rnd() ** 1.4 * Math.min(h - ground, 60 * k);
    }
    function shed(kind, leaf, role) {
      const n = leafNode[leaf];
      drop(kind, role, leafX[leaf] + leanX[n], leafY[leaf] + leanY[n]);
    }
    function weather(clock, dt, u) {
      const snowing = Math.min(during([DATES.snowfall[0], DATES.snowfall[0] + 2], u), 1 - during([DATES.snowfall[1] - 2, DATES.snowfall[1]], u));
      const area = (w * (h + 60)) / 144000;
      for (let n = snowing * 62 * area * dt + rnd(); n >= 1; n--) drop(3, SNOW + 4, rnd() * (w + 80) - 60, -4);
      if (rnd() < dt * 5) { // there is always one that lets go
        const i = (rnd() * L) | 0;
        if (leafSize[i] > 2 && leafRole[i] >= GOLD) shed(leafRole[i] < BLOOM ? 1 : 0, i, leafRole[i]);
      }
      for (let i = 0; i < MANY; i++) {
        const kind = bitKind[i];
        if (kind < 0) continue;
        const c = cellOf(bitX[i], bitY[i]);
        const wind = bend[c];
        const swing = Math.sin(clock * (kind === 1 ? 3.1 : 2.3) + bitPhase[i]);
        let [vx, vy] = [wind * 115 + swing * 9, 15 - 20 * Math.abs(wind) + 5 * Math.cos(clock * 4.4 + 2 * bitPhase[i])];
        if (kind === 1) [vx, vy] = [wind * 115 + swing * 14, 21 - 14 * Math.abs(wind) - 9 * Math.abs(swing)];
        if (kind === 2) [vx, vy] = [wind * 60, 30];
        if (kind === 3) [vx, vy] = [6 + wind * 60 + swing * 4, 17 + 3.2 * (bitPhase[i] + 1)];
        bitVX[i] += (vx - bitVX[i]) * Math.min(1, dt * 5);
        bitVY[i] += (vy - bitVY[i]) * Math.min(1, dt * 5);
        bitX[i] += bitVX[i] * dt;
        bitY[i] += bitVY[i] * dt;
        const [x, y] = [bitX[i] | 0, bitY[i] | 0];
        if (x < -70 || x > w + 70 || y > h + 4) bitKind[i] = -1;
        else if (y >= bitLand[i]) {
          bitKind[i] = -1;
          if (kind < 2 && x > 0 && x < w - 1 && y < h) {
            litter[y * w + x] = bitRole[i];
            if (kind === 1 || rnd() < 0.4) litter[y * w + x + 1] = bitRole[i];
          }
        }
      }
      // More lies below the tree than you ever saw falling, and in time it is gone again
      const falling = (u > DATES.shed[0] - 2 && u < DATES.shed[1] ? 60 : 0) + (u > DATES.fall[0] && u < DATES.fall[1] ? 130 : 0);
      for (let n = falling * k * Math.max(0, moved) + rnd(); n >= 1; n--) {
        const x = Math.round(footX + (rnd() + rnd() + rnd() - 1.4) * 105 * kx);
        const y = crest[clamp(x, 0, w - 1)] + ((rnd() ** 1.3 * 40 * k) | 0);
        if (x < 1 || x > w - 2 || y >= h) continue;
        const role = u < 40 ? BLOOM + 2 + rnd() * 2.5 : (rnd() < now.red ? RUST + 1 : GOLD + 1) + rnd() * 2.6;
        litter[y * w + x] = litter[y * w + x + 1] = role;
      }
      const rot = moved < 0 ? 0.6 : u > 26 && u < 60 ? 0.35 : u > 84 || u < 8 ? 0.5 : 0.02;
      for (let n = rot * w * (h - groundTop) * Math.abs(moved) * 0.8; n > 0; n--) litter[((groundTop + rnd() * (h - groundTop)) | 0) * w + ((rnd() * w) | 0)] = 0;
    }
    // Snow on the branches, for each node from 0 to 1. Gusts shake it off.
    const load = new Float32Array(N);
    function snowOnBranches(u, dt) {
      const much = u > 50 ? during([85, 91], u) * 1.4 : 1 - during(DATES.thaw, u) * 1.4;
      for (let i = 0; i < N; i++) {
        const want = clamp(much - 0.4 * ((i * 0.618) % 1));
        const most = dt * 0.2 + Math.abs(moved) * 0.15;
        load[i] += clamp(want - load[i], -most, most);
        if (load[i] < 0.3 || i < tree.hand) continue;
        const c = nodeCell[i];
        if (Math.abs(bend[c]) < 0.6 || rnd() > dt * 5) continue;
        load[i] = -0.4;
        if (rnd() < 0.5) drop(2, SNOW + 4, nodeX[i] + leanX[i], nodeY[i] + leanY[i]);
      }
    }

    let home = done ? 1e3 : -1; // seconds since the light came to the nest at the very top
    const dream = () => (home < 0 ? 0 : 0.92 * smooth(0.2, 2.4, home) * (1 - smooth(9.5, 14, home))); // the night around it

    // ---- painting: sky, clouds, hills --------------------------------------------------
    const dot = (x, y, role) => {
      x |= 0;
      y |= 0;
      if (x >= 0 && y >= 0 && x < w && y < h) paint[y * w + x] = role;
    };
    const dots = (x, y, shape, role) => shape.forEach(([dx, dy]) => dot(x + dx, y + dy, role));
    const CROSS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const mixed = Float32Array.from({ length: w * 8 }, (_, i) => BAYER[(((i / w) | 0) & 7) * 8 + ((i % w) & 7)]);
    const skyEnd = Math.min(h, groundTop + 40);
    const skyRoles = new Uint8Array(w * skyEnd);
    // Which of the tones v is. They mix only close to the step between two of them
    const step = (v, mix, last = 4) => {
      const low = v < 0 ? 0 : v | 0;
      return Math.min(last, low + ((v - low - 0.5) * 2.2 + 0.5 > mix ? 1 : 0));
    };
    // The sun sets on the left, and the moon of winter comes up on the right. This is how high they
    // are over the hills, or null while they are not to be seen
    const big = Math.max(0.8, k);
    const [sunX, moonX] = [footX - 0.31 * w, footX + (upright ? 0.33 : 0.27) * w];
    function sunHeight(u) {
      const dusk = [[25.5, 30], [53.5, 58], [77, 81]].find((d) => u > d[0] && u < d[1]);
      return dusk ? (lerp(74, -22, during(dusk, u)) - 90 * dream()) * k : null;
    }
    const moonHeight = (u) => (u > 90.5 ? lerp(-14, 62, during([90.5, 100], u)) * k : null);
    function mixSky(u, from, to) { // the rows from `from` to `to` of it
      const [sun, moon] = [sunHeight(u), moonHeight(u)];
      const sunny = sun === null ? 0 : 2.6 * Math.min(1, (sun + 22 * k) / (24 * k)) * smooth(74 * k, 34 * k, sun);
      const milky = u > 57 && u < 64 ? Math.min(1, (u - 57) / 2, (64 - u) / 2) : 0;
      const halo = (dx, dy, wide, tall) => {
        const d = 1 + (3.2 * ((dx * dx) / (wide * wide) + (dy * dy) / (tall * tall))) / (k * k);
        return 1 / (d * Math.sqrt(d));
      };
      for (let y = from; y < to; y++) {
        const base = 6 * clamp(y / (horizon + 4 * k)) ** 1.15;
        for (let x = 0; x < w; x++) {
          let v = base;
          if (sunny) v += sunny * halo(x - sunX, y - horizon + sun, 150, 62);
          if (moon !== null) v += 1.5 * halo(x - moonX, y - horizon + moon, 70, 60);
          if (milky) {
            const off = (x * 0.62 + y - h * 0.62) / (30 * k);
            if (off * off < 4) v += milky * (1.6 - base / 4) * Math.exp(-off * off) * (1.1 + 0.5 * soft(x * 2, y));
          }
          skyRoles[y * w + x] = SKY + step(v, mixed[(y & 7) * w + x], 6);
        }
      }
    }
    const stars = Array.from({ length: Math.round((w * h) / 620) }, () => ({
      at: ((rnd() ** 1.3 * horizon * 0.95) | 0) * w + ((rnd() * w) | 0), faint: rnd() ** 0.6, phase: rnd() * TAU,
    }));
    // Streaks far away, then heaps: where it starts, how low it floats, its size and speed
    const cloudRnd = random(3);
    const clouds = [
      [0.1, 0.24, 210, 20, 3], [0.62, 0.52, 250, 24, 2.4], [0.35, 0.74, 230, 18, 2], [0.85, 0.9, 190, 14, 1.6],
      [0.02, 0.86, 120, 40, 2.6], [0.42, 0.93, 86, 24, 2], [0.75, 0.84, 150, 52, 3], [0.2, 0.5, 170, 62, 4.6], [0.72, 0.36, 116, 40, 5.4],
    ].map(([x, floor, wide, tall, speed], i) => {
      const size = [wide, tall].map((v) => Math.round(v * Math.max(0.75, k)));
      return { heap: i > 3, x, floor, speed, late: (i & 3) * 0.06, shape: (i > 3 ? growCloud : growVeil)(...size, cloudRnd) };
    });
    function paintClouds(clock, u) {
      for (const { heap, x, floor, speed, late, shape } of clouds) {
        const melted = Math.max(0.02, 1.05 - (heap ? heaps(u) * now.cloudy : veils(u)) + late * 0.6);
        if (melted > 1.2) continue;
        const span = w + shape.w + 40;
        const left = Math.round(((x * span + clock * speed * (0.6 + 0.4 * k)) % span) - shape.w - 20);
        const top = Math.round(horizon * floor - shape.h);
        for (let y = Math.max(0, -top); y < shape.h && top + y < skyEnd; y++) {
          const row = (top + y) * w;
          for (let sx = Math.max(0, -left); sx < shape.w && left + sx < w; sx++) {
            const i = y * shape.w + sx;
            if (shape.inside[i] <= melted) continue;
            const v = shape.tone[i] * 3.6 + (mixed[((top + y) & 7) * w + left + sx] - 0.5) * 0.7;
            paint[row + left + sx] = CLOUD + (v < 1 ? 0 : v < 2 ? 1 : v < 3 ? 2 : 3);
          }
        }
      }
    }
    const disc = (cx, cy, r, role) => {
      for (let y = Math.floor(-r); y <= r; y++) {
        for (let x = Math.floor(-r); x <= r; x++) if (x * x + y * y < r * r) dot(cx + x, cy + y, role(x / r, y / r));
      }
    };
    function paintSky(clock, u, v, starlight) {
      paint.set(skyRoles);
      if (starlight > 0.02) {
        for (const { at, faint, phase } of stars) {
          const bright = starlight * 1.25 - faint + 0.07 * Math.sin(clock * 0.9 + phase);
          if (bright > 0) paint[at] = bright > 0.72 ? STAR : DIMSTAR;
        }
      }
      const [sun, moon] = [sunHeight(v), moonHeight(v)];
      if (sun !== null) disc(sunX, horizon - sun, 9 * big, () => SUN);
      if (moon !== null) disc(moonX, horizon - moon, 11 * big, (x, y) => (noise(x * 1.7 + 4, y * 1.7 + 1.5) > 0.12 ? MOONSEA : MOON));
      paintClouds(clock, u);
    }
    const houseX = Math.round(w * (upright ? 0.8 : 0.13));
    const land = paintHills(w, h, horizon, Math.max(0.75, k), houseX, 4.2);
    const landTop = Math.floor(horizon - 40 * k);
    function paintLand(clock, u, starlight) {
      const shadows = u > 34 && u < 80 ? 0.12 : 0.26; // from this value of the pattern on
      const drift = clock * 9;
      for (let y = landTop; y < h; y++) {
        const near = clamp((y - horizon + 20 * k) / (60 * k));
        const stretch = 2.1 - near * 1.3;
        for (let x = 0, p = y * w; x < w; x++, p++) {
          const role = land[p];
          if (!role || y >= crest[x]) continue;
          paint[p] = soft(x * stretch - drift, y * 2) > shadows ? SHADED[role] : role;
        }
      }
      if (starlight > 0.25 || u > 84) { // someone is at home
        dot(houseX + 3, land.house + 4, WINDOW);
        if (starlight > 0.25) dot(houseX + 4, land.house + 4, WINDOW);
      }
    }

    // ---- painting: the near hill ----------------------------------------------------------
    const groundSize = w * (h - groundTop);
    const relief = new Float32Array(groundSize); // how light the hill is by itself, 0 to 4
    const snowLater = new Float32Array(groundSize); // 0: the first places to turn white
    const groundCell = new Int32Array(groundSize);
    const shadow = new Uint8Array(groundSize);
    for (let y = groundTop; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y - groundTop) * w + x;
        const deep = (y - crest[x]) / (h - footY);
        const patch = soft((x * 0.52) / k, (y * 0.8) / k) + 0.5 * soft((x * 1.5) / k + 99, (y * 2) / k);
        relief[p] = 3 - 1.7 * clamp(deep) ** 0.8 + patch * 0.75 - (x - footX) / (w * 1.3);
        snowLater[p] = clamp(0.5 + 0.5 * soft(x * 2.3, y * 2.6) + 0.35 * soft(x * 7, y * 5));
        const jitter = BAYER[(y & 7) * 8 + (x & 7)];
        groundCell[p] = cellOf(x + (jitter - 0.5) * CELL, y + (BAYER[(x & 7) * 8 + (y & 7)] - 0.5) * CELL);
      }
    }
    // The tree's shadow falls towards us, down the hill
    function castShadow([skewX, skewY]) {
      shadow.fill(0);
      const stamp = (x, y, tall, wide) => {
        const [sx, sy] = [(x + tall * skewX) | 0, (footY + 3 * k + tall * skewY) | 0];
        if (sx < 0 || sx > w - wide || sy < groundTop || sy >= h) return;
        const p = (sy - groundTop) * w + sx;
        for (let i = 0; i < wide; i++) shadow[p + i] = 1;
      };
      for (let i = 1; i < N; i++) {
        const thick = i < tree.hand ? Math.max(1, tree.r[i] * 1.7) : 1;
        if (i > tree.hand && i % 3 === 0) continue;
        stamp(nodeX[i] + leanX[i] - thick / 2, 0, footY - nodeY[i] - leanY[i], Math.round(thick));
      }
      for (let i = 0; i < L; i += 3) {
        if (leafSize[i] < 2) continue;
        const n = leafNode[i];
        stamp(leafX[i] + leanX[n], 0, footY - leafY[i] - leanY[n] + (luck[i] - 0.5) * 70 * k, leafSize[i] + 1);
      }
    }
    const snowCover = (u) => (u > 50 ? during([DATES.snowfall[0] + 1, 90], u) * 1.05 : 1.05 - during([0.3, 6], u) * 1.1);
    function paintGround(clock, u, cast) {
      const cover = snowCover(u);
      const drift = clock * 9;
      const calm = WIND.calm * windy(u);
      const shine = home < 14 && lit[2] ? 1.35 * dream() : 0; // the light of the tree on the meadow
      for (let y = groundTop; y < h; y++) {
        const mixes = (y & 7) * w;
        for (let x = 0, p = y * w, g = (y - groundTop) * w; x < w; x++, p++, g++) {
          if (y < crest[x]) continue;
          if (shine && shine - Math.hypot((x - footX) / 150, (y - footY) / 42) / k > mixed[mixes + ((x + 3) & 7)]) {
            paint[p] = LITGRASS + step(relief[g] * 0.8 - 0.7, mixed[mixes + x], 2);
            continue;
          }
          const wave = bend[groundCell[g]] - calm;
          let v = relief[g] - shadow[g] * cast[2] - (soft(x * 0.8 - drift, y * 2) > 0.26 ? 0.55 : 0);
          if (snowLater[g] < cover) {
            v = v * 0.75 + 1.3 + wave * 0.5;
            paint[p] = SNOW + step(v, mixed[mixes + x]);
          } else if (litter[p]) paint[p] = litter[p] - (shadow[g] && cast[2] > 1 ? 1 : 0);
          else paint[p] = GROUND + step(v + wave * 2.1, mixed[mixes + x]);
        }
      }
    }

    // ---- painting: grass and flowers -------------------------------------------------------
    // Blades on the hill are short and stand in tussocks. The ones in front are tall.
    const blades = [];
    for (let n = 0; n < (w * (h - footY)) / 90; n++) {
      const [cx, down] = [rnd() * w, rnd() ** 1.2];
      const y0 = crest[cx | 0] + 1 + down * (h - crest[cx | 0]) * 0.8;
      for (let m = 2 + rnd() * 5; m > 0; m--) {
        const x = clamp(cx + (rnd() - 0.5) * 7, 0, w - 1);
        blades.push({ x, y: y0 + rnd() * 1.5, tall: (2 + rnd() * 3 + down * 4) * k, role: GROUND + (rnd() < 0.5 ? 1 : 3) - (down > 0.6 ? 1 : 0), tip: GROUND + 4 - (down > 0.5 ? 1 : 0), lean: (rnd() - 0.5) * 3 });
      }
    }
    for (let n = 0; n < 34; n++) { // around the foot of the trunk
      const x = footX + (rnd() - 0.5) * 74 * k;
      blades.push({ x, y: footY + (6 + rnd() * 6) * k, tall: (4 + rnd() * 7) * k, role: GROUND + 1 + (rnd() * 2 | 0), tip: GROUND + 3, lean: (rnd() - 0.5) * 4 });
    }
    const front = [];
    const edge = (x) => { // how high the tall grass stands: more in the corners
      const far = Math.abs(x - footX * 1.04) / (w * 0.5);
      return (upright ? 38 : 15) * k + 30 * k * smooth(0.25, 1, far) + 8 * k * noise(x / 23, 7);
    };
    for (let layer = 0; layer < 3; layer++) {
      for (let n = 0; n < w * 0.85; n++) {
        const x = rnd() * w;
        const tall = Math.max(5, edge(x) * [1.15, 0.9, 0.6][layer] * (0.6 + rnd() * 0.75));
        const seedy = layer < 2 && rnd() < 0.11;
        front.push({ x, y: h + 2, tall: tall * (seedy ? 1.35 : 1), role: FRONT + 2 - layer, tip: FRONT + 3 - layer, lean: (rnd() - 0.45) * tall * 0.5, seedy, flower: layer === 0 && rnd() < 0.1 ? (rnd() < 0.55 ? BLOOM + 4 : rnd() < 0.6 ? RED : GOLD + 3) : 0 });
      }
    }
    for (const b of [...blades, ...front]) {
      b.cell = cellOf(b.x, b.y - b.tall / 2);
      b.on = (b.x / CELL) % 1;
      // Only a few groups on the hill still look out of deep snow
      b.above = b.y > h ? 9 : 0.5 + 1.1 * soft((b.x * 0.9) / k + 40, (b.y * 2.2) / k);
    }
    blades.sort((a, b) => a.y - b.y);
    const behindTrunk = blades.findIndex((b) => b.y > footY + 2 * k);
    const inFlower = curve([22, 0], [30, 1], [50, 0.9], [60, 0]);
    function paintGrass(blades, from, to, u) {
      const [much, open, cover] = [grassy(u), inFlower(u), snowCover(u)];
      for (let j = from; j < to; j++) {
        const b = blades[j];
        if (b.above < cover) continue;
        const wind = lerp(bend[b.cell], bend[b.cell + 1], b.on);
        const tall = b.tall * much;
        const reach = b.lean * much + wind * tall * 0.55;
        const n = Math.max(1, Math.round(tall * (1 - 0.18 * Math.min(1, wind * wind))));
        const bright = Math.max(1, n * (0.22 + 0.25 * clamp(wind))); // bent grass shows its light side
        const curl = reach / (n * n);
        const foot = Math.round(b.y);
        let x = 0;
        for (let i = 0; i < n; i++) {
          x = Math.floor(b.x + curl * i * i + 0.5);
          if (x >= 0 && x < w && foot - i < h) paint[(foot - i) * w + x] = n - i <= bright ? b.tip : b.role;
        }
        const y = foot - n + 1;
        if (b.seedy && n > 8) for (let i = 1; i < 5; i++) dot(x + (i & 1 ? 1 : -1), y + i, b.tip);
        if (b.seedy && u > 86) dot(x, y, SNOW + 4);
        if (b.flower && b.on < open) {
          dots(x, y, CROSS, b.flower);
          dot(x, y, GOLD + 2);
        }
      }
    }

    // ---- painting: the tree -------------------------------------------------------------------
    function shadeWood(u, light, part, parts) {
      const under = 0.2 * leafy(u);
      for (let i = part; i < wood.length; i += parts) {
        const p = wood[i];
        if (p.top && load[p.node] > 0.4) woodRole[i] = SNOW + (p.nx * light[0] > -0.2 ? 4 : 3);
        else if (p.hole) woodRole[i] = BARK + (p.hole === 2 ? 0 : p.ny > 0 ? 3 : 1);
        else {
          let v = 0.44 + 0.5 * (p.nx * light[0] + p.ny * light[1]) + 0.55 * p.grain;
          if (p.nx * light[0] < -0.62) v += 0.16; // light that comes back from the meadow
          v -= under * smooth(20, 80, (footY - p.y) / ky);
          woodRole[i] = BARK + clamp((v * 5) | 0, 0, 4);
        }
      }
    }
    function paintBranch(i, high, top, dark) {
      const f = tree.from[i];
      if (lit[i]) [high, top, dark] = [LITWOOD + 3, LITWOOD + 4, LITWOOD + 2];
      const [x0, y0, x1, y1] = [nodeX[f] + leanX[f], nodeY[f] + leanY[f], nodeX[i] + leanX[i], nodeY[i] + leanY[i]];
      const [dx, dy] = [x1 - x0, y1 - y0];
      const wide = Math.max(1, Math.round(tree.r[i] * 1.9));
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
      const flat = Math.abs(dx) >= Math.abs(dy);
      const snow = load[i] > 0.35 && (flat || wide > 1);
      for (let s = 0; s <= n; s++) {
        const [x, y] = [Math.round(x0 + (dx * s) / n - (flat ? 0 : (wide - 1) / 2)), Math.round(y0 + (dy * s) / n - (flat ? (wide - 1) / 2 : 0))];
        if (x < 1 || y < 2 || x + wide >= w || y + wide >= h) continue;
        const p = y * w + x;
        for (let j = 0; j < wide; j++) paint[p + (flat ? j * w : j)] = j === 0 && wide > 1 ? top : j === wide - 1 && wide > 2 ? dark : high;
        if (snow) paint[p - (flat ? w : 0)] = SNOW + 3 + (load[i] > 0.7);
        if (snow && load[i] > 0.92 && wide > 1 && flat) paint[p - 2 * w] = SNOW + 4;
      }
    }
    function paintLeaves(from, to) {
      for (let i = from; i < to; i++) {
        const n = leafNode[i];
        const role = lit[n] && luck[i] < 0.95 ? LITBLOOM + clamp(2.6 + 2.4 * extra[i] * 6 - faceY[i] * 1.4, 0, 4) : leafRole[i];
        if (!role) continue;
        const [x, y] = [(leafX[i] + leanX[n]) | 0, (leafY[i] + leanY[n]) | 0];
        if (x < 1 || y < 1 || x > w - 4 || y > h - 3) continue;
        const p = y * w + x;
        for (const o of SHAPES[lit[n] ? 3 : leafSize[i]][i & 3]) paint[p + o] = role;
      }
    }
    function paintTree() {
      for (let i = tree.hand; i < N; i++) if (!tree.depth[i]) paintBranch(i, tree.r[i] < 0.7 ? HAZE + 1 : HAZE, HAZE + 1, BARK + 1);
      paintLeaves(0, firstBefore);
      for (let i = 1; i < tree.hand; i++) if (tree.r[i] < 3) paintBranch(i, BARK + 2, BARK + 3, BARK + 1);
      for (let i = 0; i < wood.length; i++) {
        const role = woodRole[i];
        paint[wood[i].at] = lit[wood[i].node] && role >= BARK ? role - BARK + LITWOOD : role;
      }
      for (let i = tree.hand; i < N; i++) if (tree.depth[i]) paintBranch(i, tree.r[i] < 0.6 ? BARK + 2 : BARK + 1, BARK + 3, BARK);
      paintLeaves(firstBefore, L);
    }

    // ---- who lives here and who comes by ---------------------------------------------------------
    function figure(name, frame, x, y, flip, glows) { // x, y: the middle of the feet
      const rowsOf = FIGURES[name][frame % FIGURES[name].length];
      const wide = rowsOf[0].length;
      rowsOf.forEach((row, j) => {
        for (let i = 0; i < wide; i++) {
          const role = (glows ? GLOWS : INK)[row[flip ? wide - 1 - i : i]];
          if (role) dot(Math.round(x - wide / 2) + i, y - rowsOf.length + 1 + j, role);
        }
      });
    }
    let swing = 0; // its angle
    let swingSpeed = 0;
    const swingX = footX + ((ROPES[0] + ROPES[1]) / 2) * kx;
    const ropes = ROPES.map((x) => {
      let node = 0;
      for (let i = 1; i < tree.hand; i++) if (Math.abs(nodeX[i] - footX - x * kx) < 2 && nodeY[i] - footY < -58 * ky && nodeY[i] - footY > -76 * ky) node = i;
      return node;
    });
    const seatY = crest[swingX | 0] - 7 * k;
    function company(clock, u, dt, starlight) {
      const speed = 15 * Math.max(0.8, k);
      // The swing goes with the wind, and with whoever sits on it
      const rider = u > 40.5 && u < 50.5;
      const length = seatY - nodeY[ropes[0]];
      const push = bend[cellOf(swingX, seatY)] * 5;
      swingSpeed += (-(300 / length) * 2.2 * Math.sin(swing) + (push - 0.6) * (rider ? 0.2 : 0.45) + (rider ? Math.sign(swingSpeed || 1) * 0.75 * (Math.abs(swing) < 0.5) : 0) - swingSpeed * 0.5) * dt;
      swing += swingSpeed * dt;
      const [sx, sy] = [Math.sin(swing) * length, Math.cos(swing) * length];
      ropes.forEach((n, i) => {
        const [x, y] = [nodeX[n], nodeY[n] + tree.r[n]];
        for (let s = 0; s < sy; s++) dot(x + (sx * s) / sy, y + s, BARK + (i ? 2 : 3));
      });
      const [seatAt, seat] = [(nodeX[ropes[0]] + nodeX[ropes[1]]) / 2 + sx, nodeY[ropes[0]] + sy];
      for (let i = -7 * k; i <= 7 * k; i++) dot(seatAt + i, seat + 1, BARK + 3);
      if (rider) figure("swinging", 0, seatAt + 1, (seat + 3) | 0, false);

      // Someone comes from x0 at a date, stays at x1 for a while and goes on to x2
      const walk = (name, from, x0, x1, x2, faster = 1, still = name, deeper = 0) => {
        const t = free ? ((u - from) / 100) * year : u > from && u < from + 10 ? rest : -1;
        const fast = speed * faster;
        const there = Math.abs(x1 - x0) / fast;
        const left = t - there - (there < 1 ? 0 : 9);
        const [x, flip] = left > 0 ? [x1 + Math.sign(x2 - x1) * fast * left, x2 < x1] : [x0 + Math.sign(x1 - x0) * fast * Math.min(t, there), x1 < x0];
        if (t < 0 || x < -20 || x > w + 40) return;
        const walks = t < there || left > 0;
        figure(walks ? name : still, walks ? (clock * 4 * faster) | 0 : 1, x, path(x) + deeper, flip);
      };
      // Someone reads under the blossom, and goes home when the evening comes
      if (u > 7 && u < 25.5) figure("reading", 0, footX - 17 * k, path(footX) - 3 * k);
      walk("walker", 25.5, footX - 16 * k, footX - 17 * k, -30, 1.4);
      walk("dog", 64.3, -10, footX - 22 * k, w + 30, 1, "dog", 2);
      walk("walker", 64, -10, footX - 34 * k, w + 30);
      walk("fox", 87, w + 12, footX + 42 * k, -30, 1.5, "foxlooking", 3);
      if (u > 67 && u < 80) { // geese on their way south
        const gone = free ? u - 67 : rest * 0.7;
        for (let i = -5; i < 6; i++) {
          const [x, y] = [w * 1.1 - gone * w * 0.11 + Math.abs(i) * 7 * k, horizon * 0.26 + i * 4 * k - gone * 2 * k];
          dots(x, y, [[0, 0], [1, 0], [-1, 0], [2, Math.sin(clock * 7 + i * 1.7) > 0 ? -1 : 1]], BIRD);
        }
      }
      if (starlight > 0.5 && Math.sin(clock * 0.8) + Math.sin(clock * 2.9) > -1.3) { // in the hollow of the trunk
        dots(footX + HOLE[0] * kx, footY + HOLE[1] * ky, [[-1, 0], [1, 0]], FLY);
      }
    }

    // Birds sit at the ends of the highest twigs until something startles them.
    const perches = [];
    for (let i = tree.hand; i < N; i++) if (tree.tips[i] === 1) perches.push(i);
    perches.sort((a, b) => nodeY[a] - 0.4 * Math.abs(nodeX[a] - footX) - nodeY[b] + 0.4 * Math.abs(nodeX[b] - footX));
    const birds = Array.from({ length: 24 }, (_, i) => ({
      x: 0, y: 0, vx: 0, vy: 0, wait: -1, left: 0, perch: perches[(i * 9 + ((rnd() * 6) | 0)) % Math.min(perches.length, 220)], phase: rnd() * 9, flies: false,
    }));
    function wings(x, y, flap, role) { // flap: from -1, down, to 1, up
      const up = flap < -0.2 ? 1 : -1;
      const tip = flap > 0.6 ? 2 * up : up;
      dots(x, y, [[0, 0], [1, 0], [-1, up], [2, up], ...(k > 0.75 ? [[-2, tip], [3, tip]] : [])], role);
    }
    let round = 0; // the way the flock circles
    function startle(x, y) {
      for (const b of birds) {
        if (b.flies || b.wait >= 0) continue;
        b.wait = Math.hypot(nodeX[b.perch] - x, nodeY[b.perch] - y) / 420 + rnd() * 0.25;
        b.left = 9 + rnd() * 7;
      }
    }
    function fly(clock, u, dt) {
      round += dt * 0.75;
      const [cx, cy] = [footX + Math.cos(round) * 118 * k, footY - 150 * ky + Math.sin(round * 1.7) * 38 * k];
      for (const b of birds) {
        const [px, py] = [nodeX[b.perch] + leanX[b.perch], nodeY[b.perch] + leanY[b.perch] - 1];
        if (!b.flies) {
          if (b.wait >= 0 && (b.wait -= dt) < 0) {
            Object.assign(b, { flies: true, x: px, y: py, vx: (px - footX) * 0.5 + (rnd() - 0.5) * 50, vy: -62 - rnd() * 40 });
          } else if (leafy(u) < 0.4) {
            const ahead = b.phase > 4 ? 1 : -1;
            dots(px, py, [[0, 0], [ahead, 0], [ahead, -1]], BIRD);
          }
          continue;
        }
        b.left -= dt;
        const back = b.left < 0;
        const a = b.phase * 0.7;
        const [dx, dy] = back ? [px - b.x, py - 1 - b.y] : [cx + Math.cos(a) * 34 * k - b.x, cy + Math.sin(a * 1.6) * 20 * k - b.y];
        const far = Math.hypot(dx, dy) || 1;
        if (back && far < 3) {
          Object.assign(b, { flies: false, wait: -1 });
          continue;
        }
        const fast = back ? Math.min(85, 14 + far * 1.6) : 95;
        const turn = Math.min(1, dt * (back ? 3.4 : 2));
        b.vx += ((dx / far) * fast - b.vx) * turn;
        b.vy += ((dy / far) * fast - b.vy) * turn;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        wings(b.x, b.y, b.vy > 14 && !back ? 0 : Math.sin(clock * 21 + b.phase * 5), BIRD); // they glide on the way down
      }
    }
    const flies = Array.from({ length: Math.round(44 * Math.max(0.6, k)) }, () => ({ x: rnd() * w, y: footY - 34 * k + rnd() * (h - footY + 20 * k), a: rnd() * TAU, b: rnd() * TAU, wide: 5 + rnd() * 12 }));
    function fireflies(clock, u) {
      const much = curve([DATES.fireflies[0], 0], [57, 1], [61, 1], [DATES.fireflies[1], 0])(u) + dream();
      flies.forEach((f, i) => {
        const glow = Math.sin(clock * 1.5 + f.a) + Math.sin(clock * 0.37 + f.b) * 0.6;
        if (i / flies.length > much || glow < 0.5) return;
        const [x, y] = [f.x + Math.sin(clock * 0.31 + f.b) * f.wide, f.y + Math.sin(clock * 0.47 + f.a) * f.wide * 0.5];
        if (glow > 1.1) dots(x, y, CROSS, DIMFLY);
        dot(x, y, glow > 0.8 ? FLY : DIMFLY);
      });
    }
    function paintBits() {
      for (let i = 0; i < MANY; i++) {
        const kind = bitKind[i];
        if (kind < 0) continue;
        const [x, y, role] = [bitX[i] | 0, bitY[i] | 0, bitRole[i]];
        const turned = Math.sin(bitPhase[i] * 3 + bitY[i] * 0.21) > 0;
        dot(x, y, role);
        if (kind === 1) dot(x + turned, y + !turned, role);
        else if (kind === 0 && turned && i & 1) dot(x + 1, y, role);
        else if (kind === 3 && bitPhase[i] > 4.6) dots(x, y, [[1, 0], [0, 1], [1, 1]], role);
      }
    }

    // ---- the puzzle: turn the year to climb ------------------------------------------------------
    const there = (spot, s) => !spot.seasons || spot.seasons.includes(s);
    const routes = ROUTES.map(({ way, links, perches }) => {
      const spots = perches.map(([x, y, s]) => ({
        x: Math.round(footX + x * kx), y: Math.round(footY + y * ky), seasons: s ? [...s].map(Number) : null, links: [], shake: 0,
      }));
      for (const [a, b] of links.split(" ").map((l) => l.split("-").map(Number))) {
        spots[a].links.push(b);
        spots[b].links.push(a);
      }
      perches.forEach(([x, y], n) => { // where the light falls to from here: the next bare wood below
        let least = 1e9;
        perches.forEach(([a, b, s], i) => {
          const far = 4 * Math.abs(a - x) + b - y;
          if (!s && i !== way - 1 && b > y + 14 && far < least) [least, spots[n].falls] = [far, i];
        });
      });
      const route = { spots, goal: way - 1, left: [] };
      // How many moves it is to the nest from every perch in every season, worked out backwards
      for (let n = 0; n < spots.length * 4; n++) route.left[n] = n >> 2 === route.goal ? 0 : 99;
      for (let again = true; again; ) {
        again = false;
        for (let n = 0; n < route.left.length; n++) {
          const now = 1 + Math.min(...moves(route, n >> 2, n & 3).map((m) => route.left[m.p * 4 + m.s]));
          if (now < route.left[n]) [route.left[n], again] = [now, true];
        }
      }
      return route;
    });
    function moves({ spots }, p, s) { // { p, s }: where one is then. turn: -1 or 1 if it is not a hop
      const all = spots[p].links.filter((q) => there(spots[q], s)).map((q) => ({ p: q, s }));
      for (const turn of [-1, 1]) {
        if (s + turn >= 0 && s + turn < 4) all.push({ p: there(spots[p], s + turn) ? p : spots[p].falls, s: s + turn, turn });
      }
      return all;
    }
    // The branches along each way up. They blossom for good when it is climbed
    routes.forEach(({ spots, goal }, r) => {
      for (let i = tree.hand; i < N; i++) {
        for (let j = 0; j < goal && !ways[i]; j++) {
          const [a, b] = [spots[j], spots[j + 1]];
          const [dx, dy] = [b.x - a.x, b.y - a.y];
          const t = clamp(((nodeX[i] - a.x) * dx + (nodeY[i] - a.y) * dy) / (dx * dx + dy * dy));
          if (Math.hypot(nodeX[i] - a.x - dx * t, nodeY[i] - a.y - dy * t) < 17 * k) ways[i] = r + 1;
        }
      }
    });

    let route = routes[Math.min(solved, 2)];
    let here = 0; // the perch of the light
    let [turned, want, season] = [0, 0, 0]; // the year: where it is, from 0 in spring to 3 in winter, where to, and what it is now
    let rest = 9; // seconds since it stopped there
    let grab = null; // where a finger came down, and what the year was then
    let flight = null; // { from: [x, y], long, high, t } while the light is in the air
    let party = -1; // seconds since a round was solved, or -1
    let evening = solved === 2 ? 1 : 0; // the last round is in the evening light
    let date = SEASONS[0]; // while the year runs by itself
    const seat = (i) => [route.spots[i].x, route.spots[i].y - (i === route.goal ? 8 : 12)];
    const light = { x: seat(0)[0], y: seat(0)[1] };
    const plays = () => !free && party < 0 && home < 0;
    const left = () => route.left[here * 4 + season]; // moves to the nest
    const height = () => (here > route.goal ? 0 : here / route.goal); // on the way there, from 0 to 1
    function hideLeaves() { // behind the perches it is dark
      for (let i = 0; i < L; i++) behind[i] = plays() && route.spots.some((p) => Math.hypot(leafX[i] - p.x, leafY[i] - p.y) < 13) ? 1 : 0;
    }
    hideLeaves();

    function send(to, long, high, falls) {
      flight = { from: [light.x, light.y], long, high, falls, t: 0 };
      here = to;
    }
    function settle() { // after every move
      if (!there(route.spots[here], season)) {
        const p = route.spots[here];
        for (let i = 0; i < 12; i++) drop(0, PERCH + p.seasons[0] * 4 + 1 + (i % 3), p.x + (i % 5) * 2 - 4, p.y + (i % 4) - 2);
        send(p.falls, 0.55, 5, true);
        return tell?.("bad");
      }
      if (here !== route.goal) return sing?.(Math.round(clamp(1 - left() / route.left[0]) * 7)); // higher the closer it gets
      solved++;
      tell?.("good");
      startle(light.x, light.y);
      if (solved === 3) home = 0;
      else party = 0;
      hideLeaves();
    }
    function tap(x, y) {
      const station = stations.findIndex((p) => Math.hypot(p.x - x, p.y - y) < 14);
      if (station >= 0) return (want = station);
      const i = nearest(x, y);
      if (i < 0 || i === here || flight) return;
      const p = route.spots[i];
      if (there(p, season) && route.spots[here].links.includes(i)) {
        send(i, 0.34, 9);
      } else { // not now, or not from here
        p.shake = 1;
        tell?.("bad");
      }
    }
    function nearest(x, y) {
      let [least, at] = [REACH, -1];
      route.spots.forEach((p, i) => {
        const far = Math.hypot(p.x - x, p.y - y) - (route.spots[here].links.includes(i) ? 3 : 0);
        if (far < least) [least, at] = [far, i];
      });
      return at;
    }
    function play(dt, pointer) { // moves the year and the light, and gives back the date
      const span = clamp(w * 0.14, 32, 64); // how far a drag is for one season
      if (pointer?.down && plays()) {
        grab ??= { x: pointer.x, y: pointer.y, was: want, drags: false };
        const by = pointer.x - grab.x;
        if (Math.abs(by) > 6) grab.drags = true;
        if (grab.drags) want = clamp(grab.was + by / span, -0.15, 3.15);
      } else if (grab) {
        if (grab.drags) want = clamp(Math.round(want + Math.sign(want - grab.was) * 0.32), 0, 3);
        else if (plays()) tap(grab.x, grab.y);
        grab = null;
      }
      const was = turned;
      turned += clamp((want - turned) * Math.min(1, dt * 11), -TURN * dt, TURN * dt);
      if (Math.abs(want - turned) < 0.004) turned = want;
      rest = turned === was ? rest + dt : 0;
      const now = clamp(Math.round(turned), 0, 3);
      if (now !== season) {
        season = now;
        if (plays() && !flight) settle();
      }
      for (const p of route.spots) p.shake = Math.max(0, p.shake - dt * 0.8);

      const [x, y] = seat(here);
      if (flight) {
        flight.t += dt / flight.long;
        const t = Math.min(1, flight.t);
        const go = flight.falls ? t * t : smooth(0, 1, t);
        light.x = lerp(flight.from[0], x, go);
        light.y = lerp(flight.from[1], y, go) - Math.sin(t * Math.PI) * flight.high;
        if (t === 1) {
          flight = null;
          if (party >= 0) party = -1, hideLeaves();
          else settle();
        }
      } else if (home < 0) [light.x, light.y] = [x, y];
      if (party >= 0) {
        party += dt;
        want = 0;
        if (party > 1.1 && !flight) { // and down again on its parachute, to the next way up
          route = routes[solved];
          send(0, 1.25, 14);
        }
      }
      const dark = solved === 2 || (home >= 0 && home < 4) ? 1 : 0;
      evening += clamp(dark - evening, -dt * 0.6, dt * 0.6);

      if (free) {
        date += (dt / year) * 100;
        if (date < 100) return [date, date];
        newYear(now.number + 1);
        return [(date -= 100), date];
      }
      const i = clamp(Math.floor(turned), 0, 2);
      const t = clamp(turned - i);
      date = lerp(SEASONS[i], SEASONS[i + 1], t);
      return [date, lerp(date, lerp(EVENINGS[i], EVENINGS[i + 1], t), evening)];
    }

    // Light in the branches: along the way that was just climbed, or, when it is the last, from the
    // nest through the whole tree and back, while the day turns to night around it.
    const away = new Float32Array(N).fill(-1); // how far it is from the top nest, along the branches
    {
      const top = routes[2].spots[routes[2].goal];
      const off = (i) => Math.hypot(nodeX[i] - top.x, nodeY[i] - top.y);
      let start = 1;
      for (let i = 1; i < tree.hand; i++) if (off(i) < off(start)) start = i;
      const long = (i) => Math.hypot(nodeX[i] - nodeX[tree.from[i]], nodeY[i] - nodeY[tree.from[i]]);
      away[start] = 0;
      for (let i = start; i > 0; i = tree.from[i]) away[tree.from[i]] = away[i] + long(i);
      for (let i = 1; i < N; i++) if (away[i] < 0) away[i] = away[tree.from[i]] + long(i);
    }
    let told = !!done;
    function glow(dt) {
      if (home >= 0 && home < 20) home += dt;
      const [out, back] = [(home - 0.5) * 78 * k, (13.5 - home) * 78 * k];
      for (let i = 1; i < N; i++) {
        let on = home >= 0 && (home < 9 ? away[i] < out : away[i] < back);
        if (party >= 0 && party < 1.5) on = ways[i] === solved && Math.hypot(nodeX[i] - light.x, nodeY[i] - light.y) < party * 210 * k;
        if (lit[i] && !on && i > tree.hand && rnd() < 0.4) drop(0, LITBLOOM + 2 + rnd() * 3, nodeX[i], nodeY[i]);
        lit[i] = on;
      }
      if (home > 5.4 && !told) {
        told = true;
        found?.(light.x, light.y);
      } else if (home >= 0 && !told) light.y -= dt * 10 * smooth(4, 5, home);
      if (home > 14 && !free) free = true;
    }

    // ---- painting: the puzzle -----------------------------------------------------------------------
    // One that is not there in this season is only a dark hole with an outline in its colour
    function icon({ cells, edge, ring }, x, y, colours, ghost, around) {
      if (!ghost) dots(x, y, ring, around || EDGE);
      dots(x, y, edge, EDGE);
      for (const [dx, dy, tone, rim] of cells) {
        const at = PERCH + 4 * colours[dx > 0 ? colours.length - 1 : 0];
        if (ghost) dot(x + dx, y + dy, rim || Math.abs(dx) + Math.abs(dy) < 2 ? at + 1 : EDGE);
        else dot(x + dx, y + dy, tone === "y" ? HALO : tone === "b" ? PERCH + WOOD * 4 + 1 : tone === "g" ? PERCH + 5 : at + +tone);
      }
    }
    function paintPerches(clock, pointer) {
      const { spots, goal } = route;
      const close = pointer && !grab?.drags ? nearest(pointer.x, pointer.y) : -1;
      const gold = Math.sin(clock * 3.2) > -0.2 ? HALO : LITWOOD + 2;
      spots.forEach((p, i) => p.links.forEach((j) => { // dotted lines between those one can hop between
        if (j < i) return;
        const q = spots[j];
        const n = Math.round(Math.hypot(q.x - p.x, q.y - p.y) / 7.5);
        const other = i === here ? q : j === here ? p : null;
        const asked = p.shake > 0.2 || q.shake > 0.2; // somebody tapped one of them and wants to know where it leads
        const role = asked ? (Math.sin(clock * 12) > -0.3 ? LIGHT : HALO) : !other ? PERCH + WOOD * 4 + 3 : there(other, season) ? gold : PERCH + other.seasons[0] * 4 + 1;
        for (let m = 1; m < n; m++) {
          const t = m / n;
          disc(Math.round(lerp(p.x, q.x, t)), Math.round(lerp(p.y, q.y, t) - Math.sin(t * Math.PI) * 5 * k), other || asked ? 3.4 : 2.9, (x, y) => (x * x + y * y > (asked ? 0.65 : other ? 0.45 : 0.3) ? EDGE : role));
        }
      }));
      spots.forEach((p, i) => {
        if (i === goal) return;
        const now = there(p, season);
        const kind = p.seasons ? p.seasons[0] : WOOD;
        const going = p.seasons && now && i === here ? Math.min(...p.seasons.map((s) => Math.abs(turned - s))) : 0;
        const shakes = p.shake > 0.3 ? Math.round(Math.sin(p.shake * 34) * 2) : going > 0.15 ? Math.round(Math.sin(clock * 34)) : 0;
        const hop = plays() && !flight && now && route.spots[here].links.includes(i);
        const two = p.seasons?.length > 1;
        const shows = now || p.shake > 0.3; // a tap shows for a moment what it will be
        icon(PICTURES[kind], p.x + shakes, p.y - (i === close), two ? (shows ? [season === 2 ? GOLDEN : 1] : [1, GOLDEN]) : [kind], !shows, i === here && !flight ? LIGHT : hop ? gold : i === close ? PERCH + kind * 4 + 2 : 0);
      });
      // Where a way ends, two crossed twigs bar the gap to the nest
      const top = spots[goal];
      spots.forEach((p, i) => {
        if (i > goal && p.links.length === 1) icon(CROSSED, Math.round((p.x + top.x) / 2), Math.round((p.y + top.y) / 2), [WOOD], false, 0);
      });
      // The empty nest waits for the light
      if (here === goal && !flight) return;
      const shaken = top.x + (top.shake > 0.3 ? Math.round(Math.sin(top.shake * 34) * 2) : 0);
      dots(shaken, top.y - 1, EMPTY.edge, EDGE);
      dots(shaken, top.y - 1, EMPTY.ring, gold);
      disc(shaken, top.y - 8, 6.2, (x, y) => (x * x + y * y > 0.7 || x * x + y * y < 0.36 ? EDGE : gold));
      figure("nest", 0, shaken, top.y + 2);
    }
    // The dial: four seasons in a row, and the sun (in winter the moon) on its arc over them
    const GAP = 24;
    const stations = [0, 1, 2, 3].map((i) => ({ x: Math.round((upright ? w / 2 : Math.max(66, w * 0.15)) + (i - 1.5) * GAP), y: h - safe.bottom - (upright ? 23 : 13) }));
    function paintDial(clock, pointer) {
      const [{ x: x0, y: y0 }, x1] = [stations[0], stations[3].x];
      const bar = (x0, x1, high, role) => { // with round corners
        for (let y = -high; y <= high; y++) {
          const inset = Math.max(0, Math.abs(y) - high + 2);
          for (let x = x0 + inset; x <= x1 - inset; x++) dot(x, y0 + y, role);
        }
      };
      bar(x0 - 24, x1 + 24, 13, EDGE);
      const asks = route.spots.find((p) => p.shake > 0);
      stations.forEach((p, i) => {
        const hint = asks?.seasons?.includes(i);
        // Every season is a button, and the one it is now has the brightest frame
        const close = pointer && Math.hypot(p.x - pointer.x, p.y - pointer.y) < 14;
        bar(p.x - 11, p.x + 11, 11, i === season || hint ? HALO : PERCH + WOOD * 4 + (close ? 3 : 1));
        bar(p.x - 10, p.x + 10, 10, i === season ? PERCH + WOOD * 4 + 1 : EDGE);
        icon(PICTURES[i], p.x, p.y - (hint ? Math.round(Math.abs(Math.sin(asks.shake * 12)) * 4) : 0), [i], false, 0);
      });
      const arc = (v) => [x0 + v * GAP, y0 - 20 - Math.sin(((v + 0.5) / 4) * Math.PI) * 8];
      for (let v = -0.4; v < 3.5; v += 0.2) dots(...arc(v), [[0, 0], [1, 0]], PERCH + WOOD * 4 + 3);
      const [x, y] = arc(turned).map(Math.round);
      disc(x, y, 5.6, () => EDGE);
      disc(x, y, 4.6, (dx) => (turned > 2.5 ? (dx > 0.2 ? MOONSEA : MOON) : SUN));
      const far = 18 + (Math.sin(clock * 3.2) > 0); // it can be dragged
      if (season > 0) dots(x0 - far, y0, [[-1, 0], [0, -1], [0, 1], [1, -2], [1, 2], [0, 0], [1, -1], [1, 1]], HALO);
      if (season < 3) dots(x1 + far, y0, [[1, 0], [0, -1], [0, 1], [-1, -2], [-1, 2], [0, 0], [-1, -1], [-1, 1]], HALO);
    }
    function paintNests(clock, starlight) {
      routes.forEach(({ spots, goal }, r) => {
        const { x, y } = spots[goal];
        const since = r === 2 ? (home - 2.4) / 2.3 : r === solved - 1 && party >= 0 ? (party - 0.2) / 0.9 : r < solved ? 1 : -1;
        const flies = clamp(since);
        const glows = (r === 2 && home > 0.5 && home < 13) || (r === solved - 1 && party >= 0 && party < 1.5);
        if (flies === 1) figure("robin", 0, x, y - 3 + (Math.sin(clock * 0.7 + r * 2) > 0.9), Math.sin(clock * 0.23 + r) > 0.2, glows);
        figure("nest", 0, x, y + 2, false, glows);
        if (flies > 0 && flies < 1) wings(lerp(w * 0.98, x, 1 - (1 - flies) ** 1.6), lerp(horizon * 0.2, y - 4, flies ** 2), Math.sin(clock * 20), LITWOOD + 1);
      });
      if (solved < 3 || home < 12 || starlight < 0.2) return;
      for (let i = tree.hand; i < N; i += 97) { // lanterns
        if (Math.sin(clock * 0.6 + i) < -0.6) continue;
        dots(nodeX[i] + leanX[i], nodeY[i] + leanY[i], CROSS, LITWOOD + 1);
        dot(nodeX[i] + leanX[i], nodeY[i] + leanY[i], LITWOOD + 4);
      }
    }
    function paintLight(clock) {
      if (told) return;
      const [x, y] = [Math.round(light.x), Math.round(light.y + (flight ? 0 : Math.sin(clock * 2.1) * 1.2))];
      const breath = 4.6 + Math.sin(clock * 1.6) * 0.9 + (home >= 0 ? Math.min(3, home * 3) : 0);
      for (let dy = -9; dy < 10; dy++) {
        for (let dx = -9; dx < 10; dx++) {
          if (1.25 - Math.hypot(dx, dy) / breath > mixed[((y + dy) & 7) * w + clamp(x + dx, 0, w - 1)]) dot(x + dx, y + dy, HALO);
        }
      }
      if (party >= 0 && flight) {
        dots(x, y, [[0, -3], [0, -4], [-1, -5], [1, -5]], LIGHT);
        dots(x, y, [[-2, -6], [0, -6], [2, -6], [-3, -7], [3, -7], [-1, -7], [1, -7]], STAR);
      }
      const ray = 5 + Math.round(Math.sin(clock * 2.6));
      dots(x, y, [[0, 0], [1, 0], [0, 1], [1, 1], [0, -1], [1, -1], [-1, 0], [2, 0], [0, 2], [0, -2], [-ray, 0], [ray + 1, 0], [0, -ray], [0, ray + 1]], LIGHT);
    }

    // ---- what the page says --------------------------------------------------------------------------
    const LINES = [
      ["pick a season, then hop up to the nest", "stop on bare wood, it is there in every season"],
      ["now reach the nest on the right side", "the leaf that turns gold lasts from summer into autumn"],
      ["now the nest at the top, plan your way", "follow the dots down from the nest to find the way"],
    ];
    const THINGS_ON_IT = ["blossom", "leaf", "apple", "snow"];
    // The next right move: a perch to hop to, or the season to go to, however far that is
    function nextMove() {
      let [p, s, next] = [here, season, null];
      for (;;) {
        const move = moves(route, p, s).find((m) => route.left[m.p * 4 + m.s] < route.left[p * 4 + s]);
        if (!move || (next && move.turn !== next.turn)) return next;
        if (!move.turn) return move;
        [p, s, next] = [move.p, move.s, move];
      }
    }
    function help(level) {
      if (!plays()) return "";
      const next = level > 1 && nextMove();
      if (!next) return LINES[solved][Math.min(level, 1)];
      if (next.turn) return `tap the ${THINGS_ON_IT[next.s]} card, for ${["spring", "summer", "autumn", "winter"][next.s]}`;
      const [p, q] = [route.spots[here], route.spots[next.p]];
      const thing = next.p === route.goal ? "nest" : q.seasons ? THINGS_ON_IT[q.seasons[0]] : "bare wood";
      const side = q.x - p.x > 14 * k ? " on the right" : q.x - p.x < -14 * k ? " on the left" : q.y < p.y ? " above" : " below";
      return `tap the ${thing}${side}`;
    }
    function demo(level) {
      if (!plays() || (level < 2 && solved)) return null;
      const press = ({ x, y }) => [[x, y + 12], [x, y, true], [x, y]];
      if (level < 2) return [route.spots[1], route.spots[2], stations[1], route.spots[3]].flatMap(press);
      const next = nextMove();
      return next && press(next.turn ? stations[next.s] : route.spots[next.p]);
    }
    function again() {
      if (!plays()) return;
      want = 0;
      send(0, 0.6, 8);
    }

    // ---- one frame --------------------------------------------------------------------------------
    const air = { light: [0, 0], cast: [0, 0, 0], stars: 0 };
    function colourise(u) { // sets the colours for this moment
      let s = 0;
      while (STOPS[s + 1].at < u) s++;
      const [a, b] = [STOPS[s], STOPS[s + 1]];
      const t = smooth(a.at, b.at, u);
      const [from, to] = [PALETTES[a.i], PALETTES[b.i]];
      const night = dream();
      for (let i = 0; i < ROLES; i++) {
        colours[i] = pack([0, 1, 2].map((c) => lerp(lerp(from[i][c], to[i][c], t), PALETTES[NIGHT][i][c], night)));
      }
      const [ma, mb] = [MOMENTS[a.i], MOMENTS[b.i]];
      for (const name of ["light", "cast"]) for (let i = 0; i < ma[name].length; i++) air[name][i] = lerp(ma[name][i], mb[name][i], t);
      air.stars = Math.max(night, lerp(ma.stars || 0, mb.stars || 0, t));
      return air;
    }
    let frames = 0;
    let yesterday = 0;
    function live(clock, dt, pointer) {
      const [u, v] = play(dt, pointer); // the date, and the one that the light is taken from
      moved = u - yesterday < -50 ? 0 : u - yesterday;
      for (const g of free ? now.gusts : []) if (yesterday < g && u >= g) gusts.push({ x: -120, much: 0.75 + 0.4 * rnd() });
      yesterday = u;
      blow(clock, u, dt, pointer);
      lean();
      snowOnBranches(u, dt);
      weather(clock, dt, u);
      glow(dt);
      return [u, v];
    }
    newYear(0);
    // A few seconds ahead, so that the first picture is in the middle of things
    for (let clock = -4; clock < 0; clock += 0.125) live(clock, 0.125, null);
    const [first, shown] = live(0, 0, null);
    for (let i = 0; i < 4; i++) dress(first, colourise(shown).light, i, 4);
    shadeWood(first, air.light, 0, 1);
    mixSky(shown, 0, skyEnd);

    return {
      frame(clock, dt, pointer) {
        const [u, v] = live(clock, dt, pointer);
        const { light: from, cast, stars: starlight } = colourise(v);
        frames++;
        dress(u, from, frames % 6, 6);
        shadeWood(u, from, frames % 8, 8);
        const strip = Math.ceil(skyEnd / 10);
        mixSky(v, (frames % 10) * strip, Math.min(skyEnd, (frames % 10 + 1) * strip));
        if (frames % 3 === 1) castShadow(cast);

        paintSky(clock, u, v, starlight);
        paintLand(clock, u, starlight);
        paintGround(clock, u, cast);
        paintGrass(blades, 0, behindTrunk, u);
        paintTree();
        paintNests(clock, starlight);
        paintGrass(blades, behindTrunk, blades.length, u);
        company(clock, u, dt, starlight);
        fly(clock, u, dt);
        paintBits();
        paintGrass(front, 0, front.length, u);
        fireflies(clock, v);
        if (!free && home < 0) {
          if (party < 0 || flight) paintPerches(clock, pointer);
          paintDial(clock, pointer);
        }
        paintLight(clock);
        for (let i = 0; i < data.length; i++) data[i] = colours[paint[i]];
        pic.show();
      },
      press(x, y) {
        if (free) startle(x, y);
      },
      goal: () => (solved === 3 || party >= 0 ? { round: solved - (party >= 0), of: 3, part: 1 } : { round: solved, of: 3, part: height() }),
      help,
      demo,
      again,
    };
  }

  MOTES.add({ id: "tree", title: "one tree, one year", glow: "#ffb7c5", open });
})();
