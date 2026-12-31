// The window of a late train in the rain. The city outside is drawn first, sharp, from flat sprites
// that slide past at the speed of their distance. Then comes the glass: fog that turns the lights
// into soft discs, drops that bend the city upside down, and the clear trails they leave.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, fbm, hex, pack, BAYER } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const SPEED = 300; // art pixels a second, for something right beside the track
  const FOG_BACK = 30; // seconds until wiped glass is mostly fogged again
  const FINGER = 4; // how wide a line you draw, as a radius
  const DROPS = 460; // at most
  const LIGHT_SPEED = 34; // how fast the drop with the light in it runs, in pixels a second
  const LET_GO = [3.6, 6.2]; // how big a drop gets before it runs, as a radius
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
  const STONE = row("slate", "steel", "rust", "ember");
  const COLD = row("night", "deep", "storm", "cloud", "slate", "steel", "teal", "sea", "mist", "pale");
  const LAMPS = ["cream", "honey", "sodium", "flame", "green", "white"]; // these shine through fog

  // The same colour lying in a puddle or a river.
  const WET = Uint8Array.from(NAMES, (_, i) => i);
  for (const [a, b] of Object.entries({
    white: "mist", pale: "sea", mist: "teal", sea: "steel", teal: "slate", steel: "dusk", slate: "dusk", dusk: "deep",
    cream: "honey", honey: "sodium", sodium: "amber", amber: "ember", ember: "rust", rust: "umber", umber: "plum",
    plum: "cloud", cloud: "storm", storm: "deep", farPane: "dusk", nearPane: "deep", flame: "red", red: "wine", green: "moss", paper: "tan",
  })) WET[C[a]] = C[b];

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
      s.rect(bw * 0.3, top - 8, 7, 5, look.side).rect(bw * 0.3, top - 3, 1, 3, look.side); // a water tank
      s.rect(bw * 0.3 + 6, top - 3, 1, 3, look.side).rect(bw * 0.3 + 1, top - 9, 5, 1, look.side);
    }
    const office = r() < 0.45;
    const much = office ? lerp(0.15, 0.5, r()) : lerp(0.06, 0.24, r());
    const main = look.lit[Math.floor(r() * look.lit.length)];
    const second = look.lit[Math.floor(r() * look.lit.length)];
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
      s.rect(3, 5, 3, 1, C.night).rect(9, 5, 3, 1, C.night);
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
    for (const x of [18, wide - 22]) {
      s.rect(x, 5, 3, high, C.night).rect(x, 5, 1, high, C.slate);
      for (let i = 0; i < 8; i++) s.rect(x - i, 5 + (8 - i), 1, 1, C.night).rect(x + 2 + i, 5 + (8 - i), 1, 1, C.night);
    }
    for (const x of [wide * 0.28, wide * 0.66]) {
      s.rect(x, 6, 13, 1, C.ink).rect(x, 7, 13, 2, C.cream).rect(x + 2, 9, 9, 1, C.honey);
      s.lights.push([x + 6, 8, C.honey, 8]);
    }
    const b = Math.round(wide * 0.42);
    s.rect(b, high - 11, 26, 2, C.oak).rect(b, high - 6, 26, 2, C.tan).rect(b + 2, high - 11, 1, 11, C.ink).rect(b + 23, high - 11, 1, 11, C.ink);
    return s;
  }

  // One carriage of the other train.
  function carriage(r, wide, high) {
    const s = sheet(wide, high);
    s.rect(0, 0, wide, high, C.dusk).rect(0, 0, wide, 2, C.steel).rect(0, 2, wide, 3, C.slate);
    s.rect(0, high * 0.62, wide, 3, C.red).rect(0, high * 0.62 + 3, wide, 1, C.wine);
    s.rect(0, 0, 3, high, C.ink).rect(wide - 3, 0, 3, high, C.ink);
    const [y, tall] = [Math.round(high * 0.17), Math.round(high * 0.36)];
    for (let x = 14; x < wide - 40; x += 48) {
      s.rect(x - 1, y - 1, 38, tall + 2, C.night);
      s.rect(x, y, 36, tall, C.sodium).rect(x, y, 36, 5, C.honey).rect(x, y, 36, 1, C.cream).rect(x, y + tall - 6, 36, 6, C.amber);
      s.rect(x + 4, y + 2, 28, 1, C.cream);
      for (const seat of [2, 26]) s.rect(x + seat, y + tall * 0.5, 8, tall * 0.5, C.rust).rect(x + seat, y + tall * 0.5, 8, 1, C.ember);
      s.lights.push([x + 18, y + 6, C.honey, 11]);
      if (r() < 0.62) { // somebody on their way home
        const at = x + (r() < 0.5 ? 9 : 19);
        s.rect(at, y + tall * 0.32, 6, 7, C.oak).rect(at, y + tall * 0.32, 6, 2, C.bark);
        s.rect(at - 2, y + tall * 0.32 + 7, 10, tall, pickOf(r, [C.umber, C.wine, C.slate]));
        s.rect(x, y + tall, 36, 2, C.night);
        if (r() < 0.5) s.rect(at + 7, y + tall * 0.7, 6, 5, C.paper).rect(at + 9, y + tall * 0.7, 1, 5, C.tan); // reading
      }
      s.rect(x, y + tall, 36, high, C.dusk).rect(x, high * 0.62, 36, 3, C.red).rect(x, high * 0.62 + 3, 36, 1, C.wine);
      s.rect(x - 1, y + tall, 38, 1, C.steel);
    }
    return s;
  }
  const pickOf = (r, list) => list[Math.floor(r() * list.length)];

  // ---- opening the window ------------------------------------------------
  MOTES.add({
    id: "rain",
    title: "the last train home",
    hint: "water follows where a finger has been",
    glow: "#f1a03c",
    open(canvas, { w, h, reduced, done, found }) {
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
      const bottom = h - (upright ? 54 : small ? 27 : 38);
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
      const umbrellas = [row("steel", "slate"), row("umber", "plum"), row("teal", "steel"), row("rust", "umber")];
      const people = Array.from({ length: 8 }, (_, i) => person(r, i < 6 && umbrellas[i & 3]));
      const redUmbrella = person(r, row("flame", "red"));
      const cars = Array.from({ length: 4 }, () => car(r));
      const roof = platform(r, 150, Math.round(66 * near));
      const span = bridge(Math.round(16 * SPEED * 0.045) + 30, scale(64));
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
          skyline.rect(x + 1 + r() * (wide - 2), y + 2 + r() * (high - 8), 1, 1, r() < 0.7 ? C.ember : C.amber);
        }
        x += wide + (r() < 0.25 ? 3 : 0);
      }

      // A layer: things in a row, x in its own pixels, sliding past at `f` times the speed.
      function line(f, fill) {
        const long = LOOP * f;
        const things = [];
        for (let x = 0; x < long; ) x += fill(x, placeAt(x / f), things);
        return { f, long, things };
      }
      const pick = (list) => pickOf(r, list);
      const towerLine = line(0.045, (x, place, things) => {
        if (place.kind === "river" && !x) things.push({ x: -15, sprite: span });
        if (place.kind === "river" || place.kind === "field") return 8;
        const quiet = place.kind === "edge" ? 0.25 : 1;
        const swell = clamp(0.5 + noise(x / 170, 9.1) * 0.9) * quiet;
        const sprite = farTowers[clamp(Math.floor(swell * 16 + (r() - 0.5) * 5), 0, 15)];
        things.push({ x, sprite });
        return sprite.w + (r() < 0.3 ? r() * 14 : -2);
      });
      const flatLine = line(0.14, (x, place, things) => {
        if (place.kind === "edge" || place.kind === "station") {
          const sprite = r() < (place.kind === "edge" ? 0.6 : 0.1) ? pick(houses) : pick(trees);
          things.push({ x, sprite });
          return sprite.w * lerp(0.7, 1.6, r());
        }
        const sprite = pick(flats);
        if (place.kind !== "street" || (x + sprite.w) / 0.14 > place.to) return 12;
        things.push({ x, sprite });
        return sprite.w + (r() < 0.55 ? 10 + r() * 90 : 1);
      });
      const shopLine = line(0.3, (x, place, things) => {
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
      const kerbLine = line(0.335, (x, place, things) => {
        if (place.kind !== "street") return 12;
        const sprite = r() < 0.4 ? pick(cars) : pick(people);
        if ((x + 60) / 0.335 > place.to) return 12;
        things.push({ x, sprite });
        return sprite.w + 14 + r() ** 2 * 150;
      });
      kerbLine.things.push({ x: (PLATFORM * SPEED + 90) * 0.335, sprite: redUmbrella });
      function drawLine({ f, long, things }) {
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
      let [flash, flashX, moon] = [0, 0, 0]; // how bright the lightning and the moon are
      const [moonX, moonY, moonSize] = [Math.round(w * 0.43), Math.round(lerp(top, horizon, 0.34)), Math.round(7 * tall)];
      let glow = 1; // how much of the city's light is in the clouds
      function paintSky(t, y0, y1) {
        const shift = Math.floor(t * 1.6);
        for (let y = y0; y < y1; y++) {
          const up = (horizon - y) / (horizon - top);
          const light = lerp(0.13, 1.02 * glow, (1 - up) ** 1.7);
          const low = 0.5 + 0.5 * (1 - up);
          const cloudRow = Math.min(127, Math.floor((y - top) / 2.2 + 8 * (1 - up) ** 2)) * CLOUDS[0];
          for (let x = left, i = y * w + left; x < right; x++, i++) {
            const c = clouds[cloudRow + (((x + shift) >> 1) & 511)];
            const v = (light + c * 0.62 * (0.35 + 0.65 * up)) * 7 + BAYER[(y & 7) * 8 + (x & 7)];
            let colour = SKY[v < 0 ? 0 : v > 7 ? 7 : v | 0];
            // Cold light behind the clouds: the moon, or lightning a long way off.
            let cold = 0;
            if (flash > 0.01) cold = flash * low * (0.55 + c) * Math.max(0, 1 - Math.abs(x - flashX) / (w * 0.34));
            if (moon > 0.01) {
              const d = Math.hypot(x - moonX, y - moonY);
              if (d < moonSize && c < moon * 0.75 - 0.3) {
                sky[i] = c > moon * 0.75 - 0.42 ? C.pale : C.white;
                continue;
              }
              if (d < moonSize * 9) cold = Math.max(cold, moon * (1 - d / (moonSize * 9)) ** 1.6 * (0.72 + c * 1.3));
            }
            if (cold > 0.12) {
              const k = Math.min(9, (cold * 9 + BAYER[(y & 7) * 8 + (x & 7)]) | 0);
              if (k > 2) colour = COLD[k];
            }
            sky[i] = colour;
          }
        }
      }

      // ---- the ground -------------------------------------------------------
      // Rows y0 to y1, with what stands above them already drawn. Rivers and wet streets mirror it.
      const shade = { street: C.night, station: C.night, road: C.deep, edge: C.night, field: C.night };
      function ground(y0, y1, t) {
        for (let y = Math.max(y0, horizon); y < Math.min(y1, bottom); y++) {
          const f = (y - horizon + 0.5) / DEEP;
          for (let x = left; x < right; ) {
            const place = placeAt(s + (x - cx) / f);
            const end = clamp(Math.ceil(cx + ahead(place.to - s) * f), x + 1, right);
            if (place.kind === "river") water(y, x, end, t);
            else if (place.kind === "field") field(y, x, end, f, t);
            else if (place.kind === "station" && f > 0.22) slab(y, x, end, f);
            else street(y, x, end, y0, shade[place.kind]);
            x = end;
          }
        }
      }
      function water(y, x0, x1, t) {
        const deep = Math.max(0, y - horizon - 5);
        const from = Math.max(top, Math.round(horizon + 4 - deep * 0.85));
        const sway = 1 + deep * 0.05;
        for (let x = x0; x < x1; x++) {
          const wave = Math.sin(x * 0.06 + y * 0.9 - t * 1.7) + Math.sin(x * 0.021 - y * 0.37 + t * 1.1);
          const c = WET[city[from * w + clamp(x + Math.round(wave * sway), left, right - 1)]];
          city[y * w + x] = wave > 1.5 ? WET[c] : c;
        }
      }
      // Furrows that turn around the vanishing point, some of them full of water.
      function field(y, x0, x1, f, t) {
        for (let x = x0; x < x1; x++) {
          const at = s + (x - cx) / f;
          const wide = Math.floor(at / 420);
          if (f > 0.03 && noise(wide * 7.7, 1.5) > 0.12 && at / 420 - wide < 0.55) water(y, x, x + 1, t);
          else city[y * w + x] = f > 0.12 && (Math.floor(at / 34) & 1) ? C.deep : C.night;
        }
      }
      // The platform: wet stone under the lamps, a yellow line, and the drop to the track.
      function slab(y, x0, x1, f) {
        for (let x = x0; x < x1; x++) {
          // Each lamp lies on it as a pool of light.
          const under = Math.abs((((s + (x - cx) / f - 260) % 250) + 250) % 250 - 125) / 125;
          const v = (1 - under) * 3.4 - 0.7 + BAYER[(y & 7) * 8 + (x & 7)];
          city[y * w + x] = f > 0.385 ? C.ink : f > 0.375 ? C.umber : f > 0.362 ? C.amber : STONE[v < 0 ? 0 : v > 3 ? 3 : v | 0];
        }
      }
      function street(y, x0, x1, mirror, colour) {
        const from = Math.max(top, mirror - 1 - Math.round((y - mirror) * 1.3));
        const nearby = mirror >= base(0.3);
        for (let x = x0; x < x1; x++) {
          const c = city[from * w + x];
          city[y * w + x] = nearby && (y + (x >> 4)) % 3 ? WET[c] : nearby ? WET[WET[c]] : colour;
        }
      }

      // Light lying on wet ground below a lamp, longer and more broken the nearer it comes.
      function streak(x, y0, y1, colour, wide, t) {
        x = Math.round(x);
        for (let y = Math.round(y0); y < Math.min(bottom, y1); y++) {
          const k = (y - y0) / (y1 - y0);
          const sway = Math.round(Math.sin(y * 0.8 + t * 2.1 + x) * (0.4 + k * 1.6));
          for (let i = 0; i < wide; i++) {
            if (BAYER[(y & 7) * 8 + ((x + i) & 7)] > k * 1.05) dot(x + sway + i - (wide >> 1), y, k < 0.35 ? colour : WET[colour]);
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
          const on = smooth(-0.3, 0.3, Math.sin(t * 2.6 + side * Math.PI)) > 0.5;
          bar(x - 64 + side * 7, y - 38 * near, 4, 4, on ? C.flame : C.wine);
          if (on) shine(x - 62 + side * 7, y - 36 * near, C.flame, 5);
        }
      }

      // Hills and hedges along the horizon where the city ends.
      const [out, back] = [places.find((p) => p.kind === "edge").from, places.findLast((p) => p.kind === "edge").to];
      function hills(f, high, rough, colour, edge) {
        for (let x = left; x < right; x++) {
          const at = wrap(s + (x - cx) / f);
          const much = smooth(out, out + 1800, at) * smooth(back, back - 1800, at);
          if (!much) continue;
          const up = Math.round(much * high * (1 + noise(at * 0.0009 * rough, f * 90) * 0.7 + noise(at * 0.013 * rough, 7) * 0.25));
          bar(x, base(f) - up, 1, up, colour);
          bar(x, base(f) - up, 1, 1, edge);
        }
      }

      // Posts beside the track, and the wires that rise and fall between them.
      function posts(t) {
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
        const k = (t - next.train) / 17;
        if (k < 0) return;
        if (k > 1) next.train = t + 75 + r() * 40;
        const x = Math.round(lerp(left - long - 20, right + 20, k + Math.sin(k * TAU) * 0.05));
        for (let n = 0; n < 3; n++) stamp(other[n & 1], x + n * 300, base(0.41));
      }
      function lightning(t) {
        const k = t - next.lightning;
        flash = k < 0 ? 0 : k < 0.5 ? smooth(0, 0.5, k) : Math.exp(-(k - 0.5) * 1.5);
        if (k < 0) flashX = lerp(left, right, 0.5 + 0.4 * Math.sin(next.lightning * 7));
        if (k > 6) next.lightning = t + 25 + r() * 35;
      }

      function outside(t, dt) {
        const place = placeAt(s).kind;
        glow += ((place === "field" ? 0.5 : 1) - glow) * dt * 0.15;
        moon += ((place === "field" || (caught && t - caught < 16) ? 1 : 0) - moon) * dt * (caught ? 0.5 : 0.22);
        lightning(t);
        const strip = Math.ceil((horizon + 14 - top) / 4);
        const part = top + (Math.floor(t * 60) % 4) * strip;
        paintSky(t, part, Math.min(horizon + 14, part + strip));
        city.set(sky.subarray(top * w, (horizon + 14) * w), top * w);
        lampCount = 0;
        const off = Math.floor(s * 0.012 + t * 0.2);
        for (const at of [0, 1400]) stamp(skyline, left - (off % 1400) + at, horizon + 4);
        const wild = place === "field" || place === "edge" || place === "station";
        if (wild) hills(0.02, 9 * tall, 1, C.storm, C.cloud);
        ground(horizon + 4, base(0.045), t);
        drawLine(towerLine);
        if (wild) hills(0.05, 9 * tall, 3, C.deep, C.dusk);
        ground(base(0.045), base(0.14), t);
        for (let f = 0.05; f < 0.13; f *= 1.22) for (const at of [-60, 16 * SPEED + 60]) lamp(at, f, t, 420);
        drawLine(flatLine);
        ground(base(0.14), base(0.3), t);
        for (let f = 0.15; f < 0.29; f *= 1.3) for (const at of [-60, 16 * SPEED + 60]) lamp(at, f, t, 300);
        for (const p of places) if (p.kind === "road") crossing((p.from + p.to) / 2, t);
        drawLine(shopLine);
        ground(base(0.3), bottom, t);
        drawLine(kerbLine);
        if (place !== "field") otherTrain(t);
        posts(t);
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
          rest[y * w + x] = clamp(0.42 + edge * 0.6 + fbm(x / 70, y / 60, 5, 3) * 0.5, 0.12, 0.95);
        }
      }
      fog.set(rest);
      const discs = new Uint8Array(w * h);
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
          for (let x = left, i = y * w + left; x < right; x++, i++) {
            const n = city[i];
            const f = fog[i];
            if (f < 0.07) {
              data[i] = PACKED[n];
              continue;
            }
            const q = (x - 2) >> 2;
            const u = ((x - 2) & 3) / 4 + 0.125;
            const d = discs[i];
            const much = f > 0.8 ? 1 : f * 1.25;
            const lift = 0.35 + 0.65 * f;
            const spread = (BAYER[(y & 7) * 8 + (x & 7)] - 0.5) * 13;
            let a = (rr[q] * (1 - u) + rr[q + 1] * u) * 0.9 + HAZE[0] * lift;
            let b = (gg[q] * (1 - u) + gg[q + 1] * u) * 0.9 + HAZE[1] * lift;
            let c = (bb[q] * (1 - u) + bb[q + 1] * u) * 0.9 + HAZE[2] * lift;
            if (d) {
              a += RED[d] * 0.45;
              b += GREEN[d] * 0.45;
              c += BLUE[d] * 0.45;
            }
            a = RED[n] + (a - RED[n]) * much + spread;
            b = GREEN[n] + (b - GREEN[n]) * much + spread;
            c = BLUE[n] + (c - BLUE[n]) * much + spread;
            a = a < 0 ? 0 : a > 255 ? 255 : a;
            b = b < 0 ? 0 : b > 255 ? 255 : b;
            c = c < 0 ? 0 : c > 255 ? 255 : c;
            data[i] = PACKED[NEAREST[((a >> 3) << 10) | ((b >> 3) << 5) | (c >> 3)]];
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
        toCome += (dt * w * h) / 17000;
        for (; toCome > 1; toCome--) {
          const [x, y] = [lerp(left, right, r()), lerp(top, bottom, r())];
          if (noise(x / 34, y / 34, 8) + r() * 0.9 < 0.35) continue;
          const size = 0.5 + r() ** 4 * 2;
          let on = -1;
          for (let i = 0; i < count; i++) if (Math.abs(X[i] - x) + Math.abs(Y[i] - y) < R[i] + 1.5) on = i;
          if (on >= 0) R[on] = Math.cbrt(R[on] ** 3 + size ** 3 * 2.5);
          else addDrop(x, y, size);
          const old = Math.floor(r() * count);
          if (count > DROPS * 0.9 && R[old] < 1.2) dropGone(old);
        }
        const wind = -WIND * (speed / SPEED);
        for (let i = 0; i < count; i++) {
          if (!FALL[i]) {
            R[i] += dt * (LIMIT[i] < LET_GO[0] ? 0.25 : 0.012) * R[i]; // those below a drawn line fill up fast
            if (R[i] > LIMIT[i]) FALL[i] = 2;
            continue;
          }
          // It runs, stops short, and runs again.
          const eager = clamp(0.5 + noise(t * 0.9, i * 3.7, LIMIT[i]) * 1.6, 0.06, 1.2);
          FALL[i] += ((10 + R[i] * 17) * eager - FALL[i]) * Math.min(1, dt * 5);
          const [x0, y0] = [X[i], Y[i]];
          Y[i] += FALL[i] * dt;
          X[i] += FALL[i] * dt * (wind + noise(Y[i] / 17, i * 1.7, 3) * 0.55);
          wipe(x0, y0, X[i], Y[i], Math.max(0.8, R[i] * 0.5));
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
      // A finger on the glass: clear, wet, and now and then a drop gathers below the line.
      function draw({ x, y, dx, dy, down }) {
        const wide = FINGER + (down ? 1.5 : 0);
        wipe(x - dx, y - dy, x, y, wide);
        const steps = Math.ceil(Math.hypot(dx, dy) / 2) + 1;
        for (let n = 1; n <= steps; n++) {
          const [a, b] = [x - dx * (1 - n / steps), y - dy * (1 - n / steps)];
          for (let j = Math.max(top, Math.round(b - wide)); j <= Math.min(bottom - 1, b + wide); j++) {
            for (let i = Math.max(left, Math.round(a - wide)); i <= Math.min(right - 1, a + wide); i++) wet[j * w + i] = 1;
          }
        }
        if (r() < Math.hypot(dx, dy) / 26) {
          addDrop(x + (r() - 0.5) * wide, y + wide + 1, 1.5 + r());
          LIMIT[count - 1] = 2.2 + r() * 2;
        }
      }
      function fogBack(dt, frame) { // an eighth of the rows each time
        const much = 1 - Math.exp((-dt * 8) / (FOG_BACK / 2));
        for (let y = top + (frame & 7); y < bottom; y += 8) {
          for (let i = y * w + left, end = y * w + right; i < end; i++) {
            fog[i] += (rest[i] - fog[i]) * much;
            if (wet[i] && fog[i] > 0.6 * rest[i]) wet[i] = 0;
          }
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
      function drawDrop(x, y, size, slope, gold) {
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
            if (gold) colour = GOLD[clamp(Math.floor((ny + 1) * 2.5 + BAYER[(j & 7) * 8 + (i & 7)] - 0.5), 0, 4)];
            if (size > 1.7 && (i === -half || i === half || j === -Math.round(high))) colour = j < size * 0.4 ? C.night : C.steel;
            put(mx + i + lean, my + j, colour);
          }
        }
        if (size > 2) put(mx - Math.round(size * 0.4), my - Math.round(size * 0.45), size > 3 ? C.white : C.pale);
        if (size > 4) put(mx - Math.round(size * 0.4) + 1, my - Math.round(size * 0.45), C.pale);
      }
      function drawDrops() {
        const wind = -WIND * (speed / SPEED);
        for (let i = 0; i < count; i++) {
          const behind = wave ? wave - Math.hypot(X[i] - spark.x, Y[i] - spark.y) : 0;
          drawDrop(X[i], Y[i], R[i], FALL[i] > 6 ? wind : null, behind > 0 && behind < w * 0.7);
        }
      }

      // ---- inside -----------------------------------------------------------
      // What you see of the carriage: which colours, how light, and how much it answers to the
      // light from outside, for each pixel.
      const RAMPS = Object.values(INSIDE);
      const material = new Uint8Array(w * h); // 0 = glass, else 1 + the number of its ramp
      const light = new Float32Array(w * h);
      const answer = new Float32Array(w * h);
      const KIND = Object.fromEntries(Object.keys(INSIDE).map((name, i) => [name, i + 1]));
      function inner(x, y, kind, level, much) {
        x = Math.round(x);
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        const i = y * w + x;
        material[i] = KIND[kind];
        light[i] = level;
        answer[i] = much;
      }
      const cup = { k: clamp(h / 300, 0.72, 1.15) };
      Object.assign(cup, { h: Math.round(24 * cup.k), x: Math.round(w * (upright ? 0.66 : 0.415)), y: Math.round(lerp(bottom, h, 0.52)) });
      const round = upright ? 9 : 13; // the corners of the glass
      const drape = upright ? 15 : Math.round(clamp(w * 0.075, 26, 46)); // the curtain
      function buildInside() {
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            // How far outside the glass this is, with its round corners.
            const [a, b] = [Math.max(left + round - x, x - (right - 1 - round)), Math.max(top + round - y, y - (bottom - 1 - round))];
            const out = Math.max(a, b) > 0 && Math.min(a, b) > 0 ? Math.hypot(a, b) - round : Math.max(a, b) - round;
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
            const lit = 0.5 - (i / half) * 0.16 - (Math.abs(i / half) > 0.85 ? 0.14 : 0);
            const band = j > cup.h * 0.3 && j < cup.h * 0.66;
            inner(cup.x + i, cup.y - j, band ? "wood" : "paper", (j > cup.h - 2 ? 0.75 : lit) - (band ? 0.02 : 0), 0.3);
          }
        }
        // The curtain hangs in folds and is tied back.
        const tie = Math.round(lerp(top, bottom, 0.62));
        for (let y = 0; y < bottom + 6; y++) {
          const k = y < tie ? y / tie : 1 - (y - tie) / (bottom + 6 - tie);
          const wide = drape * (y < tie ? 1 - 0.55 * k ** 2.2 : lerp(0.72, 0.45, k ** 1.5));
          for (let n = 0; n < wide + 6; n++) {
            const x = w - 1 - n;
            if (n > wide) continue;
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
          const near = clamp((spark.y - top) / (bottom - top)) * (0.3 + 0.5 * spark.power + wave / w);
          for (let q = 0; q < qw; q++) beam[q] = Math.min(1.3, beam[q] + near * Math.exp(-(((q * 4 - spark.x) / (46 + wave * 0.5)) ** 2)));
        }
        const quick = Math.min(1, dt * 6);
        for (let q = 0; q < qw; q++) {
          let sum = 0;
          for (let k = -4; k <= 4; k++) sum += beam[clamp(q + k, 0, qw - 1)];
          beamSoft[q] += (sum / 9 - beamSoft[q]) * quick;
        }
      }
      function drawInside() {
        for (let i = 0; i < w * h; i++) {
          const kind = material[i];
          if (!kind) continue;
          const x = i % w;
          const ramp = RAMPS[kind - 1];
          const v = (light[i] + beamSoft[x >> 2] * answer[i]) * (ramp.length - 1) + BAYER[(((i / w) | 0) & 7) * 8 + (x & 7)];
          data[i] = PACKED[ramp[v >= ramp.length ? ramp.length - 1 : v | 0]];
        }
      }

      // Adds light to what is already painted, strongest at x, y.
      function warm(x, y, radius, much, colour) {
        const [a, b] = [Math.max(left, Math.round(x - radius)), Math.min(right, Math.round(x + radius))];
        for (let j = Math.max(top, Math.round(y - radius)); j < Math.min(bottom, y + radius); j++) {
          for (let i = a; i < b; i++) {
            const d = Math.hypot(i - x, j - y) / radius;
            if (d >= 1) continue;
            const k = much * (1 - d) ** 1.6;
            const was = data[j * w + i];
            const spread = (BAYER[(j & 7) * 8 + (i & 7)] - 0.5) * 16;
            const cr = clamp((was & 255) + RED[colour] * k + spread, 0, 255);
            const cg = clamp(((was >> 8) & 255) + GREEN[colour] * k + spread, 0, 255);
            const cb = clamp(((was >> 16) & 255) + BLUE[colour] * k + spread, 0, 255);
            data[j * w + i] = PACKED[NEAREST[((cr >> 3) << 10) | ((cg >> 3) << 5) | (cb >> 3)]];
          }
        }
      }
      // The lamp of the carriage, seen faintly in the glass, twice because the glass is double.
      function lampInGlass() {
        const [x, y] = [Math.round(w * (upright ? 0.3 : 0.2)), Math.round(lerp(top, horizon, 0.36))];
        warm(x, y + 4, 34, 0.34, C.ember);
        for (const [dx, dy, much] of [[4, -3, 0.2], [0, 0, 0.6]]) {
          for (let j = 0; j < 9; j++) {
            for (let i = -5 - (j >> 1); i <= 5 + (j >> 1); i++) {
              if (BAYER[((y + j) & 7) * 8 + ((x + i) & 7)] < much) put(x + i + dx, y + j + dy, j > 7 ? C.honey : j > 4 ? C.amber : C.ember);
            }
          }
        }
      }
      function steam(t) {
        for (let j = 0; j < 44 * cup.k; j++) {
          const y = cup.y - cup.h - 1 - j;
          for (const way of [0, 2.4]) {
            const x = cup.x + Math.round(Math.sin(j * 0.13 - t * 1.1 + way) * (1 + j * 0.09) + (way - 1.2) * 1.6);
            const much = Math.min(1, j / 6) * (1 - j / (44 * cup.k)) * (0.6 + 0.4 * Math.sin(j * 0.21 - t * 1.6 + way * 3));
            for (let i = 0; i < 2; i++) if (BAYER[(y & 7) * 8 + ((x + i) & 7)] < much * 0.8) put(x + i, y, much > 0.5 ? C.pale : C.mist);
          }
        }
      }

      // ---- the cat ----------------------------------------------------------
      // Each pose is the same few parts in other places, so that one can flow into the next: rump,
      // back, chest and head as [x, y, half width, half height], then four points along the tail.
      const POSES = {
        sleep: [17, -14, 19, 14, 0, -15, 31, 15, -16, -12, 17, 12, -25, -11, 13, 10, 33, -9, 24, -2, 2, -2, -15, -3],
        stir: [17, -14, 19, 14, 1, -15, 29, 15, -13, -21, 15, 16, -17, -39, 13, 10.5, 33, -9, 24, -2, 6, -2, -6, -3],
        sit: [1, -17, 23, 17, 0, -37, 16, 25, 0, -54, 13, 13, 0, -72, 14, 11, 14, -5, 29, -3, 41, -4, 47, -11],
      };
      const cat = { x: Math.round(w * (upright ? 0.29 : 0.25)), y: Math.round(lerp(bottom, h, 0.66)), k: clamp(h / 300, 0.7, 1.12), turn: 0, paw: 0, now: POSES.sleep.slice() };
      const [cw, ch] = [Math.round(130 * cat.k), Math.round(112 * cat.k)];
      const fur = new Float32Array(cw * ch); // 0 = not the cat, else how light it is
      function ball(x, y, a, b, level) {
        [x, y, a, b] = [x * cat.k + cw / 2, y * cat.k + ch - 4, a * cat.k, b * cat.k];
        for (let j = Math.max(0, Math.ceil(y - b)); j <= Math.min(ch - 4, y + b); j++) {
          for (let i = Math.max(0, Math.ceil(x - a)); i <= Math.min(cw - 1, x + a); i++) {
            const [nx, ny] = [(i - x) / a, (j - y) / b];
            const d = nx * nx + ny * ny;
            if (d > 1) continue;
            const q = j * cw + i;
            fur[q] = d > 0.8 && fur[q] ? level - 0.17 : level - ny * 0.13 - nx * 0.06 - d * 0.05;
          }
        }
      }
      function limb(points, thick, thin, level) {
        for (let k = 0; k <= 1; k += 0.03) { // a curve through four points
          const [a, b, c, d] = [(1 - k) ** 3, 3 * k * (1 - k) ** 2, 3 * k * k * (1 - k), k ** 3];
          const at = (n) => points[n] * a + points[n + 2] * b + points[n + 4] * c + points[n + 6] * d;
          const size = lerp(thick, thin, k);
          ball(at(0), at(1), size, size, level - (Math.floor(k * 9) & 1) * 0.07);
        }
      }
      function mark(x, y, a, b, much) { // stripes
        for (let j = 0; j < b * cat.k; j++) {
          for (let i = 0; i < a * cat.k; i++) {
            const q = Math.round(y * cat.k + ch - 4 + j) * cw + Math.round(x * cat.k + cw / 2 + i);
            if (fur[q]) fur[q] = Math.max(0.05, fur[q] + much);
          }
        }
      }
      function paintCat(t) {
        fur.fill(0);
        const n = cat.now;
        const up = clamp((-n[13] - 11) / 61); // 0 asleep, 1 sitting
        const breath = Math.sin(t * 1.7) * 0.5;
        const sway = up * Math.sin(t * 0.9) * 4;
        const [hx, hy] = [n[12] + cat.turn * 5, n[13]];
        if (cat.paw > 0) {
          const [px, py] = [lerp(10, (spark.x - cat.x) / cat.k, cat.paw), lerp(-40, (spark.y - cat.y) / cat.k + 3, cat.paw)];
          limb([9, -48, lerp(9, px, 0.6), -46, px, lerp(-46, py, 0.5), px, py], 5.5, 4.2, 0.42);
          ball(px, py, 5.4, 4.6, 0.52);
        }
        if (up > 0.5) limb([n[16], n[17], n[18], n[19], n[20] + sway, n[21], n[22] + sway * 1.6, n[23] - Math.abs(sway)], 4.6, 3.2, 0.36);
        ball(n[4], n[5] - breath * 0.5, n[6], n[7] + breath, 0.36);
        ball(n[0], n[1], n[2], n[3], 0.34);
        if (up > 0.5) for (const way of [-1, 1]) ball(way * 13, -11, 11, 11, 0.37);
        ball(n[8], n[9], n[10], n[11], 0.39);
        const twitch = Math.sin(t * 0.83) * Math.sin(t * 2.17) > 0.93 ? 2 : 0;
        for (const way of [-1, 1]) { // ears
          for (let j = 0; j < 13; j++) ball(hx + way * (9.5 - j * 0.12) + cat.turn * 2 - (way > 0 ? 0 : twitch * (j / 13)), hy - 6 - j, 5 * (1 - j / 14), 0.8, 0.33);
        }
        ball(hx, hy, n[14], n[15], 0.42);
        if (Math.abs(cat.turn) > 0.5 && up > 0.5) ball(hx + Math.sign(cat.turn) * 11, hy + 3.5, 5, 4, 0.46);
        for (let k = 0; k < 3; k++) mark(hx - 5 + k * 4, hy - n[15] + 1, 1.4, k === 1 ? 8 : 6, -0.13);
        if (up > 0.5) for (let k = 0; k < 6; k++) mark(-3 - k * 1.3, -60 + k * 7, 7 + k * 2.6, 1.6, -0.12);
        else for (let k = 0; k < 6; k++) mark(-8 + k * 8, -31 + Math.abs(k - 1.5) * 1.6 + (k > 3 ? 1 : 0), 2, 9, -0.12);
        if (up < 0.2) { // its face, asleep
          limb([n[16], n[17], n[18], n[19], n[20], n[21], n[22], n[23]], 4.4, 3.6, 0.42);
          for (const way of [-1, 1]) mark(hx + way * 5.5 - 2, hy + 0.5, 4, 1, -0.3);
          mark(hx - 0.5, hy + 4, 2, 1, -0.25);
        }
      }
      function drawCat() {
        const [x0, y0] = [cat.x - (cw >> 1), cat.y - ch + 4];
        const ramp = INSIDE.fur;
        for (let j = 1; j < ch; j++) {
          for (let i = 1; i < cw - 1; i++) {
            const q = j * cw + i;
            const [x, y] = [x0 + i, y0 + j];
            if (!fur[q] || x < 0 || x >= w || y < 0 || y >= h) continue;
            const seen = beamSoft[x >> 2];
            const edge = !fur[q - cw] || (y < bottom && (!fur[q - 1] || !fur[q + 1]));
            const dither = BAYER[(y & 7) * 8 + (x & 7)];
            if (edge) {
              const v = 0.6 + seen * 6 + dither;
              data[y * w + x] = PACKED[RIM[warmth[x >> 2] > 6 ? 1 : 0][v > 5 ? 5 : v | 0]];
            } else {
              const near = spark ? Math.max(0, 1 - Math.hypot(x - spark.x, y - spark.y) / (30 + spark.power * 26)) * 0.5 : 0;
              data[y * w + x] = PACKED[ramp[clamp(Math.floor((fur[q] + near + seen * 0.12) * 7 + (dither - 0.5) * 0.8 + 0.5), 0, 7)]];
            }
          }
        }
      }

      // ---- the lost light ----------------------------------------------------
      // It is caught in a big drop. Water runs where the glass is wet already, so the drop follows any
      // line a finger draws, down to the cat, who catches it.
      const spark = done ? null : { x: lerp(left, right, upright ? 0.68 : 0.64), y: lerp(top, bottom, 0.15), size: 5.4, power: 0, fall: 0, way: 0 };
      const home = spark && spark.y;
      const wet = new Uint8Array(w * h); // 1 where a finger has been
      let [caught, wave, given] = [0, 0, !!done];
      function lead() { // which way the wet line goes on: an angle, 0 = down, below 0 = with the wind
        const { x, y, size, way } = spark;
        const low = y > bottom - size - 5;
        const [from, to] = [-Math.PI / 2 - (low ? 0.1 : 0.4 * (speed / SPEED)), low ? Math.PI / 2 + 0.1 : 1.35];
        let [best, most] = [null, 1.1];
        for (let a = from; a <= to; a += 0.12) {
          let sum = Math.cos(a) * 0.3 - Math.abs(a - way) * 0.25;
          for (const d of [2, 5, 8, 11, 15]) {
            const [i, j] = [Math.round(x + Math.sin(a) * (size + d)), Math.round(y + Math.cos(a) * (size + d))];
            if (i > left && i < right && j > top && j < bottom && wet[j * w + i]) sum += 1 - d * 0.03;
          }
          if (sum > most) [best, most] = [a, sum];
        }
        return best;
      }
      function runSpark(t, dt) {
        const way = caught ? null : lead();
        spark.fall += ((way === null ? 0 : LIGHT_SPEED * (1 + spark.power * 0.5)) - spark.fall) * Math.min(1, dt * (way === null ? 7 : 3));
        if (way !== null) spark.way += (way - spark.way) * Math.min(1, dt * 9);
        else spark.way *= 1 - Math.min(1, dt);
        const { x, y, size } = spark;
        if (spark.fall > 1) {
          spark.x = clamp(x + Math.sin(spark.way) * spark.fall * dt, left + size, right - size);
          spark.y = clamp(y + Math.cos(spark.way) * spark.fall * dt, top + size, bottom - size);
          wipe(x, y, spark.x, spark.y, size * 0.6);
        }
        for (let j = Math.floor(y - size - 1); j <= y + size + 1; j++) { // it does not go back over its own way
          for (let i = Math.floor(x - size - 1); i <= x + size + 1; i++) if (j >= 0 && j < h) wet[j * w + i] = 0;
        }
        for (let i = count - 1; i >= 0; i--) {
          if (Math.hypot(X[i] - spark.x, Y[i] - spark.y) > size + R[i]) continue;
          if (spark.fall > 4) spark.power = Math.min(1, spark.power + R[i] * 0.035);
          dropGone(i);
        }
        spark.size = 5.4 + spark.power * 2.2;
        // The cat wakes up as it comes nearer, and catches it.
        const [dx, dy] = [(spark.x - cat.x) / cat.k, (spark.y - cat.y) / cat.k];
        if (!caught && cat.now[13] < -66 && Math.abs(dx) < 58 && dy > -108) caught = t;
        if (!caught) return;
        const k = t - caught;
        cat.paw = given ? Math.max(0, cat.paw - dt * 0.8) : smooth(0.1, 0.8, k);
        spark.power = Math.max(spark.power, smooth(0.6, 1.4, k));
        if (k > 1.1) wave = (k - 1.1) ** 1.6 * w * 0.2;
        if (!given && k > 1) for (let j = top; j < bottom; j++) {
          const half = wave * wave - (j - spark.y) ** 2;
          if (half > 0) fog.fill(0, j * w + Math.max(left, Math.round(spark.x - Math.sqrt(half))), j * w + Math.min(right, Math.round(spark.x + Math.sqrt(half))));
        }
        if (!given && k > 5) {
          given = true;
          found(spark.x, spark.y);
        }
      }
      function drawSpark(t) {
        const breath = 0.5 + 0.5 * Math.sin(t * 1.5);
        const { x, y, size, power } = spark;
        warm(x, y, 20 + power * 22 + Math.min(60, wave * 0.4), 0.42 + power * 0.3 + breath * 0.12, C.halo);
        if (!caught || wave < 4) drawDrop(x, y, size, spark.fall > 6 ? Math.sin(spark.way) : null, true);
        const [i, j] = [Math.round(x), Math.round(y)];
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]]) if (a * b === 1 || a + b >= 0 || breath > 0.45) put(i + a, j + b, C.spark);
      }
      function moveCat(t, dt, pointer) {
        const down = spark ? (spark.y - home) / (bottom - home) : 1;
        const pose = POSES[given || caught || down > 0.4 ? "sit" : down > 0.1 ? "stir" : "sleep"];
        cat.now.forEach((v, i) => (cat.now[i] += (pose[i] - v) * Math.min(1, dt * 1.6)));
        // It looks at the light, later at a finger, or at a drop on its way down.
        let look = given ? pointer : spark;
        if (!look) {
          const i = FALL.findIndex((v, k) => k < count && v > 20);
          look = i < 0 ? null : { x: X[i] };
        }
        const turn = look ? clamp((look.x - cat.x) / 60, -1, 1) : 0;
        cat.turn += (turn - cat.turn) * Math.min(1, dt * 3);
      }
      // Lamps go on behind the dark windows as the wave of light reaches them, and stay on.
      function lampsOn() {
        const reach = given && !spark ? 1e9 : wave;
        if (!reach) return;
        for (let y = top; y < bottom; y++) {
          for (let x = left, i = y * w + left; x < right; x++, i++) {
            if (city[i] < C.farPane) continue;
            if (reach > 2 * w || Math.hypot(x - spark.x, y - spark.y) < reach) city[i] = city[i] === C.farPane ? C.sodium : C.honey;
          }
        }
      }

      // ---- a journey already on its way ---------------------------------------
      paintSky(0, top, horizon + 14);
      buildInside();
      for (let i = 0; i < DROPS * 0.9; i++) {
        const [x, y] = [lerp(left, right, r()), lerp(top, bottom, r())];
        if (noise(x / 34, y / 34, 8) + r() * 0.9 > 0.4) addDrop(x, y, 0.5 + r() ** 5 * 4.5);
      }
      for (let n = 0; n < 240; n++) {
        rainOn(0.1, n * 0.1 - 24);
        fogBack(0.1, n);
      }
      let frames = 0;

      return {
        frame(t, dt, pointer) {
          drive(dt);
          outside(t, dt);
          rainOn(dt, t);
          fogBack(dt, frames++);
          if (pointer) draw(pointer);
          if (spark) runSpark(t, dt);
          moveCat(t, dt, pointer);
          lampsOn();
          soften();
          glass();
          lampInGlass();
          drawDrops();
          if (spark && !(given && cat.paw <= 0)) drawSpark(t);
          lightIn(dt);
          drawInside();
          steam(t);
          if (frames % 4 === 0) paintCat(t);
          drawCat();
          ctx.putImageData(image, 0, 0);
        },
      };
    },
  });
})();
