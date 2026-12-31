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
    moon: [0.17, 0.25], moonSize: 0.05, lands: [9, -38], boat: [12, -14],
  };
  const UPRIGHT = {
    size: 0.17, at: [0.56, 0.36], roll: -40, height: 15,
    moon: [0.22, 0.17], moonSize: 0.055, lands: [9, -38], boat: [12, -10],
  };

  const AWAY = 20; // how far we are from the hole
  const DISC = { inner: 2.7, outer: 15 };
  const CLOCK = 3; // how fast the disc turns
  const MEMORY = 44; // seconds until a swirl in the disc has been replaced by a new one
  const COOLING = 6; // seconds in which a flare in the disc fades to a third
  const SKY_SWING = { from: 5.45, to: 6.45, seconds: 420 }; // the milky band passes behind the hole
  const DRIFT = { around: 0.09, up: 0.035, seconds: 73 }; // our own slow swaying, in radians
  const LEAN = { around: 0.5, up: 0.24, drag: 0.004, hover: 0.0011, pull: 4, back: 10 };

  const MOON_AWAY = 13.5; // from the hole
  const THREAD = { grains: 260, paths: 9, takes: 70, spread: 0.05 };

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
  const SINKS = 0.008; // how much of an orbit it loses in a second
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
  const INK = [...STAR, ...ROCK, ...DUST]; // what JavaScript paints with, counted from 1
  const [STARS, ROCKS, GLOWS] = [1, 1 + STAR.length, 1 + STAR.length + ROCK.length];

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
    uniform sampler2D rays, dust, sky, flares;
    uniform sampler2D things; // colours painted by JavaScript: x behind the disc, y in front
    ${palette("SKY", SKY)}
    ${palette("DUST", DUST)}
    const vec3 INK[${INK.length}] = ${list(INK)};

    const float EDGE = ${EDGE.toFixed(6)};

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
      float near = smoothstep(0.0, 0.05, row);
      float rim = 1.0 - smoothstep(0.35, 1.0, row);
      float thick = smoothstep(0.3, 0.6, d.x + rim * 0.6 - 0.3);
      float heat = 1.15 * pow(3.0 / r, 1.3) * (0.35 + 1.1 * d.x);
      heat *= 1.0 + 0.6 * smoothstep(0.62, 0.95, d.y);
      heat *= 1.0 - 0.6 * smoothstep(0.55, 0.2, d.y);
      heat = (heat + flare * (0.4 + 0.8 * d.x)) * pow(shift, 1.7);
      return vec2(1.0 - exp(-1.5 * heat), max(thick * near, flare * 2.0));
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
        paint = skyTone(0.12 + 0.88 * light, dither);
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
    const [x, y, z] = [p[i], p[i + 1], p[i + 2]];
    const r = Math.sqrt(x * x + y * y + z * z);
    const pull = (-0.5 * dt) / (Math.max(r - 1, 0.2) ** 2 * r);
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
    for (let round = 0; round < 12; round++) {
      const off = miss(speed);
      if (Math.hypot(...off) < 0.01) break;
      const matters = [0, 1, 2].map((i) => {
        const v = speed.slice();
        v[i] += 1e-3;
        return miss(v).map((m, k) => (m - off[k]) / 1e-3);
      });
      const all = det(...matters);
      if (Math.abs(all) < 1e-6) break;
      const less = off.map((m) => -m * 0.8);
      const change = [0, 1, 2].map((i) => det(...matters.map((m, k) => (k === i ? less : m))) / all);
      const big = Math.max(1, Math.hypot(...change) / 0.15);
      for (let i = 0; i < 3; i++) speed[i] += change[i] / big;
    }
    return speed;
  }

  // ---- the world -----------------------------------------------------------
  MOTES.add({
    id: "hole",
    title: "a slow fall",
    glow: "#ef9742",
    open(canvas, { w, h, reduced }) {
      const pic = shader(canvas, SOURCE);
      const { gl } = pic;
      const look = h > w ? UPRIGHT : WIDE;
      const rays = followRays();
      const zoom = (look.size * Math.min(w, h * 1.2)) / Math.tan(EDGE);
      const hole = [look.at[0] * w, look.at[1] * h];
      const rand = random(21);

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
      pic.texture("things", empty, 1, 1); // the last one, so that it stays the chosen one

      // ---- where we are, and how to see things from there --------------------
      const roll = (look.roll * Math.PI) / 180;
      const [back, right, down] = [[1, 0, 0], [0, 1, 0], [0, 0, -1]];
      const skyX = [1, 0, 0], skyY = [0, 1, 0], skyZ = [0, 0, 1];
      const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
      function turnTo(around, up) {
        const [ca, sa, cu, su] = [Math.cos(around), Math.sin(around), Math.cos(up), Math.sin(up)];
        const [cr, sr] = [Math.cos(roll), Math.sin(roll)];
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

      // Where a place near the hole is in the picture.
      const spot = { x: 0, y: 0, behind: false };
      function see(x, y, z) {
        const r = Math.sqrt(x * x + y * y + z * z);
        const [sx, sy] = [dot(right, x, y, z), dot(down, x, y, z)];
        const flat = Math.sqrt(sx * sx + sy * sy) || 1e-6;
        const p = Math.atan2(flat, dot(back, x, y, z));
        const far = Math.tan(rays.near(r, p)) * zoom;
        spot.x = Math.floor(hole[0] + (sx / flat) * far);
        spot.y = Math.floor(hole[1] + (sy / flat) * far);
        // Behind the disc if the ray crosses that before it gets there.
        const upwards = (right[2] * sx + down[2] * sy) / flat;
        spot.behind = p > Math.atan2(back[2], -upwards);
        return spot;
      }
      // The place at x, y in the picture that is r away from the hole, on our side of it.
      function placeAt(x, y, r) {
        const [qx, qy] = [(x - hole[0]) / zoom, (y - hole[1]) / zoom];
        const flat = Math.hypot(qx, qy) || 1e-6;
        const a = Math.atan(flat);
        let p = 0;
        while (p < 2 && rays.near(r, p + 0.01) < a) p += 0.01;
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
      function line(x0, y0, x1, y1, ink, front) {
        const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
        for (let i = 0; i <= n; i++) {
          put(Math.round(lerp(x0, x1, i / n)), Math.round(lerp(y0, y1, i / n)), ink, front);
        }
      }

      // ---- stars -------------------------------------------------------------
      // Near the hole a star is pulled out into an arc around it, and shows a second time on the
      // other side.
      const stars = []; // [x, y, z, brightness from 0 to 1]
      while (stars.length < 900) {
        const [lon, z] = [rand() * TAU, rand() * 2 - 1];
        const flat = Math.sqrt(1 - z * z);
        if (rand() > 0.3 + Math.exp(-((z / 0.3) ** 2))) continue;
        stars.push([Math.cos(lon) * flat, Math.sin(lon) * flat, z, rand() ** 3]);
      }
      function paintStar(x, y, z, light) {
        const [sx, sy] = [dot(right, x, y, z), dot(down, x, y, z)];
        const flat = Math.sqrt(sx * sx + sy * sy) || 1e-6;
        const p = Math.atan2(flat, dot(back, x, y, z));
        if (p < 1) return; // behind us
        const ink = STARS + Math.min(3, Math.floor(light * 4));
        for (const way of light > 0.4 ? [1, -1] : [1]) {
          const a = rays.far(way > 0 ? p : TAU - p);
          const far = Math.tan(a) * zoom;
          const [cx, cy] = [(sx / flat) * way, (sy / flat) * way];
          const long = Math.min(Math.PI, ((0.5 + light * 1.3) * Math.sin(a)) / flat / far);
          const n = Math.floor(long * far + 0.3);
          if (way < 0 && n < 2) continue;
          for (let i = -n; i <= n; i++) {
            const turn = n ? (i / n) * long : 0;
            const [c, s] = [Math.cos(turn), Math.sin(turn)];
            const fade = Math.abs(i) > n * 0.6 ? 1 : 0;
            put(
              Math.floor(hole[0] + (cx * c - cy * s) * far),
              Math.floor(hole[1] + (cy * c + cx * s) * far),
              Math.max(STARS, ink - fade), 0);
          }
          if (light > 0.93 && n < 3) {
            const [px, py] = [Math.floor(hole[0] + cx * far), Math.floor(hole[1] + cy * far)];
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(px + dx, py + dy, STARS + 1, 0);
          }
        }
      }

      // ---- flares in the disc ---------------------------------------------------
      // What falls into the disc heats it there. Each row of this grid turns as fast as the dust
      // at its distance does, so a hot spot is drawn out into an arc while it cools.
      const [AROUND, OUT] = [256, 40];
      const heat = new Float32Array(AROUND * OUT);
      const turned = new Float64Array(OUT); // how far each row has turned
      const shown = new Uint8Array(AROUND * OUT);
      const rowSpeed = Array.from({ length: OUT }, (_, i) =>
        Math.sqrt(0.5 / lerp(DISC.inner, DISC.outer, (i + 0.5) / OUT) ** 3));
      function warm(x, y, much) {
        const row = ((Math.hypot(x, y) - DISC.inner) / (DISC.outer - DISC.inner)) * OUT - 0.5;
        const turn = Math.atan2(y, x);
        for (let j = Math.floor(row) - 1; j <= row + 2; j++) {
          if (j < 0 || j >= OUT) continue;
          const at = ((turn - turned[j]) / TAU) * AROUND - 0.5;
          for (let i = Math.floor(at) - 2; i <= at + 3; i++) {
            const d = ((i - at) / 1.6) ** 2 + (j - row) ** 2;
            heat[j * AROUND + ((i % AROUND) + AROUND) % AROUND] += much * Math.exp(-d);
          }
        }
      }
      function coolDown(dt) {
        const keep = Math.exp(-dt / COOLING);
        for (let j = 0; j < OUT; j++) {
          turned[j] = (turned[j] + rowSpeed[j] * CLOCK * dt) % TAU;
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
      const height = (look.height * Math.PI) / 180;
      turnTo(0, height);
      const moon = placeAt(look.moon[0] * w, look.moon[1] * h, MOON_AWAY);
      const moonSize = Math.max(8, look.moonSize * Math.min(w, h * 1.2));
      const POINTS = 90; // on each path
      const paths = new Float32Array(THREAD.paths * POINTS * 3);
      {
        const turn = (look.lands[1] * Math.PI) / 180;
        const to = [look.lands[0] * Math.cos(turn), look.lands[0] * Math.sin(turn), 0];
        const speed = aim(moon, to, THREAD.takes);
        const p = new Float64Array(7);
        for (let k = 0; k < THREAD.paths; k++) {
          const off = () => (k ? 1 + (rand() - 0.5) * 2 * THREAD.spread : 1);
          p.set([...moon, speed[0] * off(), speed[1] * off(), speed[2] * off()]);
          for (let i = 0; i < POINTS; i++) {
            paths.set([p[0], p[1], p[2]], (k * POINTS + i) * 3);
            for (let n = 0; n < 4; n++) fall(p, 0, (THREAD.takes * 1.15) / POINTS / 4);
          }
        }
      }
      const grains = Array.from({ length: THREAD.grains }, (_, i) => ({
        at: rand(), path: i % 3 ? 0 : 1 + Math.floor(rand() * (THREAD.paths - 1)), light: rand(),
      }));
      function paintThread(dt) {
        for (const g of grains) {
          g.at += (dt * CLOCK) / (THREAD.takes * 1.15);
          if (g.at >= 1) g.at -= 1;
          const f = g.at * (POINTS - 1.001);
          const i = (g.path * POINTS + Math.floor(f)) * 3;
          const part = f % 1;
          const z = lerp(paths[i + 2], paths[i + 5], part);
          const [x, y] = [lerp(paths[i], paths[i + 3], part), lerp(paths[i + 1], paths[i + 4], part)];
          if (z < 0) { // it has landed: wait on the moon for the next turn
            if (!g.landed) warm(x, y, 0.35);
            g.landed = true;
            continue;
          }
          g.landed = false;
          const s = see(x, y, z);
          put(s.x, s.y, tone(ROCKS, ROCK.length, 0.45 + 0.3 * g.light + 0.4 * g.at, s.x, s.y), s.behind ? 0 : 1);
        }
      }
      function paintMoon() {
        const s = see(moon[0], moon[1], moon[2]);
        const [mx, my, R] = [s.x, s.y, moonSize];
        const r = Math.hypot(...moon);
        const [lx, ly, lz] = [right, down, back].map((side) => -dot(side, ...moon) / r);
        for (let y = -Math.ceil(R); y <= R; y++) {
          for (let x = -Math.ceil(R); x <= R; x++) {
            const [a, b] = [(x + 0.5) / R, (y + 0.5) / R];
            const d = a * a + b * b;
            if (d > 1) continue;
            const c = Math.sqrt(1 - d);
            const light = Math.max(0, a * lx + b * ly + c * lz);
            put(mx + x, my + y, tone(ROCKS, ROCK.length, 0.1 + light * 1.1, mx + x, my + y), 1);
          }
        }
      }

      // ---- comets ----------------------------------------------------------------
      const comets = Array.from({ length: COMET.most }, () => ({
        parts: new Float64Array(COMET.parts * 7), age: 1e9,
      }));
      let nextComet = 0;
      function letGo(x, y) {
        const from = placeAt(x, y, 11);
        if (from[2] < 0.8) from[2] = 0.8;
        const turn = Math.atan2(from[1], from[0]) + 1.9;
        const speed = aim(from, [5.5 * Math.cos(turn), 5.5 * Math.sin(turn), 0], COMET.takes);
        const comet = comets[nextComet++ % COMET.most];
        comet.age = 0;
        for (let i = 0; i < COMET.parts; i++) {
          const more = 1 + (i / (COMET.parts - 1) - 0.5) * 2 * COMET.spread;
          comet.parts.set([...from, ...speed.map((v) => v * more), 1], i * 7);
        }
      }
      function paintComets(dt) {
        for (const comet of comets) {
          if (comet.age > 30) continue;
          comet.age += dt;
          const { parts } = comet;
          let [px, py, was] = [0, 0, false];
          for (let i = 0; i < parts.length; i += 7) {
            if (!parts[i + 6]) { was = false; continue; }
            for (let n = 0; n < 3; n++) fall(parts, i, (dt * COMET.clock) / 3);
            const r = Math.hypot(parts[i], parts[i + 1]);
            if (parts[i + 2] < 0) {
              parts[i + 6] = 0;
              if (r > DISC.inner && r < DISC.outer) warm(parts[i], parts[i + 1], 0.5);
              was = false;
              continue;
            }
            const s = see(parts[i], parts[i + 1], parts[i + 2]);
            const [x, y, front] = [s.x, s.y, s.behind ? 0 : 1];
            const ink = GLOWS + 11 - Math.floor(Math.abs(i / 7 / COMET.parts - 0.5) * 8);
            if (was) line(px, py, x, y, ink, front);
            else put(x, y, ink, front);
            [px, py, was] = [x, y, true];
          }
        }
      }

      // ---- time and the pointer -----------------------------------------------------
      const lean = { around: 0, up: 0, toAround: 0, toUp: 0 };
      function follow(pointer, dt) {
        if (pointer) {
          lean.toAround = clamp(lean.toAround - pointer.dx * LEAN.perPixel, -LEAN.around, LEAN.around);
          lean.toUp = clamp(lean.toUp + pointer.dy * LEAN.perPixel, -LEAN.up * 0.6, LEAN.up);
        }
        const rest = Math.exp(-dt / LEAN.back);
        lean.toAround *= rest;
        lean.toUp *= rest;
        const near = 1 - Math.exp(-dt * LEAN.pull);
        lean.around += (lean.toAround - lean.around) * near;
        lean.up += (lean.toUp - lean.up) * near;
      }

      const swirl = [0, 0, 0, 0.37];
      return {
        frame(t, dt, pointer) {
          follow(pointer, dt);
          const drift = (t / DRIFT.seconds) * TAU;
          turnTo(
            Math.sin(drift) * DRIFT.around + lean.around,
            height + Math.sin(drift * 0.73 + 1) * DRIFT.up + lean.up);
          turnSky(0.4 + t * SKY_TURNS);
          things.fill(0);
          for (const [x, y, z, light] of stars) {
            paintStar(
              x * skyX[0] + y * skyY[0] + z * skyZ[0],
              x * skyX[1] + y * skyY[1] + z * skyZ[1],
              x * skyX[2] + y * skyY[2] + z * skyZ[2], light);
          }
          paintThread(dt);
          paintMoon();
          paintComets(dt);
          coolDown(dt);

          gl.activeTexture(gl.TEXTURE4);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RG, gl.UNSIGNED_BYTE, things);
          gl.activeTexture(gl.TEXTURE3);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, AROUND, OUT, 0, gl.RED, gl.UNSIGNED_BYTE, shown);
          const age = (t / MEMORY) % 1;
          swirl[0] = (age - (age > 0.5 ? 1 : 0)) * MEMORY * CLOCK;
          swirl[1] = (age - 0.5) * MEMORY * CLOCK;
          pic.draw({ hole, zoom, back, right, down, skyX, skyY, skyZ, swirl });
        },
        press: letGo,
        close() {
          gl.getExtension("WEBGL_lose_context")?.loseContext();
        },
      };
    },
  });
})();
