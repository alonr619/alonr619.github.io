// A black hole with a turning disc of glowing dust, a broken moon that is slowly being pulled into
// it, and a small boat that sails on the dust. The light really bends: open() follows a fan of light
// rays past the hole once and keeps them in a table, and the graphics card only has to look up where
// each pixel's ray went. Stars, the moon, the boat and everything that falls are placed with the same
// table, in plain JavaScript, and handed over as a second picture.
//
// The game: a light is caught just outside the hole. Pull back at the boat to throw a piece of ice.
// Thrown past the hole it swings around it and drags the light one orbit higher. After three
// swings the light is free and comes to the boat.
//
// Lengths are in radiuses of the hole. The disc lies flat (z = 0) and turns anticlockwise seen
// from above, so that its left side comes towards us and is brighter.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, hex, bayer, shader } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  // The colours, from dark to light.
  const SKY = [
    "#060305", "#0c0609", "#140a0e", "#1f0f15", "#2e171d", "#432428", "#5c3733", "#7a5144",
  ];
  const DUST = [
    "#15070a", "#290a0c", "#47110e", "#6e1b10", "#982c12", "#c04717", "#de6d24", "#ef9742",
    "#f8bd6e", "#fcdda3", "#fdf3d8", "#e2eeff",
  ];
  const STAR = ["#5c3733", "#7d655a", "#b39c84", "#e9dcc0"];
  const ROCK = ["#0b0608", "#1d0d0f", "#3b1813", "#7a3a20", "#c9803f", "#f7cf93"];
  const ICE = ["#56606e", "#9db0c4", "#e2eeff"];
  const LIGHT = ["#b5713a", "#f5d391", "#fffae6"];
  const DITHER = 0.7; // how much of a step between two colours is dithered. 0 = flat patches

  // Where things are in the picture. `size` is the radius of the shadow as a part of the shorter
  // side, `at` is its middle as a part of the width and the height, `roll` turns the whole
  // picture and `height` is how far we are above the disc (both in degrees). The moon is at
  // `moon`, and its dust comes down on the disc at `lands`. `boat` is where the boat is on the
  // disc. Both are [distance, degrees around the hole from our side].
  const WIDE = {
    size: 0.135, at: [0.62, 0.4], roll: -17, height: 13,
    moon: [0.17, 0.25], moonSize: 0.05, lands: [9, -38], boat: [11, -14],
  };
  const UPRIGHT = {
    size: 0.17, at: [0.56, 0.36], roll: -40, height: 15,
    moon: [0.32, 0.14], moonSize: 0.055, lands: [9, -38], boat: [11, -10],
  };

  const AWAY = 20; // how far we are from the hole
  const DISC = { inner: 2.7, outer: 15 };
  const CLOCK = 3; // how fast the disc turns
  const MEMORY = 44; // seconds until a swirl in the disc has been replaced by a new one
  const COOLING = 6; // seconds in which a flare in the disc fades to a third
  const SKY_SWING = { from: 5.45, to: 6.45, seconds: 420 }; // the milky band passes behind the hole
  const DRIFT = { around: 0.09, up: 0.035, seconds: 73 }; // our own slow swaying, in radians
  const LEAN = { around: 0.5, up: 0.22, drag: 0.004, hover: 0.0011, pull: 4, back: 10 };

  const MOON_AWAY = 13.5; // from the hole
  const THREAD = { grains: 260, paths: 9, takes: 70, spread: 0.05 };

  // A star that passes right behind the hole, in seconds and radians.
  const VISITOR = { every: 58, takes: 26, wide: 0.5 };

  // Falling. What is dropped with a tap comes down on the disc, what is thrown from the boat
  // stays in it.
  const FALLING = { clock: 13, parts: 32, most: 6 };
  const THROW = {
    reach: 20, // how near the boat a press has to be, in art pixels
    pull: [6, 55], // the shortest and the longest pull
    speed: [0.2, 0.265], // for those. Things that fall from the boat's distance never come back above 0.29
    widest: 52, // degrees off the hole, however far to the side one aims
    keen: 42, // the degrees on the screen that give most of that
  };

  // The light: how far from the hole it circles after 0, 1, 2 and 3 swings.
  const ORBITS = [2.2, 3.7, 5.7, 8.2];
  const SINKS = 0.005; // how much of an orbit it loses in a second
  const FREE = 6; // seconds from the last swing until it is at the boat

  // ---- light near the hole -----------------------------------------------
  // A ray that starts here at an angle `a` away from the middle of the hole stays in one plane.
  // Turning around the hole by an angle p, it is 1/u away from it, and u'' = 1.5 u u - u.
  // The table has a column for each a and a row for each p, and holds u. Columns are closest
  // together near the edge of the shadow, where rays go around and a hair makes a difference.
  const COLUMNS = 256;
  const INSIDE = 64; // the columns for rays that fall in
  const ROWS = 144;
  const TURN = TAU * 1.02; // the p of the last row
  const WIDEST = 1.4; // the a of the last column
  const EDGE = Math.asin((1.5 * Math.sqrt(3) * Math.sqrt(1 - 1 / AWAY)) / AWAY); // of the shadow

  function followRays() {
    const u = new Float32Array(COLUMNS * ROWS);
    const angle = new Float32Array(COLUMNS); // a
    const leaves = new Float32Array(COLUMNS); // the p at which a ray is far away again
    const bend = (v) => (1.5 * v - 1) * v;
    const step = TURN / (ROWS - 1) / 2;
    for (let i = 0; i < COLUMNS; i++) {
      const s = i < INSIDE ? 1 - i / (INSIDE - 1) : (i - INSIDE) / (COLUMNS - INSIDE - 1);
      angle[i] = i < INSIDE ? EDGE * (1 - s * s) : EDGE + (WIDEST - EDGE) * s * s;
      let v = 1 / AWAY;
      let dv = (Math.sqrt(1 - v) * v) / Math.tan(Math.max(angle[i], 1e-3));
      leaves[i] = TURN * 1.5;
      for (let j = 0; j < ROWS; j++) {
        u[j * COLUMNS + i] = v;
        for (let half = 0; half < 2; half++) {
          if (v > 1.5 || v < -0.5) break;
          const k1 = bend(v);
          const k2 = bend(v + (dv * step) / 2);
          const k3 = bend(v + (dv * step) / 2 + (k1 * step * step) / 4);
          const k4 = bend(v + dv * step + (k2 * step * step) / 2);
          const next = v + dv * step + ((k1 + k2 + k3) * step * step) / 6;
          if (next <= 0 && v > 0) leaves[i] = (j * 2 + half + v / (v - next)) * step;
          dv += ((k1 + 2 * k2 + 2 * k3 + k4) * step) / 6;
          v = clamp(next, -0.5, 1.6);
        }
      }
    }
    // The other way round: the angle a at which we see something, which takes a search.
    const search = (low, high, value, at) => {
      while (high - low > 1) {
        const mid = (low + high) >> 1;
        if (at(mid) > value) low = mid;
        else high = mid;
      }
      const [v0, v1] = [at(low), at(high)];
      return lerp(angle[low], angle[high], clamp((v0 - value) / (v0 - v1 || 1)));
    };
    let [row, part] = [0, 0];
    const inRow = (i) => u[row + i] * (1 - part) + u[row + COLUMNS + i] * part;
    const leaving = (i) => leaves[i];
    return {
      u, leaves,
      // of something at a distance r, an angle p around the hole from us
      near(r, p) {
        const j = clamp((p / TURN) * (ROWS - 1), 0, ROWS - 1.001);
        row = Math.floor(j) * COLUMNS;
        part = j - Math.floor(j);
        return search(0, COLUMNS - 1, 1 / r, inRow);
      },
      // of a star
      far: (p) => search(INSIDE, COLUMNS - 1, p, leaving),
    };
  }

  // ---- textures of dust and of the sky -------------------------------------
  // Adds soft random hills to `sum` (wide by high): `across` by `down` of them. Left and right fit
  // together.
  function hills(sum, wide, high, across, down, much, rand) {
    const grid = Float32Array.from({ length: across * (down + 1) }, () => (rand() * 2 - 1) * much);
    for (let y = 0; y < high; y++) {
      const gy = (y / high) * down;
      const row = Math.floor(gy);
      const fy = smooth(0, 1, gy - row);
      for (let x = 0; x < wide; x++) {
        const gx = (x / wide) * across;
        const i = Math.floor(gx);
        const f = gx - i;
        const fx = f * f * (3 - 2 * f);
        const j = i + 1 === across ? 0 : i + 1;
        const top = grid[row * across + i] * (1 - fx) + grid[row * across + j] * fx;
        const low = grid[(row + 1) * across + i] * (1 - fx) + grid[(row + 1) * across + j] * fx;
        sum[y * wide + x] += top * (1 - fy) + low * fy;
      }
    }
  }

  const DISC_WIDE = 1024;
  const DISC_HIGH = 128;
  function dustTexture() {
    const rand = random(5);
    const fine = new Float32Array(DISC_WIDE * DISC_HIGH);
    const clumps = new Float32Array(DISC_WIDE * DISC_HIGH);
    for (const [a, d, m] of [[5, 7, 0.5], [13, 15, 0.45], [29, 34, 0.35], [70, 64, 0.22]]) {
      hills(fine, DISC_WIDE, DISC_HIGH, a, d, m, rand);
    }
    for (const [a, d, m] of [[9, 6, 0.6], [24, 18, 0.45], [60, 40, 0.25]]) {
      hills(clumps, DISC_WIDE, DISC_HIGH, a, d, m, rand);
    }
    const out = new Uint8Array(DISC_WIDE * DISC_HIGH * 4);
    for (let i = 0; i < fine.length; i++) {
      out[i * 4] = clamp(0.5 + fine[i] * 0.62) * 255;
      out[i * 4 + 1] = clamp(0.5 + clumps[i] * 0.62) * 255;
    }
    return out;
  }

  const SKY_WIDE = 768;
  const SKY_HIGH = 192;
  function skyTexture() { // the milky band runs along the middle
    const rand = random(11);
    const n = SKY_WIDE * SKY_HIGH;
    const [light, dark] = [new Float32Array(n), new Float32Array(n)];
    for (const [a, d, m] of [[7, 3, 0.5], [17, 7, 0.4], [41, 15, 0.3], [97, 34, 0.18]]) {
      hills(light, SKY_WIDE, SKY_HIGH, a, d, m, rand);
    }
    for (const [a, d, m] of [[9, 5, 0.6], [27, 13, 0.4], [71, 29, 0.25], [151, 61, 0.14]]) {
      hills(dark, SKY_WIDE, SKY_HIGH, a, d, m, rand);
    }
    const out = new Uint8Array(n * 4);
    for (let y = 0; y < SKY_HIGH; y++) {
      const v = (y / SKY_HIGH) * 2 - 1;
      for (let x = 0; x < SKY_WIDE; x++) {
        const i = y * SKY_WIDE + x;
        const width = 0.3 + 0.12 * light[i];
        const band = Math.exp(-((v / width) ** 2));
        const lane = smooth(-0.05, 0.45, dark[i] + 0.35 * Math.exp(-((v / 0.1) ** 2)));
        out[i * 4] = clamp(band * (0.75 + 0.7 * light[i]) * (1 - 0.75 * lane)) * 255;
      }
    }
    return out;
  }

  // ---- the picture ---------------------------------------------------------
  // What JavaScript paints with. Counted from 1, because 0 is nothing.
  const INK = [...STAR, ...ROCK, ...ICE, ...LIGHT, ...DUST];
  const STARS = 1;
  const ROCKS = STARS + STAR.length;
  const ICES = ROCKS + ROCK.length;
  const LIGHTS = ICES + ICE.length;
  const GLOWS = LIGHTS + LIGHT.length;

  const list = (colours) =>
    `vec3[](${colours.map((c) => `vec3(${hex(c).map((v) => (v / 255).toFixed(4))})`)})`;
  const palette = (name, colours) =>
    `const vec3 ${name}[${colours.length}] = ${list(colours)};
     vec3 ${name.toLowerCase()}Tone(float v, float dot) {
       float at = clamp(v, 0.0, 1.0) * ${(colours.length - 1).toFixed(1)};
       return ${name}[int(at) + ((fract(at) - 0.5) * ${(1 / DITHER).toFixed(3)} + 0.5 > dot ? 1 : 0)];
     }`;

  const SOURCE = `
    uniform vec2 hole;        // its middle in the picture
    uniform float zoom;       // pixels for an angle of 1
    uniform vec3 back, right, down; // from the hole to us, and the sides of the picture
    uniform vec3 skyX, skyY, skyZ;  // the milky band lies in the first two of these directions
    uniform vec4 swirl;       // two ages of the pattern in the disc, and two places in it
    uniform float warmth;     // how much brighter the disc is than usual
    uniform float groove;     // how far from the hole the light goes round: it sweeps its way clean
    uniform float gulp;       // 1 when the hole has just swallowed something: the ring of light grows
    uniform sampler2D rays, dust, sky, flares;
    uniform sampler2D things; // colours painted by JavaScript: x behind the disc, y in front
    ${palette("SKY", SKY)}
    ${palette("DUST", DUST)}
    const vec3 INK[${INK.length}] = ${list(INK)};

    const float EDGE = ${EDGE.toFixed(6)};
    // Calm water for the boat, as a part of the way across the disc.
    const float LANE = ${((WIDE.boat[0] + 0.3 - DISC.inner) / (DISC.outer - DISC.inner)).toFixed(3)};

    // Where the ray at angle a is after turning by p: x is 1 / distance, y where it leaves.
    vec2 ray(float a, float p) {
      float s = a < EDGE
        ? 0.5 + (1.0 - sqrt(1.0 - a / EDGE)) * ${(INSIDE - 1).toFixed(1)}
        : ${(INSIDE + 0.5).toFixed(1)} + sqrt((a - EDGE) / ${(WIDEST - EDGE).toFixed(6)}) * ${(COLUMNS - INSIDE - 1).toFixed(1)};
      return texture(rays, vec2(s / ${COLUMNS}.0, (0.5 + p * ${((ROWS - 1) / TURN).toFixed(6)}) / ${ROWS}.0)).xy;
    }

    // The disc where a ray meets it: x is how bright, y how much it hides.
    vec2 disc(vec3 at, float r, float shift, float lod) {
      float speed = sqrt(0.5 / (r * r * r));
      float turn = atan(at.y, at.x);
      float row = (r - ${DISC.inner}) / ${(DISC.outer - DISC.inner).toFixed(2)};
      vec2 a = textureLod(dust, vec2((turn - speed * swirl.x) / 6.28319 + swirl.z, row), lod).xy;
      vec2 b = textureLod(dust, vec2((turn - speed * swirl.y) / 6.28319 + swirl.w, row), lod).xy;
      float much = 0.5 + 0.5 * cos(swirl.x / ${(MEMORY * CLOCK).toFixed(1)} * 6.28319);
      vec2 d = mix(b, a, much) - 0.5;
      d = 0.5 + d / sqrt(much * much + (1.0 - much) * (1.0 - much)); // mixing makes it flat
      float flare = texture(flares, vec2(turn / 6.28319, row)).x;
      float rim = 1.0 - smoothstep(0.75, 1.0, row) - 0.9 * smoothstep(0.065, 0.03, abs(row - LANE));
      float thick = smoothstep(0.3, 0.55, d.x + rim * 0.75 - 0.35) * smoothstep(0.0, 0.03, row);
      float heat = 1.35 * pow(3.0 / r, 1.05) * (0.3 + 1.15 * d.x);
      heat *= 1.0 + 0.6 * smoothstep(0.62, 0.95, d.y) - 0.5 * smoothstep(0.5, 0.2, d.y);
      heat *= 1.0 - 0.8 * smoothstep(0.6, 0.25, abs(r - groove));
      heat = (heat * (1.0 + warmth) + flare * (0.5 + 0.9 * d.x)) * pow(shift, 1.6);
      return vec2(1.0 - exp(-1.5 * heat), max(thick, flare * 2.0));
    }

    vec3 scene(vec2 at) {
      vec2 q = (at + 0.5 - hole) / zoom;
      float a = atan(length(q));
      vec3 side = normalize(right * q.x + down * q.y);
      float dither = bayer(at);
      float cover = bayer(at + vec2(3, 5));
      ivec2 thing = ivec2(texelFetch(things, ivec2(at), 0).xy * 255.0 + 0.5);
      if (thing.y > 0) return INK[thing.y - 1];

      // The sky, in the direction in which the ray finally leaves.
      vec3 paint = SKY[0];
      if (a > EDGE) {
        float away = ray(a, 0.0).y;
        vec3 go = cos(away) * back + sin(away) * side;
        vec3 to = vec3(dot(go, skyX), dot(go, skyY), dot(go, skyZ));
        float light = texture(sky, vec2(atan(to.y, to.x) / 6.28319, 0.5 + asin(to.z) / 1.8)).x;
        paint = skyTone(0.17 + 1.1 * light, dither);
        float ring = (a - EDGE) * zoom;
        if (ring < 6.0 && gulp * (1.5 - ring * 0.24) > dither) paint = dustTone(1.0 - ring * 0.11, dither);
      }
      if (thing.x > 0) paint = INK[thing.x - 1];

      // The first two times the ray crosses the disc: seen directly, and around the hole.
      float first = atan(back.z, -side.z);
      float spin = ${(AWAY / Math.sqrt(1 - 1 / AWAY)).toFixed(4)} * sin(a) * cross(back, side).z;
      for (int i = 1; i >= 0; i--) {
        float p = first + float(i) * 3.14159265;
        float r = 1.0 / max(ray(a, p).x, 0.001);
        if (r > ${DISC.inner.toFixed(2)} && r < ${DISC.outer.toFixed(2)}) {
          float shift = sqrt(1.0 - 1.5 / r) / (1.0 + sqrt(0.5 / (r * r * r)) * spin);
          vec2 d = disc(r * (cos(p) * back + sin(p) * side), r, shift, i == 1 ? 3.0 : 0.0);
          if (d.y > cover) paint = dustTone(d.x, dither);
        }
      }
      return paint;
    }`;

  // ---- falling -------------------------------------------------------------
  // Everything that falls is seven numbers in a row: a place, a speed, and whether it still falls.
  function fall(p, i, dt) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    const r = Math.sqrt(x * x + y * y + z * z);
    const pull = (-0.5 * dt) / (Math.max(r - 0.4, 0.2) ** 2 * r);
    p[i + 3] += x * pull;
    p[i + 4] += y * pull;
    p[i + 5] += z * pull;
    p[i] += p[i + 3] * dt;
    p[i + 1] += p[i + 4] * dt;
    p[i + 2] += p[i + 5] * dt;
  }

  // The speed something needs at `from` to be at `to` after `takes`: guess, look by how much it
  // misses and in which way each part of the speed matters, and correct the guess.
  function aim(from, to, takes) {
    const speed = from.map((v, i) => (to[i] - v) / takes);
    const p = new Float64Array(7);
    const steps = 120;
    const miss = (v) => {
      p.set([...from, ...v]);
      for (let i = 0; i < steps; i++) fall(p, 0, takes / steps);
      return [p[0] - to[0], p[1] - to[1], p[2] - to[2]];
    };
    const det = (a, b, c) =>
      a[0] * (b[1] * c[2] - b[2] * c[1]) - b[0] * (a[1] * c[2] - a[2] * c[1]) +
      c[0] * (a[1] * b[2] - a[2] * b[1]);
    for (let round = 0; round < 16; round++) {
      const off = miss(speed);
      if (Math.hypot(...off) < 0.02) break;
      const matters = [0, 1, 2].map((i) => {
        const v = speed.slice();
        v[i] += 1e-3;
        return miss(v).map((m, k) => (m - off[k]) / 1e-3);
      });
      const all = det(...matters);
      if (Math.abs(all) < 1e-6) break;
      const less = off.map((m) => -m * 0.8);
      const change = [0, 1, 2].map((i) => det(...matters.map((m, k) => (k === i ? less : m))) / all);
      const big = Math.max(1, Math.hypot(...change) / 0.1);
      for (let i = 0; i < 3; i++) speed[i] += change[i] / big;
    }
    return speed;
  }

  // The boat. 1 to 6 are tones of ROCK, L is its lamp.
  const BOAT = [
    ".....4......",
    ".....45.....",
    ".....456....",
    "....3456....",
    "....34566...",
    "...334566...",
    "...3345666..",
    "..33345666..",
    ".....3......",
    "L3333333334.",
    ".122222223..",
    "..1111111...",
  ];

  const ICE_SHAPE = [".122..", "12221.", "122210", ".11100", "..00.."]; // tones of ICE

  // ---- the world -----------------------------------------------------------
  MOTES.add({
    id: "hole",
    title: "the edge of nowhere",
    hint: "close, but not too close",
    glow: "#ff9a4d",
    open(canvas, { w, h, reduced, done, found }) {
      const pic = shader(canvas, SOURCE);
      const { gl } = pic;
      const look = h > w ? UPRIGHT : WIDE;
      const rays = followRays();
      const zoom = (look.size * Math.min(w, h * 1.2)) / Math.tan(EDGE);
      const hole = [look.at[0] * w, look.at[1] * h];
      const rand = random(21);
      const calm = reduced ? 0.4 : 1; // less motion for those who asked for it

      // tools.texture picks the nearest pixel; most of these are smooth and need softer ones.
      const soften = (across, small) => {
        const less = small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, less);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, across);
        if (small) gl.generateMipmap(gl.TEXTURE_2D);
      };
      const empty = new Uint8Array(4);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      pic.texture("dust", dustTexture(), DISC_WIDE, DISC_HIGH);
      soften(gl.REPEAT, true);
      pic.texture("sky", skyTexture(), SKY_WIDE, SKY_HIGH);
      soften(gl.REPEAT);
      pic.texture("rays", empty, 1, 1);
      const both = new Float32Array(COLUMNS * ROWS * 2);
      for (let i = 0; i < rays.u.length; i++) {
        both[i * 2] = rays.u[i];
        both[i * 2 + 1] = rays.leaves[i % COLUMNS];
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, COLUMNS, ROWS, 0, gl.RG, gl.FLOAT, both);
      soften(gl.CLAMP_TO_EDGE);
      pic.texture("flares", empty, 1, 1);
      soften(gl.REPEAT);
      pic.texture("things", empty, 1, 1);

      // ---- where we are, and how to see things from there --------------------
      const roll = (look.roll * Math.PI) / 180;
      const height = (look.height * Math.PI) / 180;
      const [back, right, down] = [[1, 0, 0], [0, 1, 0], [0, 0, -1]];
      const [skyX, skyY, skyZ] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
      let around = 0; // our own turn around the hole
      function turnTo(turn, up) {
        around = turn;
        const ca = Math.cos(turn), sa = Math.sin(turn), cu = Math.cos(up), su = Math.sin(up);
        const cr = Math.cos(roll), sr = Math.sin(roll);
        const x = [-sa, ca, 0];
        const y = [-su * ca, -su * sa, cu];
        back[0] = cu * ca;
        back[1] = cu * sa;
        back[2] = su;
        for (let i = 0; i < 3; i++) {
          right[i] = cr * x[i] + sr * y[i];
          down[i] = sr * x[i] - cr * y[i];
        }
      }
      function turnSky(by) { // around the axis of the disc. The band is tilted
        const [c, s, ct, st] = [Math.cos(by), Math.sin(by), Math.cos(1.0), Math.sin(1.0)];
        skyX.splice(0, 3, c, -s, 0);
        skyY.splice(0, 3, s * ct, c * ct, -st);
        skyZ.splice(0, 3, s * st, c * st, ct);
      }

      // Where a place near the hole is in the picture. `ghost` is its second picture, by the light
      // that came around the other side.
      const spot = { x: 0, y: 0, behind: false };
      function see(x, y, z, ghost) {
        const r = Math.sqrt(x * x + y * y + z * z);
        const sx = dot(right, x, y, z), sy = dot(down, x, y, z);
        const flat = (Math.sqrt(sx * sx + sy * sy) || 1e-6) * (ghost ? -1 : 1);
        const p = Math.atan2(Math.abs(flat), dot(back, x, y, z));
        const far = Math.tan(rays.near(r, ghost ? TAU - p : p)) * zoom;
        spot.x = Math.floor(hole[0] + (sx / flat) * far);
        spot.y = Math.floor(hole[1] + (sy / flat) * far);
        // Behind the disc if the ray crosses that before it gets there.
        const upwards = (right[2] * sx + down[2] * sy) / flat;
        spot.behind = p > Math.atan2(back[2], -upwards);
        return spot;
      }
      // The place at x, y in the picture that is r away from the hole, on our side of it or beyond.
      function placeAt(x, y, r, beyond) {
        const [qx, qy] = [(x - hole[0]) / zoom, (y - hole[1]) / zoom];
        const flat = Math.hypot(qx, qy) || 1e-6;
        const a = Math.atan(flat);
        const step = beyond ? -0.01 : 0.01;
        let p = beyond ? 2.8 : 0;
        while (p >= 0 && p <= 2.8 && rays.near(r, p + step) < a) p += step;
        return [0, 1, 2].map((i) =>
          r * (Math.cos(p) * back[i] + (Math.sin(p) * (right[i] * qx + down[i] * qy)) / flat));
      }

      // ---- what JavaScript paints ---------------------------------------------
      const things = new Uint8Array(w * h * 2); // [behind the disc, in front of it] for each pixel
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, w, h, 0, gl.RG, gl.UNSIGNED_BYTE, things);
      const put = (x, y, ink, front) => {
        if (x >= 0 && y >= 0 && x < w && y < h) things[(y * w + x) * 2 + front] = ink;
      };
      const tone = (first, count, v, x, y) => {
        const at = clamp(v) * (count - 1);
        return first + Math.floor(at) + ((at % 1) - 0.5 > (bayer(x, y) - 0.5) * DITHER ? 1 : 0);
      };
      function line(x0, y0, x1, y1, ink, front, solid = 1) {
        const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
        for (let i = 0; i <= n; i++) {
          const x = Math.round(lerp(x0, x1, i / n)), y = Math.round(lerp(y0, y1, i / n));
          if (solid > bayer(x, y)) put(x, y, ink, front);
        }
      }

      // ---- stars -------------------------------------------------------------
      // Near the hole a star is pulled out into an arc around it, and shows a second time on the
      // other side.
      const stars = []; // [x, y, z, brightness from 0 to 1]
      while (stars.length < 1500) {
        const lon = rand() * TAU, z = rand() * 2 - 1;
        const flat = Math.sqrt(1 - z * z);
        const crowd = 0.5 + 0.9 * noise(Math.cos(lon) * flat * 3, Math.sin(lon) * flat * 3, z * 3);
        if (rand() > crowd * (0.35 + Math.exp(-((z / 0.3) ** 2)))) continue;
        stars.push([Math.cos(lon) * flat, Math.sin(lon) * flat, z, rand() ** 2.6]);
      }
      function paintStar(x, y, z, light) {
        const cos = dot(back, x, y, z);
        if (cos > 0.5) return; // behind us
        const sx = dot(right, x, y, z), sy = dot(down, x, y, z);
        const flat = Math.sqrt(sx * sx + sy * sy) || 1e-6;
        const p = Math.atan2(flat, cos);
        const ink = STARS + Math.min(3, Math.floor(light * 4));
        for (let way = 1; way > (light > 0.35 ? -2 : 0); way -= 2) {
          const a = rays.far(way > 0 ? p : TAU - p);
          const far = Math.tan(a) * zoom;
          const cx = (sx / flat) * way, cy = (sy / flat) * way;
          const long = Math.min(Math.PI, ((0.5 + light * 1.3) * Math.sin(a)) / flat / far);
          const n = Math.floor(long * far + 0.3);
          if (way < 0 && n < 2) continue;
          for (let i = -n; i <= n; i++) {
            const turn = n ? (i / n) * long : 0;
            const c = Math.cos(turn), s = Math.sin(turn);
            const px = Math.floor(hole[0] + (cx * c - cy * s) * far);
            const py = Math.floor(hole[1] + (cy * c + cx * s) * far);
            put(px, py, Math.max(STARS, ink - Math.floor((Math.abs(i) / (n + 1)) * 3)), 0);
          }
          if (light > 0.93 && n < 3) {
            const px = Math.floor(hole[0] + cx * far), py = Math.floor(hole[1] + cy * far);
            put(px + 1, py, STARS + 1, 0);
            put(px - 1, py, STARS + 1, 0);
            put(px, py + 1, STARS + 1, 0);
            put(px, py - 1, STARS + 1, 0);
          }
        }
      }

      // ---- flares in the disc ---------------------------------------------------
      // What falls into the disc heats it there. Each row of this grid turns as fast as the dust
      // at its distance does, so a hot spot is drawn out into an arc while it cools.
      const [AROUND, OUT] = [512, 72];
      const heat = new Float32Array(AROUND * OUT);
      const turned = new Float64Array(OUT); // how far each row has turned
      const shown = new Uint8Array(AROUND * OUT);
      const rowSpeed = Array.from({ length: OUT }, (_, i) =>
        Math.sqrt(0.5 / lerp(DISC.inner, DISC.outer, (i + 0.5) / OUT) ** 3));
      function warm(x, y, much) {
        const row = ((Math.hypot(x, y) - DISC.inner) / (DISC.outer - DISC.inner)) * OUT - 0.5;
        const turn = Math.atan2(y, x);
        for (let j = Math.max(0, Math.floor(row) - 1); j <= Math.min(OUT - 1, row + 2); j++) {
          const at = ((turn - turned[j]) / TAU) * AROUND - 0.5;
          for (let i = Math.floor(at) - 2; i <= at + 3; i++) {
            const k = j * AROUND + (((i % AROUND) + AROUND) % AROUND);
            heat[k] = Math.min(1.5, heat[k] + much * Math.exp(-(((i - at) / 1.6) ** 2) - ((j - row) / 1.2) ** 2));
          }
        }
      }
      function coolDown(dt) {
        const keep = Math.exp(-dt / COOLING);
        for (let j = 0; j < OUT; j++) {
          turned[j] = (turned[j] + rowSpeed[j] * CLOCK * calm * dt) % TAU;
          const shift = AROUND - (turned[j] / TAU) * AROUND;
          const whole = Math.floor(shift);
          const part = shift - whole;
          const row = j * AROUND;
          for (let i = 0; i < AROUND; i++) heat[row + i] *= keep;
          for (let i = 0; i < AROUND; i++) {
            const a = heat[row + ((i + whole) % AROUND)];
            const b = heat[row + ((i + whole + 1) % AROUND)];
            shown[row + i] = Math.min(255, (a + (b - a) * part) * 255);
          }
        }
      }

      // ---- the moon and its thread of dust ----------------------------------------
      turnTo(0, height);
      const onDisc = ([r, degrees], turn = 0) => {
        const at = (degrees * Math.PI) / 180 + turn;
        return [r * Math.cos(at), r * Math.sin(at), 0];
      };
      const moonAcross = Math.max(look.moon[0] * w, hole[0] - 0.78 * h); // not too far off in a wide window
      const moon = placeAt(moonAcross, look.moon[1] * h, MOON_AWAY, true);
      const moonSize = Math.max(9, look.moonSize * Math.min(w, h * 1.2));
      const POINTS = 90; // on each path
      const paths = new Float32Array(THREAD.paths * POINTS * 3);
      {
        const speed = aim(moon, onDisc(look.lands), THREAD.takes);
        const p = new Float64Array(7);
        for (let k = 0; k < THREAD.paths; k++) {
          const off = () => (k ? 1 + (rand() - 0.5) * 2 * THREAD.spread : 1);
          p.set([...moon, speed[0] * off(), speed[1] * off(), speed[2] * off()]);
          for (let i = 0; i < POINTS; i++) {
            paths.set([p[0], p[1], p[2]], (k * POINTS + i) * 3);
            for (let n = 0; n < 4; n++) fall(p, 0, (THREAD.takes * 1.1) / POINTS / 4);
          }
        }
      }
      const grains = Array.from({ length: THREAD.grains }, (_, i) => ({
        at: rand(), path: i % THREAD.paths, light: rand(), landed: true,
      }));
      function paintThread(t, dt) {
        // The thread itself, with thicker and thinner places that move along it.
        for (let i = 0; i < POINTS - 1; i++) {
          const k = i * 3;
          if (paths[k + 5] < 0) break;
          const at = i / POINTS;
          const thick = 0.55 + 0.7 * noise(at * 9 - t * 0.35, 3) + 0.3 * at;
          const a = see(paths[k], paths[k + 1], paths[k + 2]);
          const ax = a.x, ay = a.y;
          const b = see(paths[k + 3], paths[k + 4], paths[k + 5]);
          line(ax, ay, b.x, b.y, ROCKS + (at > 0.7 ? 5 : at > 0.15 ? 4 : 3), b.behind ? 0 : 1, thick);
        }
        for (const g of grains) {
          g.at = (g.at + (dt * CLOCK * calm) / (THREAD.takes * 1.1)) % 1;
          const f = g.at * (POINTS - 1.001);
          const i = (g.path * POINTS + Math.floor(f)) * 3;
          const x = lerp(paths[i], paths[i + 3], f % 1);
          const y = lerp(paths[i + 1], paths[i + 4], f % 1);
          const z = lerp(paths[i + 2], paths[i + 5], f % 1);
          if (z < 0) { // it has landed, and waits for its next turn
            if (!g.landed) warm(x, y, 0.06);
            g.landed = true;
            continue;
          }
          g.landed = false;
          const s = see(x, y, z);
          const ink = tone(ROCKS, ROCK.length, 0.4 + 0.3 * g.light + 0.35 * g.at, s.x, s.y);
          put(s.x, s.y, ink, s.behind ? 0 : 1);
          if (g.at < 0.12 && g.light > 0.6) put(s.x + 1, s.y, ink - 1, s.behind ? 0 : 1); // still a stone
        }
      }

      // Half of it is gone on the side of the hole. Light comes from there, and a little from
      // the disc below.
      function paintMoon() {
        const s = see(moon[0], moon[1], moon[2]);
        const [mx, my, R] = [s.x, s.y, moonSize];
        const l = [dot(right, ...moon), dot(down, ...moon), dot(back, ...moon)].map((v) => -v / MOON_AWAY);
        const n = Math.hypot(l[0], l[1]);
        const [bx, by] = [l[0] / n, l[1] / n]; // towards the hole, in the picture
        for (let y = -Math.ceil(R); y <= R; y++) {
          for (let x = -Math.ceil(R); x <= R; x++) {
            const a = (x + 0.5) / R, b = (y + 0.5) / R;
            const d = a * a + b * b;
            if (d > 1) continue;
            const c = Math.sqrt(1 - d);
            const along = a * bx + b * by, across = b * bx - a * by;
            const jag = 0.42 + 0.3 * noise(across * 2.6, 4.2) + 0.16 * noise(across * 8, 1.7);
            let light = 0;
            if (along * 0.93 + c * 0.37 > jag) { // broken off: we look at the wound, or past it
              const deep = (jag - along * 0.93) / 0.37;
              if (deep < -c) continue; // nothing is left here
              light = 0.78 + 0.55 * noise(a * 3.2, b * 3.2, 5) + 0.25 * noise(across * 8, along * 5, 8);
            } else {
              const sun = Math.max(0, along * 0.95 + c * 0.12 + 0.12);
              const pits = 0.35 * noise(a * 3 + 3, b * 3, c * 3);
              light = 0.17 + sun * (0.6 + pits) + 0.16 * Math.max(0, b);
              if (Math.abs(across - 0.25 + noise(along * 4, 9) * 0.3) < 0.06 && along > -0.6) light = 0;
            }
            put(mx + x, my + y, ROCKS + Math.round(clamp(light) * (ROCK.length - 1)), 1);
          }
        }
      }

      // ---- things that fall ---------------------------------------------------------
      // One of them is a handful of parts that start together at almost the same speed. The hole
      // pulls them apart into a thread by itself.
      const falling = Array.from({ length: FALLING.most }, () => ({
        parts: new Float64Array(FALLING.parts * 7), left: 0, thrown: false, swept: 0, last: 0, met: false,
      }));
      let nextFalling = 0;
      const MIDDLE = (FALLING.parts >> 1) * 7;
      function letFall(from, speed, thrown, spread) {
        const one = falling[nextFalling++ % FALLING.most];
        const last = Math.atan2(from[1], from[0]);
        Object.assign(one, { left: FALLING.parts, thrown, swept: 0, last, met: false });
        for (let i = 0; i < FALLING.parts; i++) {
          const more = 1 + (i / (FALLING.parts - 1) - 0.5) * 2 * spread;
          one.parts.set([...from, ...speed.map((v) => v * more), 1], i * 7);
        }
        return one;
      }
      let gulp = 0; // see the shader
      let gulping = 0;
      function fallOn(dt) {
        for (const one of falling) {
          if (!one.left) continue;
          const { parts } = one;
          let was = false, px = 0, py = 0;
          for (let i = 0; i < parts.length; i += 7) {
            if (!parts[i + 6]) {
              was = false;
              continue;
            }
            const heats = one.thrown ? 0.4 * dt * Math.hypot(parts[i + 3], parts[i + 4]) : 0;
            for (let n = 0; n < 4; n++) {
              fall(parts, i, (dt * FALLING.clock) / 4);
              if (heats) warm(parts[i], parts[i + 1], heats); // it ploughs a furrow of light
            }
            const x = parts[i], y = parts[i + 1], z = parts[i + 2];
            const r = Math.sqrt(x * x + y * y + z * z);
            const landed = !one.thrown && z < 0;
            const out = one.thrown && Math.abs(one.swept) > 2.6 && r > 11 + ((i * 5) % 7) * 0.5; // it has melted
            if (r < 1.5 || landed || out || r > 24) {
              parts[i + 6] = 0;
              one.left--;
              if (r < 1.5) gulping = Math.min(1.2, gulping + 2 / FALLING.parts);
              else if (r < DISC.outer) warm(x, y, landed ? 0.5 : 0.1);
              was = false;
              continue;
            }
            const s = see(x, y, z);
            const sx = s.x, sy = s.y, front = one.thrown || !s.behind ? 1 : 0;
            const edge = Math.abs(i - MIDDLE) / MIDDLE; // from 0 in the middle to 1 at the ends
            const ink = edge > 0.75 ? GLOWS + 7 : edge > 0.5 ? GLOWS + 8 : edge > 0.25 ? GLOWS + 9 : ICES + 2;
            if (was && Math.abs(sx - px) + Math.abs(sy - py) < 90) line(px, py, sx, sy, ink, front);
            else put(sx, sy, ink, front);
            if (i === MIDDLE) {
              put(sx + 1, sy, ink, front);
              put(sx, sy + 1, ink, front);
              put(sx - 1, sy, ink, front);
              put(sx, sy - 1, ink, front);
            }
            was = true;
            px = sx;
            py = sy;
          }
          if (one.thrown && parts[MIDDLE + 6]) {
            const turn = Math.atan2(parts[MIDDLE + 1], parts[MIDDLE]);
            one.swept += wrap(turn - one.last);
            one.last = turn;
            const outwards = parts[MIDDLE] * parts[MIDDLE + 3] + parts[MIDDLE + 1] * parts[MIDDLE + 4] > 0;
            if (outwards) meet(one, turn);
          }
        }
        gulping *= Math.exp(-dt / 3);
        gulp += (gulping - gulp) * (1 - Math.exp(-dt * 3));
      }
      const wrap = (turn) => turn - Math.round(turn / TAU) * TAU;

      // ---- the light -------------------------------------------------------------------
      const light = {
        orbit: done ? 4 : 0, // how many orbits up it is meant to be
        up: 0, // and is
        turn: 2.2, r: ORBITS[0], x: 0, y: 0, glad: 0,
        free: -1, // seconds since it broke free
        home: !!done,
      };
      const TRAIL = 220;
      const trail = new Float32Array(TRAIL * 2); // where it has been: distance and turn
      let trailAt = 0, trailLong = 0, trailWait = 0;

      // The ice is on its way out again. When it overtakes the light it drags that along, and at the
      // latest when it leaves.
      function meet(one, turn) {
        if (one.met || light.home || light.free >= 0) return;
        const r = Math.hypot(one.parts[MIDDLE], one.parts[MIDDLE + 1]);
        if (Math.abs(wrap(turn - light.turn)) > 0.35 && r < 8) return;
        one.met = true;
        light.orbit = Math.min(3, light.orbit) + (one.swept > 0 ? 1 : 0.6); // against the stream it helps less
        light.glad = 1;
        if (light.orbit >= 2.5) startHome();
      }
      function startHome() {
        light.free = 0;
        light.from = light.turn;
        light.fromR = light.r;
        // At least once around, and on to the boat, which moves along with us.
        const boatTurn = around + (look.boat[1] * Math.PI) / 180;
        let way = wrap(boatTurn - light.turn);
        if (way < 1) way += TAU;
        light.way = TAU + way - around;
      }
      function moveLight(dt) {
        light.glad *= Math.exp(-dt / 2.5);
        if (light.free < 0) {
          light.orbit = Math.max(0, light.orbit - SINKS * dt);
          light.up += (light.orbit - light.up) * (1 - Math.exp(-dt * 0.7));
          const low = Math.min(2, Math.floor(light.up));
          light.r = lerp(ORBITS[low], ORBITS[low + 1], light.up - low);
          light.turn = wrap(light.turn + (CLOCK * 0.75 * dt) / Math.sqrt(light.r ** 3 * 2) ** 0.8);
        } else {
          light.free += dt;
          const s = clamp(light.free / FREE);
          const ease = s * s * (3 - 2 * s) * 0.5 + s * 0.5;
          const was = light.turn;
          light.turn = light.from + (light.way + around) * ease;
          light.r = lerp(light.fromR, look.boat[0], ease ** 1.6);
          for (let i = 0; i < 12; i++) { // in small steps, or it would leave a row of dots
            const turn = lerp(was, light.turn, (i >> 2) / 3 + rand() * 0.3);
            const r = light.r * (0.94 + (i & 3) * 0.035);
            warm(r * Math.cos(turn), r * Math.sin(turn), dt * 1.2);
          }
        }
        trailWait -= dt;
        if (trailWait <= 0) {
          trailWait = light.free < 0 ? 0.06 : 0.03;
          trailAt = (trailAt + 1) % TRAIL;
          trail[trailAt * 2] = light.r;
          trail[trailAt * 2 + 1] = light.turn;
          trailLong = Math.min(trailLong + 1, light.free < 0 ? 24 + light.up * 26 : TRAIL - 1);
        }
      }
      function paintTrail(much) {
        const n = Math.floor(trailLong);
        const free = light.free >= 0;
        let px = 0, py = 0;
        for (let i = n - 1; i >= 0; i--) {
          const k = ((trailAt - i + TRAIL) % TRAIL) * 2;
          const s = see(trail[k] * Math.cos(trail[k + 1]), trail[k] * Math.sin(trail[k + 1]), 0);
          const fresh = 1 - i / n;
          if (i < n - 1 && Math.abs(s.x - px) + Math.abs(s.y - py) < 60) {
            const solid = (free ? 0.35 + fresh : fresh * (0.6 + 0.4 * light.up)) * much;
            const ink = LIGHTS + (free ? (fresh > 0.5 ? 2 : 1) : fresh > 0.75 ? 1 : 0);
            line(px, py + 1, s.x, s.y + 1, LIGHTS + (free ? 1 : 0), 1, solid * 0.8);
            if (free) line(px, py - 1, s.x, s.y - 1, LIGHTS, 1, solid * 0.7);
            line(px, py, s.x, s.y, ink, 1, solid);
          }
          px = s.x;
          py = s.y;
        }
      }
      function paintLight(t) {
        paintTrail(1);
        const [x, y] = [light.r * Math.cos(light.turn), light.r * Math.sin(light.turn)];
        const ghost = see(x, y, 0, true);
        put(ghost.x, ghost.y, LIGHTS + 1, 0);
        const s = see(x, y, 0);
        [light.x, light.y] = [s.x, s.y];
        glow(s.x, s.y, 6 + Math.sin(t * 1.7) + light.up + light.glad * 5 + Math.max(0, light.free) * 0.6);
      }
      function glow(x, y, size, halo = LIGHTS + 1, core = LIGHTS + 2) {
        const n = Math.ceil(size);
        for (let j = -n; j <= n; j++) {
          for (let i = -n; i <= n; i++) {
            const near = 1 - Math.sqrt(i * i + j * j) / size;
            if (near * 0.85 > bayer(x + i, y + j)) put(x + i, y + j, halo, 1);
          }
        }
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (!i || !j) put(x + i, y + j, core, 1);
      }

      // Where it broke free some of its gold stays behind, and drifts along with the boat's lane.
      const gold = Array.from({ length: 70 }, () => [
        look.boat[0] + (rand() + rand() - 0.7) * 0.9, rand() * TAU, rand(),
      ]);
      let golden = done ? 1 : 0;
      function paintGold(t, dt) {
        golden = Math.min(1, golden + dt / 12);
        for (const g of gold) {
          g[1] += (CLOCK * calm * dt) / Math.sqrt(2 * g[0] ** 3);
          if (g[2] > golden) continue;
          const s = see(g[0] * Math.cos(g[1]), g[0] * Math.sin(g[1]), 0);
          put(s.x, s.y, LIGHTS + Math.round(1 + Math.sin(t * 0.9 + g[2] * 40) * 0.9), 1);
        }
      }

      // ---- the boat ------------------------------------------------------------------------
      const boat = {
        x: 0, y: 0, lamp: !!done,
        ice: 1, // whether the next piece is ready. It takes a moment
        grab: false, wanted: false, pull: [0, 0],
        idle: 9, // seconds until a piece slips over the side
      };
      function paintBoat(t, dt) {
        const [bx, by] = onDisc(look.boat, around);
        const s = see(bx, by, 0);
        [boat.x, boat.y] = [s.x, s.y + Math.round(Math.sin(t * 0.8) * 0.8)];
        const [left, top] = [boat.x - 6, boat.y - 11];
        for (let j = 0; j < BOAT.length; j++) {
          for (let i = 0; i < BOAT[j].length; i++) {
            const c = BOAT[j][i];
            if (c === "L") put(left + i, top + j, ROCKS + 2, 1);
            else if (c !== ".") put(left + i, top + j, (boat.lamp && c > "3" ? GLOWS + 2 : ROCKS - 1) + +c, 1);
          }
        }
        if (boat.lamp) glow(left, top + 9, 3.5 + Math.sin(t * 1.3) * 0.6, GLOWS + 7, GLOWS + 9);
        // The next piece of ice, waiting beside it, or pulled back.
        boat.ice = Math.min(1, boat.ice + dt * 0.8);
        if (boat.ice < 1) return;
        const [ix, iy] = iceSpot(t);
        for (let j = 0; j < ICE_SHAPE.length; j++) {
          for (let i = 0; i < 6; i++) {
            const c = ICE_SHAPE[j][i];
            if (c !== ".") put(ix + i - 2, iy + j - 2, ICES + +c, 1);
          }
        }
        const glint = boat.wanted ? 4 : (t % 5) * 9; // a star of light on it now and then
        if (glint < 5) for (const k of [-3, -2, 2, 3]) {
          put(ix + 1 + (Math.abs(k) < glint ? k : 0), iy - 1, ICES + 2, 1);
          put(ix + 1, iy - 1 + (Math.abs(k) < glint ? k : 0), ICES + 2, 1);
        }
        if (boat.grab) line(left + 10, top + 9, ix, iy, ROCKS + 5, 1, 0.6);
      }
      const iceSpot = (t) => [
        Math.round(boat.x + 11 + boat.pull[0]),
        Math.round(boat.y - 1 + boat.pull[1] + (boat.grab ? 0 : Math.sin(t * 1.1) * 1.2)),
      ];

      // How the ice would leave for a pull [x, y] in the picture: [place, speed], or null.
      function throwFor([x, y]) {
        const much = Math.hypot(x, y);
        if (much < THROW.pull[0]) return null;
        const [bx, by] = onDisc(look.boat, around);
        const wide = wrap(Math.atan2(-y, -x) - Math.atan2(hole[1] - boat.y, hole[0] - boat.x));
        const off = ((THROW.widest * Math.PI) / 180) * Math.tanh((wide * 180) / Math.PI / THROW.keen);
        const strong = clamp((much - THROW.pull[0]) / (THROW.pull[1] - THROW.pull[0]));
        const speed = lerp(THROW.speed[0], THROW.speed[1], strong);
        const way = Math.atan2(-by, -bx) - off; // right in the picture is anticlockwise from above
        return [[bx, by, 0], [speed * Math.cos(way), speed * Math.sin(way), 0]];
      }
      const path = new Float64Array(7);
      // With nobody at the oars a piece slips over the side now and then, and falls straight in.
      function slip(dt) {
        boat.idle -= hold ? 0 : dt;
        if (boat.idle > 0 || boat.ice < 1) return;
        const [bx, by, bz] = onDisc(look.boat, around);
        const way = Math.atan2(-by, -bx) + (rand() - 0.5) * 0.1;
        letFall([bx, by, bz], [0.19 * Math.cos(way), 0.19 * Math.sin(way), 0], true, 0.012).met = true;
        boat.ice = 0;
        boat.idle = 40;
      }
      function paintAim() {
        const go = throwFor(boat.pull);
        if (!go) return;
        path.set([...go[0], ...go[1], 1]);
        let [px, py] = [boat.x, boat.y];
        for (let i = 0, dots = 0; i < 700 && dots < 46; i++) {
          fall(path, 0, 0.3);
          if (Math.hypot(path[0], path[1]) < 1.4) break;
          const s = see(path[0], path[1], 0);
          if (Math.hypot(s.x - px, s.y - py) < 5) continue;
          [px, py] = [s.x, s.y];
          put(px, py, ICES + (dots < 26 ? 2 : 1), 1);
          put(px, py + 1, ROCKS + 1, 1);
          dots++;
        }
      }

      // ---- the pointer ---------------------------------------------------------------------
      // A press near the boat takes hold of the ice, a drag anywhere else turns the view, and a
      // short press there lets something fall.
      const lean = { around: 0, up: 0, toAround: 0, toUp: 0 };
      let hold = null; // { x, y, moved, since } while pressed
      const atBoat = (x, y) => // the boat or the ice beside it
        Math.min(Math.hypot(x - boat.x, y - boat.y + 4), Math.hypot(x - boat.x - 11, y - boat.y)) < THROW.reach;
      function press(x, y) {
        hold = { x, y, moved: 0, since: 0 };
        boat.grab = atBoat(x, y);
      }
      function follow(pointer, dt) {
        const down = pointer && pointer.down;
        if (hold && down) {
          hold.since += dt;
          hold.moved = Math.max(hold.moved, Math.hypot(pointer.x - hold.x, pointer.y - hold.y));
          if (boat.grab) {
            const [x, y] = [pointer.x - hold.x, pointer.y - hold.y];
            const less = Math.min(1, THROW.pull[1] / (Math.hypot(x, y) || 1));
            boat.pull = [x * less, y * less];
          }
        } else if (hold) {
          if (boat.grab) letGo();
          else if (hold.moved < 5 && hold.since < 0.5) drop(hold.x, hold.y);
          boat.grab = false;
          hold = null;
          boat.pull = [0, 0];
        }
        boat.wanted = !!pointer && !down && atBoat(pointer.x, pointer.y);
        if (pointer && !boat.grab) {
          const much = down ? LEAN.drag : LEAN.hover;
          lean.toAround = clamp(lean.toAround - pointer.dx * much, -LEAN.around, LEAN.around);
          lean.toUp = clamp(lean.toUp + pointer.dy * much * (down ? 0.8 : 0.4), -LEAN.up * 0.4, LEAN.up);
        }
        const rest = Math.exp(-dt / LEAN.back);
        lean.toAround *= rest;
        lean.toUp *= rest;
        const near = 1 - Math.exp(-dt * LEAN.pull);
        lean.around += (lean.toAround - lean.around) * near;
        lean.up += (lean.toUp - lean.up) * near;
      }
      function letGo() {
        const go = boat.ice >= 1 && throwFor(boat.pull);
        if (!go) return;
        letFall(go[0], go[1], true, 0.012);
        boat.ice = 0;
        boat.idle = 60;
      }
      function drop(x, y) {
        const from = placeAt(x, y, 11);
        if (from[2] < 0.8) from[2] = 0.8;
        const turn = (Math.atan2(from[1], from[0]) * 180) / Math.PI + 105;
        letFall(from, aim(from, onDisc([6, turn]), 60), false, 0.06);
      }

      // ---- time -----------------------------------------------------------------------------
      const swirl = [0, 0, 0, 0.37];
      let warmth = done ? 0.12 : 0;
      return {
        frame(t, dt, pointer) {
          follow(pointer, dt);
          const drift = (t / DRIFT.seconds) * TAU * calm;
          const swayed = Math.sin(drift) * DRIFT.around;
          const risen = height + Math.sin(drift * 0.73 + 1) * DRIFT.up;
          turnTo(swayed + lean.around, risen + lean.up);
          hole[1] = (look.at[1] - lean.up * 0.55) * h; // so that the boat stays in the picture
          const by = 0.5 - 0.5 * Math.cos((t / SKY_SWING.seconds) * TAU);
          turnSky(lerp(SKY_SWING.from, SKY_SWING.to, by));
          things.fill(0);
          for (const s of stars) {
            const x = s[0], y = s[1], z = s[2];
            paintStar(
              x * skyX[0] + y * skyY[0] + z * skyZ[0],
              x * skyX[1] + y * skyY[1] + z * skyZ[1],
              x * skyX[2] + y * skyY[2] + z * skyZ[2], s[3]);
          }
          // Now and then a bright one passes right behind the hole, and is drawn out into a ring.
          const pass = (((t * calm + 38) % VISITOR.every) / VISITOR.takes - 0.5) * VISITOR.wide;
          if (pass < VISITOR.wide / 2) {
            const flat = Math.cos(risen), turn = swayed + pass;
            paintStar(-flat * Math.cos(turn), -flat * Math.sin(turn), -Math.sin(risen), 0.92);
          }
          paintThread(t, dt);
          paintMoon();
          slip(dt);
          paintBoat(t, dt);
          fallOn(dt);
          if (boat.grab) paintAim();
          if (!light.home) {
            moveLight(dt);
            if (light.free >= FREE) {
              light.home = true;
              boat.lamp = true;
              found(light.x, light.y);
            } else {
              paintLight(t);
            }
          } else {
            paintGold(t, dt);
            if (light.free >= 0 && light.free < FREE + 5) { // its trail stays for a while
              light.free += dt;
              paintTrail(1 - (light.free - FREE) / 5);
            }
          }
          const toWarm = light.free >= 0 && !light.home ? 0.3 : light.home ? 0.12 : light.up * 0.05;
          warmth += (toWarm - warmth) * (1 - Math.exp(-dt * 0.6));
          coolDown(dt);

          gl.activeTexture(gl.TEXTURE4); // things and flares are the last two of the five textures
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RG, gl.UNSIGNED_BYTE, things);
          gl.activeTexture(gl.TEXTURE3);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, AROUND, OUT, 0, gl.RED, gl.UNSIGNED_BYTE, shown);
          const turns = (t * calm) / MEMORY;
          const age = turns % 1;
          swirl[2] = (Math.floor(turns + 0.5) * 0.618) % 1; // a new place in the pattern each time
          swirl[3] = (Math.floor(turns) * 0.618 + 0.37) % 1;
          swirl[0] = (age - (age > 0.5 ? 1 : 0)) * MEMORY * CLOCK;
          swirl[1] = (age - 0.5) * MEMORY * CLOCK;
          const groove = light.home ? 0 : light.r;
          pic.draw({
            hole, zoom, back, right, down, skyX, skyY, skyZ, swirl, warmth, gulp, groove,
          });
        },
        press,
        close() {
          gl.getExtension("WEBGL_lose_context")?.loseContext();
        },
      };
    },
  });
})();
