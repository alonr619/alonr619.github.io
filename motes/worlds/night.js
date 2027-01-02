// The last puzzle: a brass model of the heavens in front of the open skylight, with the eleven
// lights as its lamps. Five boards, each with the rules of two worlds, sit in its round face, which
// turns over like a coin when one is solved. Then one more of its hoops begins to turn, more lamps
// burn, and more stars come out. At the end the face opens, and what was drawn on it is in the sky.
//
// Boards measure in hundredths of their radius, with 0, 0 in the middle, so that they are the same
// on every window. Angles are in turns: 0 is right, 0.25 down.
(function () {
  const { TAU, clamp, lerp, smooth, random, fbm, hex, mix, pack, BAYER, ramp, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const CHEER = 1.3; // seconds a solved board is looked at
  const FLIP = 0.95; // and seconds it takes to turn over
  const BREATH = 2.6; // seconds of the soft edge on everything that can be touched
  const TOUCH = 11; // hundredths around a thing where a finger still gets it
  // The end, in seconds after the last line: the face opens, the lamps come back, the machine runs,
  // the figure goes out into the sky and the light is free.
  const END = { open: 0.9, lamps: 1.4, run: 1.6, leave: 3.2, far: 6.4, found: 8.2 };

  // 1. Rings with a hole each, from the inside out. Turning one takes those outside it along, each
  // the other way. `start` is how many notches (of twelve) each is off.
  const LOCK = { bands: [[25, 39], [49, 63], [73, 87]], start: [4, -3, 5], notches: 12, lens: -1 / 6, hole: 0.034 };

  // 2. Lamps 0 (the middle, where the line begins) to 9 and the wires between them. `lit` burn at
  // the start. Two ways lead through, such as 0 2 5 6 2 7 8 3 9 4.
  const WEB = {
    at: [[0, 0], ...[-90, 30, 150].map((a) => [43, a]), ...[-90, -30, 30, 90, 150, 210].map((a) => [82, a])],
    wires: "01 02 03 56 78 89 94 14 25 26 27 38 39",
    lit: [1, 2],
  };

  // 3. A comet, three hoops, and two planets on their arms. `a` is where a planet stands in the first
  // month and `per` how far it goes in one, in degrees. Only in month 4 can the line get through two
  // hoops or three.
  const YEAR = {
    from: [-70.9, -27.4], speed: 60, start: 9, aim: -10, best: 4,
    hoops: [[-17, 9], [35, -20], [47, -53]], ring: 10,
    planets: [{ r: 38, a: 225, per: 90, pull: 58380, size: 9 }, { r: 58, a: 113, per: 30, pull: 56984, size: 8 }],
  };

  // 4. Rings of panes: green, violet or clear. At 0 notches each the rays have the right colours. Each
  // ring can be placed by itself: only one place puts no pane before a jewel that does not want it.
  const ROSE = { bands: [[17, 35], [38, 56], [59, 77]], panes: ["..g.g.vv", "v..v.gg.", ".g...vvg"], start: [-3, 2, 3], notches: 8 };

  // 5. The eleven lights, in the order of the one line through them, and pieces of rings in the way:
  // how far out, and from where to where in degrees.
  const CAT = {
    at: [[-80, 10], [-62, 58], [-22, 78], [-40, 30], [-16, -14], [-28, -68], [6, -48], [38, -72], [48, -24], [20, 12], [38, 74]],
    walls: [[74, 260, 285], [60, 170, 240], [46, 350, 390], [32, 80, 120]],
  };

  // ---- colours -----------------------------------------------------------
  const ink = (c) => pack(hex(c));
  // Brass by lamplight and by starlight, blue enamel, wood, glass, and the night itself.
  const brass = ramp(["#070914", "#0f1024", "#1d1731", "#33223c", "#50303f", "#754640", "#9a613d", "#bd8141", "#d9a34e", "#eec46c", "#f9df96", "#fff2c8", "#fffdf0"]);
  const steel = ramp(["#050812", "#090f20", "#0f1933", "#182747", "#263b60", "#3c5780", "#5d7ba0", "#8ba7c1", "#c0d4df"]);
  const enamel = ramp(["#040714", "#071022", "#0a1a36", "#0f274c", "#163763", "#204b7c", "#326796", "#5089b0"]);
  const wood = ramp(["#05060e", "#0a0b18", "#141225", "#231a30", "#392638", "#58373a", "#7c4f3c", "#a36f44", "#c89556"]);
  const glass = ramp(["#0a1226", "#14233f", "#22395a", "#37567a", "#587d9c", "#86a9bd", "#c3dbe0", "#f2fbfa"]);
  const night = ramp(["#04060f", "#060a1a", "#091027", "#0c1835", "#112245", "#182f58", "#22406c", "#325682", "#4a7098", "#6d90ae", "#9ab6c6", "#cfdfe2"]);
  // Light in the air, by what it has passed: nothing, green, violet, both.
  const RAYS = [
    ["#0b1630", "#241f38", "#46323f", "#7a5140", "#b07c48", "#dfae62", "#f8db94", "#fff5d2"],
    ["#0a1a30", "#0e3240", "#14544e", "#1f7f5c", "#3cae6e", "#74d78a", "#b6f5b0", "#eaffdc"],
    ["#0e1433", "#231c4c", "#40296c", "#653c92", "#8f58b8", "#b881d6", "#dcb2ee", "#f6e2ff"],
    ["#101c36", "#2a3a56", "#55657c", "#8b98a4", "#bcc4c2", "#e0e2d2", "#f6f4e2", "#ffffff"],
  ].map(ramp);

  const GOLD = hex("#f5d391");
  const LAMPLIGHT = hex("#ffb45e");
  const STARLIGHT = hex("#8fb0ff");
  const [CREAM, HONEY, BRONZE, PALE, BLUE, RED, EDGE] = ["#fffbe6", "#f6c56a", "#a5744a", "#dbe6ff", "#8fb0e8", "#e0694a", "#060813"].map(ink);
  // the eleven lights, as in js/list.js
  const LIGHTS = ["#8fb4ff", "#ffb7c5", "#ff9a4d", "#7fe0b0", "#6fc3d8", "#ff8f6b", "#8dffb0", "#e0a08a", "#a8f0e0", "#ffa78f", "#ffd08a"].map(hex);
  // in which order they burn on the rim again, and how many after each round
  const ORDER = [5, 6, 3, 8, 1, 10, 4, 7, 2, 9, 0];
  const BURN = [0, 2, 4, 6, 8, 11];
  const RING = ["inner", "middle", "outer"];
  const NUMBER = ["no", "one", "two", "three", "four", "five", "six"];

  const wrap = (a) => a - Math.round(a); // of turns, to between a half and minus a half
  const polar = (r, a) => [r * Math.cos(a * TAU), r * Math.sin(a * TAU)];
  const angle = (x, y) => Math.atan2(y, x) / TAU;
  // Works something out again only when `key` has changed.
  const once = (key, work) => {
    let [was, kept] = [null, null];
    return () => (key() === was ? kept : ((was = key()), (kept = work())));
  };
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // Metal takes the colour of whatever light is stronger on it.
  const metal = (cold, warm, x, y) =>
    warm + (BAYER[(y & 7) * 8 + (x & 7)] - 0.5) * 0.12 > cold * 0.8 ? brass(warm + cold * 0.25, x, y) : steel(cold + warm * 0.2, x, y);
  // Turned brass shines in two fans from its middle, at a place that stays when it is turned.
  const fans = (a, where, sharp) => Math.abs(Math.cos((a - where) * TAU)) ** sharp;
  // Lays light over a pixel: k from 0 to 1, in a few steps.
  function shine(data, i, [r, g, b], k, x, y) {
    const q = Math.floor(k * 6 + BAYER[(y & 7) * 8 + (x & 7)]) / 6;
    if (q <= 0) return;
    const c = data[i];
    data[i] =
      (0xff000000 |
        (Math.min(255, ((c >> 16) & 255) + b * q) << 16) |
        (Math.min(255, ((c >> 8) & 255) + g * q) << 8) |
        Math.min(255, (c & 255) + r * q)) >>> 0;
  }

  // ---- the plate a board is drawn on ---------------------------------------
  function makePlate(B, kit) {
    const u = B / 100;
    const D = 2 * B + 1;
    const data = new Uint32Array(D * D);
    const base = new Uint32Array(D * D); // what does not move on this board
    const far = new Float32Array(D * D); // how far from the middle each pixel is, in hundredths
    const turn = new Float32Array(D * D); // and in which direction, from 0 to 1
    const inside = [];
    for (let i = 0; i < D * D; i++) {
      const [x, y] = [(i % D) - B, Math.floor(i / D) - B];
      far[i] = Math.hypot(x, y) / u;
      turn[i] = (angle(x, y) + 1) % 1;
      if (far[i] <= 100.5) inside.push(i);
    }
    const plate = {
      ...kit, u, B, D, data, base, far, turn, inside,
      // Calls paint(i, x, y) for every pixel in a part of the plate, x and y from its corner.
      each(list, paint) {
        for (const i of list) paint(i, i % D, (i / D) | 0);
      },
      ring: (a, b) => inside.filter((i) => far[i] >= a && far[i] < b),
      dot(x, y, c) { // in hundredths
        const [i, j] = [Math.round(B + x * u), Math.round(B + y * u)];
        if (i >= 0 && j >= 0 && i < D && j < D) data[j * D + i] = c;
      },
      // A round thing: paint(x, y, d) gives its colour, or 0 for none. x and y are from -1 to 1 and d
      // from 0 to 1. r is in pixels.
      disc(x, y, r, paint) {
        const [cx, cy] = [Math.round(B + x * u), Math.round(B + y * u)];
        const k = Math.ceil(r);
        for (let j = -k; j <= k; j++) {
          for (let i = -k; i <= k; i++) {
            const d = Math.hypot(i, j) / (r + 0.3);
            const [px, py] = [cx + i, cy + j];
            if (d > 1 || px < 0 || py < 0 || px >= D || py >= D) continue;
            const c = paint(i / r, j / r, d, px, py);
            if (c) data[py * D + px] = c;
          }
        }
      },
      // Light around a lamp. r is in pixels.
      halo(x, y, r, rgb, k) {
        const [cx, cy] = [Math.round(B + x * u), Math.round(B + y * u)];
        const n = Math.ceil(r);
        for (let j = Math.max(-n, -cy); j <= n && cy + j < D; j++) {
          for (let i = Math.max(-n, -cx); i <= n && cx + i < D; i++) {
            const d = Math.hypot(i, j) / r;
            if (d >= 1) continue;
            const at = (cy + j) * D + cx + i;
            if (far[at] < 100.5) shine(data, at, rgb, k * (1 - d) ** 2, cx + i, cy + j);
          }
        }
      },
      // Where a hand has been since the last picture: it may be quicker than the pictures.
      trail(a, b) {
        const n = Math.ceil(near(a, [b.x, b.y]) / 5) || 1;
        return Array.from({ length: n }, (_, i) => [lerp(a[0], b.x, (i + 1) / n), lerp(a[1], b.y, (i + 1) / n)]);
      },
      // The pixels from a to b, or along a circle.
      way(a, b) {
        const n = Math.max(1, Math.ceil(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) * u));
        return Array.from({ length: n + 1 }, (_, i) => [lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n)]);
      },
      arc(r, from, to) {
        const n = Math.max(1, Math.ceil(Math.abs(to - from) * TAU * r * u * 1.1));
        return Array.from({ length: n + 1 }, (_, i) => polar(r, lerp(from, to, i / n)));
      },
      // A line of light: a bright middle and a glow on both sides.
      glow(points, core, rgb, k = 1) {
        for (const [x, y] of points) {
          const [i, j] = [Math.round(B + x * u), Math.round(B + y * u)];
          for (const [dx, dy, q] of [[-1, 0, 0.5], [1, 0, 0.5], [0, -1, 0.5], [0, 1, 0.5], [-2, 0, 0.2], [2, 0, 0.2], [0, -2, 0.2], [0, 2, 0.2]]) {
            const at = (j + dy) * D + i + dx;
            if (at >= 0 && at < data.length && far[at] < 100.5) shine(data, at, rgb, q * k * 0.5, i + dx, j + dy);
          }
        }
        for (const [x, y] of points) plate.dot(x, y, core);
      },
      // The blue enamel every board is made of, lighter in the middle. `light` is how much.
      enamel(light) {
        data.fill(0);
        plate.each(inside, (i, x, y) => {
          const r = far[i] / 100;
          const shade = smooth(0.8, 1, r) * (0.1 + 0.1 * fans(turn[i], 0.62, 1)); // the rim throws a shadow
          data[i] = enamel(light + 0.16 * (1 - r) + fbm(x / 23, y / 23, 4) * 0.05 - shade, x, y);
        });
      },
      engrave(points, c) { // a fine line, cut and filled with gold
        for (const [x, y] of points) plate.dot(x, y, c);
      },
      breathe: (t, n = 0) => 0.5 + 0.5 * Math.sin((t / BREATH + n) * TAU),
    };
    return plate;
  }
  const CUT = ink("#2b3a5e"); // what is engraved far back, and what matters
  const LINE = ink("#6f5a4c");

  // ---- rings that can be turned --------------------------------------------
  // For the first and the fourth board. `off` is how many notches each ring is from where it
  // belongs. `carry(i, j)` says how ring j moves when i is turned by one.
  function makeRings(plate, { bands, start, notches }, carry) {
    const { far, turn } = plate;
    const list = bands.map(([a, b]) => plate.ring(a, b));
    // Brass under a lamp in the middle: the inner edge catches most of it. First by starlight, then by
    // lamplight. It stays where it is when the ring turns.
    const shade = bands.map(([a, b], i) => {
      const [cold, warm] = [new Float32Array(list[i].length), new Float32Array(list[i].length)];
      list[i].forEach((k, n) => {
        const e = (far[k] - a) / (b - a); // 0 inside, 1 outside
        const edge = e < 0.1 || e > 0.91;
        cold[n] = 0.12 + 0.3 * fans(turn[k], 0.84, 8) + (edge ? 0.12 : 0);
        warm[n] = 0.16 + 0.44 * (1 - e) ** 2 * (1 - i * 0.2) + 0.3 * fans(turn[k], 0.13, 10) * (1 - i * 0.16) + (edge ? 0.14 : 0);
      });
      return { cold, warm };
    });
    const rims = bands.map(([a, b]) => [a - 0.7, b + 0.4].flatMap((r) => plate.arc(r, 0, 1)));
    let off = [...start];
    let held = null; // { i, last, moved, total } while one is turned
    const middle = (i) => (bands[i][0] + bands[i][1]) / 2;
    const find = (x, y) => {
      const r = Math.hypot(x, y);
      let best = null;
      bands.forEach((_, i) => {
        const d = Math.abs(r - middle(i));
        if (d < 15 && (best === null || d < Math.abs(r - middle(best)))) best = i;
      });
      return best;
    };
    const push = (i, by) => bands.forEach((_, j) => (off[j] += by * carry(i, j)));
    return {
      get off() { return off; },
      get held() { return held?.i ?? null; },
      wrong: (i) => wrap(off[i] / notches) * notches,
      again: () => ((off = [...start]), (held = null)),
      press(x, y) {
        // one that still slides into its notch gets there at once
        if (held) push(held.i, held.left ?? Math.round(held.total) - held.total);
        off = off.map(Math.round);
        const i = find(x, y);
        held = i === null ? null : { i, last: angle(x, y), moved: 0, total: 0 };
      },
      // Gives true while everything lies in its notches.
      move(p, dt) {
        if (held && p && held.left === undefined) { // the last bit of the way counts too
          const now = angle(p.x, p.y);
          const by = wrap(now - held.last) * notches;
          held.last = now;
          held.moved += Math.abs(by);
          held.total += by;
          push(held.i, by);
          if (p.down) return false;
        }
        if (held) {
          // To the nearest notch. Somebody who only taps means one notch.
          const snap = held.moved < 0.12 ? 1 : Math.round(held.total) - held.total;
          held.left = held.left ?? snap;
          const by = Math.abs(held.left) < 0.02 ? held.left : held.left * (1 - Math.exp(-dt * 16));
          push(held.i, by);
          held.left -= by;
          if (held.left) return false;
          off = off.map(Math.round);
          held = null;
        }
        return true;
      },
      list,
      shade,
      // A soft gold edge on everything that can be touched, and a bright one on a ring that stands right.
      edges(t, p, gold = []) {
        const want = held ? held.i : p ? find(p.x, p.y) : null;
        rims.forEach((rim, k) => {
          if (gold[k]) return rim.forEach(([x, y]) => plate.dot(x, y, CREAM));
          const soft = (want === k ? 0.95 : plate.u < 0.7 ? 0.14 : 0.35) * (0.5 + 0.5 * plate.breathe(t, -k * 0.16));
          for (const [x, y] of rim) if (BAYER[((y * 3) & 7) * 8 + ((x * 5) & 7)] < soft) plate.dot(x, y, HONEY);
        });
      },
      // The next turn on the way to the end, in words and for the little hand.
      say(i) {
        const n = Math.round(Math.abs(wrap(off[i] / notches) * notches));
        return `turn the ${RING[i]} ring ${NUMBER[n]} ${n === 1 ? "notch" : "notches"} ${wrap(off[i] / notches) > 0 ? "anticlockwise" : "clockwise"}`;
      },
      show(i, from) {
        const by = wrap(off[i] / notches);
        const n = Math.ceil(Math.abs(by) * 16) + 1;
        return Array.from({ length: n + 1 }, (_, k) => [...polar(middle(i), from - (by * k) / n), true]);
      },
    };
  }

  // Specks of dust that can only be seen where there is light.
  function makeDust(plate, many, seed) {
    const r = random(seed);
    const specks = Array.from({ length: many }, () => [r() * 2 - 1, r() * 2 - 1, r() * TAU, 0.4 + r()]);
    return (t, lit) => {
      for (const [a, b, c, d] of specks) {
        const x = (a + Math.sin(t * 0.05 * d + c) * 0.12) * 96;
        const y = (b + Math.cos(t * 0.04 * d + c * 2) * 0.12) * 96;
        if (lit(x, y)) plate.dot(x, y, CREAM);
      }
    };
  }

  function bulb(plate, x, y, r, on, t) {
    plate.disc(x, y, r, (i, j, d, px, py) => {
      if (d > 0.82) return metal(0.3 - j * 0.15, 0.5 - j * 0.25, px, py);
      const v = 1.02 - d * 0.35 + Math.sin(t * 2.1) * 0.02;
      return on > 0.5 ? RAYS[0](v, px, py) : glass(0.24 - (i + j) * 0.2 + (d > 0.6 ? 0.1 : 0), px, py);
    });
  }

  // ---- 1. rings with holes, and a ray ----------------------------------------
  function lockBoard(plate) {
    const { far, turn, data, base } = plate;
    const { bands, lens, hole } = LOCK;
    // A ring takes those outside it along, each the other way than the one before.
    const rings = makeRings(plate, LOCK, (i, j) => (j < i ? 0 : (j - i) % 2 ? -1 : 1));
    const air = plate.ring(0, 101).filter((i) => !bands.some(([a, b]) => far[i] >= a && far[i] < b));
    const dust = makeDust(plate, 46, 5);
    const reach = new Float32Array(720); // how far the light gets, in each direction
    let hit = 0; // how brightly the lens burns
    let fits = 0;
    let hold = 0;
    const holeAt = (i) => lens + rings.off[i] / 12;
    const right = () => {
      let n = 0;
      while (n < 3 && Math.abs(rings.wrong(n)) < 0.3) n++;
      return n;
    };

    plate.enamel(0.3);
    for (const r of [20, 44, 68, 92]) plate.engrave(plate.arc(r, 0, 1), CUT);
    for (let i = 0; i < 12; i++) plate.engrave(plate.way(polar(88, lens + i / 12), polar(96, lens + i / 12)), i ? CUT : LINE);
    base.set(data);

    return {
      solved: false,
      again: () => rings.again(),
      press: (x, y) => rings.press(x, y),
      part: () => {
        const n = right();
        return n === 3 ? 1 : (n + 0.85 * (1 - Math.abs(rings.wrong(n)) / 6)) / 3;
      },
      help: (level) =>
        level > 1 && right() < 3
          ? rings.say(right())
          : ["turn the rings until the ray reaches the lens", "start inside. every ring turns the ones outside it, the other way"][Math.min(level, 1)],
      demo: () => (right() < 3 ? rings.show(right(), holeAt(right())) : null),
      draw(t, dt, p) {
        const calm = this.solved ? true : rings.move(p, dt);
        const n = right();
        if (n > fits) plate.sing(n + 1);
        fits = n;
        // Somebody who holds it in the right place has solved it too.
        hold = n === 3 && !calm ? hold + dt : 0;
        if (!this.solved && n === 3 && (calm || hold > 0.5)) this.solved = true;
        hit = clamp(hit + (n === 3 ? dt * 4 : -dt * 4));

        for (let i = 0; i < 720; i++) {
          let k = 0;
          while (k < 3 && Math.abs(wrap(i / 720 - holeAt(k))) < hole) k++;
          reach[i] = k < 3 ? bands[k][0] : Math.abs(wrap(i / 720 - lens)) < 0.05 ? 101 : 98;
        }
        data.set(base);
        for (const i of air) {
          const r = far[i];
          const end = reach[(turn[i] * 720) | 0];
          if (r > end) continue;
          const stop = smooth(6, 0, end - r) * 0.22; // it lies brightest on what stops it
          const v = r < bands[0][0] ? 1 - r / 42 : 0.72 - r * 0.0022;
          data[i] = RAYS[0](v + stop, i % plate.D, (i / plate.D) | 0);
        }
        bands.forEach(([a, b], k) => {
          const open = hole + 0.004;
          const { cold, warm: lamp } = rings.shade[k];
          for (let m = 0; m < lamp.length; m++) {
            const i = rings.list[k][m];
            const x = i % plate.D;
            const y = (i / plate.D) | 0;
            const d = wrap(turn[i] - holeAt(k));
            if (Math.abs(d) < open) {
              if (far[i] < reach[(turn[i] * 720) | 0]) data[i] = RAYS[0](0.78 - far[i] * 0.0022, x, y);
              continue;
            }
            let warm = lamp[m];
            const e = (far[i] - a) / (b - a);
            if ((Math.abs(d) - open) * far[i] < 0.34) warm += 0.35; // the cut edge of the hole
            const mark = Math.abs(wrap(d * 12)) / 12; // a notch every twelfth, and a groove all round
            if (mark * far[i] < 0.12 && e > 0.62 && e < 0.9) warm -= 0.3;
            if (Math.abs(e - 0.5) < 0.05) warm -= 0.1;
            if (k < n) warm += 0.12;
            // what stops the ray is lit by it
            if (far[i] < reach[(turn[i] * 720) | 0] + 1.5 && k > 0) warm = 1;
            data[i] = e < 0.03 || e > 0.97 ? EDGE : metal(cold[m], warm, x, y);
          }
        });
        if (!this.solved) rings.edges(t, p);
        // little wheels between the rings show who turns whom
        for (const [k, at] of [[0, 0.36], [1, 0.3], [0, 0.86], [1, 0.8]]) {
          const [x, y] = polar((bands[k][1] + bands[k + 1][0]) / 2, at);
          const spin = (rings.off[k] * (k ? -1 : 1)) / 4;
          plate.disc(x, y, 5.6 * plate.u, (i, j, d, px, py) => {
            const teeth = Math.abs(((angle(i, j) + spin) * 8 + 16) % 1 - 0.5) * 4 - 1;
            if (d > 0.86 && teeth < 0) return 0;
            return d < 0.25 ? EDGE : metal(0.3 - j * 0.2, 0.5 - (x * i + y * j) * 0.006 - (d > 0.6 && teeth < 0 ? 0.2 : 0), px, py);
          });
        }
        bulb(plate, 0, 0, 9 * plate.u, 1, t);
        drawLens(t);
        dust(t, (x, y) => {
          const r = Math.hypot(x, y);
          const a = (angle(x, y) + 1) % 1;
          return r < reach[(a * 720) | 0] && !bands.some(([q, e], k) => r > q && r < e && Math.abs(wrap(a - holeAt(k))) > hole);
        });
      },
    };

    // The lens at the rim waits like an empty socket, and burns when the ray gets there.
    function drawLens(t) {
      const wait = plate.breathe(t);
      for (const i of plate.ring(89, 100.5)) {
        const d = wrap(turn[i] - lens) * TAU;
        if (Math.abs(d) > 0.24) continue;
        const [x, y] = [i % plate.D, (i / plate.D) | 0];
        const long = d / 0.19;
        const deep = (far[i] - 94.5) / 5;
        const body = long * long + deep * deep * (1 + long * long); // as a lens is, seen from the side
        if (body < 0.8) data[i] = hit > 0.5 ? RAYS[0](1.1 - body * 0.3, x, y) : glass(0.3 + 0.16 * wait - deep * 0.25 + (Math.abs(body - 0.5) < 0.08 ? 0.3 : 0), x, y);
        else if (body < 1.35) data[i] = metal(0.5, 0.45 + 0.3 * wait + hit * 0.4, x, y);
      }
      const [x, y] = polar(94, lens);
      plate.halo(x, y, 26 * plate.u, hit > 0.5 ? LAMPLIGHT : STARLIGHT, hit > 0.5 ? 0.9 * hit : 0.18 + 0.2 * wait);
    }
  }

  // Enamel planets. orb gives the paint for plate.disc: lit from lx, ly, turned by `spin`.
  const SKINS = {
    rust: [["#12091a", "#3a1626", "#6f2a2c", "#ab4a34", "#dc7a4a", "#f7b981"], (x, y) => fbm(x * 2, y * 2.6, 3, 3) * 0.5],
    sea: [["#060c22", "#0c2348", "#155083", "#2f86b0", "#6fc0c8", "#d8f4ea"], (x, y) => Math.abs(fbm(x * 1.6, y * 2.2, 5, 3)) * 0.6 - 0.1],
    cream: [["#170f20", "#46303a", "#876050", "#c49a6c", "#ecd09a", "#fff4d4"], (x, y) => Math.sin(y * 7 + x) * 0.07],
    bands: [["#150d1e", "#402634", "#7c4b42", "#b87c56", "#e3b27e", "#fbe6c0"], (x, y) => Math.sin(y * 9 + Math.sin(x * 2) * 0.5) * 0.16],
    leaf: [["#07131c", "#10343a", "#23654f", "#56995a", "#a4c96c", "#eef2b0"], (x, y) => fbm(x * 2, y * 2, 9, 3) * 0.5],
  };
  for (const k in SKINS) SKINS[k][0] = ramp(SKINS[k][0]);
  const orb = (kind, lx, ly, spin, bright) => {
    const [paint, skin] = SKINS[kind];
    return (i, j, d, x, y) => {
      if (d > 0.97) return EDGE;
      const z = Math.sqrt(Math.max(0, 1 - i * i - j * j));
      const sun = Math.max(0, i * lx + j * ly + z * 0.62);
      return paint(0.1 + (sun * 0.78 + skin(Math.atan2(i, z) + spin * TAU, j) * (0.3 + sun)) * bright, x, y);
    };
  };

  // ---- 2. one line, and lamps that turn over ---------------------------------
  function webBoard(plate) {
    const { data, base } = plate;
    const at = WEB.at.map(([r, a]) => polar(r, a / 360));
    const N = at.length;
    const size = Math.max(4.4, 7.4 * plate.u);
    const wires = WEB.wires.split(" ").map(([a, b]) => {
      const [i, j] = [+a, +b];
      const [[r, from], [q, to]] = [WEB.at[i], WEB.at[j]];
      return { ends: [i, j], points: r === q && r ? plate.arc(r, from / 360, from / 360 + wrap((to - from) / 360)) : plate.way(at[i], at[j]) };
    });
    const joined = at.map((_, i) => wires.filter((w) => w.ends.includes(i)).map((w) => ({ w, to: w.ends[0] === i ? w.ends[1] : w.ends[0] })));
    let line = [0]; // the lamps it has passed
    let used = []; // and the wires, one less
    const on = at.map(() => 0); // how brightly each burns, for the picture
    const pop = at.map(() => 9); // seconds since it turned over, and which way
    let drag = false; // or where the hand was in the last picture
    let shake = 0; // seconds left of a no
    let puff = null;

    const burning = (way) => at.map((_, i) => i === 0 || (way.slice(1).filter((n) => n === i).length + WEB.lit.includes(i)) % 2 === 1);
    let lit = burning(line);
    const count = () => lit.filter(Boolean).length - 1;
    const head = () => line.at(-1);
    const free = (i) => joined[i].filter(({ w }) => !used.includes(w));

    function change() {
      const was = lit;
      lit = burning(line);
      lit.forEach((v, i) => v !== was[i] && (pop[i] = 0));
    }
    function go(i) { // along a wire, or back along the last one
      if (i === head()) return true;
      const way = free(head()).find(({ to }) => to === i);
      if (way) {
        line.push(i);
        used.push(way.w);
        change();
        if (lit[i]) plate.sing(count());
        else {
          plate.tell("bad");
          puff = { i, age: 0 };
        }
        return true;
      }
      if (i === line.at(-2)) {
        line.pop();
        used.pop();
        change();
        return true;
      }
      return false;
    }
    const pick = (x, y, r) => {
      let best = -1;
      at.forEach((q, i) => near(q, [x, y]) < r && (best < 0 || near(q, [x, y]) < near(at[best], [x, y])) && (best = i));
      return best;
    };
    // The rest of the way from here, or null when the line has to go back first.
    function rest(way, gone) {
      if (burning(way).every(Boolean)) return [];
      for (const { w, to } of joined[way.at(-1)]) {
        if (gone.includes(w)) continue;
        const more = rest([...way, to], [...gone, w]);
        if (more) return [to, ...more];
      }
      return null;
    }
    const next = once(() => line.join(), () => {
      for (let n = line.length; n > 0; n--) {
        const more = rest(line.slice(0, n), used.slice(0, n - 1));
        if (more) return { back: line.length - n, to: more[0] };
      }
    });

    plate.enamel(0.34);
    for (const r of [22, 63, 94]) plate.engrave(plate.arc(r, 0, 1), CUT);
    for (let i = 0; i < 24; i++) plate.engrave(plate.way(polar(94, i / 24), polar(97, i / 24)), CUT);
    for (const { points } of wires) {
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) plate.engrave(points.map(([x, y]) => [x + dx / plate.u, y + dy / plate.u]), EDGE);
    }
    base.set(data);

    return {
      solved: false,
      again() {
        [line, used, drag] = [[0], [], false];
        change();
      },
      press(x, y) {
        const i = pick(x, y, 16);
        drag = [x, y];
        if (i >= 0 && !go(i)) {
          shake = 0.4;
          plate.tell("bad");
        }
      },
      part: () => count() / (N - 1),
      help(level) {
        if (level < 2) return ["light every lamp in one line. passing flips them", "a lamp that burns already: never pass it, or pass it twice"][level];
        const { back } = next();
        if (!back) return "on to the lamp the hand shows";
        return `no way through from here. draw back ${NUMBER[Math.min(6, back)]} ${back === 1 ? "lamp" : "lamps"}`;
      },
      demo() {
        const { back, to } = next();
        const way = back ? line.slice(-back - 1).reverse() : [head(), to];
        const points = [];
        for (let k = 1; k < way.length; k++) {
          const w = joined[way[k - 1]].find((j) => j.to === way[k]).w;
          const all = w.ends[0] === way[k - 1] ? w.points : [...w.points].reverse();
          for (let q = 0; q <= 4; q++) points.push([...all[Math.round(((all.length - 1) * q) / 4)], true]);
        }
        return points;
      },
      draw(t, dt, p) {
        if (!p?.down) drag = false;
        if (drag && !this.solved) {
          for (const q of plate.trail(drag, p)) {
            const i = pick(...q, TOUCH);
            if (i >= 0 && !lit.every(Boolean)) go(i);
          }
          drag = [p.x, p.y];
        }
        if (!this.solved && lit.every(Boolean)) this.solved = true;
        shake = Math.max(0, shake - dt);
        data.set(base);
        const open = this.solved ? [] : free(head());
        const breathe = plate.breathe(t);
        for (const w of wires) {
          const mine = open.some((o) => o.w === w);
          if (used.includes(w)) continue;
          const c = mine ? (shake > 0 ? RED : null) : BRONZE;
          w.points.forEach(([x, y], k) => plate.dot(x, y, c || (BAYER[(k * 5) & 63] < 0.45 + 0.5 * breathe ? HONEY : BRONZE)));
        }
        used.forEach((w, n) => {
          const points = w.ends[0] === line[n] ? w.points : [...w.points].reverse();
          plate.glow(points, CREAM, LAMPLIGHT);
          const k = Math.floor(((t * 0.9 - n * 0.35 + 99) % 2) * points.length); // it runs along
          if (k < points.length) plate.disc(...points[k], 1.6, () => CREAM);
        });
        if (drag && p && !this.solved) {
          // the end of the line leans to the finger
          const [x, y] = at[head()];
          const d = Math.hypot(p.x - x, p.y - y) || 1;
          const k = Math.min(1, 15 / d);
          plate.glow(plate.way([x, y], [x + (p.x - x) * k, y + (p.y - y) * k]), CREAM, LAMPLIGHT);
        }
        at.forEach(([x, y], i) => {
          on[i] = clamp(on[i] + (lit[i] ? dt * 6 : -dt * 6));
          pop[i] += dt;
          if (on[i] > 0) plate.halo(x, y, 30 * plate.u * (1 + 0.5 * smooth(0.35, 0, pop[i])), LAMPLIGHT, 0.75 * on[i]);
        });
        at.forEach(([x, y], i) => {
          const wobble = shake > 0 && i === head() ? Math.sin(shake * 60) * 1.4 : 0;
          const r = size + (pop[i] < 0.16 ? 1.3 : 0);
          if (i === 0) {
            // where the line begins: a star of brass, which always burns
            plate.disc(x + wobble, y, r + 1, (a, b, d, px, py) => {
              const k = Math.abs(a) * Math.abs(b) * 9 + d * 0.5;
              return k < 0.8 ? RAYS[0](1.05 - d * 0.25, px, py) : d < 0.9 ? metal(0.35, 0.55 - b * 0.3, px, py) : EDGE;
            });
            return;
          }
          bulb(plate, x + wobble, y, r, on[i], t);
          const reach = open.some((o) => o.to === i);
          if (reach || i === head()) {
            for (const [a, b] of plate.arc((r + 2) / plate.u, 0, 1)) if (BAYER[((Math.round(a * 3) & 7) * 8 + (Math.round(b * 3) & 7)) & 63] < (i === head() ? 0.9 : 0.25 + 0.6 * breathe)) plate.dot(x + a, y + b, HONEY);
          }
        });
        if (puff && (puff.age += dt) < 0.8) {
          // smoke from one that went out
          const [x, y] = at[puff.i];
          for (let k = 0; k < 7; k++) plate.dot(x + Math.sin(k * 2.4 + puff.age * 5) * (3 + puff.age * 6), y - 6 - puff.age * 26 * (0.5 + k / 9), ink(k % 2 ? "#8b93ad" : "#5a6486"));
        }
      },
    };
  }

  // ---- 3. a comet, and planets that go with the year ---------------------------
  const MONTHS = ["#dfeaf4", "#c9dcf0", "#f4c3d2", "#ffb0c8", "#bfe08a", "#8fca6a", "#5fb356", "#9cbf4c", "#f0b348", "#e5823c", "#b8553c", "#9fb4d4"];
  const SEASON = MONTHS.map((c) => ramp([mix(hex(c), hex("#0a1026"), 0.86), mix(hex(c), hex("#141a38"), 0.55), mix(hex(c), hex("#2a2438"), 0.2), hex(c)]));
  const STEPS = 230;
  const DT = 1 / 50;
  const SLOW = 0.9; // how much slower than that the comet flies in the end
  function yearBoard(plate) {
    const { far, turn, data, base } = plate;
    const { from, hoops, planets, ring, speed } = YEAR;
    let month = YEAR.start;
    let aim = YEAR.aim / 360;
    let held = null; // "year" or "aim"
    let last = 0;
    let hits = 0;
    let quiet = 0; // seconds that the line has been right
    let flight = null; // seconds since the comet left
    const glow = hoops.map(() => 0);
    const stand = (m) => planets.map((p) => polar(p.r, (p.a + p.per * m) / 360));
    // The way of the comet: where it is in each moment, how near it gets to each hoop and what ends it.
    function fly(m, a) {
      let [x, y] = from;
      let [vx, vy] = polar(speed, a);
      const ps = stand(m);
      const way = [];
      const miss = hoops.map(() => 1e9);
      const when = hoops.map(() => 0);
      for (let i = 0; i < STEPS; i++) {
        for (let k = 0; k < ps.length; k++) {
          const [dx, dy] = [ps[k][0] - x, ps[k][1] - y];
          const d2 = dx * dx + dy * dy;
          if (d2 < planets[k].size ** 2) return { way, miss, when, crash: k };
          const pull = (planets[k].pull / (d2 + 30) ** 1.5) * DT;
          vx += dx * pull;
          vy += dy * pull;
        }
        x += vx * DT;
        y += vy * DT;
        if (x * x + y * y > 82 * 82) break;
        way.push([x, y]);
        hoops.forEach((h, k) => {
          const d = Math.hypot(x - h[0], y - h[1]);
          if (d < miss[k]) [miss[k], when[k]] = [d, i];
        });
      }
      return { way, miss, when, crash: null };
    }
    let path = fly(month, aim);
    const away = () => Math.abs(wrap((month - YEAR.best) / 12) * 12); // months from where the planets belong
    const right = () => away() < 0.3;
    let click = null; // seconds since they got there
    const passes = (q) => q.miss.filter((d) => d < ring - 0.5).length;
    const band = plate.ring(86, 100.5);
    const best = (() => {
      // the middle of the widest gap that leads through all three, in the best month
      const good = [];
      for (let a = -80; a <= 80; a += 0.5) if (passes(fly(YEAR.best, a / 360)) === 3) good.push(a);
      return good[good.length >> 1] / 360;
    })();

    plate.enamel(0.26);
    for (const p of planets) plate.engrave(plate.arc(p.r, 0, 1), CUT);
    const r = random(11);
    for (let i = 0; i < 70; i++) plate.dot(...polar(Math.sqrt(r()) * 84, r()), ink(i % 5 ? "#2c4470" : "#6f8fbd"));
    base.set(data);

    return {
      solved: false,
      get won() { return flight !== null; },
      again() {
        [month, aim, held, flight] = [YEAR.start, YEAR.aim / 360, null, null];
      },
      press(x, y) {
        if (flight !== null) return;
        const r = Math.hypot(x, y);
        held = near([x, y], from) < 14 ? "aim" : r > 79 ? "year" : "aim";
        last = angle(x, y);
      },
      // Where the planets stand comes first: in a wrong month no aim is worth much.
      part() {
        const aimed = path.miss.reduce((s, d) => s + (d < ring - 0.5 ? 1 : 0.6 * (1 - clamp((d - ring) / 55))), 0) / 3;
        return right() ? 0.42 + 0.58 * aimed : 0.22 * (1 - away() / 6) + 0.16 * aimed;
      },
      help(level) {
        if (level < 2 && right()) return "the planets stand right. now only the aim is wrong";
        if (level === 0) return "turn the rim, then aim through all three hoops";
        if (level === 1) return "the planets bend the line. turn the rim until they click";
        const off = Math.round(wrap((YEAR.best - month) / 12) * 12);
        return off ? `turn the rim ${NUMBER[Math.abs(off)]} ${Math.abs(off) === 1 ? "month" : "months"} ${off > 0 ? "clockwise" : "anticlockwise"}` : "aim the comet the way the hand shows";
      },
      demo() {
        const off = Math.round(wrap((YEAR.best - month) / 12) * 12);
        if (off) return Array.from({ length: 9 }, (_, k) => [...polar(92, 0.6 + (off / 12) * (k / 8)), true]);
        const [x, y] = polar(52, best);
        return [[...from, true], [from[0] + x, from[1] + y, true]];
      },
      draw(t, dt, p) {
        if (held && p && flight === null) {
          if (held === "year") {
            const now = angle(p.x, p.y);
            month += wrap(now - last) * 12;
            last = now;
          } else if (near([p.x, p.y], from) > 7) {
            aim = clamp(wrap(angle(p.x - from[0], p.y - from[1])), -0.23, 0.23);
          }
        }
        if (held && !p?.down) held = null;
        if (held !== "year") month += (Math.round(month) - month) * (1 - Math.exp(-dt * 14));
        if (!right()) click = null;
        else if (click === null) {
          click = 0;
          plate.sing(5);
        } else click += dt;
        path = fly(month, aim);
        const now = passes(path);
        if (now > hits && flight === null) plate.sing(now * 2);
        hits = now;
        quiet = now === 3 ? quiet + dt : 0;
        if (flight === null && now === 3 && (held ? quiet > 0.7 : quiet > 0.25)) [flight, held] = [0, null];
        if (flight !== null) {
          flight += dt;
          if (flight / DT / SLOW > Math.max(...path.when) + 10) this.solved = true; // and it flies on
        }
        const fly_ = flight === null ? -1 : Math.floor(flight / DT / SLOW);

        data.set(base);
        // the year, painted in enamel on the rim
        const warm = held === "year" ? 0.35 : 0.16 * plate.breathe(t);
        plate.each(band, (i, x, y) => {
          const r = far[i];
          const a = (((turn[i] + 0.25) * 12 - month) % 12 + 24) % 12;
          const m = Math.floor(a + 0.5) % 12;
          const edge = Math.abs(((a + 0.5) % 1) - 0.5) > 0.46;
          if (r < 87.5 || r > 99 || edge) data[i] = r < 86.8 ? EDGE : metal(0.3 + 0.3 * fans(turn[i], 0.84, 8), 0.34 + warm + 0.3 * fans(turn[i], 0.1, 8), x, y);
          else data[i] = SEASON[m](0.5 + 0.3 * fans(turn[i], 0.84, 4) + warm * 0.5 - Math.abs(r - 93) * 0.04, x, y);
        });
        // a pointer above says which month it is
        for (let k = 0; k < 6; k++) for (let q = -k; q <= k; q++) plate.dot(q / plate.u, -85 + (5 - k) / plate.u - 1, Math.abs(q) === k ? EDGE : HONEY);

        // the arms and the planets
        const ps = stand(month);
        ps.forEach(([x, y], k) => {
          const points = plate.way([0, 0], [x, y]);
          const [nx, ny] = [-y / Math.hypot(x, y) / plate.u, x / Math.hypot(x, y) / plate.u];
          points.forEach(([a, b], n) => {
            plate.dot(a + nx, b + ny, EDGE);
            plate.dot(a, b, n % 9 === 4 ? CREAM : click === null ? BRONZE : HONEY);
          });
        });
        plate.disc(0, 0, 6 * plate.u, (i, j, d, px, py) => (d > 0.9 ? EDGE : metal(0.4, 0.75 - j * 0.3 - (d > 0.4 && d < 0.55 ? 0.3 : 0), px, py)));

        // hoops, which burn while the line goes through them
        hoops.forEach(([x, y], k) => {
          const through = path.miss[k] < ring - 0.5;
          glow[k] = clamp(glow[k] + (through ? dt * 7 : -dt * 7));
          const passed = fly_ >= 0 && fly_ > path.when[k];
          if (glow[k] > 0) plate.halo(x, y, (22 + (passed ? 12 : 0)) * plate.u, LAMPLIGHT, 0.6 * glow[k]);
          for (const [a, b] of plate.arc(ring + 1.2, 0, 1)) plate.dot(x + a, y + b, EDGE);
          // striped, as at the black hole, and all gold while it is passed
          for (const q of [ring, ring - 1 / plate.u]) {
            for (const [a, b] of plate.arc(q, 0, 1)) plate.dot(x + a, y + b, glow[k] > 0.5 ? CREAM : ((angle(a, b) * 12 + 12) % 1 < 0.6 ? HONEY : EDGE));
          }
        });
        ps.forEach(([x, y], k) => {
          if (click !== null) {
            // they stand right: gold around them, and a wave of it when they get there
            plate.halo(x, y, planets[k].size * (3.2 + 2 * smooth(0.8, 0, click)) * plate.u, GOLD, 0.45 + 0.5 * smooth(0.8, 0, click));
            for (const q of click < 0.8 ? [planets[k].size + 2, planets[k].size + 2 + click * 26] : [planets[k].size + 2]) for (const [a, b] of plate.arc(q, 0, 1)) plate.dot(x + a, y + b, HONEY);
          }
          plate.halo(x, y, planets[k].size * 2.1 * plate.u, k ? hex("#7fb0ff") : hex("#ff9a6a"), 0.3);
          plate.disc(x, y, planets[k].size * plate.u, orb(k ? "sea" : "rust", -0.5, -0.6, t * 0.03, 1));
        });

        // the dotted line, gold as far as it has passed a hoop
        const gap = Math.max(3, Math.round(4.2 / (speed * DT * plate.u) * 1.1));
        const drift = Math.floor(t * 14) % gap;
        for (let i = drift; i < path.way.length; i += gap) {
          if (i < fly_) continue;
          const [x, y] = path.way[i];
          const gold = hoops.some((_, k) => path.miss[k] < ring - 0.5 && i > path.when[k]);
          for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) plate.dot(x + a / plate.u, y + b / plate.u, gold ? (a * b ? HONEY : CREAM) : a * b ? BLUE : PALE);
        }
        if (path.crash !== null && fly_ < 0) {
          const [x, y] = path.way.at(-1) || from;
          for (let k = 0; k < 8; k++) plate.dot(...[0, 1].map((n) => [x, y][n] + polar(3 + ((t * 9) % 4), k / 8)[n]), ink("#ff8f6b"));
        }

        // the comet, and the arrow that aims it
        const gone = fly_ >= path.way.length;
        const here = fly_ < 0 ? from : path.way[Math.min(fly_, path.way.length - 1)];
        const back = fly_ < 2 ? polar(-1, aim) : (() => { const q = path.way[Math.min(path.way.length, fly_) - 2] || from; const d = near(q, here) || 1; return [(q[0] - here[0]) / d, (q[1] - here[1]) / d]; })();
        if (!gone) {
          plate.halo(...here, 20 * plate.u, STARLIGHT, 0.7);
          for (let k = 26; k > 0; k--) {
            const spread = Math.sin(k * 2.7 + t * 6) * k * 0.13;
            plate.dot(here[0] + back[0] * k - back[1] * spread, here[1] + back[1] * k + back[0] * spread, k < 9 ? CREAM : k < 17 ? PALE : ink("#5f86c8"));
          }
          plate.disc(...here, Math.max(2.4, 4 * plate.u), (i, j, d) => (d < 0.75 ? CREAM : PALE));
          if (fly_ < 0) {
            const soft = held === "aim" ? 1 : 0.3 + 0.6 * plate.breathe(t, 0.5);
            plate.arc(8.5, 0, 1).forEach(([a, b], k) => BAYER[(k * 5) & 63] < soft && plate.dot(here[0] + a, here[1] + b, HONEY));
            const [ax, ay] = polar(1, aim);
            for (let k = 11; k < 22; k += 1 / plate.u) plate.dot(here[0] + ax * k, here[1] + ay * k, HONEY);
            for (let k = 0; k < 5; k += 0.8) for (const s of [-1, 1]) plate.dot(here[0] + ax * (22 - k) - ay * k * 0.7 * s, here[1] + ay * (22 - k) + ax * k * 0.7 * s, HONEY);
          }
        }
      },
    };
  }

  // ---- 4. rays that take on colours, and jewels that want them --------------------
  const JEWEL = ["#f5d391", "#54e08a", "#a86cf0", "#fff6e0"].map(hex);
  // Each colour has a sign of its own: green a lozenge, violet a ring, and so white has both.
  const sign = (c, x, y, k) => (c & 1 && Math.abs(x) + Math.abs(y) < 2.9 * k) || (c & 2 && Math.abs(Math.hypot(x, y) - 4.4 * k) < 0.85 * k);
  function roseBoard(plate) {
    const { far, turn, data, base, u } = plate;
    const { bands, notches: N } = ROSE;
    const panes = ROSE.panes.map((row) => [...row].map((c) => ".gv".indexOf(c)));
    const goal = panes[0].map((_, i) => panes[0][i] | panes[1][i] | panes[2][i]);
    const rings = makeRings(plate, ROSE, (i, j) => (i === j ? 1 : 0));
    const air = plate.ring(0, 101).filter((i) => !bands.some(([a, b]) => far[i] >= a && far[i] < b));
    // for each pixel its sector, the first in the middle above, and how far it is from the middle of it
    const place = turn.map((a) => ((a - 0.75) * N + N * 2 + 0.5) % N);
    const aside = place.map((s, i) => (((s % 1) - 0.5) * far[i] * TAU) / N);
    const light = [0, 1, 2, 3].map(() => goal.map(() => 0)); // the colour of each ray after each ring, -1 for none
    const right = goal.map(() => 0);
    const lit = goal.map(() => 0); // the same, gliding
    const gold = [0, 0, 0]; // which rings stand right
    let first = true;
    let hold = 0;
    const pane = (k, s) => (((s - rings.off[k]) % N) + N) % N;
    const fits = () => right.reduce((n, v) => n + v, 0);
    const wrong = () => [0, 1, 2].filter((i) => Math.abs(rings.wrong(i)) > 0.3);

    plate.enamel(0.1);
    base.set(data);

    function trace() {
      goal.forEach((g, i) => {
        let c = 0;
        for (let k = 0; k < 3; k++) {
          const s = pane(k, i + 0.5);
          if (Math.abs((s % 1) - 0.5) > 0.42) c = -1; // the lead between two panes
          if (c >= 0) c |= panes[k][Math.floor(s)];
          light[k + 1][i] = c;
        }
        right[i] = c === g ? 1 : 0;
      });
    }
    trace();

    return {
      solved: false,
      again: () => rings.again(),
      press: (x, y) => rings.press(x, y),
      part: () => 0.3 * (3 - wrong().length) + (0.1 * fits()) / N,
      help(level) {
        const off = wrong();
        if (!level || !off.length) return "turn the rings so every jewel gets its colour";
        if (level === 1) return `look at the ${RING[off[0]]} ring: no green pane may face a violet jewel`;
        return rings.say(off[0]);
      },
      demo() {
        const off = wrong();
        return off.length ? rings.show(off[0], rings.wrong(off[0]) > 0 ? 0 : 0.5) : null;
      },
      draw(t, dt, p) {
        const calm = this.solved ? true : rings.move(p, dt);
        trace();
        const all = fits() === N;
        hold = all && !calm ? hold + dt : 0;
        if (!this.solved && all && (calm || hold > 0.5)) this.solved = true;
        gold.forEach((was, k) => {
          // a ring that comes to rest in its place clicks, and gets a golden rim
          const now = rings.held !== k && Math.abs(rings.wrong(k)) < 0.01;
          if (now && !was && !first) plate.sing(3 + 2 * gold.filter(Boolean).length);
          gold[k] = now ? Math.max(0.01, was - dt * 1.4) || 1 : 0;
          if (now && !was) gold[k] = first ? 0.01 : 1;
        });
        first = false;

        data.set(base);
        for (const i of air) {
          const r = far[i];
          const s = place[i] | 0;
          const k = bands.filter(([, b]) => r >= b).length;
          const c = light[k][s];
          const [x, y] = [i % plate.D, (i / plate.D) | 0];
          const edge = (0.5 - Math.abs((place[i] % 1) - 0.5)) * r * (TAU / N); // hundredths to the next sector
          if (k === 0) data[i] = RAYS[0](1.06 - r / 32, x, y);
          else if (k < 3) data[i] = c >= 0 && Math.abs(aside[i]) < 2.6 ? RAYS[c](c ? 0.84 : 0.5, x, y) : enamel(0.08, x, y);
          else if (edge < 1.6) data[i] = enamel(0.08, x, y);
          // What a jewel gets ends at a closed shutter in front of it. When that is what it wants, the
          // shutter opens and the ray goes on to the rim.
          else if (right[s]) data[i] = RAYS[c]((c === 3 ? 0.96 : 0.82) - (r - 76) * 0.012, x, y);
          else if (r < 82) data[i] = c < 0 ? EDGE : RAYS[c](c === 3 ? 0.84 : c ? 0.62 : 0.24, x, y);
          else data[i] = r > 84.4 ? enamel(0.2 - (r - 84) * 0.006, x, y) : r < 82.9 ? EDGE : metal(0.4, 0.42 + 0.25 * fans(turn[i], 0.13, 6), x, y);
        }
        bands.forEach(([a, b], k) => {
          const { cold, warm } = rings.shade[k];
          const glow = gold[k] ? 0.16 + 0.4 * gold[k] : 0;
          for (let n = 0; n < warm.length; n++) {
            const i = rings.list[k][n];
            const [x, y] = [i % plate.D, (i / plate.D) | 0];
            const e = (far[i] - a) / (b - a);
            const s = pane(k, place[i]);
            const over = (((s % 1) - 0.5) * far[i] * TAU) / N; // hundredths from the middle of the pane
            const side = (far[i] * Math.PI) / N - Math.abs(over); // and to the lead
            if (e < 0.12 || e > 0.88 || side < 1.1) {
              data[i] = e < 0.03 || e > 0.97 ? EDGE : metal(cold[n], warm[n] + 0.08 + glow, x, y);
              continue;
            }
            const c = panes[k][s | 0];
            const frame_ = e < 0.17 || e > 0.83 || side < 2;
            if (c) {
              // solid glass with its sign
              const mark = sign(c, over, far[i] - (a + b) / 2, 1);
              data[i] = frame_ ? EDGE : RAYS[c](mark ? 0.97 : 0.5 + (0.5 - e) * 0.16, x, y);
            } else {
              // nothing but air and the ray
              const ray = light[k][place[i] | 0];
              data[i] = ray >= 0 && Math.abs(aside[i]) < 1.5 ? RAYS[ray](ray ? 0.72 : 0.42, x, y) : enamel(frame_ ? 0.2 : 0.07, x, y);
            }
          }
        });
        if (!this.solved) rings.edges(t, p, gold);
        bulb(plate, 0, 0, 7.5 * u, 1, t);
        goal.forEach((g, i) => {
          const [x, y] = polar(92, i / N + 0.75);
          lit[i] = clamp(lit[i] + (right[i] ? dt * 7 : -dt * 7));
          const r = Math.max(5, 8.6 * u);
          if (lit[i] < 0.5) {
            // empty: a dark stone with an edge and, where there is room, a sign in the colour it wants
            plate.disc(x, y, r, (a, b, d, px, py) =>
              d > 0.94 ? EDGE : d > (r < 5.6 ? 0.5 : 0.76) || (r >= 5.6 && sign(g, a * 8.6, b * 8.6, 1)) ? RAYS[g]((g === 3 ? 0.84 : 0.64) - (a + b) * 0.08, px, py) : enamel(0.06 - (a + b) * 0.1, px, py)
            );
            return;
          }
          // lit: gold around it, cut like a stone with a flat table, and a glint
          plate.halo(x, y, r * 2.3, JEWEL[g], 0.55);
          plate.disc(x, y, r + 1.2, (a, b, d, px, py) => {
            if (d > 0.93) return EDGE;
            if (d > 0.74) return metal(0.3, 0.9 - b * 0.1, px, py);
            const table = Math.max(Math.abs(a), Math.abs(b), (Math.abs(a) + Math.abs(b)) * 0.72) < 0.4;
            return RAYS[g]((g === 3 ? 0.96 : 0.8) + (table ? 0.14 : (-a - b) * 0.16), px, py);
          });
          const glint = Math.round(r * (0.55 + 0.25 * Math.sin(t * 2 + i * 1.7)));
          for (let k = -glint; k <= glint; k++) for (const [a, b] of [[k, 0], [0, k]]) plate.dot(x + a / u, y + b / u, CREAM);
        });
      },
    };
  }

  // ---- 5. one line through all eleven lights ------------------------------------
  const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const cross = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
  const beside = (p, a, b) => { // how far p is from the line between a and b
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const k = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy));
    return Math.hypot(p[0] - a[0] - dx * k, p[1] - a[1] - dy * k);
  };
  const SHIVER = "if a light shivers, it has too few ways left";
  function skyBoard(plate) {
    const { far, turn, data, base } = plate;
    const at = CAT.at;
    const N = at.length;
    const ends = [0, N - 1];
    const walls = CAT.walls.map(([r, a, b]) => Array.from({ length: Math.ceil((b - a) / 3) + 1 }, (_, i) => polar(r, Math.min(b, a + i * 3) / 360)));
    // which two lights a straight line can join, with nothing in the way
    const open = at.map((a, i) =>
      at.map((b, j) => i !== j && at.every((q, k) => k === i || k === j || beside(q, a, b) >= 11) && !walls.some((w) => w.some((q) => beside(q, a, b) < 3.5)))
    );
    let line = [];
    let drag = false; // or where the hand was in the last picture
    let no = null; // { a, b, at, age } of a line that could not be drawn
    let cold = at.map(() => false); // lights that cannot be reached any more
    const pop = at.map(() => 9);
    let taught = null; // seconds since somebody first saw a light shiver
    let come = 0; // seconds since the lights left the rim

    const last = () => line.at(-1);
    const blocked = (way, i) => {
      // what keeps the line from going on to i: null, or where
      const [a, b] = [at[way.at(-1)], at[i]];
      for (let k = 1; k < way.length - 1; k++) {
        const [c, d] = [at[way[k - 1]], at[way[k]]];
        if (cross(a, b, c, d)) {
          const q = side(c, d, a) / (side(c, d, a) - side(c, d, b));
          return [lerp(a[0], b[0], q), lerp(a[1], b[1], q)];
        }
      }
      if (open[way.at(-1)][i]) return null;
      for (const w of walls) for (const q of w) if (beside(q, a, b) < 3.5) return q;
      return at.find((q, k) => k !== i && k !== way.at(-1) && beside(q, a, b) < 11) || b;
    };
    const goes = (way, i) => !way.includes(i) && (i !== ends.find((e) => e !== way[0]) || way.length === N - 1) && !blocked(way, i);
    function check() {
      // A light needs a way in and a way out, and the line has to get there at all. The last one only
      // needs a way in, and nothing can be reached through it.
      const free = (i, j) => open[i][j] && !line.some((_, k) => k > 0 && cross(at[i], at[j], at[line[k - 1]], at[line[k]]));
      const reached = line.length ? [last()] : [];
      for (const i of reached) {
        if (ends.includes(i) && i !== last()) continue;
        at.forEach((_, j) => !line.includes(j) && !reached.includes(j) && free(i, j) && reached.push(j));
      }
      cold = at.map((_, i) => {
        if (!line.length || line.includes(i)) return false;
        const ways = at.filter((_, j) => (j === last() || !line.includes(j)) && free(i, j)).length;
        return ways < (ends.includes(i) ? 1 : 2) || !reached.includes(i);
      });
    }
    const stuck = () => line.length > 0 && line.length < N && !at.some((_, i) => goes(line, i));
    function go(i) {
      if (!line.length) {
        if (!ends.includes(i)) return false;
        line = [i];
        pop[i] = 0;
        plate.sing(0);
        check();
        return true;
      }
      if (i === last()) return true;
      if (i === line.at(-2) || (line.length === 1 && ends.includes(i))) {
        if (line.length === 1) line = [i];
        else line.pop();
        pop[last()] = 0;
        check();
        return true;
      }
      if (line.includes(i)) return true;
      if (goes(line, i)) {
        line.push(i);
        pop[i] = 0;
        plate.sing(line.length - 1);
        check();
        return true;
      }
      if (!no || no.b !== i || no.age > 0.9) {
        no = { a: last(), b: i, at: blocked(line, i) || at[i], age: 0 };
        plate.tell("bad");
      }
      return true;
    }
    const pick = (x, y, r) => {
      let best = -1;
      at.forEach((q, i) => near(q, [x, y]) < r && (best < 0 || near(q, [x, y]) < near(at[best], [x, y])) && (best = i));
      return best;
    };
    function rest(way) {
      if (way.length === N) return [];
      for (let i = 0; i < N; i++) {
        if (!goes(way, i)) continue;
        const more = rest([...way, i]);
        if (more) return [i, ...more];
      }
      return null;
    }
    const next = once(() => line.join(), () => {
      for (let n = line.length; n > 0; n--) {
        const more = rest(line.slice(0, n));
        if (more) return { back: line.length - n, to: more[0] };
      }
      return { back: 0, to: 0 };
    });

    plate.enamel(0.2);
    for (const r of [32, 60, 74, 93]) plate.engrave(plate.arc(r, 0, 1), CUT);
    for (let i = 0; i < 12; i++) plate.engrave(plate.way(polar(32, i / 12), polar(93, i / 12)), ink("#15264a"));
    const r = random(23);
    for (let i = 0; i < 150; i++) plate.dot(...polar(Math.sqrt(r()) * 97, r()), ink(i % 6 ? "#24406c" : "#5d80b4"));
    // pieces of brass rings that no line can cross
    for (const [q, a, b] of CAT.walls) {
      const half = Math.max(2.6, 2.2 / plate.u);
      plate.each(plate.ring(q - half - 1, q + half + 1), (i, x, y) => {
        const d = wrap(turn[i] - (a + b) / 720) * 360;
        const long = ((Math.abs(d) - (b - a) / 2) / 360) * TAU * q; // hundredths past the end
        const off = Math.hypot(Math.max(0, long), far[i] - q);
        if (off > half + 0.9) return;
        const e = (far[i] - q) / half;
        data[i] = off > half - 0.3 ? EDGE : metal(0.3 + 0.3 * fans(turn[i], 0.84, 6), 0.52 - e * 0.16 + 0.3 * fans(turn[i], 0.1, 6) - (Math.abs(e) < 0.2 ? 0.16 : 0), x, y);
      });
    }
    base.set(data);

    return {
      solved: false,
      get line() { return line; },
      again() {
        line = [];
        drag = false;
        check();
      },
      press(x, y) {
        drag = [x, y];
        const i = pick(x, y, 17);
        if (i < 0) return;
        if (line.includes(i) && i !== last()) {
          // back to this light
          line.length = line.indexOf(i) + 1;
          pop[i] = 0;
          check();
        } else if (!go(i)) plate.tell("bad");
      },
      part: () => line.length / N,
      help(level) {
        if (level < 2) {
          if (stuck()) return "stuck. pull the line back, or press a light on it";
          if (taught !== null && taught < 7) return SHIVER;
          if (level === 0) return "one line through all eleven lights, never crossing itself";
          return line.length ? SHIVER : "begin at one of the two square lights";
        }
        if (!line.length) return "begin at one of the two square lights";
        const { back } = next();
        return back ? `no way through from here. draw back ${NUMBER[Math.min(6, back)]} ${back === 1 ? "light" : "lights"}` : "on to the light the hand shows";
      },
      demo() {
        if (!line.length) return [[...at[0], true], [...at[1], true]];
        const { back, to } = next();
        return (back ? line.slice(-back - 1).reverse() : [last(), to]).map((i) => [...at[i], true]);
      },
      draw(t, dt, p) {
        come += dt;
        if (taught !== null) taught += dt;
        else if (cold.some(Boolean)) taught = 0;
        if (!p?.down) drag = false;
        if (drag && !this.solved) {
          for (const q of plate.trail(drag, p)) {
            const i = pick(...q, TOUCH);
            if (i >= 0 && line.length < N) go(i);
          }
          drag = [p.x, p.y];
        }
        if (!this.solved && line.length === N) this.solved = true;
        data.set(base);
        const breathe = plate.breathe(t);
        // threads to every light the line could go to now
        if (line.length && !this.solved) {
          at.forEach((q, i) => {
            if (!goes(line, i)) return;
            plate.way(at[last()], q).forEach(([x, y], k) => (k + 400 - Math.floor(t * 8)) % 5 === 0 && plate.dot(x, y, ink(breathe > 0.5 ? "#7f9fe0" : "#5f7fc0")));
          });
        }
        const shut = !this.solved && stuck();
        for (let k = 1; k < line.length; k++) plate.glow(plate.way(at[line[k - 1]], at[line[k]]), PALE, STARLIGHT, 1.2);
        if (drag && p && line.length && !this.solved && near([p.x, p.y], at[last()]) > 5) {
          // the line follows the hand, as far as it may go
          const a = at[last()];
          const points = plate.way(a, [p.x, p.y]);
          const stop = points.findIndex((q) => far[clamp(Math.round(plate.B + q[1] * plate.u), 0, plate.D - 1) * plate.D + clamp(Math.round(plate.B + q[0] * plate.u), 0, plate.D - 1)] > 99 || walls.some((w) => w.some((z) => near(z, q) < 4)) || line.some((_, k) => k > 0 && k < line.length - 1 && cross(a, q, at[line[k - 1]], at[line[k]])));
          const free = stop < 0 ? points : points.slice(0, stop);
          plate.glow(free, PALE, STARLIGHT, 0.7);
          if (stop > 0) spark(points[stop], t);
        }
        if (no && (no.age += dt) < 0.9) {
          // a line that is not allowed, and what is in its way
          const k = no.age;
          if ((k * 8) % 2 < 1.4) plate.way(at[no.a], no.at).forEach(([x, y]) => plate.dot(x, y, RED));
          spark(no.at, t);
        }
        at.forEach(([x, y], i) => {
          const done = line.includes(i);
          pop[i] += dt;
          // they come in from the rim
          const k = smooth(0, 1, come / 0.9 - i * 0.04);
          const [ax, ay] = polar(104, i / 11 - 0.25);
          const shiver = cold[i] ? Math.sin(t * 34 + i) * 1.1 / plate.u : 0;
          star(plate, lerp(ax, x, k) + shiver, lerp(ay, y, k), i, {
            bright: done ? 1 : cold[i] ? 0.25 : 0.62,
            square: ends.includes(i),
            touch: line.length ? (goes(line, i) ? 0.4 + 0.5 * breathe : i === last() ? 1 : 0) : ends.includes(i) ? 0.4 + 0.6 * breathe : 0,
            pop: pop[i], cold: cold[i], stuck: shut && i === last() && t % 0.7 < 0.45,
          });
        });
      },
    };
    function spark([x, y], t) {
      for (let k = 0; k < 8; k++) {
        const [a, b] = polar(2 + ((t * 20 + k * 3) % 5), k / 8);
        plate.dot(x + a, y + b, ink(k % 2 ? "#ffb38a" : "#ff7a55"));
      }
      plate.dot(x, y, CREAM);
    }
  }

  // One of the eleven lights, in its own colour.
  function star(plate, x, y, i, { bright, square, touch = 0, pop = 9, cold = false, stuck = false }) {
    const rgb = cold ? hex("#56688f") : LIGHTS[i];
    const r = Math.max(3.4, 5 * plate.u) + (pop < 0.18 ? 1.4 : 0);
    plate.halo(x, y, r * (2.6 + 1.6 * smooth(0.5, 0, pop)), rgb, 0.25 + 0.65 * bright);
    const c = (k) => pack(mix(mix([10, 14, 34], rgb, clamp(k * 1.5)), [255, 255, 255], clamp(k * 1.7 - 1)));
    plate.disc(x, y, r, (a, b, d) => {
      if (d > 0.82) return EDGE;
      const facet = (-a - b) * 0.12;
      return c((bright > 0.9 ? 1.05 : 0.3 + bright * 0.35) + facet - d * (bright > 0.9 ? 0.5 : 0.1));
    });
    const e = (r + 2) / plate.u;
    if (square) {
      const q = e * 0.92;
      for (const [a, b] of [[[-q, -q], [q, -q]], [[q, -q], [q, q]], [[q, q], [-q, q]], [[-q, q], [-q, -q]]]) plate.way(a, b).forEach(([m, n], k) => plate.dot(x + m, y + n, BAYER[(k * 5) & 63] < touch ? HONEY : ink("#8f6c4c")));
    } else if (touch > 0) plate.arc(e, 0, 1).forEach(([a, b], k) => BAYER[(k * 5) & 63] < touch && plate.dot(x + a, y + b, stuck ? RED : HONEY));
  }

  // ---- the machine around the face -------------------------------------------
  // The hoops from the inside out: how steep they lie, how they are tilted (in turns), how fast
  // the planet on them goes, where it waits, what it is and how big.
  const HOOPS = [
    { lean: 0.3, tilt: -0.05, pace: 0.05, at: 0.94, kind: "cream", size: 5 },
    { lean: 0.22, tilt: -0.025, pace: 0.036, at: 0.47, kind: "sea", size: 7 },
    { lean: 0.36, tilt: -0.075, pace: 0.028, at: 0.57, kind: "rust", size: 5 },
    { lean: 0.27, tilt: -0.04, pace: 0.02, at: 0.985, kind: "bands", size: 11 },
    { lean: 0.33, tilt: -0.06, pace: 0.015, at: 0.52, kind: "leaf", size: 8, belt: true },
  ];

  function makeMachine(pic, { w, h, cx, cy, B, rim, low, upright }) {
    const { data } = pic;
    const R = B + rim; // to where the teeth begin
    const TEETH = Math.round((R * TAU) / 6.2);
    const s = R / 123; // everything is bigger in a big window
    const floor = h - (low ? 16 : upright ? 26 : 25);
    const r = random(4);
    const far = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) far[i] = Math.hypot((i % w) - cx, Math.floor(i / w) - cy);

    // ---- the sky ---------------------------------------------------------
    const sky = new Uint32Array(w * h);
    const plain = new Float32Array(w * h);
    const milk = new Float32Array(w * h);
    const hill = (x, k) => floor - (k ? 11 : 24) * (low ? 0.6 : 1) - fbm(x / (k ? 31 : 74) + k * 9, 3, 0, 3) * (k ? 9 : 20) - (k ? Math.abs(((x * 0.37 + fbm(x / 7) * 2) % 2) - 1) * 4 : 0);
    const hills = Array.from({ length: w }, (_, x) => [hill(x, 0), hill(x, 1)]);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (x & 1 || y & 1) { // every second pixel is enough, the pattern of the colours hides it
          const k = (y & ~1) * w + (x & ~1);
          [milk[i], plain[i]] = [milk[k], plain[k]];
          continue;
        }
        // the Milky Way, from the lower left to the upper right, with a dark rift in it
        const [dx, dy] = [(x - cx) / 100, (y - cy) / 100];
        const across = upright ? dx * 0.94 - dy * 0.34 : dx * 0.5 + dy * 0.87 + 0.15;
        const along = upright ? dy : dx;
        const cloud = fbm(dx * 1.9 + 4, dy * 1.9, 0, 4);
        const rift = smooth(0.24, 0, Math.abs(across + 0.05 + fbm(along * 1.4, 7, 0, 3) * 0.3)) * smooth(-0.35, 0.3, fbm(along * 2.3, 2, 0, 3));
        milk[i] = Math.exp(-((across / 0.52) ** 2)) * (0.72 + cloud * 0.9) * (1 - 0.62 * rift);
        plain[i] = 0.14 + 0.27 * (y / floor) ** 2.2 + fbm(dx, dy, 9, 2) * 0.03;
      }
    }
    const stars = Array.from({ length: Math.round((w * h) / 210) }, () => {
      const [x, y] = [Math.floor(r() * w), Math.floor(r() ** 1.15 * floor)];
      const i = y * w + x;
      const size = r() ** 5;
      return {
        i, x, y, size, beat: r() * TAU,
        // when it comes out: some are there from the start, those in the Milky Way last
        from: size > 0.5 ? r() * 2.5 : r() * 5.2 - 0.6 + clamp(milk[i]) * 0.8,
        c: ["#8fb0ff", "#c9dcff", "#ffffff", "#ffe2b0", "#ffbf8f"][Math.floor(r() * 5)],
      };
    }).filter((q) => q.y < hills[q.x][0] - 2).map((q) => ({ ...q, full: ink(q.c), half: pack(mix(hex(q.c), [18, 34, 72], 0.5)), dim: pack(mix(hex(q.c), [14, 26, 60], 0.74)) }));
    const TREES = ink("#050812");
    let shown = -1; // how much of the sky is out
    let sweep = 0; // rows are painted again a few at a time
    function paintRow(y, level) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (y >= hills[x][1]) sky[i] = TREES;
        else if (y >= hills[x][0]) sky[i] = night(0.13 + (y - hills[x][0]) * 0.004, x, y);
        else sky[i] = night(plain[i] + milk[i] * (0.05 + 0.088 * level) + (level > 4.2 ? 0.02 : 0), x, y);
      }
    }

    // ---- the window we look out of, and who sits on its sill -----------------
    const front = []; // [pixel, cold, warm]
    const wall = low ? 7 : upright ? 5 : 13;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const grain = fbm(x / 40, y / 3, 1, 2) * 0.1;
        const post = Math.min(x, w - 1 - x);
        const slant = wall + Math.round((y / h) * (upright ? 0 : 7));
        const light = 1 - far[i] / (R * 2.4);
        if (y >= floor) {
          const top = y - floor < (low ? 4 : 7); // the sill, lit from above, and its dark front
          const edge = y === floor || y - floor === (low ? 4 : 7);
          front.push([i, edge ? 0.42 : top ? 0.26 + grain : 0.09 + grain * 0.5, top ? clamp(light * 1.3) * 0.85 + grain : light * 0.3 + grain]);
        } else if (post < slant) {
          front.push([i, post === slant - 1 ? 0.34 : 0.08 + grain, post > slant - 4 ? light * 0.9 : light * 0.25 + grain]);
        }
      }
    }
    // The cat of the attic, seen from behind, in the pose it will have in the sky.
    const catSize = (low ? 0.17 : upright ? 0.24 : 0.27) * (upright || low ? 1 : Math.min(1.1, h / 300));
    const cat = { x: Math.round(upright ? 26 : Math.max(44, cx - R * 1.5)), y: floor + (low ? 2 : 4) };
    const body = catShape();
    for (let y = -100; y < 100 * catSize; y++) {
      for (let x = -40; x < 40; x++) {
        const at = [x / catSize, y / catSize + 86];
        if (!body(at[0], at[1])) continue;
        const [px, py] = [cat.x + x, cat.y + y];
        if (px < 0 || py < 0 || px >= w || py >= h) continue;
        const edge = !body(at[0] + 1.3 / catSize, at[1] - 0.8 / catSize); // light falls on it from the machine
        front.push([py * w + px, edge ? 0.5 : 0.05, edge ? 0.95 : 0.1 + (Math.sin(at[1] * 0.3 + at[0] * 0.05) > 0.6 ? 0.08 : 0)]);
      }
    }
    const frontInk = new Uint32Array(front.length);
    let frontLight = -1;

    // ---- brass: the rim with its lamps, its teeth, the wheels and the stand -------
    const lamps = LIGHTS.map((_, i) => polar(B + rim * 0.5, i / 11 - 0.25).map((v, k) => Math.round(v + (k ? cy : cx))));
    const ring = [];
    const teeth = [];
    for (let y = Math.max(0, Math.floor(cy - R - 5)); y < Math.min(h, cy + R + 6); y++) {
      for (let x = Math.max(0, Math.floor(cx - R - 5)); x < Math.min(w, cx + R + 6); x++) {
        const i = y * w + x;
        const d = far[i];
        const a = angle(x - cx, y - cy);
        if (d >= B - 1 && d < R) {
          const e = (d - B) / rim; // 0 at the face, 1 at the teeth
          const bead = e < 0.16 || e > 0.86;
          const tick = Math.abs(wrap(a * 132)) / 132 * TAU * d < 0.55 && e > 0.66 && e < 0.86;
          let k = 0;
          lamps.forEach((l, j) => Math.hypot(l[0] - x, l[1] - y) < Math.hypot(lamps[k][0] - x, lamps[k][1] - y) && (k = j));
          const gap = Math.hypot(lamps[k][0] - x, lamps[k][1] - y);
          const dark = d < B || Math.abs(e - 0.17) < 0.04 || Math.abs(e - 0.86) < 0.035;
          ring.push({
            i, x, y, k, dark,
            cold: 0.13 + 0.4 * fans(a, 0.84, 7) + (bead ? 0.14 : 0.12 * Math.sin(e * Math.PI) ** 2) - (tick ? 0.12 : 0) + (y < cy ? 0.05 : 0),
            warm: 0.12 + 0.32 * fans(a, 0.11, 7) + (bead ? 0.13 : 0.16 * smooth(0.5, 0.05, Math.abs(e - 0.42))) - (tick ? 0.16 : 0),
            lamp: 0.6 / (1 + (gap / (rim * 0.5)) ** 2),
          });
        } else if (d >= R && d < R + 4) teeth.push({ i, x, y, a, d: d - R, cold: 0.16 + 0.3 * fans(a, 0.84, 7), warm: 0.12 + 0.3 * fans(a, 0.11, 7) });
      }
    }
    const ringInk = new Uint32Array(ring.length);
    const wheel = (a, size, ratio) => {
      const gr = Math.round(size * s);
      const [x, y] = polar(R + gr + 2, a);
      return makeWheel(Math.round(cx + x), Math.round(cy + y), gr, Math.round((gr * TAU) / 6.2), a, ratio);
    };
    const wheels = (upright ? [[0.14, 27], [0.355, 19], [-0.13, 15]] : [[0.088, 30], [0.425, 22], [-0.085, 15]]).map(([a, size]) => wheel(a, size));
    function makeWheel(x0, y0, size, count, a0) {
      const cells = [];
      for (let y = -size - 3; y <= size + 3; y++) {
        for (let x = -size - 3; x <= size + 3; x++) {
          const d = Math.hypot(x, y);
          const [px, py] = [x0 + x, y0 + y];
          if (d > size + 2.6 || px < 0 || py < 0 || px >= w || py >= h) continue;
          const a = angle(x, y);
          const e = d / size;
          cells.push({ i: py * w + px, x: px, y: py, a, d, e, cold: 0.12 + 0.34 * fans(a, 0.84, 5), warm: 0.1 + 0.4 * fans(a, 0.11, 5) });
        }
      }
      const spokes = size > 18 ? 5 : 4;
      return (at, power) => {
        // the teeth of both wheels meet where they touch
        const spin = (-at * TEETH) / count + a0 + 0.5 + 0.5 / count + (a0 * TEETH) / count;
        for (const c of cells) {
          const a = c.a - spin;
          const tooth = Math.abs(wrap(a * count)) < 0.27;
          if (c.d > size - 0.5 && !tooth) continue;
          const arm = (Math.abs(wrap(a * spokes)) / spokes) * TAU * c.d;
          const solid = c.e > 0.72 || c.e < 0.26 || arm < 2.1 * s;
          if (!solid) continue;
          const edge = c.d > size + 1.6 || (c.e > 0.72 && c.e < 0.76) || (c.e < 0.26 && c.e > 0.21) || c.e < 0.07;
          data[c.i] = edge ? EDGE : metal(c.cold + (c.e > 0.9 ? 0.1 : 0), c.warm * (0.35 + power * 0.9) + power * 0.16 + (arm < 0.8 && c.e < 0.72 ? 0.08 : 0), c.x, c.y);
        }
      };
    }
    function drawStand(power) {
      const put = (x, y, e, v = 0) => {
        if (x < 0 || x >= w || y < 0 || y >= floor + 4) return;
        const k = Math.abs(e);
        pic.set(x, y, k > 0.96 ? EDGE : metal(0.2 + 0.4 * smooth(0.3, 0, Math.abs(e - 0.45)), (0.14 + 0.5 * smooth(0.5, 0, Math.abs(e + 0.3)) + v) * (0.45 + power * 0.75), x, y));
      };
      const top = Math.floor(cy + R + 2);
      const tall = Math.max(4, floor + 3 - top);
      for (let y = 0; y <= tall; y++) {
        const k = y / tall;
        // a turned column: a collar, a waist, a foot
        const wide = s * (upright ? 7 + 9 * smooth(0.1, 0, k) + 5 * Math.exp(-(((k - 0.35) * 14) ** 2)) + 26 * smooth(0.72, 1, k) ** 2 : 20 + 26 * k * k);
        for (let x = -Math.ceil(wide); x <= wide; x++) put(cx + x, top + y, x / wide, Math.abs(k - 0.35) < 0.02 ? 0.2 : 0);
      }
    }

    // ---- the hoops ---------------------------------------------------------
    const inner = R * 1.17;
    const outer = upright ? h * 0.47 : Math.min(w * 0.53, R * 2.05);
    const hoops = HOOPS.map((o, n) => ({ ...o, a: lerp(inner, outer, n / 4), turn: o.at, speed: 0, sway: 0 }));
    const place = (o, a) => {
      const lean = clamp(o.lean + 0.07 * Math.sin(o.sway), 0.05, 0.6);
      const tilt = (upright ? 0.235 + o.tilt * 1.4 : o.tilt + 0.012 * Math.sin(o.sway * 0.7)) * TAU;
      const [x, y] = [o.a * Math.cos(a * TAU), o.a * lean * Math.sin(a * TAU)];
      return [cx + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt), lean, tilt];
    };
    function drawHoop(o, power, shut, over) {
      const n = Math.ceil(o.a * 6.3);
      const thick = s > 0.85 ? 1 : 0.5;
      const [, , lean, tilt] = place(o, 0);
      const [ct, st] = [Math.cos(tilt), Math.sin(tilt)];
      for (let k = 0; k < n; k++) {
        const a = k / n;
        const c = Math.cos(a * TAU);
        const near_ = Math.sin(a * TAU); // 1 nearest to us, -1 farthest away
        if (over && (near_ < 0 || Math.abs(c) < 1 - over)) continue;
        const x = cx + o.a * (c * ct - near_ * lean * st);
        const y = cy + o.a * (c * st + near_ * lean * ct);
        const away = Math.hypot(x - cx, y - cy);
        if (over ? away > R + 4 : away < B - 3 && shut) continue;
        // across the band
        const d = Math.hypot(lean * c, near_) || 1;
        const nx = (lean * c * ct - near_ * st) / d;
        const ny = (lean * c * st + near_ * ct) / d;
        const glint = (0.5 + 0.5 * Math.cos((a * 3 - o.sway * 0.13 - 0.1) * TAU)) ** 6;
        const mark = k % Math.ceil(n / 72) === 0;
        for (let q = -thick - 1; q <= thick + 1; q++) {
          const [px, py] = [Math.round(x + nx * q), Math.round(y + ny * q)];
          if (px < 0 || py < 0 || px >= w || py >= floor) continue;
          const i = py * w + px;
          if (Math.abs(q) > thick) {
            if (near_ > -0.2) data[i] = EDGE;
            continue;
          }
          const depth = 0.75 + 0.25 * near_;
          data[i] = metal((0.17 + 0.42 * glint + (q < 0 ? 0.08 : 0)) * depth, (0.15 + power * (0.34 - q * 0.1 + 0.4 * glint) - (mark ? 0.14 : 0)) * depth, px, py);
        }
      }
    }
    function drawPlanet(o, power, over) {
      const near_ = Math.sin(o.turn * TAU);
      const [x, y] = place(o, o.turn).map(Math.round);
      const size = o.size * s * (1 + 0.12 * near_);
      if (over && (near_ < 0 || Math.hypot(x - cx, y - cy) > R + size)) return;
      const d = Math.hypot(x - cx, y - cy) || 1;
      const paint = orb(o.kind, ((cx - x) / d) * 0.8, ((cy - y) / d) * 0.8, o.turn * 9, 0.42 + power * 0.62);
      const belt = (front_) => {
        if (!o.belt) return;
        for (let k = 0; k < 90; k++) {
          const a = (k / 90) * TAU;
          if (Math.sin(a) > 0 !== front_) continue;
          for (const q of [1.5, 1.75, 2]) pic.set(x + Math.cos(a) * size * q - Math.sin(a) * size * 0.16 * q, y + Math.sin(a) * size * 0.42 * q - Math.cos(a) * size * 0.5 * q, metal(0.3, 0.2 + power * 0.5 + (q > 1.9 ? 0.1 : 0), x + k, y));
        }
      };
      belt(false);
      const n = Math.ceil(size);
      for (let j = -n; j <= n; j++) {
        for (let i = -n; i <= n; i++) {
          const e = Math.hypot(i, j) / (size + 0.3);
          if (e <= 1 && y + j < floor) pic.set(x + i, y + j, paint(i / size, j / size, e, x + i, y + j));
        }
      }
      belt(true);
    }

    return {
      R, lamps, hoops, sky, far, floor, cat, stars, place,
      // Puts the night behind everything. `level` is how many rounds are solved, in between too.
      back(t, level, power, shut) { // shut: nothing can be seen through the face
        if (shown < 0) {
          for (let y = 0; y < h; y++) paintRow(y, level);
          shown = level;
        } else if (Math.abs(level - shown) > 0.02 || sweep) {
          for (let y = sweep; y < h; y += 12) paintRow(y, level);
          sweep = (sweep + 5) % 12;
          if (!sweep) shown = level;
        }
        data.set(sky);
        for (const q of stars) {
          const on = level - q.from;
          if (on < 0) continue;
          const beat = Math.sin(t * (0.6 + q.size) + q.beat);
          data[q.i] = on < 0.25 || beat < -0.82 ? q.dim : q.size > 0.1 || on > 2.5 ? q.full : q.half;
          if (q.size > 0.45 && on > 0.3 && q.x > 0 && q.x < w - 1 && q.y > 0) {
            for (const d of [-1, 1, -w, w]) data[q.i + d] = beat > 0.2 ? q.half : q.dim;
            if (q.size > 0.8 && beat > 0.5) for (const d of [-2, 2, -2 * w, 2 * w]) if (data[q.i + d]) data[q.i + d] = q.dim;
          }
        }
        hoops.forEach((o, n) => drawHoop(o, power[n], shut));
        hoops.forEach((o, n) => drawPlanet(o, power[n]));
      },
      // The brass in front of it. `at` is how far the big wheel has turned, `burn` how brightly each lamp burns.
      brass(at, power, burn, fresh, glowing) {
        drawStand(power);
        for (const turnWheel of wheels) turnWheel(at, power);
        if (fresh) {
          ring.forEach((c, k) => {
            ringInk[k] = c.dark ? EDGE : metal(c.cold, Math.min(0.97, c.warm * (0.6 + power * 0.72) + c.lamp * burn[c.k] * (1 - c.warm * 0.6) + glowing * 0.1), c.x, c.y);
          });
        }
        ring.forEach((c, k) => (data[c.i] = ringInk[k]));
        for (const c of teeth) {
          const tooth = Math.abs(wrap((c.a - at) * TEETH)) < 0.27;
          if (c.d > 1 && !tooth) continue;
          data[c.i] = c.d > 3.2 ? EDGE : metal(c.cold, c.warm * (0.6 + power), c.x, c.y);
        }
      },
      lampsOn(burn, away, t) {
        lamps.forEach(([x, y], i) => {
          const r = Math.max(2.6, 3.6 * s);
          const n = Math.ceil(r + 1);
          const k = burn[i];
          for (let b = -n; b <= n; b++) {
            for (let a = -n; a <= n; a++) {
              const d = Math.hypot(a, b) / (r + 1.3);
              if (d > 1) continue;
              const v = away ? 0.1 : 0.34 - (a + b) * 0.06 + k * (0.92 - d * 0.95);
              pic.set(x + a, y + b, d > 0.8 && k < 0.5 ? EDGE : pack(mix(mix([10, 14, 34], LIGHTS[i], clamp(v * 1.5)), [255, 250, 232], clamp(v * 1.9 - 1))));
            }
          }
          const reach = 17 * s;
          if (k > 0.02) glow(x, y, reach * (1 + 0.04 * Math.sin(t * 2 + i)), LIGHTS[i], 0.6 * k);
        });
      },
      sill(power) {
        if (Math.abs(power - frontLight) > 0.015) {
          frontLight = power;
          front.forEach(([i, cold, warm], k) => {
            const [x, y] = [i % w, (i / w) | 0];
            const lit = warm * (0.18 + power * 0.8);
            frontInk[k] = lit + (BAYER[(y & 7) * 8 + (x & 7)] - 0.5) * 0.1 > cold * 0.7 ? wood(lit, x, y) : steel(cold * 0.8, x, y);
          });
        }
        for (let k = 0; k < front.length; k++) data[front[k][0]] = frontInk[k];
      },
      over(power, k) { // what passes in front of the open face
        hoops.forEach((o, n) => drawHoop(o, power[n], false, k));
        if (k > 0.9) hoops.forEach((o, n) => drawPlanet(o, power[n], true));
      },
      glow,
      turn(dt, level) {
        hoops.forEach((o, n) => {
          o.speed += (clamp(level - n) - o.speed) * (1 - Math.exp(-dt * 0.9));
          o.turn = (o.turn + o.pace * o.speed * dt) % 1;
          o.sway += dt * 0.28 * o.speed;
        });
      },
    };
    function glow(x, y, size, rgb, k) {
      const n = Math.ceil(size);
      [x, y] = [Math.round(x), Math.round(y)];
      for (let b = Math.max(-n, -y); b <= n && y + b < h; b++) {
        for (let a = Math.max(-n, -x); a <= n && x + a < w; a++) {
          const d = Math.hypot(a, b) / size;
          if (d < 1) shine(data, (y + b) * w + x + a, rgb, k * (1 - d) ** 2, x + a, y + b);
        }
      }
    }
  }

  // Whether a spot is in the cat, in the measure of the fifth board.
  function catShape() {
    const q = CAT.at;
    const [tip, tail, rump, , , , , , , , paw] = q;
    const body = [q[5], q[6], q[7], [50, -46], q[8], [34, -6], q[9], [34, 34], [44, 68], paw, [30, 82], [-20, 84], [-36, 70], [-44, 48], q[3], [-32, 4], q[4], [-26, -34]];
    const middle = (k) => { // of the tail, from the rump to its tip
      const [a, b, c] = [rump, [tail[0] - 18, tail[1] + 24], tip];
      return [0, 1].map((n) => (1 - k) ** 2 * a[n] + 2 * k * (1 - k) * b[n] + k * k * c[n]);
    };
    const bones = Array.from({ length: 21 }, (_, i) => middle(i / 20));
    return (x, y) => {
      let inside = false;
      for (let i = 0, j = body.length - 1; i < body.length; j = i++) {
        const [[ax, ay], [bx, by]] = [body[i], body[j]];
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      }
      return inside || bones.some(([a, b], i) => Math.hypot(x - a, y - b) < 9 - i * 0.15);
    };
  }

  MOTES.add({
    id: "night",
    title: "the clear night",
    glow: "#9db8ff",
    open(canvas, { w, h, reduced, done = false, from = 0, safe = { top: 17, bottom: 38 }, sing = () => {}, tell = () => {}, found = () => {} }) {
      const pic = screen(canvas);
      const upright = h > w;
      const low = h < 230;
      const rim = low || upright ? 11 : 15;
      const room = h - safe.top - safe.bottom;
      const B = Math.floor(Math.min(room / 2 - 2, upright ? w / 2 - rim - 4 : h * 0.385));
      const cx = Math.round(w / 2);
      const cy = Math.round(safe.top + room / 2);
      const machine = makeMachine(pic, { w, h, cx, cy, B, rim, low, upright });
      const { R } = machine;
      const plate = makePlate(B, { sing, tell });
      const BOARDS = [lockBoard, webBoard, yearBoard, roseBoard, skyBoard];
      const OF = BOARDS.length;

      let round = done ? OF : clamp(from, 0, OF - 1);
      const begin = () => {
        const b = BOARDS[round](plate);
        return [b, b.part()];
      };
      let [board, empty] = done ? [null, 0] : begin(); // empty: the part of it that is right from the start
      let cheer = null; // seconds since a board was solved
      let flip = null; // from 0 to 1 while the face turns over
      let end = done ? 99 : null; // seconds since the last one was solved
      let told = done;
      let level = round; // how much of the machine runs, and glides after the rounds
      let wheel = 0;
      let wheelSpeed = 0;
      let wasPower = -1;
      const power = HOOPS.map((_, n) => (round > n ? 1 : 0));
      const burn = LIGHTS.map((_, i) => (ORDER.indexOf(i) < BURN[round] ? 1 : 0));
      const night_ = makeFigure(pic, { cx, cy, B });

      const local = (x, y) => [((x - cx) / B) * 100, ((y - cy) / B) * 100];
      const quiet = () => cheer === null && flip === null && end === null;
      const abroad = () => round === OF - 1 && (flip === null || flip > 0.5) && end === null; // the lights are on the board

      // Puts the face into the machine, as narrow as a turning coin is, and only outside `hole`.
      function drawFace(wide, hole) {
        const { D, data } = plate;
        for (let y = 0; y < D; y++) {
          const Y = cy - B + y;
          if (Y < 0 || Y >= h) continue;
          const half = Math.sqrt(Math.max(0, (B + 0.4) ** 2 - (y - B) ** 2));
          const n = Math.floor(half * wide);
          for (let x = -n; x <= n; x++) {
            const i = Y * w + cx + x;
            if (hole && hole(x, y - B)) continue;
            const c = data[y * D + B + (wide > 0.995 ? x : Math.round(x / wide))];
            if (c) pic.data[i] = c;
          }
          if (wide < 0.995) {
            // the edge of the coin
            const thick = Math.ceil(4 * Math.sqrt(1 - wide * wide));
            for (let x = 0; x < thick; x++) if (half > 2) pic.set(cx + n + x, Y, metal(0.5, 0.7 - Math.abs(y - B) / B * 0.4, n + x, Y));
          }
        }
      }

      function frame(t, dt, pointer) {
        const p = pointer && { ...pointer, x: local(pointer.x, pointer.y)[0], y: local(pointer.x, pointer.y)[1] };
        const was = board?.solved;
        if (board && end === null && flip === null) {
          board.draw(t, dt, quiet() ? p : null);
          if (board.solved && !was) {
            cheer = 0;
            round++;
            if (round === OF) end = 0;
          }
        }
        if (cheer !== null && end === null && (cheer += dt) > CHEER) {
          cheer = null;
          flip = 0;
        }
        if (flip !== null) {
          const before = flip;
          flip += dt / FLIP;
          if (before < 0.5 && flip >= 0.5) [board, empty] = begin();
          if (flip >= 0.5) board.draw(t, dt, null);
          if (flip >= 1) flip = null;
        }
        if (end !== null) end += dt;

        // the machine wakes up
        const goal = end !== null ? smooth(END.run - 0.4, END.run + 1.4, end) + OF - 1 : round;
        level += (goal - level) * (1 - Math.exp(-dt * 1.6));
        if (done) level = OF;
        power.forEach((v, n) => (power[n] = v + (clamp(level - n) - v) * (1 - Math.exp(-dt * 3))));
        machine.turn(reduced ? dt * 0.4 : dt, level);
        wheelSpeed += ((level < 0.05 ? 0 : 0.003 + level * 0.0026) + (cheer !== null ? 0.03 : 0) - wheelSpeed) * (1 - Math.exp(-dt * 2));
        wheel += wheelSpeed * dt;
        LIGHTS.forEach((_, i) => {
          const n = ORDER.indexOf(i);
          let on = n < BURN[Math.min(round, OF - 1)] ? 1 : 0;
          if (cheer !== null) on = n < BURN[round - 1] + Math.floor(cheer / 0.35) ? on : 0; // one after the other
          if (abroad()) on = 0;
          if (end !== null) on = end > END.lamps + i * 0.11 ? 1 : 0;
          burn[i] += (on - burn[i]) * (1 - Math.exp(-dt * 7));
        });
        const light = clamp(level / OF);
        const sum = burn.reduce((a, b) => a + b, 0) / 11;
        const glowing = light * 7 + sum * 11;
        const fresh = Math.abs(glowing - wasPower) > 0.03;
        if (fresh) wasPower = glowing;

        const open = end === null ? 0 : smooth(END.open, END.open + 1.9, end);
        machine.back(t, level, power, flip === null && open === 0);
        machine.brass(wheel, light, burn, fresh, cheer !== null ? 1 : 0);
        if (open < 1) {
          // an iris of eleven blades
          const spin = open * 0.35;
          const iris = open > 0 && ((x, y) => {
            const a = angle(x, y) + spin;
            const k = Math.cos((Math.abs(wrap(a * 11)) / 11) * TAU);
            return Math.hypot(x, y) * k < open * (B + 4);
          });
          drawFace(flip === null ? 1 : Math.abs(Math.cos(flip * Math.PI)), iris);
        }
        if (cheer !== null || (end !== null && end < 2)) cheerUp(t, cheer ?? end);
        if (open > 0.5) machine.over(power, (open - 0.5) * 2);
        if (end !== null) night_.draw(t, end, board?.line);
        machine.lampsOn(burn, abroad(), t);
        machine.sill(clamp(0.12 + light * 0.75 + sum * 0.2));
        if (end !== null && !told && end > END.found) {
          told = true;
          found(...night_.heart());
        }
        pic.show();
      }

      // A wave of light runs out over the brass, and after the first board the ray goes out into the night.
      function cheerUp(t, k) {
        const r = B + 2 + k * 90;
        const n = Math.ceil(r * 5);
        for (let i = 0; i < n; i++) {
          const [x, y] = polar(r, i / n);
          const [px, py] = [Math.round(cx + x), Math.round(cy + y)];
          if (px >= 0 && py >= 0 && px < w && py < h) shine(pic.data, py * w + px, LAMPLIGHT, 0.9 * (1 - k / 1.4), px, py);
        }
        if (round !== 1) return;
        const on = smooth(0, 0.15, k) * smooth(CHEER, CHEER - 0.4, k);
        const long = Math.hypot(w, h);
        for (let d = R; d < long; d += 1) {
          const wide = 5 + (d - R) * 0.09;
          for (let q = -wide; q <= wide; q++) {
            const [a, b] = [Math.cos(LOCK.lens * TAU), Math.sin(LOCK.lens * TAU)];
            const [x, y] = [Math.round(cx + a * d - b * q), Math.round(cy + b * d + a * q)];
            if (x < 0 || y < 0 || x >= w || y >= h) continue;
            shine(pic.data, y * w + x, LAMPLIGHT, 0.34 * on * (1 - Math.abs(q) / wide) * clamp(1.3 - d / long), x, y);
          }
        }
      }

      return {
        frame,
        press(x, y) {
          if (quiet()) board.press(...local(x, y));
        },
        // A board that is won stays full until the next one lies there.
        goal() {
          if (round === OF) return { round, of: OF, part: 1 };
          if (!quiet()) return { round: round - 1, of: OF, part: 1 };
          return { round, of: OF, part: board.won ? 1 : clamp((board.part() - empty) / (1 - empty), 0, 0.97) };
        },
        help: (n) => (quiet() && !board.won ? board.help(n) : ""),
        demo(n) {
          const way = quiet() && !board.won ? board.demo(n) : null;
          return way && way.map(([x, y, down]) => [cx + (x * B) / 100, cy + (y * B) / 100, down]);
        },
        again() {
          if (quiet() && !board.won) board.again();
        },
      };
    },
  });

  // ---- what comes of the line: the cat of the attic, in the sky ---------------------
  function makeFigure(pic, { cx, cy, B }) {
    const body = catShape();
    const r = random(77);
    const dust = [];
    while (dust.length < 1500) {
      const [x, y] = [r() * 200 - 100, r() * 200 - 100];
      if (!body(x, y)) continue;
      // thicker along its edge, so that the shape can be seen
      const edge = [[6, 0], [-6, 0], [0, 6], [0, -6]].some(([a, b]) => !body(x + a, y + b));
      if (edge || r() < 0.34) dust.push([x, y, r(), x < -44 && y < 76]);
    }
    const eyes = [[2, -33], [27, -37]];
    const order = CAT.at.map((_, i) => i);
    let size = 1;
    let [ox, oy] = [0, 0];
    const at = ([x, y]) => [cx + ox + (x * size * B) / 100, cy + oy + (y * size * B) / 100];
    return {
      heart: () => at([6, 30]),
      draw(t, end) {
        // it goes out into the sky: smaller, and never quite still
        const k = smooth(END.leave, END.far, end);
        size = lerp(1, 0.74, k);
        ox = 0;
        oy = lerp(0, -B * 0.09, k) + Math.sin(t * 0.5) * 1.2 * k;
        // now and then the tail moves
        const flick = k * (Math.sin(t * 0.9) * 2.5 + 11 * Math.sin(t * 5) * smooth(0.965, 1, Math.sin(t * 0.55 + 0.9)));
        const move = ([x, y], tail) => {
          if (!tail) return [x, y];
          const far = smooth(76, 8, y);
          return [x + flick * far, y + Math.abs(flick) * 0.2 * far];
        };
        const points = order.map((i) => at(move(CAT.at[i], i < 2)));
        const fill = smooth(1.2, 4, end);
        for (const [x, y, q, tail] of dust) {
          if (q > fill) continue;
          const [a, b] = at(move([x, y], tail));
          pic.set(Math.round(a), Math.round(b), q < 0.1 + 0.05 * Math.sin(t + x) ? PALE : FAR[Math.floor(q * 3.99)]);
        }
        const draw = (a, b, part, core, k2) => {
          const n = Math.ceil(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])));
          for (let i = 0; i <= n * part; i++) {
            const [x, y] = [Math.round(lerp(a[0], b[0], i / n)), Math.round(lerp(a[1], b[1], i / n))];
            if (k2 > 0) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (x + dx >= 0 && x + dx < pic.w && y + dy >= 0 && y + dy < pic.h) shine(pic.data, (y + dy) * pic.w + x + dx, STARLIGHT, k2, x + dx, y + dy);
            pic.set(x, y, core);
          }
        };
        const flash = smooth(1.6, 0.2, end);
        for (let i = 1; i < points.length; i++) draw(points[i - 1], points[i], 1, end < 1.2 ? CREAM : PALE, 0.35 + flash * 0.6);
        // its paws: the way back to where the body began
        draw(points[10], points[2], smooth(1, 2.2, end), PALE, 0.3);
        points.forEach(([x, y], i) => {
          const beat = 0.5 + 0.5 * Math.sin(t * 1.7 + i * 2);
          glowStar(pic, x, y, LIGHTS[i], lerp(9, 7, k) * (B / 104) * (1 + 0.15 * beat + flash * 0.9), beat);
        });
        // it looks at us, and blinks
        const open = smooth(4.4, 5, end);
        const blink = Math.sin(t * 0.8) > 0.985;
        if (open > 0.5) {
          for (const e of eyes) {
            const [x, y] = at(e).map(Math.round);
            const wide = B > 60 ? 2 : 1;
            for (let dy = -wide; dy <= wide; dy++) {
              for (let dx = -wide; dx <= wide; dx++) {
                if (Math.abs(dx) + Math.abs(dy) > wide || (blink && dy)) continue;
                pic.set(x + dx, y + dy, dx || blink ? HONEY : EDGE);
              }
            }
          }
        }
      },
    };
  }
  const FAR = ["#6f8fd0", "#4d6cae", "#3a5590", "#2c4478"].map(ink);
  function glowStar(pic, x, y, rgb, size, beat) {
    [x, y] = [Math.round(x), Math.round(y)];
    const n = Math.ceil(size);
    for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        const d = Math.hypot(i, j) / size;
        if (d < 1 && x + i >= 0 && y + j >= 0 && x + i < pic.w && y + j < pic.h) shine(pic.data, (y + j) * pic.w + x + i, rgb, 0.8 * (1 - d) ** 2, x + i, y + j);
      }
    }
    const long = Math.round(size * (0.35 + 0.15 * beat));
    const c = pack(mix(rgb, [255, 255, 255], 0.5));
    for (let k = 1; k <= long; k++) for (const [a, b] of [[k, 0], [-k, 0], [0, k], [0, -k]]) pic.set(x + a, y + b, c);
    for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) pic.set(x + a, y + b, CREAM);
  }
})();
