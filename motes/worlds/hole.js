// A black hole with a turning disc of glowing dust, a broken moon that is slowly being pulled into
// it, and a small boat in the dust. The light really bends: open() follows a fan of light rays past
// the hole once and keeps them in a table, and the graphics card only has to look up where each
// pixel's ray went. Stars, the moon, the boat and everything that flies are placed with the same
// table, in plain JavaScript, and handed over as a second picture.
//
// The puzzle is a golf course. Rings of light hang around the hole, and one piece of ice, thrown from
// the boat like with a sling, has to fly through all of them. A dotted line shows where it will go.
//
// Lengths are in radiuses of the hole. The disc lies flat (z = 0) and turns anticlockwise seen
// from above, so that its left side comes towards us and is brighter. A place on it is
// [distance, degrees around the hole from our side, anticlockwise].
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
  // `moon` in the picture, and its dust comes down on the disc at `lands`.
  //
  // The rounds: where the rings are, where the rock is and how big, how long the line is (both in
  // art pixels of a window 480 wide), and a `good` pull. The light waits in the last ring.
  const WIDE = {
    size: 0.135, at: [0.62, 0.4], roll: -17, height: 13,
    moon: [0.17, 0.25], moonSize: 0.05, lands: [8.5, -62], boat: [11, -50],
    rounds: [
      { rings: [[10, -12]], line: Infinity, good: [-44, -15] },
      { rings: [[6.5, 0], [3.5, 180]], line: 400, good: [-22, -4] },
      { rings: [[7, -115], [4.5, 190], [4.5, 20]], rock: [7.5, 0, 14], line: 350, good: [24, 6] },
    ],
  };
  const UPRIGHT = {
    size: 0.17, at: [0.56, 0.36], roll: -40, height: 15,
    moon: [0.32, 0.14], moonSize: 0.055, lands: [9, -50], boat: [11, -22],
    rounds: [
      { rings: [[9.5, -10]], line: Infinity, good: [-34, 41] },
      { rings: [[6, 60], [3, 210]], line: 400, good: [-28, -2] },
      { rings: [[6, -100], [4.5, 190], [4.5, 100]], rock: [7, 5, 22], line: 350, good: [32, -12] },
    ],
  };
  const SLING = { least: 6, most: 60, speed: [0.12, 0.22] }; // the shortest and the longest pull
  const RING = { size: 12, more: 2, most: 18 }; // in art pixels. They grow after every third miss
  const PACE = { slow: 130, fast: 380 }; // of the ice, in art pixels a second
  const PARTY = 1; // seconds from one round to the next
  const HOME = { bright: 1, flight: 2.2, sail: 1.6 }; // the light: swells, comes to the boat, leaves with it

  const AWAY = 20; // how far we are from the hole
  const DISC = { inner: 2.7, outer: 15 };
  const CLOCK = 3; // how fast the disc turns
  const MEMORY = 44; // seconds until a swirl in the disc has been replaced by a new one
  const COOLING = 5; // seconds in which a flare in the disc fades to a third
  const SKY_SWING = { from: 5.45, to: 6.45, seconds: 420 }; // the milky band passes behind the hole
  const SAILING = 150; // seconds for the boat to go once around, when all is done

  const MOON_AWAY = 13.5; // from the hole
  const THREAD = { grains: 260, paths: 9, takes: 70, spread: 0.05 };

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
  // Whatever falls is six numbers: a place and a speed.
  function fall(p, dt) {
    const x = p[0], y = p[1], z = p[2];
    const r = Math.sqrt(x * x + y * y + z * z);
    const pull = (-0.5 * dt) / (Math.max(r - 0.4, 0.2) ** 2 * r);
    p[3] += x * pull;
    p[4] += y * pull;
    p[5] += z * pull;
    p[0] += p[3] * dt;
    p[1] += p[4] * dt;
    p[2] += p[5] * dt;
  }

  // The speed something needs at `from` to be at `to` after `takes`: guess, look by how much it
  // misses and in which way each part of the speed matters, and correct the guess.
  function aim(from, to, takes) {
    const speed = from.map((v, i) => (to[i] - v) / takes);
    const p = new Float64Array(6);
    const steps = 120;
    const miss = (v) => {
      p.set([...from, ...v]);
      for (let i = 0; i < steps; i++) fall(p, takes / steps);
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

  // 1 to 6 are tones of ROCK, L is the lamp of the boat. The small one is for when it is far away.
  const BOAT = [
    "........4...........",
    "........45..........",
    "........456.........",
    ".......34566........",
    ".......345666.......",
    "......33456666......",
    "......334566666.....",
    ".....3334566666.....",
    ".....33345666666....",
    "....333345666666....",
    "....3333456666666...",
    "...33333456666666...",
    "........3...........",
    "........3...........",
    "L444444444444444445.",
    ".33333333333333334..",
    "..222222222222223...",
    "...1111111111111....",
  ];
  const SMALL_BOAT = ["..4..", "..56.", ".356.", "L3333", ".222."];
  const PIECE = [ // tones of ICE
    "..1222..", ".122221.", "12222211", "12222110", "11221100", ".111100.", "..0000..",
  ];
  const NOTES = [0, 2, 4, 7]; // for how many rings

  // What the page says in each round: what to do, how to think about it, and the next step.
  const GHOST = "pull the ice onto the golden mark, then let go";
  const HELP = [
    ["pull back, let go, and fly through the ring",
      "the dotted line shows where the ice will fly. put it through the ring", GHOST],
    ["one throw through both rings",
      "a gentler pull bends more. let the hole bend the line around itself", GHOST],
    ["one throw through all three rings, past the rock",
      "the rock blocks this side. throw the other way round the hole", GHOST],
  ];

  // ---- the world -----------------------------------------------------------
  MOTES.add({
    id: "hole",
    title: "the edge of nowhere",
    glow: "#ff9a4d",
    open(canvas, { w, h, reduced, done, from, sing, tell, found }) {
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
      // From the hole to us, and the sides of the picture, as directions near the hole.
      const roll = (look.roll * Math.PI) / 180;
      const height = (look.height * Math.PI) / 180;
      const [cr, sr, cu, su] = [Math.cos(roll), Math.sin(roll), Math.cos(height), Math.sin(height)];
      const back = [cu, 0, su];
      const right = [-sr * su, cr, sr * cu];
      const down = [cr * su, sr, -cr * cu];
      const [skyX, skyY, skyZ] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
      function turnSky(by) { // around the axis of the disc. The band is tilted
        const [c, s, ct, st] = [Math.cos(by), Math.sin(by), Math.cos(1.0), Math.sin(1.0)];
        skyX.splice(0, 3, c, -s, 0);
        skyY.splice(0, 3, s * ct, c * ct, -st);
        skyZ.splice(0, 3, s * st, c * st, ct);
      }

      // Where a place near the hole is in the picture.
      const spot = { x: 0, y: 0, behind: false };
      function see(x, y, z = 0) {
        const r = Math.sqrt(x * x + y * y + z * z);
        const sx = dot(right, x, y, z), sy = dot(down, x, y, z);
        const flat = Math.sqrt(sx * sx + sy * sy) || 1e-6;
        const p = Math.atan2(flat, dot(back, x, y, z));
        const far = Math.tan(rays.near(r, p)) * zoom;
        spot.x = hole[0] + (sx / flat) * far;
        spot.y = hole[1] + (sy / flat) * far;
        // Behind the disc if the ray crosses that before it gets there.
        const upwards = (right[2] * sx + down[2] * sy) / flat;
        spot.behind = p > Math.atan2(back[2], -upwards);
        return spot;
      }
      const onDisc = ([r, degrees]) => {
        const at = (degrees * Math.PI) / 180;
        return [r * Math.cos(at), r * Math.sin(at)];
      };
      // The place at x, y in the picture that is r away from the hole and beyond it.
      function placeAt(x, y, r) {
        const [qx, qy] = [(x - hole[0]) / zoom, (y - hole[1]) / zoom];
        const flat = Math.hypot(qx, qy);
        let p = 2.8;
        while (p > 0 && rays.near(r, p) < Math.atan(flat)) p -= 0.01;
        return [0, 1, 2].map((i) =>
          r * (Math.cos(p) * back[i] + (Math.sin(p) * (right[i] * qx + down[i] * qy)) / flat));
      }

      // ---- what JavaScript paints ---------------------------------------------
      const things = new Uint8Array(w * h * 2); // [behind the disc, in front of it] for each pixel
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, w, h, 0, gl.RG, gl.UNSIGNED_BYTE, things);
      const put = (x, y, ink, front = 1) => {
        x = Math.floor(x);
        y = Math.floor(y);
        if (x >= 0 && y >= 0 && x < w && y < h) things[(y * w + x) * 2 + front] = ink;
      };
      const tone = (first, count, v, x, y) => {
        const at = clamp(v) * (count - 1);
        return first + Math.floor(at) + ((at % 1) - 0.5 > (bayer(x, y) - 0.5) * DITHER ? 1 : 0);
      };
      function line(x0, y0, x1, y1, ink, front = 1, solid = 1) {
        const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1));
        for (let i = 0; i <= n; i++) {
          const x = Math.floor(lerp(x0, x1, i / n)), y = Math.floor(lerp(y0, y1, i / n));
          if (solid > bayer(x, y)) put(x, y, ink, front);
        }
      }
      function picture(rows, left, top, ink) { // `ink` says what each letter is
        for (let j = 0; j < rows.length; j++) {
          for (let i = 0; i < rows[j].length; i++) {
            if (rows[j][i] !== ".") put(left + i, top + j, ink(rows[j][i]));
          }
        }
      }
      function glow(x, y, size, halo = LIGHTS + 1, core = LIGHTS + 2) {
        [x, y] = [Math.floor(x), Math.floor(y)];
        const n = Math.ceil(size);
        for (let j = -n; j <= n; j++) {
          for (let i = -n; i <= n; i++) {
            const near = 1 - Math.sqrt(i * i + j * j) / size;
            if (near * 0.85 > bayer(x + i, y + j)) put(x + i, y + j, halo);
          }
        }
        for (let k = -1; k <= 1; k++) {
          put(x + k, y, core);
          put(x, y + k, core);
        }
      }

      // Sparks fly off when something bursts, and go out.
      const spark = () => ({ age: 9, x: 0, y: 0, vx: 0, vy: 0, ink: 0 });
      const sparks = Array.from({ length: reduced ? 40 : 160 }, spark);
      let nextSpark = 0;
      function burst(x, y, many, size, ink) {
        for (let i = 0; i < many; i++) {
          const turn = rand() * TAU, fast = 6 + rand() * 30;
          Object.assign(sparks[nextSpark++ % sparks.length], {
            x: x + Math.cos(turn) * size, y: y + Math.sin(turn) * size,
            vx: Math.cos(turn) * fast, vy: Math.sin(turn) * fast, age: rand() * 0.5, ink,
          });
        }
      }
      function paintSparks(dt) {
        for (const s of sparks) {
          if (s.age > 1.6) continue;
          s.age += dt;
          const slow = Math.exp(-dt * 1.8);
          s.vx *= slow;
          s.vy *= slow;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          put(s.x, s.y, s.ink + (s.age < 0.5 ? 2 : s.age < 1.1 ? 1 : 0));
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
      const moonAcross = Math.max(look.moon[0] * w, hole[0] - 0.78 * h); // not too far off in a wide window
      const moon = placeAt(moonAcross, look.moon[1] * h, MOON_AWAY);
      const moonSize = Math.max(9, look.moonSize * Math.min(w, h * 1.2));
      const POINTS = 90; // on each path
      const paths = new Float32Array(THREAD.paths * POINTS * 3);
      {
        const speed = aim(moon, [...onDisc(look.lands), 0], THREAD.takes);
        const p = new Float64Array(6);
        for (let k = 0; k < THREAD.paths; k++) {
          const off = () => (k ? 1 + (rand() - 0.5) * 2 * THREAD.spread : 1);
          p.set([...moon, speed[0] * off(), speed[1] * off(), speed[2] * off()]);
          for (let i = 0; i < POINTS; i++) {
            paths.set([p[0], p[1], p[2]], (k * POINTS + i) * 3);
            for (let n = 0; n < 4; n++) fall(p, (THREAD.takes * 1.1) / POINTS / 4);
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
        const s = see(...moon);
        const [mx, my, R] = [Math.floor(s.x), Math.floor(s.y), moonSize];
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

      // A piece of it that has come down into the disc, and lies in the way in the last round.
      function paintRock(x, y, size) {
        const far = Math.hypot(hole[0] - x, hole[1] - y);
        const [bx, by] = [(hole[0] - x) / far, (hole[1] - y) / far];
        const n = Math.ceil(size) + 2;
        for (let j = -n; j <= n; j++) {
          for (let i = -n; i <= n; i++) {
            const d = Math.hypot(i, j) || 1;
            const edge = size * (0.92 + 0.26 * noise((i / d) * 1.7, (j / d) * 1.7, 7));
            if (d > edge + 1) continue;
            const light = 0.3 + (0.62 * (i * bx + j * by)) / size + 0.4 * noise(i * 0.28, j * 0.28, 3);
            put(x + i, y + j, d > edge ? ROCKS : ROCKS + 1 + Math.round(clamp(light) * (ROCK.length - 2)));
          }
        }
      }

      // ---- flying ----------------------------------------------------------------
      // A whole flight is worked out at once, for the line and for the ice itself, so that the
      // ice always does what the line says. sx, sy: in the picture, long: the way so far there.
      const LONG = 900;
      const newFlight = () => ({
        n: 0, pull: [0, 0], end: "", at: 0, flies: false,
        x: new Float32Array(LONG), y: new Float32Array(LONG), pace: new Float32Array(LONG),
        sx: new Float32Array(LONG), sy: new Float32Array(LONG), long: new Float32Array(LONG),
        near: [0, 0, 0], where: [0, 0, 0], through: [-1, -1, -1], // for each ring: how near, and where
      });
      const body = new Float64Array(6);
      const strength = (much) => clamp((much - SLING.least) / (SLING.most - SLING.least));
      function plan(flight, pull) {
        const much = Math.hypot(...pull);
        const [x0, y0] = onDisc(boat.at);
        // The direction on the disc that goes, in the picture, straight against the pull.
        const s = see(x0, y0), sx = s.x, sy = s.y;
        see(x0 + 0.05, y0);
        const [ax, ay] = [s.x - sx, s.y - sy];
        see(x0, y0 + 0.05);
        const [bx, by] = [s.x - sx, s.y - sy];
        const turned = ax * by - bx * ay;
        const gx = (bx * pull[1] - by * pull[0]) / turned, gy = (ay * pull[0] - ax * pull[1]) / turned;
        const speed = lerp(...SLING.speed, strength(much)) / Math.hypot(gx, gy);
        body.set([x0, y0, 0, gx * speed, gy * speed, 0]);

        let long = 0, swept = 0, turn = Math.atan2(y0, x0), n = 0;
        flight.end = "melted";
        flight.pull = [...pull];
        for (; n < LONG; n++) {
          see(body[0], body[1]);
          if (n) long += Math.hypot(s.x - flight.sx[n - 1], s.y - flight.sy[n - 1]);
          flight.x[n] = body[0];
          flight.y[n] = body[1];
          flight.sx[n] = s.x;
          flight.sy[n] = s.y;
          flight.long[n] = long;
          const r = Math.hypot(body[0], body[1]);
          const dt = Math.min(0.5, 0.0167 * r ** 1.5);
          flight.pace[n] = n ? (long - flight.long[n - 1]) / dt : 0;
          if (r < 1.5) flight.end = "swallowed";
          if (rock && Math.hypot(s.x - rock.x, s.y - rock.y) < rock.size + 1) flight.end = "rock";
          if (flight.end !== "melted" || r > DISC.outer + 0.5 || Math.abs(swept) > 6) break;
          fall(body, dt);
          const now = Math.atan2(body[1], body[0]);
          swept += wrap(now - turn);
          turn = now;
        }
        flight.n = Math.min(n + 1, LONG);
        return flight;
      }
      const wrap = (turn) => turn - Math.round(turn / TAU) * TAU;

      // How good a flight is, looked at `until` there: [rings, from 0 to 1 for the whole].
      function judge(flight, until = Infinity) {
        let count = 0, next = 0;
        rings.forEach((ring, k) => {
          flight.near[k] = 1e9;
          flight.through[k] = -1;
          for (let i = 0; i < flight.n && flight.long[i] <= until; i++) {
            const d = Math.hypot(flight.sx[i] - ring.x, flight.sy[i] - ring.y);
            if (d < flight.near[k]) [flight.near[k], flight.where[k]] = [d, i];
          }
          if (flight.near[k] <= ringSize()) {
            flight.through[k] = flight.where[k];
            count++;
          } else next = Math.max(next, 0.8 * clamp(1 - (flight.near[k] - ringSize()) / 60));
        });
        return [count, count === rings.length ? 1 : (count + next) / rings.length];
      }

      // ---- the course ---------------------------------------------------------------
      const OF = look.rounds.length;
      let round = done ? OF : Math.min(from || 0, OF - 1);
      let rings = []; // { x, y, lit: from 0 to 1, by the line or the ice, been: the last throw went through }
      let rock = null;
      let born = 0; // seconds since this round began. Below 0 it is still a party
      let misses = 0;
      let rockHits = 0;
      let best = 0; // how far the best throw came, from 0 to 1
      let helped = 0; // how much help the page shows
      const ringSize = () => Math.min(RING.most, RING.size + RING.more * Math.floor(misses / 3));
      function setUp(which, wait) {
        const course = look.rounds[which];
        rings = course.rings.map((place) => {
          const s = see(...onDisc(place));
          return { x: Math.floor(s.x), y: Math.floor(s.y), lit: 0, been: false };
        });
        rock = null;
        if (course.rock) {
          const s = see(...onDisc(course.rock));
          rock = { x: Math.floor(s.x), y: Math.floor(s.y), size: course.rock[2] * Math.min(1, zoom / 380) };
        }
        born = -wait;
        misses = best = tried = rockHits = 0;
      }

      const scale = zoom / 380; // of this window to the one that lengths are given for
      const boat = { at: [...look.boat], x: 0, y: 0, lamp: !!done, sails: done ? 1 : 0 };
      const ice = { pull: null, near: false, ready: 1, waits: 0 };
      let aimed = newFlight(); // what the line shows
      let flown = newFlight(); // the ice in the air
      const trails = [newFlight(), newFlight(), newFlight()]; // the last throws, newest first
      let tried = 0; // how many of them there are
      let lineRings = 0;
      let lineGood = 0;

      function letGo() {
        if (flown.flies) { // no need to wait for the last one, unless it is a good one
          if (round < OF && judge(flown)[1] === 1) return solved();
          landed();
        }
        if (born < 0 || Math.hypot(...ice.pull) < SLING.least) return;
        plan(flown, ice.pull);
        judge(flown);
        flown.flies = true;
        flown.at = 0;
        ice.ready = 0;
        for (const ring of rings) ring.been = false;
      }
      function fly(dt) {
        if (!flown.flies) return;
        let time = dt;
        while (time > 0 && flown.at < flown.n - 1) {
          const i = ++flown.at;
          const x = flown.sx[i], y = flown.sy[i];
          const hidden = x < -20 || y < -20 || x > w + 20 || y > h + 20 ? 4 : 1;
          time -= (flown.long[i] - flown.long[i - 1]) /
            (clamp(flown.pace[i] * 28, PACE.slow * scale, PACE.fast * scale) * hidden);
          const step = Math.hypot(flown.x[i] - flown.x[i - 1], flown.y[i] - flown.y[i - 1]);
          warm(flown.x[i], flown.y[i], step * 0.9); // it ploughs a furrow of light
          rings.forEach((ring, k) => {
            if (flown.through[k] !== i) return;
            ring.been = true;
            ring.lit = 1;
            burst(ring.x, ring.y, 10, ringSize(), LIGHTS);
            sing(NOTES[rings.filter((r) => r.been).length]);
          });
          if (round < OF && rings.every((ring) => ring.been)) return solved();
        }
        paintIce();
        if (flown.at >= flown.n - 1) landed();
      }
      function landed() {
        flown.flies = false;
        const i = flown.n - 1;
        if (flown.end === "swallowed") gulping = 1.2;
        if (flown.end === "rock") {
          burst(flown.sx[i], flown.sy[i], 24, 2, ICES);
          rockHits++;
        }
        if (round === OF) return;
        best = Math.max(best, judge(flown)[1]);
        misses++;
        tell("bad");
        trails.unshift(flown);
        flown = trails.pop();
        flown.flies = false;
        tried = Math.min(3, tried + 1);
      }

      // All of them in one throw. The rings burst, and the light slips on to the next round.
      function solved() {
        flown.flies = false;
        for (const ring of rings) burst(ring.x, ring.y, 36, ringSize(), LIGHTS);
        for (const place of look.rounds[round].rings) warm(...onDisc(place), 1.5);
        cheer = 1;
        round++;
        if (round < OF) {
          light.from = [light.x, light.y];
          light.moves = 0;
          setUp(round, PARTY);
        } else {
          light.home = 0;
          rings = [];
          rock = null;
          tried = 0;
        }
      }

      function paintRings(t, dt) {
        const size = ringSize() * smooth(-0.5, 0.3, born);
        rings.forEach((ring, k) => {
          const hit = flown.flies ? ring.been : ice.pull ? aimed.through[k] >= 0 : false;
          const goal = hit ? 1 : ring.been || round === OF ? 0.5 : 0;
          ring.lit += (goal - ring.lit) * (1 - Math.exp(-dt * (goal > ring.lit ? 18 : 5)));
          if (size < 2) return;
          const wide = ring.lit > 0.7 ? 1.3 : 0.8;
          const n = Math.ceil(size) + 4;
          for (let j = -n; j <= n; j++) {
            for (let i = -n; i <= n; i++) {
              const d = Math.hypot(i, j), off = Math.abs(d - size);
              const x = ring.x + i, y = ring.y + j;
              if (off < wide) {
                // A ring that nothing goes through yet is dashed, and turns.
                const dash = (Math.atan2(j, i) / TAU) * 9 + 9 + t * 0.25 * calm;
                if (ring.lit > 0.25 || dash % 1 < 0.64) put(x, y, LIGHTS + (ring.lit > 0.7 ? 2 : 1));
                else put(x, y, ROCKS + 1);
              } else if (off < wide + 2) put(x, y, ROCKS);
              else if (d < size && ring.lit < 0.25 && bayer(x, y) < 0.3) put(x, y, ROCKS + 2);
              else if (d < size && ring.lit * 0.5 * (d / size) ** 2 > bayer(x, y)) put(x, y, LIGHTS + 1);
            }
          }
        });
      }

      // Two pixels wide and high, with a shadow, so that it can be seen on anything.
      function blob(x, y, ink) {
        for (let j = 0; j < 3; j++) {
          for (let i = 0; i < 3; i++) put(x + i, y + j, i < 2 && j < 2 ? ink : ROCKS);
        }
      }
      // Dots along a flight, `apart` from each other, that move along with `shift`.
      function dots(flight, until, apart, shift, paint) {
        let next = shift % apart;
        for (let i = 0; i < flight.n && flight.long[i] <= until; i++) {
          if (flight.long[i] < next) continue;
          next += apart;
          paint(Math.floor(flight.sx[i]), Math.floor(flight.sy[i]), flight.long[i]);
        }
      }
      function paintTrails() {
        // The newest is a whole line, the older ones are dots. All with a dark rim.
        for (let k = tried - 1; k >= 0; k--) {
          const wide = k ? 1 : 2, apart = [1, 7, 11][k];
          const paint = (from, to, ink) => dots(trails[k], Infinity, apart, 0, (x, y) => {
            for (let j = from; j < to; j++) for (let i = from; i < to; i++) put(x + i, y + j, ink);
          });
          paint(-1, wide + 1, ROCKS);
          paint(0, wide, ICES + (k < 2 ? 1 : 0));
        }
        if (!tried || ice.pull || flown.flies) return;
        // By how much the last one missed the next ring: dashes from it to there.
        const { near, where, sx, sy } = trails[0];
        let k = -1;
        rings.forEach((ring, i) => {
          if (!ring.been && near[i] < 90 && (k < 0 || near[i] < near[k])) k = i;
        });
        if (k < 0) return;
        const [x, y, ring] = [sx[where[k]], sy[where[k]], rings[k]];
        for (let s = 4; s < near[k] - ringSize() - 2; s += 5) {
          blob(lerp(x, ring.x, s / near[k]), lerp(y, ring.y, s / near[k]), LIGHTS + 2);
        }
      }

      // The line that shows where the ice will fly.
      function paintLine(t) {
        if (!ice.pull || Math.hypot(...ice.pull) < SLING.least) return (lineRings = lineGood = 0);
        const [x, y] = aimed.pull;
        if (x !== ice.pull[0] || y !== ice.pull[1] || round === OF) plan(aimed, ice.pull);
        // Always equally long, unless the flight ends sooner.
        const shown = round < OF ? look.rounds[round].line * scale : Infinity;
        const [count, good] = judge(aimed, shown);
        if (count > lineRings) sing(NOTES[count]);
        [lineRings, lineGood] = [count, good];
        dots(aimed, shown, 8, t * 14 * calm, (x, y, long) => {
          if (long > shown - 40) put(x, y, ICES + 2); // it goes on from here
          else blob(x, y, ICES + 2);
        });
      }

      // ---- the boat and its ice ---------------------------------------------------------
      // The ice hangs at the bow. Its place is where every flight begins.
      function paintBoat(t, dt) {
        boat.at[1] += (360 / SAILING) * boat.sails * calm * dt;
        const [x, y] = onDisc(boat.at);
        const s = see(x, y);
        [boat.x, boat.y] = [Math.floor(s.x), Math.floor(s.y)];
        boat.small = Math.hypot(x - AWAY * back[0], y) > 19;
        boatPicture(t);
      }
      function boatPicture(t) {
        const rocks = Math.round(Math.sin(t * 0.8) * 0.8);
        const ink = (c) => (c === "L" ? ROCKS + 2 : (boat.lamp && c > "3" ? GLOWS + 2 : ROCKS - 1) + +c);
        if (boat.small) picture(SMALL_BOAT, boat.x - 5, boat.y - 4, ink);
        else picture(BOAT, boat.x - 29, boat.y - 15 + rocks, ink);
        if (!boat.lamp) return;
        const [left, up] = boat.small ? [5, 1] : [29, 1 - rocks];
        glow(boat.x - left, boat.y - up, 4 + Math.sin(t * 1.3) * 0.6, GLOWS + 7, GLOWS + 9);
      }
      function paintPiece(x, y) {
        for (let j = -6; j <= 6; j++) {
          for (let i = -6; i <= 6; i++) if (Math.hypot(i, j) < 6) put(x + i, y + j, ROCKS);
        }
        picture(PIECE, x - 3, y - 3, (c) => ICES + +c);
      }
      function circle(x, y, size, wide, ink, solid = 1) {
        const n = Math.ceil(size + wide) + 1;
        for (let j = -n; j <= n; j++) {
          for (let i = -n; i <= n; i++) {
            const off = Math.abs(Math.hypot(i, j) - size);
            if (off < wide && solid > bayer(x + i, y + j)) put(x + i, y + j, ink);
            else if (off < wide + 1 && solid === 1) put(x + i, y + j, ROCKS);
          }
        }
      }
      function paintSling(t, dt) {
        if (born > -0.3) ice.ready = Math.min(1, ice.ready + dt / 0.4);
        const good = round < OF && helped >= 2 && !flown.flies && look.rounds[round].good;
        if (good) { // where the ice has to be pulled to
          const [x, y] = [boat.x + good[0], boat.y + good[1]];
          line(boat.x, boat.y, x, y, LIGHTS + 1, 1, 0.4);
          circle(x, y, 9 + Math.sin(t * 3), 1, LIGHTS + 2);
        }
        if (ice.ready < 1 || light.home >= 0) return;
        if (ice.pull) {
          const [x, y] = [Math.round(boat.x + ice.pull[0]), Math.round(boat.y + ice.pull[1])];
          const [bow, stern] = boat.small ? [1, 5] : [11, 27];
          // How hard it is pulled can be seen: from pale over gold to orange, with a tick for every
          // bit. A small circle stays where the last pull ended.
          const much = Math.hypot(...ice.pull);
          const s = strength(much);
          const ink = s < 0.33 ? ICES + 2 : s < 0.66 ? LIGHTS + 1 : GLOWS + 6;
          for (const end of [bow, stern]) {
            line(boat.x - end, boat.y, x, y + 1, ROCKS);
            line(boat.x - end, boat.y - 1, x, y, ink);
          }
          const [ax, ay] = [ice.pull[0] / much, ice.pull[1] / much];
          for (let d = 9; d < much - 8; d += 7) {
            const [px, py] = [boat.x + ax * d, boat.y + ay * d];
            line(px - ay * 4, py + ax * 4 + 1, px + ay * 4, py - ax * 4 + 1, ROCKS);
            line(px - ay * 4, py + ax * 4, px + ay * 4, py - ax * 4, ink);
          }
          boatPicture(t);
          if (tried) {
            const [lx, ly] = trails[0].pull;
            circle(Math.round(boat.x + lx), Math.round(boat.y + ly), 4, 0.8, ICES + 1);
          }
          paintPiece(x, y);
          circle(x, y, 8, 1, ink);
          return;
        }
        const y = boat.y + Math.round(Math.sin(t * 1.1));
        // A strong gold ring that breathes says: take hold of this. And dots that run backwards say
        // what to do with it, away from the hole.
        ice.waits = flown.flies ? 0 : ice.waits + dt;
        if (ice.waits > 1 && !good && round < OF) {
          const far = Math.hypot(boat.x - hole[0], boat.y - hole[1]);
          const [ax, ay] = [(boat.x - hole[0]) / far, (boat.y - hole[1]) / far];
          const way = ((t * 0.55 * calm) % 1) * 1.5;
          for (let s = 15; s < 15 + 25 * Math.min(1, way); s += 5) {
            blob(Math.round(boat.x + ax * s), Math.round(y + ay * s), LIGHTS + 2);
          }
          if (way > 1) circle(Math.round(boat.x + ax * 42), Math.round(y + ay * 42), 4, 0.8, LIGHTS + 2);
        }
        paintPiece(boat.x, y);
        if (round === OF) circle(boat.x, y, 8, 0.8, LIGHTS + 1, ice.near ? 0.9 : 0.4);
        else circle(boat.x, y, ice.near ? 10 : 9 + Math.sin(t * 2.4), ice.near ? 1.5 : 1, LIGHTS + 1);
      }
      function paintIce() { // in the air, with a tail that the hole draws out
        const { sx, sy, x, y, at, long } = flown;
        const tail = 16 + 90 / Math.hypot(x[at], y[at]);
        for (let i = at; i > 0 && long[at] - long[i] < tail; i--) {
          const s = (long[at] - long[i]) / tail;
          const ink = s < 0.25 ? ICES + 2 : GLOWS + 10 - Math.floor(s * 4);
          line(sx[i - 1], sy[i - 1], sx[i], sy[i], ink);
          if (s < 0.3) line(sx[i - 1], sy[i - 1] + 1, sx[i], sy[i] + 1, ink);
        }
        picture(PIECE, Math.floor(sx[at]) - 3, Math.floor(sy[at]) - 3, () => ICES + 2);
      }

      // ---- the light -------------------------------------------------------------------
      // It waits in the last ring of each round. In the end it comes free, goes around the hole to
      // the boat, and sails away with it.
      const light = { x: 0, y: 0, from: null, moves: 1, home: -1 };
      function moveLight(t, dt) {
        if (light.home < 0) {
          const ring = rings.at(-1);
          light.moves = Math.min(1, light.moves + dt / 1.3);
          const s = smooth(0, 1, light.moves);
          const [x, y] = light.from || [ring.x, ring.y];
          light.x = lerp(x, ring.x, s);
          light.y = lerp(y, ring.y, s) - Math.sin(s * Math.PI) * 24;
          glow(light.x, light.y, 6.5 + Math.sin(t * 1.7) * 0.8 + (1 - light.moves) * 3);
          return;
        }
        light.home += dt;
        const [r0, turn0] = look.rounds[OF - 1].rings.at(-1);
        const way = ((boat.at[1] - turn0) % 360 + 360) % 360;
        const go = clamp((light.home - HOME.bright) / HOME.flight);
        const where = (s) => see(...onDisc([lerp(r0, boat.at[0], s * s), turn0 + way * s]));
        const now = smooth(0, 1, go) * 0.6 + go * 0.4;
        // Its golden arc, which fades once it is there.
        const old = smooth(HOME.bright + HOME.flight, HOME.bright + HOME.flight + HOME.sail, light.home);
        let [px, py] = [-1, -1];
        for (let k = 0; go > 0 && k <= 80; k++) {
          const s = where((now * k) / 80);
          if (k) {
            const solid = (0.35 + k / 80) * (1 - old);
            line(px, py - 1, s.x, s.y - 1, LIGHTS, 1, solid * 0.7);
            line(px, py + 1, s.x, s.y + 1, LIGHTS + 1, 1, solid * 0.8);
            line(px, py, s.x, s.y, LIGHTS + 2, 1, solid);
          }
          [px, py] = [s.x, s.y];
        }
        if (go < 1) {
          const s = where(now);
          [light.x, light.y] = [s.x, s.y];
          if (go > 0) warm(...onDisc([lerp(r0, boat.at[0], now * now), turn0 + way * now]), dt * 5);
        } else {
          [light.x, light.y] = [boat.x - 21, boat.y - 18];
          boat.sails = Math.min(1, boat.sails + dt / 2);
        }
        glow(light.x, light.y, 6 + 6 * smooth(0, HOME.bright, light.home) + Math.sin(t * 1.7));
        if (light.home < HOME.bright + HOME.flight + HOME.sail) return;
        light.home = -1;
        light.gone = true;
        boat.lamp = true;
        hangUp();
        found(light.x, light.y);
      }
      // When all is done the rings stay, and one can go on throwing for the fun of it.
      function hangUp() {
        setUp(OF - 1, 0.5);
        rock = null;
      }

      // The gold of every round that is solved stays, and drifts along with the boat's lane.
      const gold = Array.from({ length: 90 }, () => [
        look.boat[0] + (rand() + rand() - 0.7) * 0.9, rand() * TAU, rand(),
      ]);
      let golden = round / OF;
      function paintGold(t, dt) {
        golden += (round / OF - golden) * (1 - Math.exp(-dt / 3));
        for (const g of gold) {
          g[1] += (CLOCK * calm * dt) / Math.sqrt(2 * g[0] ** 3);
          if (g[2] > golden) continue;
          const s = see(g[0] * Math.cos(g[1]), g[0] * Math.sin(g[1]));
          put(s.x, s.y, LIGHTS + Math.round(1 + Math.sin(t * 0.9 + g[2] * 40) * 0.9));
        }
      }

      // ---- the pointer ---------------------------------------------------------------------
      // A press anywhere takes hold of the ice, so that a finger never has to cover the line.
      let hold = null;
      function press(x, y) {
        if (light.home >= 0) return; // the boat is busy
        hold = [x, y];
        ice.pull = [0, 0];
      }
      function follow(pointer) {
        ice.near = !!pointer && Math.hypot(pointer.x - boat.x, pointer.y - boat.y) < 30;
        if (!hold) return;
        if (pointer && pointer.down) {
          const [x, y] = [pointer.x - hold[0], pointer.y - hold[1]];
          const less = Math.min(1, SLING.most / (Math.hypot(x, y) || 1));
          ice.pull = [x * less, y * less];
          return;
        }
        letGo();
        ice.pull = hold = null;
      }

      // A round is won, and the next one has not begun.
      const partying = () => born < 0 && round < OF;

      // ---- time -----------------------------------------------------------------------------
      if (done) hangUp();
      else setUp(round, 0);
      light.gone = !!done;
      let gulp = 0, gulping = 0; // the ring of light around the hole, after it has swallowed something
      let cheer = 0; // 1 when a round was solved just now
      let warmth = round * 0.05;
      const swirl = [0, 0, 0, 0];
      return {
        frame(t, dt, pointer) {
          born += dt;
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

          paintThread(t, dt);
          paintMoon();
          paintGold(t, dt);
          paintTrails();
          if (rock) {
            const s = see(...moon);
            const came = smooth(-PARTY, 0.6, born);
            const x = lerp(s.x, rock.x, came), y = lerp(s.y, rock.y, came) + Math.sin(came * Math.PI) * 30;
            paintRock(Math.floor(x), Math.floor(y), lerp(3, rock.size, came));
          }
          paintRings(t, dt);
          paintBoat(t, dt);
          follow(pointer);
          paintLine(t);
          paintSling(t, dt);
          fly(dt);
          if (!light.gone) moveLight(t, dt);
          paintSparks(dt);

          cheer *= Math.exp(-dt / 1.2);
          gulping *= Math.exp(-dt / 2);
          gulp += (Math.max(gulping, cheer) - gulp) * (1 - Math.exp(-dt * 4));
          const toWarm = round * 0.05 + cheer * 0.3 + (light.home >= 0 ? 0.25 : 0);
          warmth += (toWarm - warmth) * (1 - Math.exp(-dt * 1.5));
          coolDown(dt);

          gl.activeTexture(gl.TEXTURE4); // things and flares are the last two of the five textures
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RG, gl.UNSIGNED_BYTE, things);
          gl.activeTexture(gl.TEXTURE3);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, AROUND, OUT, 0, gl.RED, gl.UNSIGNED_BYTE, shown);
          const turns = (t * calm) / MEMORY;
          const age = turns % 1;
          swirl[0] = (age - (age > 0.5 ? 1 : 0)) * MEMORY * CLOCK;
          swirl[1] = (age - 0.5) * MEMORY * CLOCK;
          swirl[2] = (Math.floor(turns + 0.5) * 0.618) % 1; // a new place in the pattern each time
          swirl[3] = (Math.floor(turns) * 0.618 + 0.37) % 1;
          pic.draw({ hole, zoom, back, right, down, skyX, skyY, skyZ, swirl, warmth, gulp });
        },
        press,
        goal() {
          if (round === OF || partying()) return { round: partying() ? round - 1 : OF, of: OF, part: 1 };
          return { round, of: OF, part: lineGood ? lineGood * 0.95 : best };
        },
        help(level) {
          if (round === OF || partying()) return "";
          helped = level;
          if (rockHits > 2) level = Math.max(level, 1);
          return HELP[round][Math.min(level, HELP[round].length - 1)];
        },
        demo(level) {
          if (round === OF || (level < 2 && round > 0)) return null;
          const [x, y] = look.rounds[round].good;
          const end = [boat.x + x, boat.y + y];
          return [[boat.x, boat.y], [boat.x, boat.y, true], [...end, true], [...end, false]];
        },
        close() {
          gl.getExtension("WEBGL_lose_context")?.loseContext();
        },
      };
    },
  });
})();
