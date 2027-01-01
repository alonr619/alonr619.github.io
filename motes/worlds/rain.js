// The window of a late train in the rain. The city outside is drawn first, sharp, from flat sprites
// that slide past at the speed of their distance. Then comes the glass: fog that turns the lights
// into soft discs, drops that show the city upside down, and the clear trails they leave.
//
// The puzzle: the light is in a big drop that has to run down to the cat on the sill. One draws its
// way with a finger. Running dries it out, twice as fast through frost, and the gold drops on the way
// give it water again. Water never runs up.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, fbm, hex, pack, bayer, BAYER } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const SPEED = 300; // art pixels a second, for something right beside the track
  const FOG_BACK = 30; // seconds until wiped glass is mostly fogged again
  const FINGER = 5; // how wide a line you wipe, as a radius
  const DROPS = 300; // at most
  const LET_GO = [4, 6.6]; // how big a drop gets before it runs, as a radius
  const WIND = 0.6; // how far the train's wind bends their way at full speed. 1 = 45 degrees
  const START = 7.6; // where the journey begins, in seconds of travel. See JOURNEY
  // What the train passes, each until this many seconds of travel at full speed. Then it starts again.
  const JOURNEY = [
    ["river", 16], ["street", 44], ["road", 45], ["street", 72], ["station", 90], ["edge", 102],
    ["field", 138], ["edge", 148], ["street", 172], ["road", 173], ["street", 200],
  ];
  const PLATFORM = 81; // where on that journey it stops
  const STOP = 13; // seconds it stays there
  const BRAKE = 40; // how hard it slows down and speeds up, in pixels a second, each second

  // The puzzle. `start` and `drops` are places from 0 to 1, across and down, in an area that always has
  // about the same shape (see `area`), once for wide windows and once for tall ones. `frost` are streaks
  // from one place to another. A full drop holds 1, a gold one gives `gain`. `way` is an order of drops that
  // works: the glass is made just so thirsty that on this way `spare` of it all is left over. I tried
  // every order in 26 shapes of window. The straight way is always too dry. In rounds two and three
  // always going to the nearest drop mostly is as well, and at least two orders work.
  const ROUNDS = {
    wide: [
      { start: [0.72, 0], drops: [[0.6, 0.6]], frost: [], gain: 0.5, spare: 0.17, way: [0] },
      {
        start: [0.709, 0], drops: [[0.574, 0.134], [0.797, 0.582], [0.697, 0.695], [0.107, 0.253], [0.877, 0.386]],
        frost: [], gain: 0.45, spare: 0.1, way: [4, 1, 2],
      },
      {
        start: [0.3, 0],
        drops: [[0.374, 0.1], [0.947, 0.705], [0.334, 0.833], [0.556, 0.17], [0.569, 0.369], [0.219, 0.64], [0.641, 0.94], [0.658, 0.527]],
        frost: [[0.235, 0.122, 0.492, 0.447], [0.02, 0.511, 0.259, 0.197]], gain: 0.42, spare: 0.08, way: [0, 3, 4, 2],
      },
    ],
    tall: [
      { start: [0.86, 0], drops: [[0.42, 0.5]], frost: [], gain: 0.5, spare: 0.17, way: [0] },
      {
        start: [0.865, 0], drops: [[0.127, 0.421], [0.102, 0.155], [0.388, 0.1], [0.587, 0.219], [1, 0.274]],
        frost: [], gain: 0.45, spare: 0.1, way: [2, 1, 0],
      },
      {
        start: [0.594, 0],
        drops: [[1, 0.657], [0.37, 0.688], [0.916, 0.456], [0, 0.77], [0.868, 0.13], [0.059, 0.893], [0.086, 0.1], [0.368, 0.206]],
        frost: [[0.152, 0.409, -0.217, 0.885], [0.505, 0.661, 0.849, 0.9]], gain: 0.42, spare: 0.08, way: [7, 1, 3, 5],
      },
    ],
  };
  const GRAB = 18; // how near the big drop or the end of the line one has to press
  const SNAP = 11; // how near a gold drop the line jumps to it
  const STRAIGHT = 7; // the line stays straight until the finger is this far beside it

  // Everything in the picture has one of these colours.
  const COLOURS = {
    none: "#000000",
    ink: "#04060c", night: "#070d18", deep: "#0a1523", dusk: "#0e1f30", slate: "#143043", steel: "#1c4252",
    teal: "#295c67", sea: "#3f7b7e", mist: "#669d94", pale: "#a0c4ae", white: "#d9e7cb",
    storm: "#0f1a30", cloud: "#18273f", plum: "#2a2c3e", umber: "#44353c", rust: "#6d4738", ember: "#985b34",
    amber: "#cb7a2e", sodium: "#f1a03c", honey: "#ffcb6e", cream: "#fff0bf",
    wine: "#48161f", red: "#a42b2a", flame: "#f05238", moss: "#174b40", green: "#54d28c",
    coal: "#0e0a0e", bark: "#1b1215", wood: "#2e1e1c", oak: "#4a2f25", tan: "#785038", skin: "#ae7f57", paper: "#e4cfa8",
    spark: "#fffae6", halo: "#f5d391", // the lost light
    farPane: "#143043", nearPane: "#0e1f30", // dark windows with somebody behind them, who may still switch on a lamp
  };
  const NAMES = Object.keys(COLOURS);
  const C = Object.fromEntries(NAMES.map((name, i) => [name, i]));
  const RGB = NAMES.map((name) => hex(COLOURS[name]));
  const PACKED = Uint32Array.from(RGB, pack);
  const [RED, GREEN, BLUE] = [0, 1, 2].map((k) => Float32Array.from(RGB, (c) => c[k]));
  const row = (...names) => Uint8Array.from(names, (name) => C[name]);

  const SKY = row("night", "deep", "storm", "cloud", "plum", "umber", "rust", "ember");
  const INSIDE = {
    wood: row("coal", "coal", "bark", "wood", "oak", "tan", "skin"),
    cloth: row("coal", "bark", "bark", "wine", "wine", "red"),
    rubber: row("ink", "ink", "coal", "deep", "slate", "teal"),
    paper: row("bark", "wood", "oak", "tan", "skin", "paper"),
    fur: row("ink", "coal", "bark", "wood", "oak", "tan", "skin", "paper"),
  };
  const RIM = [row("dusk", "slate", "steel", "teal", "sea", "mist"), row("umber", "rust", "ember", "amber", "sodium", "honey")];
  const STONE = row("dusk", "slate", "umber", "ember", "amber");
  const COLD = row("night", "deep", "storm", "cloud", "slate", "steel", "teal", "sea", "mist", "pale");
  const LAMPS = ["cream", "honey", "sodium", "flame", "green", "white"]; // these shine through fog

  // The same colour lying in a puddle or a river.
  const WET = Uint8Array.from(NAMES, (_, i) => i);
  for (const [a, b] of Object.entries({
    white: "mist", pale: "sea", mist: "teal", sea: "steel", teal: "slate", steel: "dusk", slate: "dusk", dusk: "deep",
    cream: "honey", honey: "sodium", sodium: "amber", amber: "ember", ember: "rust", rust: "umber", umber: "plum",
    plum: "cloud", cloud: "storm", storm: "deep", farPane: "dusk", nearPane: "deep", flame: "red", red: "wine", green: "moss", paper: "tan",
  })) WET[C[a]] = C[b];

  // And the city while there is a puzzle: blue and dark, so that gold belongs to the drops that count.
  const COOL = Uint8Array.from(NAMES, (_, i) => i);
  for (const [a, b] of Object.entries({
    cream: "mist", honey: "mist", sodium: "sea", amber: "teal", ember: "steel", rust: "slate", umber: "cloud", plum: "cloud",
    flame: "wine", red: "wine", paper: "sea", skin: "teal", tan: "steel", oak: "slate", mist: "sea", sea: "teal",
  })) COOL[C[a]] = C[b];

  // The nearest of our colours for any colour, five bits for each of red, green and blue.
  const NEAREST = new Uint8Array(32768);
  for (let i = 0; i < 32768; i++) {
    const [r, g, b] = [((i >> 10) + 0.5) * 8, (((i >> 5) & 31) + 0.5) * 8, ((i & 31) + 0.5) * 8];
    let best = 1e9;
    for (let k = 1; k < RGB.length; k++) {
      const far = (r - RED[k]) ** 2 * 1.1 + (g - GREEN[k]) ** 2 * 1.7 + (b - BLUE[k]) ** 2 * 0.8;
      if (far < best) {
        best = far;
        NEAREST[i] = k;
      }
    }
  }

  // From a brightness plus 64 to five bits, for brightnesses a little below 0 or far above 255.
  const FIVE = Uint8Array.from({ length: 1024 }, (_, v) => clamp((v - 64) >> 3, 0, 31));
  const nearest = (r, g, b) => PACKED[NEAREST[(FIVE[r | 0] << 10) | (FIVE[g | 0] << 5) | FIVE[b | 0]]];

  const pickOf = (r, list) => list[Math.floor(r() * list.length)];

  // ---- sprites -----------------------------------------------------------
  // A sprite is a small picture in palette numbers, 0 where you can see through. `lights` are
  // the lamps in it: [x, y, colour, radius of the disc they make in the fog].
  function sheet(w, h) {
    const px = new Uint8Array(w * h);
    const s = {
      w, h, px, lights: [],
      rect(x, y, a, b, colour) {
        const [x0, x1] = [Math.max(0, Math.round(x)), Math.min(w, Math.round(x + a))];
        const [y0, y1] = [Math.max(0, Math.round(y)), Math.min(h, Math.round(y + b))];
        for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) px[j * w + i] = colour;
        return s;
      },
    };
    return s;
  }

  const FAR = { face: C.dusk, side: C.deep, edge: C.slate, pane: C.slate, home: C.farPane, lit: row("ember", "amber", "sodium", "honey"), cool: C.sea };
  const MID = { face: C.deep, side: C.night, edge: C.slate, pane: C.dusk, home: C.nearPane, lit: row("amber", "sodium", "honey", "cream"), cool: C.mist };

  // A tower or a block of flats. Offices light whole floors, homes a window here and there.
  function block(r, bw, bh, look, [ww, wh, gapX, gapY]) {
    const top = 16;
    const s = sheet(bw, bh + top);
    const corner = Math.round(bw * lerp(0.55, 0.8, r()));
    s.rect(0, top, corner, bh, look.face).rect(corner, top, bw - corner, bh, look.side);
    s.rect(0, top, corner, 1, look.edge);
    const crown = r();
    if (crown < 0.3) {
      s.rect(bw * 0.2, top - 6, bw * 0.45, 6, look.face).rect(bw * 0.2, top - 6, bw * 0.45, 1, look.edge);
    } else if (crown < 0.5) {
      for (let i = 0; i < 9; i++) s.rect(0, top - i, corner * (1 - i / 9), 1, look.face); // a slanted roof
    } else if (crown < 0.72) {
      s.rect(bw * 0.3, top - 8, 7, 5, look.side).rect(bw * 0.3 + 1, top - 9, 5, 9, look.side); // a water tank
    }
    const office = r() < 0.45;
    const much = office ? lerp(0.15, 0.5, r()) : lerp(0.06, 0.24, r());
    const [main, second] = [pickOf(r, look.lit), pickOf(r, look.lit)];
    const across = Math.floor((bw - 3) / (ww + gapX));
    for (let j = 0; ; j++) {
      const y = top + 4 + j * (wh + gapY);
      if (y + wh > top + bh - 6) break;
      const whole = office && r() < much;
      const [from, to] = [Math.floor(r() * across * 0.6), across * lerp(0.5, 1.1, r())];
      for (let i = 0; i < across; i++) {
        const x = 2 + i * (ww + gapX);
        if (x < corner && x + ww > corner) continue;
        const lit = office ? whole && i >= from && i < to : r() < much;
        const colour = lit ? (r() < 0.75 ? main : r() < 0.6 ? second : look.cool) : x >= corner ? 0 : r() < 0.4 ? look.home : look.pane;
        if (colour) s.rect(x, y, ww, wh, colour);
        if (lit && ww > 2 && r() < 0.5) s.rect(x, y, ww, 1, look.lit[0]); // a blind
      }
    }
    if (!office && ww > 2 && r() < 0.6) { // the light on the stairs
      const x = corner - ww - 2;
      for (let y = top + 6; y < top + bh - 8; y += wh + gapY) s.rect(x, y, ww - 1, wh + 1, look.lit[1]);
    }
    return s;
  }

  function lowShops(r, tall) {
    const bw = Math.round(lerp(90, 170, r()));
    const storeys = r() < 0.55 ? 1 : 2;
    const shop = Math.round(23 * tall);
    const storey = Math.round(17 * tall);
    const bh = shop + storey * storeys;
    const top = 8;
    const s = sheet(bw, bh + top);
    s.rect(0, top, bw, bh, C.night).rect(0, top, bw, 1, C.steel).rect(0, top + 1, bw, 1, C.dusk);
    for (let x = 8 + r() * 30; x < bw - 12; x += 24 + r() * 50) {
      s.rect(x, 2 + r() * 3, 5, 8, C.night).rect(x, 3, 5, 1, C.slate); // chimneys and vents
    }
    // Homes above the shops.
    for (let j = 0; j < storeys; j++) {
      for (let x = 6; x < bw - 8; x += 13) {
        const lit = r() < 0.27;
        const y = top + 5 + j * storey;
        s.rect(x, y, 6, 8, lit ? (r() < 0.5 ? C.honey : C.sodium) : r() < 0.5 ? C.nearPane : C.dusk);
        if (lit) s.rect(x, y, r() < 0.5 ? 2 : 6, r() < 0.5 ? 8 : 3, C.amber).rect(x + 3, y, 1, 8, C.ember);
        s.rect(x - 1, y + 8, 8, 1, C.slate);
      }
    }
    // The shops.
    const y = top + storey * storeys;
    s.rect(0, y, bw, 1, C.slate);
    for (let x = 3; x < bw - 18; ) {
      const wide = Math.min(bw - x - 3, Math.round(lerp(22, 42, r())));
      if (r() < 0.62) {
        const light = r() < 0.75 ? row("honey", "sodium", "amber") : row("white", "pale", "mist");
        s.rect(x, y + 7, wide, shop - 7, light[1]).rect(x, y + 7, wide, 3, light[0]);
        s.rect(x, y + shop - 5, wide, 5, light[2]);
        for (let i = x + 3; i < x + wide - 9; i += 3 + r() * 5) { // what is on the shelves
          const high = 2 + r() * 5;
          s.rect(i, y + shop - 3 - high, 1 + r() * 3, high, r() < 0.5 ? C.ember : C.umber);
        }
        s.rect(x + wide - 7, y + 8, 1, shop - 8, C.umber); // the door
        const awning = r() < 0.4 ? row("red", "wine") : r() < 0.5 ? row("teal", "steel") : row("umber", "plum");
        for (let i = 0; i < wide + 2; i++) s.rect(x - 1 + i, y + 3, 1, 4, awning[(i >> 2) & 1]);
        s.rect(x - 1, y + 7, wide + 2, 1, C.night);
        s.lights.push([x + (wide >> 1), y + 10, light[0], 7]);
      } else {
        s.rect(x, y + 6, wide, shop - 6, C.deep);
        for (let i = 8; i < shop; i += 2) s.rect(x, y + i, wide, 1, C.dusk); // shutters
      }
      x += wide + 3 + r() * 5;
    }
    return s;
  }

  // Two towers, cables with lamps on them, and a road. It stands across the river.
  function bridge(wide, high) {
    const s = sheet(wide, high + 4);
    const road = high - 7;
    const towers = [0.27, 0.73].map((k) => Math.round(wide * k));
    s.rect(0, road, wide, 2, C.night).rect(0, road, wide, 1, C.steel);
    for (let x = 0; x < wide; x++) {
      // The cable hangs from tower to tower, and down to the banks.
      const k = x < towers[0] ? 1 - x / towers[0] : x > towers[1] ? (x - towers[1]) / (wide - towers[1]) : 0;
      const middle = (x - (towers[0] + towers[1]) / 2) / ((towers[1] - towers[0]) / 2);
      const y = k ? lerp(6, road, 1 - (1 - k) ** 1.6) : lerp(road - 5, 6, middle ** 2);
      s.rect(x, y, 1, 1, x % 5 ? C.slate : C.honey);
      if (x % 5 === 0) s.rect(x, y + 1, 1, road - y - 1, C.dusk);
      if (x % 9 === 4) s.rect(x, road - 1, 1, 1, C.sodium);
    }
    for (const x of towers) {
      s.rect(x - 2, 4, 1, high, C.slate).rect(x + 2, 4, 1, high, C.slate);
      for (const y of [4, 0.3 * high, 0.6 * high]) s.rect(x - 2, y, 5, 1, C.slate);
      s.rect(x, 2, 1, 2, C.flame).lights.push([x, 2, C.flame, 2]);
    }
    return s;
  }

  function house(r, bw, bh, lit) {
    const roof = Math.round(bw * 0.4);
    const s = sheet(bw + 4, bh + roof + 3);
    const top = roof + 3;
    s.rect(bw * 0.68, 1, 4, roof, C.night); // the chimney
    for (let i = 0; i < roof; i++) {
      const half = ((i + 1) / roof) * (bw / 2 + 2);
      s.rect(bw / 2 + 2 - half, 3 + i, half * 2, 1, C.night).rect(bw / 2 + 2 - half, 3 + i, 2, 1, C.slate);
    }
    s.rect(2, top, bw, bh, C.deep);
    for (let y = top + 3; y < top + bh - 4; y += 9) {
      for (let x = 5; x < bw - 3; x += 9) {
        const on = r() < lit;
        s.rect(x, y, 4, 5, on ? C.honey : C.night);
        if (on) s.rect(x + 2, y, 1, 5, C.ember).lights.push([x + 2, y + 2, C.sodium, 4]);
      }
    }
    return s;
  }

  function tree(r, wide, high) {
    const s = sheet(wide, high);
    s.rect(wide / 2 - 1, high * 0.5, 2, high, C.ink);
    for (let k = 0; k < 9; k++) {
      const [x, y, size] = [wide * lerp(0.28, 0.72, r()), high * lerp(0.2, 0.55, r()), wide * lerp(0.16, 0.3, r())];
      for (let j = -size; j <= size; j++) {
        const half = Math.sqrt(size * size - j * j) * (0.85 + r() * 0.3);
        s.rect(x - half, y + j, half * 2, 1, C.night);
        if (j < 0) s.rect(x - half, y + j, 1 + r() * 2, 1, C.dusk);
      }
    }
    return s;
  }

  function person(r, umbrella) {
    const s = sheet(15, 25);
    const coat = pickOf(r, [C.umber, C.slate, C.plum, C.steel, C.oak]);
    s.rect(5, 19, 2, 6, C.ink).rect(8, 19, 2, 6, C.ink); // legs
    s.rect(4, 11, 7, 9, coat).rect(10, 11, 1, 9, C.night);
    s.rect(6, 7, 4, 4, C.tan).rect(6, 7, 4, 1, C.bark).rect(9, 8, 1, 3, C.oak);
    if (umbrella) {
      s.rect(11, 5, 1, 9, C.ink);
      [5, 9, 13, 15].forEach((wide, i) => s.rect(7.5 - wide / 2, 1 + i, wide, 1, i < 2 ? umbrella[0] : umbrella[1]));
    }
    return s;
  }

  function car(r) {
    const s = sheet(38, 14);
    const paint = pickOf(r, [C.dusk, C.steel, C.umber, C.wine]);
    s.rect(9, 0, 17, 6, paint).rect(7, 2, 21, 4, paint).rect(1, 5, 36, 6, paint).rect(1, 5, 36, 1, C.steel);
    s.rect(10, 2, 7, 4, C.night).rect(19, 2, 7, 4, C.night).rect(9, 0, 17, 1, C.steel);
    for (const x of [6, 27]) s.rect(x, 9, 6, 5, C.ink).rect(x + 2, 11, 2, 1, C.steel);
    s.rect(35, 6, 3, 2, C.cream).rect(0, 6, 2, 2, C.flame);
    s.lights.push([37, 7, C.cream, 6], [0, 7, C.flame, 3]);
    return s;
  }

  // A length of the platform: a roof on two posts, lamps under it, a bench.
  function platform(r, wide, high) {
    const s = sheet(wide, high);
    s.rect(0, 0, wide, 5, C.night).rect(0, 0, wide, 1, C.steel).rect(0, 5, wide, 1, C.rust);
    for (const x of [18, wide - 22]) s.rect(x, 5, 3, high, C.night).rect(x, 5, 1, high, C.slate);
    for (const x of [wide * 0.25 - 6, wide * 0.75 - 6]) {
      s.rect(x, 6, 13, 1, C.ink).rect(x, 7, 13, 2, C.cream).rect(x + 2, 9, 9, 1, C.honey);
      s.lights.push([x + 6, 8, C.honey, 8]);
    }
    const b = Math.round(wide * 0.42);
    s.rect(b, high - 11, 26, 2, C.oak).rect(b, high - 6, 26, 2, C.tan);
    for (const x of [b + 2, b + 23]) s.rect(x, high - 11, 1, 11, C.ink);
    return s;
  }

  // One carriage of the other train, with people on their way home.
  function carriage(r, wide, high) {
    const s = sheet(wide, high);
    const [y, tall] = [Math.round(high * 0.17), Math.round(high * 0.36)];
    s.rect(0, 0, wide, high, C.dusk).rect(0, 0, wide, 2, C.steel).rect(0, 2, wide, 3, C.slate);
    for (let x = 14; x < wide - 40; x += 48) {
      s.rect(x - 1, y - 1, 38, tall + 1, C.night).rect(x, y, 36, tall, C.sodium).rect(x, y, 36, 5, C.honey);
      s.rect(x, y, 36, 1, C.cream).rect(x + 4, y + 2, 28, 1, C.cream).rect(x, y + tall - 6, 36, 6, C.amber);
      s.lights.push([x + 18, y + 6, C.honey, 11]);
      for (const seat of [2, 26]) s.rect(x + seat, y + tall * 0.5, 8, tall, C.rust).rect(x + seat, y + tall * 0.5, 8, 1, C.ember);
      if (r() > 0.62) continue;
      const [at, head] = [x + pickOf(r, [9, 19]), y + tall * 0.32];
      s.rect(at, head, 6, 7, C.oak).rect(at, head, 6, 2, C.bark);
      s.rect(at - 2, head + 7, 10, tall, pickOf(r, [C.umber, C.wine, C.slate]));
      if (r() < 0.5) s.rect(at + 7, y + tall * 0.7, 6, 5, C.paper).rect(at + 9, y + tall * 0.7, 1, 5, C.tan); // a book
    }
    s.rect(0, y + tall, wide, high, C.dusk).rect(0, y + tall, wide, 1, C.steel);
    s.rect(0, high * 0.62, wide, 3, C.red).rect(0, high * 0.62 + 3, wide, 1, C.wine);
    return s.rect(0, 0, 3, high, C.ink).rect(wide - 3, 0, 3, high, C.ink);
  }

  // ---- opening the window ------------------------------------------------
  function open(canvas, { w, h, reduced, done, from = 0, safe, sing, tell, found }) {
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(w, h);
    const data = new Uint32Array(image.data.buffer);
    const r = random(11);

    // The glass, the eye line, and how the ground runs away from us: something that slides past
    // at `f` times SPEED stands on the row horizon + DEEP * f.
    const upright = h > w;
    const small = h < 230;
    const side = upright ? 7 : Math.round(clamp(w * 0.03, 8, 16));
    const [left, right] = [side, w - side];
    const top = upright ? 9 : small ? 6 : 10;
    const bottom = h - (upright ? 90 : small ? 27 : 38);
    const horizon = Math.round(top + (bottom - top) * (upright ? 0.6 : 0.56));
    const DEEP = (bottom - horizon) / 0.4;
    const cx = Math.round(w * 0.5);
    const tall = clamp((horizon - top) / 140, 0.62, 1.6); // for towers
    const near = clamp(DEEP / 275, 0.72, 1.15); // for the street
    const base = (f) => Math.round(horizon + DEEP * f);

    const LOOP = JOURNEY.at(-1)[1] * SPEED;
    const places = JOURNEY.map(([kind, to], i) => ({ kind, from: (i ? JOURNEY[i - 1][1] : 0) * SPEED, to: to * SPEED }));
    const wrap = (v) => v - Math.floor(v / LOOP) * LOOP;
    const ahead = (v) => wrap(v + LOOP / 2) - LOOP / 2; // from -LOOP / 2 to LOOP / 2
    const placeAt = (at) => places.find((p) => wrap(at) < p.to) || places[0];

    const city = new Uint8Array(w * h); // the view, sharp, in palette numbers
    let s = START * SPEED; // how far the train is
    let speed = SPEED;

    // Lamps of this frame, for the discs they make in the fog.
    const lamps = new Float32Array(4 * 80);
    let lampCount = 0;
    function shine(x, y, colour, size) {
      if (lampCount >= 80 || x < left - 9 || x > right + 9 || y > bottom + 6) return;
      const n = lampCount++ * 4;
      lamps[n] = x;
      lamps[n + 1] = y;
      lamps[n + 2] = colour;
      lamps[n + 3] = size;
    }
    function stamp(sprite, x, y) { // x: left edge, y: the row it stands on
      x = Math.round(x);
      const up = y - sprite.h;
      const { w: sw, px } = sprite;
      const [x0, x1] = [Math.max(left, x), Math.min(right, x + sw)];
      if (x0 >= x1) return;
      for (let j = Math.max(top, up); j < Math.min(bottom, y); j++) {
        let from = (j - up) * sw + x0 - x;
        for (let i = j * w + x0, end = j * w + x1; i < end; i++, from++) if (px[from]) city[i] = px[from];
      }
      for (const [lx, ly, colour, size] of sprite.lights) shine(x + lx, up + ly, colour, size);
    }
    function dot(x, y, colour) {
      if (x >= left && x < right && y >= top && y < bottom) city[y * w + x] = colour;
    }
    function bar(x, y, a, b, colour) {
      x = Math.round(x);
      y = Math.round(y);
      const [x0, x1] = [Math.max(left, x), Math.min(right, x + a)];
      for (let j = Math.max(top, y); j < Math.min(bottom, y + b); j++) {
        for (let i = x0; i < x1; i++) city[j * w + i] = colour;
      }
    }

    // ---- what stands where ------------------------------------------------
    const scale = (v) => Math.round(v * tall);
    const farTowers = Array.from({ length: 16 }, (_, i) =>
      block(r, 16 + Math.floor(r() * 26), scale(34 + (i / 15) ** 1.6 * 92), FAR, [1, 2, 2, 2]));
    const flats = Array.from({ length: 14 }, () =>
      block(r, 44 + Math.floor(r() * 50), scale(46 + r() * 58), MID, [3, 4, 3, 5]));
    const shops = Array.from({ length: 12 }, () => lowShops(r, near));

    const trees = Array.from({ length: 5 }, () => tree(r, 26 + Math.floor(r() * 18), Math.round((34 + r() * 20) * near)));
    const houses = Array.from({ length: 6 }, () => house(r, 26 + Math.floor(r() * 12), 14 + Math.floor(r() * 2) * 8, 0.3));
    const home = house(r, 30, 14, 1);
    const umbrellas = [row("steel", "slate"), row("umber", "plum"), row("teal", "steel"), row("rust", "umber")];
    const people = Array.from({ length: 8 }, (_, i) => person(r, i < 6 && umbrellas[i & 3]));
    const redUmbrella = person(r, row("flame", "red"));
    const cars = Array.from({ length: 4 }, () => car(r));
    const roof = platform(r, 150, Math.round(66 * near));
    const span = bridge(Math.round(places[0].to * 0.045) + 30, scale(64));
    const other = [carriage(r, 300, Math.round(DEEP * 0.41 + 34)), carriage(r, 300, Math.round(DEEP * 0.41 + 34))];

    // The far skyline: one long strip that goes round.
    const skyline = sheet(1400, scale(80));
    for (let x = 0; x < 1400; ) {
      const wide = 7 + Math.floor(r() * 16);
      const swell = 0.5 + 0.5 * noise(x / 130, 3.3);
      const high = scale(8 + swell ** 2 * 80 * lerp(0.55, 1, r()));
      const y = skyline.h - high;
      skyline.rect(x, y, wide, high, C.cloud).rect(x + wide - 3, y, 3, high, C.storm);
      if (high > scale(44) && r() < 0.6) skyline.rect(x + wide / 2, y - 7, 1, 7, C.cloud);
      for (let k = 0; k < (wide * high) / 34; k++) {
        skyline.rect(x + 1 + r() * (wide - 2), y + 2 + r() * (high - 8), 1, 1, pickOf(r, [C.ember, C.ember, C.amber, C.amber, C.sodium]));
      }
      x += wide + (r() < 0.25 ? 3 : 0);
    }

    // A layer: things in a row, x in its own pixels, sliding past at `f` times the speed.
    function layer(f, fill) {
      const long = LOOP * f;
      const things = [];
      for (let x = 0; x < long; ) x += fill(x, placeAt(x / f), things);
      return { f, long, things };
    }
    const pick = (list) => pickOf(r, list);
    const towerLine = layer(0.045, (x, place, things) => {
      if (place.kind === "river" && !x) things.push({ x: -15, sprite: span });
      if (place.kind === "river" || place.kind === "field") return 8;
      const quiet = place.kind === "edge" ? 0.25 : 1;
      const swell = clamp(0.5 + noise(x / 170, 9.1) * 0.9) * quiet;
      const sprite = farTowers[clamp(Math.floor(swell * 16 + (r() - 0.5) * 5), 0, 15)];
      things.push({ x, sprite });
      return sprite.w + (r() < 0.3 ? r() * 14 : -2);
    });
    const flatLine = layer(0.14, (x, place, things) => {
      if (place.kind === "edge" || place.kind === "station") {
        const sprite = r() < (place.kind === "edge" ? 0.6 : 0.1) ? pick(houses) : pick(trees);
        things.push({ x, sprite });
        return sprite.w * lerp(0.7, 1.6, r());
      }
      if (place.kind === "field") { // one house with its lights on, and hardly a tree
        const at = x / 0.14 - place.from;
        const sprite = at > 4300 && !things.home ? (things.home = home) : pick(trees);
        things.push({ x, sprite });
        return sprite.w + 40 + r() * 190;
      }
      const sprite = pick(flats);
      if (place.kind !== "street" || (x + sprite.w) / 0.14 > place.to) return 12;
      things.push({ x, sprite });
      return sprite.w + (r() < 0.55 ? 10 + r() * 90 : 1);
    });
    const shopLine = layer(0.3, (x, place, things) => {
      if (place.kind === "station") {
        if ((x + 150) / 0.3 > place.to - 200) return 12;
        things.push({ x, sprite: roof });
        for (let k = r() * 3; k < 3; k++) if (r() < 0.6) things.push({ x: x + 20 + k * 42 + r() * 20, sprite: pick(people) });
        return 150;
      }
      const sprite = pick(shops);
      if (place.kind === "street" && r() < 0.22) {
        const one = pick(trees);
        things.push({ x, sprite: one });
        return one.w + 4;
      }
      if (place.kind !== "street" || (x + sprite.w) / 0.3 > place.to) return 12;
      things.push({ x, sprite });
      return sprite.w + (r() < 0.5 ? 16 + r() * 70 : 2);
    });
    // People and parked cars in front of the shops, and the one with the red umbrella.
    const kerbLine = layer(0.335, (x, place, things) => {
      if (place.kind !== "street") return 12;
      const sprite = r() < 0.4 ? pick(cars) : pick(people);
      if ((x + 60) / 0.335 > place.to) return 12;
      things.push({ x, sprite });
      return sprite.w + 14 + r() ** 2 * 150;
    });
    kerbLine.things.push({ x: (PLATFORM * SPEED + 90) * 0.335, sprite: redUmbrella });
    function drawLayer({ f, long, things }) {
      const from = s * f - cx;
      for (const { x, sprite } of things) {
        let at = x - from;
        at -= Math.floor((at + 320) / long) * long;
        if (at < right) stamp(sprite, at, base(f));
      }
    }

    // ---- the sky ----------------------------------------------------------
    const CLOUDS = [512, 128]; // half as sharp as the picture, and it goes round
    const clouds = new Float32Array(CLOUDS[0] * CLOUDS[1]);
    for (let y = 0; y < CLOUDS[1]; y++) {
      for (let x = 0; x < CLOUDS[0]; x++) {
        const a = (x / CLOUDS[0]) * TAU;
        clouds[y * CLOUDS[0] + x] = fbm(Math.cos(a) * 3.2, Math.sin(a) * 3.2 + 40, y / 26, 4);
      }
    }
    const sky = new Uint8Array(w * h);
    let [flash, flashX, moon] = [0, 0, done || from > 1 ? 1 : 0]; // how bright the lightning and the moon are
    const [moonX, moonY, moonSize] = [Math.round(w * (upright ? 0.36 : 0.43)), Math.round(lerp(top, horizon, upright ? 0.15 : 0.34)), Math.round(8 * tall)];
    let glow = 1; // how much of the city's light is in the clouds
    function paintSky(t, y0, y1) {
      const shift = Math.floor(t * 1.6);
      for (let y = y0; y < y1; y++) {
        const up = (horizon - y) / (horizon - top);
        const light = lerp(0.13, 1.1 * glow, (1 - up) ** 1.7);
        const low = 0.5 + 0.5 * (1 - up);
        const cloudRow = Math.min(127, Math.floor((y - top) / 2.2 + 8 * (1 - up) ** 2)) * CLOUDS[0];
        for (let x = left, i = y * w + left; x < right; x++, i++) {
          const c = clouds[cloudRow + (((x + shift) >> 1) & 511)];
          const v = (light + c * 0.62 * (0.35 + 0.65 * up)) * 7 + bayer(x, y);
          let colour = SKY[v < 0 ? 0 : v > 7 ? 7 : v | 0];
          // Cold light behind the clouds: the moon, or lightning a long way off.
          let cold = 0;
          if (flash > 0.01) cold = flash * low * (0.95 + c * 1.5) * Math.max(0, 1 - Math.abs(x - flashX) / (w * 0.34));
          if (moon > 0.01) {
            const d = Math.hypot(x - moonX, y - moonY);
            if (d < moonSize && c < moon * 0.75 - 0.3) {
              sky[i] = c > moon * 0.75 - 0.42 || noise(x / 4.5, y / 4.5, 2) > 0.22 ? C.pale : C.white;
              continue;
            }
            if (d < moonSize * 9) cold = Math.max(cold, moon * (1 - d / (moonSize * 9)) ** 1.6 * (0.72 + c * 1.3));
          }
          if (cold > 0.12) {
            const k = Math.min(9, (cold * 9 + bayer(x, y)) | 0);
            if (k > 2) colour = COLD[k];
          }
          sky[i] = colour;
        }
      }
    }

    // ---- the ground -------------------------------------------------------
    // Rows y0 to y1, with what stands above them already drawn. Rivers and wet streets mirror it.
    function ground(y0, y1, t) {
      for (let y = Math.max(y0, horizon); y < Math.min(y1, bottom); y++) {
        const f = (y - horizon + 0.5) / DEEP;
        for (let x = left; x < right; ) {
          const place = placeAt(s + (x - cx) / f);
          const end = clamp(Math.ceil(cx + ahead(place.to - s) * f), x + 1, right);
          if (place.kind === "river") water(y, x, end, t);
          else if (place.kind === "field") field(y, x, end, f, t);
          else if (place.kind === "station" && f > 0.22) slab(y, x, end, f);
          else street(y, x, end, y0);
          x = end;
        }
      }
    }
    function water(y, x0, x1, t) {
      const deep = Math.max(0, y - horizon - 5);
      const from = Math.max(top, Math.round(horizon + 4 - deep * 0.85));
      const sway = 1 + deep * 0.05;
      let wave = 0;
      for (let x = x0; x < x1; x++) {
        if (x === x0 || !(x & 3)) wave = Math.sin(x * 0.06 + y * 0.9 - t * 1.7) + Math.sin(x * 0.021 - y * 0.37 + t * 1.1);
        const c = WET[city[from * w + clamp(x + Math.round(wave * sway), left, right - 1)]];
        const path = moon > 0.3 && wave + bayer(x, y) > 0.7 + Math.abs(x - moonX) / (5 + deep * 0.16);
        city[y * w + x] = path ? (wave > 1.1 ? C.pale : C.mist) : wave > 1.5 ? WET[c] : c;
      }
    }
    // Flooded fields with banks between them, which turn around the vanishing point as we pass.
    function field(y, x0, x1, f, t) {
      for (let x = x0; x < x1; x++) {
        const at = (s + (x - cx) / f) / 330;
        const k = at - Math.floor(at);
        const across = f > 0.09 && f < 0.1 || f > 0.19 && f < 0.205;
        if (f < 0.025 || k < 0.09 || across || noise(Math.floor(at) * 7.7, 1.5) > 0.3) {
          city[y * w + x] = k < 0.05 && f > 0.07 ? C.deep : C.night;
        } else water(y, x, x + 1, t);
      }
    }
    // The platform: wet stone under the lamps, a yellow line, and the drop to the track.
    function slab(y, x0, x1, f) {
      for (let x = x0; x < x1; x++) {
        // Each lamp lies on it as a pool of light, and one lamp shines wider than its neighbour.
        const under = (s + (x - cx) / f + 60) % 250 - 125;
        const v = 2.9 - Math.hypot(under / 34, (f - 0.305) / 0.026) + bayer(x, y);
        city[y * w + x] = f > 0.385 ? C.ink : f > 0.375 ? C.umber : f > 0.362 ? C.amber : STONE[v < 0 ? 0 : v > 4 ? 4 : v | 0];
      }
    }
    function street(y, x0, x1, mirror) {
      const from = Math.max(top, mirror - 1 - Math.round((y - mirror) * 1.3));
      const nearby = mirror >= base(0.3);
      for (let x = x0; x < x1; x++) {
        const c = city[from * w + x];
        city[y * w + x] = nearby && (y + (x >> 4)) % 3 ? WET[c] : nearby ? WET[WET[c]] : C.night;
      }
    }

    // Light lying on wet ground below a lamp, longer and more broken the nearer it comes.
    function streak(x, y0, y1, colour, wide, t) {
      x = Math.round(x);
      for (let y = Math.round(y0); y < Math.min(bottom, y1); y++) {
        const k = (y - y0) / (y1 - y0);
        const sway = Math.round(Math.sin(y * 0.8 + t * 2.1 + x) * (0.4 + k * 1.6));
        for (let i = 0; i < wide; i++) {
          if (bayer(x + i, y) > k * 1.05) dot(x + sway + i - (wide >> 1), y, k < 0.35 ? colour : WET[colour]);
        }
      }
    }
    // A street lamp anywhere on the ground, as big as its distance makes it.
    function lamp(at, f, t, reach) {
      const x = Math.round(cx + ahead(at - s) * f);
      if (x < left - 20 || x > right + 20) return;
      const y = base(f);
      const high = Math.round(165 * f * near);
      const fat = f > 0.22 ? 2 : 1;
      bar(x, y - high, fat, high, C.ink);
      bar(x - fat * 2, y - high, fat * 4, fat, C.ink);
      bar(x - fat * 2, y - high + fat, fat * 2, fat, f > 0.1 ? C.cream : C.honey);
      shine(x - fat, y - high + 1, C.honey, 2 + f * 16);
      streak(x - fat, y, y + reach * f, C.sodium, fat * 2, t);
    }

    // Somebody waiting at the crossing, seen from the front.
    function waiting(at, f, t) {
      const x = Math.round(cx + ahead(at - s) * f);
      if (x < left - 30 || x > right + 30) return;
      const y = base(f);
      const k = f * 3.2 * near;
      bar(x - 8 * k, y - 8 * k, 16 * k, 7 * k, C.night);
      bar(x - 6 * k, y - 13 * k, 12 * k, 5 * k, C.dusk);
      for (const way of [-1, 1]) {
        const lx = Math.round(x + way * 6 * k);
        bar(lx - k, y - 6 * k, Math.max(1, 2.6 * k), Math.max(1, 2.6 * k), C.cream);
        shine(lx, y - 5 * k, C.cream, 1.5 + 6 * k);
        streak(lx, y - k, y + 75 * k, C.honey, Math.max(1, Math.round(3 * k)), t);
      }
    }
    function crossing(at, t) {
      for (let f = 0.06, n = 0; f < 0.33; f *= 1.32, n++) if (n % 5 !== 2) waiting(at + 60, f, t);
      for (const side of [-1, 1]) for (let f = 0.07; f < 0.3; f *= 1.5) lamp(at + side * 175, f, t, 200);
      // The barrier is down, and its two red lamps take turns, slowly.
      const f = 0.355;
      const [x, y] = [Math.round(cx + ahead(at - s) * f), base(f)];
      if (x < left - 80 || x > right + 80) return;
      for (let i = -56; i < 48; i++) bar(x + i, y - 17 * near, 1, 2, (i + 60) % 16 < 8 ? C.red : C.pale);
      bar(x - 60, y - 36 * near, 3, 36 * near, C.ink);
      for (const side of [0, 1]) {
        const on = Math.sin(t * 2.6 + side * Math.PI) > 0;
        bar(x - 64 + side * 7, y - 38 * near, 4, 4, on ? C.flame : C.wine);
        if (on) shine(x - 62 + side * 7, y - 36 * near, C.flame, 5);
      }
    }

    // The signal at the end of the platform. It lets the train go.
    function signal() {
      const [x, y] = [cx + ahead(PLATFORM * SPEED - s) * 0.345 + Math.min(118, right - drape - cx - 12), base(0.345) - 58 * near];
      if (x > right || x < left) return;
      const go = waited > STOP - 2.5 || waited === 0 && speed > SPEED * 0.8;
      bar(x + 2, y, 2, 58 * near, C.ink);
      bar(x, y - 2, 6, 14, C.ink);
      bar(x + 1, y + (go ? 7 : 0), 4, 4, go ? C.green : C.flame);
      shine(x + 3, y + (go ? 9 : 2), go ? C.green : C.flame, 6);
    }

    // Hills and hedges along the horizon where the city ends.
    const [out, back] = [places.find((p) => p.kind === "edge").from, places.findLast((p) => p.kind === "edge").to];
    function hills(f, high) {
      for (let x = left; x < right; x++) {
        const at = wrap(s + (x - cx) / f);
        const much = smooth(out, out + 1800, at) * smooth(back, back - 1800, at);
        if (!much) continue;
        const up = Math.round(much * high * (1 + noise(at * 0.0027, 4.5) * 0.7 + noise(at * 0.039, 7) * 0.25));
        bar(x, base(f) - up, 1, up, C.deep);
        bar(x, base(f) - up, 1, 1, C.dusk);
      }
    }

    // Posts beside the track, and the wires that rise and fall between them.
    function posts() {
      const far = 470;
      for (let x = left; x < right; x++) {
        const k = (s + 200 + x - cx) / far;
        const sag = 4 * (k - Math.floor(k)) * (1 - k + Math.floor(k));
        for (const [y, deep] of [[0.1, 14], [0.2, 9]]) dot(x, Math.round(lerp(top, horizon, y) + sag * deep), C.ink);
      }
      const x = cx - ((s + 200) % far) + far * Math.floor((cx - left) / far + 1);
      for (const at of [x, x - far]) {
        bar(at - 2, top, 4, h, C.ink);
        bar(at - 26, lerp(top, horizon, 0.1) - 3, 30, 2, C.ink);
      }
    }

    // Rare things: when they come next, in seconds.
    const next = { train: reduced ? 1e9 : 38, lightning: reduced ? 1e9 : 19 };
    function otherTrain(t) {
      const long = other[0].w * 3;
      if (board) next.train = Math.max(next.train, t + 8); // its bright windows would hide the gold drops
      const k = (t - next.train) / 17;
      if (k < 0) return;
      if (k > 1) next.train = t + 75 + r() * 40;
      const x = Math.round(lerp(left - long - 20, right + 20, k + Math.sin(k * TAU) * 0.05));
      for (let n = lampCount - 1; n >= 0; n--) { // it hides the lamps behind it
        const [lx, ly] = [lamps[n * 4], lamps[n * 4 + 1]];
        if (lx > x && lx < x + long && ly > base(0.41) - other[0].h) lamps.copyWithin(n * 4, --lampCount * 4, lampCount * 4 + 4);
      }
      for (let n = 0; n < 3; n++) stamp(other[n & 1], x + n * 300, base(0.41));
    }
    function lightning(t) {
      const k = t - next.lightning;
      flash = k < 0 ? 0 : k < 0.5 ? smooth(0, 0.5, k) : Math.exp(-(k - 0.5) * 1.5);
      if (k < 0) flashX = lerp(left, right, 0.5 + 0.4 * Math.sin(next.lightning * 7));
      if (k > 6) next.lightning = t + 25 + r() * 35;
    }

    const banks = [-60, places[0].to + 60]; // of the river, with lamps along them
    function outside(t, dt) {
      const place = placeAt(s).kind;
      glow += ((place === "field" ? 0.5 : 1) - glow) * dt * 0.15;
      moon += ((place === "field" || round > 1 ? 1 : 0) - moon) * dt * 0.3; // after the second round it stays
      lightning(t);
      const strip = Math.ceil((horizon + 14 - top) / 4);
      const part = top + (Math.floor(t * 60) % 4) * strip;
      paintSky(t, part, Math.min(horizon + 14, part + strip));
      city.set(sky.subarray(top * w, (horizon + 14) * w), top * w);
      lampCount = 0;
      const off = Math.floor(s * 0.012 + t * 0.2);
      for (const at of [0, 1400]) stamp(skyline, left - (off % 1400) + at, horizon + 4);
      ground(horizon + 4, base(0.045), t);
      drawLayer(towerLine);
      if (place === "field" || place === "edge" || place === "station") hills(0.05, 9 * tall);
      ground(base(0.045), base(0.14), t);
      for (let f = 0.05; f < 0.13; f *= 1.22) for (const at of banks) lamp(at, f, t, 420);
      drawLayer(flatLine);
      ground(base(0.14), base(0.3), t);
      for (let f = 0.15; f < 0.29; f *= 1.3) for (const at of banks) lamp(at, f, t, 300);
      for (const p of places) if (p.kind === "road") crossing((p.from + p.to) / 2, t);
      drawLayer(shopLine);
      ground(base(0.3), bottom, t);
      drawLayer(kerbLine);
      signal();
      if (place !== "field") otherTrain(t);
      posts();
    }

    // The train slows down for the platform, waits, and goes on.
    let waited = 0;
    function drive(dt) {
      const to = ahead(PLATFORM * SPEED - s);
      let wish = SPEED;
      if (to > -1 && waited < STOP) {
        wish = Math.min(SPEED, Math.sqrt(2 * BRAKE * Math.max(0, to)) + 1.5);
        if (to < 1) {
          wish = 0;
          waited += dt;
        }
      } else if (to < -2000) waited = 0;
      speed = wish < speed ? wish : Math.min(wish, speed + BRAKE * dt);
      s = wrap(s + speed * dt * (reduced ? 0.4 : 1));
    }

    // ---- the light that comes through ---------------------------------------
    // The view a quarter as big: `raw` for what the drops show, `soft` for behind the fog.
    const [qw, qh] = [Math.ceil(w / 4) + 1, Math.ceil(h / 4) + 1];
    const planes = () => [0, 1, 2].map(() => new Float32Array(qw * qh));
    const [raw, soft] = [planes(), planes()];
    const spare = new Float32Array(qw * qh);
    const SHINE = [RED, GREEN, BLUE].map((part) =>
      Float32Array.from(NAMES, (name, i) => (part[i] * (LAMPS.includes(name) ? 1.9 : 1)) / 16));
    const [q0, q1] = [top >> 2, Math.ceil(bottom / 4)];
    function soften() {
      const [R, G, B] = raw;
      const [sr, sg, sb] = SHINE;
      for (let qy = q0; qy < q1; qy++) {
        for (let qx = left >> 2; qx < Math.ceil(right / 4); qx++) {
          let a = 0, b = 0, c = 0;
          for (let y = qy * 4; y < qy * 4 + 4; y++) {
            for (let i = y * w + qx * 4, end = i + 4; i < end; i++) {
              const n = city[i];
              a += sr[n];
              b += sg[n];
              c += sb[n];
            }
          }
          const q = qy * qw + qx;
          R[q] = a;
          G[q] = b;
          B[q] = c;
        }
      }
      for (let k = 0; k < 3; k++) {
        blur(raw[k], spare, 1);
        blur(spare, soft[k], qw);
      }
    }
    function blur(from, to, step) {
      for (let i = Math.max(q0 * qw, step * 2); i < Math.min(q1, qh - 2) * qw; i++) {
        to[i] = (from[i - step * 2] + from[i + step * 2] + 2 * (from[i - step] + from[i + step]) + 3 * from[i]) / 9;
      }
    }

    // ---- the glass --------------------------------------------------------
    const fog = new Float32Array(w * h); // 0 = clear, 1 = thick
    const rest = new Float32Array(w * h); // what it goes back to
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const [a, b] = [((x - cx) / (right - left)) * 2, ((y - top) / (bottom - top)) * 2 - 1];
        const edge = smooth(0.35, 1.25, Math.hypot(a, b * 0.9 - 0.1));
        rest[y * w + x] = clamp(0.32 + edge * 0.66 + fbm(x / 70, y / 60, 5, 3) * 0.5, 0.12, 0.95);
      }
    }
    fog.set(rest);
    const discs = new Uint8Array(w * h);
    const SPREAD = BAYER.map((v) => (v - 0.5) * 13 + 64); // 64: see FIVE
    const [GLOW_RED, GLOW_GREEN, GLOW_BLUE] = [RED, GREEN, BLUE].map((part) => part.map((v) => v * 0.45));
    const HAZE = [20, 38, 46]; // what fog adds to the light behind it
    const across = [0, 1, 2].map(() => new Float32Array(qw));
    function glass() {
      discs.fill(0);
      for (let n = 0; n < lampCount * 4; n += 4) {
        const [x, y, colour, size] = [Math.round(lamps[n]), Math.round(lamps[n + 1]), lamps[n + 2], lamps[n + 3]];
        for (let j = -Math.ceil(size); j <= size; j++) {
          const half = Math.round(Math.sqrt(Math.max(0, size * size - j * j)));
          const [x0, x1] = [Math.max(left, x - half), Math.min(right, x + half + 1)];
          if (y + j >= top && y + j < bottom && x1 > x0) discs.fill(colour, (y + j) * w + x0, (y + j) * w + x1);
        }
      }
      const [rr, gg, bb] = across;
      for (let y = top; y < bottom; y++) {
        const at = Math.max(0, (y - 1.5) / 4);
        const j = at | 0;
        const v = at - j;
        for (let k = 0; k < 3; k++) {
          const from = soft[k];
          for (let q = 0; q < qw; q++) across[k][q] = from[j * qw + q] * (1 - v) + from[j * qw + qw + q] * v;
        }
        for (let x = left & ~1; x < right; x += 2) { // two pixels share the light behind them
          const q = (x - 2) >> 2;
          const u = ((x - 2) & 3) / 4 + 0.25;
          const ar = (rr[q] + (rr[q + 1] - rr[q]) * u) * 0.9;
          const ag = (gg[q] + (gg[q + 1] - gg[q]) * u) * 0.9;
          const ab = (bb[q] + (bb[q + 1] - bb[q]) * u) * 0.9;
          for (let k = 0; k < 2; k++) {
            const i = y * w + x + k;
            const n = city[i];
            const f = fog[i];
            if (f < 0.07) {
              data[i] = PACKED[n];
              continue;
            }
            const d = discs[i];
            const much = f > 0.8 ? 1 : f * 1.25;
            const lift = 0.35 + 0.65 * f;
            const spread = SPREAD[(y & 7) * 8 + ((x + k) & 7)];
            // The numbers may be out of range here, FIVE puts that right.
            const cr = RED[n] + (ar + HAZE[0] * lift + GLOW_RED[d] - RED[n]) * much + spread;
            const cg = GREEN[n] + (ag + HAZE[1] * lift + GLOW_GREEN[d] - GREEN[n]) * much + spread;
            const cb = BLUE[n] + (ab + HAZE[2] * lift + GLOW_BLUE[d] - BLUE[n]) * much + spread;
            data[i] = nearest(cr, cg, cb);
          }
        }
      }
    }

    // ---- drops ------------------------------------------------------------
    const [X, Y, R, LIMIT, FALL] = [0, 1, 2, 3, 4].map(() => new Float32Array(DROPS));
    let count = 0;
    function addDrop(x, y, size) {
      if (count >= DROPS || x < left + 1 || x > right - 2 || y < top + 1 || y > bottom - 2) return;
      X[count] = x;
      Y[count] = y;
      R[count] = size;
      LIMIT[count] = lerp(LET_GO[0], LET_GO[1], r());
      FALL[count++] = 0; // how fast it runs. 0 = it sits
    }
    function dropGone(i) {
      count--;
      for (const list of [X, Y, R, LIMIT, FALL]) list[i] = list[count];
    }
    let toCome = 0;
    function rainOn(dt, t) {
      // New drops, in patches rather than everywhere.
      toCome += (dt * w * h) / 21000;
      for (; toCome > 1; toCome--) {
        const [x, y] = [lerp(left, right, r()), lerp(top, bottom, r())];
        if (noise(x / 34, y / 34, 8) + r() * 0.9 < 0.35) continue;
        const size = 0.5 + r() ** 4 * 2;
        const on = X.findIndex((v, i) => i < count && Math.abs(v - x) + Math.abs(Y[i] - y) < R[i] + 1.5);
        if (inTheWay(x, y)) continue;
        if (on >= 0) R[on] = Math.cbrt(R[on] ** 3 + size ** 3 * 2.5);
        else addDrop(x, y, size);
        const old = Math.floor(r() * count);
        if (count > DROPS * 0.9 && R[old] < 1.2) dropGone(old);
      }
      const wind = -WIND * (speed / SPEED);
      for (let i = 0; i < count; i++) {
        if (!FALL[i]) {
          R[i] += dt * 0.012 * R[i];
          if (R[i] > LIMIT[i]) FALL[i] = 2;
          continue;
        }
        // It runs, stops short, and runs again.
        const eager = clamp(0.5 + noise(t * 0.9, i * 3.7, LIMIT[i]) * 1.6, 0.06, 1.2);
        FALL[i] += ((10 + R[i] * 17) * eager - FALL[i]) * Math.min(1, dt * 5);
        const [x0, y0] = [X[i], Y[i]];
        Y[i] += FALL[i] * dt;
        X[i] += FALL[i] * dt * (wind + noise(Y[i] / 17, i * 1.7, 3) * 0.55);
        wipe(x0, y0, X[i], Y[i], Math.max(0.7, R[i] * (0.28 + 0.2 * eager)));
        const run = Y[i] - y0;
        R[i] -= run * 0.006;
        if (r() < run / 9) addDrop(x0 + (r() - 0.5) * R[i], y0 - R[i] - 1, 0.5 + r() * 0.8); // what it leaves behind
        for (let k = count - 1; k >= 0; k--) {
          if (k === i || FALL[k] > FALL[i]) continue;
          const [dx, dy, reach] = [X[k] - X[i], Y[k] - Y[i], R[i] + R[k] * 0.5];
          if (dy < -R[i] * 0.4 || dx * dx + dy * dy > reach * reach) continue;
          R[i] = Math.min(7.5, Math.cbrt(R[i] ** 3 + R[k] ** 3 * 0.8));
          const moved = i === count - 1;
          dropGone(k);
          if (moved) i = k;
        }
        if (Y[i] > bottom - 2 || X[i] < left + 1) dropGone(i--);
        else if (R[i] < 2.1) FALL[i] = 0;
      }
    }
    // Clears the fog along a line.
    function wipe(x0, y0, x1, y1, wide) {
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 1.5) + 1;
      for (let n = 1; n <= steps; n++) {
        const [x, y] = [lerp(x0, x1, n / steps), lerp(y0, y1, n / steps)];
        for (let j = Math.max(top, Math.round(y - wide)); j <= Math.min(bottom - 1, y + wide); j++) {
          const half = Math.sqrt(Math.max(0, wide * wide - (j - y) ** 2));
          const [a, b] = [Math.max(left, Math.round(x - half)), Math.min(right, Math.round(x + half) + 1)];
          if (b > a) fog.fill(0, j * w + a, j * w + b);
        }
      }
    }
    function fogBack(dt, t, frame) { // an eighth of the rows each time
      // Over the puzzle it is never thin, and a new round begins on a freshly fogged window.
      const thin = board ? 0.55 : 0;
      const soon = board && round && t - board.since < 4;
      const rows = soon ? 1 : 8;
      const much = 1 - Math.exp((-dt * rows) / (soon ? 0.7 : FOG_BACK / 2));
      for (let y = top + (frame % rows); y < bottom; y += rows) {
        for (let i = y * w + left, end = y * w + right; i < end; i++) fog[i] += (Math.max(thin, rest[i]) - fog[i]) * much;
      }
    }

    // The colour of the view at a place, as a drop shows it.
    function lens(x, y, much) {
      const q = (clamp(y, top, bottom - 1) >> 2) * qw + (clamp(x, left, right - 1) >> 2);
      const k = Math.min(much, 250 / Math.max(raw[0][q], raw[1][q], raw[2][q], 1)) / 8;
      return NEAREST[((raw[0][q] * k) << 10) | ((raw[1][q] * k) << 5) | (raw[2][q] * k)];
    }
    function put(x, y, colour) {
      if (x >= left && x < right && y >= top && y < bottom) data[y * w + x] = PACKED[colour];
    }
    const GOLD = row("ember", "amber", "sodium", "honey", "cream");
    const REDS = row("wine", "red", "red", "flame", "honey");
    function drawDrop(x, y, size, slope, shades) {
      const [mx, my] = [Math.round(x), Math.round(y)];
      if (size < 1) {
        put(mx, my, C.dusk);
        if (size > 0.7) put(mx, my + 1, lens(mx, horizon - 8, 1.5));
        return;
      }
      const high = slope === null ? size * 1.08 : size * 1.4;
      for (let j = -Math.round(high); j <= Math.round(high); j++) {
        const ny = j / (high + 0.3);
        const narrow = slope === null ? 1 : ny < 0 ? 1 + ny * 0.45 : 1; // a running one has a tail
        const half = Math.round(size * narrow * Math.sqrt(Math.max(0, 1 - ny * ny)));
        const lean = slope === null ? 0 : Math.round(slope * j * 0.7);
        for (let i = -half; i <= half; i++) {
          const nx = i / (size + 0.3);
          const d = nx * nx + ny * ny;
          const bend = 0.5 + 0.5 * d;
          let colour = lens(mx - nx * bend * w * 0.42, horizon - 6 - ny * bend * (ny > 0 ? horizon - top : bottom - horizon) * 0.9, 1.35);
          if (shades) colour = shades[clamp(Math.floor((ny + 1) * 2.5 + bayer(i, j) - 0.5), 0, 4)];
          if (size > 1.7 && (i === -half || i === half || j === -Math.round(high))) colour = j < size * 0.4 ? C.night : C.steel;
          put(mx + i + lean, my + j, colour);
        }
      }
      const shiny = Math.round(size * 0.42);
      if (size > 2) put(mx - shiny, my - shiny, size > 3 ? C.white : C.pale);
      if (size > 4) put(mx - shiny + 1, my - shiny, C.pale);
    }
    function drawDrops() {
      const wind = -WIND * (speed / SPEED);
      for (let i = 0; i < count; i++) {
        const behind = wave ? wave - Math.hypot(X[i] - goal.x, Y[i] - goal.y) : 0;
        drawDrop(X[i], Y[i], R[i], FALL[i] > 6 ? wind : null, behind > 0 && behind < w * (round === rounds.length ? 0.7 : 0.35) && GOLD);
      }
    }

    // ---- inside -----------------------------------------------------------
    // What you see of the carriage: which colours, how light, and how much it answers to the
    // light from outside, for each pixel.
    const RAMPS = Object.values(INSIDE);
    const material = new Uint8Array(w * h); // 0 = glass, else 1 + the number of its ramp
    const light = new Float32Array(w * h);
    const answer = new Float32Array(w * h);
    function inner(x, y, kind, level, much) {
      x = Math.round(x);
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const i = y * w + x;
      material[i] = RAMPS.indexOf(INSIDE[kind]) + 1;
      light[i] = level;
      answer[i] = much;
    }
    const cup = { k: clamp(h / 300, 0.72, 1.15) };
    Object.assign(cup, { h: Math.round(24 * cup.k), x: Math.round(w * (upright ? 0.72 : 0.8)), y: bottom + Math.round(upright ? 16 : (h - bottom) * 0.52) });
    const curve = upright ? 9 : 13; // the corners of the glass
    const drape = upright ? 15 : Math.round(clamp(w * 0.075, 26, 46)); // the curtain
    function buildInside() {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          // How far outside the glass this is, with its round corners.
          const [a, b] = [Math.max(left + curve - x, x - (right - 1 - curve)), Math.max(top + curve - y, y - (bottom - 1 - curve))];
          const out = Math.max(a, b) > 0 && Math.min(a, b) > 0 ? Math.hypot(a, b) - curve : Math.max(a, b) - curve;
          if (out <= 0) continue;
          if (y >= bottom + 3) {
            const deep = (y - bottom - 3) / (h - bottom - 3);
            const grain = noise(x / 40, y * 0.9, 2) * 0.09;
            if (y === bottom + 3) inner(x, y, "wood", 0.62, 0.5);
            else inner(x, y, "wood", 0.36 - deep * 0.2 + grain, 0.75 * (1 - deep * 0.8));
          } else if (out <= 3) inner(x, y, "rubber", out <= 1 ? 0.35 : 0.05, out <= 1 ? 0.5 : 0.1);
          else inner(x, y, "wood", out <= 4 ? 0.34 : 0.12, 0.12);
        }
      }
      // A paper cup, still warm. The glass above it is fogged.
      for (let j = 0; j < cup.h; j++) {
        const half = lerp(5.5, 8.5, j / cup.h) * cup.k;
        for (let i = -Math.round(half); i <= half; i++) {
          const band = j > cup.h * 0.3 && j < cup.h * 0.66;
          const lit = 0.5 - (i / half) * 0.16 - (Math.abs(i / half) > 0.85 ? 0.14 : 0);
          inner(cup.x + i, cup.y - j, band ? "wood" : "paper", j > cup.h - 2 ? 0.75 : lit, 0.3);
        }
      }
      // The curtain hangs in folds and is tied back.
      const tie = Math.round(lerp(top, bottom, 0.62));
      for (let y = 0; y < bottom + 6; y++) {
        const k = y < tie ? y / tie : 1 - (y - tie) / (bottom + 6 - tie);
        const wide = drape * (y < tie ? 1 - 0.55 * k ** 2.2 : lerp(0.72, 0.45, k ** 1.5));
        for (let n = 0; n <= wide; n++) {
          const x = w - 1 - n;
          const u = n / wide;
          const fold = Math.sin(u * 15 + Math.sin(y / 31) * 0.5) * 0.5 + 0.5;
          const band = Math.abs(y - tie) < 3;
          inner(x, y, "cloth", band ? 0.62 : 0.16 + fold * 0.36 + (u > 0.93 ? 0.16 : 0), 0.1 + fold * 0.3 * u);
        }
      }
    }
    // How much light comes in along the window, and whether it is warm.
    const [beam, beamSoft] = [new Float32Array(qw), new Float32Array(qw)];
    const warmth = new Float32Array(qw);
    function lightIn(dt) {
      for (let q = 0; q < qw; q++) {
        let [sum, red] = [0, 0];
        for (let j = horizon >> 2; j < q1; j += 2) {
          sum += soft[0][j * qw + q] + soft[1][j * qw + q] + soft[2][j * qw + q];
          red += soft[0][j * qw + q] - soft[2][j * qw + q];
        }
        const rows = (q1 - (horizon >> 2)) / 2;
        beam[q] = clamp((sum / rows - 60) / 230);
        warmth[q] += (red / rows - warmth[q]) * 0.2;
      }
      if (spark) {
        const near = clamp((spark.y - top) / (bottom - top)) * (0.3 + 0.5 * spark.power + Math.min(0.4, wave / w)) * (given ? cat.paw : 1);
        for (let q = 0; q < qw; q++) beam[q] = Math.min(1.3, beam[q] + near * Math.exp(-(((q * 4 - spark.x) / (46 + wave * 0.5)) ** 2)));
      }
      const quick = Math.min(1, dt * 6);
      for (let q = 0; q < qw; q++) {
        let sum = 0;
        for (let k = -4; k <= 4; k++) sum += beam[clamp(q + k, 0, qw - 1)];
        beamSoft[q] += (sum / 9 - beamSoft[q]) * quick;
      }
    }
    let insides = []; // the pixels that are not glass
    function drawInside() {
      for (let n = 0; n < insides.length; n++) {
        const i = insides[n];
        const x = i % w;
        const ramp = RAMPS[material[i] - 1];
        const v = (light[i] + beamSoft[x >> 2] * answer[i]) * (ramp.length - 1) + bayer(x, (i / w) | 0);
        data[i] = PACKED[ramp[v >= ramp.length ? ramp.length - 1 : v | 0]];
      }
    }

    // Adds light to what is already painted, strongest at x, y.
    function warm(x, y, radius, much, colour) {
      const [a, b] = [Math.max(left, Math.round(x - radius)), Math.min(right, Math.round(x + radius))];
      for (let j = Math.max(top, Math.round(y - radius)); j < Math.min(bottom, y + radius); j++) {
        for (let i = a; i < b; i++) {
          const d = ((i - x) ** 2 + (j - y) ** 2) / radius ** 2;
          if (d >= 1) continue;
          const k = much * (1 - Math.sqrt(d)) * (1 - d * 0.5);
          const was = data[j * w + i];
          const spread = (SPREAD[(j & 7) * 8 + (i & 7)] - 64) * 1.6 + 64;
          data[j * w + i] = nearest(
            (was & 255) + RED[colour] * k + spread,
            ((was >> 8) & 255) + GREEN[colour] * k + spread,
            ((was >> 16) & 255) + BLUE[colour] * k + spread);
        }
      }
    }
    function steam(t) {
      const high = Math.round(46 * cup.k);
      for (let j = 0; j < high; j++) {
        const y = cup.y - cup.h - 1 - j;
        const fade = Math.min(1, j / 5) * (1 - j / high);
        for (const way of [0, 2.6]) {
          const x = cup.x + Math.sin(j * 0.11 - t * 0.9 + way) * (1 + j * 0.1) + (way - 1.3) * (0.4 + j * 0.05);
          const half = 1.2 + j * 0.07;
          for (let i = Math.round(x - half); i <= x + half; i++) {
            const much = fade * (1 - Math.abs(i - x) / (half + 1)) * (0.75 + 0.25 * Math.sin(j * 0.17 - t * 1.4 + way));
            if (bayer(i, y + Math.floor(t * 7)) < much * 0.62) put(i, y, j < 12 ? C.pale : j < 26 ? C.mist : C.sea);
          }
        }
      }
    }

    // ---- the cat ----------------------------------------------------------
    // Each pose is the same few places, so that one can flow into the next: the spine from rump to
    // neck as three points and two thicknesses, the head, and four points along the tail.
    const POSES = {
      sleep: [16, -14, -2, -18, -18, -11, 14, 11, -25, -11, 33, -9, 26, -1, 4, -1, -13, -3],
      stir: [16, -14, -4, -17, -15, -24, 14, 10, -17, -39, 33, -9, 26, -1, 10, -1, -3, -3],
      sit: [0, -19, 0, -36, 0, -56, 20.5, 13, 0, -71, 14, -5, 29, -3, 41, -4, 47, -11],
    };
    const cat = { x: Math.round(w * (upright ? 0.27 : 0.19)), y: upright ? bottom + 18 : Math.round(lerp(bottom, h, 0.66)), k: upright ? 1 : clamp(h / 300, 0.7, 1.12), turn: 0, paw: 0, now: POSES[done ? "sit" : "sleep"].slice() };
    const [cw, ch] = [Math.round(166 * cat.k), Math.round(112 * cat.k)];
    const fur = new Float32Array(cw * ch); // 0 = not the cat, else how light it is
    // A round part. One on top of another keeps a dark crease around it, others melt together.
    function ball(x, y, a, b, level, crease) {
      [x, y, a, b] = [x * cat.k + cw / 2, y * cat.k + ch - 4, a * cat.k, b * cat.k];
      for (let j = Math.max(0, Math.ceil(y - b)); j <= Math.min(ch - 4, y + b); j++) {
        for (let i = Math.max(0, Math.ceil(x - a)); i <= Math.min(cw - 1, x + a); i++) {
          const [nx, ny] = [(i - x) / a, (j - y) / b];
          const d = nx * nx + ny * ny;
          if (d > 1) continue;
          const q = j * cw + i;
          const v = level - ny * 0.12 - nx * 0.07 - d * 0.08;
          fur[q] = crease ? (d > 0.84 && fur[q] ? v - 0.12 : v) : Math.max(fur[q], v);
        }
      }
    }
    function limb(points, thick, thin, level, bands) { // a curve through four points
      for (let k = 0; k <= 1; k += 0.04) {
        const [a, b, c, d] = [(1 - k) ** 3, 3 * k * (1 - k) ** 2, 3 * k * k * (1 - k), k ** 3];
        const at = (n) => points[n] * a + points[n + 2] * b + points[n + 4] * c + points[n + 6] * d;
        const size = lerp(thick, thin, bands ? k : k * (0.4 + k * 0.6)); // a back is round
        ball(at(0), at(1), size, size, level - (bands && Math.floor(k * 9) & 1 ? 0.14 : 0), bands);
      }
    }
    function mark(x, y, a, b, much) { // stripes, eyes, a nose
      for (let j = 0; j < b * cat.k; j++) {
        for (let i = 0; i < a * cat.k; i++) {
          const q = Math.round(y * cat.k + ch - 4 + j) * cw + Math.round(x * cat.k + cw / 2 + i);
          if (fur[q]) fur[q] = Math.max(0.05, fur[q] - much);
        }
      }
    }
    function paintCat(t) {
      fur.fill(0);
      const [ax, ay, bx, by, nx, ny, thick, thin, headX, hy, ...tail] = cat.now;
      const up = clamp((-hy - 11) / 60); // 0 asleep, 1 sitting
      const breath = Math.sin(t * 1.7) * 0.5;
      const hx = headX + cat.turn * 4;
      if (cat.paw > 0) {
        const [px, py] = [lerp(10, (spark.x - cat.x) / cat.k, cat.paw), lerp(-40, (spark.y - cat.y) / cat.k + 3, cat.paw)];
        limb([8, -46, lerp(8, px, 0.5), -44, px, lerp(-46, py, 0.5), px, py], 6, 4.4, 0.5);
        ball(px, py, 5.6, 4.8, 0.6);
      }
      if (up > 0.5) {
        const sway = Math.sin(t * 0.9) * 4;
        limb(tail.map((v, i) => v + (i === 4 ? sway : i === 6 ? sway * 1.6 : i === 7 ? -Math.abs(sway) : 0)), 4.8, 3.4, 0.46, true);
      }
      limb([ax, ay, bx, by, bx, by - breath, nx, ny], thick + breath, thin, 0.5);
      if (up > 0.5) for (const way of [-1, 1]) {
        ball(way * 13, -10, 12, 11, 0.54);
        ball(way * 10, -1.5, 7, 3.5, 0.6, true); // a hind paw
      } else ball(ax, -12, 12, 12, 0.55, true);
      // Stripes across the back.
      for (let k = 0; k < 6; k++) {
        if (up > 0.5) for (const way of [0, 1]) mark(way ? 5 - k * 0.3 : -14 - k, -56 + k * 6.5, 9 + k * 1.3, 1.6, 0.13);
        else mark(-10 + k * 7, -32 + (k > 3 ? k - 3 : 0), 1.8, 7 + (k & 1) * 3, 0.13);
      }
      if (up > 0.5) mark(-1, -58, 2, 30, 0.12);
      const twitch = Math.sin(t * 0.83) * Math.sin(t * 2.17) > 0.93 ? 2.5 : 0;
      for (const way of [-1, 1]) { // ears
        for (let j = 0; j < 14; j++) {
          ball(hx + way * (7.6 + j * 0.16) + cat.turn * 2 - (way < 0 ? twitch * (j / 13) : 0), hy - 5 - j, 6.6 * (1 - j / 14.5), 0.9, 0.4 - (j > 4 && !up ? 0.06 : 0), true);
        }
      }
      if (Math.abs(cat.turn) > 0.3 && up > 0.5) ball(hx + cat.turn * 11, hy + 3.5, 5, 4, 0.56, true); // its muzzle, when it looks aside
      ball(hx, hy, 13.4, 10.6, 0.55, true);
      for (let k = 0; k < 3; k++) mark(hx - 5 + k * 4, hy - 10, 1.4, k === 1 ? 8 : 6, 0.15);
      if (up < 0.2) { // its face, asleep, and the tail around it
        for (const way of [-1, 1]) mark(hx + way * 5.5 - 2.5, hy + 0.5, 4, 1, 0.4);
        mark(hx - 1, hy + 4, 2, 1, 0.35);
        limb(tail, 4.4, 3.6, 0.52, true);
      }
    }
    function drawCat(t) {
      const waiting = board && !run && party === null;
      const gleam = 0.55 + 0.45 * Math.sin(t * 2.4);
      const [x0, y0] = [cat.x - (cw >> 1), cat.y - ch + 4];
      const ramp = INSIDE.fur;
      for (let j = 1; j < ch; j++) {
        for (let i = 1; i < cw - 1; i++) {
          const q = j * cw + i;
          const [x, y] = [x0 + i, y0 + j];
          if (!fur[q] || x < 0 || x >= w || y < 0 || y >= h) continue;
          const seen = beamSoft[x >> 2];
          const edge = !fur[q - cw] || (y < bottom && (!fur[q - 1] || !fur[q + 1]));
          const dither = bayer(x, y);
          if (edge) {
            const v = 0.6 + seen * 6 + dither;
            // It is where the line has to go, so it has the golden edge of things to touch.
            data[y * w + x] = PACKED[waiting ? (gleam > dither ? C.halo : C.amber) : RIM[warmth[x >> 2] > 6 ? 1 : 0][v > 5 ? 5 : v | 0]];
          } else {
            const near = spark ? Math.max(0, 1 - Math.hypot(x - spark.x, y - spark.y) / (30 + spark.power * 26)) * 0.34 : 0;
            data[y * w + x] = PACKED[ramp[clamp(Math.floor((fur[q] + near + seen * 0.12) * 7 + (dither - 0.5) * 0.8 + 0.5), 0, 7)]];
          }
        }
      }
    }

    // ---- the puzzle -------------------------------------------------------
    // The drop has to come to the cat, or the paw print on the glass next to it.
    const goal = { x: Math.round(cat.x + 36 * cat.k), y: Math.round(cat.y - (small ? 70 : 50) * cat.k) };
    const area = {};
    {
      const [from, to] = [left + 16, w - drape - 14];
      const high = goal.y - Math.max(top + 14, safe.top + 11);
      area.w = Math.min(to - from, high * (upright ? 1 / 1.55 : 2.4));
      area.h = Math.min(high, area.w * (upright ? 1.65 : 0.5));
      area.x = clamp(goal.x - area.w * (upright ? 0.52 : 0.26), from, to - area.w);
    }
    const spot = ([u, v]) => ({ x: area.x + u * area.w, y: goal.y - (1 - v) * area.h });
    const radius = (size) => 2.5 + 5.5 * size; // of a drop that holds this much

    const rounds = ROUNDS[upright ? "tall" : "wide"];
    let round = done ? rounds.length : Math.min(from, rounds.length - 1);
    let board = null; // the round as it lies on the glass: { start, drops, gain, rate, corners }
    let line = null; // what is drawn: { stops: the places it goes through, end, seen: the finger since the last stop }
    let held = false; // is the finger drawing?
    let run = null; // the drop on its way: { at }
    let best = 0; // how far down the best line of this round gets
    let missed = []; // where drops have dried out
    let trace = []; // the last line that did not work
    let hung = -1; // when the big drop came to hang there
    let asked = false; // does the page want to see the next step?
    let party = null; // seconds since the cat has got it
    let heat = done ? 1 : 0; // how much of the city has its warm colours
    let now = 0;
    let wave = 0; // how far the light has spread from the paw
    let given = !!done;
    let spark = done ? null : { x: 0, y: 0, size: 8, power: 0 }; // the drop with the light in it

    // ---- frost
    const ice = new Uint8Array(w * h); // 0, or the colour of the frost there
    function freeze([from, to], thick) {
      const [dx, dy] = [to.x - from.x, to.y - from.y];
      const long = Math.hypot(dx, dy);
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const k = clamp(((x - from.x) * dx + (y - from.y) * dy) / long ** 2);
          const wide = thick * (0.6 + 0.5 * Math.sin(k * Math.PI) + noise(x / 9, y / 9, 6) * 0.45);
          const off = Math.hypot(x - from.x - dx * k, y - from.y - dy * k) / wide;
          if (off >= 1 || board.drops.some((d) => isNear(d, x, y, 9))) continue;
          // Thick in the middle and crumbling at the edge.
          const v = (1 - off) * 1.4 + noise(x / 7, y / 7, 4) * 0.8 + noise(x / 2.5, y / 2.5, 9) * 0.5 + bayer(x, y) * 0.5;
          ice[y * w + x] = v > 1.35 ? C.mist : v > 0.85 ? C.sea : v > 0.5 ? C.teal : C.steel;
        }
      }
      // Feathers of ice grow out from the middle, with barbs of their own.
      const grow = (x, y, angle, far, barbs) => {
        for (let k = 0; k < far; k++) {
          const i = Math.round(y + Math.sin(angle) * k) * w + Math.round(x + Math.cos(angle) * k);
          if (ice[i]) ice[i] = k < far * 0.6 ? C.white : C.pale;
          if (barbs && k % 4 === 3) for (const way of [-1, 1]) grow(x + Math.cos(angle) * k, y + Math.sin(angle) * k, angle + way * 0.9, (far - k) * 0.45, false);
        }
      };
      const angle = Math.atan2(dy, dx);
      for (let k = 2; k < long; k += 11) {
        const [x, y] = [from.x + (dx * k) / long, from.y + (dy * k) / long];
        grow(x, y, angle, 9, false);
        for (const way of [-1, 1]) grow(x, y, angle + way * (0.8 + noise(k, way) * 0.3), thick * (0.9 + noise(k, 5) * 0.8 + way * 0.15), true);
      }
      // Around its ends a drop can slip past.
      for (const [end, way] of [[from, -1], [to, 1]]) {
        for (const [a, b] of [[1, 0], [0.7, 0.7], [0.7, -0.7]]) {
          const corner = {
            x: end.x + ((dx * way * a - dy * b) / long) * (thick + 2),
            y: end.y + ((dy * way * a + dx * b) / long) * (thick + 2),
          };
          if (corner.x > left + 4 && corner.x < w - drape) board.corners.push(corner);
        }
      }
    }

    // ---- what a way costs
    function cost(a, b) { // straight from a to b
      if (b.y < a.y - 0.5) return Infinity;
      const long = Math.hypot(b.x - a.x, b.y - a.y);
      const steps = Math.ceil(long) || 1;
      let cold = 0;
      for (let i = 1; i <= steps; i++) if (ice[Math.round(lerp(a.y, b.y, i / steps)) * w + Math.round(lerp(a.x, b.x, i / steps))]) cold++;
      return long * (1 + cold / steps);
    }
    function leg(a, b) { // the cheapest way from a to b, past the end of the frost if that is better
      let [least, via] = [cost(a, b), null];
      for (const c of board.corners) {
        const sum = cost(a, c) + cost(c, b);
        if (sum < least - 1) [least, via] = [sum, c];
      }
      return { cost: least * board.rate, via };
    }
    // The order of drops that brings most water to the cat, or null if none does.
    function plan(from, size, drops) {
      const all = [...drops].sort((a, b) => a.y - b.y);
      const known = new Map();
      const legTo = (a, b) => {
        const key = all.indexOf(a) * 16 + all.indexOf(b);
        if (!known.has(key)) known.set(key, leg(a, b));
        return known.get(key);
      };
      let good = null;
      const go = (at, size, i, way) => {
        const end = legTo(at, goal);
        if (size - end.cost > (good ? good.left : 0)) good = { left: size - end.cost, way: [...way, ...(end.via ? [end.via] : []), goal] };
        for (; i < all.length; i++) {
          const next = legTo(at, all[i]);
          if (next.cost < size) go(all[i], size - next.cost + board.gain, i + 1, [...way, ...(next.via ? [next.via] : []), all[i]]);
        }
      };
      go(from, size, 0, []);
      return good;
    }

    function deal(t) { // lays out the round
      const { start, drops, frost, gain, spare, way } = rounds[round];
      board = { start: spot(start), drops: drops.map(spot), gain, rate: 1, corners: [], since: t };
      ice.fill(0);
      for (const [a, b, c, d] of frost) freeze([spot([a, b]), spot([c, d])], area.h * (upright ? 0.068 : 0.075));
      let [far, at] = [0, board.start];
      for (const next of [...way.map((i) => board.drops[i]), goal]) {
        far += leg(at, next).cost;
        at = next;
      }
      board.rate = (1 + gain * way.length) / (far * (1 + spare));
      for (let i = count - 1; i >= 0; i--) if (inTheWay(X[i], Y[i])) dropGone(i);
      afresh();
    }
    function afresh() {
      [line, run, held, best, missed, trace] = [null, null, false, 0, [], []];
    }
    // Ordinary rain keeps away from what matters.
    function inTheWay(x, y) {
      return !!board && [board.start, goal, ...board.drops].some((p) => Math.hypot(p.x - x, p.y - y) < 13);
    }

    // ---- the line
    // Pixel by pixel: where it is and how much the drop holds there. `took` says where it meets gold drops.
    const road = { n: 0, x: new Float32Array(3000), y: new Float32Array(3000), size: new Float32Array(3000), took: [], dry: false, spent: 0 };
    function measure() {
      const had = road.took.length;
      const wasDry = road.dry;
      const points = [...line.stops, line.end];
      let size = 1;
      Object.assign(road, { n: 0, took: [], dry: false, spent: 0 });
      const add = (x, y) => {
        road.x[road.n] = x;
        road.y[road.n] = y;
        road.size[road.n++] = size;
      };
      add(points[0].x, points[0].y);
      points[0].at = 0;
      for (let k = 1; k < points.length && !road.dry; k++) {
        const [a, b] = [points[k - 1], points[k]];
        const long = Math.hypot(b.x - a.x, b.y - a.y);
        const steps = Math.ceil(long);
        for (let i = 1; i <= steps && road.n < 2990; i++) {
          const [x, y] = [lerp(a.x, b.x, i / steps), lerp(a.y, b.y, i / steps)];
          const much = (long / steps) * (ice[Math.round(y) * w + Math.round(x)] ? 2 : 1);
          road.spent += much;
          size -= much * board.rate;
          if (size <= 0) {
            size = 0;
            road.dry = true;
            add(x, y);
            break;
          }
          const drop = board.drops.find((d) => Math.hypot(d.x - x, d.y - y) < 3 && !road.took.some((one) => one.drop === d));
          if (drop) {
            size += board.gain;
            road.took.push({ drop, at: road.n });
          }
          add(x, y);
        }
        b.at = road.n - 1;
      }
      if (road.took.length > had) {
        sing(road.took.length);
        line.more = now;
      }
      if (road.dry && !wasDry) tell("bad");
      const n = road.n - 1;
      const left = Math.hypot(goal.x - road.x[n], goal.y - road.y[n]);
      best = Math.max(best, (0.98 * road.spent) / (road.spent + left));
    }
    const isNear = (p, x, y, far) => Math.hypot(p.x - x, p.y - y) < far;
    function atCat(x, y) {
      return isNear(goal, x, y, 15) || (y > goal.y && Math.abs(x - cat.x) < 40 * cat.k);
    }
    // The finger pulls the end of the line to x, y.
    function pull(x, y) {
      const { stops } = line;
      // Back along the line: it gets shorter again.
      let [back, nearest] = [-1, 8];
      for (let i = 0; i < road.n - 20; i++) {
        const d = Math.hypot(road.x[i] - x, road.y[i] - y);
        if (d < nearest) [back, nearest] = [i, d];
      }
      if (back >= 0) {
        while (stops.length > 1 && stops.at(-1).at > back) stops.pop();
        line.end = { x: road.x[back], y: road.y[back] };
        line.seen = [];
        line.up = false;
        return measure();
      }
      const last = stops.at(-1);
      const home = atCat(x, y);
      const drop = board.drops.find((d) => isNear(d, x, y, SNAP) && !stops.includes(d));
      const to = home ? goal : drop;
      // A bend just below the drop gives way.
      if (to && last.bend && last.y > to.y && last.y < to.y + 10 && stops.at(-2).y <= to.y) last.y = to.y;
      if (to && to.y >= last.y) {
        line.up = false;
        const before = line.end;
        stops.push(to);
        line.end = to;
        measure();
        if (!road.dry) {
          line.seen = [];
          if (home) go();
          return;
        }
        stops.pop();
        line.end = before;
      }
      line.up = y < last.y - 2; // water does not run up
      if (y < last.y - STRAIGHT) return;
      line.end = { x: clamp(x, left + 4, w - drape - 4), y: clamp(y, last.y, goal.y) };
      // It is straight, unless the finger went around something.
      const { end, seen } = line;
      const [dx, dy] = [end.x - last.x, end.y - last.y];
      let [bend, most] = [-1, STRAIGHT];
      seen.forEach((p, i) => {
        const k = clamp(((p.x - last.x) * dx + (p.y - last.y) * dy) / (dx * dx + dy * dy || 1));
        const off = Math.hypot(p.x - last.x - dx * k, p.y - last.y - dy * k);
        if (off > most) [bend, most] = [i, off];
      });
      if (bend >= 0 && !road.dry) {
        stops.push({ ...seen[bend], bend: true });
        end.y = Math.max(end.y, seen[bend].y);
        line.seen = seen.slice(bend + 1);
      }
      measure();
      if (!road.dry) line.seen.push(end);
    }
    function touch(x, y) { // a finger comes down
      if (run || party !== null || !board) return;
      const end = line && { x: road.x[road.n - 1], y: road.y[road.n - 1] };
      const goOn = line && isNear(end, x, y, GRAB) && !isNear(board.start, x, y, 9);
      const there = atCat(x, y) || board.drops.some((d) => isNear(d, x, y, SNAP));
      if (!goOn && !isNear(board.start, x, y, GRAB) && !there) return;
      if (!line || (!goOn && !there)) {
        line = { stops: [board.start], end: board.start, seen: [], up: false };
        measure();
      }
      held = true;
      if (!goOn && there) pull(x, y); // pressed on a drop: straight there
    }
    function go() {
      [held, run] = [false, { at: 0 }];
    }
    // Lets the finger draw, and the drop run.
    let was = null;
    function play(t, dt, pointer) {
      now = t;
      if (party === null && board) heat = Math.max(0, heat - dt * 0.8);
      const down = !!pointer?.down;
      if (down && !was) touch(pointer.x, pointer.y);
      if (held && down && was) {
        const steps = Math.ceil(Math.hypot(pointer.x - was.x, pointer.y - was.y) / 5);
        for (let i = 1; i <= steps && held; i++) pull(lerp(was.x, pointer.x, i / steps), lerp(was.y, pointer.y, i / steps));
      }
      if (held && !down) {
        held = false;
        line.up = false;
        if (road.dry) go();
        else if (road.n < 10) line = null;
      }
      if (pointer && (down || given)) wipe(pointer.x - pointer.dx, pointer.y - pointer.dy, pointer.x, pointer.y, held ? 3 : FINGER);
      was = down ? { x: pointer.x, y: pointer.y } : null;
      if (line) for (let i = 0; i < road.n; i += 3) wipe(road.x[i], road.y[i], road.x[i], road.y[i], 2.5);

      if (party !== null) return celebrate(t, dt);
      if (!spark) return;
      if (run) {
        const from = run.at;
        run.at = Math.min(road.n - 1, run.at + dt * (130 + road.n * 0.2));
        road.took.forEach(({ at }, i) => at > from && at <= run.at && sing(i + 1));
        const i = Math.floor(run.at);
        Object.assign(spark, { x: road.x[i], y: road.y[i], size: radius(road.size[i]) });
        if (run.at < road.n - 1) return;
        if (!road.dry) {
          round++;
          party = 0;
          return;
        }
        missed.push({ x: spark.x, y: spark.y });
        trace = Array.from({ length: Math.floor(road.n / 3) }, (_, k) => [road.x[k * 3], road.y[k * 3]]);
        tell("bad");
        [line, run, hung] = [null, null, t];
      }
      const grown = smooth(0, 0.5, t - hung);
      Object.assign(spark, { x: board.start.x, y: board.start.y, size: radius(1) * grown, power: 0.15 + round * 0.2 });
    }

    // ---- when the cat has got it
    // After the first rounds the light slips away again, into the next big drop. After the last one
    // the fog goes from the whole window, every drop shines, and the light is free.
    function celebrate(t, dt) {
      const last = round === rounds.length;
      party += dt;
      spark.power = Math.max(spark.power, smooth(0, 0.6, party) * (last ? 1 : 0.7));
      if (party > 0.3) wave = (party - 0.3) ** 1.6 * w * (last ? 0.2 : 0.55);
      if (!given) for (let j = top; wave && j < bottom; j++) {
        const half = Math.sqrt(Math.max(0, wave * wave - (j - goal.y) ** 2));
        if (!half) continue;
        const [a, b] = [j * w + Math.max(left, Math.round(goal.x - half)), j * w + Math.min(right, Math.round(goal.x + half))];
        fog.fill(0, a, b);
        if (last) ice.fill(0, a, b);
      }
      if (!last) {
        cat.paw = cat.now[9] < -60 ? Math.sin(clamp(party / 1.2) * Math.PI) : 0;
        if (party > 0.9 && run) deal(t);
        const k = smooth(1, 1.9, party);
        spark.x = lerp(goal.x, spot(rounds[round].start).x, k);
        spark.y = lerp(goal.y, spot(rounds[round].start).y, k) - Math.sin(k * Math.PI) * 14;
        spark.size = radius(run ? road.size[road.n - 1] : k);
        if (party > 2) [party, wave, cat.paw, heat] = [null, 0, 0, 1];
        return;
      }
      cat.paw = given ? Math.max(0, cat.paw - dt * 0.8) : smooth(0, 0.7, party);
      spark.y = goal.y - 34 * cat.k * smooth(0.5, 1.6, party); // up it goes
      if (!given && party > 4.6) {
        given = true;
        found(spark.x, spark.y);
      }
      if (given && !cat.paw) [spark, board, line, party, wave, heat] = [null, null, null, null, 0, 1];
    }

    // ---- drawing it
    function ring(x, y, size, colour, gap = 1, full = 1) { // from the top, all around or `full` of it
      const n = Math.round(size * 6.3);
      for (let i = 0; i < n * full; i++) if (i % gap === 0) put(Math.round(x + Math.sin((i / n) * TAU) * size), Math.round(y - Math.cos((i / n) * TAU) * size), colour);
    }
    const DULL = row("plum", "umber", "rust", "rust", "ember");
    const tone = (size) => (size > 0.45 ? C.honey : size > 0.28 ? C.sodium : size > 0.14 ? C.flame : C.red);
    const PAW = ["..##.##..", "..##.##..", "##.....##", "##.###.##", "..#####..", ".#######.", ".#######.", "..##.##.."];
    // Beside the finger, which hides the tip: the drop as it would be there, and around it how much water
    // that is. It keeps away from the line and from everything else that one has to see.
    function drawGauge(t, x, y, size) {
      let [to, least] = [null, 1e9];
      for (let a = 0; a < 12; a++) {
        const at = { x: x + Math.sin((a / 12) * TAU) * 34, y: y - Math.cos((a / 12) * TAU) * 34 };
        let bad = at.y > y + 5 ? 10 : 0; // that is where the hand is
        if (at.x < left + 15 || at.x > w - drape - 15 || at.y < top + 18 || at.y > bottom - 15) bad += 200;
        for (const p of [board.start, goal, ...board.drops]) bad += Math.max(0, 25 - Math.hypot(p.x - at.x, p.y - at.y));
        for (let k = 0; k < road.n; k += 6) bad += Math.max(0, 17 - Math.hypot(road.x[k] - at.x, road.y[k] - at.y)) * 0.4;
        if (line.gauge) bad += Math.hypot(line.gauge.x - at.x, line.gauge.y - at.y) * 0.12;
        if (bad < least) [to, least] = [at, bad];
      }
      const g = (line.gauge ??= to);
      line.gauge = { x: lerp(g.x, to.x, 0.2), y: lerp(g.y, to.y, 0.2) };
      const [gx, gy] = [Math.round(g.x), Math.round(g.y)];
      for (let j = -13; j <= 13; j++) for (let i = -13; i <= 13; i++) if (i * i + j * j < 176) put(gx + i, gy + j, C.ink);
      const more = t - line.more < 0.6; // it has just taken in a drop: this much
      for (const k of [11, 12]) {
        ring(gx, gy, k, C.slate);
        ring(gx, gy, k, more ? C.spark : tone(size), 1, Math.min(1, size / 1.45));
        if (more) ring(gx, gy, k, C.sodium, 1, clamp((size - board.gain) / 1.45));
      }
      if (road.dry) for (let k = -4; k <= 4; k++) for (const way of [-1, 1]) for (const wide of [0, 1]) put(gx + k + wide, gy + k * way, C.flame);
      else drawDrop(gx, gy, Math.min(9, 2 + 5 * size), null, size > 0.28 ? GOLD : REDS);
      if (!more) return;
      ring(gx, gy, 14 + (t - line.more) * 7, C.halo, 2);
      for (const edge of [1, 0]) for (let k = -3 - edge; k <= 3 + edge; k++) for (let b = -edge; b <= 1 + edge; b++) { // a plus
        put(gx + 15 + k, gy - 12 + b, edge ? C.ink : C.spark);
        put(gx + 15 + b, gy - 12 + k, edge ? C.ink : C.spark);
      }
    }
    function drawPuzzle(t, pointer) {
      const breath = 0.5 + 0.5 * Math.sin(t * 2.4);
      // The last try, and where the drops have dried out.
      trace.forEach(([x, y], i) => {
        if (i % 3 < 2) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(Math.round(x) + a, Math.round(y) + b, C.mist);
      });
      for (const { x, y } of missed) {
        for (const size of [5, 6, 7]) ring(x, y, size, size === 6 ? C.flame : C.ink);
        for (let k = -2; k <= 2; k++) for (const way of [-1, 1]) put(Math.round(x + k), Math.round(y + k * way), C.flame);
      }
      if (line) {
        // As thick as the drop would be there, and red where it is nearly dry.
        for (const edge of [1, 0]) {
          for (let i = run ? Math.ceil(run.at) : 6; i < road.n; i++) {
            if (road.dry && i > road.n - 9 && i & 2) continue;
            const half = road.size[i] > 0.8 ? 1.5 : road.size[i] > 0.4 ? 1 : 0.5;
            const [x, y, colour] = [Math.round(road.x[i]), Math.round(road.y[i]), edge ? C.ink : (i - Math.floor(t * 34)) % 17 ? tone(road.size[i]) : C.cream];
            const wide = Math.ceil(half) + edge;
            for (let b = -wide; b <= wide; b++) for (let a = -wide; a <= wide; a++) if (Math.abs(a) + Math.abs(b) <= half + edge) put(x + a, y + b, colour);
          }
        }
      }
      for (const [i, drop] of board.drops.entries()) {
        const took = line && road.took.find((one) => one.drop === drop);
        if (took && run && run.at >= took.at) continue;
        const grown = smooth(0, 0.4, t - board.since - i * 0.07);
        if (!grown) continue;
        const above = line && !run && !took && drop.y < line.stops.at(-1).y - 9; // too late for this one
        if (!above) warm(drop.x, drop.y, 13, 0.4 * grown, C.sodium);
        ring(drop.x, drop.y, 6, C.ink);
        ring(drop.x, drop.y, 7, C.night, 2);
        drawDrop(drop.x, drop.y, 1 + 3.6 * grown, null, above ? DULL : GOLD);
        if (took) ring(drop.x, drop.y, 8, C.cream);
      }
      // The paw print.
      const [px, py] = [goal.x - 4, goal.y - 4];
      if (!run || road.dry) {
        for (const edge of [1, 0]) PAW.forEach((row, j) => [...row].forEach((c, i) => {
          if (c !== "#") return;
          if (!edge) put(px + i, py + j, C.honey);
          else for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(px + i + a, py + j + b, C.ink);
        }));
        for (let k = 6; k < 10; k++) ring(goal.x, goal.y, k, C.night, 2);
        ring(goal.x, goal.y, 10 + breath, C.halo, 3);
      }
      if (run || party !== null) return;
      // What can be taken hold of: the big drop, and the end of a line.
      const close = pointer && isNear(board.start, pointer.x, pointer.y, GRAB + 6);
      if (!held) ring(board.start.x, board.start.y, 11 + breath * 1.5, close ? C.cream : C.halo, close ? 1 : 2);
      if (line) {
        const n = road.n - 1;
        const [x, y, size] = [road.x[n], road.y[n], road.size[n]];
        ring(x, y, radius(size), tone(size));
        if (!held) ring(x, y, radius(size) + 3 + breath * 1.5, C.halo, 2);
        if (road.dry) for (const k of [-4, -3, 3, 4]) for (const way of [-1, 1]) put(Math.round(x + k), Math.round(y + k * way), C.flame);
        if (held) drawGauge(t, x, y, size);
        if (line.up) { // only down
          const top = Math.round(y + 12 + breath * 2);
          for (const edge of [1, 0]) for (let j = 0; j < 11; j++) {
            const half = (j < 5 ? 1 : 10 - j) + edge;
            for (let i = -half; i <= half; i++) put(Math.round(x) + i, top + j + (edge && j > 5 ? 1 : 0), edge ? C.ink : C.cream);
          }
        }
      }
      if (asked) {
        const next = nextStep();
        if (next.to) ring(next.to.x, next.to.y, 8 + ((t * 7) % 7), C.cream);
      }
    }

    // ---- help
    // The next right step from where the line is now. It is only worked out again when that changes.
    let [stepFor, step] = ["", null];
    function nextStep() {
      const n = road.n - 1;
      const key = `${round} ${line ? `${road.x[n]} ${road.y[n]}` : ""}`;
      if (key === stepFor) return step;
      stepFor = key;
      const way = line && !road.dry && plan({ x: road.x[n], y: road.y[n] }, road.size[n], board.drops.filter((d) => !road.took.some((one) => one.drop === d)));
      step = way
        ? { from: { x: road.x[n], y: road.y[n] }, to: way.way[0], good: !!line }
        : { from: board.start, to: plan(board.start, 1, board.drops).way[0], good: !line };
      return step;
    }
    const HELP = [
      ["draw a line from the drop to the cat", "running makes it smaller, every gold drop makes it bigger again"],
      ["bring it to the cat. water only runs down", "not every gold drop is worth the way. three are enough"],
      ["bring it down. frost dries it twice as fast", "cross the frost where it is thin, or slip past its end"],
    ];
    // From the moment the line has reached the cat until the next round is there.
    const won = () => !board || party !== null || (run && !road.dry);
    function help(level) {
      asked = level > 1;
      if (won()) return "";
      if (held && line.up) return "water only runs down";
      if (level === 0) {
        if (line && !held && !run) return "go on from the end of the line";
        return missed.length && round === 0 ? "too dry. lead it through the gold drop" : HELP[round][0];
      }
      if (level === 1 || run) return HELP[round][1];
      const { to, good } = nextStep();
      const where = to === goal ? "to the cat" : board.drops.includes(to) ? "to the blinking drop" : "to the ring, past the frost";
      return !good ? `too dry. start again, first ${where}` : line ? `good so far. now ${where}` : `start at the big drop, first ${where}`;
    }
    function demo(level) {
      if (!board || run || party !== null) return null;
      if (level === 0) return [board.start, board.drops[0], goal].map(({ x, y }) => [x, y, true]);
      const { from, to } = nextStep();
      return [from, to].map(({ x, y }) => [x, y, true]);
    }

    function drawSpark(t) {
      const breath = 0.5 + 0.5 * Math.sin(t * 1.5);
      const { x, y, size, power } = spark;
      warm(x, y, 24 + power * 26 + Math.min(70, wave * 0.4), 0.3 + power * 0.3 + breath * 0.08, C.sodium);
      warm(x, y, 12 + power * 5, 0.5 + breath * 0.2, C.halo);
      if (round < rounds.length || wave < 4) drawDrop(x, y, size, null, GOLD);
    }
    function drawCore(t) {
      const [i, j] = [Math.round(spark.x), Math.round(spark.y - cat.paw * 3)];
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(i + a, j + b, C.spark);
      if (Math.sin(t * 1.5) > -0.1) for (const [a, b] of [[-1, 0], [0, -1], [2, 1], [1, 2]]) put(i + a, j + b, C.halo);
    }
    function moveCat(t, dt, pointer) {
      const close = run && !road.dry && run.at > road.n * 0.5; // it hears the drop coming
      const pose = POSES[["sleep", "stir", "sit", "sit"][Math.min(3, round + (close ? 1 : 0))]];
      cat.now.forEach((v, i) => (cat.now[i] += (pose[i] - v) * Math.min(1, dt * (close ? 3.5 : 1.8))));
      // It looks at the light, later at a finger, or at a drop on its way down.
      let look = given ? pointer : held ? line.end : spark;
      if (!look) {
        const i = FALL.findIndex((v, k) => k < count && v > 20);
        look = i < 0 ? null : { x: X[i] };
      }
      const turn = look ? clamp((look.x - cat.x) / 60, -1, 1) : 0;
      cat.turn += (turn - cat.turn) * Math.min(1, dt * 3);
    }
    // With every round lamps go on behind more of the dark windows: first in the houses, then in the
    // towers. They go on as the wave of light reaches them, and stay on.
    function lampsOn() {
      const warmAt = (x, y) => (party !== null && Math.hypot(x - goal.x, y - goal.y) < wave) || bayer(x, y) < heat;
      for (let y = top; y < bottom; y++) {
        for (let x = left, i = y * w + left; x < right; x++, i++) {
          const n = city[i];
          if (n >= C.farPane) {
            const lit = party !== null && Math.hypot(x - goal.x, y - goal.y) > wave ? round - 1 : round;
            if (n === C.nearPane && lit > 0) city[i] = C.honey;
            if (n === C.farPane && lit > 1) city[i] = C.sodium;
          }
          const cool = COOL[city[i]];
          if (cool !== city[i] && heat < 1 && !warmAt(x, y)) city[i] = cool;
        }
      }
      for (let n = 0; n < lampCount * 4; n += 4) if (!warmAt(lamps[n], lamps[n + 1])) lamps[n + 2] = COOL[lamps[n + 2]];
    }

    // ---- a journey already on its way ---------------------------------------
    paintSky(0, top, horizon + 14);
    buildInside();
    paintCat(0);
    insides = Uint32Array.from(material.keys()).filter((i) => material[i]);
    for (let i = 0; i < DROPS * 0.9; i++) {
      const [x, y] = [lerp(left, right, r()), lerp(top, bottom, r())];
      if (noise(x / 34, y / 34, 8) + r() * 0.9 > 0.4) addDrop(x, y, 0.5 + r() ** 5 * 4.5);
    }
    for (let n = 0; n < 240; n++) {
      rainOn(0.1, n * 0.1 - 24);
      fogBack(0.1, 0, n);
    }
    // Somebody has just wiped the middle with a sleeve, to look out.
    for (let k = 0; k < 1; k += 0.02) {
      const [x, y] = [lerp(0.33, 0.66, k) * w, lerp(0.53, 0.42, k) * h + Math.sin(k * 6) * 7];
      wipe(x, y, x + 3, y, (upright ? 17 : 21) * (1 - 0.35 * k) + noise(k * 9) * 5);
    }
    if (!done) deal(0);
    let frames = 0;

    return {
      frame(t, dt, pointer) {
        drive(dt);
        outside(t, dt);
        rainOn(dt, t);
        fogBack(dt, t, frames++);
        play(t, dt, pointer);
        moveCat(t, dt, pointer);
        lampsOn();
        soften();
        glass();
        for (let i = top * w; board && i < bottom * w; i++) if (ice[i]) data[i] = PACKED[ice[i]];
        drawDrops();
        if (board && round < rounds.length) drawPuzzle(t, pointer);
        if (spark && !given) drawSpark(t);
        lightIn(dt);
        drawInside();
        steam(t);
        if (frames % 4 === 0) paintCat(t);
        drawCat(t);
        if (spark && !given) drawCore(t);
        ctx.putImageData(image, 0, 0);
      },
      goal: () => ({ round: party !== null && !given ? round - 1 : round, of: rounds.length, part: won() ? 1 : best }),
      help,
      demo,
      again: () => party === null && !done && afresh(),
    };
  }

  MOTES.add({
    id: "rain",
    title: "the late train home",
    glow: "#6fc3d8",
    open,
  });
})();
