// Everything outside the Milky Way (js/flight/galaxies.js has the galaxies near it): the cosmic
// web that all galaxies are strung along, and the whole universe we can see, hanging in the dark.
//
// How it works: gravity made the web, so that is what we use too. While the page is idle, a box
// of 64 x 64 x 64 lumps of matter, spread almost evenly, pulls itself together in a few steps:
// empty places empty out, and what is left runs into walls, threads and knots. The box repeats
// in all directions without a seam.
//
// What the camera sees is the same web at a few sizes, each some four times larger than the one
// before. While one fades, what is left of it gathers along the threads of the next, so there is
// always more structure around what you already saw. The last one is cut to a ball: light from
// further away has not had the time to reach us.
(function () {
  const F = Sky.flight;
  const { gl } = F;
  if (!gl) return;
  const { view } = Sky;

  // ---- things worth tuning -----------------------------------------------
  const SEED = 5;
  const STEPS = 7; // in which gravity does its work
  const LUMPY = 3; // how far it gets: higher = thinner threads, heavier knots, emptier voids
  const VOIDS = 5; // how many empty places fit along a side of the box, roughly
  const SOFT = 2.6; // how little small detail there is

  const small = view.w * view.h < 70000; // a small window, as on a phone
  const POINTS = small ? 100000 : 220000; // of light in the box
  const BALL_POINTS = small ? 190000 : 420000; // and in the last ball
  const RADIUS = 4.65e10; // of that ball, in light years

  // The sizes of the web: the length of a side of the box in light years, and at which zooms it
  // appears, is there completely, begins to fade and is gone.
  const WEBS = [
    { side: 5.6e8, shown: [7.35, 8.35, 8.35, 8.8], turned: [0.3, 1.1, 0.4] },
    { side: 2.5e9, shown: [8.35, 8.75, 8.95, 9.4], turned: [1.7, 0.4, 2.2] },
    { side: 1.1e10, shown: [8.9, 9.3, 9.55, 10.05], turned: [2.9, 0.8, 1.3] },
  ];
  const BALL = { side: 5e10, shown: [9.55, 10.0], turned: [0.7, 0.5, 0.2] };
  const FOG = 6; // how much the gas along the threads glows
  const FOG_BALL = 8;
  const FOG_STEPS = 40; // more = smoother gas, but slower
  const HOME = 0.3; // where in the box we are ourselves, on all three axes
  const SPIN = 2; // degrees a second that the ball turns
  const AXIS = F.galactic(20, 78); // around this

  // From the empty places to the knots.
  const COLORS = ["#1a2a8c", "#3440e0", "#8a50ff", "#ff70c8", "#ffc870", "#fff4e0"];

  // ---- gravity -----------------------------------------------------------
  const N = 64;
  const ALL = N * N * N;
  const random = Sky.random(SEED);
  const numbers = (n = ALL) => new Float32Array(n);

  // The fast Fourier transform: takes a field apart into waves, and back.
  const flipped = Uint8Array.from({ length: N }, (_, i) => {
    let r = 0;
    for (let bit = 1, to = N / 2; bit < N; bit *= 2, to /= 2) if (i & bit) r |= to;
    return r;
  });
  const cos = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N));
  const sin = Float64Array.from({ length: N / 2 }, (_, i) => Math.sin((2 * Math.PI * i) / N));
  const lineRe = new Float64Array(N);
  const lineIm = new Float64Array(N);

  function line(re, im, from, step, sign) {
    for (let i = 0; i < N; i++) {
      const j = from + flipped[i] * step;
      lineRe[i] = re[j];
      lineIm[i] = im[j];
    }
    for (let half = 1, turn = N / 2; half < N; half *= 2, turn /= 2) {
      for (let k = 0; k < half; k++) {
        const c = cos[k * turn];
        const s = sign * sin[k * turn];
        for (let a = k; a < N; a += 2 * half) {
          const b = a + half;
          const r = lineRe[b] * c - lineIm[b] * s;
          const i = lineRe[b] * s + lineIm[b] * c;
          lineRe[b] = lineRe[a] - r;
          lineIm[b] = lineIm[a] - i;
          lineRe[a] += r;
          lineIm[a] += i;
        }
      }
    }
    for (let i = 0; i < N; i++) {
      const j = from + i * step;
      re[j] = lineRe[i];
      im[j] = lineIm[i];
    }
  }

  function* transform(re, im, sign) {
    for (const [one, a, b] of [[1, N * N, N], [N, N * N, 1], [N * N, N, 1]]) {
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) line(re, im, i * a + j * b, one, sign);
        if (i % 16 === 15) yield;
      }
    }
  }

  // The eight places of the grid around a point in the box, and how much each has to do with it.
  const near = new Int32Array(8);
  const share = new Float64Array(8);
  function look(x, y, z) {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const k = Math.floor(z);
    const i0 = (i & 63) << 12;
    const i1 = ((i + 1) & 63) << 12;
    const j0 = (j & 63) << 6;
    const j1 = ((j + 1) & 63) << 6;
    const k0 = k & 63;
    const k1 = (k + 1) & 63;
    near[0] = i0 | j0 | k0;
    near[1] = i0 | j0 | k1;
    near[2] = i0 | j1 | k0;
    near[3] = i0 | j1 | k1;
    near[4] = i1 | j0 | k0;
    near[5] = i1 | j0 | k1;
    near[6] = i1 | j1 | k0;
    near[7] = i1 | j1 | k1;
    const u = x - i;
    const v = y - j;
    const w = z - k;
    share[0] = (1 - u) * (1 - v) * (1 - w);
    share[1] = (1 - u) * (1 - v) * w;
    share[2] = (1 - u) * v * (1 - w);
    share[3] = (1 - u) * v * w;
    share[4] = u * (1 - v) * (1 - w);
    share[5] = u * (1 - v) * w;
    share[6] = u * v * (1 - w);
    share[7] = u * v * w;
  }
  // What a field on the grid is at the last point we looked at.
  function read(field) {
    let sum = 0;
    for (let n = 0; n < 8; n++) sum += field[near[n]] * share[n];
    return sum;
  }

  const place = [numbers(), numbers(), numbers()]; // of every lump, in boxes from where it began
  const crowd = numbers(); // how much matter there is in each cell, 1 on average

  function* gravity() {
    const [re, im, re2, im2] = [numbers(), numbers(), numbers(), numbers()];
    const speed = [numbers(), numbers(), numbers()];
    const wave = (i) => (i < N / 2 ? i : i - N);

    // How hard everything is pulled, from how crowded it is (as waves, in re and im).
    // Afterwards re, im and re2 have the pull along the three axes.
    const blur = Float64Array.from({ length: N }, (_, i) => {
      const x = (Math.PI * wave(i)) / N;
      return x ? (Math.sin(x) / x) ** 4 : 1;
    });
    function* pull(sharp) {
      for (let a = 0, o = 0; a < N; a++) {
        for (let b = 0; b < N; b++) {
          for (let c = 0; c < N; c++, o++) {
            const x = wave(a);
            const y = wave(b);
            const z = wave(c);
            const k = x * x + y * y + z * z;
            if (!k || a === N / 2 || b === N / 2 || c === N / 2) {
              re[o] = im[o] = re2[o] = im2[o] = 0;
              continue;
            }
            const w = 1 / (k * 2 * Math.PI * (sharp ? blur[a] * blur[b] * blur[c] : 1));
            const r = re[o] * w;
            const i = im[o] * w;
            re[o] = -x * i - y * r;
            im[o] = x * r - y * i;
            re2[o] = -z * i;
            im2[o] = z * r;
          }
        }
        if (a % 16 === 15) yield;
      }
      yield* transform(re, im, 1);
      yield* transform(re2, im2, 1);
    }

    // It begins with noise in which every size of lump has its share.
    for (let i = 0; i < ALL; i++) {
      re[i] = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
      if (i % 16384 === 0) yield;
    }
    yield* transform(re, im, -1);
    let sum = 0;
    for (let a = 0, o = 0; a < N; a++) {
      for (let b = 0; b < N; b++) {
        for (let c = 0; c < N; c++, o++) {
          const k = Math.hypot(wave(a), wave(b), wave(c));
          const much = k / (1 + (k / VOIDS) ** 2) ** ((SOFT + 1) / 2) * Math.exp(-((k / 24) ** 2));
          re[o] *= Math.sqrt(much);
          im[o] *= Math.sqrt(much);
          sum += re[o] ** 2 + im[o] ** 2;
        }
      }
      if (a % 8 === 7) yield;
    }
    const lumpy = LUMPY / Math.sqrt(sum);
    for (let i = 0; i < ALL; i++) {
      re[i] *= lumpy;
      im[i] *= lumpy;
    }
    yield;
    yield* pull(false);
    let age = 0.12; // 1 = now
    const fast = age ** 1.5;
    for (const [axis, pulled] of [re, im, re2].entries()) {
      for (let i = 0; i < ALL; i++) {
        place[axis][i] = pulled[i] * age;
        speed[axis][i] = pulled[i] * fast;
        if (i % 65536 === 0) yield;
      }
    }

    // Then again and again: see where everything is, pull, and move.
    const [px, py, pz] = place;
    const [vx, vy, vz] = speed;
    const lookAt = (o) =>
      look(px[o] * N + (o >> 12), py[o] * N + ((o >> 6) & 63), pz[o] * N + (o & 63));
    function* count() {
      crowd.fill(0);
      for (let o = 0; o < ALL; o++) {
        lookAt(o);
        for (let n = 0; n < 8; n++) crowd[near[n]] += share[n];
        if (o % 32768 === 0) yield;
      }
    }
    let then = age;
    const step = (1 - age) / STEPS;
    for (let s = 0; s < STEPS; s++) {
      yield* count();
      for (let i = 0; i < ALL; i++) re[i] = (crowd[i] - 1) / ALL;
      im.fill(0);
      yield* transform(re, im, -1);
      yield* pull(true);
      // These two factors are exact as long as things are still nearly even.
      const next = age + step / 2;
      const push = (next ** 1.5 - then ** 1.5) / age;
      const go = step / next ** 1.5;
      for (let o = 0; o < ALL; o++) {
        lookAt(o);
        px[o] += (vx[o] += read(re) * push) * go;
        py[o] += (vy[o] += read(im) * push) * go;
        pz[o] += (vz[o] += read(re2) * push) * go;
        if (o % 32768 === 0) yield;
      }
      then = next;
      age += step;
    }
    yield* count();
  }

  // ---- from lumps to points of light -------------------------------------
  // 0 in the emptiest places, 1 in the biggest knots.
  const crowded = (d) => Sky.clamp(Math.log(d / 0.25) / Math.log(400), 0, 1);

  // Points anywhere on the sheet of matter, which was flat once and is now folded into the web.
  // Most of them where the threads are: there is little to see in the empty places, and too
  // much in the knots.
  const keep = (t) => 0.1 + 0.9 * F.part(t, 0.15, 0.5) - 0.6 * F.part(t, 0.6, 0.9);
  const box = new Float32Array(POINTS * 4);
  function* sprinkle() {
    for (let i = 0, tries = 0; i < POINTS; tries++) {
      if (tries % 8192 === 0) yield;
      let x = random() * N;
      let y = random() * N;
      let z = random() * N;
      look(x, y, z);
      x += read(place[0]) * N;
      y += read(place[1]) * N;
      z += read(place[2]) * N;
      look(x, y, z);
      const t = crowded(read(crowd));
      if (random() > keep(t)) continue;
      box[i * 4] = (x / N + 2) % 1;
      box[i * 4 + 1] = (y / N + 2) % 1;
      box[i * 4 + 2] = (z / N + 2) % 1;
      box[i * 4 + 3] = t;
      i++;
    }
  }
  // The gas that glows between the points: how crowded it is, on a grid twice as fine. For that,
  // each lump is split into eight, spread out over the sheet.
  const FINE = 2 * N;
  const HALF = 0.5 / FINE; // its places are in the middle of the cells
  function* condense() {
    let much = new Float32Array(FINE ** 3);
    const at = new Int32Array(8);
    const [px, py, pz] = place;
    for (let a = 0, o = 0; a < N; a++) {
      for (let b = 0; b < N; b++) {
        for (let c = 0; c < N; c++, o++) {
          for (let n = 0; n < 8; n++) {
            at[n] = (((a + (n & 1)) & 63) << 12) | (((b + ((n >> 1) & 1)) & 63) << 6) |
              ((c + (n >> 2)) & 63);
          }
          for (let n = 0; n < 8; n++) {
            // The mean of 1, 2, 4 or 8 corners of the cell.
            let x = 0;
            let y = 0;
            let z = 0;
            for (let m = 0; m < 8; m++) {
              x += px[at[m & n]];
              y += py[at[m & n]];
              z += pz[at[m & n]];
            }
            const i = Math.floor((x / 8) * FINE + 2 * a + (n & 1) + 0.5) & 127;
            const j = Math.floor((y / 8) * FINE + 2 * b + ((n >> 1) & 1) + 0.5) & 127;
            const k = Math.floor((z / 8) * FINE + 2 * c + (n >> 2) + 0.5) & 127;
            much[(i << 14) | (j << 7) | k]++;
          }
        }
      }
      yield;
    }
    // Smoothed a little along each axis.
    for (const step of [1, FINE, FINE * FINE]) {
      const next = new Float32Array(FINE ** 3);
      const mask = step * (FINE - 1);
      for (let o = 0; o < next.length; o++) {
        const i = o & mask;
        const rest = o - i;
        next[o] = 0.5 * much[o] +
          0.25 * (much[rest + ((i + step) & mask)] + much[rest + ((i - step) & mask)]);
        if (o % 262144 === 0) yield;
      }
      much = next;
    }
    const levels = new Uint8Array(FINE ** 3);
    for (let o = 0; o < levels.length; o++) {
      levels[o] = crowded(much[o]) * 255;
      if (o % 65536 === 0) yield;
    }
    fog = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, fog);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, FINE, FINE, FINE, 0, gl.RED, gl.UNSIGNED_BYTE, levels);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  // Points of the web in the box around us, one after the other: the same ones on every screen.
  const SAME = 100000;
  function around(grow, { side, axes }) {
    let i = 0;
    const back = undo(axes);
    return () => {
      i = (i + 1) % SAME;
      const at = [0, 1, 2].map((k) => (((box[i * 4 + k] - HOME + 1.5) % 1) - 0.5) * side * grow);
      return [...along(back, at), box[i * 4 + 3]];
    };
  }

  let web, whole, fog;
  F.prepare(function* () {
    yield* gravity();
    yield* sprinkle();
    yield* condense();
    web = F.mesh(webShader, { aPoint: { data: box, size: 4 } });
    const points = (size) => around(size, WEBS[0]);
    points.many = SAME;
    yield* F.galaxies.scatter(points);
    // The ball is a few boxes wide: the same points again and again, as far as it reaches.
    const ball = new Float32Array(BALL_POINTS * 4);
    const size = BALL.side / RADIUS;
    const reach = Math.ceil(1 / size);
    let i = 0;
    for (let n = 0; i < BALL_POINTS && n < POINTS; n++) {
      if (n % 4096 === 0) yield;
      for (let a = -reach; a < reach; a++) {
        for (let b = -reach; b < reach; b++) {
          for (let c = -reach; c < reach && i < BALL_POINTS; c++) {
            const x = (box[n * 4] + a) * size;
            const y = (box[n * 4 + 1] + b) * size;
            const z = (box[n * 4 + 2] + c) * size;
            if (x * x + y * y + z * z > 1) continue;
            ball.set([x, y, z, box[n * 4 + 3]], i++ * 4);
          }
        }
      }
    }
    whole = F.mesh(ballShader, { aPoint: { data: ball.subarray(0, i * 4), size: 4 } });
  });

  // ---- drawing -----------------------------------------------------------
  const RAMP = COLORS.map((hex) => {
    const n = parseInt(hex.slice(1), 16);
    return `vec3(${[n >> 16, (n >> 8) & 255, n & 255].map((c) => (c / 255).toFixed(3))})`;
  });
  const COLOR = `
    const vec3 RAMP[${RAMP.length}] = vec3[](${RAMP});
    vec3 ramp(float t) {
      t *= ${RAMP.length - 1}.0;
      int i = int(min(t, ${RAMP.length - 2}.0));
      return mix(RAMP[i], RAMP[i + 1], t - float(i));
    }`;
  // One pixel. Things further away are dimmer, and closer to blue.
  const DOT = `${COLOR}
    out vec3 vColor;
    void light(vec3 at, float crowded, float much, float blue) {
      vColor = ramp(crowded * (1.0 - blue)) * (0.12 + 0.9 * smoothstep(0.1, 0.55, crowded)) * much;
      gl_Position = much > 0.002 ? place(at) : vec4(9.0, 9.0, 9.0, 1.0);
      gl_PointSize = 1.0;
    }`;
  const DOT_COLOR = `
    in vec3 vColor;
    out vec4 color;
    void main() { color = vec4(vColor, 0.0); }`;

  const webShader = F.program(`
    precision highp sampler3D;
    in vec4 aPoint; // where in the box, from 0 to 1, and how crowded it is there
    uniform vec3 uFrom, uFocus;
    uniform mat3 uAxes;
    uniform float uLight, uClear;
    uniform sampler3D uFog;
    uniform mat3 uNext; // to the box of the next web
    uniform vec3 uNextFrom;
    uniform float uGather;
    ${DOT}
    void main() {
      vec3 d = fract(aPoint.xyz - uFrom) - 0.5; // from the middle of the part that is drawn
      float much = uLight * smoothstep(0.5, 0.36, length(d));
      d += uFocus;
      float far = length(d);
      float blue = 0.44 * far + 0.35 * (1.0 - much);
      much *= min(uClear * uClear / (far * far), 0.9);
      if (uGather > 0.0) {
        float next = texture(uFog, (uNext * d + uNextFrom).zyx).r;
        much *= mix(1.0, 2.0 * smoothstep(0.35, 0.75, next), uGather);
      }
      light(d * uAxes, aPoint.w, much, blue);
    }`, DOT_COLOR);

  const ballShader = F.program(`
    in vec4 aPoint; // the same, but -1 to 1 is from one side of the ball to the other
    uniform vec3 uFrom;
    uniform mat3 uAxes;
    uniform float uLight, uClear, uFront;
    ${DOT}
    void main() {
      vec3 d = aPoint.xyz - uFrom;
      float far = length(d);
      float deep = clamp((far - uFront) / 2.0, 0.0, 1.0);
      float much = uLight * min(uClear * uClear / (far * far), 0.9);
      light(d * uAxes, aPoint.w, much * mix(1.0, 0.15, smoothstep(0.0, 0.6, deep)),
        0.45 * deep + 0.35 * (1.0 - uLight));
    }`, DOT_COLOR);

  // The gas between the points: for every pixel, the light of what is behind it, added up in
  // steps.
  const fogShader = F.program(F.EVERYWHERE, `
    precision highp sampler3D;
    uniform sampler3D uFog;
    uniform vec3 uFrom, uFocus;
    uniform mat3 uAxes;
    uniform float uLight;
    uniform bool uBall;
    uniform float uBox; // the size of the box in the ball
    out vec4 color;
    ${COLOR}
    const int STEPS = ${FOG_STEPS};
    vec3 glow(float t) { return ramp(t * 0.62) * pow(min(t, 0.8), 3.0); }
    void main() {
      vec3 dir = uAxes * beyond(vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y));
      vec3 sum = vec3(0.0);
      float from = 0.0, to = 0.92;
      if (uBall) {
        float b = dot(dir, uFrom);
        float d = b * b - dot(uFrom, uFrom) + 1.0;
        if (d < 0.0) discard;
        from = max(0.0, -b - sqrt(d));
        to = min(-b + sqrt(d), from + 1.3);
      }
      float step = (to - from) / float(STEPS);
      for (int i = 0; i < STEPS; i++) {
        float far = from + (float(i) + 0.5) * step;
        vec3 at = dir * far;
        if (uBall) {
          sum += glow(texture(uFog, ((at + uFrom) / uBox + ${HALF}).zyx).r) *
            exp((from - far) * 2.2) * smoothstep(0.0, 0.3, far);
        } else {
          sum += glow(texture(uFog, (at + uFrom + ${HALF}).zyx).r) *
            smoothstep(0.5, 0.3, length(at - uFocus)) * (1.0 - far) * smoothstep(0.0, 0.3, far);
        }
      }
      color = vec4(sum * step * uLight, 0.0);
    }`);

  const copyShader = F.program(F.EVERYWHERE, `
    uniform sampler2D uFrom;
    out vec4 color;
    void main() { color = vec4(texture(uFrom, gl_FragCoord.xy / uSize).rgb, 0.0); }`);

  // The oldest light: a shell around the ball, a little warmer here and cooler there.
  const shellShader = F.program(F.EVERYWHERE, `
    uniform vec3 uFrom;
    uniform mat3 uAxes;
    uniform float uLight;
    out vec4 color;
    float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
    float noise(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      vec2 o = vec2(0.0, 1.0);
      return mix(
        mix(mix(hash(i), hash(i + o.yxx), f.x), mix(hash(i + o.xyx), hash(i + o.yyx), f.x), f.y),
        mix(mix(hash(i + o.xxy), hash(i + o.yxy), f.x), mix(hash(i + o.xyy), hash(i + 1.0), f.x),
          f.y), f.z);
    }
    void main() {
      vec3 dir = uAxes * ray();
      float b = dot(dir, uFrom);
      float d = b * b - dot(uFrom, uFrom) + 1.0;
      if (d < 0.0) discard;
      vec3 at = uFrom + dir * (-b - sqrt(d)); // in front
      float edge = 1.0 - sqrt(d);
      float lumps = 0.6 * noise(at * 12.0 + 20.0) + 0.4 * noise(at * 27.0);
      vec3 c = mix(vec3(0.25, 0.42, 1.0), vec3(1.0, 0.55, 0.35), smoothstep(0.35, 0.65, lumps));
      color = vec4(c * (0.012 + 0.45 * pow(edge, 7.0)) * (0.35 + 1.3 * lumps) * uLight, 0.0);
    }`);

  // ---- where everything is -----------------------------------------------
  // Rows of a matrix times a direction, and the matrix that undoes another one.
  const along = (m, v) => [0, 3, 6].map((r) => m[r] * v[0] + m[r + 1] * v[1] + m[r + 2] * v[2]);
  const undo = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
  const turnAround = ([x, y, z], angle) => {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const k = 1 - c;
    return [
      c + x * x * k, x * y * k - z * s, x * z * k + y * s,
      y * x * k + z * s, c + y * y * k, y * z * k - x * s,
      z * x * k - y * s, z * y * k + x * s, c + z * z * k,
    ];
  };
  const ALL_WEBS = [...WEBS, BALL];
  for (const web of ALL_WEBS) {
    web.axes = turnAround(Sky.unit(web.turned), Math.hypot(...web.turned));
  }
  const still = BALL.axes; // before it turns

  const FOG_UNIT = 4; // out of the way of the flat pictures, which count from 0
  for (const shader of [webShader, fogShader]) {
    gl.useProgram(shader.id);
    gl.uniform1i(gl.getUniformLocation(shader.id, "uFog"), FOG_UNIT);
  }
  function withFog(shader, values) {
    shader.use(values);
    gl.activeTexture(gl.TEXTURE0 + FOG_UNIT);
    gl.bindTexture(gl.TEXTURE_3D, fog);
  }

  // The gas is soft anyway, so it is drawn at half the size.
  let half = null;
  function fogs(p, shown) {
    const [w, h] = [view.w >> 1, view.h >> 1];
    if (!half || half.w !== w || half.h !== h) {
      if (half) {
        gl.deleteTexture(half.id);
        gl.deleteFramebuffer(half.frame);
      }
      half = F.target(w, h);
    }
    F.drawInto(half);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const { web, much, gather, from, focus } of shown) {
      if (much * (1 - gather) < 0.03) continue;
      withFog(fogShader, {
        uSize: [w, h],
        uLens: [view.scale / 2, view.cx / 2, view.cy / 2],
        uFrom: from,
        uFocus: focus,
        uAxes: web.axes,
        uLight: much * (1 - gather) * (web === BALL ? FOG_BALL : FOG),
        uBall: web === BALL,
        uBox: BALL.side / RADIUS,
      });
      F.screen();
    }
    F.drawInto(F.picture);
    copyShader.use({ uFrom: half });
    F.screen();
  }

  let turn = 0;
  function drawUniverse(p, time) {
    // The ball turns slowly while we look at it.
    if (p.zoom < 9) turn = 0;
    else turn += time.dt * SPIN * Sky.RAD * F.part(p.zoom, 10.2, 10.9);
    BALL.axes = Sky.mul(still, turnAround(AXIS, -turn));

    const shown = [];
    ALL_WEBS.forEach((web, i) => {
      const [a, b, c, d] = web.shown;
      // Two half webs look dimmer than a whole one, so they overlap for longer than halfway.
      // The first one has no other to take over from, and comes slowly behind the galaxies.
      const much = F.part(p.zoom, a, b) ** (i ? 0.6 : 1) *
        (c ? 1 - F.part(p.zoom, c, d) : 1) ** 0.6;
      if (much <= 0) return;
      const side = web === BALL ? RADIUS : web.side;
      shown.push({
        web,
        much,
        gather: c ? F.part(p.zoom, c - 0.15, d - 0.1) : 0, // along the threads of the next
        next: ALL_WEBS[i + 1],
        from: along(web.axes, p.at).map((x) => (web === BALL ? x / side : (x / side + HOME) % 1)),
        focus: along(web.axes, view.R.slice(6)).map((x) => x * 0.42),
      });
    });
    if (!shown.length) return;
    fogs(p, shown);

    // The same light on every pixel, for any window and any number of points.
    const clear = (view.scale / 261) * Math.sqrt(220000 / POINTS);
    for (const { web: w, next, much, gather, from, focus } of shown) {
      if (w === BALL) {
        ballShader.use({
          uFrom: from,
          uAxes: w.axes,
          uLight: much,
          uClear: 0.48 * clear,
          uFront: Math.max(0, Math.hypot(...from) - 1),
        });
        whole.draw(gl.POINTS);
        continue;
      }
      const size = w.side / next.side;
      const home = next === BALL ? 0 : HOME;
      withFog(webShader, {
        uFrom: from.map((x, i) => (x + focus[i] + 0.5) % 1),
        uFocus: focus,
        uAxes: w.axes,
        uLight: much,
        uClear: 0.3 * clear,
        uNext: Sky.mul(next.axes, undo(w.axes)).map((x) => x * size),
        uNextFrom: along(next.axes, p.at).map((x) => (x / next.side + home + HALF) % 1),
        uGather: gather,
      });
      web.draw(gl.POINTS);
    }

    const shell = F.part(p.zoom, 10.75, 11);
    if (shell > 0) {
      shellShader.use({
        uFrom: shown.at(-1).from.map((x) => x / 1.02),
        uAxes: BALL.axes,
        uLight: shell,
      });
      F.screen();
    }
  }

  F.parts.universe = {
    draw(p, time) {
      F.glow();
      F.galaxies.draw(p);
      drawUniverse(p, time);
      F.over();
    },
  };
})();
