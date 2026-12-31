// The hills above Berkeley at night, where the flight takes off and lands: you are on the
// upper Jordan fire trail, looking west over the town and the bay to San Francisco, the Golden
// Gate and Mount Tamalpais. It is all really there, in 3D and in metres, so it can be looked at
// from anywhere: from the grass, or from high above.
//
// Where the land, the water, the towns, the roads and the towers are comes from data/bay.js.
// Everything within a hundred metres or so (the trail, the grass and the trees) is made up.
//
//   F.hills.look(turn, tilt, scale)   points the camera (Sky.view and F.hills.camera): the
//                                     compass direction and how far up, in degrees. Straight up,
//                                     facing west, is the view the site has of its sky
//   F.hills.draw({ eye, now, ... })   draws it, for between F.begin() and F.end()
//   F.hills.add({ make, taken })      more to see, such as js/flight/campus.js. make*(tools) adds
//                                     it, and nothing is made up where taken(x, y, what)
//
// Metres are counted from where you sit: [east, north, up]. Only the heights are not honest:
// far away, everything is UP times as high as it really is, because a hill looks higher when
// you stand in front of it than it does in a picture.
(function () {
  const F = Sky.flight;
  const { gl } = F;
  if (!gl) return;
  const { RAD, view, clamp, lerp, random } = Sky;

  // ---- things worth tuning -----------------------------------------------
  const UP = 2.5; // how much higher than in reality the far land and its towers are
  const LAMPS = { near: 0.72, city: 0.6, far: 0.75 }; // how many of the street lamps you see
  const HOUSES = 16000; // and lit windows in Berkeley and Oakland
  const BLADES = 6500; // of grass
  const VIEW = 284 * RAD; // the direction of the campus, where the grass is shorter
  const HAZE = 46000; // metres after which the air hides most of what is there

  // Colours, from 0 to 1.
  const AIR = [0.115, 0.135, 0.235]; // what far away land fades to
  const LAMP_INKS = [ // the light of a town: colour, and how much of it
    [[1, 0.66, 0.33], 0.42], [[1, 0.78, 0.5], 0.3], [[1, 0.92, 0.76], 0.18],
    [[0.82, 0.9, 1], 0.08], [[1, 0.3, 0.2], 0.012], [[0.35, 1, 0.65], 0.008],
  ];

  // The streets: latitude, longitude, degrees they are turned clockwise, and the metres from
  // street to street both ways. A lamp belongs to the nearest one of these.
  const STREETS = [
    [37.868, -122.28, -9.5, 130, 175], [37.89, -122.295, -14, 110, 190], // Berkeley, Albany
    [37.842, -122.268, -13, 105, 165], [37.812, -122.285, 28, 95, 150], // Oakland, going south
    [37.804, -122.27, 27, 90, 105], [37.768, -122.26, 27, 95, 140], [37.79, -122.22, 38, 90, 150],
    [37.755, -122.19, 36, 90, 160], [37.94, -122.35, 0, 100, 170],
    [37.795, -122.41, -9, 105, 125], [37.777, -122.402, 45, 120, 180], // San Francisco
    [37.757, -122.42, -4, 90, 165], [37.78, -122.48, -3, 74, 185], [37.752, -122.49, -3.5, 74, 190],
    [37.725, -122.41, 32, 90, 150], [37.69, -122.45, 20, 100, 160],
    [37.7, -122.13, 40, 120, 180], [37.55, -122.0, 38, 130, 200], [37.35, -121.9, -31, 120, 190],
    [37.33, -122.03, 0, 130, 200], [37.42, -122.13, 38, 120, 190], [37.56, -122.32, 40, 110, 180],
    [37.96, -122.03, 40, 130, 190], [37.7, -121.9, 10, 140, 210], [37.97, -122.53, 20, 120, 180],
    [38.11, -122.24, 0, 100, 170], [38.0, -121.83, 5, 130, 190],
  ];

  // ---- where things are --------------------------------------------------
  const BAY = window.BAY;
  const HERE = [37.868, -122.239];
  const [KX, KY] = [111320 * Math.cos(HERE[0] * RAD), 110990];
  const at = (lat, lon) => [(lon - HERE[1]) * KX, (lat - HERE[0]) * KY];
  const WEST = BAY.west * RAD;
  const [WX, WY] = [Math.sin(WEST), Math.cos(WEST)]; // ahead, as you sit
  const TAU = Math.PI * 2;
  const smooth = (t) => t * t * (3 - 2 * t);
  const part = (x, a, b) => smooth(clamp((x - a) / (b - a), 0, 1));

  // A spot so far to the right and ahead of where you sit, as [east, north].
  const spot = (right, ahead) => [right * WY + ahead * WX, ahead * WY - right * WX];

  // The pictures in data/bay.js wrap around you: across is the direction, finer in the west,
  // and down is the distance. `around` says which direction, and `back` is the way back.
  const around = (u) => WEST + TAU * (u - 0.5) - 0.5 * Math.sin(TAU * (u - 0.5));
  const BACK = 2048;
  const back = Float32Array.from({ length: BACK + 1 }, (_, i) => {
    const a = (i / BACK - 0.5) * TAU;
    let w = a;
    for (let n = 0; n < 8; n++) w -= (w - 0.5 * Math.sin(w) - a) / (1 - 0.5 * Math.cos(w));
    return w / TAU + 0.5;
  });
  const RANGE = Math.log(BAY.far / BAY.near);
  const down = (r) => Math.log(r / BAY.near) / RANGE;
  // Where in the pictures that spot is, and how far away. It is often asked for twice in a row.
  const found = { x: 0, y: 0, r: 0, u: 0, v: 0 };
  function find(x, y) {
    if (x === found.x && y === found.y) return found;
    let a = (Math.atan2(x, y) - WEST) / TAU + 0.5;
    a = (a - Math.floor(a)) * BACK;
    const i = Math.min(BACK - 1, a | 0);
    [found.x, found.y, found.r] = [x, y, Math.sqrt(x * x + y * y)];
    found.u = back[i] + (back[i + 1] - back[i]) * (a - i);
    found.v = down(found.r);
    return found;
  }

  // Look up a picture there, blending the four pixels around it.
  function peek({ data, w, h }, u, v) {
    const x = u * w - 0.5 + w;
    const y = (v < 0 ? 0 : v > 1 ? 1 : v) * (h - 1);
    const i = x | 0;
    const j = Math.min(h - 2, y | 0);
    const fx = x - i;
    const fy = y - j;
    const a = j * w + (i % w);
    const b = j * w + ((i + 1) % w);
    const low = data[a] + (data[b] - data[a]) * fx;
    return low + (data[a + w] + (data[b + w] - data[a + w]) * fx - low) * fy;
  }

  let ground, water, towns; // the pictures

  // ---- the hillside ------------------------------------------------------
  // The fire trail runs along it below you, and around the next spur: right, ahead, up.
  const TRAIL = [
    [-110, -46, -12], [-80, -24, -10.5], [-52, -8, -8.8], [-28, 3, -7], [-14, 7.4, -6.1],
    [-4, 10, -5.7], [4, 12, -5.7], [11, 14.8, -5.9], [19, 20, -6.4], [28, 29, -7.3],
    [39, 42, -8.4], [52, 52, -9.6], [68, 56, -11], [86, 51, -12.4], [108, 39, -14],
  ];
  const WIDE = 1.9; // half of it, in metres

  // A smooth line through some points, as so many points.
  function curve(points, each) {
    const line = [];
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b, c, d] = [-1, 0, 1, 2].map((n) =>
        points[clamp(i + n, 0, points.length - 1)]
      );
      for (let k = 0; k < each; k++) {
        const t = k / each;
        line.push(b.map((_, n) =>
          b[n] + 0.5 * t * (c[n] - a[n] + t * (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n] +
            t * (3 * (b[n] - c[n]) + d[n] - a[n])))
        ));
      }
    }
    line.push(points.at(-1));
    return line;
  }
  // Every stretch of it: where it starts, how far it goes, and one over its length squared.
  const trail = curve(TRAIL, 4).map(([r, a, z]) => [...spot(r, a), z]).map((a, i, all) => {
    const b = all[i + 1] || a;
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    return { x: a[0], y: a[1], z: a[2], dx, dy, dz, short: 1 / (dx * dx + dy * dy) };
  }).slice(0, -1);

  // Soft random lumps, about -1 to 1.
  const dice = Float32Array.from({ length: 1024 }, random(5));
  const lump = (i, j) => dice[(i * 73 + j * 179) & 1023] * 2 - 1;
  function lumps(x, y) {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [smooth(x - i), smooth(y - j)];
    const low = lerp(lump(i, j), lump(i + 1, j), u);
    return lerp(low, lerp(lump(i, j + 1), lump(i + 1, j + 1), u), v);
  }

  // How high the hillside is there, and how far from the middle of the trail that is, where
  // below 0 is uphill.
  const here = { z: 0, trail: 0 };
  function hillside(x, y) {
    let best = 1e9;
    for (const s of trail) {
      const [px, py] = [x - s.x, y - s.y];
      let t = (px * s.dx + py * s.dy) * s.short;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const [qx, qy] = [px - s.dx * t, py - s.dy * t];
      const far = qx * qx + qy * qy;
      if (far >= best) continue;
      best = far;
      here.z = s.z + s.dz * t;
      here.trail = s.dx * py - s.dy * px > 0 ? 1 : -1;
    }
    const far = Math.sqrt(best);
    const off = Math.max(0, far - WIDE);
    here.trail *= far;
    const wild = part(off, 0.3, 4);
    if (here.trail < 0) here.z += 1.2 * part(off, 0, 1) + 0.4 * Math.max(0, off - 0.9);
    else here.z += 0.2 * part(off, 0, 0.5) - 0.95 * Math.max(0, off - 0.6) - 0.004 * off * off;
    // Where you sit it is flat.
    here.z = lerp(0, here.z, part(Math.hypot(x, y), 1.7, 4.4));
    here.z += wild * 0.1 * lumps(x / 1.7, y / 1.7);
    here.z += wild * 0.45 * lumps(x / 9 + 7, y / 9) * part(off, 4, 20);
    return here;
  }

  // How high the ground is anywhere.
  const CLOSE = [45, 260]; // from where to where the made up hillside turns into the real one
  function land(x, y) {
    const { r, u, v } = find(x, y);
    const far = r < CLOSE[0] ? 0 : peek(ground, u, v);
    if (r > CLOSE[1]) return far;
    return lerp(hillside(x, y).z, far, part(r, ...CLOSE));
  }
  const wet = (x, y) => peek(water, find(x, y).u, find(x, y).v) > 0.5;
  const town = (x, y) => peek(towns, find(x, y).u, find(x, y).v);
  const SEA = (r = 0) => -UP * (BAY.up + (r * r) / 12742000);

  // ---- shaders -----------------------------------------------------------
  const AROUND = `
    uniform vec3 uEye, uMoon, uAir;
    uniform float uHaze;
    // What the air adds to something that far away.
    vec3 aired(vec3 c, vec3 at) {
      float far = distance(at, uEye);
      return mix(uAir, c, exp(-far / uHaze));
    }
    float hash(vec2 p) {
      p = fract(p * vec2(0.1031, 0.1030));
      p += dot(p, p.yx + 33.33);
      return fract((p.x + p.y) * p.x * 43.0);
    }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                 mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
  `;

  const landShader = F.program(AROUND + `
    in vec3 aAt;
    in vec2 aMap;
    in vec3 aNormal;
    in vec2 aKind; // metres from the trail, and how much of a town it is
    out vec3 vAt, vNormal;
    out vec2 vMap, vKind;
    void main() {
      vAt = aAt; vNormal = aNormal; vMap = aMap; vKind = aKind;
      gl_Position = place(aAt - uEye);
    }`, AROUND + `
    uniform sampler2D uWater;
    uniform float uNow, uHigh; // uHigh is 1 from space
    in vec3 vAt, vNormal;
    in vec2 vMap, vKind;
    out vec4 color;
    void main() {
      float r = length(vAt.xy);
      float lit = max(dot(normalize(vNormal), uMoon), 0.0);
      vec3 c;
      if (texture(uWater, vMap).r > 0.5 || r > 100000.0) {
        // The bay is a dark mirror: it shows the sky, the more so the flatter you look at it.
        vec3 to = normalize(vAt - uEye);
        float flat_ = pow(1.0 - clamp(-to.z, 0.0, 1.0), 6.0);
        c = mix(vec3(0.018, 0.032, 0.075), vec3(0.085, 0.115, 0.225), flat_);
        c += 0.02 * (noise(vec2(vMap.x * 240.0, vMap.y * 420.0)) - 0.5) * flat_;
        // The Moon glitters wherever a wave could be steep enough to show it to you. From high
        // up that is a soft shine.
        vec3 wave = normalize(uMoon - to);
        float steep = (1.0 - wave.z * wave.z) / (wave.z * wave.z);
        float calm = smoothstep(200.0, 3000.0, uEye.z);
        vec2 dot_ = floor(gl_FragCoord.xy * vec2(0.5, 1.0));
        float when = fract(uNow * 0.32 + hash(dot_ + 0.5));
        float glint = max(0.0, 1.0 - abs(when - 0.5) / 0.17) * (0.4 + 0.6 * hash(dot_ * 1.7));
        c += vec3(0.62, 0.72, 0.95) * exp(-steep / 0.042) * step(0.0, uMoon.z) * (1.0 - uHigh)
          * mix(0.07 + 0.95 * glint, 0.11, calm);
      } else {
        c = mix(vec3(0.012, 0.018, 0.034), vec3(0.075, 0.1, 0.165), lit * lit);
        c += vec3(0.042, 0.032, 0.036) * vKind.y; // the glow of a town's own light
        if (r < 280.0) {
          // Dry grass, and the pale dust of the trail.
          float fine = noise(vAt.xy * 9.0) * 0.6 + noise(vAt.xy * 31.0) * 0.4;
          float patches = noise(vAt.xy * 0.8 + 3.0);
          vec3 grass = mix(vec3(0.04, 0.048, 0.075), vec3(0.17, 0.17, 0.195),
            (0.12 + lit) * (0.35 + 0.9 * fine));
          grass *= 0.62 + 0.6 * patches;
          float d = vKind.x + (noise(vAt.xy * 1.3) - 0.5) * 0.35 + (fine - 0.5) * 0.4;
          float ruts = smoothstep(0.42, 0.1, abs(abs(vKind.x) - 0.85));
          vec3 dust = vec3(0.35, 0.34, 0.385) * (0.4 + 0.7 * lit);
          dust *= 0.86 + 0.28 * fine - 0.3 * ruts;
          float onIt = 1.0 - smoothstep(${WIDE - 0.05}, ${WIDE + 0.25}, abs(d));
          float bank = smoothstep(-3.4, -2.6, d) * step(d, 0.0); // where it is cut into the hill
          grass = mix(grass, dust * 0.72, bank * (0.4 + 0.6 * patches));
          c = mix(mix(grass, dust, onIt), c, smoothstep(120.0, 270.0, r));
        }
      }
      color = vec4(aired(c, vAt), 1.0);
    }`);

  // The glow of all those towns in the air above the horizon.
  const airShader = F.program(F.EVERYWHERE, AROUND + `
    uniform float uDip, uHigh; // how far below level the horizon is, and 1 from space
    out vec4 color;
    void main() {
      vec3 to = ray();
      float up = asin(clamp(to.z, -1.0, 1.0)) * 57.3 + uDip;
      // It is brightest over San Francisco and Oakland, in the south-west.
      float side = 0.6 + 0.4 * dot(normalize(to.xy + 1e-5), normalize(vec2(-0.86, -0.5)));
      float low = exp(-max(up + 1.0, 0.0) / 2.2), wide = exp(-max(up + 1.0, 0.0) / 5.0);
      vec3 c = vec3(0.16, 0.085, 0.045) * low * side + vec3(0.035, 0.045, 0.085) * wide;
      // From high up, the air is a thin blue line around the Earth.
      c = mix(c, vec3(0.16, 0.30, 0.62) * exp(-max(up, 0.0) / 1.1), uHigh);
      color = vec4(c * step(-1.5, up), 0.0);
    }`);

  // Every lamp is one art pixel.
  const lampShader = F.program(AROUND + `
    in vec3 aAt;
    in vec4 aInk;
    // How wide it is, in art pixels, when it blinks, and how many metres it has around it,
    // where below 0 is along a road.
    in vec3 aLook;
    uniform float uNow, uReach, uPixel;
    out vec3 vInk;
    void main() {
      vec3 to = aAt - uEye;
      gl_Position = place(to);
      gl_PointSize = aLook.x;
      float far = length(to);
      float dim = pow(uReach / max(far, uReach), 0.4) * exp(-far / uHaze * 0.8);
      // Where many of them end up in one pixel, only some are drawn, or it would all run
      // together into one bright patch.
      float wide = far * uPixel, high = wide / clamp(-to.z / far + 0.03, 0.05, 1.0);
      float many = aLook.z < 0.0 ? wide / -aLook.z : wide * high / (aLook.z * aLook.z) * 1.6;
      float share = 0.8 / max(many, 0.8);
      dim *= 1.0 - smoothstep(share, share * 1.3, hash(aAt.xy * 0.713));
      if (dim < 0.01) gl_Position = vec4(9.0, 9.0, 9.0, 1.0);
      float on = aLook.y > 0.0 ? step(fract(uNow * 0.4 + aLook.y), 0.3) : 1.0;
      // A few of them twinkle, as if a branch moved in front of them.
      float which = hash(aAt.yx * 1.37);
      float quick = 1.0 + 60.0 * (which - 0.965);
      if (which > 0.965) on *= 0.68 + 0.32 * sin(uNow * quick + which * 9e3);
      vInk = aInk.rgb * aInk.a * 1.6 * dim * on;
    }`, `
    in vec3 vInk;
    out vec4 color;
    void main() { color = vec4(vInk, 0.0); }`);

  // Lights on their way from one place to another, again and again: cars, and a plane.
  const carShader = F.program(AROUND + `
    in vec3 aFrom, aTo;
    in vec4 aInk;
    in vec3 aLook; // seconds that takes, where it is at first, and how often it flashes
    uniform float uNow;
    out vec3 vInk;
    void main() {
      float t = fract(uNow / aLook.x + aLook.y);
      vec3 to = mix(aFrom, aTo, t) - uEye;
      gl_Position = place(to);
      gl_PointSize = 1.0;
      float on = aLook.z > 0.0 ? step(fract(uNow * aLook.z), 0.12) : 1.0;
      vInk = aInk.rgb * aInk.a * on * exp(-length(to) / uHaze * 0.8);
      vInk *= smoothstep(0.0, 0.06, t) * smoothstep(1.0, 0.94, t);
    }`, `
    in vec3 vInk;
    out vec4 color;
    void main() { color = vec4(vInk, 0.0); }`);

  // Lines as wide as they are, but never thinner than an art pixel: blades of grass, branches,
  // cables and masts.
  const lineShader = F.program(AROUND + `
    in vec3 aAt, aAlong;
    in vec4 aInk;
    in vec2 aWide; // half its width in metres, below 0 on the other side, and its sway
    uniform float uNow;
    out vec4 vInk;
    out vec3 vAt;
    void main() {
      vec3 at = aAt;
      float wind = sin(uNow * 1.1 + at.x * 0.35 + at.y * 0.2);
      wind += 0.45 * sin(uNow * 2.6 + at.x * 1.7);
      at.xy += vec2(0.8, -0.6) * wind * aWide.y;
      vec3 to = at - uEye;
      float far = length(to);
      vec4 a = place(to), b = place(to + aAlong * far * 0.01);
      vec2 way = (b.xy - a.xy) * uSize;
      way = length(way) < 1e-6 ? vec2(0, 1) : normalize(way);
      float ahead = (uTurn * to).z / far;
      float wide = max(abs(aWide.x) * uLens.x / far * 2.0 / (1.0 + max(ahead, -0.5)), 0.5);
      a.xy += vec2(-way.y, way.x) * wide * sign(aWide.x) * 2.0 / uSize * step(abs(a.x), 8.0);
      gl_Position = a;
      vInk = aInk;
      vAt = at;
    }`, AROUND + `
    in vec4 vInk;
    in vec3 vAt;
    out vec4 color;
    void main() { color = vec4(aired(vInk.rgb * vInk.a, vAt), 1.0); }`);

  // Leaves are small squares that get bigger as you come near.
  const leafShader = F.program(AROUND + `
    in vec3 aAt, aOut;
    in vec2 aLook; // metres wide, and how light it is
    uniform float uNow;
    out vec3 vInk;
    void main() {
      vec3 at = aAt;
      at.xy += vec2(0.8, -0.6) * 0.03 * sin(uNow * 1.3 + at.x * 0.6 + at.z * 0.9);
      vec3 to = at - uEye;
      float far = length(to);
      gl_Position = place(to);
      gl_PointSize = clamp(floor(aLook.x * uLens.x / far + 0.5), 1.0, 6.0);
      float lit = max(dot(normalize(aOut * 2.0 - 1.0), uMoon), 0.0);
      vec3 c = mix(vec3(0.010, 0.016, 0.030), vec3(0.115, 0.15, 0.225), lit * aLook.y);
      vInk = aired(c, at);
    }`, `
    in vec3 vInk;
    out vec4 color;
    void main() { color = vec4(vInk, 1.0); }`);

  // Houses: dark, with some of their windows lit.
  const houseShader = F.program(AROUND + `
    in vec3 aAt;
    in vec4 aWall; // metres across and up, how light that side is, and which house it is
    out vec3 vAt;
    out vec4 vWall;
    void main() {
      vAt = aAt; vWall = aWall;
      gl_Position = place(aAt - uEye);
    }`, AROUND + `
    in vec3 vAt;
    in vec4 vWall;
    uniform float uPixel; // of an art pixel, in radians
    out vec4 color;
    void main() {
      float far = distance(vAt, uEye);
      // Windows are an art pixel or more, and up close there is a wall in between.
      float pixel = far * uPixel;
      vec2 spot = vWall.xy / max(pixel < 26.0 ? pixel * 2.0 : pixel, 12.0);
      float glass = pixel < 26.0 ? step(fract(spot.x), 0.55) * step(fract(spot.y), 0.55) : 1.0;
      float busy = fract(vWall.w * 7.31);
      float on = step(hash(floor(spot) + vWall.w * 91.7), 0.42 + 0.3 * busy);
      on *= glass * step(0.0, vWall.y);
      float cold = step(0.55, fract(vWall.w * 3.7));
      vec3 ink = mix(vec3(1.0, 0.76, 0.46), vec3(0.84, 0.91, 1.0), cold);
      vec3 c = mix(vec3(0.028, 0.036, 0.07), vec3(0.06, 0.075, 0.13), vWall.z);
      c += ink * on * (0.22 + 0.6 * hash(floor(spot) * 1.7 + 3.0));
      color = vec4(aired(c, vAt), 1.0);
    }`);

  // The Campanile: floodlit granite, arches with the bells behind them, and a pointed top.
  const bellShader = F.program(AROUND + `
    in vec3 aAt;
    in vec4 aWall; // across from -1 to 1, up from 0 to 1, how light that side is, which part
    out vec3 vAt;
    out vec4 vWall;
    void main() {
      vAt = aAt; vWall = aWall;
      gl_Position = place(aAt - uEye);
    }`, AROUND + `
    in vec3 vAt;
    in vec4 vWall;
    out vec4 color;
    void main() {
      float side = abs(vWall.x), up = vWall.y;
      vec3 stone = vec3(1.0, 0.93, 0.77) * vWall.z;
      vec3 c = stone;
      if (vWall.w < 0.5) { // the shaft, lit from below
        c *= mix(0.95, 0.56, smoothstep(0.0, 0.8, up)) -
          0.14 * step(0.3, side) * step(side, 0.62);
      } else if (vWall.w < 1.5) { // the arches
        float open = step(0.12, up) * step(up, 0.86) * step(0.22, fract(vWall.x * 1.5 + 0.61));
        c = mix(c * 0.8, vec3(1.0, 0.72, 0.34) * (0.5 + 0.5 * vWall.z), open);
      } else if (vWall.w < 2.5) {
        c *= 0.62;
      } else c = vec3(1.0, 0.86, 0.55);
      color = vec4(aired(c, vAt), 1.0);
    }`);

  // Light on the water: a stripe towards you under every lamp by the shore, broken by ripples.
  const stripeShader = F.program(AROUND + `
    in vec3 aAt; // where the lamp stands, and how far along the stripe this is
    in vec4 aInk;
    in vec2 aLook; // how long, and which one it is
    out vec3 vInk, vAt;
    out vec2 vLook;
    void main() {
      vec3 foot = vec3(aAt.xy, ${(-UP * 356).toFixed(1)});
      float along = aAt.z * aLook.x;
      vec3 at = vec3(mix(foot.xy, uEye.xy, along), foot.z + 6.0);
      float far = distance(at.xy, uEye.xy), high = uEye.z - at.z;
      gl_Position = place(at - uEye);
      gl_Position.x += (floor(aLook.y * 3.0) - 1.0) * 2.0 / uSize.x;
      vInk = aInk.rgb * aInk.a * pow(1.0 - aAt.z, 1.4) * exp(-far / uHaze * 0.8);
      vInk *= 1.0 - smoothstep(0.12, 0.6, high / max(far, 1.0));
      vAt = at;
      vLook = aLook;
    }`, AROUND + `
    uniform sampler2D uWater;
    uniform float uNow;
    in vec3 vInk, vAt;
    in vec2 vLook;
    out vec4 color;
    void main() {
      // Which bit of data/bay.js this is, as js/flight/hills.js works it out.
      float a = mod(atan(vAt.x, vAt.y) - ${WEST.toFixed(6)} + 9.42477796, 6.28318531) - 3.14159265;
      float w = a;
      for (int i = 0; i < 4; i++) w -= (w - 0.5 * sin(w) - a) / (1.0 - 0.5 * cos(w));
      float down = log(length(vAt.xy) / ${BAY.near}.0) / ${RANGE.toFixed(6)};
      vec2 map = vec2(w / 6.28318531 + 0.5, down);
      if (texture(uWater, map).r < 0.5) discard;
      float row = floor(gl_FragCoord.y);
      float beat = floor(uNow * 2.2 + hash(vec2(row, vLook.y * 37.0)) * 4.0);
      float wave = hash(vec2(row * 1.7 + vLook.y * 91.0, beat));
      color = vec4(vInk * smoothstep(0.25, 0.8, wave), 0.0);
    }`);

  // ---- collecting numbers for them ---------------------------------------
  // F.mesh wants long arrays. A pile keeps what every point needs together, in arrays that
  // get twice as long whenever they are full.
  function pile(program, sizes) {
    const names = Object.keys(sizes);
    let room = 4096;
    const data = names.map((name) => new Float32Array(room * sizes[name]));
    const index = [];
    const self = {
      index,
      count: 0,
      // One array of numbers for every name in sizes, in that order.
      add(...values) {
        if (self.count === room) {
          room *= 2;
          for (let i = 0; i < data.length; i++) {
            const old = data[i];
            data[i] = new Float32Array(old.length * 2);
            data[i].set(old);
          }
        }
        for (let i = 0; i < data.length; i++) {
          const v = values[i];
          const to = data[i];
          for (let k = 0, o = self.count * v.length; k < v.length; k++) to[o + k] = v[k];
        }
        return self.count++;
      },
      mesh() {
        const out = {};
        names.forEach((name, i) => {
          out[name] = { data: data[i].subarray(0, self.count * sizes[name]), size: sizes[name] };
        });
        return F.mesh(program, out, index.length ? Uint32Array.from(index) : undefined);
      },
    };
    return self;
  }

  let lamps, lines, leaves, houses, bells, stripes, cars; // piles
  const things = {}; // and the meshes they become

  // One lamp. `size` is in art pixels. For `room` see lampShader.
  function lamp(x, y, z, ink, strength, { size = 1, blink = 0, room = 1e4 } = {}) {
    lamps.add([x, y, z], [...ink, strength], [size, blink, room]);
  }
  // Its light on the water in front of it.
  function stripe(x, y, ink, strength, long, dice) {
    const which = dice();
    const STEPS = 8;
    for (let i = 0; i < STEPS; i++) {
      for (const k of [i, i + 1]) stripes.add([x, y, k / STEPS], [...ink, strength], [long, which]);
    }
  }
  // A line through some points. wide and ink are for each point, by number from 0 to 1.
  function line(points, wide, ink, sway = () => 0) {
    const n = points.length;
    for (let i = 0; i < n; i++) {
      const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(n - 1, i + 1)]];
      const along = Sky.unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const t = i / (n - 1);
      const w = Math.max(1e-4, wide(t));
      const c = ink(t);
      const first = lines.add(points[i], along, [c[0], c[1], c[2], 1], [w, sway(t)]);
      lines.add(points[i], along, [c[0], c[1], c[2], 1], [-w, sway(t)]);
      if (i) lines.index.push(first - 2, first - 1, first, first, first - 1, first + 1);
    }
  }

  // ---- the land ----------------------------------------------------------
  const SIDES = 512; // corners in every ring around you

  function* makeLand() {
    const rings = [];
    for (let r = 0.3; r < BAY.near * 0.98; r *= 1.055) rings.push(r);
    for (let i = 0; i < ground.h; i++) {
      rings.push(BAY.near * Math.exp((RANGE * i) / (ground.h - 1)));
    }
    for (let r = BAY.far * 1.3; r < 9e5; r *= 1.4) rings.push(r); // only sea and mist
    const wide = SIDES + 1;
    const n = rings.length * wide;
    const [aAt, aNormal] = [new Float32Array(n * 3), new Float32Array(n * 3)];
    const [aMap, aKind] = [new Float32Array(n * 2), new Float32Array(n * 2)];
    const turns = Array.from({ length: wide }, (_, j) => {
      const a = around(j / SIDES);
      return [Math.sin(a), Math.cos(a)];
    });
    for (let i = 0, k = 0; i < rings.length; i++) {
      const r = rings[i];
      const v = down(r);
      for (let j = 0; j < wide; j++, k++) {
        const [x, y] = [turns[j][0] * r, turns[j][1] * r];
        let z = v < 0 ? 0 : v > 1 ? SEA(r) : peek(ground, j / SIDES, v);
        let off = 99;
        if (r < CLOSE[1]) {
          hillside(x, y);
          z = lerp(here.z, z, part(r, ...CLOSE));
          off = here.trail;
        }
        aAt[k * 3] = x;
        aAt[k * 3 + 1] = y;
        aAt[k * 3 + 2] = z;
        aMap[k * 2] = j / SIDES;
        aMap[k * 2 + 1] = (Math.min(v, 1) * (water.h - 1) + 0.5) / water.h;
        aKind[k * 2] = off;
        aKind[k * 2 + 1] = v > 0 && v <= 1 ? Math.min(1.5, peek(towns, j / SIDES, v)) : 0;
      }
      if (i % 6 === 0) yield;
    }
    for (let i = 0, k = 0; i < rings.length; i++) {
      for (let j = 0; j < wide; j++, k++) {
        // The corners before and behind it, and on both sides.
        const [a, b] = [3 * (i ? k - wide : k), 3 * (i < rings.length - 1 ? k + wide : k)];
        const [c, d] = [3 * (j ? k - 1 : k + SIDES - 1), 3 * (j < SIDES ? k + 1 : k - SIDES + 1)];
        const [px, py, pz] = [aAt[b] - aAt[a], aAt[b + 1] - aAt[a + 1], aAt[b + 2] - aAt[a + 2]];
        const [qx, qy, qz] = [aAt[d] - aAt[c], aAt[d + 1] - aAt[c + 1], aAt[d + 2] - aAt[c + 2]];
        const [x, y, z] = [qy * pz - qz * py, qz * px - qx * pz, qx * py - qy * px];
        const l = Math.sqrt(x * x + y * y + z * z) || 1;
        aNormal[k * 3] = x / l;
        aNormal[k * 3 + 1] = y / l;
        aNormal[k * 3 + 2] = z / l;
      }
      if (i % 6 === 0) yield;
    }
    const index = new Uint32Array((rings.length - 1) * SIDES * 6);
    for (let i = 0, o = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < SIDES; j++) {
        const a = i * wide + j;
        for (const c of [a, a + wide, a + 1, a + 1, a + wide, a + wide + 1]) index[o++] = c;
      }
    }
    yield;
    things.land = F.mesh(landShader, {
      aAt: { data: aAt, size: 3 }, aNormal: { data: aNormal, size: 3 },
      aMap: { data: aMap, size: 2 }, aKind: { data: aKind, size: 2 },
    }, index);
  }

  // ---- the lights of the towns -------------------------------------------
  const inkOf = (dice) => {
    let left = dice();
    for (const [ink, share] of LAMP_INKS) if ((left -= share) < 0) return ink;
    return LAMP_INKS[0][0];
  };
  // Most are dim and a few are bright.
  const bright = (dice) => 0.22 + 0.9 * dice() ** 4;

  const extras = []; // what F.hills.add() was given
  const taken = (x, y, by) => extras.some((e) => e.taken(x, y, by));

  function* lightTowns() {
    const dice = random(11);
    const all = STREETS.map(([lat, lon, turn, a, b]) => {
      return { c: at(lat, lon), turn: turn * RAD, a, b };
    });
    // Whether that spot is closer to the middle of these streets than to any others, more or
    // less: the border between them is not a straight line.
    const mine = (s, x0, y0) => {
      const x = x0 + 700 * lumps(x0 / 900, y0 / 900);
      const y = y0 + 700 * lumps(y0 / 900, x0 / 900);
      const far = (x - s.c[0]) ** 2 + (y - s.c[1]) ** 2;
      for (const { c } of all) if ((x - c[0]) ** 2 + (y - c[1]) ** 2 < far) return false;
      return true;
    };
    let work = 0;
    for (const s of all) {
      const away = Math.hypot(...s.c);
      const [keep, step, wider, size] =
        away < 10500 ? [LAMPS.near, 38, 1, 7000]
        : away < 14000 || (s.c[0] < -9500 && away < 27000) ? [LAMPS.city, 52, 1, 7000]
        : [LAMPS.far, 120, 5, 15000];
      const room = { room: 63 * Math.sqrt(wider * (step / 45)) };
      const [cos, sin] = [Math.cos(s.turn), Math.sin(s.turn)];
      for (const [gap, along] of [[s.a * wider, true], [s.b * wider, false]]) {
        for (let p = -size; p < size; p += gap) {
          for (let q = -size; q < size; q += step) {
            if (p * p + q * q > size * size || dice() > keep) continue;
            const [u, v] = along ? [p, q] : [q, p];
            let [x, y] = [s.c[0] + u * cos + v * sin, s.c[1] - u * sin + v * cos];
            if (++work % 400 === 0) yield;
            const lit = town(x, y);
            if (lit < 0.12 || dice() > lit * 1.1 || x * x + y * y < 250000) continue;
            if (!mine(s, x, y) || wet(x, y) || taken(x, y, "streets")) continue;
            let z = land(x, y);
            // On the hills the streets wind, and there are trees in front of the lamps.
            if (Math.abs(land(x + 60, y) - z) + Math.abs(land(x, y + 60) - z) > 28) {
              if (dice() < 0.45) continue;
              x += (dice() - 0.5) * 110;
              y += (dice() - 0.5) * 110;
              z = land(x, y);
            }
            const more = Math.max(1, lit * 0.8);
            lamp(x, y, z + 18, inkOf(dice), bright(dice) * more * (wider > 1 ? 1.2 : 1), room);
          }
        }
      }
    }
  }

  // The lamps and windows of the houses in between: small, and everywhere.
  function* lightHouses() {
    const dice = random(17);
    for (let i = 0; i < HOUSES; i++) {
      const [a, r] = [(150 + 200 * dice()) * RAD, 900 * (9500 / 900) ** Math.sqrt(dice())];
      const [x, y] = [Math.sin(a) * r, Math.cos(a) * r];
      const lit = town(x, y);
      if (lit > 0.1 && dice() < lit * 1.3 && !wet(x, y) && !taken(x, y, "houses")) {
        lamp(x, y, land(x, y) + 9, inkOf(dice), 0.1 + 0.2 * dice(), { room: 63 });
      }
      if (i % 200 === 0) yield;
    }
  }

  // Every so many metres along a line of [x, y, z].
  function walk(points, step, fn) {
    let left = step / 2;
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1], points[i]];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (; left < long; left += step) {
        const t = left / long;
        const side = [(b[1] - a[1]) / long, (a[0] - b[0]) / long];
        fn(a.map((n, k) => lerp(n, b[k], t)), side);
      }
      left -= long;
    }
  }
  // A road from data/bay.js: steps of ten metres.
  function road(steps) {
    let [x, y] = [0, 0];
    const points = [];
    for (let i = 0; i < steps.length; i += 2) {
      points.push([(x += steps[i] * 10), (y += steps[i + 1] * 10), 0]);
    }
    return curve(points, 6);
  }

  function* lightRoads() {
    const dice = random(23);
    const along = { room: -60 };
    const high = (x, y) => (wet(x, y) ? land(x, y) + UP * 18 : land(x, y) + 14);
    for (const steps of BAY.freeways) {
      walk(road(steps), 46, ([x, y], [sx, sy]) => {
        const near = Math.hypot(x, y) < 26000;
        if (!near && dice() < 0.5) return;
        const z = high(x, y);
        const beside = (off, up, ink, strength) =>
          lamp(x + sx * off, y + sy * off, z + up, ink, strength, along);
        beside(22, 10, [1, 0.8, 0.55], 0.4 + 0.5 * dice());
        // The cars: headlights on one side of the road, tail lights on the other.
        if (dice() < 0.7) beside(9, 0, [1, 0.96, 0.86], 0.25 + 0.5 * dice());
        if (dice() < 0.7) beside(-9, 0, [1, 0.24, 0.16], 0.2 + 0.4 * dice());
      });
      yield;
    }
    for (const steps of BAY.avenues) {
      walk(road(steps), 34, ([x, y], [sx, sy]) => {
        const side = dice() < 0.5 ? 14 : -14;
        if (dice() < 0.12 || wet(x, y)) return;
        const strength = 0.45 + 0.6 * dice();
        lamp(x + sx * side, y + sy * side, land(x, y) + 20, [1, 0.8, 0.52], strength, along);
      });
      yield;
    }
  }

  // Some cars that really drive, and a plane that is on its way north over the bay.
  function makeCars() {
    const dice = random(67);
    for (const steps of BAY.avenues) {
      const line = road(steps);
      for (let i = 0; i + 6 < line.length; i += 6) {
        const [a, b] = [line[i], line[i + 6]];
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (long < 300 || Math.hypot(a[0], a[1]) > 9000) continue;
        const [sx, sy] = [((b[1] - a[1]) / long) * 9, ((a[0] - b[0]) / long) * 9];
        for (const side of [1, -1]) { // coming with white lights, going with red ones
          const ends = [a, b].map(([x, y]) => [x + sx * side, y + sy * side, land(x, y) + 24]);
          if (side < 0) ends.reverse();
          const ink = side > 0 ? [1, 0.97, 0.88, 1.1] : [1, 0.25, 0.16, 1.1];
          cars.add(...ends, ink, [long / (15 + 8 * dice()), dice(), 0]);
        }
      }
    }
    const [from, to] = [[...at(37.7, -122.36), 2100], [...at(38.05, -122.5), 3600]];
    for (const [ink, flash] of [[[1, 0.95, 0.85, 0.55], 0], [[1, 0.3, 0.2, 1.2], 0.9]]) {
      cars.add(from, to, ink, [160, 0.42, flash]);
    }
  }

  // ---- bridges -----------------------------------------------------------
  // From a to b, a share t of the way.
  const between = (a, b, t) => a.map((n, i) => lerp(n, b[i], t));

  // A cable that hangs between two towers, from so high to so high and as low as that in the
  // middle, in real metres. each() gets every point of it.
  function hang(a, b, from, to, low, each) {
    const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 40);
    const points = Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n;
      const [x, y] = between(a, b, t);
      const sag = 4 * t * (1 - t) * (low - (from + to) / 2);
      return [x, y, SEA() + UP * (lerp(from, to, t) + sag)];
    });
    points.forEach((p, i) => each(p, i));
    return points;
  }

  function makeBridges() {
    const dice = random(31);
    const sea = SEA();
    const DECK = 58;
    const deck = (points, low, high, ink, strength, step) => {
      const last = points.length - 1;
      const all = points.map(([lat, lon], i) => [...at(lat, lon), lerp(low, high, i / last)]);
      line(all.map(([x, y, h]) => [x, y, sea + UP * h]), () => 9, () => [0.05, 0.06, 0.1]);
      walk(all, step, ([x, y, h]) => {
        lamp(x, y, sea + UP * (h + 9), ink, strength * (0.7 + 0.5 * dice()), { room: -90 });
        if (dice() < 0.55) stripe(x, y, ink, 0.3 * strength, 0.1 + 0.12 * dice(), dice);
      });
    };

    // The Bay Bridge. The white strings of light are on the cables of its western half.
    const WHITE = [0.88, 0.94, 1];
    deck([[37.8245, -122.315], [37.8215, -122.329], [37.8172, -122.348], [37.8135, -122.359]],
      8, DECK, WHITE, 1, 48);
    const pole = [...at(37.8155, -122.3538)];
    line([[...pole, sea], [...pole, sea + UP * 160]], () => 9, () => [0.62, 0.68, 0.8]);
    lamp(...pole, sea + UP * 164, [1, 0.2, 0.15], 1);
    for (const [end, far] of [[at(37.8168, -122.3493), 40], [at(37.8142, -122.3568), 25]]) {
      hang(pole, end, 156, DECK, (156 + DECK) / 2 - 12, ([x, y, z], i) => {
        if (i) lamp(x, y, z, WHITE, 0.5);
      });
    }

    const [east, west] = [at(37.8078, -122.3672), at(37.7893, -122.3868)];
    line([[...east, sea + UP * DECK], [...west, sea + UP * DECK]], () => 9,
      () => [0.05, 0.06, 0.1]);
    const stands = [0, 0.125, 0.375, 0.5, 0.625, 0.875, 1];
    const tops = [60, 160, 160, 74, 160, 160, 60];
    for (let i = 1; i < stands.length; i++) {
      const [a, b] = [between(east, west, stands[i - 1]), between(east, west, stands[i])];
      const wide = stands[i] - stands[i - 1] > 0.2;
      const low = wide ? 66 : (tops[i - 1] + tops[i]) / 2 - 14;
      hang(a, b, tops[i - 1], tops[i], low, ([x, y, z], k) => {
        lamp(x, y, z, WHITE, 0.85);
        const under = sea + UP * (DECK + 4);
        for (let h = z - 70; h > under; h -= 70) lamp(x, y, h, WHITE, 0.16 + 0.3 * dice());
        if (k % 2) lamp(x, y, under - 6, [1, 0.8, 0.55], 0.6);
        if (k % 2) stripe(x, y, WHITE, 0.45, 0.12 + 0.12 * dice(), dice);
      });
      if (tops[i] > 100) {
        line([[...b, sea], [...b, sea + UP * tops[i]]], () => 12, () => [0.36, 0.41, 0.52]);
        lamp(...b, sea + UP * (tops[i] + 5), [1, 0.2, 0.15], 0.9);
      }
    }

    // The Golden Gate Bridge.
    const [south, north] = [at(37.8141, -122.4777), at(37.8255, -122.4791)];
    const [first, last] = [at(37.8085, -122.476), at(37.8312, -122.48)];
    const AMBER = [1, 0.72, 0.36];
    line([[...first, sea + UP * 72], [...last, sea + UP * 72]], () => 10, () => [0.5, 0.2, 0.12]);
    walk([[...first, 0], [...last, 0]], 72, ([x, y]) => {
      lamp(x, y, sea + UP * 84, AMBER, 0.75 + 0.25 * dice());
      stripe(x, y, AMBER, 0.24, 0.07 + 0.08 * dice(), dice);
    });
    for (const [a, b, from, to, low] of [
      [first, south, 74, 226, 128], [south, north, 226, 226, 82], [north, last, 226, 74, 128],
    ]) {
      line(hang(a, b, from, to, low, () => {}), () => 3, () => [0.42, 0.17, 0.1]);
    }
    for (const tower of [south, north]) {
      line([[...tower, sea], [...tower, sea + UP * 227]], () => 24, (t) =>
        t > 0.25 ? [0.92, 0.36, 0.2] : [0.5, 0.2, 0.12]);
      lamp(...tower, sea + UP * 233, [1, 0.25, 0.18], 1.1);
      stripe(...tower, [1, 0.45, 0.25], 0.5, 0.16, dice);
    }
  }

  // ---- towers ------------------------------------------------------------
  // Four walls and a roof. They can get narrower towards the top.
  function box(pile, x, y, low, high, wide, top, turn, wall) {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const corner = (i, w) => {
      const [a, b] = [[-w, -w], [w, -w], [w, w], [-w, w]][i & 3];
      return [x + a * cos + b * sin, y - a * sin + b * cos];
    };
    for (let i = 0; i < 4; i++) {
      const [a, b] = [corner(i, wide), corner(i + 1, wide)];
      const [c, d] = [corner(i, top), corner(i + 1, top)];
      const out = Sky.unit([b[1] - a[1], a[0] - b[0], 0]);
      const first = pile.count;
      pile.add([...a, low], wall(-1, 0, out, i));
      pile.add([...b, low], wall(1, 0, out, i));
      pile.add([...c, high], wall(-1, 1, out, i));
      pile.add([...d, high], wall(1, 1, out, i));
      pile.index.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
    }
    const first = pile.count;
    for (let i = 0; i < 4; i++) pile.add([...corner(i, top), high], wall(0, 1, [0, 0, 1], 4));
    pile.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  function house(x, y, real, wide, turn, dice, top = 1) {
    const low = land(x, y);
    const tall = real * (x < -9500 ? 1.3 : 1); // San Francisco's are far away
    const which = dice();
    const half = wide * 0.75; // a little stout, to be seen
    box(houses, x, y, low - 20, low + UP * tall, half, half * top, turn, (a, up, out, i) => [
      (a + 1) * half + i * 200, i === 4 ? -1 : up * UP * tall, 0.5 - 0.5 * out[0], which,
    ]);
    return low + UP * tall;
  }

  function makeTowers() {
    const dice = random(41);
    BAY.towers.forEach(([x, y, tall, wide], i) => {
      if (taken(x, y, "towers")) return;
      const turn = i < 32 ? -9 * RAD : i < 43 ? 27 * RAD : -9.5 * RAD;
      const pointed = i === 1; // the Transamerica Pyramid
      const narrow = pointed ? 0.03 : i ? 0.94 : 0.84;
      const top = house(x, y, tall, pointed ? wide * 1.25 : wide, turn, dice, narrow);
      if (tall > 170 || i === 36) lamp(x, y, top + 8, [1, 0.22, 0.16], 0.85);
      if (pointed) lamp(x, y, top, [1, 0.97, 0.9], 1.3);
      if (i === 0) { // the lights in the crown of Salesforce Tower
        for (const k of [-1, 0, 1]) {
          lamp(x + 60 + k * 26 * WY, y - k * 26 * WX, top - 20, [0.66, 0.84, 1], 1.1);
          lamp(x + 60 + k * 26 * WY, y - k * 26 * WX, top - 62, [0.66, 0.84, 1], 0.9);
        }
      }
    });
    // And the ones nobody knows by name.
    const spread = () => dice() + dice() + dice() - 1.5;
    for (let i = 0; i < 90; i++) {
      const [x, y] = at(37.7905 + spread() * 0.0095, -122.4 + spread() * 0.0125);
      const turn = dice() < 0.5 ? -0.16 : 0.78;
      if (!wet(x, y)) house(x, y, 35 + 85 * dice() ** 1.6, 30 + 16 * dice(), turn, dice);
    }
    for (let i = 0; i < 26; i++) {
      const [x, y] = at(37.8065 + spread() * 0.0075, -122.2695 + spread() * 0.0075);
      if (!wet(x, y)) house(x, y, 25 + 50 * dice(), 32, 27 * RAD, dice);
    }
    // San Francisco in the water.
    for (let i = 0; i < 130; i++) {
      const t = dice();
      const [x, y] = between(at(37.807, -122.408), at(37.785, -122.3865), t);
      stripe(x, y, inkOf(dice), 0.4 + 0.5 * dice(), 0.15 + 0.3 * dice(), dice);
    }

    // Sutro Tower: three legs, narrow at the waist, red lights all the way up.
    const [sx, sy] = at(37.7552, -122.4528);
    const low = land(sx, sy) - 20;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.5;
      const leg = [[0, 125], [0.3, 75], [0.55, 45], [0.78, 80], [1, 80]].map(([t, w]) =>
        [sx + Math.sin(a) * w, sy + Math.cos(a) * w, low + UP * 298 * t]);
      line(leg, () => 5, (t) => [0.5 + 0.2 * t, 0.2, 0.2]);
      for (const k of [2, 3, 4]) lamp(...leg[k], [1, 0.2, 0.15], k === 4 ? 1.2 : 0.7);
    }

    // Oakland's port: cranes with their arms up, under bright lights.
    for (const [a, b, n, turn] of [
      [at(37.8135, -122.3245), at(37.8085, -122.331), 5, 215],
      [at(37.8, -122.3225), at(37.7965, -122.3075), 7, 190],
      [at(37.7958, -122.297), at(37.7947, -122.2805), 6, 190],
    ]) {
      const [tx, ty] = [Math.sin(turn * RAD), Math.cos(turn * RAD)];
      for (let i = 0; i < n; i++) {
        const [x, y] = between(a, b, (i + 0.3 * dice()) / (n - 1));
        const z = SEA() + 4;
        const ink = () => [0.3, 0.34, 0.45];
        const to = (off, up) => [x + tx * off, y + ty * off, z + UP * up];
        for (const off of [-30, 30]) line([to(off, 0), to(off, 48)], () => 4, ink);
        line([to(-55, 48), to(30, 48)], () => 4, ink);
        line([to(0, 48), to(10, 76), to(-55, 48)], () => 2, ink);
        line([to(30, 48), to(58, 112)], () => 3, ink); // the arm
        lamp(...to(30, 52), [1, 0.95, 0.85], 0.9);
        lamp(...to(58, 113), [1, 0.25, 0.2], 0.7);
        if (dice() < 0.7) stripe(x, y, [1, 0.9, 0.72], 0.3, 0.14 * dice() + 0.05, dice);
      }
    }

    // Alcatraz with its lighthouse, and ships at anchor south of the bridge.
    const rock = at(37.8267, -122.423);
    for (let i = 0; i < 7; i++) {
      const [x, y] = [rock[0] + spread() * 260, rock[1] + spread() * 120];
      lamp(x, y, land(x, y) + 12, [1, 0.84, 0.6], 0.5);
    }
    lamp(...rock, land(...rock) + UP * 34, [1, 1, 0.95], 1.6, { blink: 0.37 });
    for (const [lat, lon] of [
      [37.787, -122.352], [37.779, -122.34], [37.772, -122.356], [37.765, -122.336],
      [37.758, -122.35], [37.84, -122.375],
    ]) {
      const [x, y] = at(lat, lon);
      for (const k of [-90, -30, 40, 110]) {
        const mast = k === 110;
        lamp(x + k, y + k * 0.5, SEA() + UP * (mast ? 32 : 14), [1, 0.9, 0.7], mast ? 0.9 : 0.45);
        stripe(x + k, y + k * 0.5, [1, 0.88, 0.66], 0.25, 0.08, dice);
      }
    }
  }

  // Sather Tower, which everybody calls the Campanile, at two and a half times its width too.
  function makeCampanile() {
    const [x, y] = at(37.8721, -122.2578);
    const low = land(x, y) - 6;
    const tall = 94 * UP * 1.12;
    const part = (which, from, to, wide, top = wide) =>
      box(bells, x, y, low + tall * from, low + tall * to, wide, top, -9.5 * RAD, (a, up, out) => [
        a, up, 0.42 + 0.58 * Math.max(0, out[0]), which,
      ]);
    part(0, 0, 0.64, 12.5, 11.6);
    part(2, 0.64, 0.658, 13.4);
    part(1, 0.658, 0.762, 11);
    part(2, 0.762, 0.782, 13);
    part(2, 0.782, 0.955, 8.4, 1.6);
    part(3, 0.955, 0.975, 2);
    line([[x, y, low + tall * 0.975], [x, y, low + tall]], () => 0.4, () => [0.8, 0.72, 0.5]);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { // a small spire on every corner
      const [cos, sin] = [Math.cos(-9.5 * RAD), Math.sin(-9.5 * RAD)];
      const [u, v] = [a * 11.6, b * 11.6];
      const [px, py] = [x + u * cos + v * sin, y - u * sin + v * cos];
      line([[px, py, low + tall * 0.78], [px, py, low + tall * 0.835]], () => 1,
        () => [0.5, 0.47, 0.4]);
    }
    lamp(x, y, low + tall * 0.966, [1, 0.88, 0.6], 1.2);
  }

  // ---- trees and grass ---------------------------------------------------
  // A cloud of leaves around some point, squashed a little.
  function clump(c, wide, many, leaf, dice, light = 1, high = 0.72) {
    for (let i = 0; i < many; i++) {
      const [u, a] = [dice() * 2 - 1, dice() * TAU];
      const s = Math.sqrt(1 - u * u);
      const out = [s * Math.cos(a), s * Math.sin(a), u];
      const r = wide * (0.55 + 0.5 * dice() ** 0.6);
      leaves.add(
        [c[0] + out[0] * r, c[1] + out[1] * r, c[2] + out[2] * r * high],
        out.map((n) => n / 2 + 0.5),
        [leaf * (0.7 + 0.6 * dice()), light * (0.5 + 0.7 * dice())]
      );
    }
  }
  const BARK = [0.03, 0.036, 0.055];

  // A coast live oak: a short crooked trunk that soon splits, and a wide round crown.
  function oak(x, y, tall, dice, many = 1) {
    const z = land(x, y) - 0.2;
    const aside = () => (dice() - 0.5) * 0.12 * tall;
    const fork = [x + aside(), y + aside(), z + tall * 0.24];
    line(curve([[x, y, z], [(x + fork[0]) / 2 + 0.05 * tall, y, z + tall * 0.12], fork], 3),
      (t) => tall * (0.05 - 0.018 * t), () => BARK);
    const limbs = 6;
    const leaf = (0.022 * tall) / Math.sqrt(many);
    for (let i = 0; i < limbs; i++) {
      const a = ((i + dice() * 0.7) / limbs) * TAU;
      const reach = tall * (0.32 + 0.22 * dice());
      const up = tall * (0.42 + 0.3 * dice());
      const [cos, sin] = [Math.cos(a), Math.sin(a)];
      const tip = [fork[0] + cos * reach, fork[1] + sin * reach, z + up];
      const bend = [fork[0] + cos * reach * 0.45, fork[1] + sin * reach * 0.45,
        z + lerp(tall * 0.24, up, 0.7)];
      line(curve([fork, bend, tip], 4), (t) => tall * lerp(0.022, 0.006, t), () => BARK);
      for (let k = 0; k < 4; k++) {
        const off = () => (dice() - 0.5) * tall * 0.3;
        const c = between(bend, tip, 0.35 + 0.75 * dice());
        clump([c[0] + off(), c[1] + off(), c[2] + tall * 0.07 + off() * 0.4],
          tall * (0.12 + 0.07 * dice()), Math.round(230 * many), leaf, dice);
      }
    }
    for (let k = 0; k < 5; k++) {
      const off = () => (dice() - 0.5) * tall * 0.5;
      clump([fork[0] + off(), fork[1] + off(), z + tall * (0.74 + 0.12 * dice())], tall * 0.17,
        Math.round(260 * many), leaf, dice);
    }
  }

  // A eucalyptus: a tall pale trunk, bare for a long way, and ragged tufts that hang.
  function eucalyptus(x, y, tall, dice, many = 1) {
    const z = land(x, y) - 0.3;
    const lean = [(dice() - 0.5) * 0.12 * tall, (dice() - 0.5) * 0.12 * tall];
    const up = (t) => [
      x + lean[0] * t * t + Math.sin(t * 5 + x) * 0.012 * tall,
      y + lean[1] * t * t + Math.cos(t * 4 + y) * 0.012 * tall, z + tall * 0.93 * t,
    ];
    const pale = (t) => [0.115, 0.125, 0.165].map((n) => n * (1 - 0.55 * t));
    line(Array.from({ length: 9 }, (_, i) => up(i / 8)), (t) => tall * (0.016 - 0.012 * t), pale);
    for (let i = 0; i < 15; i++) {
      const t = 0.36 + 0.62 * ((i + dice() * 0.6) / 15);
      const from = up(t - 0.1);
      const a = i * 2.4 + dice();
      const reach = tall * (0.05 + 0.19 * (1 - t) + 0.06 * dice());
      const tip = [from[0] + Math.cos(a) * reach, from[1] + Math.sin(a) * reach,
        z + tall * (t + 0.05)];
      line([from, between(from, tip, 0.5).map((n, k) => (k === 2 ? n + 0.012 * tall : n)), tip],
        () => tall * 0.0025, () => BARK);
      // The leaves hang down from the ends of the branches.
      for (let k = 0; k < 7; k++) {
        const s = 0.45 + 0.65 * dice();
        const c = between(from, tip, s);
        const wide = tall * (0.016 + 0.02 * dice());
        const off = () => (dice() - 0.5) * 0.05 * tall;
        clump([c[0] + off(), c[1] + off(), c[2] + tall * 0.02 * (dice() - 0.2)],
          wide, Math.round(60 * many), 0.0047 * tall, dice, 0.9, 1.5);
      }
    }
  }

  // Trees by direction (degrees), distance and height (metres).
  const TREES = [
    [eucalyptus, 223, 27, 25, 1.5], [eucalyptus, 218.5, 41, 27, 1.2],
    [oak, 191, 26, 7.5, 1.6], [oak, 183, 21, 6.5, 1.8], [oak, 176, 34, 9, 1],
    [oak, 206, 74, 8, 0.6], [oak, 314, 15.5, 6.6, 2.6], [oak, 334, 26, 7.5, 1.6],
    [oak, 346, 40, 8, 1], [oak, 352, 26, 8, 1.2],
    [oak, 317, 88, 8, 0.7], [oak, 325, 80, 9, 0.7], [eucalyptus, 330, 100, 25, 0.8],
    [eucalyptus, 333, 106, 30, 0.8], [eucalyptus, 337, 98, 22, 0.7],
    [oak, 160, 30, 8, 1], [oak, 0, 34, 9, 1], [oak, 20, 26, 8, 1], [oak, 60, 30, 9, 0.8],
    [eucalyptus, 40, 48, 28, 0.7], [oak, 110, 28, 8, 0.8], [oak, 140, 34, 9, 0.8],
  ];

  function* plant() {
    const dice = random(53);
    for (const [kind, turn, far, tall, many] of TREES) {
      kind(Math.sin(turn * RAD) * far, Math.cos(turn * RAD) * far, tall, dice, many);
      yield;
    }
    // Bushes further down the hill, and on the hills to the right.
    for (let i = 0; i < 420; i++) {
      const [a, r] = [(180 + 185 * dice()) * RAD, 130 * (1000 / 130) ** dice()];
      const [x, y] = [Math.sin(a) * r, Math.cos(a) * r];
      const size = 1.7 + 2.2 * dice();
      clump([x, y, land(x, y) + size * 0.4], size, 120, size * 0.16, dice, 0.8);
      if (i % 20 === 0) yield;
    }

    // The grass: thick where you sit, thinner further away, and none on the trail.
    for (let i = 0; i < BLADES; i++) {
      // Some of it right in front of you, where it stands up against the lights.
      const front = i < BLADES / 5;
      const a = front ? WEST + (dice() + dice() - 1) * 1.15 : dice() * TAU;
      const r = front ? 0.9 + 3.2 * dice() ** 0.8 : 0.7 + 17 * dice() ** 1.6;
      const [x, y] = [Math.sin(a) * r, Math.cos(a) * r];
      const { z, trail } = hillside(x, y);
      if (trail > -WIDE - 0.5 && trail < WIDE + 0.15) continue;
      const low = lerp(1, 0.5, part(Math.cos(a - VIEW), 0.94, 0.985)); // not in front of that
      const tall = (0.16 + 0.42 * dice() ** (front ? 1.1 : 1.6)) * (r < 1.5 ? 0.7 : 1) * low;
      const [lx, ly] = [(dice() - 0.35) * 0.7 * tall, (dice() - 0.65) * 0.7 * tall];
      const light = 0.5 + 0.8 * dice();
      const oat = dice() < 0.2 ? 0.0032 : 0; // wild oats, with heavy heads
      const thin = Math.min(1, r / 2.2);
      line(
        [0, 0.3, 0.6, 0.85, 1].map((t) => [
          x + lx * t * t, y + ly * t * t, z - 0.03 + tall * (t - 0.18 * t ** 3),
        ]),
        (t) => thin * (0.0022 * (1 - t) + 0.0005 + (t > 0.7 && t < 1 ? oat : 0)),
        (t) => [light * (0.035 + 0.31 * t * t), light * (0.042 + 0.27 * t * t),
          light * (0.072 + 0.21 * t * t)],
        (t) => 0.035 * t * t * tall * 2
      );
      if (i % 60 === 0) yield;
    }
  }

  // ---- getting it all ready ----------------------------------------------
  // One of the pictures in data/bay.js, as numbers from 0 to 1.
  function* read(url) {
    const image = new Image();
    let state = 0;
    image.src = url;
    image.decode().then(() => (state = 1), () => (state = 2));
    while (!state) yield;
    if (state === 2) throw new Error("data/bay.js has a picture that does not open");
    const c = document.createElement("canvas");
    const [w, h] = [(c.width = image.width), (c.height = image.height)];
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(image, 0, 0);
    yield;
    const data = new Float32Array(w * h);
    const ROWS = 32;
    for (let j = 0; j < h; j += ROWS) {
      const rows = Math.min(ROWS, h - j);
      const rgba = g.getImageData(0, j, w, rows).data;
      for (let i = 0; i < w * rows; i++) data[j * w + i] = rgba[i * 4] / 255;
      yield;
    }
    return { w, h, data };
  }

  F.prepare(function* () {
    ground = yield* read(BAY.ground);
    water = yield* read(BAY.water);
    towns = yield* read(BAY.towns);
    for (let i = 0; i < towns.data.length; i++) towns.data[i] *= 2 * towns.data[i];
    // Heights as they come out of the picture, seen from here, on a round Earth.
    for (let j = 0; j < ground.h; j++) {
      const { data, w, h } = ground;
      const r = BAY.near * Math.exp((RANGE * j) / (h - 1));
      const low = BAY.up + (r * r) / 12742000;
      for (let i = j * w; i < (j + 1) * w; i++) data[i] = UP * (data[i] * data[i] * BAY.top - low);
    }
    yield;
    // The picture knows heights in steps of a few metres only. Close by those would be stairs.
    const NEAR_ROWS = 150;
    for (let pass = 0; pass < 6; pass++) {
      const { data, w } = ground;
      const old = data.slice(0, w * (NEAR_ROWS + 1));
      for (let j = 1; j < NEAR_ROWS; j++) {
        const much = 1 - (j / NEAR_ROWS) ** 2;
        const o = j * w;
        for (let i = 0; i < w; i++) {
          const [a, b] = [i ? i - 1 : w - 1, i < w - 1 ? i + 1 : 0];
          const sum = old[o + a] + old[o + b] + old[o + i - w] + old[o + i + w];
          data[o + i] += (sum / 4 - old[o + i]) * much;
        }
        if (j % 50 === 0) yield;
      }
      yield;
    }
    const bytes = Uint8Array.from(water.data, (n) => n * 255);
    things.water = F.texture(water.w, water.h, bytes, { repeat: true });
    yield;
    yield* makeLand();

    lamps = pile(lampShader, { aAt: 3, aInk: 4, aLook: 3 });
    lines = pile(lineShader, { aAt: 3, aAlong: 3, aInk: 4, aWide: 2 });
    leaves = pile(leafShader, { aAt: 3, aOut: 3, aLook: 2 });
    houses = pile(houseShader, { aAt: 3, aWall: 4 });
    bells = pile(bellShader, { aAt: 3, aWall: 4 });
    stripes = pile(stripeShader, { aAt: 3, aInk: 4, aLook: 2 });
    cars = pile(carShader, { aFrom: 3, aTo: 3, aInk: 4, aLook: 3 });
    yield* lightTowns();
    yield* lightHouses();
    yield* lightRoads();
    makeCars();
    makeBridges();
    yield;
    makeTowers();
    makeCampanile();
    yield;
    const solids = []; // [program, pile]
    const tools = { land, lamp, line, clump, pile, solids };
    for (const extra of extras) yield* extra.make(tools);
    yield* plant();
    things.solids = solids.map(([program, pile]) => [program, pile.mesh()]);
    yield;
    const piles = { lamps, lines, leaves, houses, bells, stripes, cars };
    for (const [name, p] of Object.entries(piles)) {
      things[name] = p.mesh();
      yield;
    }
    lamps = lines = leaves = houses = bells = stripes = cars = null; // they are on the GPU now
  });

  // ---- looking at it -----------------------------------------------------
  const shared = { // what every shader here wants to know
    uTurn: [1, 0, 0, 0, 1, 0, 0, 0, 1], uLens: [0, 0, 0], uEye: [0, 0, 1.7], uMoon: [0, 0, 1],
    uAir: AIR, uHaze: HAZE, uNow: 0, uReach: 3000, uWater: null, uPixel: 0.003,
    uDip: 0, uHigh: 0,
  };

  // What the site sees at home is straight up, with west at the bottom.
  function look(turn, tilt, scale) {
    const [a, b] = [turn * RAD, tilt * RAD];
    const [sa, ca, sb, cb] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b)];
    const R = (shared.uTurn = [ca, -sa, 0, -sa * sb, -ca * sb, cb, sa * cb, ca * cb, sb]);
    const home = F.home().R;
    const out = new Array(9);
    for (let r = 0; r < 9; r += 3) {
      for (let c = 0; c < 3; c++) {
        out[r + c] = R[r] * home[3 + c] + R[r + 1] * home[c] + R[r + 2] * home[6 + c];
      }
    }
    view.R = out;
    view.scale = scale;
    view.cx = view.w / 2;
    view.cy = view.h / 2;
    const moon = Sky.bodies.find((b) => b.name === "Moon").v;
    shared.uMoon = [Sky.dot(moon, home.slice(3, 6)), Sky.dot(moon, home.slice(0, 3)),
      Sky.dot(moon, home.slice(6))];
  }

  // eye      where you are, in metres from where you sit
  // now      seconds, for the wind and the ripples
  // zoom     how much bigger the land is than the lens makes the sky. It is for sinking out
  //          of the picture
  function draw({ eye, now = 0, zoom = 1 }) {
    if (!things.cars) return;
    shared.uEye = eye;
    shared.uNow = now;
    shared.uLens = [view.scale * zoom, view.cx, view.cy];
    shared.uPixel = 1 / (view.scale * zoom);
    shared.uWater = things.water;
    // The air is thinner up there, and there is less of it in between.
    const high = Math.max(0, eye[2] - 100);
    shared.uHaze = HAZE * (1 + high / 9000);
    shared.uReach = 3000 + high * 0.6;

    F.depth(false);
    F.over();
    shared.uDip = Math.atan(2 * Math.sqrt((UP / 12742000) * Math.max(0, eye[2] - SEA()))) / RAD;
    shared.uHigh = part(eye[2], 4000, 40000);
    airShader.use(shared);
    F.screen();
    F.depth(true);
    const show = (program, mesh, mode = gl.TRIANGLES) => {
      program.use(shared);
      mesh.draw(mode);
    };
    show(landShader, things.land);
    show(houseShader, things.houses);
    show(bellShader, things.bells);
    for (const [program, mesh] of things.solids) show(program, mesh);
    gl.depthMask(false);
    F.glow();
    show(stripeShader, things.stripes, gl.LINES);
    show(lampShader, things.lamps, gl.POINTS);
    show(carShader, things.cars, gl.POINTS);
    gl.depthMask(true);
    F.over();
    show(leafShader, things.leaves, gl.POINTS);
    show(lineShader, things.lines);
  }

  const add = (extra) => extras.push(extra);
  F.hills = { look, draw, add, spot, land, part, shared, AROUND }; // for js/flight/telescope.js
})();
