// The stars from outside: the solar system shrinking into its Sun, and the constellations,
// which are only flat as seen from here. The camera of js/flight/path.js backs out through
// them, so near stars stream past and the figures bend into a tangle in space.
//
//   F.parts.stars = { under(g, p, time), draw(p, time) }     p is what F.path() returns
//
// Close to the Sun this is the site's own sky (js/background.js and js/figures.js). From
// OWN_SKY on, the same stars, lines and little crosses are drawn here with WebGL, and each star
// then has its real distance. js/flight/milky-way.js draws what is around and beyond them.
(function () {
  const F = Sky.flight;
  const { gl } = F;
  if (!gl) return;
  const { view, palette, lerp } = Sky;
  const { AU, part } = F;

  // ---- things worth tuning -----------------------------------------------
  // All of these are zooms: log10 of the light years from the Sun. -4.8 is as far as the Earth.
  const OWN_SKY = -2.2; // until here the site draws the stars, and nothing has moved yet
  const OTHER_LINES = [-4.7, -3.7]; // while the lines that are not yours come up
  const LINES_GO = [1.15, 2.45]; // and while all of them fade away again
  const HAZE_GOES = [1.6, 3.5]; // the site's flat night makes way for the real Milky Way
  const STARS_GO = [2.9, 4.3]; // the stars we know drown among all the others
  const ORBITS_COME = [-4.95, -4.2];
  const OTHER_LINE = 0.62; // how strong the lines that are not yours are. Yours are 0.95
  const GLARE = 4; // how long the arms of the Sun's cross are, in art pixels
  const ORBIT = [0.42, 0.45, 0.85]; // colour of the orbits

  // ---- colours -----------------------------------------------------------
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const vec3 = (c) => `vec3(${c.map((n) => n.toFixed(5)).join(", ")})`;
  const NIGHT = rgb(palette.night[1]);
  const INK = rgb(palette.ink);
  const GOLD = rgb(palette.gold);
  const BLUE = rgb(palette.line);

  // js/flight/gl.js makes bright light softer. This undoes it, for colours that have to come
  // out exactly as on the rest of the site.
  F.EXACT = `
    vec3 exact(vec3 c) {
      return mix(c, 0.6 - 0.4 * log(1.0 - (min(c, 0.985) - 0.6) / 0.4), step(0.6, c));
    }`;
  // Like place(), but in the middle of an art pixel, the same one the 2D sky would pick.
  F.SNAP = `
    vec2 pixel(vec3 p) {
      vec4 q = place(p);
      return (q.xy * vec2(0.5, -0.5) + 0.5) * uSize;
    }
    vec4 onPixel(vec2 at) {
      at = (floor(at + 0.5) + 0.5) / uSize;
      return vec4(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, 0.0, 1.0);
    }`;

  // Shaders are made ready one by one in F.prepare, as each takes a moment.
  const sources = {};
  const programs = {};

  // ---- the stars we know -------------------------------------------------
  // The same sizes, colours and twinkling as in js/figures.js. A star gets brighter as we get
  // nearer to it, and fainter when we leave it behind.
  sources.star = [`
    in vec3 aPlace;   // light years from the Sun
    in vec4 aLook;    // magnitude, colour, how many stars are brighter, twinkle
    in float aKind;   // 0 = any star, 1 = joined by a line, 2 = by one of yours, 3 = gold
    uniform vec3 uAt; // where the camera is
    uniform float uBeat, uShown, uBright, uBoost, uDim, uOthers, uLines, uFree;
    flat out vec3 vColor;
    flat out float vSize, vStep, vLight;
    ${F.SNAP}
    const vec3 HUES[7] = vec3[7](
      ${[...palette.stars, palette.gold].map((c) => vec3(rgb(c))).join(", ")});
    const float STEPS[5] = float[5](0.22, 0.42, 0.64, 0.84, 1.0);
    void main() {
      gl_Position = vec4(9.0, 9.0, 9.0, 1.0);
      gl_PointSize = 1.0;
      vec3 p = aPlace - uAt;
      // In magnitudes, how much fainter it is from here than from the Sun.
      float fainter = 5.0 * log2(max(length(p), 0.02) / length(aPlace)) / log2(10.0) + uDim;
      float mag = aLook.x - uBoost + fainter;
      float rank = aLook.z * pow(10.0, 0.5 * fainter);
      bool gold = aKind == 3.0 && uLines > 0.0;
      float joint = 0.5 * uLines * (aKind == 1.0 ? uOthers : aKind == 0.0 ? 0.0 : 1.0);
      float fade = rank < uBright ? 1.0 : clamp((uShown / rank - 1.0) / 0.6, 0.0, 1.0);
      if (gold) fade = max(fade, uLines);
      if (max(fade, joint) < 0.03) return;

      float size = fade < 1.0 ? 0.0
        : mag < 0.3 ? 4.0 : mag < 1.6 ? 3.0 : mag < 3.0 ? 2.0 : mag < 4.4 ? 1.0 : 0.0;
      float wave = sin(uBeat * (1.0 + aLook.w * 1.8) + aLook.w * 40.0);
      float b = (mag < 3.5 ? 4.0 : mag < 5.0 ? 3.0 : 2.0) - step(wave, -0.55) - step(wave, -0.9);
      if (gold) {
        size = max(size, uLines > 0.5 ? 2.0 : 1.0);
        b = max(b, 3.0);
      }
      vColor = HUES[gold ? 6 : int(aLook.y)];
      vSize = size;
      vStep = b;
      vLight = floor(max(STEPS[int(max(0.0, b - 1.0))] * fade, joint) * 16.0 + 0.5) / 16.0;
      gl_Position = onPixel(pixel(p));
      gl_PointSize = size < 2.0 ? 1.0 : size < 3.0 ? 3.0 : 2.0 * size + 3.0;
    }`, `
    flat in vec3 vColor;
    flat in float vSize, vStep, vLight;
    uniform float uFree; // 1 = light on its own, 0 = a colour mixed with the night
    out vec4 color;
    ${F.EXACT}
    const float STEPS[5] = float[5](0.22, 0.42, 0.64, 0.84, 1.0);
    vec3 shade(float step) {
      float t = STEPS[int(max(step, 0.0))];
      return mix(mix(${vec3(NIGHT)}, vColor, t), vColor * t, uFree);
    }
    void main() {
      float wide = vSize < 2.0 ? 1.0 : vSize < 3.0 ? 3.0 : 2.0 * vSize + 3.0;
      vec2 q = abs(floor(gl_PointCoord * wide) - floor(wide * 0.5));
      float arm = min(q.x, q.y) < 0.5 ? max(q.x, q.y) : 99.0; // along the cross
      vec3 c;
      if (vSize < 1.0) c = mix(mix(${vec3(rgb(palette.night[3]))}, vColor, vLight),
        vColor * vLight, uFree);
      else if (arm < (vSize >= 4.0 ? 1.5 : 0.5)) c = vSize >= 3.0 ? ${vec3(INK)} : shade(vStep);
      else if (vSize >= 3.0 && (arm < vSize - 0.5 || max(q.x, q.y) < 1.5)) c = shade(vStep - 2.0);
      else if (arm < (vSize < 3.0 ? 1.5 : vSize + step(3.5, vStep) + 0.5)) c = shade(vStep - 3.0);
      else discard;
      color = vec4(exact(c), 1.0 - uFree);
    }`];

  // ---- the lines between them --------------------------------------------
  // Dots, as js/figures.js draws them. As long as the figures are flat a line is straight on
  // the screen. Later it is straight in space, and so slightly curved through our lens.
  const PIECES = 10; // of each line
  sources.line = [`
    in vec3 aFrom, aTo;
    in vec2 aBit; // how many pieces along, and 1 for the lines that are yours
    uniform vec3 uAt;
    uniform float uBend; // 0 = straight on the screen, 1 = straight in space
    out float vWalk, vHidden;
    flat out float vTotal, vMine;
    ${F.SNAP}
    vec2 bit(vec2 a, vec2 b, float i) {
      float t = i / ${PIECES}.0;
      vec2 flat_ = mix(a, b, t);
      if (uBend <= 0.0) return flat_;
      // Evenly along what you see, however far the two stars are apart in depth.
      vec3 p = aFrom - uAt, q = aTo - uAt;
      float w = t * length(p) / max(mix(length(q), length(p), t), 1e-6);
      return mix(flat_, pixel(mix(p, q, w)), uBend);
    }
    void main() {
      vec2 a = pixel(aFrom - uAt), b = pixel(aTo - uAt);
      vec2 at = a, here = a;
      float all = 0.0, walk = 0.0;
      for (int i = 1; i <= ${PIECES}; i++) {
        vec2 next = bit(a, b, float(i));
        vec2 d = abs(next - at);
        all += max(d.x, d.y);
        at = next;
        if (float(i) <= aBit.x) { walk = all; here = next; }
      }
      // Things behind us are far off the screen.
      vHidden = here.x > uSize.x * 4.0 || max(a.x, b.x) > uSize.x * 4.0 ? 1.0 : 0.0;
      vWalk = walk;
      vTotal = all;
      vMine = aBit.y;
      vec2 on = (here + 0.5) / uSize;
      gl_Position = vec4(on.x * 2.0 - 1.0, 1.0 - on.y * 2.0, 0.0, 1.0);
      if (vHidden > 0.0) gl_Position = vec4(9.0, 9.0, 9.0, 1.0);
    }`, `
    in float vWalk, vHidden;
    flat in float vTotal, vMine;
    uniform vec2 uStrong; // of yours and of the others, 0 to 1
    uniform float uFree;
    out vec4 color;
    ${F.EXACT}
    void main() {
      float at = floor(vWalk + 0.5);
      if (vHidden > 0.0 || at < 3.0 || at > vTotal - 2.0) discard;
      if (mod(at, 3.0) >= (vMine > 0.5 ? 2.0 : 1.0)) discard;
      vec3 c = vMine > 0.5 ? ${vec3(GOLD.map((n, i) => lerp(NIGHT[i], n, 0.95)))}
        : ${vec3(BLUE.map((n, i) => lerp(NIGHT[i], n, OTHER_LINE)))};
      float a = vMine > 0.5 ? uStrong.x : uStrong.y;
      color = vec4(exact(c * a), a);
    }`];

  // ---- reading the catalogue ---------------------------------------------
  let stars = null; // the ones in data/stars.js
  let faint = null; // and in data/faint-stars.js, for big screens
  let lines = null;

  // Where nobody has measured it: the distance at which a usual star of that colour looks this
  // bright. Blue ones are giants far away, white ones are near, red ones are giants again.
  const random = Sky.random(11);
  const USUAL = [-2, 0.4, 1.8, 1.2, 0.3, -0.6];
  const guess = (mag, hue) =>
    Math.min(2500, 32.6 * 10 ** ((mag - USUAL[hue] + 2 * random() - 1) / 5));

  function mesh(all) {
    const [place, look, kind] = [[], [], []];
    for (const s of all) {
      place.push(s.v[0] * s.far, s.v[1] * s.far, s.v[2] * s.far);
      look.push(s.mag, s.hue, s.rank, s.phase);
      kind.push(s.kind);
    }
    return F.mesh(programs.star, {
      aPlace: { data: new Float32Array(place), size: 3 },
      aLook: { data: new Float32Array(look), size: 4 },
      aKind: { data: new Float32Array(kind), size: 1 },
    });
  }

  function* readStars() {
    const known = window.STAR_DISTANCES || {};
    const far = new Map();
    const distance = (s) => {
      if (!far.has(s)) {
        const n = known[s.hip];
        far.set(s, n && n < 3000 ? n : guess(s.mag, s.hue));
      }
      return far.get(s);
    };
    const kind = new Map();
    for (const con of Object.values(Sky.constellations)) {
      for (const s of con.figure) kind.set(s, Math.max(kind.get(s) || 0, con.section ? 2 : 1));
      for (const { star } of con.section?.spots || []) kind.set(star, star.item ? 3 : 2);
    }
    const all = [];
    for (let i = 0; i < Sky.stars.length; i++) {
      const s = Sky.stars[i];
      if (s.hidden) continue;
      const { v, mag, hue, phase } = s;
      // The brightest has rank 1 here, so that it can become the first of fewer.
      all.push({ v, mag, hue, phase, rank: Math.max(i, 0.5), kind: kind.get(s) || 0,
        far: distance(s) });
      if (i % 1500 === 0) yield;
    }
    stars = mesh(all);
    yield;

    const [from, to, bit] = [[], [], []];
    const joined = Object.values(Sky.constellations);
    joined.sort((a, b) => !!a.section - !!b.section); // yours on top
    for (const con of joined) {
      for (const [a, b] of con.segments) {
        const ends = [a, b].map((s) => s.v.map((n) => n * distance(s)));
        for (let i = 0; i < PIECES; i++) {
          for (const k of [i, i + 1]) {
            from.push(...ends[0]);
            to.push(...ends[1]);
            bit.push(k, con.section ? 1 : 0);
          }
        }
      }
    }
    lines = F.mesh(programs.line, {
      aFrom: { data: new Float32Array(from), size: 3 },
      aTo: { data: new Float32Array(to), size: 3 },
      aBit: { data: new Float32Array(bit), size: 2 },
    });
  }

  // js/faint-stars.js only shows these on big screens. See there for how they are packed.
  function* readFaintStars() {
    if (!window.FAINT_STARS) return;
    const { steps, stars: packed } = window.FAINT_STARS;
    const bytes = atob(packed);
    const all = [];
    let ra = 0;
    let i = 0;
    for (const n of steps) {
      const before = Sky.stars.length + i;
      for (let k = 0; k < n; k++, i++) {
        ra += bytes.charCodeAt(i * 3);
        const rest = (bytes.charCodeAt(i * 3 + 1) << 8) | bytes.charCodeAt(i * 3 + 2);
        const hue = rest & 7;
        const mag = 6.6 + i / bytes.length;
        all.push({
          v: Sky.vec((ra * 360) / 8192, ((rest >> 3) * 180) / 8191 - 90),
          mag, hue, phase: 0, kind: 0, far: guess(mag, hue),
          rank: before + ((k * 0.6180339) % 1) * n,
        });
      }
      yield;
    }
    faint = mesh(all);
  }

  // ---- the solar system --------------------------------------------------
  // Colour, distance (AU), how long and thin the orbit is, where on it the planet is nearest to
  // the Sun, its tilt and where it crosses the Earth's, and where the planet is now (degrees).
  // Neptune and the Earth are where js/flight/path.js has them.
  const PLANETS = [
    ["#c9b8a8", 0.387, 0.206, 77, 7, 48, 205],
    ["#fff0cc", 0.723, 0.007, 132, 3.4, 77, 318],
    ["#7fb2ff", 1, 0, 0, 0, 0, null, F.EARTH_AT],
    ["#ff8a52", 1.524, 0.093, 336, 1.85, 50, 158],
    ["#ffd9a0", 5.203, 0.048, 15, 1.3, 100, 28],
    ["#ffe2a4", 9.54, 0.054, 93, 2.49, 114, 232],
    ["#9ff0ee", 19.19, 0.047, 171, 0.77, 74, 312],
    ["#6f9bff", 30.07, 0, 0, 1.77, null, null, F.NEPTUNE_AT],
  ];
  const NODES = 220; // corners of each orbit, closer together near the planet

  sources.orbit = [`
    in vec4 aNode; // AU from its planet, and how far round it is, 0 to 1
    uniform vec3 uFrom; // from the camera to the planet, in AU
    uniform float uLight;
    out float vLight;
    void main() {
      gl_Position = place(aNode.xyz + uFrom);
      // Brightest at the planet, as if it left it behind.
      vLight = uLight * (0.34 + 0.66 * exp(-aNode.w * 7.0));
    }`, `
    in float vLight;
    out vec4 color;
    void main() { color = vec4(${vec3(ORBIT)}, 1.0) * vLight; }`];

  // A few bright pixels: planets, and the Sun with the cross of light around it.
  sources.spark = [`
    uniform vec3 uFrom;
    uniform float uArm;
    ${F.SNAP}
    void main() {
      vec4 q = place(uFrom);
      gl_Position = q.x > 8.0 ? q : onPixel(pixel(uFrom));
      gl_PointSize = 2.0 * uArm + 1.0;
    }`, `
    uniform float uArm, uLight;
    uniform vec3 uColor;
    out vec4 color;
    ${F.EXACT}
    void main() {
      vec2 q = abs(floor(gl_PointCoord * (2.0 * uArm + 1.0)) - uArm);
      float far = max(q.x, q.y), off = min(q.x, q.y);
      float light = far < 0.5 ? 1.0 : 0.0;
      if (uArm > 1.5) {
        // A crisp little star: a hot middle, and arms that thin out.
        float hot = floor(uArm * 0.34);
        float arm = 0.85 - 0.6 * (far - hot) / (uArm - hot);
        if (off < 0.5) light = max(light, far <= hot ? 1.0 : arm);
        else if (far <= hot && q.x + q.y <= hot * 1.5 + 0.5) light = 0.9;
        else if (q.x + q.y <= hot * 2.0 + 0.5) light = 0.3;
      } else if (uArm > 0.5 && off < 0.5) light = max(light, 0.42);
      if (light <= 0.0) discard;
      vec3 c = mix(uColor, vec3(1.0), smoothstep(0.8, 1.0, light) * step(1.5, uArm));
      color = vec4(exact(c * light), light) * uLight;
    }`];
  let spark = null;

  const planets = [];
  function makeOrbits() {
    for (const [hex, size, e, near, tilt, node, now, given] of PLANETS) {
      // The orbit is an oval, tilted around the line where it crosses the plane of the Earth.
      // A planet with a given place is just crossing it.
      const a = given ? Sky.unit(given) : F.ecliptic(node, 0);
      const c = F.ecliptic(0, 90);
      const side = Sky.cross(c, a);
      const [ct, st] = [Math.cos(tilt * Sky.RAD), Math.sin(tilt * Sky.RAD)];
      const up = side.map((n, i) => n * ct + c[i] * st);
      const start = given ? 0 : (now - node) * Sky.RAD;
      const peri = given ? 0 : (near - node) * Sky.RAD;
      const at = (angle) => {
        const r = (size * (1 - e * e)) / (1 + e * Math.cos(angle - peri));
        return a.map((n, i) => r * (n * Math.cos(angle) + up[i] * Math.sin(angle)));
      };
      const home = at(start);
      const nodes = [];
      for (let i = 0; i <= NODES; i++) {
        // Half a turn back to half a turn ahead, which it passed before all that is behind it.
        const u = (i / NODES) * 2 - 1;
        const turn = (Math.sign(u) * Math.abs(u) ** 2.6) / 2;
        const p = at(start + turn * 2 * Math.PI);
        nodes.push(...p.map((n, k) => n - home[k]), turn > 0 ? 1 - turn : -turn);
      }
      planets.push({
        color: rgb(hex),
        size,
        at: home,
        orbit: F.mesh(programs.orbit, { aNode: { data: new Float32Array(nodes), size: 4 } }),
      });
    }
  }

  F.prepare(function* () {
    for (const name in sources) {
      programs[name] = F.program(...sources[name]);
      yield;
    }
    spark = F.mesh(programs.spark, { aNone: { data: new Float32Array(1), size: 1 } });
    yield* readStars();
    yield* readFaintStars();
    makeOrbits();
  });

  const from = [0, 0, 0]; // from the camera to something, in AU

  function drawSolarSystem(p) {
    const wide = view.scale / Math.max(p.far / AU, 0.3); // art pixels per AU at the Sun
    F.over();
    const come = part(p.zoom, ...ORBITS_COME);
    for (const planet of planets) {
      const size = planet.size * wide; // of its orbit, on the screen
      const light = come * part(size, 1.6, 9);
      if (light <= 0) continue;
      for (let i = 0; i < 3; i++) from[i] = planet.at[i] - p.at[i] / AU;
      programs.orbit.use({ uFrom: from, uLight: light });
      planet.orbit.draw(gl.LINE_STRIP);
    }
    for (const planet of planets) {
      const size = planet.size * wide;
      for (let i = 0; i < 3; i++) from[i] = planet.at[i] - p.at[i] / AU;
      const away = Math.hypot(...from);
      let light = part(size, 1.2, 5);
      let arm = planet.size > 4 && size > 26 ? 1 : 0;
      if (planet.size === 1 && p.homing) {
        // The one we are going to. js/flight/earth.js draws it once it is more than a dot.
        light *= part(away, 0.004, 0.009);
        arm = away < 1.5 ? 2 : away < 4 ? 1 : 0;
      }
      if (light <= 0) continue;
      programs.spark.use({ uFrom: from, uArm: arm, uColor: planet.color, uLight: light });
      spark.draw(gl.POINTS);
    }
  }

  // The Sun, from a cross of light to the last faint dot. From about 60 light years nobody
  // could pick it out any more.
  const SUN = [1, 0.95, 0.8];
  function drawSun(p) {
    for (let i = 0; i < 3; i++) from[i] = -p.at[i] / AU;
    const away = Math.hypot(...from);
    const near = Math.max(0, Math.log2(18 / Math.max(away, 0.5)));
    const zoom = Math.log10(away * AU);
    const arm = zoom < 0.2 ? Math.round(GLARE + near * 1.6) : zoom < 0.7 ? 3 : zoom < 1.15 ? 2
      : zoom < (p.homing ? 2.3 : 1.5) ? 1 : 0;
    // On the way back you see earlier where you are going.
    const light = 1 - (p.homing ? part(zoom, 2, 2.6) : part(zoom, 1.4, 1.9));
    if (light <= 0) return;
    F.over();
    programs.spark.use({ uFrom: from, uArm: arm, uColor: SUN, uLight: light });
    spark.draw(gl.POINTS);
  }

  // ---- all of it ---------------------------------------------------------
  const strong = [0, 0];

  F.parts.stars = {
    under(g, p, time) {
      view.focus = 0;
      const haze = 1 - part(p.zoom, ...HAZE_GOES);
      if (haze <= 0) return;
      g.globalAlpha = haze;
      F.sky(g, time, p.zoom < OWN_SKY ? ["background", "faint stars", "figures"] : ["background"]);
      g.globalAlpha = 1;
    },

    draw(p, time) {
      if (!stars) return;
      F.milkyWay?.draw(p, time);

      const own = p.zoom >= OWN_SKY;
      const others = part(p.zoom, ...OTHER_LINES);
      const shown = 1 - part(p.zoom, ...LINES_GO);
      const free = part(p.zoom, 1, 2.6);
      F.over();
      if (shown > 0) {
        strong[0] = own ? shown : 0;
        strong[1] = others * shown;
        const uBend = part(p.zoom, OWN_SKY, -0.6);
        programs.line.use({ uAt: p.at, uBend, uStrong: strong, uFree: free });
        if (strong[0] + strong[1] > 0) lines.draw(gl.LINES);
      }
      if (own && p.zoom < STARS_GO[1]) {
        const { shown: most, bright, boost } = Sky.starsShown(view);
        programs.star.use({
          uAt: p.at,
          uBeat: time.now / 1000,
          uShown: most,
          uBright: bright,
          uBoost: boost,
          uDim: 7 * part(p.zoom, ...STARS_GO),
          uOthers: others,
          uLines: shown,
          uFree: free,
        });
        if (most > Sky.stars.length) faint?.draw(gl.POINTS);
        stars.draw(gl.POINTS);
      }
      if (p.zoom < -0.5) drawSolarSystem(p);
      drawSun(p);
    },
  };
})();
