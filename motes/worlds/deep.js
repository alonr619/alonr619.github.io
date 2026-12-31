// The deep sea, where everything makes its own light. A big jellyfish hangs over the bones of a
// whale and is the only lamp there is, until you bring yours: the pointer is a submersible's beam.
// Six others are asleep in the dark. Your light wakes one if it rests on it for a moment, and when
// all are awake the dark itself opens an eye.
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
  const LAMP_SIZE = 58; // how far your lamp reaches, in art pixels
  const PATIENCE = 1.5; // seconds your light has to rest on a sleeper
  const VISITS = [16, 42]; // seconds until the first ribbon of lights passes, and from one to the next

  // Every colour there is, from dark to light.
  const WATER = [
    "#020308", "#03060d", "#040b13", "#06121a", "#081b21", "#0b262a", "#103433", "#17443e", "#22574b",
  ];
  const JELLY = [
    "#1c0d18", "#351322", "#561e2d", "#7f2f39", "#ab4642", "#d0654d", "#ea8c63", "#f6b485", "#fcd8b3", "#fff3df",
  ];
  const FRILL = ["#2a1020", "#54203a", "#8d3f4e", "#c26c6b", "#e39c8f", "#f5c8b4", "#fdeada"];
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

  // ---- the sea floor ------------------------------------------------------
  // For every pixel: what it is, which way it faces, how far forward it is and how pale it is.
  function paintFloor(w, h, U, tall) {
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
      floor.worms.push({ x: tx, y: ty, long: size * 0.34 + 2, out: 0, turn: r() * TAU });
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

  function makeJelly({ x, y, size: R, lean, pitch, seed, arms, threads, knots }) {
    const r = random(seed);
    const OVER = 1.08; // the scallops reach this far past the edge of the bell, which is 1
    const rows = Math.ceil(R * 2.2);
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
        const dx = x[i] - x[i - 1], dy = y[i] - y[i - 1];
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        if (d > link) {
          x[i] = x[i - 1] + (dx / d) * link;
          y[i] = y[i - 1] + (dy / d) * link;
        }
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
        const ix = Math.floor(x), iy = Math.floor(y);
        if (ix < 0 || iy < 0 || ix >= w - 1 || iy >= h - 1) return;
        const fx = x - ix, fy = y - iy, i = iy * w + ix;
        into[i] += v * (1 - fx) * (1 - fy);
        into[i + 1] += v * fx * (1 - fy);
        into[i + w] += v * (1 - fx) * fy;
        into[i + w + 1] += v * fx * fy;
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
        while (every < 32 && (TAU * radius * every * 2) / AROUND < 1) every *= 2;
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
        const steps = Math.ceil(length * 3.4);
        for (let k = 0; k < steps; k++) {
          const u = k / steps;
          const i = Math.min(n - 1, (u * n) | 0);
          const g = u * n - i;
          const i2 = Math.min(n, i + 2);
          let tx = lerp(c.x[i + 1] - c.x[i], c.x[i2] - c.x[i + 1], g);
          let ty = lerp(c.y[i + 1] - c.y[i], c.y[i2] - c.y[i + 1], g);
          const l = Math.sqrt(tx * tx + ty * ty) || 1;
          tx /= l;
          ty /= l;
          const mx = lerp(c.x[i], c.x[i + 1], g), my = lerp(c.y[i], c.y[i + 1], g);
          const wide = R * 0.2 * smooth(0, 0.2, u) * (1 - u) ** 0.65 * (1 + 0.3 * Math.sin(u * 11 + c.twist)) + 0.5;
          const face = 0.45 + 0.55 * Math.abs(Math.cos(u * 4 + c.twist + t * 0.12)); // it turns as it hangs
          const v = (c.near ? 0.3 : 0.17) * all * (1 - 0.72 * u) * (0.7 + 0.8 * wave(0.5 + u * 2.6));
          soft(lace, mx, my, v * 0.5);
          for (let side = -1; side <= 1; side += 2) {
            const turn = ((u * length) / (R * 0.15)) * TAU + side * 1.3 + c.twist + t * 0.4;
            const fx = Math.cos(turn), fy = Math.sin(turn);
            for (let q = 1; q <= 3; q++) {
              const far = side * wide * face * (q === 3 ? 0.95 : q * 0.33) + wide * 0.13 * q * fx;
              const on = wide * 0.15 * q * fy;
              soft(lace, mx - ty * far + tx * on, my + tx * far + ty * on, v * (q === 3 ? 0.55 : 0.2));
            }
          }
        }
      }
    };
    return self;
  }

  MOTES.add({
    id: "deep",
    title: "where the light runs out",
    hint: "stay a little, the dark is only asleep",
    glow: "#ffa78f",

    open(canvas, { w, h, reduced, done, found }) {
      const pic = screen(canvas);
      const { data } = pic;
      const tall = h > w;
      const U = Math.min(h / 300, w / 250); // sizes are for a window 300 high
      const calm = reduced ? 1.8 : 1;
      const floor = paintFloor(w, h, U, tall);
      const { kind, front, pale, nx, ny, nz, z } = floor;
      const r = random(5);
      let now = 0;

      const hero = makeJelly({
        x: w / 2 - (tall ? 6 : 42) * U, y: h * (tall ? 0.25 : 0.32), size: 63 * U, lean: -0.28, pitch: 0.4,
        seed: 3, arms: 4, threads: 24, knots: 26,
      });
      hero.beat = 0.62;
      const others = (tall ? [[0.84, 0.1, 11], [0.1, 0.55, 6], [0.95, 0.4, 5]] : [[0.88, 0.16, 15], [0.05, 0.12, 7], [0.66, 0.09, 6]])
        .map(([x, y, size], i) =>
          makeJelly({
            x: x * w, y: y * h, size: size * U, lean: [0.25, 0.3, -0.35][i], pitch: 0.4, seed: i + 20, arms: 3, threads: 8, knots: 9,
          })
        );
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
        let u = 2.5 + 4 * Math.sin(y * 0.03 + now * 0.19) + 4 * Math.sin(x * 0.021 - y * 0.017 + now * 0.11);
        let v = 3.5 * Math.sin(x * 0.034 - now * 0.17 + 2) + 2 * Math.sin(y * 0.027 + x * 0.012 + now * 0.13);
        for (const e of whirls) {
          if (e.turn === 0) continue;
          const dx = x - e.x, dy = y - e.y;
          const k = e.turn / (dx * dx + dy * dy + 160);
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
            vx: -s * 13 * U, vy: c * 13 * U, turn: side * 330 * U,
          }));
        }
        // Whoever is awake answers the beat, one after the other.
        for (const s of sleepers) if (s.up) s.wait = 0.5 + 0.42 * s.turn;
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
        const fall = 1 / (125 * U) ** 2;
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

      // Your lamp and the rings of light, for every pixel.
      const beam = new Float32Array(w * h);
      const beamAt = (x, y) => beam[clamp(y | 0, 0, h - 1) * w + clamp(x | 0, 0, w - 1)];
      const lamp = { x: w / 2, y: h / 2, on: 0 };
      const source = tall ? [w * 1.1, -h * 0.12] : [w * 0.97, -h * 0.3];
      const rings = [];
      function shineLamp() {
        const reach = LAMP_SIZE * Math.max(U, 0.8);
        const [ox, oy] = source;
        const long = Math.hypot(lamp.x - ox, lamp.y - oy);
        const ux = (lamp.x - ox) / long, uy = (lamp.y - oy) / long;
        const x0 = Math.max(0, Math.floor(Math.min(lamp.x, ox) - reach)), x1 = Math.min(w, Math.ceil(Math.max(lamp.x, ox) + reach));
        const y1 = Math.min(h, Math.ceil(lamp.y + reach));
        for (let y = 0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const px = x - ox, py = y - oy;
            const along = (px * ux + py * uy) / long;
            const side = 1 - Math.abs(px * uy - py * ux) / (3 + reach * 0.86 * along);
            let v = 0;
            if (side > 0 && along < 1.3) {
              v = Math.min(1, side * 2.2) * (along < 1 ? 0.1 + 0.3 * along * along : 0.4 * Math.max(0, 1 - (along - 1) * 3.4));
            }
            const d = ((x - lamp.x) ** 2 + (y - lamp.y) ** 2) / (reach * reach);
            if (d < 1) v = Math.max(v, (1 - d) * (1.35 - 0.35 * d));
            beam[y * w + x] = v * lamp.on;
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

      // ---- the six who are asleep -------------------------------------------
      // `up`: awake. `stir`: how far your light has woken it. `v`: how brightly it glows now.
      const sleeper = (x, y) => ({ x, y, up: !!done, stir: 0, v: 0, flash: 0, wait: -1, blink: 0, next: 0, turn: 0, since: done ? 60 : 0 });
      const wormHead = floor.worms[4];
      const fan = floor.tips.find((t) => t.far === 2);
      const nook = floor.place([58, 20, 0]); // between the ribs
      const feathers = sleeper(wormHead.x, wormHead.y - 3);
      const corals = sleeper(fan.x, fan.y);
      const squid = Object.assign(sleeper(nook[0], nook[1]), { vx: 0, vy: 0, aim: 0.25, goal: 0, home: [nook[0], nook[1]] });
      const string = tall ? sleeper(w * 0.13, h * 0.42) : sleeper(w * 0.15, h * 0.42);
      const medusa = sleeper(others[0].x, others[0].y);
      const school = tall ? sleeper(w * 0.24, h * 0.7) : sleeper(w * 0.35, h * 0.87);
      const sleepers = [corals, school, string, medusa, squid, feathers];
      sleepers.forEach((s, i) => {
        s.turn = i;
        s.next = 2.5 + i * 2.3;
      });
      const awake = () => sleepers.reduce((n, s) => n + s.up, 0);

      function tend(dt) {
        const reach = Math.max(27 * U, 20);
        for (const s of sleepers) {
          s.flash *= Math.exp(-dt / 1.3);
          s.blink = Math.max(0, s.blink - dt / 1.6);
          if (s.up) {
            s.since += dt;
            s.wait -= dt;
            if (s.wait < 0 && s.wait > -dt) s.flash = Math.max(s.flash, 0.6);
            s.v = smooth(0, 2.5, s.since) * (0.5 + 0.5 * s.flash);
            continue;
          }
          // A tiny blink in its sleep shows where to look.
          s.next -= dt;
          if (s.next < 0) {
            s.blink = 1;
            s.next = 9 + 5 * r();
          }
          const near = lamp.on > 0.3 && Math.hypot(lamp.x - s.x, lamp.y - s.y) < reach;
          s.stir = clamp(s.stir + (near ? dt / PATIENCE : -dt / 7));
          s.v = Math.max(0.28 * Math.sin(s.blink * Math.PI), s.stir * (0.4 + 0.12 * Math.sin(now * 4)));
          if (s.stir === 1) {
            s.up = true;
            s.flash = 1;
            ringFrom(s.x, s.y, 0.6);
          }
        }
        if (medusa.up) [medusa.x, medusa.y] = others[0].core;
        others.forEach((o, i) => {
          o.light = i ? 0.1 + 0.3 * smooth(0, 4, medusa.since - i) : 0.05 + 0.75 * medusa.v;
          if (!i) o.flash = medusa.flash * 0.6;
        });
      }

      // Corals: every knot of the little trees is an animal with a green light of its own.
      function paintCorals() {
        for (const tip of floor.tips) {
          const along = Math.sin(now * 1.1 - tip.far * 0.9 + tip.x * 0.05);
          const v = corals.v * (0.75 + 0.35 * along) * (tip.far > 1 ? 1 : 0.6);
          const k = Math.floor(v * 6 - 0.6);
          if (k >= 0) dot(tip.x, tip.y, pick(green, k));
          if (k > 2 && tip.far > 2) dot(tip.x, tip.y - 1, green[k - 2]);
        }
      }

      // Worms: red feathers that come out of their tubes. They pull them in again if you rush at them.
      function worms(dt) {
        for (const o of floor.worms) {
          const near = lamp.on > 0.3 && Math.hypot(lamp.x - o.x, lamp.y - o.y) < 28 * U && hurry > 26;
          o.out = clamp(o.out + (near ? -dt * 3 : (feathers.up ? 1.2 : feathers.stir * 0.5) > o.out ? dt * 0.35 : -dt * 0.3));
          const long = (0.35 + 0.65 * smooth(0, 1, o.out)) * o.long * (feathers.v > 0.05 || o.out > 0.02 ? 1 : 0);
          const base = 0.6 + feathers.v * 4.6 + haloAt(o.x, o.y) * 2 + beamAt(o.x, o.y) * 2;
          for (let k = 0; k < long; k++) {
            const u = k / o.long;
            const bend = Math.sin(now * 0.7 + o.turn + u * 2) * u * 2.2 + u * 1.5;
            const half = Math.round(1.7 * U * Math.sin(Math.min(1, u * 1.3 + 0.25) * 2.6) * o.out);
            for (let a = -half; a <= half; a++) {
              dot(o.x + bend + a, o.y - k, pick(jelly, base - Math.abs(a) * 0.9 + (a > 0 ? 0.8 : 0) + u * 1.5));
            }
          }
        }
      }

      // Small fish with lanterns. Asleep they hang in the water; awake they dodge a lamp that rushes
      // at them, and come to look at one that waits.
      const FISH = [["#..####.", ".#######", "#..o#o.."], [".##.", "####", ".oo."]];
      const shoal = Array.from({ length: 13 }, (_, i) => ({
        x: school.x + (r() - 0.5) * 44 * U, y: school.y + (r() - 0.5) * 22 * U, vx: 0, vy: 0, face: 1, turn: r() * TAU, small: i % 4 === 3,
      }));
      let hurry = 0; // how fast the lamp has been moving
      function fish(dt) {
        const up = school.up;
        const gx = up ? w * (0.56 + 0.3 * Math.sin(now * 0.045 + 0.6)) : school.x;
        const gy = up ? h * (0.66 + 0.1 * Math.sin(now * 0.083 + 1)) : school.y;
        for (const f of shoal) {
          let ax = (gx + 26 * U * Math.sin(f.turn + now * (up ? 0.21 : 0.02)) - f.x) * (up ? 0.16 : 0.05);
          let ay = (gy + 14 * U * Math.sin(f.turn * 3 + now * (up ? 0.27 : 0.03)) - f.y) * (up ? 0.2 : 0.05);
          for (const o of shoal) {
            const dx = f.x - o.x, dy = f.y - o.y;
            const d = dx * dx + dy * dy * 3;
            if (o !== f && d < 200) {
              ax += (dx / (d + 8)) * 22;
              ay += (dy / (d + 8)) * 22;
            }
          }
          if (up && lamp.on > 0.2) {
            const dx = f.x - lamp.x, dy = f.y - lamp.y;
            const d = Math.hypot(dx, dy) + 1;
            const shy = clamp(hurry / 60);
            if (d < 75 * U) {
              const push = shy > 0.25 ? 170 * shy * (1 - d / (75 * U)) : 20 * (d < 20 * U ? 1 : -1);
              ax += (dx / d) * push;
              ay += (dy / d) * push;
            } else if (shy < 0.2 && d < 190 * U) {
              ax -= (dx / d) * 9;
              ay -= (dy / d) * 9;
            }
          }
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
          const v = school.v * 5 + (up && Math.sin(now * 0.6 + f.turn) > 0.4 ? 0.6 : 0);
          const lantern = v < 0.6 ? under : pick(green, v);
          const picture = FISH[f.small || U < 0.72 ? 1 : 0];
          const across = picture[0].length;
          const wide = Math.max(2, Math.round(across * (0.3 + 0.7 * Math.abs(f.face))));
          for (let b = 0; b < 3; b++) {
            for (let a = 0; a < wide; a++) {
              const from = Math.floor(((a + 0.5) / wide) * across);
              const c = picture[b][f.face > 0 ? from : across - 1 - from];
              if (c !== ".") dot(f.x + a - wide / 2, f.y + b, c === "o" ? lantern : b === 1 ? body : under);
            }
          }
        }
      }

      // A siphonophore: a colony like a string of lanterns. Asleep it is rolled up; awake the first
      // one swims and pulls the others along behind it.
      const lanterns = chain(tall ? 44 : 60, (tall ? 44 : 60) * 3.5 * U);
      for (let i = 0; i < lanterns.count; i++) {
        const a = i * 0.42;
        const far = (2 + i * 0.22) * U;
        lanterns.x[i] = string.x + Math.cos(a) * far * 1.15;
        lanterns.y[i] = string.y + Math.sin(a) * far;
      }
      let heading = 2.2;
      function siphonophore(dt) {
        const { x, y, count, link } = lanterns;
        if (string.up) {
          const gx = w * (0.3 + 0.27 * Math.sin(now * 0.05 + 2.4)), gy = h * (0.42 + 0.34 * Math.sin(now * 0.037 + 0.5));
          const want = Math.atan2(gy - y[0], gx - x[0]) + 0.9 * Math.sin(now * 0.33);
          heading += clamp(((want - heading + Math.PI * 5) % TAU) - Math.PI, -1, 1) * dt * 0.6;
          const speed = 15 * U * smooth(0.5, 5, string.since) / calm;
          x[0] += Math.cos(heading) * speed * dt;
          y[0] += Math.sin(heading) * speed * dt;
          for (let i = 1; i < count; i++) {
            const dx = x[i] - x[i - 1], dy = y[i] - y[i - 1];
            const d = Math.sqrt(dx * dx + dy * dy) || 1;
            if (d > link) {
              x[i] = x[i - 1] + (dx / d) * link;
              y[i] = y[i - 1] + (dy / d) * link;
            }
            flow(x[i], y[i], out);
            x[i] += out[0] * dt * 0.22;
            y[i] += out[1] * dt * 0.22;
          }
        }
        const v = string.v;
        for (let i = count - 1; i >= 0; i--) {
          const mine = beamAt(x[i], y[i]);
          const wave = 0.5 + 0.5 * Math.sin(i * 0.3 - now * 1.5);
          const k = v * (4.4 + 2.6 * wave) - (i / count) * 0.8;
          const stem = k > 1.5 ? jelly[2] : mine > 0.1 ? pick(lampish, 1.4 + mine * 4) : 0;
          if (stem) {
            behind(x[i], y[i], stem);
            if (i) behind((x[i] + x[i - 1]) / 2, (y[i] + y[i - 1]) / 2, stem);
          }
          if (i % 3) continue;
          const long = string.up ? 3 + ((i * 7) % 5) : 0;
          for (let q = 1; q <= long; q++) {
            if (q % 2 && k > 2.4) behind(x[i] + Math.sin(now * 0.8 + i + q * 0.4) * 0.8, y[i] + q + 1, frill[q > 4 ? 0 : 1]);
          }
          if (k > 0.9) {
            const colour = i < 4 ? pick(green, k * 0.7) : pick(jelly, k + 1.2);
            behind(x[i], y[i], colour);
            behind(x[i] + 1, y[i], colour);
            if (string.up) behind(x[i], y[i] + 1, i < 4 ? green[1] : pick(jelly, k - 0.8));
          }
        }
      }

      // A squid that hides between the ribs. Its skin is a picture that never stays the same.
      function paintSquid(dt) {
        const s = squid;
        if (s.up) {
          const t = s.since;
          // It hangs still, then lets itself be pushed to another place by one jet of water.
          s.goal -= dt;
          if (s.goal < 0) {
            s.goal = 7 + 5 * r();
            s.home = [w * (tall ? 0.45 + 0.45 * r() : 0.6 + 0.3 * r()), h * (tall ? 0.64 + 0.1 * r() : 0.56 + 0.14 * r())];
          }
          const far = Math.hypot(s.home[0] - s.x, s.home[1] - s.y);
          const jet = Math.max(0, Math.sin(now * 1.9)) ** 3 * smooth(0, 2, t) * Math.min(1, far / 30) * 34;
          s.vx += (((s.home[0] - s.x) / (far + 1)) * jet - s.vx * 0.9) * dt;
          s.vy += (((s.home[1] - s.y) / (far + 1)) * jet + Math.sin(now * 0.7) * 1.4 - s.vy * 0.9) * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.aim += clamp((Math.abs(s.vx) > 1.5 ? Math.sign(s.vx) : Math.sign(s.aim)) - s.aim, -dt, dt);
        }
        // It swims with its tail first: `aim` 1 is tail to the right.
        const side = Math.abs(s.aim) < 0.3 ? 0.3 * (Math.sign(s.aim) || 1) : s.aim;
        const long = 26 * U;
        const tilt = clamp(s.vy * 0.05 - 0.12, -0.5, 0.5);
        const reach = Math.ceil(long * 1.1);
        const mode = (now / 6) % 3; // stripes, then spots, then a blush
        for (let py = -reach; py <= reach; py++) {
          for (let px = -reach; px <= reach; px++) {
            const X = Math.round(s.x) + px, Y = Math.round(s.y) + py;
            if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
            const i = Y * w + X;
            if (s.up ? front[i] : z[i] > nook[2] + 2) continue;
            const a = px / side;
            const u = 0.42 - (a * Math.cos(tilt) + py * Math.sin(tilt)) / long; // 0 at the tail, 1 where the arms begin
            const v = (py * Math.cos(tilt) - a * Math.sin(tilt)) / long;
            if (u < -0.02 || u > 1.55) continue;
            let half;
            if (u < 0.7) half = 0.155 * Math.sin(Math.min(1, u / 0.62 + 0.04) * 1.75);
            else if (u < 0.95) half = 0.1 + 0.03 * Math.sin((u - 0.7) * 12);
            else half = 0;
            const fin = u < 0.4 ? 0.3 * Math.sin((u / 0.4) * Math.PI) ** 0.8 + 0.02 * Math.sin(u * 30 - now * 3) : 0;
            let tone = -1;
            if (Math.abs(v) < half) tone = 0.75 - (v / half) * 0.35;
            else if (Math.abs(v) < fin) tone = 0.35;
            else if (u >= 0.95) {
              // Eight arms, held together like a brush.
              const wave = Math.sin(u * 7 - now * 1.6) * 0.03 * (u - 0.9) * 4;
              const lane = (v - wave) / (0.05 + (u - 0.95) * 0.12);
              if (Math.abs(lane) < 1.6 && Math.abs(lane * 1.5 - Math.round(lane * 1.5)) < 0.3 && u < 1.5 - Math.abs(lane) * 0.12) tone = 0.5;
            }
            if (tone < 0) continue;
            const eye = Math.hypot((u - 0.83) * long, (v + 0.01) * long);
            const mine = beam[i];
            let skin;
            if (mode < 1) skin = Math.sin(u * 13 - now * 1.7);
            else if (mode < 2) skin = noise(u * 7, v * 9 + 3, now * 0.35) * 2.4;
            else skin = Math.sin(now * 0.9 - u * 2);
            const k = s.v * (3.6 + 2.6 * skin + 3 * tone) + tone * haloAt(X, Y) * 3;
            if (eye < 1.9 * U) data[i] = eye < 0.9 ? water[0] : s.v > 0.15 ? speck[0] : mine > 0.2 ? lampish[6] : ember[2];
            else if (k > 1.2 || s.up) data[i] = pick(jelly, Math.min(8, k + mine * 2));
            else data[i] = mine > 0.1 ? pick(lampish, mine * 5.2 * tone + 0.6) : ember[1];
          }
        }
      }

      // ---- the seventh ------------------------------------------------------
      // The dark on the right is somebody. The skin around the eye is folds, seen only in light.
      const giant = { x: w * (tall ? 0.68 : 0.79), y: h * (tall ? 0.6 : 0.39), a: 45 * U, b: 25 * U, open: 0, lookX: 0, lookY: 0, peek: 0 };
      const SKIN = Math.ceil(128 * U);
      const folds = new Float32Array((2 * SKIN) ** 2);
      const fade = new Float32Array((2 * SKIN) ** 2);
      for (let y = -SKIN; y < SKIN; y++) {
        for (let x = -SKIN; x < SKIN; x++) {
          const i = (y + SKIN) * 2 * SKIN + x + SKIN;
          const far = Math.hypot(x / giant.a, (y - giant.b * 0.1) / giant.b / 1.25);
          const at = Math.log(far + 0.25) * 11 + 1.5 * noise(x / (26 * U), y / (26 * U), 6) + 0.5 * noise(x / (7 * U), y / (7 * U), 2);
          const crease = 0.5 + 0.5 * Math.sin(at);
          const spot = smooth(0.34, 0.5, noise(x / (5 * U), y / (5 * U), 9)) * smooth(1.6, 2.4, far);
          folds[i] = clamp(0.12 + 0.88 * crease ** 1.7 + spot * 0.4);
          fade[i] = clamp(1.25 / (0.35 + Math.max(0, far - 0.8) ** 1.25) / 3.2) * smooth(1, 0.7, Math.hypot(x, y) / SKIN);
        }
      }
      const fromEye = new Float32Array(w * h);
      shine(fromEye, giant.x, giant.y, 10 * U, floor.top, h, 2.6, false);
      const eyeAt = (x, y) => (giant.open > 0.05 ? giant.open * 0.8 * clamp(1.15 - Math.hypot(x - giant.x, y - giant.y) / (170 * U)) : 0);

      let light = done ? null : { x: giant.x, y: giant.y, much: 0 }; // the lost one
      let end = null; // seconds since everybody was awake
      let nextPeek = 24;
      function paintGiant(dt) {
        const g = giant;
        if (!light) {
          // Later it opens the eye halfway now and then, and looks who is there.
          if (end === null) {
            nextPeek -= dt;
            if (nextPeek < -9) nextPeek = 50;
            g.open = 0.62 * smooth(0, -2, nextPeek) * smooth(-9, -6.5, nextPeek);
          }
        } else if (end === null) {
          // Closed, but it leaks. It moves if you light it, more so the more of them are awake.
          const near = lamp.on > 0.3 && Math.hypot(lamp.x - g.x, lamp.y - g.y) < 40 * U;
          g.open += ((near ? 0.03 + 0.025 * awake() : 0) - g.open) * (1 - Math.exp(-dt * 0.9));
        }
        const [tx, ty] = lamp.on > 0.3 ? [lamp.x - g.x, lamp.y - g.y] : [hero.core[0] - g.x, hero.core[1] - g.y];
        const far = Math.hypot(tx, ty) + 30 * U;
        g.lookX += ((tx / far) * 11 * U - g.lookX) * (1 - Math.exp(-dt * 1.6));
        g.lookY += ((ty / far) * 5 * U - g.lookY) * (1 - Math.exp(-dt * 1.6));

        const { open, a, b } = g;
        if (open < 0.005 && lamp.on < 0.02 && !rings.length && !light) return;
        const [ex, ey] = [Math.round(g.x), Math.round(g.y)];
        const leak = light && end === null ? 0.35 + 0.65 * Math.max(0, Math.sin(now * 0.55 - 1.1)) ** 2 + open * 4 : 0;
        for (let y = Math.max(-SKIN, -ey); y < Math.min(SKIN, h - ey); y++) {
          for (let x = Math.max(-SKIN, -ex); x < Math.min(SKIN, w - ex); x++) {
            const i = (y + ey) * w + x + ex;
            if (kind[i]) continue;
            const j = (y + SKIN) * 2 * SKIN + x + SKIN;
            const dither = CRISP[(((y + ey) & 7) << 3) | ((x + ex) & 7)];
            const u = x / a;
            if (u > -1 && u < 1) {
              const bow = 1 - u * u;
              const shut = b * 0.34 * bow;
              const top = shut - open * b * 1.25 * bow ** 0.72, low = shut + open * b * 0.62 * bow ** 0.8;
              if (y > top && y < low) {
                data[i] = eyeball(x - g.lookX, y - g.lookY - shut * 0.2, y - top, low - y, dither);
                continue;
              }
              if (open > 0.02 && y > top - 1.6 && y < low + 1.2) {
                data[i] = pick(jelly, 3 + open * 4.6 * bow);
                continue;
              }
              if (leak && Math.abs(y - shut) < 0.7) {
                const k = leak * (bow ** 3) * 7 - 1.2 * Math.abs(Math.sin(x * 1.7));
                if (k > 1) {
                  data[i] = k > 5.4 ? speck[0] : pick(jelly, k + 1);
                  continue;
                }
              }
            }
            const lit = open * fade[j] * folds[j];
            if (lit > 0.02) {
              const k = (lit * 7.4 + dither) | 0;
              if (k > 1) data[i] = ember[k > 7 ? 7 : k];
            }
            const mine = beam[i];
            if (mine > 0.12) {
              const k = (mine * folds[j] * 3.4 + dither) | 0;
              if (k > 2) data[i] = lampish[Math.min(4, k)];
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
      function eyeball(x, y, fromTop, fromLow, dither) {
        const far = Math.hypot(x, y) / (23 * U);
        const under = smooth(-1, 9 * U, fromTop) * smooth(-2, 4 * U, fromLow); // in the shadow of the lids
        if (far > 1) return pick(jelly, under * 1.6 * (2 - far) + dither - 0.4);
        if (Math.hypot(x * 0.78, y) < (7.5 + 1.2 * Math.sin(now * 0.8)) * U) return water[0];
        const a = Math.atan2(y, x);
        const grain = noise(a * 7, far * 2.2, 3) + 0.5 * noise(a * 17, far * 3, 8);
        const v = 0.98 - Math.abs(far - 0.5) * 0.9 + grain * 0.42 - smooth(0.86, 1, far) * 0.6;
        return pick(jelly, 1.2 + v * (0.35 + 0.65 * under) * 7.6 + dither - 0.5);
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

      // Everybody is awake: one beat together, then it gets quiet, and the eye opens.
      function finale(dt) {
        if (end === null) {
          if (!light || awake() < sleepers.length || sleepers.some((s) => s.since < 1.5)) return;
          end = 0;
          for (const s of [...sleepers, ...jellies]) s.flash = 1;
          for (const s of sleepers) ringFrom(s.x, s.y, 0.5);
          ringFrom(hero.core[0], hero.core[1], 0.9);
        }
        end += dt;
        giant.open = Math.max(0.06 * smooth(0.6, 1.4, end), smooth(1.6, 4.4, end)) * (1 - smooth(8.6, 12, end));
        if (light) {
          // It lies deep in the eye, comes up out of it, and is let go.
          const up = smooth(4.9, 7, end);
          light.much = up;
          const [tx, ty] = [lerp(giant.x, w / 2, 0.3), giant.y + 10 * U];
          light.x = lerp(giant.x + giant.lookX * 1.25, tx, up);
          light.y = lerp(giant.y + giant.lookY * 1.25 + giant.b * 0.07, ty, up) - Math.sin(up * Math.PI) * 16 * U;
          if (end > 7) {
            found?.(light.x, light.y);
            light = null;
          }
        }
        if (end > 14) {
          end = null;
          nextPeek = 40;
        }
      }
      const hush = () => (end === null ? 0 : smooth(1, 2.6, end) * (1 - smooth(8, 12, end)));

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
      // shows itself for no reason. The more of the others are awake, the more there are.
      const SHAPES = [[[0, 0]], [[0, 0], [2, 0], [4, 0]], [[0, 0], [1, -1], [2, -1], [3, 0]], [[0, 0], [0, 2]], [[0, 0], [2, 1], [4, 1], [6, 0]]];
      const eyes = Array.from({ length: Math.round((56 * w * h) / 144000) }, () => {
        let x, y;
        do [x, y] = [r() * w, h * (0.03 + 0.95 * r())];
        while (kind[(y | 0) * w + (x | 0)] || haloAt(x, y) > 0.55 * r());
        return { x, y, shape: SHAPES[(r() * SHAPES.length) | 0], warm: r() < 0.25, wait: 2 + r() * 50, v: 0, to: 0, near: 0.45 + 0.55 * r() };
      });
      function farLights(dt) {
        const many = eyes.length * (0.35 + (0.65 * awake()) / sleepers.length);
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
        // Something long and thin goes by behind everything, seen only by its row of lamps.
        const since = (now - VISITS[0]) % VISITS[1];
        if (now < VISITS[0] || since > 34) return;
        for (let k = 0; k < 20; k++) {
          const x = w + 20 - since * 18 * U - since * w * 0.012 + k * 6 * U;
          const y = h * 0.55 + Math.sin(k * 0.34 + now * 1.1) * 5 * U + Math.sin(now * 0.2) * 18 * U;
          behind(x, y, k ? green[(k + ((now * 1.4) | 0)) % 6 ? 1 : 2] : jelly[6]);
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
      const puffs = Array.from({ length: 26 }, (_, i) => ({ age: (i * LONG) / 26, seed: r() * 9 }));
      function smoke(dt) {
        for (const p of puffs) p.age = (p.age + dt) % LONG;
        puffs.sort((a, b) => b.age - a.age);
        for (const p of puffs) {
          const u = p.age / LONG;
          const x = floor.vent[0] + (Math.sin(u * 5 + p.seed * 0.3 + now * 0.05) * 9 * u + 22 * u * u + noise(p.seed, u * 2) * 10 * u) * U;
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
              const v = lit * (0.45 + 0.5 * a - 0.35 * b) + beam[py * w + px] * 0.6;
              data[py * w + px] = water[clamp((v * 6 + CRISP[i]) | 0, 1, 7)];
            }
          }
        }
      }

      // ---- putting it on the picture --------------------------------------------
      const sum = new Float32Array(w * h);
      const lace = new Float32Array(w * h);
      function develop([x0, y0, x1, y1], far) {
        for (let y = y0; y < y1; y++) {
          const b = (y & 7) << 3;
          for (let x = x0; x < x1; x++) {
            const i = y * w + x;
            const s = sum[i], f = lace[i];
            if (s + f === 0) continue;
            sum[i] = lace[i] = 0;
            if (far ? kind[i] : front[i]) continue;
            const v = 1 - Math.exp(-(s + f) * 1.45 * (1 + beam[i] * (far ? 3 : 0.7)));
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
        const lit = lamp.on > 0.01 || rings.length > 0;
        const at = lamp.on > 0.01 || !rings.length ? lamp : rings[rings.length - 1];
        const open = giant.open;
        for (let y = 0; y < h; y++) {
          const b = (y & 7) << 3;
          const dy2 = (y - cy) * (y - cy) * 0.9;
          for (let x = 0, i = y * w; x < w; x++, i++) {
            const mine = lit ? beam[i] : 0;
            if (kind[i] === 0) {
              const d = ((x - cx) * (x - cx) + dy2) * perStep;
              const v = murk[i] + (d < STEPS ? halo[d | 0] * 0.82 * glow : 0) + mine * 0.42;
              const k = (v * deepest + SOFT[b + (x & 7)]) | 0;
              data[i] = water[k > deepest ? deepest : k];
              continue;
            }
            const v = warm[i] * glow + fromEye[i] * open;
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
      if (done) {
        for (const o of floor.worms) o.out = 1;
        for (let i = 0; i < 500; i++) siphonophore(0.05);
      }
      fromHero(floor.top, h);

      return {
        frame(t, dt, pointer) {
          now = t;
          const slow = dt / calm;
          stir(slow);
          for (const j of jellies) j.step(t, dt, flow, calm);
          finale(dt);
          const quiet = hush();
          hero.light = 1 - 0.55 * quiet;
          glow = (0.88 + 0.2 * squeeze(hero.beat - 0.08) + 0.03 * awake()) * (1 + hero.flash * 0.35) * (1 - 0.5 * quiet);

          // The lamp is heavy: it follows a moment later.
          const speed = pointer ? Math.hypot(pointer.dx, pointer.dy) / Math.max(dt, 0.008) : 0;
          hurry += (speed - hurry) * (1 - Math.exp(-dt * (speed > hurry ? 8 : 1.5)));
          if (pointer) {
            if (lamp.on < 0.03) [lamp.x, lamp.y] = [pointer.x, pointer.y];
            const k = 1 - Math.exp(-dt * 11);
            lamp.x += (pointer.x - lamp.x) * k;
            lamp.y += (pointer.y - lamp.y) * k;
            for (let n = Math.min(30, Math.hypot(pointer.dx, pointer.dy)) * 0.16 + r(); n > 1; n--) {
              const back = r(), a = r() * TAU, far = r() * 20 * U;
              spark(
                pointer.x - pointer.dx * back + Math.cos(a) * far, pointer.y - pointer.dy * back + Math.sin(a) * far,
                Math.cos(a) * 9 + pointer.dx, Math.sin(a) * 9 + pointer.dy
              );
            }
          }
          lamp.on = clamp(lamp.on + (pointer ? dt * 4 : -dt * 0.9));

          beam.fill(0);
          if (lamp.on > 0.01) shineLamp();
          for (const ring of rings) {
            const before = ringSize(ring.age);
            ring.age += dt;
            const after = ringSize(ring.age);
            shineRing(ring);
            const heard = (x, y) => {
              const d = Math.hypot(x - ring.x, y - ring.y);
              return d >= before && d < after;
            };
            for (const e of eyes) if (heard(e.x, e.y)) e.wait = 0.1 + r() * 1.3;
            for (const s of sleepers) if (heard(s.x, s.y)) s[s.up ? "flash" : "blink"] = 1;
            if (heard(...hero.core)) hero.flash = Math.max(hero.flash, ring.much);
          }
          if (rings.length && rings[0].age > 5) rings.shift();
          tend(dt);

          for (let i = 0; i < 5; i++) {
            fromHero(row, row + 1);
            row = row + 1 < h ? row + 1 : floor.top;
          }

          paintWater();
          paintGiant(dt);
          farLights(slow);
          for (const o of others) {
            o.draw(sum, lace, w, h, t);
            develop(o.box, true);
          }
          siphonophore(dt);
          smoke(slow);
          paintCorals();
          if (!squid.up) paintSquid(dt);
          hero.draw(sum, lace, w, h, t);
          develop(hero.box, false);
          if (squid.up) paintSquid(dt);
          fish(dt);
          worms(dt);
          snow(slow);
          plankton(dt);
          if (light && end !== null && end > 2) paintLight(light.x, light.y, light.much);
          pic.show();
        },
        press(x, y) {
          ringFrom(x, y, 0.95);
        },
      };
    },
  });
})();
