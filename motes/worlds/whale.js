// A whale as big as weather swims through a sea of clouds at blue hour, with the stars of
// Cetus in its skin. The clouds are a map of heights, walked through column by column from
// near to far. The whale is a model of a humpback whose body follows the path of its head.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, fbm, hex, pack, BAYER } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  // Lengths are in units of about half a metre, if the whale were a real one.
  const LENGTH = 30; // of the whale, from its chin to the notch in its tail
  const SPEED = 2.7; // how far it swims in a second
  const STROKE = 9; // seconds from one beat of the tail to the next
  const SUN = [0.76, 0.27, 0.59]; // the way to the last light: right, up, away from us

  // Clouds and sky share one row of colours, from the blue shadows to the last light. The
  // second row is what they turn into and back within EVENING seconds.
  const EVENING = 260;
  const AIR = [
    ["#0b1030", "#0a0e2c"], ["#141c46", "#111942"], ["#202d5e", "#1b2858"],
    ["#30417a", "#29396f"], ["#4a5890", "#3d4d86"], ["#6d6d9f", "#5a6197"],
    ["#957fa6", "#7a72a0"], ["#bd93a4", "#9c83a4"], ["#dda89f", "#c095a2"],
    ["#f2c5a4", "#dfaea4"], ["#fce4c0", "#f3cfb2"],
  ];
  const SKIN = ["#070a20", "#0c1130", "#141b45", "#1f2b5b", "#30406f", "#4d5f8c", "#7a88ab", "#aeb4cb"];
  const SHINE = ["#54466f", "#96657f", "#d08d8b", "#f4c09c"]; // the last light on skin
  const LAMP = ["#ffd98a", "#ffab5c", "#fff3d0", "#c9d6ff"];

  const PALETTE = [...AIR, ...[...SKIN, ...SHINE, ...LAMP].map((c) => [c, c])].map((pair) => pair.map(hex));
  const skin = AIR.length;
  const shine = skin + SKIN.length;
  const lamp = shine + SHINE.length;
  const NOTHING = 255;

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

  const RINGS = 52;
  const AROUND = 32;

  // A sheet of points, `rows` by `cols`, that is drawn as a skin of small triangles.
  function sheet(rows, cols, texture) {
    const n = rows * cols;
    const f = () => new Float32Array(n);
    return {
      rows, cols, texture,
      x: f(), y: f(), z: f(), // where it is
      nx: f(), ny: f(), nz: f(), // which way it faces
      sx: f(), sy: f(), // where that is in the picture
      cool: f(), warm: f(), u: f(), v: f(), wet: f(),
    };
  }

  // What is painted on the skin: how much lighter or darker, in steps of SKIN times 16.
  function paintSkin() {
    const [w, h] = [512, 128];
    const body = { w, h, data: new Int8Array(w * h) };
    for (let y = 0; y < h; y++) {
      const v = y / h;
      const a = v < 0.5 ? v : 1 - v; // both sides are nearly the same
      const other = v < 0.5 ? 0 : 40;
      for (let x = 0; x < w; x++) {
        const s = x / w;
        let c = 10 * fbm(s * 14, v * 9, 3 + other, 3);
        const mouth = MOUTH(Math.min(s, JAW));
        // The pale throat and belly, with a ragged edge.
        const edge = 0.335 + 0.05 * smooth(0.3, 0.62, s) + 0.05 * fbm(s * 16, a * 14, 9 + other, 3);
        const pale = smooth(edge - 0.02, edge + 0.035, a) * (1 - smooth(0.6, 0.76, s));
        c += pale * 34;
        // The grooves run from the chin to the navel.
        const start = s < JAW ? mouth + 0.035 : 0.3;
        if (s > 0.012 && s < 0.56 - 0.5 * Math.abs(a - 0.44) && a > start) {
          const g = (a * 46) % 1;
          if (g < 0.34) c -= 26;
          else if (g > 0.72) c += 5;
        }
        if (s < JAW) {
          const off = (a - mouth) * h;
          if (off > -0.6 && off < 0.9) c = -34;
          else if (off >= 0.9 && off < 3) c += 13;
        }
        body.data[y * w + x] = clamp(c, -110, 110);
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
        const root = 1 - smooth(0.02, 0.2, x / 64);
        const spots = smooth(0.12, 0.3, fbm(x / 9, y / 9, 5, 2));
        flipper.data[y * 64 + x] = 50 - 44 * root - 26 * spots;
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

  function makeWhale() {
    const paint = paintSkin();
    const body = sheet(RINGS + 1, AROUND + 1, paint.body);
    const right = sheet(15, 9, paint.flipper);
    const left = sheet(15, 9, paint.flipper);
    const tail = sheet(25, 6, paint.fluke);
    const fin = sheet(4, 6, paint.fluke);

    // The body at rest: how far to the side and up each point is from the backbone.
    const out = new Float32Array(body.x.length);
    const up = new Float32Array(body.x.length);
    const along = new Float32Array(RINGS + 1);
    for (let i = 0; i <= RINGS; i++) {
      const s = i === 0 ? 0 : ((i - 1) / (RINGS - 1)) ** 1.08;
      along[i] = s;
      const [top, low, half] = [TOP(s), BOTTOM(s), HALF(s)];
      const middle = lerp(low, top, 0.5);
      const head = 1 - smooth(0.17, 0.27, s);
      for (let j = 0; j <= AROUND; j++) {
        const k = i * (AROUND + 1) + j;
        const v = j / AROUND;
        const a = v < 0.5 ? v : 1 - v;
        const [c, d] = [Math.cos(v * TAU), Math.sin(v * TAU)];
        // The upper jaw is flat and narrow and sits inside the lips of the lower one.
        const upper = head * (1 - smooth(-0.03, 0.012, a - MOUTH(Math.min(s, JAW))));
        const wide = half * (1 - 0.2 * upper) * (1 + 0.05 * head * smooth(0.18, 0.3, a));
        const bulk = c > 0 ? Math.abs(d) ** lerp(0.86, 1.25, head) : Math.abs(d) ** 0.86;
        out[k] = i === 0 ? 0 : Math.sign(d) * bulk * wide * LENGTH;
        up[k] = (i === 0 ? lerp(low, top, 0.5) : middle + (c > 0 ? top - middle : middle - low) * c) * LENGTH;
        body.u[k] = s;
        body.v[k] = v;
      }
    }

    // The backbone: a place, and which way is forward, to the right and up, for each ring.
    const bone = new Float32Array((RINGS + 1) * 12);
    const at = (s, b) => {
      // The ring that s falls on, as a number with a fraction.
      const i = clamp(1 + s ** (1 / 1.08) * (RINGS - 1), 0, RINGS - 0.001);
      const k = (i | 0) * 12;
      const f = i - (i | 0);
      for (let n = 0; n < 12; n++) b[n] = lerp(bone[k + n], bone[k + 12 + n], f);
      return b;
    };

    function facing(g, flip = 1) {
      const { rows, cols, x, y, z, nx, ny, nz } = g;
      for (let i = 0; i < rows; i++) {
        const [i0, i1] = [Math.max(0, i - 1) * cols, Math.min(rows - 1, i + 1) * cols];
        for (let j = 0; j < cols; j++) {
          const around = g === body;
          const j0 = around ? (j === 0 ? cols - 2 : j - 1) : Math.max(0, j - 1);
          const j1 = around ? (j === cols - 1 ? 1 : j + 1) : Math.min(cols - 1, j + 1);
          const k = i * cols;
          const [ax, ay, az] = [x[k + j1] - x[k + j0], y[k + j1] - y[k + j0], z[k + j1] - z[k + j0]];
          const [bx, by, bz] = [x[i1 + j] - x[i0 + j], y[i1 + j] - y[i0 + j], z[i1 + j] - z[i0 + j]];
          const [cx, cy, cz] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
          const l = flip / (Math.hypot(cx, cy, cz) || 1);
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
      const start = { out: side * 0.078 * LENGTH, up: -0.062 * LENGTH };
      let [reach, drop, back] = [0, 0, 0];
      const step = (0.315 * LENGTH) / (g.rows - 1);
      for (let i = 0; i < g.rows; i++) {
        const k = i / (g.rows - 1);
        const angle = lift(k);
        const sweep = 0.42 + 0.62 * k;
        if (i) {
          reach += step * Math.cos(sweep) * Math.cos(angle);
          drop += step * Math.cos(sweep) * Math.sin(angle);
          back += step * Math.sin(sweep);
        }
        const chord = LENGTH * 0.082 * (0.72 + 0.45 * smooth(0, 0.22, k) - 0.66 * k) * Math.sqrt(1 - Math.max(0, k - 0.86) / 0.142);
        const thick = LENGTH * 0.0085 * (1 - 0.8 * k);
        const knob = LENGTH * 0.007 * Math.max(0, Math.sin(k * Math.PI * 7.5)) * (k > 0.08 ? 1 : 0);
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
      facing(g, -side);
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
          const b = lerp(lead, Math.max(trail, lead + 0.002), c) * LENGTH;
          const o = side * 0.172 * LENGTH;
          const f = -b * Math.cos(pitch);
          const u = -b * Math.sin(pitch) + (bend + 0.012 * k) * LENGTH;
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
          const u = (TOP(s) - 0.006 + (high + 0.006) * k) * LENGTH;
          const b = 0.014 * k * k * LENGTH;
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

    // Puts everything where the backbone is. `beat` is where the tail is in its stroke.
    function pose(beat, spread) {
      for (let i = 0; i <= RINGS; i++) {
        const b = i * 12;
        for (let j = 0; j <= AROUND; j++) {
          const k = i * (AROUND + 1) + j;
          body.x[k] = bone[b] + bone[b + 6] * out[k] + bone[b + 9] * up[k];
          body.y[k] = bone[b + 1] + bone[b + 7] * out[k] + bone[b + 10] * up[k];
          body.z[k] = bone[b + 2] + bone[b + 8] * out[k] + bone[b + 11] * up[k];
        }
      }
      facing(body);
      const row = (k) => -0.5 + spread + 0.26 * Math.sin(beat * 0.5 - 0.9 * k) - 0.22 * k;
      flipper(right, 1, row, 0.1 * Math.cos(beat * 0.5));
      flipper(left, -1, row, 0.1 * Math.cos(beat * 0.5));
      flukes(0.5 * Math.sin(beat - 5.1), -Math.sin(beat - 5.6));
      backFin();
    }
    return { body, parts: [body, fin, tail, left, right], bone, along, at, pose };
  }

  //@@REST@@
})();
