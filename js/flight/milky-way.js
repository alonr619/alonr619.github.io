// The Milky Way: the band across the sky, as you see it from inside, the landscape of star
// clouds, dust and glowing gas when you rise out of it, and the whole galaxy from outside.
//
//   F.milkyWay.draw(p, time)     p is what F.path() returns. js/flight/stars.js calls it
//
// How it works: a MAP of the disc is painted once, seen from above, with four things in it: old
// stars, young stars, dust, and pink clouds of gas. What we know of the real one is in there:
// the bar, the arms and where they start, and the Sun on a small spur between two of them. Each
// frame then looks through that disc for every pixel, step by step, adding light and losing some
// of it to the dust (Volume). On top come stars of one pixel each (Dots), thrown onto the same
// map, so everything has real depth. From inside the disc, where all of that would be a fog, a
// picture of the band is painted straight onto the sky instead (Band).
(function () {
  const F = Sky.flight;
  const { gl } = F;
  if (!gl) return;
  const { view, clamp, lerp, RAD } = Sky;
  const { part } = F;

  // ---- things worth tuning -----------------------------------------------
  // Lengths are in thousands of light years (kly) in this file. "Zoom" is log10 of the light
  // years between us and the Sun.
  const SUN = 26.7; // how far the Sun is from the middle
  const BAR = 27; // degrees between the bar and the line from the middle to the Sun
  const PITCH = 12; // how steeply the arms wind out, in degrees
  const REACH = 64; // from the middle to the edge of the map
  const MAP = view.w * view.h < 90000 ? 1024 : 2048; // its size in pixels, smaller on phones
  const GRAIN = 256; // size of the picture that gives everything its finer grain

  const DOTS = 90000; // stars in the disc. Big screens draw them again, a little shifted, so
  const DENSE = 0.6; // that there are at least this many for each art pixel
  const HALO = 2600; // lonely stars far above and below it
  const CLUSTERS = 170; // globular clusters, tight balls of old stars all around it
  const NEAR = 7000; // stars in each box around the camera
  const BOXES = [0.03, 0.1, 0.32, 1, 3.2, 10]; // how big those boxes are
  const BAND_DOTS = 16000; // stars in the band, as seen from inside

  const BAND_COMES = [0.6, 2.1]; // zooms between which the band comes out, and goes
  const BAND_SINKS = [2.25, 2.95]; // it gets flat as we rise, until it is only a bright line
  const BAND_GOES = [2.7, 3];
  const VOLUME_COMES = [2.55, 2.95];
  const DOTS_COME = [2.7, 3.7];
  const DOTS_GO = [5.4, 5.78];
  const GOES = [5.5, 5.78]; // js/flight/galaxies.js draws it from then on
  const TURN = 0.014; // how fast it turns once you see all of it, in radians per second
  // How much light our eyes take in: [zoom, light]. A lot in the dark among the stars, less once
  // the bright disc lies in front of us, and more again when all of it is far away.
  const EYES = [[2.4, 0.6], [3, 0.32], [4.5, 0.85], [5.2, 0.85], [5.7, 1.3]];
  // When frames take this much longer than they did before the clouds of the galaxy came, and
  // there are fewer than 50 in a second, those are drawn twice as coarse from then on.
  const SLOWER = 1.4;
  const SMALL = 5.3; // but not from this zoom on, where they fill little of the screen

  // Axes: from the middle to the Sun, the way the disc turns there, and up (galactic north).
  const AXES = [F.galactic(180, 0), F.galactic(90, 0), F.galactic(0, 90)];
  const axes = AXES.flat();

  // Shaders are made ready one by one in F.prepare, as each takes a moment.
  const sources = {};
  const programs = {};

  const n = (x) => x.toFixed(4); // for numbers inside shaders
  const [COS_BAR, SIN_BAR] = [n(Math.cos(BAR * RAD)), n(Math.sin(BAR * RAD))];

  const NOISE = `
    float hash(vec3 p) {
      p = fract(p * vec3(0.1031, 0.1030, 0.0973));
      p += dot(p, p.yxz + 33.33);
      return fract((p.x + p.y) * p.z);
    }
    float noise(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
            mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
            mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
    }
    float lumps(vec3 p, int n) {
      float sum = 0.0, a = 0.5;
      for (int i = 0; i < n; i++) { sum += a * noise(p); p = p * 2.03 + 17.3; a *= 0.5; }
      return sum;
    }
    // Thin threads, 0 to 1.
    float threads(vec3 p, int n) {
      float sum = 0.0, a = 0.5, keep = 1.0;
      for (int i = 0; i < n; i++) {
        float v = 1.0 - abs(noise(p) * 2.0 - 1.0);
        v *= v;
        sum += a * v * keep;
        keep = clamp(v * 1.6, 0.0, 1.0);
        p = p * 2.07 + 9.1;
        a *= 0.5;
      }
      return sum;
    }`;

  // ---- the map, seen from above ------------------------------------------
  // red: old stars, green: young blue ones, blue: dust, alpha: pink clouds of gas
  sources.map = [F.EVERYWHERE, `
    out vec4 color;
    ${NOISE}
    const float PI = 3.14159265;
    float bump(float x, float w) { return exp(-x * x / (w * w)); }
    void main() {
      vec2 p = (gl_FragCoord.xy / ${n(MAP)} * 2.0 - 1.0) * ${n(REACH)};
      float r0 = length(p);
      // Nothing out there is as neat as a formula.
      vec2 bent = vec2(lumps(vec3(p / 14.0, 1.0), 3), lumps(vec3(p / 14.0, 7.0), 3)) - 0.44;
      vec2 fine = vec2(lumps(vec3(p / 2.2, 21.0), 4), lumps(vec3(p / 2.2, 27.0), 4)) - 0.47;
      vec2 q = p + (bent * 6.0 + fine * 1.9) * smoothstep(4.0, 20.0, r0);
      float r = max(length(q), 0.3);
      float turn = atan(q.y, q.x) - ${n(BAR * RAD)};
      float wound = log(r / 15.0);
      const float TAN = ${n(Math.tan(PITCH * RAD))};
      float phase = turn + wound / TAN;

      // Strands along the arms, and feathers that leave them more steeply.
      vec3 along = vec3(cos(phase) * 5.0, sin(phase) * 5.0, wound * 9.0);
      float steep = turn + wound / 0.62;
      vec3 across = vec3(cos(steep) * 6.0, sin(steep) * 6.0, wound * 5.0);
      float strands = lumps(along * 1.9 + 3.0, 5);
      float feathers = threads(across * 1.3 + vec3(fine * 1.6, 0.0), 5);
      float web = threads(vec3(q / 4.2, 3.0) + vec3(fine * 1.1, 0.0), 6);
      float clumps = lumps(vec3(p / 1.3, 5.0), 5);
      float specks = lumps(vec3(p / 0.42, 15.0), 3);

      float young = 0.0, lane = 0.0, gas = 0.0, glow = 0.0;
      for (int k = 0; k < 4; k++) {
        bool major = k == 0 || k == 2;
        float strong = major ? 1.0 : 0.6;
        float d = mod(phase - float(k) * PI * 0.5 + PI, 2.0 * PI) - PI;
        float s = d * r * ${n(Math.sin(PITCH * RAD))}; // kly out from the arm
        float first = major ? 12.0 : 14.0;
        float here = smoothstep(first - 2.0, first + 3.5, r) *
          (1.0 - smoothstep(major ? 46.0 : 38.0, major ? 62.0 : 56.0, r));
        float gaps = smoothstep(0.24, 0.6, lumps(vec3(cos(phase) * 1.4 + float(k) * 5.0,
          sin(phase) * 1.4, wound * 6.0), 3) + 0.08);
        float w = (major ? 1.75 : 1.35) + r * 0.045;
        young += strong * here * mix(0.4, 1.0, gaps) *
          (0.72 * bump(s, s < 0.0 ? w * 0.55 : w * 0.95) + 0.28 * bump(s - w * 0.7, w * 1.5));
        glow += strong * here * bump(s - w * 0.4, w * 2.0);
        lane += here * mix(0.5, 1.0, strong) * bump(s + w * 0.9, w * 0.3);
        gas += strong * here * mix(0.5, 1.0, gaps) * bump(s + w * 0.05, w * 0.6);
      }

      // The spur the Sun is on.
      float home = turn + ${n(BAR * RAD)} - 0.16;
      home = mod(home + PI, 2.0 * PI) - PI;
      float s = (home + log(r / 27.4) / 0.26) * r * 0.25;
      float here = 1.0 - smoothstep(0.35, 0.75, abs(home + 0.05));
      young += 0.75 * here * bump(s, 1.5);
      glow += 0.7 * here * bump(s, 2.6);
      lane += 0.5 * here * bump(s + 1.5, 0.6);
      gas += 0.7 * here * bump(s, 1.1);

      float edge = 1.0 - smoothstep(38.0, 63.0, r0 + bent.x * 30.0);
      float disc = exp(-r0 / 15.0) * edge;

      float clouds = smoothstep(0.34, 0.66, strands) * 1.15 + 0.25;
      young *= 1.25 * clouds * mix(0.35, 1.9, smoothstep(0.36, 0.64, clumps)) *
        mix(0.7, 1.45, smoothstep(0.3, 0.65, specks));
      // Faint loose bits between the arms.
      young += 0.3 * smoothstep(0.4, 0.7, strands) * smoothstep(0.32, 0.62, clumps) *
        smoothstep(9.0, 16.0, r0) * edge;
      young *= exp(-max(r0 - 16.0, 0.0) / 42.0) * edge;

      float old = disc * 0.9 + (0.08 + glow * 0.5) * exp(-r0 / 34.0) * edge;
      old *= mix(0.7, 1.25, strands);

      // Dust: a dark lane along the inner edge of each arm, threads all over the disc.
      float inDisc = smoothstep(4.0, 11.0, r0) * edge;
      float dust = lane * (0.1 + 2.1 * web + 1.2 * feathers) * 1.2 *
        (1.0 - smoothstep(34.0, 56.0, r0));
      dust += inDisc * exp(-max(r0 - 14.0, 0.0) / 26.0) *
        (3.0 * pow(web, 2.2) + 3.4 * pow(feathers, 2.2) * (0.3 + 0.8 * glow));
      // Two lanes along the front edges of the bar, into the middle.
      vec2 b = fine * 1.9 + bent +
        vec2(p.x * ${COS_BAR} + p.y * ${SIN_BAR}, p.y * ${COS_BAR} - p.x * ${SIN_BAR});
      float way = b.x < 0.0 ? -1.0 : 1.0;
      float bend = 0.35 + 2.0 * smoothstep(0.0, 12.0, abs(b.x));
      dust += 1.5 * bump(b.y * way - bend, 0.42 + 0.06 * abs(b.x)) *
        smoothstep(0.5, 3.0, abs(b.x)) * (1.0 - smoothstep(12.0, 17.0, abs(b.x))) *
        (0.1 + 2.4 * web);

      float knots = smoothstep(0.55, 0.7, lumps(vec3(p / 0.9, 50.0), 3) + 0.05);
      float pink = gas * knots * (0.5 + clumps) * edge;

      color = vec4(old, young, dust, pink);
    }`];

  // Small lumps and threads that repeat.
  sources.grain = [F.EVERYWHERE, `
    out vec4 color;
    float hash(vec2 p, float n) {
      vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + n * 0.137);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    float noise(vec2 p, float n, float every) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      vec2 a = mod(i, every), b = mod(i + 1.0, every);
      return mix(mix(hash(a, n), hash(vec2(b.x, a.y), n), f.x),
                 mix(hash(vec2(a.x, b.y), n), hash(b, n), f.x), f.y);
    }
    float lumps(vec2 p, float n, float every) {
      float sum = 0.0, a = 0.5;
      for (int i = 0; i < 6; i++) {
        sum += a * noise(p * every, n + float(i), every);
        every *= 2.0;
        a *= 0.5;
      }
      return sum;
    }
    float threads(vec2 p, float n, float every) {
      float sum = 0.0, a = 0.55, keep = 1.0;
      for (int i = 0; i < 5; i++) {
        float v = 1.0 - abs(noise(p * every, n + float(i), every) * 2.0 - 1.0);
        v *= v;
        sum += a * v * keep;
        keep = clamp(v * 1.7, 0.0, 1.0);
        every *= 2.0;
        a *= 0.5;
      }
      return sum;
    }
    void main() {
      vec2 p = gl_FragCoord.xy / ${n(GRAIN)};
      // Bend it a little, or it looks woven.
      vec2 q = p + 0.09 * (vec2(lumps(p, 40.0, 4.0), lumps(p, 50.0, 4.0)) - 0.5);
      color = vec4(lumps(q, 1.0, 5.0), threads(q, 10.0, 4.0), lumps(q, 20.0, 7.0),
        threads(q, 30.0, 6.0));
    }`];

  // ---- the band, seen from inside ----------------------------------------
  // What the site draws as a pale band, as you see it once your eyes are used to the dark:
  // clouds of stars, split by the dark dust between us and the middle.
  const BAND = `
    uniform sampler2D uGrain;
    float bump(float x, float w) { return exp(-x * x / (w * w)); }
    vec4 grainAt(vec2 p, float turn, float wide) {
      vec2 cs = vec2(cos(turn), sin(turn));
      return textureLod(uGrain, mat2(cs.x, cs.y, -cs.y, cs.x) * p / wide + turn, 0.0);
    }
    // Its light, and how much the dust hides of what is behind it. p is in degrees: along it
    // from the middle of the Milky Way, and up from its middle line.
    vec4 band(vec2 p) {
      float along = p.x;
      // Turned and bent differently each time, so that nothing repeats and no lump is round.
      vec4 e = grainAt(p, 0.6, 29.0);
      p += (e.rb - 0.47) * 4.0;
      vec4 a = grainAt(p, 0.1, 83.0), b = grainAt(p, 2.4, 38.0), c = grainAt(p, 0.9, 13.0);
      float off = p.y + (a.r - 0.47) * 10.0;

      float bulge = exp(-length(vec2(along / 15.0, off / 8.0)) * 1.2);
      float wide = 7.0 + 5.0 * bump(along, 45.0);
      float disc = (0.40 + 0.4 * bump(along, 55.0) + 0.16 * bump(along - 75.0, 18.0)
        + 0.2 * bump(along + 70.0, 20.0)) * exp(-pow(abs(off) / wide, 1.4));
      float clouds = (0.4 + 1.1 * smoothstep(0.32, 0.64, b.r)) *
        (0.5 + 1.0 * smoothstep(0.3, 0.66, c.r));

      // The rift: threads of dust close to the middle line, thickest towards the middle.
      float near = off - 1.0 + (b.b - 0.47) * 12.0 + (c.b - 0.47) * 4.0;
      float dust = bump(near, 1.5 + 1.7 * bump(along, 60.0)) * (0.5 + 1.6 * c.g + 1.0 * b.g);
      dust += 2.4 * bump(off, 9.0) * pow(b.a, 2.0) * (0.3 + 1.6 * c.a);
      dust += 1.1 * bump(off, 12.0) * pow(c.g, 2.5) * (0.3 + b.g);
      vec3 seen = exp(-dust * vec3(1.25, 1.5, 1.75));

      vec3 light = disc * clouds * 0.78 * seen *
        mix(vec3(0.38, 0.48, 0.86), vec3(0.66, 0.56, 0.62), bump(along, 36.0));
      light += bulge * (0.5 + 0.6 * clouds) * vec3(1.0, 0.72, 0.42) * seen;
      float knots = smoothstep(0.68, 0.8, c.b) * bump(off, 3.5) * smoothstep(0.4, 0.6, b.a);
      light += knots * vec3(0.75, 0.26, 0.44);
      return vec4(light, 0.8 * (1.0 - seen.g) * bump(off, 14.0));
    }`;
  sources.band = [F.EVERYWHERE, `
    uniform mat3 uAxes;
    uniform float uMuch, uFlat;
    out vec4 color;
    ${BAND}
    void main() {
      vec3 d = uAxes * ray();
      vec2 p = degrees(vec2(atan(d.y, -d.x), asin(clamp(d.z, -1.0, 1.0))));
      color = band(vec2(p.x, p.y / uFlat)) * uMuch;
    }`];

  // The brightest of all the stars it is made of.
  const DOT = `
    in vec3 vColor;
    out vec4 color;
    void main() { color = vec4(vColor, 0.0); }`;
  sources.bandDots = [`
    in vec4 aSpot; // along and up in degrees, brightness, and how warm its colour is
    uniform mat3 uAxes;
    uniform float uMuch, uFlat;
    out vec3 vColor;
    ${BAND}
    void main() {
      vec4 here = band(aSpot.xy);
      vec2 p = radians(vec2(aSpot.x, aSpot.y * uFlat));
      gl_Position = place(vec3(-cos(p.x) * cos(p.y), sin(p.x) * cos(p.y), sin(p.y)) * uAxes);
      gl_PointSize = 1.0;
      float light = min(dot(here.rgb, vec3(1.3)), 1.0) * aSpot.z * uMuch;
      vColor = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.80, 0.58), aSpot.w) * light;
      if (light < 0.04) gl_Position = vec4(9.0, 9.0, 9.0, 1.0);
    }`, DOT];

  // ---- light and dust, seen from anywhere --------------------------------
  // Each layer of grain is turned another way. Otherwise the same heaps would come back in
  // rows, one behind the other.
  const grainAt = (at, wide, turn) => {
    const [c, s] = [n(Math.cos(turn) / wide), n(Math.sin(turn) / wide)];
    return `textureLod(uGrain, (${at}) * mat2(${c}, ${s}, -${s}, ${c}),
            log2(foot * ${n(GRAIN / wide)}))`;
  };
  sources.volume = [F.EVERYWHERE, `
    uniform sampler2D uMap, uGrain;
    uniform vec3 uFrom; // where the camera is, from the middle
    uniform mat3 uAxes;
    uniform float uLight, uMuch, uCover, uSpin;
    out vec4 color;
    const float TOP = 4.5; // of the slab we look through
    const float WIDE = ${n(REACH - 1)};
    void main() {
      color = vec4(0.0);
      vec3 d = uAxes * ray();
      d.z = abs(d.z) < 1e-4 ? 1e-4 : d.z;
      // Where our line of sight goes into the slab and out of it, and the same for its round edge.
      float a = (-TOP - uFrom.z) / d.z, b = (TOP - uFrom.z) / d.z;
      float t = max(min(a, b), 0.0), end = max(a, b);
      float A = dot(d.xy, d.xy), B = dot(uFrom.xy, d.xy);
      float D = B * B - A * (dot(uFrom.xy, uFrom.xy) - WIDE * WIDE);
      if (D <= 0.0) return;
      D = sqrt(D);
      t = max(t, (-B - D) / A);
      end = min(end, (-B + D) / A);
      if (t >= end) return;

      vec3 sum = vec3(0.0), clear = vec3(1.0);
      mat2 spin = mat2(cos(uSpin), sin(uSpin), -sin(uSpin), cos(uSpin));
      for (int i = 0; i < 72; i++) {
        // Small steps near us, and where the disc is thin and full of detail.
        float up = abs(uFrom.z + d.z * t);
        float size = min(0.26 * (up + 0.24) / abs(d.z), min(0.03 + 0.13 * t, 2.6));
        size = min(size, end - t);
        float far = t + size * 0.5;
        vec3 p = uFrom + d * far;
        up = abs(p.z);
        p.xy = spin * p.xy;

        // The bar, and the round bulge in the middle.
        vec2 q = vec2(p.x * ${COS_BAR} + p.y * ${SIN_BAR}, p.y * ${COS_BAR} - p.x * ${SIN_BAR});
        float bar = length(vec3(q / vec2(13.0, 2.6), p.z / 1.5));
        float bulge = length(vec3(q / vec2(2.5, 2.0), p.z / 1.8));
        float gold = 0.62 * exp(-bar * bar * bar * 1.2) + 0.7 * exp(-bulge * 1.7)
          + 5.0 * exp(-bulge * 5.0);
        vec3 light = gold * mix(vec3(1.0, 0.70, 0.36), vec3(1.0, 0.86, 0.62), exp(-bulge));
        vec3 through = vec3(1.0);

        if (up < 1.6) {
          float foot = far / uLens.x; // how wide a pixel is there
          float level = log2(foot * ${n(MAP / REACH / 2)}); // of the small copies of the map
          vec4 m = textureLod(uMap, p.xy / ${n(REACH * 2)} + 0.5, level);
          // The closer we are, the finer the grain. It also changes with height, so that clouds
          // have a shape. From far away the map has all there is to see.
          vec4 n1 = ${grainAt("p.xy + p.z * vec2(0.3, -0.2)", 7, 0.55)};
          vec4 n2 = ${grainAt("p.xy - p.z * vec2(0.2, 0.3) + 0.63", 1.7, 1.02)};
          vec4 n3 = vec4(0.45, 0.3, 0.45, 0.3);
          if (far < 9.0) n3 = ${grainAt("p.xy + p.z * vec2(-0.3, 0.2) + 0.31", 0.43, 2.2)};
          n1 = mix(vec4(0.48, 0.42, 0.48, 0.42), n1, 0.15 + 10.2 / (12.0 + far));
          float cloud = smoothstep(0.3, 0.66, n1.r) *
            (0.3 + 1.6 * smoothstep(0.32, 0.62, n2.r)) *
            (0.4 + 1.3 * smoothstep(0.3, 0.65, n3.r));
          float thread = 0.12 + 2.4 * n1.g * n1.g + 4.5 * n2.g * n2.g * (0.4 + 1.6 * n3.g);

          // What is near is not a glow but stars, one by one.
          float blend = far / (far + 0.9);
          float young = m.g * exp(-up / 0.17) * 5.2 * cloud * blend;
          float old = m.r * exp(-up / 0.42) * 1.5 * (0.3 + 1.5 * n2.b) * blend *
            smoothstep(1.6, 1.2, up);
          float pink = m.a * exp(-up / 0.12) * (0.5 + 5.4 * n2.r * n3.r) * blend;
          // Dust lies in heaps and wisps, and there is little of it right around the Sun.
          float height = (n1.b - 0.45) * 0.45 + (n2.b - 0.45) * 0.15;
          float heap = (p.z - height) / (0.12 + 0.25 * n1.r);
          float dust = m.b * exp(-heap * heap) * thread * 4.0 * min(1.0, 0.15 + far * 0.7);

          light += young * mix(vec3(0.36, 0.54, 1.0), vec3(0.8, 0.88, 1.0), min(young * 0.35, 1.0))
            + old * mix(vec3(1.0, 0.72, 0.48), vec3(0.52, 0.50, 0.78),
              smoothstep(7.0, 30.0, length(p.xy)))
            + pink * vec3(1.9, 0.38, 0.95)
            + dust * vec3(0.024, 0.021, 0.032) * blend;
          // It drinks blue light first, and so what is behind it looks brown.
          through = exp(-size * (dust * vec3(0.66, 0.84, 1.02) + m.r * exp(-up / 0.22) * 0.16));
        }
        sum += clear * light * size * mix(vec3(1.0), through, 0.5);
        clear *= through;
        t += size;
        if (t >= end - 1e-4 || clear.r < 0.01) break;
      }
      // Our eyes get used to bright light: only the very middle comes out white.
      vec3 c = sum * uLight;
      float most = max(c.r, max(c.g, c.b));
      if (most > 0.4) c *= (1.0 - 0.6 * exp((0.4 - most) / 0.6)) / most;
      c += (1.0 - c) * smoothstep(1.2, 4.0, most) * 0.8;
      color = vec4(c, (1.0 - dot(clear, vec3(0.3333))) * uCover) * uMuch;
    }`];
  // For slow computers, which draw that on a picture half as wide and high.
  sources.enlarge = [F.EVERYWHERE, `
    uniform sampler2D uSmall;
    out vec4 color;
    void main() { color = texture(uSmall, gl_FragCoord.xy / uSize); }`];

  // ---- the stars in it ---------------------------------------------------
  // How much of a star's light the dust lets through on its way to us.
  const THROUGH = `
    uniform sampler2D uMap;
    uniform vec3 uFrom;
    uniform mat3 uAxes;
    vec4 mapAt(vec2 p, float lod) { return textureLod(uMap, p / ${n(REACH * 2)} + 0.5, lod); }
    float through(vec3 p, vec4 m) {
      vec3 d = p - uFrom;
      float behind = smoothstep(-0.3, 0.3, d.z < 0.0 ? -p.z : p.z);
      return exp(-(m.b + 0.15) * 1.1 * behind * length(d) / (abs(d.z) + 0.1));
    }`;

  // One pixel for each, spread like the light.
  sources.dots = [`
    in vec3 aPlace; // from the middle
    in vec4 aInk;   // its colour, and how bright it is
    uniform float uLight, uSpin, uAgain; // uAgain: how many times they were drawn before
    out vec3 vColor;
    ${THROUGH}
    void main() {
      float c = cos(uSpin), s = sin(uSpin);
      vec2 on = aPlace.xy;
      if (uAgain > 0.0) on += fract(aPlace.yz * 37.7 + aPlace.x * 91.3 * uAgain) * 1.2 - 0.6;
      vec3 p = vec3(on.x * c + on.y * s, on.y * c - on.x * s, aPlace.z);
      vec3 d = p - uFrom;
      gl_Position = place(d * uAxes);
      gl_PointSize = 1.0;
      float light = uLight * aInk.a * min(4000.0 / dot(d, d), 1.5);
      vColor = aInk.rgb * light * through(p, mapAt(on, 1.5));
      if (light < 0.01) gl_Position = vec4(9.0, 9.0, 9.0, 1.0);
    }`, DOT];

  // Stars around the camera, wherever it is: a box full of them that repeats for ever, of which
  // you only see the nearest. Boxes of all sizes, one inside the other, so that there is
  // something to fly past at any speed.
  sources.near = [`
    in vec4 aSeed;
    uniform vec3 uShift; // where the camera is in its box
    uniform float uBox, uLight; // uBox is how big the box is
    flat out vec3 vColor;
    flat out float vSize;
    ${THROUGH}
    const vec3 HUES[6] = vec3[6](${Sky.palette.stars.map((hex) =>
      `vec3(${[1, 3, 5].map((i) => n(parseInt(hex.slice(i, i + 2), 16) / 255))})`)});
    void main() {
      gl_Position = vec4(9.0, 9.0, 9.0, 1.0);
      gl_PointSize = 1.0;
      vec3 d = (fract(aSeed.xyz - uShift) - 0.5) * uBox;
      bool thin = uBox > 2.0; // the disc is thinner than the box
      if (thin) {
        float up = -0.5 * log(abs(aSeed.z * 2.0 - 1.0) + 0.001);
        d.z = (aSeed.z < 0.5 ? up : -up) - uFrom.z;
      }
      vec3 p = d + uFrom;
      float far = length(d) / uBox;
      float edge = 1.0 - smoothstep(0.34, 0.5, thin ? length(d.xy) / uBox : far);
      if (edge <= 0.0) return;
      vec4 m = mapAt(p.xy, 2.0);
      float crowd = min(0.25 + 0.5 * m.g + 0.4 * m.r, 1.0);
      if (!thin) crowd *= exp(-abs(p.z) / 0.6) + 0.06;
      if (fract(aSeed.w * 57.31) > crowd) return;
      // A few giants, many small ones.
      float light = uLight * edge * 0.012 / pow(aSeed.w + 0.012, 1.25) / (far * far + 0.004);
      light *= through(p, m);
      if (light < 0.05) return;
      vSize = light > 5.0 ? 2.0 : light > 2.2 ? 1.0 : 0.0;
      vColor = HUES[int(fract(aSeed.w * 913.7) * 5.99)] * min(light, 1.0);
      gl_Position = place(d * uAxes);
      gl_PointSize = 2.0 * vSize + 1.0;
    }`, `
    flat in vec3 vColor;
    flat in float vSize;
    out vec4 color;
    void main() {
      vec2 q = abs(floor(gl_PointCoord * (2.0 * vSize + 1.0)) - vSize);
      if (min(q.x, q.y) > 0.5) discard; // a little cross
      float far = max(q.x, q.y);
      color = vec4(vColor * (far < 0.5 ? 1.0 : far < 1.5 ? 0.4 : 0.18), 0.0);
    }`];

  // ---- getting ready -----------------------------------------------------
  let map, grain; // textures
  let dots, near, bandDots; // meshes, once they are there

  // Small copies of a picture, so that it stays calm when it is far away.
  const calm = (t, repeat) => {
    gl.bindTexture(gl.TEXTURE_2D, t.id);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (!repeat) return;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  };

  F.prepare(function* () {
    for (const name in sources) {
      programs[name] = F.program(...sources[name]);
      yield;
    }
    // Bytes are enough for this one, and quicker to look up.
    grain = F.texture(GRAIN, GRAIN, null);
    grain.frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, grain.frame);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, grain.id, 0
    );
    gl.disable(gl.BLEND);
    F.drawInto(grain);
    programs.grain.use({});
    F.screen();
    calm(grain, true);

    // A strip at a time, or the page would stutter. In between, other work may draw too.
    map = F.target(MAP, MAP);
    const strip = MAP / 32;
    for (let y = 0; y < MAP; y += strip) {
      yield;
      gl.disable(gl.BLEND);
      F.drawInto(map);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, y, MAP, strip);
      programs.map.use({});
      F.screen();
      gl.disable(gl.SCISSOR_TEST);
      gl.flush();
    }
    calm(map);
    F.drawInto(null);
    yield;
    const [read, wide] = yield* readMap();
    yield* throwDots(read, wide);
  });

  // A small copy of the map, as numbers: old and young stars in a row for every place.
  function* readMap() {
    const level = MAP > 1024 ? 2 : 1;
    const wide = MAP >> level;
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, map.id, level
    );
    const floats = gl.getExtension("EXT_color_buffer_float") ||
      gl.getExtension("EXT_color_buffer_half_float");
    const all = new (floats ? Float32Array : Uint8Array)(wide * wide * 4);
    // Ask for it, and come back when it is there: waiting would hold up the page.
    const parcel = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, parcel);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, all.byteLength, gl.STREAM_READ);
    gl.readPixels(0, 0, wide, wide, gl.RGBA, floats ? gl.FLOAT : gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame);
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    // Not for ever, though: the next lines get it in any case.
    for (let i = 0; i < 1e5 && gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED; i++) yield;
    gl.deleteSync(done);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, parcel);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, all);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(parcel);
    if (!floats) return [Float32Array.from(all, (x) => x / 255), wide];
    return [all, wide];
  }

  // Throws stars onto the map: more of them where there is more light.
  function* throwDots(read, wide) {
    const places = wide * wide;
    const until = new Float64Array(places + 1); // light in all the places before this one
    for (let i = 0; i < places; i++) {
      until[i + 1] = until[i] + 0.4 * read[i * 4] + 0.8 * read[i * 4 + 1] + 0.004;
      if (i % 40000 === 0) yield;
    }

    const random = Sky.random(5);
    const either = () => (random() < 0.5 ? -1 : 1);
    const hues = Sky.palette.stars.map((hex) =>
      [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
    );
    const place = new Float32Array((DOTS + HALO + CLUSTERS) * 3);
    const ink = new Uint8Array((DOTS + HALO + CLUSTERS) * 4);
    const put = (i, x, y, z, hue, light) => {
      place[i * 3] = x;
      place[i * 3 + 1] = y;
      place[i * 3 + 2] = z;
      for (let k = 0; k < 3; k++) ink[i * 4 + k] = hues[hue][k];
      ink[i * 4 + 3] = light * 255;
    };
    for (let i = 0; i < DOTS; i++) {
      const pick = random() * until[places];
      let lo = 0;
      let hi = places;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (until[mid] <= pick) lo = mid;
        else hi = mid;
      }
      const x = (((lo % wide) + random()) / wide) * 2 * REACH - REACH;
      const y = ((Math.floor(lo / wide) + random()) / wide) * 2 * REACH - REACH;
      const young = read[lo * 4 + 1];
      const blue = random() * (young + 0.35 * read[lo * 4]) < young;
      const z = either() * Math.log(random() + 1e-4) * (blue ? 0.2 : 0.55);
      const hue = Math.floor(blue ? random() * 2.6 : 3 + random() * 2.8);
      put(i, x, y, z, hue, 0.06 + 0.94 * random() ** 7);
      if (i % 2500 === 0) yield;
    }
    for (let i = 0; i < HALO + CLUSTERS; i++) {
      const v = Sky.unit([0, 0, 0].map(() => random() + random() + random() - 1.5));
      const far = 5 + 75 * random() ** 1.7;
      const light = i < HALO ? 0.05 + 0.3 * random() ** 3 : 0.4 + 0.6 * random();
      put(DOTS + i, v[0] * far, v[1] * far, v[2] * far, 2 + Math.floor(random() * 3), light);
    }
    yield;

    const spots = new Float32Array(BAND_DOTS * 4);
    for (let i = 0; i < BAND_DOTS; i++) {
      const along = (random() + random() - 1) * 130;
      const up = clamp(either() * Math.log(random() + 1e-3) * 6.5, -80, 80);
      const warm = random() < 0.75 - Math.abs(along) / 90 ? random() : random() * 0.4;
      spots.set([along, up, 0.15 + 0.85 * random() ** 3, warm], i * 4);
      if (i % 4000 === 0) yield;
    }
    const seeds = Float32Array.from({ length: NEAR * 4 }, random);
    dots = F.mesh(programs.dots, {
      aPlace: { data: place, size: 3 },
      aInk: { data: ink, size: 4 },
    });
    bandDots = F.mesh(programs.bandDots, { aSpot: { data: spots, size: 4 } });
    near = F.mesh(programs.near, { aSeed: { data: seeds, size: 4 } });
  }

  // ---- drawing -----------------------------------------------------------
  const from = [0, 0, 0]; // where the camera is, from the middle
  const shift = [0, 0, 0];
  let turned = 0; // how far it has turned while we watched, in radians

  function eyes(zoom) {
    let light = EYES[0][1];
    for (let i = 1; i < EYES.length; i++) {
      light = lerp(light, EYES[i][1], part(zoom, EYES[i - 1][0], EYES[i][0]));
    }
    return light;
  }

  // Is this computer quick enough? Its own pace is measured on the way to the clouds.
  let coarse = null; // the half size picture, once it is needed
  let usual = 1 / 60; // seconds per frame without the clouds
  let late = 0; // goes up with every slow frame, and down again with quick ones
  let last = 0; // zoom, as only moving pictures count
  function watchPace(zoom, dt) {
    if (zoom === last || coarse) return;
    last = zoom;
    if (zoom < VOLUME_COMES[0]) usual = lerp(usual, dt, 0.08);
    else late = Math.max(0, late + (dt > Math.max(1 / 50, usual * SLOWER) ? 2 : -1));
    if (late <= 24) return;
    coarse = F.target(1, 1); // drawVolume gives it its size
    F.drawInto(F.picture);
  }

  function halfSize() {
    const [w, h] = [Math.ceil(view.w / 2), Math.ceil(view.h / 2)];
    if (coarse.w !== w || coarse.h !== h) {
      gl.deleteTexture(coarse.id);
      gl.deleteFramebuffer(coarse.frame);
      coarse = F.target(w, h);
    }
    return coarse;
  }

  function drawVolume(p, uSpin) {
    const look = {
      uMap: map, uGrain: grain, uFrom: from, uAxes: axes, uSpin,
      uLight: eyes(p.zoom),
      uMuch: part(p.zoom, ...VOLUME_COMES) * (1 - part(p.zoom, ...GOES)),
      uCover: part(p.zoom, 2.7, 3.4), // until then it lies over the site's own night
    };
    if (!coarse || p.zoom > SMALL) {
      programs.volume.use(look);
      F.screen();
      return;
    }
    gl.disable(gl.BLEND);
    F.drawInto(halfSize());
    look.uSize = [coarse.w, coarse.h];
    look.uLens = [view.scale / 2, view.cx / 2, view.cy / 2];
    programs.volume.use(look);
    F.screen();
    F.drawInto(F.picture);
    F.over();
    programs.enlarge.use({ uSmall: coarse });
    F.screen();
  }

  F.milkyWay = {
    draw(p, time) {
      if (!near || p.zoom > GOES[1]) return;
      for (let i = 0; i < 3; i++) from[i] = Sky.dot(AXES[i], p.at) / 1000;
      from[0] += SUN;
      // It turns while we look at all of it, and is back in its place when we are inside it.
      turned = p.zoom < 4.2 || time.reduced ? 0 : turned + time.dt * TURN;
      const uSpin = -turned * part(p.zoom, 4.2, 4.8);

      F.over();
      const uMuch = part(p.zoom, ...BAND_COMES) * (1 - part(p.zoom, ...BAND_GOES));
      if (uMuch > 0) {
        const uFlat = 1 - 0.86 * part(p.zoom, ...BAND_SINKS);
        programs.band.use({ uGrain: grain, uAxes: axes, uMuch, uFlat });
        F.screen();
        F.glow();
        programs.bandDots.use({ uGrain: grain, uAxes: axes, uMuch, uFlat });
        bandDots.draw(gl.POINTS);
        F.over();
      }
      watchPace(p.zoom, time.dt);
      if (p.zoom >= VOLUME_COMES[0]) drawVolume(p, uSpin);

      F.glow();
      const light = part(p.zoom, ...DOTS_COME) * (1 - part(p.zoom, ...DOTS_GO));
      if (light > 0) {
        const times = clamp(Math.ceil((view.w * view.h * DENSE) / DOTS), 1, 4);
        for (let uAgain = 0; uAgain < times; uAgain++) {
          const uLight = light * 0.6;
          programs.dots.use({ uMap: map, uFrom: from, uAxes: axes, uLight, uSpin, uAgain });
          dots.draw(gl.POINTS, uAgain ? DOTS : dots.count);
        }
      }
      for (const uBox of BOXES) {
        // How much bigger the box is than how far we have come, as a power of ten.
        const room = Math.log10((uBox * 1000) / p.far);
        const uLight =
          part(room, 1.7, 1.2) * part(room, -0.1, 0.35) * (1 - part(p.zoom, 4, 4.6));
        if (uLight <= 0) continue;
        for (let i = 0; i < 3; i++) shift[i] = (from[i] / uBox) % 1;
        programs.near.use({ uMap: map, uFrom: from, uAxes: axes, uBox, uShift: shift, uLight });
        near.draw(gl.POINTS);
      }
    },
  };
})();
