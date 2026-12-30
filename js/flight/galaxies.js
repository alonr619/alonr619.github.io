// The galaxies around the Milky Way: the Magellanic Clouds, Andromeda and the others near us
// where they really are, and a few thousand more, strung along the cosmic web that
// js/flight/universe.js makes. Each is a flat cloud of light with arms, dust and a core, worked
// out pixel by pixel from its own few numbers, and seen from the right side as we fly by.
(function () {
  const F = Sky.flight;
  const { gl } = F;
  if (!gl) return;
  const { view, RAD } = Sky;
  const MILLION = 1e6;

  // ---- the shader --------------------------------------------------------
  // Every galaxy is a square of two triangles, always facing us, with these numbers:
  //   aPlace   where it is, in millions of light years from the Sun, and its radius
  //   aNorth   the axis it turns around, and what it is: 0 a spiral, 1 a ball, 2 a mess
  //   aEast    a direction in its disc, and a random number
  //   aLook    how many arms, how tightly wound they are, the size of its core, how blue it is
  const squares = F.program(`
    in vec4 aPlace, aNorth, aEast, aLook;
    uniform vec3 uFrom;
    uniform float uLight, uGrow, uFaint;
    out vec2 vAt;
    const vec2 CORNERS[6] =
      vec2[](vec2(-1), vec2(1, -1), vec2(-1, 1), vec2(-1, 1), vec2(1, -1), vec2(1));
    flat out mat3 vAxes;
    flat out vec4 vLook;
    flat out float vLight;
    flat out vec3 vMore; // what it is, a random number, and its radius in art pixels
    void main() {
      vec3 d = aPlace.xyz - uFrom;
      float far = length(d);
      vec3 c = uTurn * d / far;
      // Those of our own group keep their true size. The others would only be dots.
      bool ours = length(aPlace.xyz) < 4.0;
      float pixels = aPlace.w * (ours ? 1.25 : uGrow) / far * uLens.x * 2.0 / (1.0 + c.z);
      if (c.z < -0.5 || pixels < 1.6) {
        gl_Position = vec4(9.0, 9.0, 9.0, 1.0);
        return;
      }
      vAt = CORNERS[gl_VertexID % 6] * (1.0 + 1.0 / pixels);
      gl_Position = place(d);
      gl_Position.xy += vAt * pixels * 2.0 / uSize;
      // What is right and up for us there, along its own axes.
      vec3 x = vec3(1.0 - c.x * c.x / (1.0 + c.z), -c.x * c.y / (1.0 + c.z), -c.x) * uTurn;
      vec3 y = vec3(-c.x * c.y / (1.0 + c.z), 1.0 - c.y * c.y / (1.0 + c.z), -c.y) * uTurn;
      mat3 own = transpose(mat3(aEast.xyz, cross(aNorth.xyz, aEast.xyz), aNorth.xyz));
      vAxes = mat3(own * x, own * y, own * d / far);
      vLook = aLook;
      vMore = vec3(aNorth.w, aEast.w, pixels);
      // None of the others comes right in front of us.
      vLight = uLight * smoothstep(1.6, 2.4, pixels) *
        (ours ? 1.0 : uFaint * smoothstep(uLens.x * 0.2, uLens.x * 0.1, pixels));
    }`, `
    in vec2 vAt;
    flat in mat3 vAxes;
    flat in vec4 vLook;
    flat in vec3 vMore;
    flat in float vLight;
    out vec4 color;

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                 mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }

    const vec3 OLD = vec3(1.0, 0.74, 0.44), YOUNG = vec3(0.36, 0.56, 1.0), GAS = vec3(1.0, 0.28, 0.5);
    const float THICK = 0.09;
    const int STEPS = 9;

    void main() {
      float edge = 1.0 - dot(vAt, vAt);
      if (edge <= 0.0) discard;
      float seed = vMore.y * 40.0;
      float fine = smoothstep(5.0, 22.0, vMore.z); // small ones have no room for details
      float finest = smoothstep(25.0, 60.0, vMore.z);
      vec3 at = vAxes * vec3(vAt, 0.0);
      vec3 ahead = vAxes[2];
      vec3 light = vec3(0.0), clear = vec3(1.0);

      // A round one, brighter and brighter towards its middle.
      if (vMore.x == 1.0) {
        vec3 squashed = vec3(1.0, 1.0, 1.0 + vLook.x);
        vec3 a = at * squashed, b = normalize(ahead * squashed);
        float r = length(a - b * dot(a, b));
        light = mix(OLD, vec3(1.0, 0.88, 0.7), exp(-r * 6.0)) *
          (1.5 * exp(-r * 9.0) + 0.55 * exp(-r * 2.9)) * smoothstep(1.0, 0.5, r) *
          vLook.w;
        color = vec4(light * vLight, 0.0);
        return;
      }

      // The part of our line of sight that is inside the disc.
      float slope = abs(ahead.z) < 0.02 ? 0.02 : ahead.z;
      float middle = -at.z / slope;
      float reach = THICK / abs(slope);
      float ball = sqrt(edge);
      float from = max(middle - reach, -ball), to = min(middle + reach, ball);

      // The core: a ball of old stars. Half of it is behind the dust.
      float near = length(at - ahead * dot(at, ahead));
      float core = vMore.x == 2.0 ? 0.0
        : 1.6 * exp(-near / (0.05 * vLook.z)) + 0.35 * exp(-near / (0.16 * vLook.z));
      core *= smoothstep(1.0, 0.5, near);

      if (to > from) {
        float step = (to - from) / float(STEPS);
        float bright = (vMore.x == 2.0 ? 11.0 : 15.0) * (0.3 + 0.7 * smoothstep(0.0, 0.6, abs(ahead.z)));
        for (int i = 0; i < STEPS; i++) {
          vec3 p = at + ahead * (from + (float(i) + 0.5) * step);
          float r = length(p.xy), high = abs(p.z);
          if (r > 1.0) continue;
          float lumps = mix(0.5, 0.5 * noise(p.xy * 8.0 + seed) + 0.5 * noise(p.xy * 26.0 + seed), fine);
          lumps += (noise(p.xy * 55.0 - seed) - 0.5) * 0.7 * finest;
          float knots = noise(p.xy * 13.0 - seed) + (noise(p.xy * 47.0 + seed) - 0.5) * 0.5 * finest;
          float young, dust, old;
          if (vMore.x == 2.0) {
            // No order in it, except sometimes a bar and the start of an arm.
            vec2 q = p.xy + (vec2(noise(p.xy * 2.5 + seed), noise(p.xy * 2.5 - seed)) - 0.5) * 0.7;
            float patches = noise(q * 5.0 + seed);
            float bar = vLook.x * exp(-pow(p.y / 0.13, 2.0) - pow(p.x / 0.36, 2.0));
            float arm = 1.0 + 0.7 * vLook.x * cos(atan(q.y, q.x) + 3.5 * r + 1.0);
            young = exp(-dot(q, q) * 4.5) * arm * (0.15 + 0.7 * patches * patches + 0.5 * lumps);
            old = 0.1 * exp(-r * 3.0) + bar * (0.3 + 0.5 * lumps);
            dust = 0.0;
          } else {
            float turn = atan(p.y, p.x) * vLook.x + log(r + 0.03) * vLook.y + seed +
              (noise(p.xy * 4.0 + seed) - 0.5) * 1.6;
            float arm = 0.5 + 0.5 * cos(turn);
            float lane = 0.5 + 0.5 * cos(turn + 1.25);
            young = pow(arm, 2.2) * (0.25 + 1.5 * lumps) * exp(-r * 1.7) * 1.15 *
              smoothstep(0.06, 0.3, r);
            old = exp(-r * 4.2) * 0.8 + 0.07 * exp(-r * 1.5);
            dust = pow(lane, 3.0) * (0.35 + 1.1 * lumps) * smoothstep(0.05, 0.2, r) *
              smoothstep(0.95, 0.5, r);
          }
          float rim = smoothstep(1.0, 0.75, r);
          vec3 glow = OLD * old + mix(OLD, YOUNG, vLook.w) * young;
          glow += GAS * young * smoothstep(0.62, 0.78, knots) * 2.2 * fine;
          glow *= exp(-high / 0.032) * rim;
          light += clear * glow * step * bright;
          clear *= exp(-vec3(0.8, 1.15, 1.6) * dust * exp(-pow(high / 0.022, 2.0)) * step * 75.0);
        }
      }
      light += OLD * mix(vec3(1.0), vec3(1.1, 1.15, 1.2), exp(-near * 9.0)) * core * 0.5 * (1.0 + clear);
      color = vec4(light * vLight, 0.0);
    }`);

  // Each of them also has a dot of light in its middle, which is all there is from far away.
  const dots = F.program(`
    in vec4 aPlace, aColor; // the colour, and 1 for the ones with a core that shows close by
    uniform vec3 uFrom;
    uniform float uLight, uGrow, uFaint, uNear;
    out vec3 vColor;
    void main() {
      vec3 d = aPlace.xyz - uFrom;
      float away = length(aPlace.xyz);
      bool ours = away < 4.0;
      float pixels = aPlace.w * (ours ? 1.25 : uGrow) / length(d) * uLens.x;
      vColor = aColor.rgb * min(0.85 * pow(pixels, 0.55), 0.9) * uLight * (ours ? 1.0 : uFaint) *
        (away < 65.0 ? uNear : 1.0) *
        mix(smoothstep(4.0, 2.0, pixels), 1.0, aColor.a);
      gl_Position = place(d);
      gl_PointSize = 1.0;
    }`, `
    in vec3 vColor;
    out vec4 color;
    void main() { color = vec4(vColor, 0.0); }`);

  // ---- the ones we know --------------------------------------------------
  const [SPIRAL, BALL, MESS] = [0, 1, 2];
  // Galactic longitude and latitude, distance in millions of light years, radius in thousands,
  // and then what it is and looks like (as in aLook above). `lean` is how far it leans away
  // from us and to which side its long axis points, as measured from here.
  const KNOWN = [
    // Around the Milky Way.
    { at: [280.5, -32.9, 0.163], size: 18, kind: MESS, look: [1, 0, 1, 0.85], lean: [35, 130] },
    { at: [302.8, -44.3, 0.2], size: 10, kind: MESS, look: [0, 0, 1, 0.95], lean: [62, 45] },
    { at: [5.6, -14.2, 0.078], size: 5, kind: BALL, look: [0.9, 0, 0, 0.3] }, // Sagittarius
    { at: [237.1, -65.7, 0.46], size: 3.5, kind: BALL, look: [0.4, 0, 0, 0.35] }, // Fornax
    { at: [287.5, -83.2, 0.29], size: 2.2, kind: BALL, look: [0.4, 0, 0, 0.3] }, // Sculptor
    { at: [226, 49.1, 0.82], size: 2.4, kind: BALL, look: [0.3, 0, 0, 0.4] }, // Leo I
    { at: [220.2, 67.2, 0.69], size: 1.8, kind: BALL, look: [0.1, 0, 0, 0.35] }, // Leo II
    // Andromeda and its two companions, Triangulum, and the small ones about them.
    { at: [121.17, -21.57, 2.54], size: 110, kind: SPIRAL, look: [2, 8.5, 1.5, 0.8], lean: [77, 37.7] },
    { at: [121.15, -21.98, 2.49], size: 5, kind: BALL, look: [0.2, 0, 0, 1] },
    { at: [120.72, -21.14, 2.69], size: 10, kind: BALL, look: [0.9, 0, 0, 0.6] },
    { at: [133.61, -31.33, 2.73], size: 32, kind: SPIRAL, look: [2, 4.6, 0.4, 1], lean: [55, 23] },
    { at: [120.79, -14.48, 2.05], size: 6, kind: BALL, look: [0.3, 0, 0, 0.6] }, // NGC 185
    { at: [119.82, -14.25, 2.53], size: 6, kind: BALL, look: [0.7, 0, 0, 0.5] }, // NGC 147
    { at: [118.96, -3.33, 2.2], size: 4, kind: MESS, look: [0, 0, 1, 0.8] }, // IC 10
    { at: [25.34, -18.4, 1.63], size: 4, kind: MESS, look: [0, 0, 1, 0.9] }, // Barnard's galaxy
    { at: [129.74, -60.58, 2.38], size: 5, kind: MESS, look: [0, 0, 1, 0.9] }, // IC 1613
    { at: [75.86, -73.63, 3.04], size: 5, kind: MESS, look: [0, 0, 1, 1] }, // WLM
    // The groups nearby.
    { at: [138.17, 10.58, 10.7], size: 38, kind: SPIRAL, look: [4, 5, 0.7, 0.9], lean: [31, 40] },
    { at: [135.86, -0.55, 10], size: 34, kind: BALL, look: [0.5, 0, 0, 1] }, // Maffei 1
    { at: [136.5, -0.33, 10.5], size: 28, kind: SPIRAL, look: [2, 5, 0.8, 0.8], lean: [66, 26] },
    { at: [142.09, 40.9, 11.8], size: 46, kind: SPIRAL, look: [2, 6, 1.5, 0.85], lean: [59, 157] },
    { at: [141.41, 40.57, 11.5], size: 20, kind: MESS, look: [1, 0, 1, 0.3], lean: [80, 65] },
    { at: [150.57, 29.19, 9.6], size: 28, kind: SPIRAL, look: [2, 5, 0.5, 1], lean: [60, 126] },
    { at: [97.36, -87.96, 11.4], size: 45, kind: SPIRAL, look: [2, 6, 0.9, 0.7], lean: [78, 52] },
    { at: [309.52, 19.42, 12], size: 48, kind: BALL, look: [0.2, 0, 0, 1] }, // Centaurus A
    { at: [314.58, 31.97, 15], size: 50, kind: SPIRAL, look: [2, 5, 0.8, 1], lean: [24, 45] },
    { at: [123.36, 76.01, 16], size: 28, kind: SPIRAL, look: [2, 9, 1.3, 0.7], lean: [35, 100] },
    { at: [102.04, 59.77, 21], size: 85, kind: SPIRAL, look: [4, 4.5, 0.5, 1], lean: [18, 39] },
    { at: [95.72, 11.67, 22], size: 42, kind: SPIRAL, look: [4, 4.6, 0.6, 1], lean: [33, 60] },
    { at: [104.85, 68.56, 27], size: 45, kind: SPIRAL, look: [2, 5, 0.9, 1], lean: [22, 170] },
    { at: [104.88, 68.47, 27.2], size: 17, kind: BALL, look: [0.1, 0, 0, 1] },
    { at: [140.38, -17.41, 30], size: 58, kind: SPIRAL, look: [2, 7, 1.2, 0.7], lean: [89, 22] },
    { at: [298.46, 51.15, 31], size: 45, kind: SPIRAL, look: [3, 12, 2.6, 0.3], lean: [84, 90] },
    { at: [138.62, -45.71, 32], size: 48, kind: SPIRAL, look: [2, 5, 0.7, 1], lean: [6, 25] },
  ];
  // Clusters, at the crossings of the web: how many galaxies, and how wide it is in millions of
  // light years.
  const CLUSTERS = [
    { at: [283.8, 74.5, 54], many: 130, wide: 5 }, // Virgo
    { at: [236.7, -53.6, 62], many: 50, wide: 2.5 }, // Fornax
    { at: [302.4, 21.6, 170], many: 90, wide: 6 }, // Centaurus
    { at: [325.3, -7.2, 220], many: 130, wide: 8 }, // Norma, in the Great Attractor
    { at: [150.6, -13.3, 240], many: 130, wide: 8 }, // Perseus
  ];

  // Which way a galaxy points that leans `tilt` degrees away from facing us, with its long axis
  // `angle` degrees from north through east.
  function leaning(at, [tilt, angle]) {
    const out = Sky.unit(at);
    const east = Sky.unit(Sky.cross([0, 0, 1], out));
    const north = Sky.cross(out, east);
    const mix = (a, b, turn) =>
      a.map((n, i) => n * Math.cos(turn * RAD) + b[i] * Math.sin(turn * RAD));
    const long = mix(north, east, angle);
    const short = mix(mix(north, east, angle - 90), out.map((n) => -n), tilt);
    return { north: Sky.cross(short, long), east: long };
  }

  // ---- and thousands more ------------------------------------------------
  // From how many million light years away to how many, how many of them, and how large the web
  // is that they are strung along (1 is as js/flight/universe.js has it). The nearer, the finer.
  const AROUND = [
    { from: 4.5, to: 14, many: 220, web: 0.05 },
    { from: 12, to: 65, many: 1300, web: 0.23 },
    { from: 50, to: 300, many: 5000, web: 1 },
  ];
  const random = Sky.random(11);
  const bell = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  function anyWay() {
    const north = Sky.unit([bell(), bell(), bell()]);
    return { north, east: Sky.unit(Sky.cross(north, [bell(), bell(), bell()])) };
  }
  const SPIRALS = [
    [2, 5.5, 1, 1], [2, 7, 1.3, 0.9], [2, 4, 0.7, 1], [4, 6, 1, 0.85], [3, 8, 1.6, 0.7],
    [2, 3.4, 1.1, 1],
  ];
  // The more crowded it is, the more of them are balls of old stars.
  function invent(at, crowd) {
    const what = random();
    const kind = what < 0.12 + 0.6 * crowd ** 3 ? BALL : what > 0.88 ? MESS : SPIRAL;
    const size = (kind === MESS ? 20 : kind === BALL ? 38 : 42) * Math.exp(0.42 * bell());
    const look = kind === BALL ? [random() * 1.4, 0, 0, 1]
      : kind === MESS ? [random() < 0.4 ? 1 : 0, 0, 1, 0.9]
      : [...SPIRALS[Math.floor(random() * SPIRALS.length)]];
    if (kind === SPIRAL) look[1] *= 0.85 + 0.3 * random();
    return { at, size, kind, look, seed: random(), ...anyWay() };
  }

  const list = [];
  let shapes, lights;
  F.galaxies = {
    // Called by js/flight/universe.js. web(size) gives a function that gives points in the web
    // around us, one after the other: [x, y, z, crowded], in light years.
    *scatter(web) {
      for (const { at: [l, b, away], size, kind, look, lean } of KNOWN) {
        const at = F.galactic(l, b).map((n) => n * away);
        list.push({ at, size, kind, look, seed: random(), ...(lean ? leaning(at, lean) : anyWay()) });
      }
      for (const { at: [l, b, away], many, wide } of CLUSTERS) {
        const middle = F.galactic(l, b).map((n) => n * away);
        const shape = [0, 1, 2].map(() => 0.5 + random());
        for (let i = 0; i < many; i++) {
          const spread = i ? wide * random() : 0;
          const one = invent(middle.map((n, k) => n + spread * shape[k] * bell()), i ? 0.8 : 1);
          if (!i) Object.assign(one, { size: 150, kind: BALL, look: [0.2, 0, 0, 1] });
          list.push(one);
        }
      }
      yield;
      for (const { from, to, many, web: size } of AROUND) {
        const next = web(size);
        for (let left = many, tries = 0; left > 0 && tries < 200000; tries++) {
          const point = next();
          const at = point.slice(0, 3).map((n) => n / MILLION);
          const away = Math.hypot(...at);
          if (away < from || away > to || random() > point[3] * 1.4 - 0.4) continue;
          list.push(invent(at, point[3]));
          if (--left % 256 === 0) yield;
        }
      }
      yield* build();
    },
    draw,
  };

  function* build() {
    const parts = [0, 0, 0, 0].map(() => new Float32Array(list.length * 24));
    const place = new Float32Array(list.length * 4);
    const color = new Float32Array(list.length * 4);
    for (const [i, { at, size, north, east, kind, seed, look }] of list.entries()) {
      const numbers = [[...at, size / 1000], [...north, kind], [...east, seed], look];
      parts.forEach((part, k) => {
        for (let n = 0; n < 6; n++) part.set(numbers[k], (i * 6 + n) * 4);
      });
      place.set(numbers[0], i * 4);
      const tint = kind === BALL ? [1, 0.82, 0.58]
        : kind === MESS ? [0.68, 0.8, 1] : seed < 0.5 ? [0.8, 0.86, 1] : [1, 0.92, 0.8];
      const much = kind === BALL ? look[3] : 1;
      color.set([...tint.map((n) => n * much), kind === MESS ? 0 : 1], i * 4);
      if (i % 512 === 0) yield;
    }
    const [aPlace, aNorth, aEast, aLook] = parts.map((data) => ({ data, size: 4 }));
    shapes = F.mesh(squares, { aPlace, aNorth, aEast, aLook });
    lights = F.mesh(dots, { aPlace: { data: place, size: 4 }, aColor: { data: color, size: 4 } });
  }

  function draw(p) {
    if (p.zoom <= 5 || p.zoom >= 8.9 || !shapes) return;
    const values = {
      uFrom: p.at.map((n) => n / MILLION),
      uLight: F.part(p.zoom, 5, 5.25) * (1 - F.part(p.zoom, 8.3, 8.9)),
      uGrow: Math.max(2.4, (Math.min(p.far, 4e7) / 2.2e6) ** 0.9),
      uFaint: F.part(p.zoom, 5.05, 5.9),
      uNear: 1 - F.part(p.zoom, 7.9, 8.35), // those are not on the threads that show by then
    };
    dots.use(values);
    lights.draw(gl.POINTS);
    squares.use(values);
    shapes.draw(gl.TRIANGLES);
  }
})();
