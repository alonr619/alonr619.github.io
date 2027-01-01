// A whale as big as weather swims through a sea of clouds at blue hour. The clouds are a map
// of heights, walked through column by column from near to far. The whale is a model of a
// humpback whose body follows the path of its head. The stars of Cetus, the whale, sit in its
// skin, but the lines between them are gone: each shape has to be drawn in a single stroke.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, fbm, hex, mix, pack, BAYER } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  // Lengths are in units of which the whale is LENGTH long, times are in seconds.
  const LENGTH = 30; // from its chin to the notch in its tail
  const SPEED = 2.6; // how far it swims in a second
  const STROKE = 9; // from one beat of the tail to the next
  const TURN = 0.17; // how fast it can turn, in radians a second
  const SUN = [0.76, 0.27, 0.59]; // the way to the last light: right, up, away from us
  const EVENING = 280; // from the last light to the deepest blue and back
  const REACH = 13; // how near to a star one has to come, in art pixels
  const CHEER = 2.2; // how long it is glad about a shape

  // Clouds and sky share one row of colours, from the blue shadows to the last light. Behind
  // each is what it turns into when the evening is at its bluest, and in the golden moment.
  const AIR = [
    ["#0b1030", "#0a0e2c", "#150d2c"], ["#141c46", "#111942", "#25163f"], ["#202d5e", "#1b2858", "#3c2456"],
    ["#30417a", "#29396f", "#583468"], ["#4a5890", "#3d4d86", "#7c4872"], ["#6d6d9f", "#59659c", "#a35f78"],
    ["#957fa6", "#8077a8", "#c87d76"], ["#bd93a4", "#ab8bab", "#e49f74"], ["#dda89f", "#cb9a9f", "#f4bf80"],
    ["#f2c5a4", "#e8b69f", "#fcdc9c"], ["#fce4c0", "#f8d8b0", "#fff3d2"],
  ];
  const SKIN = ["#070a20", "#0c1130", "#141b45", "#1f2b5b", "#30406f", "#4d5f8c", "#7a88ab", "#aeb4cb"];
  const SHINE = ["#54466f", "#96657f", "#d08d8b", "#f4c09c"]; // the last light on its skin
  const LIGHTS = ["#fffae6", "#f5d391", "#ffab5c", "#c9d6ff", "#7f92cf", "#3d4d8c", "#e8607a"];

  const PALETTE = [...AIR, ...[...SKIN, ...SHINE, ...LIGHTS].map((c) => [c, c, c])].map((moods) => moods.map(hex));
  const skin = AIR.length; // where each row starts in the palette
  const shine = skin + SKIN.length;
  const lights = shine + SHINE.length;
  const [WHITE, GOLD, FLAME, STAR, DIM, FAINT, RED] = [0, 1, 2, 3, 4, 5, 6].map((i) => lights + i);
  const NOTHING = 255;
  const SPARK = -1; // instead of how light a puff is: it is a star

  // The stars of Cetus on the whale: how far along the body, and how far around it (0 is the
  // ridge of its back, 0.25 the middle of its side).
  const CETUS = [
    [0.065, 0.13], [0.2, 0.03], [0.3, 0.16], [0.165, 0.2], // Menkar, Kaffaljidhma, Xi 2, Mu
    [0.37, 0.02], [0.45, 0.16], [0.55, 0.26], // Mira, Baten Kaitos, Tau
    [0.66, 0.26], [0.76, 0.07], [0.57, 0.02], // Diphda, Eta, Theta
  ];
  // The shapes to draw, as pairs of stars. Each has just two stars with an odd number of lines,
  // and it has to be begun at one of those. Whoever does, and then goes on at random, gets stuck
  // never in the first, in 4 of 10 tries in the second, and in 6 of 10 in the third. A third
  // number says where a line passes under another one.
  const ROUNDS = [
    [[0, 1], [1, 2], [2, 3], [3, 0], [1, 3]],
    [[2, 4], [2, 5], [4, 5], [5, 6], [5, 9], [6, 7], [6, 9], [7, 8], [7, 9], [8, 9]],
    [[0, 1], [1, 2], [2, 3], [3, 0], [1, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 5], [1, 3], [3, 4, 0.48], [4, 9], [6, 9]],
  ];

  // A smooth curve through points [x, y].
  function curve(points) {
    return (x) => {
      let i = 0;
      while (i < points.length - 2 && x > points[i + 1][0]) i++;
      const [x1, y1] = points[i];
      const [x2, y2] = points[i + 1];
      const [x0, y0] = points[i - 1] || [2 * x1 - x2, 2 * y1 - y2];
      const [x3, y3] = points[i + 2] || [2 * x2 - x1, 2 * y2 - y1];
      const t = clamp((x - x1) / (x2 - x1));
      const m1 = ((y2 - y0) / (x2 - x0)) * (x2 - x1);
      const m2 = ((y3 - y1) / (x3 - x1)) * (x2 - x1);
      const tt = t * t;
      const ttt = tt * t;
      return (2 * ttt - 3 * tt + 1) * y1 + (ttt - 2 * tt + t) * m1 + (3 * tt - 2 * ttt) * y2 + (ttt - tt) * m2;
    };
  }

  // Which of the numbers low and low + 1 to use for v at a pixel. `much` is how wide the
  // dithered band between two colours is.
  const step = (v, x, y, much) => {
    const low = v | 0;
    return v - low > 0.5 + (BAYER[(y & 7) * 8 + (x & 7)] - 0.5) * much ? low + 1 : low;
  };

  // ---- the shape of a humpback ---------------------------------------------
  // Along the body from 0, the chin, to 1, the notch of the tail. All in body lengths.
  const TOP = curve([
    [0, -0.006], [0.03, 0.006], [0.08, 0.018], [0.14, 0.032], [0.18, 0.047], [0.2, 0.052], [0.225, 0.05],
    [0.3, 0.066], [0.38, 0.079], [0.46, 0.08], [0.55, 0.071], [0.64, 0.057], [0.72, 0.043], [0.8, 0.031],
    [0.88, 0.022], [0.94, 0.016], [1, 0.006],
  ]);
  const BOTTOM = curve([
    [0, -0.02], [0.02, -0.046], [0.06, -0.07], [0.12, -0.09], [0.2, -0.108], [0.3, -0.12], [0.4, -0.114],
    [0.5, -0.095], [0.6, -0.07], [0.7, -0.048], [0.8, -0.033], [0.88, -0.024], [0.94, -0.017], [1, -0.006],
  ]);
  const HALF = curve([
    [0, 0.018], [0.02, 0.036], [0.06, 0.053], [0.12, 0.067], [0.2, 0.08], [0.3, 0.097], [0.38, 0.101],
    [0.46, 0.096], [0.55, 0.08], [0.64, 0.058], [0.72, 0.039], [0.8, 0.025], [0.88, 0.016], [0.94, 0.012], [1, 0.012],
  ]);
  // Around the body from 0, the back, over 0.25, its right side, to 0.5, the belly.
  const MOUTH = curve([[0, 0.17], [0.05, 0.19], [0.12, 0.215], [0.17, 0.235], [0.2, 0.275], [0.225, 0.33]]);
  const JAW = 0.225; // where the mouth ends
  const EYE = [0.213, 0.262];

  // A sheet of points, `rows` by `cols`, that is drawn as a skin of small triangles. A thin
  // one can be seen from both sides. `flip` is -1 if the points go the other way around.
  function sheet(rows, cols, texture, thin = false, flip = 1) {
    const n = rows * cols;
    const f = () => new Float32Array(n);
    return {
      rows, cols, texture, thin, flip,
      x: f(), y: f(), z: f(), // where it is
      nx: f(), ny: f(), nz: f(), // which way it faces
      sx: f(), sy: f(), deep: f(), // where that is in the picture, and how far from the eye
      cool: f(), warm: f(), u: f(), v: f(),
      wet: f(), // how much cloud still clings to it
    };
  }

  // What is painted on the skin: how much lighter or darker, in steps of SKIN times 16.
  function paintSkin() {
    const [w, h] = [320, 128];
    const body = { w, h, data: new Int8Array(w * h) };
    for (let y = 0; y <= h / 2; y++) {
      const a = y / h; // both sides are the same
      for (let x = 0; x < w; x++) {
        const s = x / w;
        let c = 10 * fbm(s * 14, a * 9, 3, 2);
        const mouth = MOUTH(Math.min(s, JAW));
        // The pale throat and belly, with a ragged edge.
        const edge = 0.29 + 0.09 * smooth(0.28, 0.62, s) + 0.05 * fbm(s * 16, a * 14, 9, 2);
        const pale = smooth(edge - 0.02, edge + 0.035, a) * (1 - smooth(0.6, 0.76, s));
        c += pale * 50;
        // The grooves run from the chin to the navel.
        const start = s < JAW ? mouth + 0.03 : 0.275;
        if (s > 0.012 && s < 0.56 - 0.5 * Math.abs(a - 0.44) && a > start) {
          const g = (a * 46) % 1;
          if (g < 0.34) c -= 30;
        }
        if (s < JAW) {
          const off = (a - mouth) * h;
          if (off > -0.6 && off < 0.9) c = -34;
          else if (off >= 0.9 && off < 3) c += 13;
        }
        body.data[y * w + x] = body.data[((h - y) % h) * w + x] = c;
      }
    }
    const r = random(5);
    const dot = (s, v, c) => {
      const [x, y] = [(s * w) | 0, ((v * h) | 0) & (h - 1)];
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [2, 1]]) body.data[((y + j) & (h - 1)) * w + x + i] = c;
    };
    // The knobs on a humpback's head, and a few barnacles on the chin.
    for (let i = 0; i < 9; i++) {
      for (const side of [1, -1]) {
        dot(0.025 + i * 0.017, side * (0.055 + 0.012 * (i % 2)), 24);
        if (i < 7) dot(0.03 + i * 0.02, side * (MOUTH(0.03 + i * 0.02) - 0.045), 20);
      }
    }
    for (let i = 0; i < 26; i++) dot(0.004 + 0.05 * r(), 0.5 + 0.34 * (r() - 0.5), 44);

    const flipper = { w: 64, h: 32, data: new Int8Array(64 * 32) };
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 64; x++) {
        const spots = smooth(0.12, 0.3, fbm(x / 9, y / 9, 5, 2)) * smooth(0.15, 0.3, x / 64);
        flipper.data[y * 64 + x] = 48 - 26 * spots;
      }
    }
    const fluke = { w: 64, h: 32, data: new Int8Array(64 * 32) };
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 64; x++) {
        const across = Math.abs(x / 32 - 1);
        fluke.data[y * 64 + x] = 9 * noise(x / 6, y / 6, 2) + (y / 32 > 0.86 && across > 0.1 ? 14 : 0);
      }
    }
    return { body, flipper, fluke };
  }

  function makeWhale(size, rings, around, paint) {
    const body = sheet(rings + 1, around + 1, paint.body);
    const right = sheet(15, 9, paint.flipper, false, -1);
    const left = sheet(15, 9, paint.flipper);
    const tail = sheet(25, 6, paint.fluke, true);
    const fin = sheet(4, 6, paint.fluke, true);

    // The body at rest: how far to the side and up each point is from the backbone.
    const out = new Float32Array(body.x.length);
    const up = new Float32Array(body.x.length);
    const along = new Float32Array(rings + 1);
    for (let i = 0; i <= rings; i++) {
      const s = i === 0 ? 0 : ((i - 1) / (rings - 1)) ** 1.08;
      along[i] = s;
      const [top, low, half] = [TOP(s), BOTTOM(s), HALF(s)];
      const middle = lerp(low, top, 0.5);
      const head = 1 - smooth(0.17, 0.27, s);
      for (let j = 0; j <= around; j++) {
        const k = i * (around + 1) + j;
        const v = j / around;
        const a = v < 0.5 ? v : 1 - v;
        const [c, d] = [Math.cos(v * TAU), Math.sin(v * TAU)];
        // The upper jaw is flat and narrow and sits inside the lips of the lower one.
        const upper = head * (1 - smooth(-0.03, 0.012, a - MOUTH(Math.min(s, JAW))));
        const wide = half * (1 - 0.2 * upper) * (1 + 0.05 * head * smooth(0.18, 0.3, a));
        const bulk = c > 0 ? Math.abs(d) ** lerp(0.86, 1.25, head) : Math.abs(d) ** 0.86;
        out[k] = i === 0 ? 0 : Math.sign(d) * bulk * wide * size;
        up[k] = (i === 0 ? lerp(low, top, 0.5) : middle + (c > 0 ? top - middle : middle - low) * c) * size;
        body.u[k] = s;
        body.v[k] = v;
      }
    }

    // The backbone: a place, and which way is forward, to the right and up, for each ring.
    // at(s, b) puts the twelve numbers for any place along it into b.
    const bone = new Float32Array((rings + 1) * 12);
    const at = (s, b) => {
      const i = clamp(1 + s ** (1 / 1.08) * (rings - 1), 0, rings - 0.001);
      const k = (i | 0) * 12;
      const f = i - (i | 0);
      for (let n = 0; n < 12; n++) b[n] = lerp(bone[k + n], bone[k + 12 + n], f);
      return b;
    };

    function facing(g) {
      const { rows, cols, flip, x, y, z, nx, ny, nz } = g;
      for (let i = 0; i < rows; i++) {
        const [i0, i1] = [Math.max(0, i - 1) * cols, Math.min(rows - 1, i + 1) * cols];
        for (let j = 0; j < cols; j++) {
          const j0 = g === body ? (j === 0 ? cols - 2 : j - 1) : Math.max(0, j - 1);
          const j1 = g === body ? (j === cols - 1 ? 1 : j + 1) : Math.min(cols - 1, j + 1);
          const [a, b, c, d] = [i * cols + j0, i * cols + j1, i0 + j, i1 + j];
          const ax = x[b] - x[a];
          const ay = y[b] - y[a];
          const az = z[b] - z[a];
          const bx = x[d] - x[c];
          const by = y[d] - y[c];
          const bz = z[d] - z[c];
          const cx = ay * bz - az * by;
          const cy = az * bx - ax * bz;
          const cz = ax * by - ay * bx;
          const l = flip / (Math.sqrt(cx * cx + cy * cy + cz * cz) || 1);
          const k = i * cols;
          nx[k + j] = cx * l;
          ny[k + j] = cy * l;
          nz[k + j] = cz * l;
        }
      }
    }

    // One flipper: as long as a third of the whale, knobbed in front, with the tip trailing.
    const root = new Float32Array(12);
    function flipper(g, side, lift, twist) {
      at(0.295, root);
      const [px, py, pz, fx, fy, fz, sx, sy, sz, ux, uy, uz] = root;
      const start = { out: side * 0.072 * size, up: -0.054 * size };
      let [reach, drop, back] = [0, 0, 0];
      const step = (0.315 * size) / (g.rows - 1);
      for (let i = 0; i < g.rows; i++) {
        const k = i / (g.rows - 1);
        const angle = lift(k);
        const sweep = 0.42 + 0.62 * k;
        if (i) {
          reach += step * Math.cos(sweep) * Math.cos(angle);
          drop += step * Math.cos(sweep) * Math.sin(angle);
          back += step * Math.sin(sweep);
        }
        const chord = size * 0.082 * (0.72 + 0.45 * smooth(0, 0.22, k) - 0.66 * k) * Math.sqrt(1 - Math.max(0, k - 0.86) / 0.142);
        const thick = size * 0.0085 * (1 - 0.8 * k);
        const knob = size * 0.007 * Math.max(0, Math.sin(k * Math.PI * 7.5)) * (k > 0.08 ? 1 : 0);
        for (let j = 0; j < g.cols; j++) {
          const c = (j / (g.cols - 1)) * TAU; // around the edge: in front, on top, behind, below
          const fore = Math.cos(c) * chord * 0.5 + (Math.cos(c) > 0.6 ? knob : 0);
          const high = Math.sin(c) * thick;
          const turn = twist + 0.12;
          const f = fore * Math.cos(turn) - high * Math.sin(turn) - back;
          const h = fore * Math.sin(turn) + high * Math.cos(turn);
          const o = start.out + side * (reach - h * Math.sin(angle) * 0.9);
          const u = start.up + drop + h * Math.cos(angle);
          const n = i * g.cols + j;
          g.x[n] = px + fx * f + sx * o + ux * u;
          g.y[n] = py + fy * f + sy * o + uy * u;
          g.z[n] = pz + fz * f + sz * o + uz * u;
          g.u[n] = k;
          g.v[n] = j / (g.cols - 1);
        }
      }
      facing(g);
    }

    // The tail: two blades with a notch between them. The tips lag behind the beat.
    function flukes(pitch, lag) {
      at(0.985, root);
      const [px, py, pz, fx, fy, fz, sx, sy, sz, ux, uy, uz] = root;
      const g = tail;
      for (let i = 0; i < g.rows; i++) {
        const side = (i / (g.rows - 1)) * 2 - 1;
        const k = Math.abs(side);
        const lead = -0.058 + 0.165 * k ** 1.6;
        const trail = lerp(0.026, 0.056, smooth(0, 0.13, k)) + 0.008 * Math.sin(k * 5.5) + 0.057 * k ** 3;
        const bend = lag * k * k * 0.05;
        for (let j = 0; j < g.cols; j++) {
          const c = j / (g.cols - 1);
          const b = lerp(lead, Math.max(trail, lead + 0.002), c) * size;
          const o = side * 0.172 * size;
          const f = -b * Math.cos(pitch);
          const u = -b * Math.sin(pitch) + (bend + 0.012 * k) * size;
          const n = i * g.cols + j;
          g.x[n] = px + fx * f + sx * o + ux * u;
          g.y[n] = py + fy * f + sy * o + uy * u;
          g.z[n] = pz + fz * f + sz * o + uz * u;
          g.u[n] = i / g.rows;
          g.v[n] = c * 0.99;
        }
      }
      facing(g);
    }

    // The little fin on its hump, two thirds of the way back.
    function backFin() {
      const g = fin;
      for (let j = 0; j < g.cols; j++) {
        const c = j / (g.cols - 1);
        const s = 0.605 + 0.085 * c;
        at(s, root);
        const high = 0.03 * Math.min(1, c * 1.9) ** 1.3 * (1 - smooth(0.52, 1, c)) ** 0.7;
        for (let i = 0; i < g.rows; i++) {
          const k = i / (g.rows - 1);
          const u = (TOP(s) - 0.006 + (high + 0.006) * k) * size;
          const b = 0.014 * k * k * size;
          const n = i * g.cols + j;
          for (let q = 0; q < 3; q++) {
            const place = root[q] + root[9 + q] * u - root[3 + q] * b;
            if (q === 0) g.x[n] = place;
            else if (q === 1) g.y[n] = place;
            else g.z[n] = place;
          }
          g.u[n] = 0.1 + 0.3 * c;
          g.v[n] = k * 0.8;
        }
      }
      facing(g);
    }

    // Lays the backbone along the path that the head has taken, `lag` behind it and `aside`
    // of it, and puts the rest around it. The beat of the tail runs down it as a wave.
    // `gaze` is how far the head is turned to its right, `effort` how strong the beat is.
    const spot = new Float32Array(4);
    function pose(trail, { beat, lag = 0, aside = 0, below = 0, gaze = 0, effort = 1, spread = 0 }) {
      for (let i = 0; i <= rings; i++) {
        const s = along[i];
        trail(lag + s * size, spot);
        const wave = (0.008 + 0.01 * (1 - s) ** 2 + 0.052 * s * s) * effort;
        const b = i * 12;
        bone[b] = spot[0];
        bone[b + 1] = spot[1] - below + size * wave * Math.sin(beat - 5.6 * s);
        bone[b + 2] = spot[2];
        bone[b + 6] = spot[3];
      }
      for (let i = rings; i >= 0; i--) {
        const b = i * 12;
        const ahead = Math.max(1, i - 1) * 12;
        const behind = Math.min(rings, Math.max(2, i + 1)) * 12;
        let fx = bone[ahead] - bone[behind];
        let fy = bone[ahead + 1] - bone[behind + 1];
        let fz = bone[ahead + 2] - bone[behind + 2];
        const l = 1 / Math.hypot(fx, fy, fz);
        fx *= l;
        fy *= l;
        fz *= l;
        const flat = 1 / Math.hypot(fx, fz);
        const [rx, rz] = [fz * flat, -fx * flat]; // level, to its right
        const [ux, uy, uz] = [fy * rz, fz * rx - fx * rz, -fy * rx];
        const [c, d] = [Math.cos(bone[b + 6]), Math.sin(bone[b + 6])];
        bone[b + 3] = fx;
        bone[b + 4] = fy;
        bone[b + 5] = fz;
        bone[b + 6] = rx * c - ux * d;
        bone[b + 7] = -uy * d;
        bone[b + 8] = rz * c - uz * d;
        bone[b + 9] = rx * d + ux * c;
        bone[b + 10] = uy * c;
        bone[b + 11] = rz * d + uz * c;
      }
      for (let i = 0; i <= rings; i++) {
        const b = i * 12;
        const bent = aside + gaze * size * 0.13 * Math.max(0, 1 - along[i] / 0.36) ** 2;
        for (let q = 0; q < 3; q++) bone[b + q] += bone[b + 6 + q] * bent;
        for (let j = 0; j <= around; j++) {
          const k = i * (around + 1) + j;
          body.x[k] = bone[b] + bone[b + 6] * out[k] + bone[b + 9] * up[k];
          body.y[k] = bone[b + 1] + bone[b + 7] * out[k] + bone[b + 10] * up[k];
          body.z[k] = bone[b + 2] + bone[b + 8] * out[k] + bone[b + 11] * up[k];
        }
      }
      facing(body);
      const row = (k) => -0.5 + spread + 0.26 * Math.sin(beat * 0.5 - 0.9 * k) - 0.22 * k;
      const twist = 0.1 * Math.cos(beat * 0.5);
      flipper(right, 1, row, twist);
      flipper(left, -1, row, twist);
      flukes(0.5 * effort * Math.sin(beat - 5.1), -effort * Math.sin(beat - 5.6));
      backFin();
    }
    return { size, body, parts: [body, fin, tail, left, right], bone, along, at, pose };
  }

  // ---- drawing the whale -------------------------------------------------------
  // A picture is made of palette numbers. `far` is how far away each of its pixels is.
  const makePicture = (w, h) => ({ w, h, ink: new Uint8Array(w * h), far: new Float32Array(w * h) });

  // The rags in which cloud runs off its skin: a pattern that repeats, 64 by 64.
  const LACE = new Float32Array(64 * 64);
  {
    const r = random(3);
    for (const [cells, much] of [[8, 0.5], [16, 0.32], [32, 0.18]]) {
      const grid = Float32Array.from({ length: cells * cells }, r);
      const size = 64 / cells;
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          const [i, j] = [(x / size) | 0, (y / size) | 0];
          const [fx, fy] = [smooth(0, 1, x / size - i), smooth(0, 1, y / size - j)];
          const [i1, j1] = [(i + 1) % cells, (j + 1) % cells];
          LACE[y * 64 + x] += much * lerp(
            lerp(grid[j * cells + i], grid[j * cells + i1], fx),
            lerp(grid[j1 * cells + i], grid[j1 * cells + i1], fx),
            fy
          );
        }
      }
    }
  }

  // Lights the points of a sheet and works out where they are in the picture. `cool` is
  // what comes from the sky and up from the clouds, `warm` what comes from the last light.
  function light3d(g, eye) {
    for (let k = 0; k < g.x.length; k++) {
      const dx = g.x[k] - eye.x;
      const dy = g.y[k] - eye.y;
      const dz = g.z[k] - eye.z;
      g.deep[k] = dz;
      const near = 1 / Math.max(1, dz);
      g.sx[k] = eye.cx + dx * near * eye.f;
      g.sy[k] = eye.horizon - dy * near * eye.f;
      let nx = g.nx[k];
      let ny = g.ny[k];
      let nz = g.nz[k];
      let look = -(nx * dx + ny * dy + nz * dz) / Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (g.thin && look < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
        look = -look;
      }
      const sun = nx * SUN[0] + ny * SUN[1] + nz * SUN[2];
      const rim = 1 - Math.max(0, look);
      g.cool[k] = 0.15 + 0.13 * Math.max(0, ny) + 0.17 * Math.max(0, -ny) + 0.16 * Math.max(0, sun + 0.3);
      g.warm[k] = Math.max(0, sun) * (0.3 + 1.1 * rim * rim) + 0.3 * rim * rim * rim * Math.max(0, sun + 0.4);
    }
  }

  // Returns how much of it can be seen, in pixels.
  function drawSheet(pic, g, t) {
    const { w, h, ink, far } = pic;
    const { rows, cols, sx, sy, deep, cool, warm, u, v, wet, thin, flip } = g;
    const { w: tw, h: th, data } = g.texture;
    const flow = t * 5;
    let seen = 0;
    for (let q = 0; q < (rows - 1) * cols; q++) {
      if (q % cols === cols - 1) continue;
      for (let half = 0; half < 2; half++) {
        const a = half ? q + 1 : q;
        const b = half ? q + cols + 1 : q + 1;
        const c = q + cols;
        const ax = sx[a];
        const ay = sy[a];
        const bx = sx[b] - ax;
        const by = sy[b] - ay;
        const cx = sx[c] - ax;
        const cy = sy[c] - ay;
        const area = bx * cy - by * cx;
        if (thin ? area === 0 : area * flip <= 0) continue;
        const x0 = Math.max(0, Math.ceil(ax + Math.min(0, bx, cx) - 0.5));
        const x1 = Math.min(w - 1, Math.floor(ax + Math.max(0, bx, cx) - 0.5));
        const y0 = Math.max(0, Math.ceil(ay + Math.min(0, by, cy) - 0.5));
        const y1 = Math.min(h - 1, Math.floor(ay + Math.max(0, by, cy) - 0.5));
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const px = x + 0.5 - ax;
            const py = y + 0.5 - ay;
            const wb = (px * cy - py * cx) / area;
            const wc = (bx * py - by * px) / area;
            const wa = 1 - wb - wc;
            if (wa < -1e-4 || wb < -1e-4 || wc < -1e-4) continue;
            const p = y * w + x;
            const away = wa * deep[a] + wb * deep[b] + wc * deep[c];
            if (away >= far[p]) continue;
            far[p] = away;
            seen++;
            const tu = wa * u[a] + wb * u[b] + wc * u[c];
            const tv = wa * v[a] + wb * v[b] + wc * v[c];
            const dot = BAYER[(y & 7) * 8 + (x & 7)] - 0.5;
            const glow = wa * warm[a] + wb * warm[b] + wc * warm[c];
            const cloud = wa * wet[a] + wb * wet[b] + wc * wet[c];
            if (cloud > 0.05) {
              const down = tv < 0.5 ? tv : 1 - tv;
              const rag = LACE[((down * 90 - flow) & 63) * 64 + ((tu * 230) & 63)];
              const thick = cloud * 1.15 - rag;
              if (thick > 0) {
                ink[p] = Math.min(10, (1.6 + 9 * (wa * cool[a] + wb * cool[b] + wc * cool[c]) + 1.6 * Math.min(1, thick * 3) + 5 * glow + dot * 0.6) | 0);
                continue;
              }
            }
            const paint = data[Math.min(th - 1, (tv * th) | 0) * tw + Math.min(tw - 1, (tu * tw) | 0)];
            const warmth = glow + paint * 0.0015 + dot * 0.08;
            if (warmth > 0.3) {
              ink[p] = shine + Math.min(3, ((warmth - 0.3) * 7) | 0);
            } else {
              const v8 = (wa * cool[a] + wb * cool[b] + wc * cool[c]) * 8 + paint / 16 + dot * 0.6;
              ink[p] = skin + Math.max(0, Math.min(7, Math.round(v8)));
            }
          }
        }
      }
    }
    return seen;
  }

  // ---- the sea of clouds -------------------------------------------------------
  // A square map that repeats in both directions: how high the clouds are, and how much
  // light each spot gets. Balls on balls on balls make it billow.
  const N = 512; // points along each side of the map
  const CELL = 0.34; // from one point to the next
  const M = N - 1;
  const BASE = -4; // the flat underside of the clouds
  const HOLE = -40;
  const STEEP = 1.6; // how steep a cloud can be
  // [across, away, width, depth], and [across, away, size, height], as parts of the map
  const GAPS = [[0.42, 0.16, 0.16, 0.09], [0.83, 0.6, 0.1, 0.06], [0.1, 0.75, 0.12, 0.05]];
  const HEAPS = [
    [0.12, 0.42, 36, 3], [0.2, 0.52, 28, 2.2], [0.7, 0.44, 44, 3.2], [0.86, 0.36, 26, 2], [0.5, 0.86, 50, 2.8],
    [0.34, 0.93, 28, 1.8], [0.95, 0.9, 32, 2.6], [0.66, 0.08, 24, 1.8], [0.05, 0.1, 28, 2], [0.3, 0.33, 20, 1.5],
  ];

  function makeClouds() {
    const r = random(21);
    const high = new Float32Array(N * N).fill(HOLE);
    const ball = (cx, cz, cy, radius, squash = 1) => {
      const reach = Math.ceil(radius);
      for (let j = -reach; j <= reach; j++) {
        for (let i = -reach; i <= reach; i++) {
          const d = radius * radius - i * i - j * j;
          if (d <= 0) continue;
          const p = ((cz + j) & M) * N + ((cx + i) & M);
          const top = cy + Math.sqrt(d) * CELL * squash;
          if (top > high[p]) high[p] = top;
        }
      }
    };
    const gap = (x, z) => {
      // Where the sea is open and the land shows.
      let g = 1;
      for (const [gx, gz, wide, deep] of GAPS) {
        let [dx, dz] = [Math.abs(x - gx * N), Math.abs(z - gz * N)];
        dx = Math.min(dx, N - dx) / (wide * N);
        dz = Math.min(dz, N - dz) / (deep * N);
        g = Math.min(g, dx * dx + dz * dz);
      }
      return g;
    };
    // The even sea: wide, low swells.
    for (let z = 0; z < N; z += 14) {
      for (let x = 0; x < N; x += 14) {
        const [bx, bz] = [(x + r() * 14) | 0, (z + r() * 14) | 0];
        if (gap(bx, bz) < 0.7 + 0.3 * r()) continue;
        const radius = 13 + r() * 12;
        ball(bx, bz, -radius * CELL * 0.55 + r() * 0.7 - 0.8, radius, 0.6);
      }
    }
    // Heaps that stand above it.
    for (const [hx, hz, size, height] of HEAPS) {
      const n = Math.round(size * size * 0.05) + 4;
      for (let i = 0; i < n; i++) {
        const [a, d] = [r() * TAU, Math.sqrt(r())];
        const radius = (8 + 9 * r()) * (1.2 - 0.5 * d) * Math.min(1.3, size / 24);
        const lift = height * (1 - d * d) * (0.6 + 0.4 * r());
        ball((hx * N + Math.cos(a) * d * size * 1.5) | 0, (hz * N + Math.sin(a) * d * size) | 0, lift - radius * CELL * 0.45, radius, 0.9);
      }
    }
    // No walls: nothing is steeper than STEEP.
    const settle = () => {
      const drop = STEEP * CELL;
      for (let pass = 0; pass < 2; pass++) {
        for (let z = 0; z < N; z++) {
          for (let x = 0; x < N; x++) {
            const p = z * N + x;
            const m = Math.max(high[z * N + ((x - 1) & M)], high[((z - 1) & M) * N + x]) - drop;
            if (m > high[p] && m > BASE) high[p] = m;
          }
        }
        for (let z = N - 1; z >= 0; z--) {
          for (let x = N - 1; x >= 0; x--) {
            const p = z * N + x;
            const m = Math.max(high[z * N + ((x + 1) & M)], high[((z + 1) & M) * N + x]) - drop;
            if (m > high[p] && m > BASE) high[p] = m;
          }
        }
      }
    };
    settle();
    // Smaller and smaller lumps, in some places more than in others.
    for (const [count, small, big] of [[900, 6, 11], [3600, 2.6, 5]]) {
      for (let i = 0; i < count; i++) {
        const [x, z, radius] = [(r() * N) | 0, (r() * N) | 0, small + (big - small) * r()];
        const h = high[z * N + x];
        if (h < -3 || h < 3.4 * r() - 1.2) continue;
        ball(x, z, h - radius * CELL * (0.35 + 0.3 * r()), radius);
      }
    }
    settle();
    for (let p = 0; p < N * N; p++) if (high[p] < BASE + 1.3) high[p] = HOLE;
    return { high, lit: shadeClouds(high) };
  }

  // Where the last light falls on the clouds, 0 to 1: it is kept for good.
  function shadeClouds(high) {
    const lit = new Float32Array(N * N);
    const floor = (h) => Math.max(h, BASE - 3);
    // How deep between its neighbours each spot sits, near and further around it.
    const blur = (radius) => {
      const [a, b] = [new Float32Array(N * N), new Float32Array(N * N)];
      const scale = 1 / (2 * radius + 1);
      for (let z = 0; z < N; z++) {
        let sum = 0;
        for (let x = -radius; x <= radius; x++) sum += floor(high[z * N + (x & M)]);
        for (let x = 0; x < N; x++) {
          a[z * N + x] = sum * scale;
          sum += floor(high[z * N + ((x + radius + 1) & M)]) - floor(high[z * N + ((x - radius) & M)]);
        }
      }
      for (let x = 0; x < N; x++) {
        let sum = 0;
        for (let z = -radius; z <= radius; z++) sum += a[(z & M) * N + x];
        for (let z = 0; z < N; z++) {
          b[z * N + x] = sum * scale;
          sum += a[((z + radius + 1) & M) * N + x] - a[((z - radius) & M) * N + x];
        }
      }
      return b;
    };
    const [soft, near, wide] = [blur(1), blur(5), blur(18)];
    const flat = Math.hypot(SUN[0], SUN[2]);
    const [stepX, stepZ, rise] = [(SUN[0] / flat) * 3, (SUN[2] / flat) * 3, (SUN[1] / flat) * 3 * CELL * 0.85];
    const shadow = new Float32Array((N * N) / 4);
    const half = N / 2;
    for (let z = 0; z < N; z += 2) {
      for (let x = 0; x < N; x += 2) {
        let h = high[z * N + x] + 0.15;
        let open = 1;
        for (let k = 1; k < 17; k++) {
          h += rise;
          const over = high[((z + k * stepZ) & M) * N + ((x + k * stepX) & M)] - h;
          if (over > 0) open = Math.min(open, 1 - over * 1.4);
        }
        shadow[(z / 2) * half + x / 2] = Math.max(0, open);
      }
    }
    for (let z = 0; z < N; z++) {
      for (let x = 0; x < N; x++) {
        const p = z * N + x;
        const h = high[p];
        const gx = soft[z * N + ((x + 1) & M)] - soft[z * N + ((x - 1) & M)];
        const gz = soft[((z + 1) & M) * N + x] - soft[((z - 1) & M) * N + x];
        const l = 1 / Math.sqrt(gx * gx + 4 * CELL * CELL + gz * gz);
        const ny = 2 * CELL * l;
        const sun = Math.max(0, ny * SUN[1] - l * (gx * SUN[0] + gz * SUN[2]));
        const a = x >> 1;
        const b = z >> 1;
        const a1 = (a + (x & 1)) & (half - 1);
        const b1 = (b + (z & 1)) & (half - 1);
        const s = (shadow[b * half + a] + shadow[b * half + a1] + shadow[b1 * half + a] + shadow[b1 * half + a1]) / 4;
        const nook = clamp(0.55 + (h - near[p]) * 0.35, 0, 1) * clamp(0.6 + (h - wide[p]) * 0.13, 0.15, 1);
        lit[p] = clamp(0.08 + 0.34 * nook + 0.08 * ny + 0.8 * sun * s * (0.4 + 0.6 * nook));
      }
    }
    return lit;
  }

  // The clouds as they are right now. A whale, a hand or a song pushes them about: a coarse
  // grid says how far each place is moved sideways and up, and slowly forgets it.
  const G = N / 4;
  const WIDE = 4 * CELL; // from one point of the grid to the next
  function makeSea() {
    const { high: calm, lit: calmLit } = makeClouds();
    const high = calm.slice();
    const lit = calmLit.slice();
    const [dx, dz, lift, glow] = [0, 1, 2, 3].map(() => new Float32Array(G * G));
    const busy = new Uint8Array(G * G);

    // The same map at half the size for what is far away, so that it does not flicker there.
    const half = N / 2;
    const [highFar, litFar] = [new Float32Array(half * half), new Float32Array(half * half)];
    for (let z = 0; z < half; z++) {
      for (let x = 0; x < half; x++) {
        const p = 2 * z * N + 2 * x;
        highFar[z * half + x] = Math.max(-3, (calm[p] + calm[p + 1] + calm[p + N] + calm[p + N + 1]) / 4);
        litFar[z * half + x] = (calmLit[p] + calmLit[p + 1] + calmLit[p + N] + calmLit[p + N + 1]) / 4;
      }
    }

    const height = (x, z) => high[(Math.floor(z / CELL) & M) * N + (Math.floor(x / CELL) & M)];

    // Pushes the clouds around x, z away from it, and up to `up` higher or lower.
    function push(x, z, radius, away, up, much) {
      const [cx, cz, reach] = [x / WIDE, z / WIDE, radius / WIDE];
      for (let j = Math.ceil(cz - reach); j <= cz + reach; j++) {
        for (let i = Math.ceil(cx - reach); i <= cx + reach; i++) {
          const d = Math.hypot(i - cx, j - cz) + 0.001;
          if (d >= reach) continue;
          const near = (1 - (d / reach) ** 2) * much;
          const c = (j & (G - 1)) * G + (i & (G - 1));
          dx[c] += (((i - cx) / d) * away - dx[c]) * near;
          dz[c] += (((j - cz) / d) * away - dz[c]) * near;
          lift[c] += (up - lift[c]) * near;
        }
      }
    }

    // A round wave of light that runs outwards over the clouds.
    function ripple(x, z, radius, up) {
      const [cx, cz, r] = [x / WIDE, z / WIDE, radius / WIDE];
      const reach = Math.min(G / 2 - 1, r + 3);
      for (let j = Math.ceil(cz - reach); j <= cz + reach; j++) {
        for (let i = Math.ceil(cx - reach); i <= cx + reach; i++) {
          const off = Math.abs(Math.hypot(i - cx, j - cz) - r);
          if (off > 2.6) continue;
          const c = (j & (G - 1)) * G + (i & (G - 1));
          lift[c] = Math.max(lift[c], up * (1 - (off / 2.6) ** 2));
          glow[c] = Math.max(glow[c], up * 0.2 * (1 - off / 2.6));
        }
      }
    }

    function settle(dt) {
      const keep = Math.exp(-dt / 3.2);
      const keepLift = Math.exp(-dt / 1.6);
      const fade = Math.exp(-dt / 0.3);
      for (let c = 0; c < G * G; c++) {
        if (dx[c] === 0 && dz[c] === 0 && lift[c] === 0) continue;
        glow[c] *= fade;
        dx[c] *= keep;
        dz[c] *= keep;
        lift[c] *= lift[c] > 0 ? keepLift : keep;
        if (Math.abs(dx[c]) + Math.abs(dz[c]) + Math.abs(lift[c]) < 0.07) dx[c] = dz[c] = lift[c] = glow[c] = 0;
      }
    }

    // Works out what the clouds look like now. Half of it every time, like the squares of a
    // chessboard, which is quick enough for something so slow.
    let turn = 0;
    function update() {
      turn = 1 - turn;
      for (let j = 0; j < G; j++) {
        for (let i = (j + turn) & 1; i < G; i += 2) {
          const a = j * G + i;
          const b = j * G + ((i + 1) & (G - 1));
          const c = ((j + 1) & (G - 1)) * G + i;
          const d = ((j + 1) & (G - 1)) * G + ((i + 1) & (G - 1));
          const moved = dx[a] || dx[b] || dx[c] || dx[d] || dz[a] || dz[b] || dz[c] || dz[d] || lift[a] || lift[b] || lift[c] || lift[d];
          if (!moved && !busy[a]) continue;
          busy[a] = moved ? 1 : 0;
          const bright = glow[a] + ((lift[a] - lift[b]) * SUN[0] + (lift[a] - lift[c]) * SUN[2]) * 0.16;
          for (let q = 0; q < 16; q++) {
            const x = q & 3;
            const z = q >> 2;
            const p = (j * 4 + z) * N + i * 4 + x;
            if (!moved) {
              high[p] = calm[p];
              lit[p] = calmLit[p];
              continue;
            }
            const wb = (x / 4) * (1 - z / 4);
            const wc = (1 - x / 4) * (z / 4);
            const wd = (x / 4) * (z / 4);
            const wa = 1 - wb - wc - wd;
            // Where the bit of cloud that is here now used to be.
            const ox = i * 4 + x + 65536 - (dx[a] * wa + dx[b] * wb + dx[c] * wc + dx[d] * wd) / CELL;
            const oz = j * 4 + z + 65536 - (dz[a] * wa + dz[b] * wb + dz[c] * wc + dz[d] * wd) / CELL;
            const up = lift[a] * wa + lift[b] * wb + lift[c] * wc + lift[d] * wd;
            const fx = ox - (ox | 0);
            const fz = oz - (oz | 0);
            const x0 = ox & M;
            const x1 = (ox + 1) & M;
            const r0 = (oz & M) * N;
            const r1 = ((oz + 1) & M) * N;
            const top = (calm[r0 + x0] * (1 - fx) + calm[r0 + x1] * fx) * (1 - fz) + (calm[r1 + x0] * (1 - fx) + calm[r1 + x1] * fx) * fz;
            high[p] = top + up;
            lit[p] = clamp(calmLit[(fz > 0.5 ? r1 : r0) + (fx > 0.5 ? x1 : x0)] + bright + up * 0.035, 0.02, 1);
          }
        }
      }
    }
    return { near: { high, lit, n: N, cell: CELL }, far: { high: highFar, lit: litFar, n: half, cell: CELL * 2 }, height, push, ripple, settle, update };
  }

  // How light the clear sky is, in steps of AIR.
  function skyAt(eye, x, y) {
    const up = (eye.horizon - y) / eye.f;
    const side = (x - eye.cx) / eye.f - eye.sun;
    return clamp(9.6 - Math.hypot(up * 1.9, side * 0.5) * 12.5, 1, 9.3);
  }

  // Every column of the picture is a walk away from the eye across the map, in these steps.
  function makeWalk(eye, w, h) {
    const steps = [];
    let z = Math.max(8, ((eye.y - 7) * eye.f) / (h - eye.horizon));
    let far = 0;
    while (z < 1600) {
      if (z < 110) far = steps.length;
      steps.push(z);
      z *= z < 60 ? 1.017 : z < 200 ? 1.02 : 1.05;
    }
    return {
      far,
      z: Float32Array.from(steps),
      onMap: new Float64Array(steps.length),
      scale: Float32Array.from(steps, (d) => eye.f / d),
      haze: Float32Array.from(steps, (d) => 1 - Math.exp(-Math.max(0, d - 55) / 150)),
      to: Float32Array.from({ length: w }, (_, x) => (skyAt(eye, x, eye.horizon) / 10) * 0.8 + 0.12),
      floor: new Int32Array(w), // everything from here down is painted
      last: new Float32Array(w),
    };
  }

  // Paints the steps from..to of the walk of every `every`th column, beginning with the
  // column `first`, on whatever is not painted yet.
  function drawClouds(pic, eye, walk, map, from, to, first, every) {
    const { w, ink, far } = pic;
    const { high, lit, n, cell } = map;
    const { floor, last, z: away, scale: scales, haze, onMap } = walk;
    const { horizon, y: up } = eye;
    const m = n - 1;
    const ex = eye.x / cell + 32768 * n;
    for (let k = from; k < to; k++) onMap[k] = (eye.z + away[k]) / cell + 32768 * n;
    for (let x = first; x < w; x += every) {
      const slope = (x + 0.5 - eye.cx) / eye.f / cell;
      const hazeTo = walk.to[x];
      let ground = floor[x];
      let before = last[x];
      for (let k = from; k < to; k++) {
        const gx = ex + away[k] * slope;
        const gz = onMap[k];
        const ix = gx | 0;
        const iz = gz | 0;
        const x0 = ix & m;
        const x1 = (x0 + 1) & m;
        const fx = gx - ix;
        const fz = gz - iz;
        const r0 = (iz & m) * n;
        const r1 = ((iz + 1) & m) * n;
        const a = high[r0 + x0];
        const c = high[r1 + x0];
        const top = (a + (high[r0 + x1] - a) * fx) * (1 - fz) + (c + (high[r1 + x1] - c) * fx) * fz;
        const scale = scales[k];
        const y = horizon + (up - top) * scale;
        if (y >= ground || top < BASE) {
          before = -1;
          continue;
        }
        let shade = lit[(fz > 0.5 ? r1 : r0) + (fx > 0.5 ? x1 : x0)];
        shade += (hazeTo - shade) * haze[k];
        const y0 = Math.max(0, Math.ceil(y));
        const base = Math.ceil(horizon + (up - BASE) * scale);
        let y1 = ground - 1;
        // Above a hole they get dark further down and end in rags.
        const open = base < ground && scale > 4;
        if (base < ground) y1 = base - (open ? (LACE[((ix >> 1) & 63) * 64 + ((iz >> 3) & 63)] * 3.4 * scale) | 0 : 1);
        const dim = open ? 0.09 / scale : 0;
        if (before < 0) before = shade * 0.8;
        const slide = y1 > y0 ? (before - shade) / (y1 - y0 + 1) : 0;
        for (let py = y1; py >= y0; py--) {
          const p = py * w + x;
          const v = Math.max(0.1, shade + (slide - dim) * (py - y0)) * 10;
          const low = v | 0;
          ink[p] = v - low > 0.5 + (BAYER[(py & 7) * 8 + (x & 7)] - 0.5) * 0.6 ? low + 1 : low;
          far[p] = away[k];
        }
        before = shade;
        if (y0 < ground) ground = y0;
      }
      floor[x] = ground;
      last[x] = before;
    }
  }

  // ---- sky and land ---------------------------------------------------------------
  // The sky never moves. The towers of cloud on the horizon pass by very slowly: they are a
  // strip that joins up with itself.
  function paintSky(eye, w) {
    const rows = eye.horizon + 2 + Math.ceil(((eye.y + 3) * eye.f) / 1500);
    const sky = new Uint8Array(w * rows);
    let r = random(12);
    for (let y = 0; y < rows; y++) for (let x = 0; x < w; x++) sky[y * w + x] = step(skyAt(eye, x, y), x, y, 0.5);
    // Thin sheets of cloud near the last light, lit from below.
    for (const [a, b, long, thick] of [[0.8, 0.5, 0.2, 2.4], [0.93, 0.36, 0.16, 1.8], [0.62, 0.7, 0.13, 1.5], [0.24, 0.42, 0.12, 1.3]]) {
      for (let x = 0; x < w; x++) {
        const off = (x / w - a) / long;
        const tall = thick * (1 - off * off) * (0.7 + 0.6 * noise(x / 17, a * 40)) * (rows / 80);
        const mid = b * rows + 1.6 * noise(x / 40, a * 90);
        for (let y = Math.ceil(mid - tall); y <= mid + tall * 0.6; y++) {
          const under = y + 1 > mid + tall * 0.6;
          sky[y * w + x] = step(clamp(skyAt(eye, x, y) + (under ? 0.8 : -0.8), 1, 10), x, y, 0.5);
        }
      }
    }
    for (let i = 0; i < w * 0.09; i++) {
      const [x, y] = [(r() * w) | 0, (r() * r() * rows * 0.8) | 0];
      if (sky[y * w + x] < 4) sky[y * w + x] = r() < 0.25 ? STAR : DIM;
    }

    const unit = rows / 100;
    const wide = Math.max(w, Math.round(960 * unit));
    const towers = new Uint8Array(wide * rows).fill(NOTHING);
    const near = new Float32Array(wide * rows).fill(1e9);
    const ball = (cx, cy, depth, radius) => {
      for (let y = Math.max(0, Math.ceil(cy - radius)); y < Math.min(rows, cy + radius); y++) {
        for (let x = Math.ceil(cx - radius); x <= cx + radius; x++) {
          const [nx, ny] = [(x - cx) / radius, (cy - y) / radius];
          const d = 1 - nx * nx - ny * ny;
          if (d <= 0) continue;
          const nz = Math.sqrt(d);
          const p = y * wide + ((x + wide) % wide);
          if (depth - nz * radius >= near[p]) continue;
          near[p] = depth - nz * radius;
          // Their feet are lost in the haze: there the sky shows through.
          const foot = (eye.horizon - y) / (11 * unit);
          const sun = Math.max(0, 0.8 * nx + 0.45 * ny - 0.15 * nz);
          const v = lerp(5, 3.7 + 1.1 * ny + 5.8 * sun, clamp(0.35 + 0.5 * foot));
          towers[p] = foot < BAYER[(y & 7) * 8 + (x & 7)] ? NOTHING : step(v, x, y, 0.5);
        }
      }
    };
    r = random(TOWER_SEED);
    for (const [a, width, height] of TOWERS) {
      const big = [];
      for (let i = 0; i < 26; i++) {
        // A wide foot, a core, and the rest around that.
        const [foot, core] = [i < 10, i >= 10 && i < 16];
        const up = foot ? 0.15 * r() : core ? (i - 10) / 6 : r() ** 1.2;
        const lean = foot ? (i - 4.5) / 5 : (r() * 2 - 1) * (core ? 0.1 : 0.8 * (1 - up) ** 0.7);
        const radius = (foot ? 0.3 : 0.32 - 0.14 * up) * (0.75 + 0.5 * r()) * height * unit;
        big.push([a * wide + lean * width * unit, eye.horizon - up * height * unit + radius * 0.6, r() * 20, radius]);
      }
      for (const [x, y, z, radius] of big) ball(x, y, z, radius);
      for (let i = 0; i < 260; i++) {
        const [x, y, z, radius] = big[i % 26];
        const [turn, out, size] = [r() * TAU, 0.5 + 0.5 * r(), radius * (0.2 + 0.25 * r())];
        ball(x + Math.cos(turn) * out * radius * 0.9, y - Math.sin(turn) * out * radius * 0.9, z - radius * Math.sqrt(1 - out * out * 0.9) - size * 0.1, size);
      }
    }
    return { rows, sky, towers, wide };
  }
  const TOWER_SEED = 2;
  const TOWERS = [
    [0.07, 46, 60], [0.185, 34, 34], [0.34, 34, 38], [0.4, 28, 24], [0.535, 44, 52], [0.63, 48, 70], [0.78, 36, 36], [0.92, 40, 48],
  ]; // [where, half the width, height]

  // The country below: dark fields, a river, and the lamps of small towns. It repeats.
  const FIELD = 0.62; // the size of a point of the map
  function paintLand() {
    const [n, r] = [256, random(31)];
    const land = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const wood = noise((x + 6 * noise(x / 16, y / 16)) / 32, y / 16, 3) + 0.3 * noise(x / 8, y / 8, 8);
        const river = Math.abs(((x - 40 - 26 * Math.sin((y / n) * TAU) - 9 * Math.sin((y / n) * 3 * TAU)) % n));
        land[y * n + x] = river < 2.4 ? 3 : wood > 0.12 ? 0 : 1;
      }
    }
    for (let i = 0; i < 26; i++) {
      const [cx, cy, big] = [r() * n, r() * n, 3 + 8 * r() * r()];
      for (let k = 0; k < big * 6; k++) {
        const [a, d] = [r() * TAU, big * r() * (k % 3 ? 0.7 : 1.7)];
        const p = ((cy + Math.sin(a) * d) & (n - 1)) * n + ((cx + Math.cos(a) * d) & (n - 1));
        land[p] = k % 4 === 0 ? GOLD : k % 4 === 1 ? FLAME : k % 4 === 2 ? shine + 1 : shine;
      }
    }
    return land;
  }

  function drawBeyond(pic, eye, beyond, land) {
    const { w, h, ink } = pic;
    const { rows, sky, towers, wide } = beyond;
    const shift = ((Math.floor((eye.x * eye.f) / 1500) % wide) + wide) % wide;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (ink[p] !== NOTHING) continue;
        const tower = towers[y * wide + ((x + shift) % wide)];
        ink[p] = tower === NOTHING ? sky[p] : tower;
      }
    }
    for (let y = rows; y < h; y++) {
      const z = ((eye.y + 72) * eye.f) / (y - eye.horizon);
      const row = (((eye.z + z) / FIELD) & 255) * 256;
      const haze = (z - 220) / 200;
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (ink[p] !== NOTHING) continue;
        const what = land[row + (((eye.x + ((x - eye.cx) * z) / eye.f) / FIELD) & 255)];
        ink[p] = what < 4 ? step(Math.min(4, what + Math.max(0, haze)), x, y, 0.7) : what;
      }
    }
  }

  // ---- small things ------------------------------------------------------------------
  // A ragged ball of cloud. `tone` is how light it is, `fade` goes from 1 to 0 as it thins
  // out, and `kind` makes each one ragged in its own way.
  function drawPuff(pic, eye, x, y, z, radius, tone, fade, kind) {
    const { w, h, ink, far } = pic;
    const deep = z - eye.z;
    if (deep < 4) return;
    const scale = eye.f / deep;
    const px = Math.round(eye.cx + (x - eye.x) * scale);
    const py = Math.round(eye.horizon + (eye.y - y) * scale);
    const r = Math.max(0.6, radius * scale);
    const reach = Math.ceil(r * 1.1);
    for (let j = -reach; j <= reach; j++) {
      const row = py + j;
      if (row < 0 || row >= h) continue;
      for (let i = -reach; i <= reach; i++) {
        const at = px + i;
        if (at < 0 || at >= w) continue;
        const p = row * w + at;
        const rag = LACE[((j * 3 + kind * 7) & 63) * 64 + ((i * 3 + kind * 13) & 63)];
        if (far[p] < deep || (i * i + j * j) / (r * r) > 1.7 * fade - 1.4 * rag) continue;
        const v = tone + (2.2 * Math.max(0, i - 0.3 * j) - 1.4 * j) / r - 2.4 * rag + 0.4;
        ink[p] = Math.max(1, Math.min(10, v | 0));
        far[p] = deep;
      }
    }
  }

  // The balloon: its cloth, then its cloth while the flame lights it from inside.
  const BALLOON = [
    "  abbc  ", " abcbcd ", "abbcbccd", "abbcbccd", "abbcbccd", " abcbcd ", " aabbcc ", "  abbc  ", "   ff   ", "  a  a  ", "   kk   ", "   kk   ",
  ];
  const CLOTH = { a: shine, b: shine + 1, c: shine + 2, d: shine + 3, f: NOTHING, k: skin };
  const ALIGHT = { a: shine + 1, b: shine + 2, c: FLAME, d: GOLD, f: WHITE, k: skin };

  MOTES.add({
    id: "whale",
    title: "a whale as big as weather",
    glow: "#8fb4ff",
    open(canvas, { w, h, reduced, done, from, safe, sing, tell, found }) {
      const screen = MOTES.tools.screen(canvas);
      const pic = makePicture(w, h);
      const upright = w < h * 0.9;
      const eye = upright
        ? { x: 0, y: 26, z: 0, f: w * 1.95, cx: w / 2, horizon: Math.round(h * 0.2), sun: 0.28 }
        : { x: 0, y: 16, z: 0, f: Math.min(w * 0.98, h * 1.57), cx: w / 2, horizon: Math.round(h * 0.28), sun: 0.46 };
      const tilt = upright ? 0.8 : 0.3; // how far it swims towards us instead of across
      const away = 50; // how far from us it is
      // While somebody draws on it, it comes as near as fits between the words and the buttons,
      // and swims across.
      const room = h - safe.top - safe.bottom;
      const size = upright ? w * 1.3 : Math.min(w * 0.74, room * 1.9); // how long it is then, in the picture
      const close = (eye.f * LENGTH) / size;
      const across = upright ? 0.5 : 0.2;
      const height = eye.y - ((Math.min(h * 0.6, h - safe.bottom - size * 0.13) - eye.horizon) * close) / eye.f;
      const r = random(4);
      const between = (a, b) => a + (b - a) * r();

      const paint = paintSkin();
      const whale = makeWhale(LENGTH, 52, 32, paint);
      const calf = makeWhale(LENGTH * 0.36, 28, 16, paint);
      let family = done; // the calf comes once the stars are back
      const swimming = () => (family ? [...whale.parts, ...calf.parts] : whale.parts);
      const sea = makeSea();
      const walk = makeWalk(eye, w, h);
      const beyond = paintSky(eye, w);
      const land = paintLand();
      const colours = new Uint32Array(PALETTE.length);
      // Where a place in the world is in the picture, and how far away.
      const inPicture = (x, y, z) => {
        const near = eye.f / (z - eye.z);
        return [Math.round(eye.cx + (x - eye.x) * near), Math.round(eye.horizon + (eye.y - y) * near), z - eye.z];
      };

      // ---- where the whale goes ----------------------------------------------
      // Its head is steered. Where the head has been is kept in a ring of points, because the
      // rest of the body goes the same way.
      const POINTS = 256;
      const APART = 0.35;
      const MIDDLE = 0.38; // the part of it that we look at
      const been = new Float32Array(POINTS * 4);
      let count = 0; // points so far
      let rest = 0; // how far the head is past the newest one
      const head = { x: 0, y: 0, z: 0, yaw: -tilt, pitch: 0, roll: 0, turn: 0, nod: 0, speed: SPEED };
      const trail = (d, to) => {
        const back = d < rest ? 0 : (d - rest) / APART;
        const i = back | 0;
        const p = ((count - 1 - i) & (POINTS - 1)) * 4;
        if (d < rest) {
          const f = 1 - d / rest;
          to[0] = lerp(been[p], head.x, f);
          to[1] = lerp(been[p + 1], head.y, f);
          to[2] = lerp(been[p + 2], head.z, f);
          to[3] = lerp(been[p + 3], head.roll, f);
          return;
        }
        const q = ((count - 2 - i) & (POINTS - 1)) * 4;
        for (let k = 0; k < 4; k++) to[k] = lerp(been[p + k], been[q + k], back - i);
      };
      function advance(go) {
        const [fx, fy, fz] = [Math.cos(head.pitch) * Math.cos(head.yaw), Math.sin(head.pitch), Math.cos(head.pitch) * Math.sin(head.yaw)];
        head.x += fx * go;
        head.y += fy * go;
        head.z += fz * go;
        for (rest += go; rest >= APART; count++) {
          rest -= APART;
          been.set([head.x - fx * rest, head.y - fy * rest, head.z - fz * rest, head.roll], (count & (POINTS - 1)) * 4);
        }
      }

      // What it can be doing: how high it wants to be, how steeply it goes there, how fast
      // it swims and turns, and for how long.
      const ACTS = {
        swim: { y: 5.4, steep: 0.24, speed: 1, turn: 1, last: 16 },
        skim: { y: 0.4, steep: 0.22, speed: 1, turn: 1, last: 10 },
        rise: { y: 9, steep: 0.5, speed: 1.15, turn: 1.2, last: 60 },
        hold: { y: height, steep: 0.24, speed: 0.9, turn: 1, last: 60 },
        sing: { y: 6.5, steep: 0.24, speed: 0.9, turn: 1, last: 0.3 },
        arch: { y: 11, steep: 0.36, speed: 1.2, turn: 1.5, last: 2.6 },
        dive: { y: -30, steep: 1.05, speed: 1.9, turn: 2.4, last: 60 },
        under: { y: -14, steep: 0.4, speed: 2, turn: 2, last: 1.2 },
        charge: { y: 40, steep: 1.1, speed: 2.8, turn: 3, last: 60 },
        fly: { y: -60, steep: 1.15, speed: 3, turn: 2.6, last: 60 },
      };
      let side = 1; // 1: it swims to the right, -1: to the left
      let dives = 0;
      const middle = { x: 0, z: 0, px: w / 2, py: h / 2, half: w / 4 }; // px, py, half its length: in the picture
      const spot = new Float32Array(4);

      // ---- the stars ---------------------------------------------------------------
      const stars = CETUS.map(([s, v]) => ({ s, v, x: 0, y: 0, seen: false, near: 0, flare: 0, shake: 0 }));
      const dust = Array.from({ length: 150 }, (_, i) => {
        const s = 0.03 + 0.85 * r();
        return { s, v: (r() - 0.5) * (s < 0.25 ? 0.36 : 0.5), rank: i / 150, size: r() ** 3, phase: r() * TAU, awake: 0, x: 0, y: 0, seen: false };
      });
      let story = done ? "over" : "drawing"; // "glad" after each shape, in the end "singing", "falling", "over"
      const drawing = () => story === "drawing" || story === "glad";

      let act = "swim";
      let since = 0; // seconds since that began
      let focus = MIDDLE;
      let lastX = 0;
      let lastZ = 0;
      let blow = 99; // seconds since it last breathed out
      function begin(name) {
        act = name;
        since = 0;
      }
      // Looks for clouds to dive into, and not one of the holes with the land below: ahead, or a
      // little to one side.
      let veer = 0;
      const covered = () => {
        for (veer of [0, 0.3, -0.3, 0.6, -0.6]) {
          const [fx, fz] = [Math.cos(home()), Math.sin(home())];
          let d = 8;
          while (d < 44 && sea.height(head.x + fx * d, head.z + fz * d) > BASE) d += 3;
          if (d >= 44) return true;
        }
        veer = 0;
        return false;
      };
      let showing = 1; // how much of the whale can be seen, in pixels
      const under = () => head.y < -4 && showing === 0;

      function next(hand) {
        // It stays longer when there is somebody.
        const late = since > (ACTS[act].last / (story === "singing" ? 2 : 1)) * (act === "swim" && hand.there > 0.5 ? 1.8 : 1);
        if ((act === "swim" || act === "hold") && blow > 24) blow = 0;
        if (act === "swim" && late && hand.near < 0.3) {
          if (r() < 0.45) begin("skim");
          else if (covered()) begin("arch");
        } else if (act === "skim" && (late || hand.near > 0.5)) begin("rise");
        else if (act === "rise" && head.y > (drawing() ? height - 1.5 : 7)) {
          begin(drawing() ? "hold" : "swim");
          blow = -1.2;
        } else if (act === "sing" && late && covered()) begin("dive");
        else if (act === "arch" && late) begin("dive");
        else if (act === "dive" && under()) {
          begin("under");
          dives++;
          if (story === "over" && r() < 0.5) side = -side;
        } else if (act === "under" && late) {
          // Up again. Now and then, and once for good reason, right out of the clouds.
          if (story === "singing" || (!reduced && dives % 3 === 0)) surface("charge", 20, -9, 0.95);
          else surface("rise", 9, -5.5, 0.42);
        } else if (act === "charge" && head.y > 3) begin("fly");
        else if (act === "fly" && under()) begin("under");
      }

      // Nobody can see it down there, so it does not have to swim to where it comes up next,
      // `back` from the middle of the picture. Its path leads there from below.
      function surface(name, back, y, pitch) {
        begin(name);
        veer = 0;
        const yaw = home();
        const [fx, fz] = [Math.cos(yaw) * Math.cos(pitch), Math.sin(yaw) * Math.cos(pitch)];
        Object.assign(head, { x: eye.x - Math.cos(yaw) * back, y, z: eye.z + distance() - Math.sin(yaw) * back, yaw, pitch, turn: 0, nod: 0 });
        for (let d = 60; d >= 0; d -= APART) {
          been.set([head.x - fx * d, head.y - Math.sin(pitch) * d, head.z - fz * d, 0], (count & (POINTS - 1)) * 4);
          count++;
        }
        rest = 0;
        focus = MIDDLE;
        trail(LENGTH * focus, spot);
        [lastX, lastZ] = [spot[0], spot[2]];
        if (story === "over") family = true;
        for (const g of swimming()) g.wet.fill(1);
      }

      // The way it wants to swim while nobody is there. 0 is to the right, -PI / 2 towards us.
      const home = (more = 0) => {
        const turned = (drawing() ? across : tilt) + veer + more;
        return side > 0 ? -turned : -Math.PI + turned;
      };
      const distance = () => (drawing() ? close : away);

      // ---- the hand ------------------------------------------------------------
      // `near` is 1 while it is on the whale, `there` while there is one at all.
      const hand = { there: 0, near: 0 };
      let delight = 0; // jumps up when a line is right
      let anger = 0; // and when there is no way on
      function feel(pointer, dt) {
        hand.there += ((pointer ? 1 : 0) - hand.there) * Math.min(1, dt * 1.5);
        let on = 0;
        if (pointer) {
          const { rows, cols, sx, sy } = whale.body;
          for (let i = 1; i < rows; i += 3) {
            // Every ring has a middle and a size in the picture.
            const [a, b] = [i * cols, i * cols + (cols >> 1)];
            const [mx, my] = [(sx[a] + sx[b]) / 2, (sy[a] + sy[b]) / 2];
            const size = Math.hypot(sx[a] - sx[b], sy[a] - sy[b]) / 2;
            if (Math.hypot(pointer.x - mx, pointer.y - my) < size + 12) on = 1;
          }
        }
        hand.near += (on - hand.near) * Math.min(1, dt * (on ? 2.5 : 0.5));
      }

      // ---- one moment ----------------------------------------------------------------
      let clock = 0;
      let beat = 0;
      let effort = 1;
      let gaze = 0;
      function swim(dt, pointer) {
        clock += dt;
        since += dt;
        blow += dt;
        delight *= Math.exp(-dt / 2);
        anger = Math.max(0, anger - dt / 1.1);
        feel(pointer, dt);
        next(hand);
        const now = ACTS[act];
        const rush = story === "singing" ? 2.3 : 1; // nobody wants to wait for the end
        const calm = act === "swim" || act === "skim";

        // Which way: ahead, or if there is a hand, more towards it and towards us.
        let yaw = home();
        let high = now.y;
        const ahead = pointer ? ((pointer.x - middle.px) / middle.half) * side : 0;
        if (pointer && calm && hand.near < 0.4) {
          yaw = home(clamp((1.25 - ahead) * 0.36, 0, upright ? 0.45 : 0.85) * hand.there);
          if (act === "swim") high = clamp(5.4 + (middle.py - pointer.y) * 0.05, 3, 9);
        }
        const quick = TURN * now.turn * rush;
        const turn = clamp((yaw - head.yaw) * 0.55, -quick, quick);
        head.turn += (turn - head.turn) * Math.min(1, dt * 0.9 * now.turn * rush);
        head.yaw += head.turn * dt;
        const nod = clamp(clamp((high - head.y) / 9, -now.steep, now.steep) - head.pitch, -1, 1) * (act === "swim" ? 0.4 : 0.8);
        const most = 0.115 * now.turn * rush;
        head.nod += (clamp(nod, -most, most) - head.nod) * Math.min(1, dt * 2);
        head.pitch += head.nod * dt;
        head.speed += (SPEED * now.speed * (reduced ? 0.6 : 1) * rush - head.speed) * Math.min(1, dt * 0.7 * rush);
        // It leans into its turns, shows us its back, and its belly when it flies.
        const lean = Math.cos(head.yaw) * (act === "fly" ? (head.pitch > 0.45 ? -0.9 : 0.6) : act === "charge" ? -0.3 : act === "hold" ? 0.35 : 0.2 + 0.2 * hand.near) - head.turn * 1.4;
        head.roll += (lean - head.roll) * Math.min(1, dt * (act === "fly" ? 1.1 : 0.5));

        advance(head.speed * dt);

        const hard = act === "charge" ? 1.7 : act === "dive" || act === "rise" ? 1.25 : act === "fly" ? 0.7 : story === "glad" ? 1.5 : act === "hold" ? 0.45 - 0.3 * hand.near : 1;
        const glad = story === "glad" && !reduced; // one quick beat of the tail
        effort += (hard - effort) * Math.min(1, dt * (glad ? 2 : 0.6));
        beat += (dt * TAU * (0.6 + 0.4 * effort) * (glad ? 3 : 1)) / STROKE / (reduced ? 1.6 : 1);
        const look = pointer && calm ? clamp(((pointer.y - middle.py) / 40) * side * 0.8, -1, 1) * hand.there : 0;
        gaze += (look - gaze) * Math.min(1, dt * 0.7);
        const spread = act === "fly" ? 0.7 : 0;
        // It shakes its head when it is cross.
        whale.pose(trail, { beat, gaze: gaze + 0.5 * anger * Math.sin(anger * 17), effort, spread });
        if (family) {
          // On our side of its mother, a little deeper.
          const aside = 7.4 * Math.cos(head.yaw) + 0.8 * Math.sin(clock * 0.23);
          calf.pose(trail, { beat: beat * 1.8, lag: 7 + 2 * Math.sin(clock * 0.17), aside, below: 1, effort: 1.2, spread });
        }

        // We go along with its middle, or with its tail when that is all there is to see.
        focus += ((act === "dive" ? 0.62 : act === "arch" ? 0.48 : MIDDLE) - focus) * Math.min(1, dt * 0.5);
        trail(LENGTH * focus, spot);
        const still = act === "fly" || act === "charge" ? (upright ? 0.75 : 0.4) : 1;
        eye.x += (spot[0] - lastX) * still;
        eye.z += (spot[2] - lastZ) * still;
        [lastX, lastZ] = [spot[0], spot[2]];
        const slow = Math.min(1, dt * (still < 1 ? 0.06 : 0.45));
        eye.x += (spot[0] - eye.x) * slow;
        eye.z += (spot[2] - distance() + (drawing() ? 0 : 2 * hand.there + 2 * Math.sin(clock / 19)) - eye.z) * slow;
        [middle.x, middle.z] = [spot[0], spot[2]];
        [middle.px, middle.py] = inPicture(...spot);
        middle.half = Math.max(30, ((LENGTH * 0.5 * eye.f) / distance()) * Math.abs(Math.cos(head.yaw)));
      }

      // ---- the clouds around it ---------------------------------------------------------
      const puffs = Array.from({ length: 300 }, () => ({ life: 0, age: 1 }));
      let newest = 0;
      let breath = 0; // how much of a puff is still to come
      let song = 0; // and of a ring of its song
      function puff(x, y, z, vx, vy, vz, size, life, tone, falls) {
        newest = (newest + 1) % puffs.length;
        Object.assign(puffs[newest], { kind: newest, x, y, z, vx, vy, vz, size, life, tone, falls, age: 0 });
      }

      function stir(dt, pointer) {
        sea.settle(dt);
        const { bone, along } = whale;
        for (let i = 1; i < along.length; i += 3) {
          const b = i * 12;
          const half = HALF(along[i]) * LENGTH;
          const [x, y, z] = [bone[b], bone[b + 1], bone[b + 2]];
          if (y > half + 2.5 || y < -half - 6) continue;
          const reach = half + 3.2;
          if (y > -half - 1) {
            // It swims through them: they give way and close again behind it.
            sea.push(x, z, reach, half * 0.75, -0.8, Math.min(1, dt * 2.2));
          } else {
            // It comes from below: they bulge.
            sea.push(x, z, reach + 1, 0, 2.2, Math.min(1, dt * 1.6));
          }
        }
        const at = pointer && inClouds(pointer.x, pointer.y);
        if (at) {
          // The hand parts them, less so where the whale is in between.
          const [x, z, deep] = at;
          const wide = clamp(deep * 0.17, 6, 13);
          sea.push(x, z, wide, wide * 0.55, -7 * (1 - 0.8 * hand.near) * clamp(1.9 - deep / 60, 0.2), Math.min(1, dt * 3));
        }
        for (const ring of rings) {
          ring.age += dt;
          if (ring.age > 0 && ring.age < ring.last) sea.ripple(ring.x, ring.z, 5 + ring.age * ring.fast, ring.up * (1 - ring.age / ring.last));
        }
        while (rings.length && rings[0].age > rings[0].last) rings.shift();
        if (story === "singing" && head.y < -5) {
          // It sings down there: the clouds swell where it will come up, and light rises from them.
          const [x, z] = [eye.x - Math.cos(home()) * 13, eye.z + away - Math.sin(home()) * 13];
          sea.push(x, z, 9, 0, 4, Math.min(1, dt * 1.5));
          for (song += dt * 24; song > 1; song--) {
            if (r() < 0.1) ring(0, 12, 2.6, 2.5, x, z);
            const [a, go] = [r() * TAU, between(0, 5)];
            puff(x + Math.cos(a) * go, 2, z + Math.sin(a) * go, 0, between(3, 9), 0, 0, between(1, 2.4), SPARK, 2);
          }
        }
        sea.update();

        // Whatever is in the clouds gets covered by them, and they run off it once it is out.
        const [fast, slow] = [Math.min(1, dt * 5), dt * 0.7];
        for (const g of swimming()) {
          for (let i = 0; i < g.rows; i++) {
            for (let j = 0; j < g.cols; j++) {
              const k = i * g.cols + j;
              if (g.y[k] < sea.height(g.x[k], g.z[k]) + 0.35) g.wet[k] += (1 - g.wet[k]) * fast;
              else {
                g.wet[k] *= 1 - dt * (0.13 + 0.4 * (1 - Math.max(0, g.ny[k])));
                if (g.cols > 9 && j > 0 && j < g.cols - 1) {
                  const above = j < g.cols / 2 ? k - 1 : k + 1;
                  g.wet[k] += Math.max(0, g.wet[above] - g.wet[k]) * slow;
                }
              }
            }
          }
        }
        const { body } = whale;
        for (let n = 0; n < 40; n++) {
          const k = (r() * body.x.length) | 0;
          if (body.wet[k] < 0.4 || body.wet[k] > 0.97 || r() > dt * 14) continue;
          const [x, y, z] = [body.x[k], body.y[k], body.z[k]];
          if (y < sea.height(x, z) + 0.8) continue;
          const [nx, ny, nz] = [body.nx[k], body.ny[k], body.nz[k]];
          const go = head.speed * 0.75;
          puff(x + nx * 0.2, y, z + nz * 0.2, Math.cos(head.yaw) * go + nx * 0.8, ny * 0.5, Math.sin(head.yaw) * go + nz * 0.8, between(0.2, 0.55), between(1.6, 3), 4.2 + 1.5 * r(), 2.4);
        }

        // Its breath: a bushy cloud that hangs in the last light for a while.
        if (blow > 0 && blow < 1.5 && head.y > 1) {
          whale.at(0.2, bones);
          for (breath += dt * 80; breath > 1; breath--) {
            const up = between(3.5, 9) * (1 - blow * 0.35);
            const [a, b, go] = [between(-0.24, 0.24) * up, between(-0.24, 0.24) * up, head.speed * 0.9];
            const [x, y, z] = [0, 1, 2].map((q) => bones[q] + bones[9 + q] * 1.6);
            puff(x, y, z, Math.cos(head.yaw) * go + a, up, Math.sin(head.yaw) * go + b, between(0.12, 0.34), between(3, 6), between(7.5, 9.5), -0.05);
            if (story === "glad" && breath < 40 && r() < 0.5) puff(x, y, z, Math.cos(head.yaw) * go + a * 2, up * 1.5, Math.sin(head.yaw) * go + b, 0, between(1.5, 3.5), SPARK, 2);
          }
        }
        for (const p of puffs) {
          if (p.age >= p.life) continue;
          p.age += dt;
          const drag = p.falls < 0 ? Math.exp(-dt * 0.9) : 1;
          p.vy = p.vy * drag - Math.max(0, p.falls) * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          if (p.falls < 0) p.size += dt * 0.13;
          else if (p.y < sea.height(p.x, p.z) - p.size) p.age = p.life;
        }
      }
      const bones = new Float32Array(12);
      const rings = []; // the ones that run over the clouds, oldest first
      const ring = (wait, fast, up, last, x = middle.x, z = middle.z) => rings.push({ x, z, age: -wait, fast, up, last });
      // Which place in the clouds one points at: x, z and how far away. Nothing for the sky.
      const inClouds = (px, py) => {
        const deep = ((eye.y - 0.5) * eye.f) / (py - eye.horizon);
        return deep > 0 && deep < 130 ? [eye.x + ((px - eye.cx) * deep) / eye.f, eye.z + deep, deep] : null;
      };

      // Throws clouds up where the whale breaks through them.
      let wasOut = false;
      function splash() {
        const out = head.y > 0.5;
        if (out !== wasOut && Math.abs(head.pitch) > 0.55) {
          for (let n = 0; n < 90; n++) {
            const [a, go] = [r() * TAU, between(1, 6)];
            puff(head.x + Math.cos(a) * 2, 0, head.z + Math.sin(a) * 2, Math.cos(a) * go + head.speed * 0.4 * side, between(3, 11), Math.sin(a) * go, between(0.3, 1.1), between(3, 5), between(5, 8), 4);
          }
          if (act === "charge" || act === "fly") ring(0, 9, 1.8, 5);
        }
        wasOut = out;
      }

      // ---- the puzzle -----------------------------------------------------------------
      // Finds where a place on the skin is in the picture, and whether it can be seen. The
      // stars are on the side that it shows us.
      function onSkin(o) {
        const g = whale.body;
        const i = clamp(1 + o.s ** (1 / 1.08) * (g.rows - 2), 1, g.rows - 1.001);
        const v = o.v * side;
        const j = (v < 0 ? v + 1 : v) * (g.cols - 1);
        const k = (i | 0) * g.cols + (j | 0);
        const [fi, fj] = [i - (i | 0), j - (j | 0)];
        const between4 = (list) => lerp(lerp(list[k], list[k + 1], fj), lerp(list[k + g.cols], list[k + g.cols + 1], fj), fi);
        o.x = Math.floor(between4(g.sx));
        o.y = Math.floor(between4(g.sy));
        const z = between4(g.z) - eye.z;
        o.seen = o.x >= 0 && o.y >= 0 && o.x < w && o.y < h && Math.abs(pic.far[o.y * w + o.x] - z) < 1.1 && (drawing() || between4(g.wet) < 0.5);
      }

      let round = done ? ROUNDS.length : from; // how many shapes are finished
      let lines = []; // { a, b, step, grown }: step says when it was drawn in this round, 0 is not yet
      let path = []; // the stars one has been to, in this order
      let age = 9; // seconds since this shape appeared
      let held = false; // whether the hand that finished the last shape is still down
      let pulling = false; // whether the hand that is down holds the end of the line
      let afresh = false; // whether it was put down where one is stuck: a new line, if it does not move
      let lost = false; // whether it cannot be finished any more
      let falls = 0; // how often one got stuck in this round
      let asked = 0; // how much help the page wants
      const joins = (line, a, b) => (line.a === a && line.b === b) || (line.a === b && line.b === a);
      const missing = (after = 0) => lines.filter((l) => !l.step || (after && l.step >= after));

      function setUp() {
        const shape = ROUNDS[Math.min(round, ROUNDS.length - 1)];
        // What one has drawn stays, unless it has to be drawn again.
        const redone = ([a, b]) => shape.some((pair) => pair.includes(a) && pair.includes(b));
        const older = ROUNDS.slice(0, round).filter((old) => !old.some(redone)).flat();
        const line = (step) => ([a, b, under]) => ({ a: stars[a], b: stars[b], under, step, grown: 1, fade: 0 });
        lines = [...older.map(line(-1)), ...shape.map(line(round < ROUNDS.length ? 0 : -1))];
        [path, falls, lost] = [[], 0, false];
      }

      // Whether `left` can be drawn in one stroke from `start`: it has to hang together, and only
      // where one starts and where one ends there can be an odd number of lines.
      function possible(start, left) {
        const odd = stars.filter((s) => left.filter((l) => l.a === s || l.b === s).length % 2);
        if (odd.length && !(odd.length === 2 && odd.includes(start))) return false;
        const reached = new Set([start]);
        for (let n = 0; n < left.length; n++) {
          for (const l of left) if (reached.has(l.a) || reached.has(l.b)) reached.add(l.a).add(l.b);
        }
        return left.every((l) => reached.has(l.a));
      }
      // Where one can start: if somebody has, and it was right, that is the only answer.
      function starts() {
        const good = stars.filter((s) => possible(s, missing(1)));
        return good.includes(path[0]) ? [path[0]] : good;
      }
      const wayOn = (star) => path.length > 0 && lines.find((l) => !l.step && joins(l, path.at(-1), star));
      const stuck = () => lost && path.length > 1 && !stars.some(wayOn);
      const nextStar = () =>
        lost || !path.length ? starts()[0] : stars.find((s) => wayOn(s) && possible(s, missing().filter((l) => l !== wayOn(s))));
      // The stars that call: where to start, once one has been stuck twice, or the next one when
      // somebody asks for help.
      function calling() {
        if (story !== "drawing") return [];
        if (falls > 1 && (stuck() || !path.length)) return starts();
        return asked > 1 ? [nextStar()] : [];
      }

      // Takes lines back until only the first `keep` stars are left. They fade.
      function goBack(keep) {
        for (const l of lines) if (l.step >= Math.max(1, keep)) [l.step, l.fade] = [0, 1];
        path.length = keep;
        lost = keep > 0 && !possible(path[keep - 1], missing());
      }
      // Somebody comes to a star. `fresh` is when they put their finger down right there.
      function touch(star, fresh) {
        const here = path.at(-1);
        const line = wayOn(star);
        if (fresh && here && ((stuck() && star !== here) || (lost && calling().includes(star)))) {
          // No way on: wherever they press, a new line begins.
          goBack(0);
          path.push(star);
        } else if (star === here) {
          if (fresh) afresh = stuck();
          return;
        } else if (line) {
          line.step = path.length;
          line.grown = 0;
          path.push(star);
          delight = 1;
          ring(0.1, 7, 0.9, 3);
        } else if (star === path.at(-2)) goBack(path.length - 1);
        else if (!here || (fresh && path.length === 1)) path = [star];
        else {
          if (fresh) {
            star.shake = 1;
            tell("bad");
          }
          return;
        }
        afresh = false;
        star.flare = 1;
        lost = !possible(star, missing());
        sing(path.length - 1);
        if (!missing().length) {
          round++;
          story = "glad";
          held = true;
          age = 0;
          blow = -0.3;
          for (let i = 0; i < 3; i++) ring(i * 0.5, 11, 2, 5);
        } else if (stuck()) {
          // Nothing goes from here, and it is not finished.
          anger = 1;
          falls++;
          tell("bad");
        }
      }
      const nearest = (x, y, reach) => {
        let best = null;
        for (const star of stars) {
          if (!lines.some((l) => l.step >= 0 && (l.a === star || l.b === star))) continue;
          const far = Math.hypot(star.x - x, star.y - y);
          if (far < reach) [best, reach] = [star, far];
        }
        return best;
      };

      const FALL = 2.4; // seconds
      const light = { fromX: 0, fromY: 0, age: -1 }; // the lost one, once it falls
      const falling = (time) => {
        const k = clamp(time / FALL);
        return [
          Math.round(lerp(light.fromX, w * 0.5, smooth(0, 1, k)) + w * 0.06 * Math.sin(time * 1.7) * 4 * k * (1 - k)),
          Math.round(lerp(light.fromY, h * 0.44, k * k) - Math.sin(Math.PI * Math.min(1, k * 1.15)) * h * 0.13),
        ];
      };
      function play(dt, pointer) {
        age += dt;
        const over = pointer && story === "drawing" && nearest(pointer.x, pointer.y, REACH);
        for (const star of stars) {
          star.near += ((star === over ? 1 : 0) - star.near) * Math.min(1, dt * 12);
          star.flare = Math.max(0, star.flare - dt / 1.2);
          star.shake = Math.max(0, star.shake - dt / 0.4);
        }
        for (const line of lines) {
          line.grown = Math.min(1, line.grown + dt / 0.25);
          line.fade = Math.max(0, line.fade - dt / 0.7);
        }
        if (!pointer?.down) {
          if (afresh && story === "drawing") {
            const end = path.at(-1);
            goBack(0);
            touch(end, false);
          }
          held = pulling = afresh = false;
        }
        if (pointer?.down && !held && story === "drawing") {
          // All along the way since the last picture, because a hand can be quick. To get from
          // one star to the next takes more than half of the way, or it would flicker. And a star
          // that lies beside a line one may be following has to be meant.
          const parts = Math.ceil(Math.hypot(pointer.dx, pointer.dy) / 4) || 1;
          for (let i = parts - 1; i >= 0 && story === "drawing"; i--) {
            const [x, y] = [pointer.x - (pointer.dx * i) / parts, pointer.y - (pointer.dy * i) / parts];
            const [star, here] = [nearest(x, y, REACH), path.at(-1)];
            // Only the end of the line can be pulled, so that no other way undoes anything.
            if (!star || !(pulling ||= !here || star === here)) continue;
            let reach = here ? 0.4 * Math.hypot(star.x - here.x, star.y - here.y) : REACH;
            for (const l of lines) {
              if (l.step || (l.a !== here && l.b !== here) || l.a === star || l.b === star) continue;
              const [dx, dy] = [l.b.x - l.a.x, l.b.y - l.a.y];
              const k = clamp(((star.x - l.a.x) * dx + (star.y - l.a.y) * dy) / (dx * dx + dy * dy));
              reach = Math.min(reach, 0.7 * Math.hypot(l.a.x + dx * k - star.x, l.a.y + dy * k - star.y));
            }
            if (Math.hypot(star.x - x, star.y - y) < reach) touch(star, false);
          }
        }
        if (story === "over") {
          for (const speck of dust) {
            const close = pointer && speck.seen && Math.hypot(speck.x - pointer.x, speck.y - pointer.y) < REACH * 1.6;
            speck.awake = clamp(speck.awake + (close ? dt * 3 : -dt / 7));
          }
        } else if (story === "glad" && age > CHEER) {
          story = round < ROUNDS.length ? "drawing" : "singing";
          age = 0;
          if (story === "drawing") setUp();
          else {
            begin("sing");
            for (let i = 0; i < 4; i++) ring(i * 1.2, 11, 2.2, 7);
          }
        } else if (story === "singing" && act === "fly" && head.pitch < 0.5) {
          story = "falling";
          whale.at(0.02, bones);
          light.age = 0;
          [light.fromX, light.fromY] = inPicture(...bones);
        } else if (story === "falling") {
          // Thrown up from its nose, and then down through the air like a feather.
          light.age += dt;
          if (light.age >= FALL) {
            light.age = -1;
            story = "over";
            setUp();
            found(...falling(FALL));
          }
        }
      }

      const live = (dt, pointer) => {
        swim(dt, pointer);
        stir(dt, pointer);
        splash();
        drift(dt);
      };

      let gold = 0;
      function draw(dt, pointer) {
        walk.floor.fill(h);
        walk.last.fill(0.3);
        pic.ink.fill(NOTHING);
        pic.far.fill(1e9);
        drawClouds(pic, eye, walk, sea.near, 0, walk.far, 0, 1);
        drawFar();
        showing = 0;
        for (const g of swimming()) {
          light3d(g, eye);
          showing += drawSheet(pic, g, clock);
        }
        for (const p of puffs) {
          if (p.age >= p.life) continue;
          if (p.tone === SPARK) drawSpark(p);
          else drawPuff(pic, eye, p.x, p.y, p.z, p.size, p.tone, Math.sqrt(1 - p.age / p.life), p.kind);
        }
        drawBalloon();
        drawBirds();
        drawBeyond(pic, eye, beyond, land);
        drawEyes();
        drawStars();
        drawString(pointer);
        drawLight();
        const blue = 0.5 - 0.5 * Math.cos((clock / EVENING) * TAU);
        // While the light falls, everything turns to gold.
        gold += ((story === "falling" ? 1 : 0) - gold) * dt * (story === "falling" ? 0.6 : 0.12);
        for (let i = 0; i < colours.length; i++) {
          const [day, dusk, gilt] = PALETTE[i];
          colours[i] = pack(mix(mix(day, dusk, blue), gilt, gold));
        }
        const { ink } = pic;
        for (let p = 0; p < ink.length; p++) screen.data[p] = colours[ink[p]];
        screen.show();
      }

      // The far clouds hardly move, so they get a picture of their own, of which only half
      // the columns are painted for every frame. It is shown when both halves are ready.
      let [distant, coming] = [makePicture(w, h), makePicture(w, h)];
      const top = Math.max(0, eye.horizon - 30);
      const bottom = Math.min(h, Math.ceil(eye.horizon + ((eye.y + 5) * eye.f) / walk.z[walk.far]));
      const was = { ...eye }; // where the eye was when the first half was painted
      let half = 0;
      function drawFar() {
        do {
          if (half === 0) {
            Object.assign(was, eye);
            coming.ink.fill(NOTHING);
          }
          for (let x = 0; x < w; x++) walk.floor[x] = Math.min(bottom, walk.floor[x] + 6);
          drawClouds(coming, was, walk, sea.far, walk.far, walk.z.length, half, 2);
          half = 1 - half;
          if (half === 0) [distant, coming] = [coming, distant];
        } while (first && half);
        first = false;
        for (let p = top * w; p < bottom * w; p++) {
          if (pic.ink[p] !== NOTHING || distant.ink[p] === NOTHING) continue;
          pic.ink[p] = distant.ink[p];
          pic.far[p] = distant.far[p];
        }
      }
      let first = true;

      const dot = (x, y, colour) => {
        if (colour !== NOTHING && x >= 0 && y >= 0 && x < w && y < h) pic.ink[(y | 0) * w + (x | 0)] = colour;
      };
      const cross = (x, y, arm, colour) => {
        for (let i = 1; i <= arm; i++) {
          dot(x + i, y, colour);
          dot(x - i, y, colour);
          dot(x, y + i, colour);
          dot(x, y - i, colour);
        }
      };

      const hoop = (x, y, radius, colour, every = 1) => {
        const reach = Math.ceil(radius);
        for (let j = -reach; j <= reach; j++) {
          for (let i = -reach; i <= reach; i++) {
            if (Math.abs(Math.hypot(i, j) - radius) < 0.5 && (i + j + 64) % every === 0) dot(x + i, y + j, colour);
          }
        }
      };
      function drawSpark(p) {
        const [x, y] = inPicture(p.x, p.y, p.z);
        const k = p.age / p.life;
        if (k < 0.6) cross(x, y, 1, p.kind % 3 ? DIM : FLAME);
        dot(x, y, k < 0.8 ? (p.kind % 3 ? STAR : GOLD) : DIM);
      }

      const bead = { s: 0, v: 0, x: 0, y: 0, seen: false };
      // Dots along a line, `apart` pixels from each other, from k = `first` to `last`. `colour`
      // is asked for each one. Under it comes a second one in the colour `edge`, and to the right
      // of them more if it is `wide`. Where it passes under another line there is a gap.
      function drawLine(line, a, apart, last, colour, edge = NOTHING, wide = false) {
        const b = line.a === a ? line.b : line.a;
        const long = Math.hypot(a.x - b.x, a.y - b.y);
        const many = Math.max(2, Math.round(long / apart));
        const gap = line.a === a ? line.under : 1 - line.under;
        for (let i = 1; i < many; i++) {
          const k = i / many;
          if (k > last) return;
          if (Math.abs(k - gap) * long < 5) continue;
          bead.s = lerp(a.s, b.s, k);
          bead.v = lerp(a.v, b.v, k);
          onSkin(bead);
          if (!bead.seen) continue;
          const ink = colour(k, i);
          if (ink === NOTHING) continue;
          for (let n = 0; n <= (wide ? 1 : 0); n++) {
            dot(bead.x + n, bead.y + 1, edge);
            dot(bead.x + n, bead.y, ink);
          }
        }
      }

      function drawStars() {
        for (const speck of dust) {
          // With every shape there are more of the small ones. They keep quiet while somebody draws.
          if (speck.rank > 0.25 + 0.25 * round) continue;
          onSkin(speck);
          if (!speck.seen) continue;
          const shine = speck.size * 0.8 + 0.25 * Math.sin(clock * 0.7 + speck.phase) + speck.awake * 1.2;
          if (speck.awake > 0.75 && speck.size > 0.2) cross(speck.x, speck.y, 1, DIM);
          dot(speck.x, speck.y, drawing() ? skin + 3 : shine > 0.75 ? STAR : shine > 0.25 ? DIM : FAINT);
        }
        for (const star of stars) onSkin(star);

        const here = path.at(-1);
        const no = stuck();
        const pulse = (clock * 0.3) % 1;
        const blink = clock % 1 < 0.7;
        const shiny = story !== "drawing" && story !== "over";
        lines.forEach((line, n) => {
          const { a, b, step } = line;
          if (step > 0) {
            // It grows from where one came from.
            drawLine(line, path[step - 1], 0.9, line.grown, (k) => (Math.abs(k - pulse) < 0.12 && !shiny ? GOLD : WHITE), STAR);
          } else if (step < 0) drawLine(line, a, story === "over" ? 2 : 0.9, 1, (k) => (shiny || Math.abs(k - pulse) < 0.1 ? STAR : DIM));
          else if (age > 0.3 + n * 0.06) {
            const open = here && story === "drawing" && (here === a || here === b);
            const march = (clock * 1.6) % 1;
            if (open) drawLine(line, here, 1, 1, (k, i) => ((i - march * 5 + 500) % 5 < 2.5 ? GOLD : NOTHING), FLAME);
            else drawLine(line, a, no ? 4 : 5, 1, () => (no && blink ? RED : STAR), no && blink ? RED : STAR, true);
          }
          if (!step && line.fade > 0) drawLine(line, a, 0.9, 1, () => (line.fade > 0.5 ? DIM : FAINT));
        });

        const pulsing = calling();
        for (const star of stars) {
          if (!star.seen) continue;
          const many = lines.filter((l) => l.a === star || l.b === star);
          const old = many.every((l) => l.step < 0);
          const x = star.x + Math.round(2 * star.shake * Math.sin(star.shake * 20));
          const { y } = star;
          if (!many.length) dot(x, y, DIM);
          else if (path.includes(star) || old) {
            const arm = (old && !shiny ? 2 : 3) + Math.round(5 * star.flare);
            cross(x, y, arm, DIM);
            cross(x, y, Math.max(1, arm - 2), STAR);
            for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) dot(x + i, y + j, DIM);
            dot(x, y, WHITE);
            if (star === here && story === "drawing") {
              // This is where it goes on, also after the hand has let go.
              hoop(x, y, 6, no ? RED : GOLD);
              if (!no && !pulsing.length) hoop(x, y, 7 + 3 * Math.abs(((clock * 0.8) % 2) - 1), GOLD);
            }
          } else if (age > 0.06 * many.length) {
            // An empty socket. Where one can go from here it has a golden edge that breathes, and
            // it fills a little when the hand is near.
            const gold = story === "drawing" && (!here ? !pulsing.length : wayOn(star));
            for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (i * i + j * j < 14) dot(x + i, y + j, gold && star.near > 0.3 ? skin + 4 : skin);
            const breath = 0.5 + 0.5 * Math.sin(clock * 3);
            hoop(x, y, 4, gold ? (breath > 0.35 ? GOLD : FLAME) : DIM);
          }
          if (pulsing.includes(star)) {
            const k = (clock * 0.9) % 1;
            hoop(x, y, 5, GOLD);
            hoop(x, y, 6 + 7 * k, k < 0.6 ? GOLD : FLAME, k < 0.6 ? 1 : 2);
          }
        }
      }
      // From the last star to the hand, so that one sees what one is doing.
      function drawString(pointer) {
        const here = path.at(-1);
        if (!here || !pulling || !pointer?.down || story !== "drawing") return;
        const [dx, dy] = [pointer.x - here.x, pointer.y - here.y];
        const far = Math.hypot(dx, dy);
        for (let d = 7; d < far; d += 2) dot(here.x + (dx * d) / far, here.y + (dy * d) / far, WHITE);
      }

      function speck(x, y) {
        // The lost light looks the same in every world.
        const size = 5.2 + 1.2 * Math.sin(clock * 1.6);
        for (let j = -7; j <= 7; j++) {
          for (let i = -7; i <= 7; i++) {
            const d = Math.hypot(i, j);
            if (d < size && BAYER[((y + j) & 7) * 8 + ((x + i) & 7)] < (1 - d / size) * 0.9) dot(x + i, y + j, GOLD);
          }
        }
        dot(x, y, WHITE);
        dot(x + 1, y, WHITE);
        dot(x, y + 1, WHITE);
        dot(x + 1, y + 1, WHITE);
      }
      function drawLight() {
        if (light.age >= 0) {
          for (let i = 40; i > 0; i--) {
            // What it loses on the way glimmers for a moment.
            const [x, y] = falling(light.age - i * 0.05);
            const loose = LACE[(i * 7 + ((light.age * 3) | 0) * 11) & 4095];
            if (light.age > i * 0.05 && loose * 40 > i) dot(x + (loose - 0.5) * i * 0.7, y + i * 0.25 + (i % 3), i < 12 ? GOLD : FLAME);
          }
          speck(...falling(light.age));
        } else if (drawing() && !path.length && blow > 0.8 && blow < 7.5) {
          // It dances on the whale's breath, and sinks back in.
          whale.at(0.2, bones);
          const k = (blow - 0.8) / 6.7;
          speck(...inPicture(bones[0] + 0.7 * Math.sin(blow * 1.9), bones[1] + 1.4 + 5.5 * Math.sin(Math.PI * k ** 0.8), bones[2]));
        }
      }

      const eyes = [1, -1].map((which) => ({ s: 0.208, v: 0.243 * which, x: 0, y: 0, seen: false }));
      function drawEyes() {
        const shut = delight > 0.45 || clock % 7.3 < 0.25;
        for (const e of eyes) {
          onSkin(e);
          if (!e.seen) continue;
          for (let i = -1; i <= 1; i++) {
            dot(e.x + i, e.y - 1, skin + 5);
            dot(e.x + i, e.y, shut ? skin + 3 : skin);
            dot(e.x + i, e.y + 1, skin + (shut ? 5 : 4));
          }
          if (!shut) dot(e.x + (e.v > 0 ? 1 : -1) * Math.sign(Math.cos(head.yaw)), e.y, WHITE);
        }
      }

      // Small things that go the same way as the whale, for its size. They are where they
      // are in the air, not in the picture.
      const wind = { x: SPEED, z: 0, atX: 0, atZ: 0 };
      const balloon = { x: 15.5, y: 12.5, z: 60 };
      const birds = Array.from({ length: 7 }, (_, i) => ({ lag: i * 0.55 + 0.4 * r(), off: (i % 2 ? 1 : -1) * i * 0.42, up: 0.5 * r() }));
      const flock = { x: -9, y: 12.5, z: 62 }; // behind the whale
      function drift(dt) {
        const [vx, vz] = [(eye.x - wind.atX) / dt, (eye.z - wind.atZ) / dt];
        [wind.atX, wind.atZ] = [eye.x, eye.z];
        const slow = Math.min(1, dt * 0.25);
        wind.x += (clamp(vx, -4, 4) - wind.x) * slow;
        wind.z += (clamp(vz, -4, 4) - wind.z) * slow;
        for (const [o, own, wide] of [[balloon, -0.12, 46], [flock, 0.35, 60]]) {
          o.x += (wind.x + own) * dt;
          o.z += wind.z * dt;
          // Gone on one side, there will be another one on the other side after a while.
          const off = o.x - eye.x;
          if (Math.abs(off) > wide) o.x -= Math.sign(off) * (2 * wide - 1);
        }
        balloon.z += (eye.z + 60 - balloon.z) * slow;
        flock.z += (eye.z + 62 - flock.z) * slow;
      }
      function drawBalloon() {
        const [x, y, deep] = inPicture(balloon.x, balloon.y + 0.7 * Math.sin(clock * 0.21), balloon.z);
        const cloth = clock % 11 < 2.6 ? ALIGHT : CLOTH;
        BALLOON.forEach((row, j) => {
          for (let i = 0; i < 8; i++) {
            const colour = cloth[row[i]] ?? NOTHING;
            const [px, py] = [x + i - 4, y + j - 6];
            if (colour !== NOTHING && pic.far[py * w + px] > deep) dot(px, py, colour);
          }
        });
      }
      function drawBirds() {
        const way = Math.sign(wind.x);
        for (const bird of birds) {
          const time = clock * 0.16 - bird.lag * 0.12;
          const [px, py, deep] = inPicture(
            flock.x + 5 * Math.sin(time) - way * bird.lag, flock.y + 1.8 * Math.sin(time * 1.7) + bird.up, flock.z + bird.off + 3 * Math.cos(time)
          );
          if (px < 2 || px > w - 3 || py < 2 || py > h - 3 || pic.far[py * w + px] < deep) continue;
          // A few beats, then a glide.
          const flap = Math.sin(clock * 5 + bird.lag * 4);
          const wing = (clock * 0.3 + bird.lag) % 1 < 0.45 ? 0 : flap > 0.35 ? -1 : flap < -0.35 ? 1 : 0;
          dot(px, py, skin + 1);
          dot(px - 1, py + wing, skin + 1);
          dot(px + 1, py + wing, skin + 1);
        }
      }

      setUp();
      // Before anybody looks, it has already come up from the clouds.
      surface("rise", 9, -4, 0.35);
      for (let i = 0; i < 56; i++) swim(0.14, null);
      for (let i = 0; i < 24; i++) live(0.25, null);

      return {
        frame(t, dt, pointer) {
          if (dt > 0) live(dt, drawing() || story === "over" ? pointer : null);
          draw(dt, pointer);
          play(dt, pointer);
        },
        // On a star it belongs to the puzzle. Elsewhere it is a knock on the clouds: it goes round,
        // and the whale answers with a breath.
        press(x, y) {
          const star = story === "drawing" && nearest(x, y, REACH * 1.3);
          if (star) {
            touch(star, true);
            pulling = star === path.at(-1);
            return;
          }
          const at = inClouds(x, y);
          if (at) ring(0, 9, 1.3, 3, at[0], at[1]);
          if (act === "swim" && blow > 9) blow = -0.8;
        },
        goal() {
          const of = ROUNDS.length;
          if (story === "drawing") return { round, of, part: 1 - missing().length / lines.filter((l) => l.step >= 0).length };
          return round < of ? { round: round - 1, of, part: 1 } : { round, of, part: 1 };
        },
        help(level) {
          asked = level;
          if (story !== "drawing") return "";
          if (stuck() && !level) {
            if (falls < 2) return "stuck: lines are left. press any star to restart";
            return calling().includes(path[0]) ? "stuck. the start was right, try another way" : "stuck. start at a pulsing star";
          }
          if (level > 1) return lost ? "this way it cannot work. start at the pulsing star" : `${path.length ? "go on to" : "start at"} the pulsing star`;
          if (!level) return "draw over every dotted line, all in one go";
          return [
            "start at a star where three dotted lines meet",
            "start where three dotted lines meet, and leave no loop behind you",
            "start where three dotted lines meet. finish a part before you leave it",
          ][round];
        },
        // Where the little hand goes: how the first shape can begin, later just the next step.
        demo(level) {
          if (story !== "drawing") return null;
          const at = (star, down) => [star.x, star.y, down];
          const here = path.at(-1);
          if (level) return [...(here && !lost ? [at(here, false), at(here, true)] : [at(nextStar(), false)]), at(nextStar(), true)];
          const way = here || round ? [] : [1, 2, 3].map((n) => stars[n]);
          return way.length ? [at(way[0], false), ...way.map((star) => at(star, true))] : null;
        },
        again() {
          if (story !== "drawing") return;
          goBack(0);
        },
      };
    },
  });
})();
