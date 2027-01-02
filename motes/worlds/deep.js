// The deep sea, where everything makes its own light. A big jellyfish hangs over the bones of a
// whale and sends out one thin ray. Creatures of glass pass it on in the direction they face: turn
// them until it reaches the great closed eye in the dark.
//
// Everything is drawn pixel by pixel. The sea floor is painted once, together with the way each
// pixel faces, so that light can move over it. The jellyfish is thousands of faint dots on a bell
// that really bends, added up: where the skin is seen edge on more of them pile up, as in glass.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, fbm, BAYER, hex, pack, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const PULSE = 5.4; // seconds from one beat of the bell to the next
  const LAPPETS = 24; // the scallops along its edge. A thread hangs between each two
  const FLAKES = 900; // of marine snow, in a window of 480 by 300
  const LAMP_SIZE = 52; // how far your lamp reaches, in art pixels
  const SPEED = 620; // of the ray, in art pixels a second, slow enough to be seen going

  // Every colour there is, from dark to light.
  const WATER = [
    "#020308", "#03060d", "#040b13", "#06121a", "#081b21", "#0b262a", "#103433", "#17443e", "#22574b",
  ];
  const JELLY = [
    "#1c0d18", "#351322", "#561e2d", "#7f2f39", "#ab4642", "#d0654d", "#ea8c63", "#f6b485", "#fcd8b3", "#fff3df",
  ];
  const FRILL = ["#2d121c", "#5c2632", "#9a4a4e", "#cb7870", "#e8a596", "#f7cdb8", "#fdeada"];
  const EMBER = ["#030409", "#0c0b12", "#1b131b", "#321d24", "#54302f", "#824c3f", "#b57757", "#e0a77d"]; // things lit by the jelly
  const LAMP = ["#030409", "#08110f", "#11221f", "#223830", "#3f5444", "#6d7a5d", "#a5a680", "#d8d0a6", "#f6efd4"]; // and by you
  const GREEN = ["#0d2f2b", "#1c5a4a", "#3f9d78", "#86dca3", "#dcf9cf"]; // the small ones' own light
  const SPECK = ["#f5d391", "#fffae6"]; // the lost light, the same in every world

  const inks = (colours) => Uint32Array.from(colours, (c) => pack(hex(c)));
  const [water, jelly, frill, ember, lampish, green, speck] = [WATER, JELLY, FRILL, EMBER, LAMP, GREEN, SPECK].map(inks);
  // Thresholds for picking one of those colours. Less than 1: neighbours mix in a narrower band.
  const dots = (much) => Float32Array.from(BAYER, (b) => 0.5 + (b - 0.5) * much);
  const SOFT = dots(0.6);
  const CRISP = dots(0.5);

  const SAND = 1, BONE = 2, ROCK = 3, CORAL = 4;

  // ---- the puzzle -----------------------------------------------------------
  // East, and on with the clock. A tap on the right of a creature turns it one step on, and on the left one back.
  const WAYS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

  // Two boards of squares, for lying and for upright windows: where the jellyfish, the eye, the
  // small jellyfish and the standing bone are, and who is where in each round, as
  // [across, down, the way it faces at first, what it is]. Everybody stands exactly in line with
  // those they can reach. Every round has been walked through in all its positions: there is one way
  // to do it, in 2, 6 and 9 taps (upright: 2, 7 and 8). In the second, another way stops at the bone.
  const BOARDS = {
    wide: {
      hero: [13.5, 5.8], eye: [30, 7], pal: [4, 3], bone: [[24.2, 17], [23.6, 12], [24.2, 8], [25.8, 4.6]],
      rounds: [
        [[20, 8, 0, "angel"], [26, 2, 2, "comb"]],
        [[10, 11, 5, "angel"], [20, 11, 7, "comb"], [20, 6, 0, "salp"], [24, 2, 2, "fish"], [6, 7, 0, "squid"]],
        [[23, 5, 1, "angel"], [26, 2, 1, "string"], [34, 2, 5, "salp"], [20, 2, 3, "comb"], [20, 8, 5, "fish"], [4, 8, 0, "squid"]],
      ],
    },
    tall: {
      hero: [8.2, 6], eye: [12, 20], pal: [15, 2], bone: [[2.2, 30], [3, 25], [4.4, 20.5], [6.6, 17.2]],
      rounds: [
        [[2, 13, 1, "angel"], [11, 13, 3, "comb"]],
        [[5, 16, 6, "angel"], [2, 13, 2, "comb"], [12, 12, 3, "salp"], [2, 2, 2, "fish"], [2, 20, 0, "squid"]],
        [[2, 14, 2, "angel"], [7, 14, 0, "string"], [15, 6, 4, "salp"], [3, 18, 0, "comb"], [3, 2, 1, "fish"], [14, 14, 2, "squid"]],
      ],
    },
  };
  const turns = (c) => (c.what === "string" ? 4 : 8); // in how many ways it can lie
  const leaves = (c, face) => (c.what === "string" ? [face, face + 4] : [face]); // where its light goes

  // What a ray from `c` meets when it leaves it in direction `way`: { hit: one of `crew`, "eye",
  // "pal", "bone" or null, and how far away in squares }.
  function meet(board, crew, both, c, way) {
    const [dx, dy] = WAYS[way];
    for (let far = 0.5; far < 45; far += 0.25) {
      const x = c.i + dx * far, y = c.j + dy * far;
      const hit = crew.find((o) => o !== c && Math.abs(o.i - x) < 0.3 && Math.abs(o.j - y) < 0.3);
      if (hit) return { hit, far };
      if (((x - board.eye[0]) / 3.2) ** 2 + ((y - board.eye[1]) / 1.5) ** 2 < 1) return { hit: "eye", far };
      if (both && Math.hypot(x - board.pal[0], y - board.pal[1]) < 0.9) return { hit: "pal", far };
      for (let k = 0; k < 30; k++) {
        const [a, b] = [board.bone[(k / 10) | 0], board.bone[((k / 10) | 0) + 1]];
        if (Math.hypot(lerp(a[0], b[0], (k % 10) / 10) - x, lerp(a[1], b[1], (k % 10) / 10) - y) < 0.5) return { hit: "bone", far };
      }
    }
    return { hit: null, far: 99 };
  }

  // Every way to do it, each a Map from a creature to how it has to face.
  function solve(crew, goals) {
    const all = [];
    const go = (todo, turned, got) => {
      if (goals.every((g) => got.includes(g))) return all.push(turned);
      const [c, ...rest] = todo;
      if (!c) return;
      if (turned.has(c)) return go(rest, turned, got);
      for (let face = 0; face < turns(c); face++) {
        const hits = leaves(c, face).map((way) => c.meets[way].hit);
        go([...hits.filter((o) => o?.meets && !turned.has(o)), ...rest], new Map(turned).set(c, face), [...got, ...hits]);
      }
    };
    go([crew[0]], new Map(), []);
    return all;
  }

  // ---- the sea floor ------------------------------------------------------
  // For every pixel: what it is, which way it faces, how far forward it is and how pale it is.
  function paintFloor(w, h, U, tall, standing) {
    const n = w * h;
    const floor = {
      kind: new Uint8Array(n), front: new Uint8Array(n), pale: new Float32Array(n),
      nx: new Float32Array(n), ny: new Float32Array(n), nz: new Float32Array(n),
      z: new Float32Array(n).fill(-1e9), tips: [], worms: [], top: h,
    };
    const { kind, pale, nx, ny, nz, z, front } = floor;
    const r = random(12);
    let near = 0; // 1 while painting what is in front of the jellyfish

    const put = (x, y, depth, a, b, c, what, tone) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const i = y * w + x;
      if (depth <= z[i]) return;
      z[i] = depth;
      kind[i] = what;
      nx[i] = a;
      ny[i] = b;
      nz[i] = c;
      pale[i] = tone;
      front[i] = near;
    };
    const ball = (x, y, depth, radius, what, tone) => {
      if (radius < 0.8) return put(Math.round(x), Math.round(y), depth, -0.3, -0.6, 0.74, what, tone);
      for (let py = Math.ceil(y - radius); py <= y + radius; py++) {
        for (let px = Math.ceil(x - radius); px <= x + radius; px++) {
          const a = (px - x) / radius, b = (py - y) / radius;
          const d = a * a + b * b;
          if (d <= 1) put(px, py, depth + Math.sqrt(1 - d) * radius, a, b, Math.sqrt(1 - d), what, tone);
        }
      }
    };
    // A bone or a branch: a ball pushed along a smooth line through points [x, y, z].
    const limb = (points, thick, what, tone) => {
      const at = (i) => points[clamp(i, 0, points.length - 1)];
      for (let i = 0; i < points.length - 1; i++) {
        const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        const steps = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) * 1.6) + 1;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const on = (k) =>
            0.5 *
            (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
              (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
          ball(on(0), on(1), on(2), thick((i + t) / (points.length - 1)), what, tone);
        }
      }
    };

    // The ledge on the right, which ends in a drop.
    const edge = tall ? w * 0.13 : w * 0.45;
    const ledge = h - (tall ? 74 : 46) * U;
    const line = (x) => {
      const out = Math.max(0, edge - x) / U;
      return ledge - 6 * U * smooth(edge, w, x) + 3 * U * noise(x / (46 * U), 3) + out * out * 0.05 * U + out * 0.3 * U;
    };
    for (let x = 0; x < w; x++) {
      const top = line(x);
      const tilt = (line(x + 2) - line(x - 2)) / 4;
      for (let y = Math.max(0, Math.ceil(top)); y < h; y++) {
        const down = (y - top) / U;
        // Long low ripples that get closer together further away.
        const wave = Math.sin(14 * Math.log(down + 6) - x / (13 * U) + 2.4 * noise(x / (40 * U), down / 9)) * 0.3;
        const a = tilt * -0.9 + noise(x / (34 * U), down / 8, 4) * 0.3;
        const b = -0.8 + wave;
        const l = Math.hypot(a, b, 0.6);
        put(x, y, down * 1.7 * U - 34 * U, a / l, b / l, 0.6 / l, SAND, 0.5);
      }
    }
    for (let i = 0; i < 26; i++) {
      const down = r();
      const size = lerp(2, 9, r() ** 2) * U;
      const x = edge - (4 + down * 34 - 14 * r()) * U;
      ball(x, line(x) + size * 0.5 + down * 8 * U, -30 * U + down * 20 * U, size, ROCK, 0.42);
    }

    // The whale. Its own directions: along the body to the tail, up, and towards us.
    const S = U * (tall ? 0.95 : 1.24);
    const [ox, oy] = tall ? [w * 0.53, ledge + 15 * U] : [w / 2 + 84 * U, ledge + 15 * U];
    const turn = 0.42;
    const place = (floor.place = ([along, up, out]) => {
      const depth = (-along * Math.sin(turn) + out * Math.cos(turn)) * S;
      return [ox + (along * Math.cos(turn) + out * Math.sin(turn)) * S, oy - up * S + depth * 0.22, depth];
    });
    const bone = (points, thick, tone = 1) => limb(points.map(place), (t) => thick(t) * S, BONE, tone);
    const spine = (a) => 30 + 26 * smooth(-20, 74, a) - 52 * smooth(74, 230, a);
    for (let a = 4; a < 420; a += 10.6) {
      const up = Math.max(spine(a), 3 + noise(a / 9) * 2);
      const size = lerp(5.4, 2.4, smooth(60, 330, a));
      const tilt = noise(a / 20, 8) * 3;
      bone([[a, up, 0], [a + 4.6, up, 0]], () => size, 0.95);
      bone([[a + 2, up + 2, 0], [a + 5, up + size * 1.8 + tilt, 0]], (t) => size * lerp(0.6, 0.4, t), 0.9);
      bone([[a + 2, up, 0], [a + 4, up - 1, size * 2]], (t) => size * lerp(0.5, 0.3, t), 0.95);
    }
    // How much is left of each rib, on our side and on the other.
    const LEFT = [[0.72, 0.92, 1, 1, 0.58, 1, 0.97, 0.94, 0.5, 0.86, 0.75], [1, 1, 0.8, 1, 1, 0.66, 1, 0.9, 1, 0.6, 0.8]];
    for (let i = 0; i < 11; i++) {
      const a = 10 + i * 12.6;
      const top = spine(a);
      const wide = 30 * Math.sin(lerp(0.75, 2.75, i / 10)) + 6;
      for (const side of [1, -1]) {
        const points = [];
        for (let k = 0; k <= 7; k++) {
          const t = (k / 7) * LEFT[side > 0 ? 0 : 1][i];
          points.push([
            a + 24 * t * t + 2, top - (1 - Math.cos(t * 2.7)) * (top / 1.9 + 3), side * wide * Math.sin(t * 2.7) ** 0.8,
          ]);
        }
        bone(points, (t) => lerp(2.3, 1.3, t), side > 0 ? 1.1 : 0.7);
      }
    }
    // Its head: the brain case, the long beak and the two bows of the lower jaw.
    bone([[-6, 25, 0], [-16, 25, 0]], () => 11);
    bone([[-12, 18, -10], [-14, 18, 10]], () => 8);
    bone([[-20, 29, 0], [-46, 30, 0], [-76, 20, 0], [-104, 3, 0]], (t) => lerp(8, 2, t ** 0.8), 1.05);
    bone([[-22, 23, 6], [-50, 23, 7], [-78, 13, 4], [-103, 2, 0]], (t) => lerp(5, 1.4, t));
    bone([[-10, 9, 15], [-36, 6, 25], [-70, 3, 22], [-103, 1, 3]], (t) => lerp(4.4, 2.2, t), 1.05);
    bone([[-10, 9, -15], [-36, 6, -25], [-70, 3, -22], [-103, 1, -3]], (t) => lerp(4, 2, t), 0.7);

    // One of its jaws stands in the sand, in the way of the light.
    limb(standing, (t) => lerp(5, 2.2, t) * U, BONE, 1.1);

    // Soft corals that have settled on it: little trees, all in one plane like a fan.
    const grow = (x, y, depth, angle, length, thick, far) => {
      const [x2, y2] = [x + Math.sin(angle) * length, y - Math.cos(angle) * length];
      const bend = angle + (r() - 0.5) * 0.5;
      limb([[x, y, depth], [(x + x2) / 2 + Math.cos(bend), (y + y2) / 2, depth], [x2, y2, depth]], () => thick, CORAL, 0.95);
      floor.tips.push({ x: Math.round(x2), y: Math.round(y2), far });
      if (length < 3.2 * U) return;
      const forks = r() < 0.35 ? 3 : 2;
      for (let i = 0; i < forks; i++) {
        grow(x2, y2, depth, angle * 0.8 + (i / (forks - 1) - 0.5) * (0.9 + r() * 0.5), length * (0.66 + r() * 0.16), thick * 0.7, far + 1);
      }
    };
    for (const [along, up, out, size] of [[-30, 33, 4, 9], [46, 55, 0, 8], [-64, 26, 2, 5.5], [100, 50, 2, 6], [-90, -2, 34, 7]]) {
      const [x, y, depth] = place([along, up, out]);
      grow(x, y, depth + 6, 0.12, size * U, size * 0.17 * U, 0);
    }

    // The jelly's light is stopped by the bones: follow it back from the sand.
    floor.shade = (lx, ly, lz) => {
      const all = new Float32Array(n).fill(1);
      for (let i = 0; i < n; i++) {
        if (kind[i] !== SAND) continue;
        const x = i % w, y = (i / w) | 0;
        for (let ray = -1; ray <= 1; ray++) {
          const dx = lx + ray * 26 * U - x, dy = ly + ray * 8 * U - y, dz = lz - z[i];
          const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
          for (let s = 3; s < 74 * U; s += 1.4) {
            const px = Math.round(x + (dx / l) * s), py = Math.round(y + (dy / l) * s);
            if (px < 0 || py < 0 || px >= w) break;
            const j = py * w + px;
            const over = z[j] - z[i] - (dz / l) * s;
            if (kind[j] > SAND && over > 0 && over < 11 * U) {
              all[i] -= 0.27;
              break;
            }
          }
        }
      }
      return all;
    };

    // Near us on the left: a dark slope with a vent and worms that live on its warmth.
    near = 1;
    const wide = tall ? w * 0.36 : 122 * U;
    const high = (tall ? 36 : 54) * U;
    const slope = (x) => h - high * (1 - smooth(-0.1, 1, x / wide)) * (1 + 0.2 * noise(x / (11 * U), 9)) + 2;
    for (let x = 0; x < wide; x++) {
      const top = slope(x);
      const tilt = clamp((slope(x + 2) - slope(x - 2)) / 4, -2, 2);
      for (let y = Math.max(0, Math.ceil(top)); y < h; y++) {
        const lump = noise(x / (9 * U), y / (6 * U), 2) * 0.9;
        const l = Math.hypot(tilt + lump, 0.8, 0.5);
        put(x, y, 96 + (y - top), (tilt + lump) / l, -0.8 / l, 0.5 / l, ROCK, 0.5);
      }
    }
    // Chimneys: a few crooked spires grown into each other.
    const vx = (tall ? 14 : 34) * U;
    for (const [off, tallness, thick] of [[0, 52, 6.5], [-8, 33, 6], [8, 24, 5.5], [-15, 18, 5], [14, 11, 5]]) {
      const x = vx + off * U;
      const points = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        points.push([x + (noise(t * 2.6, off) * 6 + off * 0.12 * t) * U, slope(x) + 6 * U - t * tallness * U, 98 + off * 0.2]);
      }
      limb(points, (t) => (lerp(thick, thick * 0.42, t ** 0.8) + 1.3 * noise(t * tallness * 0.24, off)) * U, ROCK, 0.6);
      if (!off) floor.vent = [points[6][0], points[6][1] - 2 * U];
    }
    for (let i = 0; i < 13; i++) {
      const x = vx + (22 + i * 3.6 + 3 * r()) * U;
      const size = lerp(24, 9, i / 12) * (0.75 + 0.5 * r()) * U;
      const [tx, ty] = [x + (r() - 0.35) * 8 * U, slope(x) - size];
      limb([[x, slope(x) + 3, 100 + i], [x + (tx - x) * 0.2, slope(x) - size * 0.5, 100 + i], [tx, ty, 100 + i]], () => 1.1 * U, BONE, 0.62);
      floor.worms.push({ x: tx, y: ty, long: size * 0.42 + 3 * U, out: 0, turn: r() * TAU });
    }
    floor.top = Math.floor(kind.findIndex((k) => k > 0) / w);
    return floor;
  }

  // ---- a jellyfish ---------------------------------------------------------
  // How far the bell is squeezed at a moment of its beat: quickly in, slowly out, then a rest.
  const squeeze = (beat) => {
    beat -= Math.floor(beat);
    return beat < 0.22 ? smooth(0, 0.22, beat) : 1 - smooth(0.22, 0.76, beat);
  };

  // Threads and arms are chains: points that go with the water but may not leave each other.
  const chain = (count, length) => ({
    count, link: length / (count - 1), x: new Float32Array(count), y: new Float32Array(count),
    vx: new Float32Array(count), vy: new Float32Array(count),
  });

  function tie({ x, y, link }, i) {
    const dx = x[i] - x[i - 1], dy = y[i] - y[i - 1];
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d <= link) return;
    x[i] = x[i - 1] + (dx / d) * link;
    y[i] = y[i - 1] + (dy / d) * link;
  }

  function makeJelly({ x, y, size: R, lean, pitch, seed, arms, threads, knots }) {
    const r = random(seed);
    const OVER = 1.08; // the scallops reach this far past the edge of the bell, which is 1
    const rows = Math.ceil(R * 1.75);
    const step = (R * 1.45 * OVER) / rows;
    const AROUND = 512;

    // How much every spot of the skin glows, from the top of the bell down and all the way around.
    const skin = new Float32Array((rows + 1) * AROUND);
    const off = (a, times) => {
      const at = (a / TAU) * times + 0.5;
      return Math.abs(at - Math.floor(at) - 0.5) * 2; // 0 on a line, 1 halfway between two
    };
    for (let j = 0; j <= rows; j++) {
      const s = (j / rows) * OVER;
      for (let k = 0; k < AROUND; k++) {
        const a = (k / AROUND) * TAU;
        if (s > 0.985 + 0.095 * Math.sqrt(Math.abs(Math.sin((a * LAPPETS) / 2)))) continue;
        let v = 0.07 + 0.1 * smooth(0.8, 1, s);
        // Sixteen rays that open towards the edge, and a fine rib to every notch.
        const open = 0.12 + 0.5 * smooth(0.25, 1, s);
        v += 0.17 * smooth(open, open - 0.2, off(a, 16)) * smooth(0.22, 0.45, s) * (1 - 0.6 * smooth(0.86, 1, s));
        if ((off(a, LAPPETS) * Math.PI * s * R) / LAPPETS < 0.7 && s > 0.5) v += 0.24 * smooth(0.5, 0.9, s);
        if (Math.abs(s - 0.955) < 0.7 / rows) v += 0.22;
        skin[j * AROUND + k] = v;
      }
    }
    const cos = Float32Array.from({ length: AROUND }, (_, k) => Math.cos((k / AROUND) * TAU));
    const sin = Float32Array.from({ length: AROUND }, (_, k) => Math.sin((k / AROUND) * TAU));

    const self = { x, y, R, lean, home: [x, y, lean], beat: r(), light: 1, flash: 0, core: [x, y], vx: 0, vy: 0, box: [0, 0, 0, 0] };
    self.threads = Array.from({ length: threads }, (_, i) => {
      const c = chain(knots, R * lerp(1.7, 4.3, r()));
      c.a = (Math.round(((i + 0.5) / threads) * LAPPETS) / LAPPETS) * TAU;
      return c;
    });
    self.arms = Array.from({ length: arms }, (_, i) => {
      const c = chain(Math.ceil(knots * 0.8), R * lerp(2.1, 3, r()));
      c.a = ((i + 0.35) / arms) * TAU;
      c.twist = r() * TAU;
      return c;
    });
    const chains = [...self.threads, ...self.arms];
    for (const c of chains) c.near = Math.sin(c.a) > 0;

    const pr = new Float32Array(rows + 1);
    const py = new Float32Array(rows + 1);
    const [cp, sp] = [Math.cos(pitch), Math.sin(pitch)];
    let cl = 1, sl = 0;
    // From the bell's own directions to the picture.
    const across = (a, b) => self.x + a * cl - b * sl;
    const down = (a, b) => self.y + a * sl + b * cl;

    function shape() {
      // The outline from the top down, one step after another, so that the skin never stretches.
      // The squeeze starts at the top and runs to the edge.
      let [a, b] = [0, -R * 0.55];
      for (let j = 0; j <= rows; j++) {
        const s = (j / rows) * OVER;
        const wide = 1.62 * s ** 1.15 - 0.75 * smooth(0.8, 1.1, s);
        const shut = 1.95 * smooth(0, 0.75, s) - 0.1 * smooth(0.85, 1.08, s);
        const turn = lerp(wide, shut, squeeze(self.beat - s * 0.07) * 0.72);
        a += Math.cos(turn) * step;
        b += Math.sin(turn) * step;
        pr[j] = a;
        py[j] = b;
      }
      cl = Math.cos(self.lean);
      sl = Math.sin(self.lean);
    }

    self.step = (t, dt, flow, calm) => {
      const before = squeeze(self.beat);
      self.beat += dt / (PULSE * calm);
      // Up with every beat, and sinking again in between.
      const push = (Math.max(0, squeeze(self.beat) - before) - dt / (PULSE * calm)) * R * 0.34;
      const hx = self.home[0] + Math.sin(t * 0.07 + seed) * R * 0.22;
      const hy = self.home[1] + Math.sin(t * 0.053 + seed * 2) * R * 0.1;
      self.vx += Math.sin(self.lean) * push + ((hx - self.x) * 0.12 - self.vx * 0.7) * dt;
      self.vy += -Math.cos(self.lean) * push + ((hy - self.y) * 0.12 - self.vy * 0.7) * dt;
      self.x += self.vx * dt;
      self.y += self.vy * dt;
      self.lean = self.home[2] + 0.1 * Math.sin(t * 0.09 + seed);
      self.flash *= Math.exp(-dt / 1.7);
      shape();
      const edge = Math.round(rows / OVER);
      for (const c of self.threads) {
        const [a, b] = [pr[edge] * Math.cos(c.a), py[edge] * cp - pr[edge] * Math.sin(c.a) * sp];
        pull(c, across(a, b), down(a, b), R * 0.12, dt, flow);
      }
      for (const c of self.arms) {
        const [a, b] = [R * 0.13 * Math.cos(c.a), -R * 0.12 - R * 0.13 * Math.sin(c.a) * sp];
        pull(c, across(a, b), down(a, b), R * 0.6, dt, flow);
      }
      self.core[0] = across(0, -R * 0.15);
      self.core[1] = down(0, -R * 0.15);
    };

    const drift = [0, 0];
    function pull(c, rx, ry, stiff, dt, flow) {
      const { count, link, x, y, vx, vy } = c;
      const follow = 1 - Math.exp(-dt * 3);
      x[0] = rx;
      y[0] = ry;
      for (let i = 1; i < count; i++) {
        flow(x[i], y[i], drift);
        vx[i] += (drift[0] - vx[i]) * follow;
        vy[i] += (drift[1] + 3.5 - vy[i]) * follow;
        x[i] += vx[i] * dt;
        y[i] += vy[i] * dt;
      }
      for (let i = 1; i < count - 1; i++) {
        x[i] += ((x[i - 1] + x[i + 1]) / 2 - x[i]) * 0.1;
        y[i] += ((y[i - 1] + y[i + 1]) / 2 - y[i]) * 0.1;
      }
      for (let i = 1; i < count; i++) {
        // The first part hangs straight out of the bell.
        if (i * link < stiff) {
          const k = 1 - (i * link) / stiff;
          x[i] = lerp(x[i], rx - sl * i * link, k);
          y[i] = lerp(y[i], ry + cl * i * link, k);
        }
        tie(c, i);
      }
    }

    self.settle = () => {
      shape();
      for (const c of chains) {
        for (let i = 0; i < c.count; i++) {
          c.x[i] = self.x + Math.cos(c.a) * R * 0.8 - sl * i * c.link;
          c.y[i] = self.y + i * c.link * 0.9;
        }
      }
    };

    // Adds its light to `sum`, and that of its arms to `lace`: pictures of plain numbers.
    self.draw = (sum, lace, w, h, t) => {
      let [x0, y0, x1, y1] = [self.x - R * 1.5, self.y - R * 1.5, self.x + R * 1.5, self.y + R * 1.5];
      for (const c of chains) {
        for (let i = 0; i < c.count; i++) {
          x0 = Math.min(x0, c.x[i] - 14);
          x1 = Math.max(x1, c.x[i] + 14);
          y1 = Math.max(y1, c.y[i] + 14);
        }
      }
      self.box = [clamp(x0 | 0, 0, w), clamp(y0 | 0, 0, h), clamp(x1 | 0, 0, w), clamp(y1 | 0, 0, h)];

      const soft = (into, x, y, v) => {
        if (!(x >= 0 && y >= 0 && x < w - 1 && y < h - 1)) return;
        const ix = x | 0, iy = y | 0, i = iy * w + ix;
        const right = (x - ix) * v, left = v - right, low = y - iy;
        into[i] += left * (1 - low);
        into[i + 1] += right * (1 - low);
        into[i + w] += left * low;
        into[i + w + 1] += right * low;
      };
      // With every beat light runs outwards from the middle, and on down the arms and threads.
      const beat = self.beat - Math.floor(self.beat);
      const wave = (far) => {
        const d = far - beat * 5.4 + 0.5;
        return Math.exp(-d * d * 4);
      };
      const all = self.light * (1 + self.flash * 0.7);

      for (let j = 1; j <= rows; j++) {
        const s = (j / rows) * OVER;
        const radius = pr[j];
        let every = 1;
        while (every < 32 && (TAU * radius * every * 2) / AROUND < 1.3) every *= 2;
        const area = ((TAU * radius * every) / AROUND) * step * all * (1 + 0.5 * wave(s));
        const lift = py[j] * cp;
        const flutter = s > 0.85 ? (s - 0.85) * R * 0.22 : 0;
        for (let k = 0; k < AROUND; k += every) {
          const v = skin[j * AROUND + k];
          if (v === 0) continue;
          const b = lift - radius * sin[k] * sp + (flutter && flutter * Math.sin(k * 0.0613 + t * 1.1));
          const a = radius * cos[k];
          soft(sum, self.x + a * cl - b * sl, self.y + a * sl + b * cl, v * area * (sin[k] > 0 ? 1 : 0.6));
        }
      }

      // What glows inside: four folded loops around the middle, like a flower.
      const loops = Math.ceil(R * 6);
      for (let k = 0; k < loops; k++) {
        const a = (k / loops) * TAU;
        const petal = Math.cos(a * 4);
        for (let q = 0; q < 5; q++) {
          const rr = R * (0.29 + 0.13 * petal + 0.02 * Math.sin(a * 32) + 0.045 * Math.cos((q / 5) * TAU));
          const up = R * (-0.3 + 0.09 * petal + 0.045 * Math.sin((q / 5) * TAU));
          const b = up * cp - rr * Math.sin(a) * sp, c = rr * Math.cos(a);
          soft(lace, across(c, b), down(c, b), 0.2 * all * (Math.sin(a) > 0 ? 1 : 0.6) * (1 + 0.5 * wave(0.2)));
        }
      }
      const g = R * 0.5;
      const [gx, gy] = self.core;
      for (let y = Math.max(0, Math.ceil(gy - g)); y < Math.min(h, gy + g); y++) {
        for (let x = Math.max(0, Math.ceil(gx - g)); x < Math.min(w, gx + g); x++) {
          const d = ((x - gx) ** 2 + (y - gy) ** 2) / (g * g);
          if (d < 1) sum[y * w + x] += 0.5 * all * (1 - d) ** 2;
        }
      }

      for (const c of self.threads) {
        const n = c.count - 1;
        for (let i = 0; i < n; i++) {
          const dx = c.x[i + 1] - c.x[i], dy = c.y[i + 1] - c.y[i];
          const steps = Math.max(1, Math.round(Math.max(Math.abs(dx), Math.abs(dy))));
          const u = i / n;
          const v = ((c.near ? 0.42 : 0.25) * (1 - u) ** 0.8 * (0.7 + 1.2 * wave(1 + u * 3)) + 0.04) * all;
          for (let s = 0; s < steps; s++) {
            const x = Math.round(c.x[i] + (dx * s) / steps), y = Math.round(c.y[i] + (dy * s) / steps);
            if (x >= 0 && y >= 0 && x < w && y < h) sum[y * w + x] += v;
          }
        }
      }

      // An arm is a ribbon with a hem much longer than itself, so the hem has to run in loops.
      for (const c of self.arms) {
        const n = c.count - 1;
        const length = n * c.link;
        const steps = Math.ceil(length * 2.9);
        const on = ((length / steps) / (R * 0.15)) * TAU; // how far round its loop the hem gets in one step
        const start = c.twist + t * 0.4;
        let wide = 0, face = 0, v = 0;
        for (let k = 0; k < steps; k++) {
          const u = k / steps;
          if (k % 6 === 0) {
            wide = R * 0.2 * smooth(0, 0.2, u) * (1 - u) ** 0.65 * (1 + 0.3 * Math.sin(u * 11 + c.twist)) + 0.5;
            face = 0.45 + 0.55 * Math.abs(Math.cos(u * 4 + c.twist + t * 0.12)); // it turns as it hangs
            v = (c.near ? 0.55 : 0.29) * all * (1 - 0.7 * u) * (0.7 + 0.8 * wave(0.5 + u * 2.6));
          }
          const i = Math.min(n - 1, (u * n) | 0);
          const g = u * n - i;
          const i2 = Math.min(n, i + 2);
          let tx = lerp(c.x[i + 1] - c.x[i], c.x[i2] - c.x[i + 1], g);
          let ty = lerp(c.y[i + 1] - c.y[i], c.y[i2] - c.y[i + 1], g);
          const l = Math.sqrt(tx * tx + ty * ty) || 1;
          tx /= l;
          ty /= l;
          const mx = lerp(c.x[i], c.x[i + 1], g), my = lerp(c.y[i], c.y[i + 1], g);
          soft(lace, mx, my, v * 0.5);
          for (let side = -1; side <= 1; side += 2) {
            const turn = k * on + side * 1.3 + start;
            const fx = wide * 0.13 * Math.cos(turn), fy = wide * 0.15 * Math.sin(turn);
            for (let q = 1; q <= 3; q++) {
              const far = side * wide * face * (q === 3 ? 0.95 : q * 0.33) + q * fx;
              soft(lace, mx - ty * far + tx * q * fy, my + tx * far + ty * q * fy, v * (q === 3 ? 0.55 : 0.2));
            }
          }
        }
      }
    };
    return self;
  }

  // ---- the world -------------------------------------------------------------
  function open(canvas, { w, h, reduced, done, from = 0, safe, sing, tell, found }) {
    const pic = screen(canvas);
    const { data } = pic;
    const tall = h > w;
    const U = Math.min(h / 300, w / 250); // sizes are for a window 300 high
    const calm = reduced ? 1.8 : 1;
    const r = random(5);
    let now = 0;

    // The board lies between the words above and the buttons below, and everything else around it.
    const board = tall ? BOARDS.tall : BOARDS.wide;
    const room = h - safe.top - safe.bottom;
    const cell = tall ? Math.min(w / 17.6, room / 26) : Math.min(w / 36.6, room / 13.6, 13.4 * U);
    const B = cell / 13.3; // how big things on the board are
    const left = w / 2 - (tall ? 8.5 : 18) * cell;
    const top = safe.top + (tall ? (room - 25 * cell) * 0.3 : Math.min(14 * U, room - 13.2 * cell));
    const spot = ([i, j]) => [left + i * cell, top + j * cell];

    const floor = paintFloor(w, h, U, tall, board.bone.map(([i, j], k) => [...spot([i, j]), (k - 6) * 6 * U]));
    const { kind, front, pale, nx, ny, nz, z } = floor;

    const [bx, by] = spot(board.hero);
    const hero = makeJelly({ x: bx, y: by, size: 4.5 * cell, lean: -0.28, pitch: 0.4, seed: 3, arms: 4, threads: 24, knots: 26 });
    hero.beat = 0.36; // so that it is open at first, about to beat
    const others = [[...spot(board.pal), 15 * B], ...(tall ? [[w * 0.95, h * 0.37, 4], [w * 0.5, h * 0.7, 4]] : [[w * 0.03, h * 0.5, 6 * U], [w * 0.97, h * 0.5, 5 * U]])]
      .map(([x, y, size], i) => makeJelly({ x, y, size, lean: [0.25, 0.3, -0.35][i], pitch: 0.4, seed: i + 20, arms: 3, threads: 8, knots: 9 }));
    const pal = others[0];
    const jellies = [...others, hero];

    // ---- the water ----------------------------------------------------
    const murk = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        murk[y * w + x] = 0.14 * (1 - y / h) ** 1.3 + 0.05 * fbm(x / 130, y / 70, 5, 2);
      }
    }
    // A slow current that leans this way and that, and the whirls a beat of the bell leaves behind.
    const whirls = Array.from({ length: 6 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, turn: 0 }));
    let nextWhirl = 0;
    const flow = (x, y, out) => {
      const a = x / U, b = y / U;
      let u = (2.5 + 4 * Math.sin(b * 0.03 + now * 0.19) + 4 * Math.sin(a * 0.021 - b * 0.017 + now * 0.11)) * U;
      let v = (3.5 * Math.sin(a * 0.034 - now * 0.17 + 2) + 2 * Math.sin(b * 0.027 + a * 0.012 + now * 0.13)) * U;
      for (const e of whirls) {
        if (e.turn === 0) continue;
        const dx = x - e.x, dy = y - e.y;
        const k = e.turn / (dx * dx + dy * dy + 160 * U * U);
        u -= dy * k;
        v += dx * k;
      }
      out[0] = u;
      out[1] = v;
    };
    function stir(dt) {
      for (const e of whirls) {
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.turn = Math.abs(e.turn) < 8 ? 0 : e.turn * Math.exp(-dt * 0.45);
      }
      if (hero.beat - Math.floor(hero.beat) < 0.16 || nextWhirl > Math.floor(hero.beat)) return;
      nextWhirl = Math.floor(hero.beat) + 1;
      const s = Math.sin(hero.lean), c = Math.cos(hero.lean);
      for (const side of [-1, 1]) {
        whirls.push(Object.assign(whirls.shift(), {
          x: hero.x + (side * c * 0.72 - s * 0.75) * hero.R, y: hero.y + (side * s * 0.72 + c * 0.75) * hero.R,
          vx: -s * 13 * U, vy: c * 13 * U, turn: -side * 260 * U * U,
        }));
      }
    }

    // ---- light ----------------------------------------------------------
    // How much of the jelly's light arrives, by the square of the distance.
    const STEPS = 2048;
    const perStep = STEPS / (285 * U) ** 2;
    const halo = Float32Array.from({ length: STEPS + 1 }, (_, i) => (1 - Math.sqrt(i / STEPS)) ** 1.6);
    let glow = 1;
    const haloAt = (x, y) => {
      const d = ((x - hero.core[0]) ** 2 + (y - hero.core[1]) ** 2 * 0.9) * perStep;
      return d < STEPS ? halo[d | 0] * glow : 0;
    };
    // Light from one place on the floor, where it matters which way things face.
    const shade = floor.shade(hero.x, hero.y, 74 * U);
    function shine(into, lx, ly, lz, from, to, much, shadows) {
      const fall = 1 / ((tall ? 200 : 125) * U) ** 2;
      for (let i = from * w; i < to * w; i++) {
        if (!kind[i]) continue;
        const dx = lx - (i % w), dy = ly - ((i / w) | 0), dz = lz - z[i];
        const d2 = dx * dx + dy * dy + dz * dz;
        const facing = nx[i] * dx + ny[i] * dy + nz[i] * dz;
        into[i] = facing > 0 ? (facing * pale[i] * (shadows ? shade[i] : 1) * much) / (Math.sqrt(d2) * (1 + d2 * fall)) : 0;
      }
    }
    // The jelly's is worked out again a few rows at a time while it moves.
    const warm = new Float32Array(w * h);
    const fromHero = (a, b) => shine(warm, hero.core[0], hero.core[1] + 14 * U, 74 * U, a, b, 3, true);
    let row = floor.top;

    // Your lamp, the rings and the rays, for every pixel.
    const beam = new Float32Array(w * h);
    const beamAt = (x, y) => beam[clamp(y | 0, 0, h - 1) * w + clamp(x | 0, 0, w - 1)];
    const lamp = { x: w / 2, y: h / 2, on: 0 };
    const rings = [];
    function shineLamp() {
      const reach = LAMP_SIZE * Math.max(U, 0.8);
      for (let y = Math.max(0, Math.ceil(lamp.y - reach)); y < Math.min(h, lamp.y + reach); y++) {
        for (let x = Math.max(0, Math.ceil(lamp.x - reach)); x < Math.min(w, lamp.x + reach); x++) {
          const d = ((x - lamp.x) ** 2 + (y - lamp.y) ** 2) / (reach * reach);
          if (d < 1) beam[y * w + x] = lamp.on * (1 - d) * (0.85 - 0.25 * d);
        }
      }
    }
    const ringSize = (age) => (16 + 230 * (1 - Math.exp(-age * 0.62))) * U * (tall ? 1.35 : 1.6);
    const ringFrom = (x, y, much) => {
      rings.push({ x, y, much, age: 0 });
      if (rings.length > 4) rings.shift();
    };
    function shineRing(ring) {
      const size = ringSize(ring.age);
      const thick = 11 * U + size * 0.06;
      const much = Math.exp(-ring.age * 0.75) * ring.much;
      const hole = Math.max(0, size - thick * 2);
      for (let y = Math.max(0, Math.ceil(ring.y - size)); y < Math.min(h, ring.y + size); y++) {
        const dy2 = (y - ring.y) ** 2;
        const out = Math.sqrt(size * size - dy2);
        const inside = Math.sqrt(Math.max(0, hole * hole - dy2));
        for (let side = -1; side <= 1; side += 2) {
          for (let d = inside; d <= out; d++) {
            const x = Math.round(ring.x + side * d);
            if (x < 0 || x >= w) continue;
            const near = (size - Math.sqrt(d * d + dy2)) / (thick * 2); // 0 at the front of the ring
            const v = much * (near < 0.25 ? near * 4 : (1 - near) * 1.33);
            if (v > beam[y * w + x]) beam[y * w + x] = v;
          }
        }
      }
    }

    const dot = (x, y, colour) => {
      x = Math.round(x);
      y = Math.round(y);
      if (x >= 0 && y >= 0 && x < w && y < h) data[y * w + x] = colour;
    };
    const behind = (x, y, colour) => {
      x = Math.round(x);
      y = Math.round(y);
      if (x >= 0 && y >= 0 && x < w && y < h && !kind[y * w + x]) data[y * w + x] = colour;
    };
    const pick = (colours, v) => colours[clamp(v | 0, 0, colours.length - 1)];

    // ---- those who pass the light on ------------------------------------------
    // `face`: which of the WAYS it looks. `meets`: what its light comes to in each of them, and
    // where. `run`: how far its rays have got by now. `v`: how awake it is.
    let round = done ? 3 : from; // the one being played. 3: all are solved
    let crew = [];
    let goals = [];
    let ways = []; // every way to do this round
    let got = {}; // what the light has reached: { eye, pal }
    let settle = 0; // seconds until everybody is in place
    let part = 0; // of those who are needed, how many stand right, counted along the light
    let gain = round; // the same as `round`, but growing slowly: how rich the sea is
    const grown = (at) => smooth(at, at + 0.9, gain);

    function deal() {
      const was = crew;
      const play = board.rounds[Math.min(round, 2)];
      crew = play.map(([i, j, face, what]) => {
        const [x, y] = spot([i, j]);
        const same = was.find((o) => o.what === what);
        const away = same ? [same.x, same.y] : [x + (x < w / 2 ? -50 : 50), y - 24];
        return {
          i, j, face, what, x, y, away, angle: same ? same.angle : 0, start: face, aim: (face * TAU) / 8,
          run: [0, 0], lit: false, v: same ? same.v : 0, flash: 0, near: 0, arrows: 0, side: 0, seen: same ? 1 : 0, deep: 0, meets: [],
        };
      });
      goals = round < 2 ? ["eye"] : ["eye", "pal"];
      for (const c of crew) c.meets = WAYS.map((_, way) => reachOf(c, way));
      ways = solve(crew, goals);
      got = {};
      source.run = 0;
      part = judge();
      settle = was.length ? 1.1 : 0;
    }
    // Where a ray ends in the picture. One that gets lost goes on to the ground or out of the window.
    function reachOf(c, way) {
      const { hit, far } = meet(board, crew, goals.length > 1, c, way);
      const [dx, dy] = WAYS[way];
      const l = Math.hypot(dx, dy);
      let long = far * cell * l;
      if (hit === "eye" || hit === "pal") {
        const [x, y] = hit === "pal" ? [pal.home[0], pal.home[1]] : [giant.x, giant.y + giant.b * 0.3];
        long = ((x - c.x) * dx + (y - c.y) * dy) / l;
      } else if (!hit || hit === "bone") {
        const to = hit ? long + cell : 2000;
        for (long = hit ? long - cell : cell; long < to; long++) {
          const x = Math.round(c.x + (dx / l) * long), y = Math.round(c.y + (dy / l) * long);
          if (x < 0 || y < 0 || x >= w || y >= h || kind[y * w + x]) break;
        }
      }
      return { hit, long, dx: dx / l, dy: dy / l };
    }

    // The light goes from one to the next, and wakes whoever it reaches.
    const source = { run: 0 };
    const rays = [];
    function follow(dt) {
      const step = SPEED * dt;
      const lead = (c, n, ray) => {
        c.run[n] = Math.min(ray.long, c.run[n] + step);
        rays.push({ x: c.x, y: c.y, dx: ray.dx, dy: ray.dy, run: c.run[n], lost: !ray.hit || ray.hit === "bone", stopped: ray.hit === "bone", ended: c.run[n] === ray.long });
        return c.run[n] === ray.long ? ray.hit : null;
      };
      rays.length = 0;
      const reached = new Set();
      const before = got;
      got = {};
      if (settle <= 0) {
        const [x, y] = hero.core, one = crew[0];
        const long = Math.hypot(one.x - x, one.y - y);
        source.run = Math.min(long, source.run + step);
        rays.push({ x, y, dx: (one.x - x) / long, dy: (one.y - y) / long, run: source.run, lost: false });
        const todo = source.run === long ? [one] : [];
        one.deep = 0;
        for (const c of todo) {
          if (reached.has(c)) continue;
          reached.add(c);
          if (!c.lit) {
            c.lit = true;
            c.flash = 1;
            sing?.(c.deep);
            ringFrom(c.x, c.y, 0.2);
          }
          leaves(c, c.face).forEach((way, n) => {
            const hit = lead(c, n, c.meets[way]);
            if (!hit || hit === "bone") return;
            if (!hit.meets) got[hit] = true;
            else if (!reached.has(hit)) {
              hit.deep = c.deep + 1;
              todo.push(hit);
            }
          });
        }
      }
      for (const c of crew) {
        if (reached.has(c)) continue;
        c.lit = false;
        c.run[0] = c.run[1] = 0;
      }
      for (const g of goals) if (got[g] && !before[g]) sing?.(g === "eye" ? 6 : 7);
      if (got.pal && !before.pal) pal.flash = 1;
    }

    // ---- how far it is --------------------------------------------------------
    // The shortest turn from how it lies to `face`, in steps. Less than 0: back.
    const steps = (c, face) => ((face - c.face + 8 + turns(c) / 2) % turns(c)) - turns(c) / 2;
    const tapsOf = (way) => [...way].reduce((sum, [c, face]) => sum + Math.abs(steps(c, face)), 0);
    // Goes along one way to do it with the light, as far as they stand right.
    function along(way) {
      let right = 0, wrong = null;
      const seen = new Set([crew[0]]);
      for (const c of seen) {
        const by = steps(c, way.get(c));
        if (by) {
          wrong ??= { c, by };
          continue;
        }
        right++;
        for (const k of leaves(c, c.face)) if (way.has(c.meets[k].hit)) seen.add(c.meets[k].hit);
      }
      return { part: right / way.size, wrong };
    }
    const judge = () => Math.max(...ways.map((way) => along(way).part));
    const nextStep = () => along(ways.reduce((a, b) => (tapsOf(b) < tapsOf(a) ? b : a))).wrong;

    const playing = () => round < 3 && settle <= 0 && won === null;
    function turn(c, by) {
      c.face = (c.face + by + 8) % turns(c);
      c.aim += (by * TAU) / 8;
      c.run[0] = c.run[1] = 0;
      const before = part;
      part = judge();
      if (part > before) tell?.("good");
      else if (part < before) tell?.("bad");
    }
    const touched = (x, y) => {
      const near = crew.reduce((a, b) => (Math.hypot(b.x - x, b.y - y) < Math.hypot(a.x - x, a.y - y) ? b : a));
      return playing() && Math.hypot(near.x - x, near.y - y) < Math.max(14, cell * 1.35) ? near : null;
    };
    let held = null; // { c, x, y, dragged } while somebody presses on one
    function handle(pointer, dt) {
      if (held && !pointer?.down) held = null;
      if (held && Math.hypot(pointer.x - held.x, pointer.y - held.y) > Math.max(7, cell * 0.7)) held.dragged = true;
      const { c } = held || {};
      if (held?.dragged && playing() && Math.hypot(pointer.x - c.x, pointer.y - c.y) > cell * 0.6) {
        const want = Math.round((Math.atan2(pointer.y - c.y, pointer.x - c.x) / TAU) * 8);
        const n = turns(c);
        const by = ((((want - c.face) % n) + n + n / 2) % n) - n / 2;
        if (by) turn(c, by);
      }
      const over = held ? c : pointer && touched(pointer.x, pointer.y);
      for (const o of crew) {
        o.near += ((o === over ? 1 : 0) - o.near) * (1 - Math.exp(-dt * 12));
        o.arrows = o === over ? 1 : Math.max(round ? 0 : 0.5, o.arrows - dt * 1.2); // in the first round they always show
        if (o === over) o.side = pointer.x < o.x ? -1 : 1;
      }
    }

    // ---- the rounds -----------------------------------------------------------
    let won = null; // seconds since this round was solved
    function rounds(dt) {
      gain += clamp(round - gain, -dt * 0.6, dt * 0.6);
      settle = Math.max(0, settle - dt);
      if (round === 3) return;
      if (won === null) {
        if (settle > 0 || !goals.every((g) => got[g])) return;
        won = 0;
        for (const c of crew) c.flash = 1.4;
        hero.flash = 1;
        ringFrom(giant.x, giant.y, 0.6);
        if (round === 2) {
          round = 3;
          end = 0;
        }
        return;
      }
      won += dt;
      if (won < 1.5) return;
      won = null;
      round++;
      deal();
    }

    // ---- what they look like ----------------------------------------------------
    // Glass in the dark, and light when they are awake. Each shape says how deep inside it a point is
    // (less than 0: outside), with `u` from the tail, -1, to the front, 1, and `v` to the side. `tone`
    // is how bright it is there.
    let tone = 0;
    const BODIES = {
      angel(u, v, t) { // it flies with two wings
        const a = Math.abs(v);
        const body = (u > 0.45 ? 0.34 * Math.sqrt(Math.max(0, 1 - ((u - 0.45) / 0.5) ** 2)) : 0.34 * Math.max(0, (u + 1) / 1.45) ** 0.8) - a;
        const out = (a - 0.15) / 0.8;
        const wing = out > 0 && out < 1 ? 0.24 * (1 - out * 0.8) - Math.abs(u - 0.12 + out * (0.3 + 0.28 * Math.sin(t * 2.4))) : -1;
        tone = body > 0 ? 0.55 + body * 1.5 : 0.4;
        return Math.max(body, wing);
      },
      comb(u, v, t) { // an egg with rows of flickering hairs
        const half = 0.56 * Math.sqrt(Math.max(0, 1 - (u / 0.97) ** 2));
        const lane = Math.abs(((v / (half + 0.01) + 1.2) * 2) % 1 - 0.5);
        tone = lane > 0.28 ? 0.6 + 0.4 * Math.sin(u * 11 - t * 4) : 0.25;
        return half - Math.abs(v);
      },
      salp(u, v) { // a barrel with hoops
        tone = Math.hypot(u + 0.45, v) < 0.24 ? 1 : Math.sin(u * 15) > 0.2 ? 0.7 : 0.25;
        return Math.min(0.46 * Math.max(0, 1 - Math.abs(u) ** 5) ** 0.6, 1.6 - Math.abs(u)) - Math.abs(v);
      },
      fish(u, v) { // all bones, like an X-ray
        const body = u > -0.72 && u < 0.96 ? 0.43 * Math.sin((Math.PI * (u + 0.72)) / 1.68) ** 0.8 - Math.abs(v) : -1;
        const tail = u < -0.5 && u > -1.05 ? 0.1 - Math.abs(Math.abs(v) + (u + 0.5) * 0.75) : -1;
        tone = Math.abs(v) < 0.07 || body < 0 ? 0.9 : Math.sin(u * 19 + Math.abs(v) * 6) > 0.1 ? 0.6 : 0.2;
        return Math.max(body, tail);
      },
      squid(u, v, t) { // its skin never stays the same
        const a = Math.abs(v);
        const bag = u < 0.3 ? 0.33 * Math.sin(Math.min(1, (u + 1.02) / 1.1) * 1.75) : u < 0.62 ? 0.24 : 0;
        const fin = u > -1 && u < -0.3 ? 0.6 * Math.sin(((u + 1) / 0.7) * Math.PI) ** 0.8 : 0;
        const arms = u > 0.6 && u < 1.05 && a < 0.27 && Math.sin(v * 32 + Math.sin(u * 6 - t * 2)) > -0.2 ? 0.08 : -1;
        tone = 0.5 + 0.4 * Math.sin(u * 7 - t * 1.7);
        return Math.max(bag - a, fin - a, arms);
      },
      string(u, v, t) { // a whole colony in a row. Light comes out at both ends
        const k = clamp(Math.round(u / 0.32), -3, 3);
        tone = 0.55 + 0.45 * Math.sin(Math.abs(k) * 1.2 - t * 2.2);
        return Math.max((Math.abs(k) === 3 ? 0.27 : 0.19) - Math.hypot(u - k * 0.32, v), Math.abs(u) < 1 ? 0.05 - Math.abs(v) : -1);
      },
    };
    const COLOURS = { angel: jelly, comb: green, salp: lampish, fish: frill, squid: jelly, string: jelly };
    const SIZE = Math.max(10, cell * (tall ? 1.24 : 1.38)); // from the middle of one to its front, in art pixels
    function paintCrew(dt) {
      const gold = [ember[5], ember[6], ember[7], speck[0], speck[1]]; // the edge of whatever can be turned
      const told = playing() && helped > 1 ? nextStep()?.c : null;
      const moving = smooth(1, 0, settle / 1.1);
      for (const c of crew) {
        c.angle += (c.aim - c.angle) * (1 - Math.exp(-dt * 16));
        c.v += ((c.lit ? 1 : 0) - c.v) * (1 - Math.exp(-dt * (c.lit ? 9 : 5)));
        c.flash *= Math.exp(-dt / 0.6);
        c.seen = clamp(c.seen + dt * 1.2);
        const x = lerp(c.away[0], c.x, moving), y = lerp(c.away[1], c.y, moving);
        const long = SIZE * (c.what === "string" ? 1.2 : 1) * (1 + 0.1 * c.near);
        const cs = Math.cos(c.angle), sn = Math.sin(c.angle);
        const colours = COLOURS[c.what];
        const mine = beamAt(x, y) * (1 - c.v);
        const edge = playing() && pick(gold, 1.9 + Math.sin(now * 2.1 + c.i) + 2 * c.near + (c === told));
        const reach = Math.ceil(long * 1.15);
        for (let py = -reach; py <= reach; py++) {
          for (let px = -reach; px <= reach; px++) {
            const deep = BODIES[c.what]((px * cs + py * sn) / long, (py * cs - px * sn) / long, now + c.i) * long;
            if (deep < 0) continue;
            const X = Math.round(x) + px, Y = Math.round(y) + py;
            const dither = BAYER[((Y & 7) << 3) | (X & 7)];
            if (c.seen < dither) continue;
            const rim = deep < 1;
            if (rim && edge) dot(X, Y, edge);
            else if (c.v > 0.12) dot(X, Y, pick(colours, colours.length * (0.12 + c.v * (0.62 * tone + 0.14 + 0.22 * c.flash)) + (rim ? 1 : 0) + dither - 0.5));
            else if (!rim && tone > 0.5) dot(X, Y, pick(colours, (c.what === "salp" ? 3.2 : colours.length * 0.27) + mine + dither * 0.9)); // asleep, a little of its colour shows
            else dot(X, Y, pick(water, (rim ? 8 : 5.4 + tone + dither * 0.6) + mine * 2));
          }
        }
        // Two eyes at the front, and the head of an arrow where its light will go. In the dark too.
        for (const way of c.what === "string" ? [1, -1] : [1]) {
          if (c.seen < 1) continue;
          const at = (u, v) => [x + (u * cs * way - v * sn) * long, y + (u * sn * way + v * cs) * long];
          for (const v of [-0.2, 0.2]) {
            const [ex, ey] = at(c.what === "string" ? 0.96 : 0.6, v);
            for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) dot(ex + a - 0.5, ey + b - 0.5, c.v > 0.5 ? water[0] : green[4]);
          }
          if (round === 3) continue;
          const ahead = c.what === "string" ? 1.48 : 1.55;
          for (let k = 0; k <= 12; k++) {
            for (const side of [-1, 1]) {
              const [X, Y] = at(ahead - (k / 12) * 0.34, (side * k * 0.36) / 12);
              dot(X, Y, c.v > 0.5 ? speck[0] : green[4]);
              dot(X + 1, Y, c.v > 0.5 ? speck[0] : green[3]);
            }
          }
        }
        if (c === told) ringAround(x, y, long * 1.95);
        else if (playing() && c.arrows > 0.1) for (const side of [-1, 1]) bentArrow(x, y, long * 1.62, side, c.near > 0.3 && side === c.side);
      }
    }
    // Which way a tap on this side turns it.
    function bentArrow(x, y, size, side, bright) {
      const ink = bright ? speck[1] : ember[6];
      for (let a = -0.95; a < 0.1; a += 0.5 / size) dot(x + side * Math.cos(a) * size, y + Math.sin(a) * size, ink);
      for (const [a, b] of [[-2, -2], [-1, -1], [0, 0], [1, -1], [2, -2]]) dot(x + side * size + a, y + size * 0.1 + b + 1, ink);
    }
    // A ring of gold around the one to turn next.
    function ringAround(x, y, size) {
      for (let k = 0; k < 72; k++) {
        const a = (k / 72) * TAU;
        if (Math.sin(now * 3 - (k / 12) * TAU) > -0.6) dot(x + Math.cos(a) * size, y + Math.sin(a) * size, speck[0]);
      }
    }

    // Each ray lights the water, the snow and the bones beside it, and where it gets lost it thins out.
    let shown = 1; // the rays go out while the eye opens
    const strength = (ray, s) => shown * (ray.lost ? Math.max(ray.stopped ? 0.8 : 0.22, 1 - s / (170 * U)) : 1);
    function shineRays() {
      const lay = (x, y, v) => {
        x = Math.round(x);
        y = Math.round(y);
        if (x >= 0 && y >= 0 && x < w && y < h && v > beam[y * w + x]) beam[y * w + x] = v;
      };
      for (const ray of rays) {
        for (let s = 0; s < ray.run; s++) {
          const v = strength(ray, s) * 0.8;
          for (let side = -7; side <= 7; side++) lay(ray.x + ray.dx * s - ray.dy * side, ray.y + ray.dy * s + ray.dx * side, v * (1 - Math.abs(side) / 8));
        }
        if (!ray.lost || !ray.ended) continue;
        const [x, y] = [ray.x + ray.dx * ray.run, ray.y + ray.dy * ray.run];
        for (let b = -9; b <= 9; b++) for (let a = -9; a <= 9; a++) lay(x + a, y + b, shown * (1 - Math.hypot(a, b) / 9));
      }
    }
    function paintRays() {
      for (const ray of rays) {
        const step = 1 / Math.max(Math.abs(ray.dx), Math.abs(ray.dy)); // one pixel further each time
        const [a, b] = Math.abs(ray.dx) > Math.abs(ray.dy) ? [0, 1] : [1, 0]; // to its side
        for (let s = 0; s < ray.run; s += step) {
          const X = Math.round(ray.x + ray.dx * s), Y = Math.round(ray.y + ray.dy * s);
          const v = strength(ray, s);
          if (v < BAYER[((Y & 7) << 3) | (X & 7)]) continue;
          const pulse = (((s - now * 80) % 24) + 24) % 24 < 7; // it can be seen which way it goes
          dot(X, Y, speck[1]);
          for (const side of [-1, 1]) {
            dot(X + a * side, Y + b * side, pulse ? speck[1] : v > 0.6 ? speck[0] : jelly[6]);
            if (pulse && v > 0.4) dot(X + 2 * a * side, Y + 2 * b * side, jelly[6]);
          }
        }
      }
    }
    // In the last round each of the two goals has a ring, which is lit while the light is there.
    function paintGoals() {
      pal.light = got.pal || done ? 0.85 : round === 2 ? 0.5 : 0.12;
      if (round !== 2) return;
      const ring = (x, y, a, b, lit) => {
        for (let k = 0; k < 96; k++) {
          const at = (k / 96) * TAU;
          if (!lit && (k % 8 > 4)) continue;
          const [c, s] = [Math.cos(at), Math.sin(at)];
          behind(x + c * a, y + s * b, lit ? speck[1] : Math.sin(now * 2 - k * 0.2) > 0.3 ? speck[0] : ember[6]);
          if (lit) behind(x + c * (a + 1), y + s * (b + 1), speck[0]);
        }
      };
      ring(...pal.core, pal.R * 1.6, pal.R * 1.5, got.pal);
      ring(giant.x, giant.y + giant.b * 0.2, giant.a * 1.16, giant.b * 1.1, got.eye);
    }

    // ---- the sea around them ------------------------------------------------------
    // Corals: every knot of the little trees is an animal with a green light of its own.
    function paintCorals() {
      for (const tip of floor.tips) {
        const along = Math.sin(now * 1.1 - tip.far * 0.9 + tip.x * 0.05);
        const v = grown(0.3) * (0.75 + 0.35 * along) * (tip.far > 1 ? 1 : 0.6);
        const k = Math.floor(v * 6 - 0.6);
        if (k >= 0) dot(tip.x, tip.y, pick(green, k));
        if (k > 2 && tip.far > 2) dot(tip.x, tip.y - 1, green[k - 2]);
      }
    }

    // Worms: red feathers that come out of their tubes after the second round.
    function worms() {
      for (const o of floor.worms) {
        const out = smooth(1.1 + 0.03 * o.turn, 2, gain);
        const base = 0.4 + out * 1.3 + haloAt(o.x, o.y) + beamAt(o.x, o.y) * 2;
        for (let k = 0; k < o.long * out; k++) {
          const u = k / o.long;
          const bend = Math.sin(now * 0.7 + o.turn + u * 2) * u * 2.2 + u * 1.5;
          const half = Math.round(2.5 * U * Math.sin(Math.PI * clamp(u * 0.86 + 0.12) ** 0.8) * out);
          for (let a = -half; a <= half; a++) {
            // A dark rib in the middle, and light at the tips of the hairs.
            dot(o.x + bend + a, o.y - k, pick(jelly, base + (a === 0 ? -1 : Math.abs(a) === half ? 0.6 : (k & 1) * 0.9 - 0.6) + u));
          }
        }
      }
    }

    // Small fish with lanterns. They keep away from your lamp and from the others.
    const FISH = ["#..####.", ".#######", "#..o#o.."];
    const shoal = Array.from({ length: 13 }, (_, i) => ({
      x: w * (0.5 + 0.2 * r()), y: h * (0.78 + 0.08 * r()), vx: 0, vy: 0, face: 1, turn: r() * TAU, wide: (i % 4 === 3 ? 5 : 8) * Math.min(1, U * 1.1),
    }));
    function fish(dt) {
      const gx = w * (0.56 + 0.3 * Math.sin(now * 0.045 + 0.6)), gy = h * (0.78 + 0.05 * Math.sin(now * 0.083 + 1));
      for (const f of shoal) {
        let ax = (gx + 26 * U * Math.sin(f.turn + now * 0.21) - f.x) * 0.16;
        let ay = (gy + 12 * U * Math.sin(f.turn * 3 + now * 0.27) - f.y) * 0.2;
        const shy = (x, y, far, much) => {
          const dx = f.x - x, dy = f.y - y;
          const d = dx * dx + dy * dy * 3;
          if (d === 0 || d > far * far) return;
          ax += (dx / (d + 8)) * much;
          ay += (dy / (d + 8)) * much;
        };
        for (const o of shoal) shy(o.x, o.y, 14, 22);
        for (const c of crew) shy(c.x, c.y, 30 * U, 260);
        if (lamp.on > 0.2) shy(lamp.x, lamp.y, 60 * U, 900);
        if (kind[clamp((f.y + 12 * U) | 0, 0, h - 1) * w + clamp(f.x | 0, 0, w - 1)] === SAND || f.y > h - 12) ay -= 30;
        f.vx += (ax - f.vx * 0.7) * dt;
        f.vy += (ay - f.vy * 1.4) * dt;
        const over = Math.hypot(f.vx, f.vy * 1.5) / (46 * U);
        if (over > 1) {
          f.vx /= over;
          f.vy /= over;
        }
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.face += clamp(clamp(f.vx / 3, -1, 1) - f.face, -dt * 3, dt * 3);

        const mine = beamAt(f.x, f.y), its = haloAt(f.x, f.y);
        const body = mine > 0.12 ? pick(lampish, Math.min(7, 2 + mine * 6)) : pick(ember, Math.min(5, 1 + its * 8));
        const under = mine > 0.12 ? pick(lampish, Math.min(5, 1 + mine * 4)) : pick(ember, Math.min(3, 1 + its * 5));
        const v = grown(0.8) * 3 + (Math.sin(now * 0.6 + f.turn) > 0.4 ? 0.6 : 0);
        const lantern = v < 0.6 ? under : pick(green, v);
        const wide = Math.max(2, Math.round(f.wide * (0.3 + 0.7 * Math.abs(f.face))));
        for (let b = 0; b < 3; b++) {
          for (let a = 0; a < wide; a++) {
            const from = Math.floor(((a + 0.5) / wide) * 8);
            const c = FISH[b][f.face > 0 ? from : 7 - from];
            if (c !== ".") dot(f.x + a - wide / 2, f.y + b, c === "o" ? lantern : b === 1 ? body : under);
          }
        }
      }
    }

    // ---- the eye --------------------------------------------------------------
    // The dark is somebody. The skin around the eye is folds, seen only in light.
    const [gx, gy] = spot(board.eye);
    const giant = { x: gx, y: gy, a: 45 * B, b: 25 * B, open: 0, lookX: 0, lookY: 0 };
    const SKIN = Math.ceil(128 * U);
    const folds = new Float32Array((2 * SKIN) ** 2);
    const fade = new Float32Array((2 * SKIN) ** 2);
    const lids = [new Float32Array(2 * SKIN), new Float32Array(2 * SKIN)]; // the upper and the lower, for every column
    for (let y = -SKIN; y < SKIN; y++) {
      for (let x = -SKIN; x < SKIN; x++) {
        const i = (y + SKIN) * 2 * SKIN + x + SKIN;
        const far = Math.hypot(x / giant.a, (y - giant.b * 0.25) / giant.b / 1.3);
        // Rolls of skin around the lids. Each is lit on the side of the eye and ends in a crease.
        const at = Math.log(far + 0.3) * 4 + 0.9 * noise(x / (38 * U), y / (30 * U), 6) + 0.1 * noise(x / (13 * U), y / (13 * U), 2);
        const spot = smooth(0.4, 0.55, noise(x / (5 * U), y / (5 * U), 9)) * smooth(1.5, 2.2, far);
        folds[i] = clamp(1 - 0.92 * (at - Math.floor(at)) ** 1.2 + spot * 0.4);
        fade[i] = clamp(1.05 / (1 + Math.max(0, far - 0.95) * 1.5)) * smooth(1, 0.55, Math.hypot(x, y) / SKIN);
      }
    }
    const fromEye = new Float32Array(w * h);
    shine(fromEye, giant.x, giant.y, 10 * U, floor.top, h, 2.6, false);
    const eyeAt = (x, y) => (giant.open > 0.05 ? giant.open * 0.8 * clamp(1.15 - Math.hypot(x - giant.x, y - giant.y) / (170 * U)) : 0);

    let light = done ? null : { x: giant.x, y: giant.y, much: 0 }; // the lost one
    let end = null; // seconds since the last round was solved
    let nextPeek = 14;
    function paintGiant(dt) {
      const g = giant;
      if (end === null && !light) {
        // Later it opens the eye halfway now and then, and looks who is there.
        nextPeek -= dt;
        if (nextPeek < -9) nextPeek = 40;
        g.open = 0.62 * smooth(0, -2, nextPeek) * smooth(-9, -6.5, nextPeek);
      } else if (end === null) {
        // Closed, but it stirs when the ray arrives, a little more in every round.
        const want = won !== null ? 0.16 + 0.12 * round : got.eye ? 0.07 : 0;
        g.open += (want - g.open) * (1 - Math.exp(-dt * 4));
      }
      const [tx, ty] = lamp.on > 0.3 ? [lamp.x - g.x, lamp.y - g.y] : [hero.core[0] - g.x, hero.core[1] - g.y];
      const far = Math.hypot(tx, ty) + 30 * U;
      g.lookX += ((tx / far) * 11 * B - g.lookX) * (1 - Math.exp(-dt * 1.6));
      g.lookY += ((ty / far) * 5 * B - g.lookY) * (1 - Math.exp(-dt * 1.6));

      const { open, a, b } = g;
      const ex = Math.round(g.x), ey = Math.round(g.y);
      const asleep = end === null;
      const leak = asleep ? (light ? 0.95 + 0.2 * Math.sin(now * 1.6) : 0.6) + open * 3 : 0; // without the lost light it only shines back
      const around = Math.max(open, 0.4 + 0.05 * Math.sin(now * 1.6)); // light on the skin
      for (let x = -SKIN; x < SKIN; x++) {
        const bow = Math.max(0, 1 - (x / a) ** 2);
        lids[0][x + SKIN] = b * 0.42 * bow - open * b * 1.12 * bow ** 0.75;
        lids[1][x + SKIN] = b * 0.42 * bow + open * b * 0.6 * bow ** 0.8;
      }
      for (let y = Math.max(-SKIN, -ey); y < Math.min(SKIN, h - ey); y++) {
        for (let x = Math.max(-SKIN, -ex); x < Math.min(SKIN, w - ex); x++) {
          const i = (y + ey) * w + x + ex;
          if (kind[i]) continue;
          const j = (y + SKIN) * 2 * SKIN + x + SKIN;
          const dither = CRISP[(((y + ey) & 7) << 3) | ((x + ex) & 7)];
          if (x > -a && x < a && y > -b * 1.4 && y < b * 1.4) {
            const top = lids[0][x + SKIN], low = lids[1][x + SKIN];
            const bow = 1 - (x / a) ** 2;
            if (y > top && y < low) {
              // A narrow slit shows only the light behind it.
              if (light && 1 - smooth(0.2, 0.5, open) > dither) data[i] = pick(jelly, 6.2 + 3 * bow);
              else data[i] = eyeball(x - g.lookX, y - g.lookY - b * 0.08, y - top, low - y, dither);
              continue;
            }
            if (open > 0.02 && y > top - 1.6 && y < low + 1.2) {
              data[i] = pick(jelly, (got.eye ? 5 : 3) + Math.min(1, open * 2) * 4.6 * bow);
              continue;
            }
            if (leak && Math.abs(y - top) < 0.7) {
              const k = leak * (0.45 + 0.55 * bow) * 7.5 - 1.6 * Math.abs(Math.sin(x * 1.7));
              data[i] = k > 5.2 ? speck[0] : pick(jelly, k + 1);
              continue;
            }
          }
          const k = (around * fade[j] * folds[j] * 7.4 + dither) | 0;
          if (k > 1) data[i] = ember[k > 7 ? 7 : k];
          // In your lamp it is only a grain in the water.
          const mine = beam[i] * fade[j];
          if (mine > 0.1 && k < 2) {
            const v = murk[i] + haloAt(x + ex, y + ey) * 0.82 + beam[i] * 0.42 + (folds[j] - 0.62) * mine * 0.5;
            data[i] = pick(water, v * 8 + dither);
          }
        }
      }
      // A row of lights along its side goes on, far to the left. That is how big it is.
      for (let k = 0; k < 34; k++) {
        const v = open * smooth(0, 1, open * 5 - 1 - k * 0.09) * (0.55 + 0.45 * Math.sin(now * 1.2 - k * 0.4));
        if (v < 0.15) continue;
        const x = g.x - (58 + k * 13) * U, y = g.y + (tall ? 30 : 46) * U + 26 * U * Math.sin(k * 0.13) - k * 1.2 * U;
        const colour = k % 5 ? pick(green, v * 4) : pick(jelly, 4 + v * 4);
        behind(x, y, colour);
        behind(x + 1, y, colour);
        if (k % 5 === 0) behind(x, y + 9 * U, pick(green, v * 2.5));
      }
    }
    // Dark above, in the shadow of the lid, and full of light below, like a lens.
    function eyeball(x, y, fromTop, fromLow, dither) {
      const R = 27 * U;
      const far = Math.hypot(x, y) / R;
      const under = smooth(-1, 10 * U, fromTop) * smooth(-1.5, 3 * U, fromLow);
      if (Math.hypot(x + 9 * U, (y + 9 * U) * 1.3) < 2.6 * U) return lampish[7]; // wet
      if (far > 1) return pick(jelly, under * (2.2 - far) + dither - 0.6);
      if (Math.hypot(x * 0.84, y) < (10.5 + 0.9 * Math.sin(now * 0.8)) * U) return water[0];
      const grain = noise(Math.atan2(y, x) * 6, far * 1.6, 3);
      const v = lerp(0.14, 0.92, smooth(-0.7, 0.85, y / R)) + grain * 0.2 - smooth(0.84, 1, far) * 0.55;
      return pick(jelly, v * (0.3 + 0.7 * under) * 9.6 + dither - 0.3);
    }

    function paintLight(x, y, much) {
      const breath = 0.5 + 0.5 * Math.sin(now * 1.7);
      const size = (4 + 6 * much + breath * 1.6) * Math.max(U, 0.8);
      for (let b = -Math.ceil(size); b <= size; b++) {
        for (let a = -Math.ceil(size); a <= size; a++) {
          const X = Math.round(x) + a, Y = Math.round(y) + b;
          const d = 1 - Math.hypot(a, b) / size;
          if (d > 0 && d * 0.9 * (0.35 + 0.65 * much) > BAYER[((Y & 7) << 3) | (X & 7)]) dot(X, Y, speck[0]);
        }
      }
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) dot(x + a, y + b, speck[1]);
    }

    // All three rounds are solved: it gets quiet, and the eye opens.
    const hush = () => (end === null ? 0 : smooth(0.8, 2.4, end) * (1 - smooth(8, 12, end)));
    function finale(dt) {
      if (end === null) return;
      end += dt;
      giant.open = Math.max(0.16 * smooth(0, 0.8, end), smooth(1.4, 4.2, end)) * (1 - smooth(8.8, 12, end));
      if (light) {
        // It lies deep in the eye, comes up out of it, and is let go.
        const up = smooth(4.5, 7, end);
        light.much = up;
        light.x = lerp(giant.x + giant.lookX * 1.25, lerp(giant.x, w / 2, 0.48), up);
        light.y = lerp(giant.y + giant.lookY * 1.25 + giant.b * 0.07, giant.y + 14 * U, up) - Math.sin(up * Math.PI) * 16 * U;
        if (end > 7.4) {
          found?.(light.x, light.y);
          light = null;
        }
      }
      if (end > 14) {
        end = null;
        nextPeek = 40;
      }
    }

    // ---- small things -------------------------------------------------------
    const flakes = Array.from({ length: Math.round((FLAKES * w * h) / 144000) }, () => {
      let x, y;
      do [x, y] = [r() * w, r() * h];
      while (noise(x / 46, y / 46, 2) < r() * 0.9 - 0.45); // in drifts, not evenly
      return { x, y, near: r() ** 2, sway: r() * TAU };
    });
    const out = [0, 0];
    function snow(dt) {
      for (const f of flakes) {
        flow(f.x, f.y, out);
        f.x += (out[0] * 0.5 + Math.sin(now * 0.5 + f.sway)) * dt * (0.5 + f.near);
        f.y += (out[1] * 0.5 + 4 + 5 * f.near) * dt;
        if (f.y >= h) f.y -= h;
        if (f.y < 0) f.y += h;
        if (f.x >= w) f.x -= w;
        if (f.x < 0) f.x += w;
        const i = (f.y | 0) * w + (f.x | 0);
        const mine = beam[i], its = haloAt(f.x, f.y) + eyeAt(f.x, f.y);
        const v = (mine * 1.15 + its * 0.62) * (0.42 + 0.75 * f.near);
        if (v < 0.24) continue;
        const colour = mine > its * 0.6 ? lampish[Math.min(8, (v * 9.5) | 0)] : ember[Math.min(7, (2 + v * 7) | 0)];
        data[i] = colour;
        if (f.near > 0.72 && (f.x | 0) < w - 1) data[i + 1] = colour;
        if (f.near > 0.9 && i + w + 1 < data.length) data[i + w] = data[i + w + 1] = colour;
      }
    }

    // Lights far out in the black. They answer a ring, each in its own time, and now and then one
    // shows itself for no reason. There are more of them after every round.
    const SHAPES = [[[0, 0]], [[0, 0], [2, 0], [4, 0]], [[0, 0], [1, -1], [2, -1], [3, 0]], [[0, 0], [0, 2]], [[0, 0], [2, 1], [4, 1], [6, 0]]];
    const eyes = Array.from({ length: Math.round((56 * w * h) / 144000) }, () => {
      let x, y;
      do [x, y] = [r() * w, h * (0.03 + 0.95 * r())];
      while (kind[(y | 0) * w + (x | 0)] || haloAt(x, y) > 0.55 * r());
      return { x, y, shape: SHAPES[(r() * SHAPES.length) | 0], warm: r() < 0.25, wait: 2 + r() * 50, v: 0, to: 0, near: 0.45 + 0.55 * r() };
    });
    function farLights(dt) {
      const many = eyes.length * (0.15 + 0.28 * gain);
      for (let i = 0; i < many; i++) {
        const e = eyes[i];
        e.wait -= dt;
        if (e.wait < 0) {
          e.to = 1;
          e.wait = 22 + r() * 50;
        }
        e.v += (e.to - e.v) * (1 - Math.exp(-dt * (e.to ? 5 : 0.8)));
        if (e.v > 0.9) e.to = 0;
        const k = Math.floor(e.v * e.near * 5.4) - 1;
        if (k < 0) continue;
        for (const [a, b] of e.shape) behind(e.x + a, e.y + b, e.warm ? jelly[Math.min(8, k + 3)] : green[Math.min(4, k)]);
      }
    }
    // Sparks of plankton where the lamp stirs the water.
    const sparks = Array.from({ length: 110 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, age: 9, life: 1 }));
    let next = 0;
    const spark = (x, y, vx, vy) => {
      Object.assign(sparks[next++ % sparks.length], { x, y, vx, vy, age: 0, life: 0.9 + r() * 1.3 });
    };
    function plankton(dt) {
      for (const s of sparks) {
        if (s.age > s.life) continue;
        s.age += dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= 1 - dt * 2;
        s.vy *= 1 - dt * 2;
        const v = Math.min(1, s.age * 9) * (1 - s.age / s.life);
        if (v <= 0) continue;
        dot(s.x, s.y, pick(green, v * 5));
        if (v > 0.6) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(s.x + a, s.y + b, green[1]);
      }
    }
    // What comes out of the vent: slow dark billows, a little lighter on the side of the jelly.
    const LONG = 34; // seconds one of them lives
    const puffs = Array.from({ length: 34 }, (_, i) => ({ age: (i * LONG) / 34, seed: r() * 9, side: (r() - 0.5) * 0.9 }));
    function smoke(dt) {
      for (const p of puffs) p.age = (p.age + dt) % LONG;
      puffs.sort((a, b) => b.age - a.age);
      for (const p of puffs) {
        const u = p.age / LONG;
        const x = floor.vent[0] + (Math.sin(u * 5 + p.seed * 0.3 + now * 0.05) * 9 * u + 22 * u * u + p.side * (2 + 12 * u)) * U;
        const y = floor.vent[1] - 118 * U * u ** 0.85;
        const size = (1.6 + 13 * u ** 0.8) * U;
        const lit = (0.42 + haloAt(x, y) * 1.5) * (1 - smooth(0.55, 1, u));
        for (let py = Math.max(0, Math.ceil(y - size)); py < Math.min(h, y + size); py++) {
          for (let px = Math.max(0, Math.ceil(x - size)); px < Math.min(w, x + size); px++) {
            const a = (px - x) / size, b = (py - y) / size;
            const d = a * a + b * b;
            if (d > 1 || kind[py * w + px]) continue;
            const i = ((py & 7) << 3) | (px & 7);
            if (1 - d < smooth(0.45, 1, u) * 1.4 * BAYER[i]) continue;
            const v = lit * (0.5 + 0.34 * a - 0.24 * b) + beam[py * w + px] * 0.6;
            data[py * w + px] = water[clamp((v * 6 + CRISP[i]) | 0, 1, 7)];
          }
        }
      }
    }
    // ---- putting it on the picture --------------------------------------------
    const sum = new Float32Array(w * h);
    const lace = new Float32Array(w * h);
    const film = Float32Array.from({ length: 1024 }, (_, i) => 1 - Math.exp((-1.45 * (i + 0.5)) / 256)); // bright spots level off
    function develop([x0, y0, x1, y1], far) {
      for (let y = y0; y < y1; y++) {
        const b = (y & 7) << 3;
        for (let x = x0; x < x1; x++) {
          const i = y * w + x;
          const s = sum[i], f = lace[i];
          if (s + f === 0) continue;
          sum[i] = lace[i] = 0;
          if (far ? kind[i] : front[i]) continue;
          const v = film[Math.min(1023, (s + f) * (1 + beam[i] * (far ? 3 : 0.7)) * 256) | 0];
          const dither = CRISP[b + (x & 7)];
          if (f > s * 0.8) {
            const k = (v * 7.6 + dither - 0.5) | 0;
            if (k > 0) data[i] = frill[k > 7 ? 6 : k - 1];
          } else {
            const k = (v * 10.8 + dither - 0.5) | 0;
            if (k > 0) data[i] = jelly[k > 10 ? 9 : k - 1];
          }
        }
      }
    }

    function paintWater() {
      const [cx, cy] = hero.core;
      const deepest = water.length - 1;
            const at = lamp.on > 0.01 ? lamp : { x: cx, y: cy };
      const open = giant.open;
      const bones = 0.7 + 0.17 * gain; // after every round the light gets a little further
      for (let y = 0; y < h; y++) {
        const b = (y & 7) << 3;
        const dy2 = (y - cy) * (y - cy) * 0.9;
        for (let x = 0, i = y * w; x < w; x++, i++) {
          const mine = beam[i];
          if (kind[i] === 0) {
            const d = ((x - cx) * (x - cx) + dy2) * perStep;
            const v = murk[i] + (d < STEPS ? halo[d | 0] * 0.82 * glow : 0) + mine * 0.42;
            const k = (v * deepest + SOFT[b + (x & 7)]) | 0;
            data[i] = water[k > deepest ? deepest : k];
            continue;
          }
          const v = warm[i] * glow * bones + fromEye[i] * open;
          const dither = CRISP[b + (x & 7)];
          if (mine > 0.02) {
            const dx = at.x - x, dy = at.y - y, dz = 44 * U;
            const facing = (nx[i] * dx + ny[i] * dy + nz[i] * dz) / Math.sqrt(dx * dx + dy * dy + dz * dz);
            const m = mine * pale[i] * (0.16 + 0.95 * (facing > 0 ? facing : 0));
            if (m > v * 0.7) {
              const k = ((m + v * 0.4) * 8 + dither) | 0;
              data[i] = kind[i] === CORAL ? jelly[k > 8 ? 8 : k] : lampish[k > 8 ? 8 : k];
              continue;
            }
          }
          const k = (v * 7 + dither) | 0;
          data[i] = kind[i] === CORAL && k > 0 ? jelly[k > 7 ? 7 : k] : ember[k > 7 ? 7 : k];
        }
      }
    }

    // Everything has been going on for a while already.
    hero.settle();
    for (const o of others) o.settle();
    for (let i = 0; i < 260; i++) {
      now = i * 0.05 - 13;
      stir(0.05);
      for (const j of jellies) j.step(now, 0.05, flow, calm);
    }
    now = 0;
    fromHero(floor.top, h);
    deal();
    for (const c of crew) [c.seen, c.angle] = [1, c.aim];
    if (done) for (const [c, face] of ways[0]) [c.face, c.angle] = [face, (c.aim = (face * TAU) / 8)];

    // ---- what the page asks ---------------------------------------------------------
    let helped = 0;
    const HELP = [
      ["turn the creatures, lead the light to the eye", "tap the left or the right of one to turn it that way"],
      ["lead the light around the bone to the eye", "follow the ray to where it gets lost. you can drag them round too"],
      ["light both at once: the eye and the small jellyfish", "the long one shines from both ends, one end for each ring"],
    ];
    const NAMES = { angel: "one with wings", comb: "green one", salp: "striped one", fish: "little fish", squid: "squid", string: "long one" };
    const TIMES = ["", "once", "twice", "three times", "four times"];
    return {
      frame(t, dt, pointer) {
        now = t;
        const slow = dt / calm;
        stir(slow);
        for (const j of jellies) j.step(t, dt, flow, calm);
        finale(dt);
        const quiet = hush();
        shown = 1 - quiet;
        hero.light = 1 - 0.55 * quiet;
        glow = (0.84 + 0.2 * squeeze(hero.beat - 0.08) + 0.06 * gain) * (1 + hero.flash * 0.35) * (1 - 0.5 * quiet);

        if (pointer) {
          [lamp.x, lamp.y] = [pointer.x, pointer.y];
          for (let n = Math.min(30, Math.hypot(pointer.dx, pointer.dy)) * 0.12 + r(); n > 1; n--) {
            const back = r(), a = r() * TAU, far = r() * 20 * U;
            spark(
              pointer.x - pointer.dx * back + Math.cos(a) * far, pointer.y - pointer.dy * back + Math.sin(a) * far,
              Math.cos(a) * 9 + pointer.dx, Math.sin(a) * 9 + pointer.dy
            );
          }
        }
        lamp.on = clamp(lamp.on + (pointer ? dt * 4 : -dt * 0.9));
        handle(pointer, dt);
        follow(dt);
        rounds(dt);

        beam.fill(0);
        if (lamp.on > 0.01) shineLamp();
        for (const ring of rings) {
          const before = ringSize(ring.age);
          ring.age += dt;
          const after = ringSize(ring.age);
          shineRing(ring);
          for (const e of eyes) {
            const d = Math.hypot(e.x - ring.x, e.y - ring.y);
            if (d >= before && d < after) e.wait = 0.1 + r() * 1.3;
          }
        }
        if (rings.length && rings[0].age > 5) rings.shift();
        shineRays();
        others[1].light = others[2].light = 0.08 + 0.1 * gain;
        for (let i = 0; i < 5; i++) {
          fromHero(row, row + 1);
          row = row + 1 < h ? row + 1 : floor.top;
        }

        paintWater();
        paintGiant(dt);
        farLights(slow);
        paintGoals();
        for (const o of others) {
          o.draw(sum, lace, w, h, t);
          develop(o.box, true);
        }
        smoke(slow);
        paintCorals();
        snow(slow);
        hero.draw(sum, lace, w, h, t);
        develop(hero.box, false);
        fish(dt);
        worms();
        paintRays();
        paintCrew(dt);
        plankton(dt);
        if (light && end !== null && end > 1.8) paintLight(light.x, light.y, light.much);
        pic.show();
      },
      press(x, y) {
        const c = touched(x, y);
        if (!c) return ringFrom(x, y, 0.45);
        held = { c, x, y, dragged: false };
        turn(c, x < c.x ? -1 : 1);
      },
      goal: () => ({ round, of: 3, part: won !== null || round === 3 ? 1 : part }),
      help(level) {
        helped = level;
        if (round > 2 || won !== null) return "";
        if (level < 2) return HELP[round][level];
        const next = playing() && nextStep();
        return next ? `tap the ${NAMES[next.c.what]} ${TIMES[Math.abs(next.by)]}, on the ${next.by < 0 ? "left" : "right"}` : HELP[round][0];
      },
      demo() {
        const next = playing() && nextStep();
        if (!next) return null;
        const x = next.c.x + Math.sign(next.by) * SIZE * 0.5, { y } = next.c;
        const way = [[x + 24, y + 22], [x, y + 3]];
        for (let n = 0; n < Math.abs(next.by); n++) way.push([x, y + 1, true], [x, y + 1, false], [x + 1, y + 6]);
        return way;
      },
      again() {
        for (const c of crew) turn(c, steps(c, c.start));
      },
    };
  }

  MOTES.add({ id: "deep", title: "where the light runs out", glow: "#ffa78f", open });
})();
