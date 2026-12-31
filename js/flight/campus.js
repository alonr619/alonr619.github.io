// The campus of UC Berkeley and the streets around it, below the hills of js/flight/hills.js:
// every building where it really stands, with lit windows, red roofs on the old ones, the
// stadium with its lights on, lawns, trees, and lamps along the paths. The Campanile itself is
// in js/flight/hills.js.
//
// Where everything is comes from data/campus.js, which tools/build-campus.py makes. That is also
// where the heights are, and what a building is made of.
(function () {
  const F = Sky.flight;
  const H = F.hills;
  if (!H) return;
  const { lerp, random, unit } = Sky;
  const CAMPUS = window.CAMPUS;

  // ---- things worth tuning -----------------------------------------------
  // How much higher than in reality. The land is 2.5 times as high (UP in js/flight/hills.js),
  // but buildings that tall would all look like towers.
  const TALL = 1.7;
  const LAMPS = [[1, 0.8, 0.52], [1, 0.87, 0.64]]; // in the streets, and on the paths
  const GLOWS = [0.75, 0.55]; // and how bright those are

  // What a building is made of: the colour of its walls, how much light there is on them, what
  // windows it has (1: a home, 2: high ones, 3: rows of them, 4: all glass) and its roof.
  const MADE_OF = {
    town: [[0.62, 0.58, 0.54], 0.12, 1, [0.32, 0.33, 0.37]],
    granite: [[0.95, 0.9, 0.8], 0.62, 2, [0.62, 0.27, 0.17]],
    tiles: [[0.85, 0.78, 0.67], 0.3, 1, [0.62, 0.27, 0.17]],
    brick: [[0.62, 0.3, 0.22], 0.4, 2, [0.36, 0.3, 0.3]],
    concrete: [[0.7, 0.69, 0.68], 0.2, 3, [0.42, 0.43, 0.46]],
    glass: [[0.6, 0.66, 0.74], 0.16, 4, [0.45, 0.47, 0.52]],
  };
  // Lawns, fields, running tracks and squares: the colour, and how much light there is on it.
  const GROUNDS = [
    [[0.2, 0.36, 0.16], 0.16], [[0.14, 0.42, 0.17], 0.3], [[0.6, 0.27, 0.19], 0.24],
    [[0.74, 0.67, 0.56], 0.3],
  ];

  // ---- light and windows ---------------------------------------------------
  const shader = F.program(H.AROUND + `
    in vec3 aAt, aOut; // where it is, and which way it faces
    in vec4 aInk; // its colour, and how much light there is on it
    in vec4 aWall; // metres across and up, what windows it has, and which building it is
    out vec3 vAt, vOut;
    out vec4 vInk, vWall;
    void main() {
      vAt = aAt; vOut = aOut; vInk = aInk; vWall = aWall;
      gl_Position = place(aAt - uEye);
    }`, H.AROUND + `
    in vec3 vAt, vOut;
    in vec4 vInk, vWall;
    uniform float uPixel; // of an art pixel, in radians
    out vec4 color;
    void main() {
      float moon = max(dot(vOut, uMoon), 0.0), kind = floor(vWall.z + 0.5);
      vec3 c = vInk.rgb * (vec3(0.05, 0.062, 0.115) + vec3(0.17, 0.2, 0.3) * moon);
      // The lamps down there light the walls from below.
      c += vInk.rgb * vec3(1.0, 0.84, 0.58) * vInk.a * (0.3 + 0.7 * exp(-max(vWall.y, 0.0) / 16.0));
      if (kind > 0.5 && vWall.y > 0.0) {
        // Windows are as big as they are, or two, four, eight... of them share a pixel.
        float pixel = distance(vAt, uEye) * uPixel;
        vec2 one = kind < 1.5 ? vec2(4.0, 3.4) : kind < 2.5 ? vec2(4.6, 9.0) :
          kind < 3.5 ? vec2(3.2, 3.8) : vec2(3.0, 4.2);
        one.y *= ${TALL.toFixed(2)};
        vec2 many = exp2(ceil(log2(max(pixel / one, 1.0)) - 0.35));
        vec2 spot = vWall.xy / (one * many);
        vec2 cell = floor(spot), in_ = fract(spot);
        float luck = hash(cell + vWall.w * 91.7), row = hash(vec2(cell.y, vWall.w * 57.0));
        float share = kind < 1.5 ? 0.3 : kind < 2.5 ? 0.62 : kind < 3.5 ? 0.14 + 0.5 * step(0.6, row)
          : 0.3 + 0.55 * step(0.45, row);
        // Close by there is a wall between them.
        vec2 frame = kind > 3.5 ? vec2(0.88, 0.8) : vec2(0.55, kind < 2.5 && kind > 1.5 ? 0.72 : 0.58);
        frame = mix(vec2(1.0), frame, step(many, vec2(1.0)) * step(pixel * 2.0, one.x));
        float glass = step(in_.x, frame.x) * step(in_.y, frame.y);
        float cold = step(kind < 1.5 ? 0.93 : kind < 2.5 ? 0.9 : 0.6, hash(cell * 1.3 + vWall.w * 13.0));
        vec3 ink = mix(vec3(1.0, 0.74, 0.42), vec3(0.86, 0.93, 1.0), cold);
        float strong = (0.25 + 0.65 * hash(cell * 1.7 + 3.0)) / (1.0 + 0.25 * log2(many.x * many.y));
        c = mix(c, c * 0.55, glass);
        c += ink * step(luck, share) * glass * strong;
      }
      color = vec4(aired(c, vAt), 1.0);
    }`);

  // ---- shapes --------------------------------------------------------------
  // Rings in data/campus.js are steps in metres, from corner to corner.
  function ringOf(steps, from = 0) {
    const ring = [];
    let [x, y] = [0, 0];
    for (let i = from; i < steps.length; i += 2) ring.push([(x += steps[i]), (y += steps[i + 1])]);
    return ring;
  }
  const inside = (ring, x, y) => {
    let is = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [[ax, ay], [bx, by]] = [ring[i], ring[j]];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) is = !is;
    }
    return is;
  };

  // Triangles that fill a ring, by cutting off one corner after the other.
  function fill(ring) {
    const left = ring.map((_, i) => i);
    const out = [];
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    while (left.length > 3) {
      const n = left.length;
      let cut = left.findIndex((_, i) => {
        const [a, b, c] = [left[(i + n - 1) % n], left[i], left[(i + 1) % n]].map((k) => ring[k]);
        if (cross(a, b, c) <= 0) return false;
        return left.every((k) => {
          const p = ring[k];
          return p === a || p === b || p === c ||
            cross(a, b, p) < 0 || cross(b, c, p) < 0 || cross(c, a, p) < 0;
        });
      });
      if (cut < 0) cut = 0;
      out.push(left[(cut + n - 1) % n], left[cut], left[(cut + 1) % n]);
      left.splice(cut, 1);
    }
    return [...out, ...left];
  }

  const [WEST, SOUTH, EAST, NORTH] = CAMPUS.patch;
  const campus = ringOf(CAMPUS.campus);

  function* make({ land, lamp, line, clump, pile, solids }) {
    const dice = random(83);
    const solid = pile(shader, { aAt: 3, aOut: 3, aInk: 4, aWall: 4 });
    solids.push([shader, solid]);
    const NONE = [0, -1, 0, 0]; // no windows

    // A flat face with its corners in order, seen from the side where they go left around.
    function face(points, ink, walls = null) {
      const [a, b, c] = points;
      const [u, v] = [b, c].map((p) => p.map((n, i) => n - a[i]));
      const out = unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
      const first = solid.count;
      points.forEach((p, i) => solid.add(p, out, ink, walls ? walls[i] : NONE));
      for (let i = 2; i < points.length; i++) solid.index.push(first, first + i - 1, first + i);
    }
    // Something level, or as high as `up` says at every corner.
    function level(ring, up, ink) {
      const first = solid.count;
      for (const [x, y] of ring) solid.add([x, y, up(x, y)], [0, 0, 1], ink, NONE);
      for (const i of fill(ring)) solid.index.push(first + i);
    }
    // Walls around a ring, from below the ground to that high.
    function walls(ring, low, foot, high, ink, windows, which) {
      let along = 0;
      ring.forEach(([ax, ay], i) => {
        const [bx, by] = ring[(i + 1) % ring.length];
        const long = Math.hypot(bx - ax, by - ay);
        const [from, to] = [along, along + long];
        face([[ax, ay, low], [bx, by, low], [bx, by, high], [ax, ay, high]], ink, [
          [from, low - foot, windows, which], [to, low - foot, windows, which],
          [to, high - foot, windows, which], [from, high - foot, windows, which],
        ]);
        along += long + 7;
      });
    }
    // The ground under a building is not level: how low and how high it is.
    const footing = (ring) => {
      const all = ring.map(([x, y]) => land(x, y));
      const [low, high] = [Math.min(...all), Math.max(...all)];
      return { low: low - 4, foot: lerp(low, high, 0.5) };
    };

    // ---- buildings ---------------------------------------------------------
    const tops = new Map(); // where the roofs go
    let work = 0;
    for (const [kind, tall, ...steps] of CAMPUS.buildings) {
      const ring = ringOf(steps);
      const [wall, light, windows, roof] = MADE_OF[CAMPUS.kinds[kind]];
      const { low, foot } = footing(ring);
      const top = foot + tall * TALL;
      const shade = 0.82 + 0.36 * dice();
      walls(ring, low, foot, top, [...wall.map((n) => n * shade), light], windows, dice());
      level(ring, () => top, [...roof.map((n) => n * shade), light * 0.12]);
      for (const [x, y] of ring) tops.set(`${x},${y}`, top);
      if (tall > 45) lamp(ring[0][0], ring[0][1], top + 4, [1, 0.22, 0.16], 0.7);
      if (++work % 60 === 0) yield;
    }
    for (const [kind, , spots, triangles] of CAMPUS.roofs) {
      const at = Array.from({ length: spots.length / 3 }, (_, i) => spots.slice(i * 3, i * 3 + 3));
      const edge = at.map(([x, y]) => tops.get(`${x},${y}`)).find((n) => n !== undefined);
      if (edge === undefined) continue;
      const [, light, , roof] = MADE_OF[CAMPUS.kinds[kind]];
      for (let i = 0; i < triangles.length; i += 3) {
        face([0, 1, 2].map((k) => {
          const [x, y, up] = at[triangles[i + k]];
          return [x, y, edge + 0.4 + up * TALL * 1.25];
        }), [...roof, light * 0.16]);
      }
    }
    yield;

    // ---- lawns, fields and squares --------------------------------------------
    for (const [kind, ...steps] of CAMPUS.grounds) {
      const [ink, light] = GROUNDS[kind];
      level(ringOf(steps), (x, y) => land(x, y) + 3 + kind * 0.4, [...ink, light]);
    }
    yield;

    makeStadium();
    makeTheatre();
    yield;

    // ---- lamps and trees --------------------------------------------------------
    const each = (list, fn) => {
      let [x, y] = [0, 0];
      for (let i = 0; i < list.length; i += 3) fn((x += list[i]), (y += list[i + 1]), list[i + 2]);
    };
    each(CAMPUS.lamps, (x, y, kind) =>
      lamp(x, y, land(x, y) + (kind ? 8 : 14), LAMPS[kind], GLOWS[kind] * (0.6 + 0.7 * dice()),
        { room: kind ? 24 : -36 }));
    yield;
    each(CAMPUS.trees, (x, y, tall) => {
      const wide = tall * 0.42;
      clump([x, y, land(x, y) + tall * TALL * 0.55], wide, 34, 2.3, dice, 0.85, TALL);
    });

    // International House has a tower with a dome.
    const [hx, hy] = [-1097, 194];
    const hz = land(hx, hy) + 20 * TALL;
    dome(hx, hy, hz, 7, 13, [0.62, 0.5, 0.36, 0.4]);
    lamp(hx, hy, hz + 28, [1, 0.8, 0.5], 0.7);

    // ---- a tower with a dome ------------------------------------------------------
    function dome(x, y, z, wide, tall, ink) {
      const SIDES = 10;
      const ring = (r) => Array.from({ length: SIDES }, (_, i) => {
        const a = (i / SIDES) * Math.PI * 2;
        return [x + Math.cos(a) * r, y + Math.sin(a) * r];
      });
      walls(ring(wide), z - 8, z - 8, z + tall, MADE_OF.tiles[0].concat(0.5), 2, dice());
      const levels = [0, 0.35, 0.7, 0.92, 1].map((t) => [
        ring(Math.max(0.2, wide * Math.sqrt(1 - t * t))), z + tall + wide * 1.5 * t]);
      for (let k = 1; k < levels.length; k++) {
        const [[a, low], [b, high]] = [levels[k - 1], levels[k]];
        for (let i = 0; i < SIDES; i++) {
          const j = (i + 1) % SIDES;
          face([[...a[i], low], [...a[j], low], [...b[j], high], [...b[i], high]], ink);
        }
      }
    }

    // ---- Memorial Stadium: a big oval, with its lights on --------------------------
    function makeStadium() {
      const { rim, inside: floor, field } = CAMPUS.stadium;
      const [outer, inner, turf] = [ringOf(rim), ringOf(floor), ringOf(field)];
      const mid = [0, 1].map((k) => turf.reduce((sum, p) => sum + p[k], 0) / turf.length);
      const ground = Math.max(...inner.map(([x, y]) => land(x, y)), land(...mid)) + 3;
      // How far it is from the middle to a ring, in some direction.
      const reach = (ring, a) => {
        const [dx, dy] = [Math.cos(a), Math.sin(a)];
        let far = 0;
        ring.forEach(([ax, ay], i) => {
          const [bx, by] = ring[(i + 1) % ring.length];
          const [px, py, qx, qy] = [ax - mid[0], ay - mid[1], bx - ax, by - ay];
          const n = dx * qy - dy * qx;
          if (!n) return;
          const [t, s] = [(px * qy - py * qx) / n, (px * dy - py * dx) / n];
          if (t > far && s >= 0 && s <= 1) far = t;
        });
        return far;
      };
      const PARTS = 80;
      const ROWS = 9;
      const highest = (a) => 34 - 7 * Math.cos(a); // the west side is higher
      const spot = (i, t) => {
        const a = (i / PARTS) * Math.PI * 2;
        const r = lerp(reach(inner, a), reach(outer, a), t);
        const up = ground + 2 + (highest(a) - 2) * t ** 1.15;
        return [mid[0] + Math.cos(a) * r, mid[1] + Math.sin(a) * r, up];
      };
      for (let i = 0; i < PARTS; i++) {
        for (let k = 0; k < ROWS; k++) {
          // Benches in blue and grey, and stairs in between.
          const stairs = i % 5 === 0;
          const seat = k % 2 ? [0.3, 0.36, 0.52] : [0.4, 0.45, 0.58];
          const ink = stairs ? [0.62, 0.62, 0.62] : seat;
          const [t, u] = [k / ROWS, (k + 1) / ROWS];
          face([spot(i + 1, t), spot(i, t), spot(i, u), spot(i + 1, u)].reverse(),
            [...ink, 0.42 - 0.16 * t]);
        }
        const [a, b] = [spot(i, 1), spot(i + 1, 1)];
        const low = Math.min(land(a[0], a[1]), land(b[0], b[1])) - 6;
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const wall = [[a[0], a[1], low], [b[0], b[1], low], b, a];
        face(wall, [...MADE_OF.granite[0], 0.5], wall.map(([, , z], n) =>
          [(i + (n === 1 || n === 2 ? 1 : 0)) * long, z - low - 6, 2, 0.31]));
      }
      level(inner, () => ground, [0.1, 0.3, 0.14, 0.4]);

      // The field: its long sides first, then a line every ten yards.
      const long = Math.hypot(turf[1][0] - turf[0][0], turf[1][1] - turf[0][1]) >
        Math.hypot(turf[2][0] - turf[1][0], turf[2][1] - turf[1][1]);
      const [a, b, c, d] = long ? turf : [...turf.slice(1), turf[0]];
      const on = (s, t, up = 0.6) => [0, 1].map((k) =>
        lerp(lerp(a[k], b[k], s), lerp(d[k], c[k], s), t)).concat(ground + up);
      const strip = (s0, s1, ink, t0 = 0, t1 = 1, up = 0.6) =>
        face([on(s0, t0, up), on(s1, t0, up), on(s1, t1, up), on(s0, t1, up)], ink);
      const END = 10 / 120; // yards
      for (let i = 0; i < 20; i++) {
        const s = END + (i * 5) / 120;
        strip(s, s + 5 / 120, i % 2 ? [0.12, 0.5, 0.2, 0.62] : [0.15, 0.57, 0.24, 0.62]);
      }
      strip(0, END, [0.08, 0.16, 0.5, 0.7]);
      strip(1 - END, 1, [0.08, 0.16, 0.5, 0.7]);
      strip(0.485, 0.515, [1, 0.72, 0.15, 0.7], 0.43, 0.57, 1);
      const chalk = () => [0.6, 0.66, 0.6];
      for (let i = 0; i <= 10; i++) {
        const s = END + (i * 10) / 120;
        line([on(s, 0, 1.2), on(s, 1, 1.2)], () => 0.25, chalk);
      }
      for (const t of [0, 1]) line([on(0, t, 1.2), on(1, t, 1.2)], () => 0.3, chalk);

      // The press box on the west side, and the lights on their masts.
      const box = [-0.62, -0.2, 0.2, 0.62].map((off) => Math.PI + off);
      for (let i = 0; i < 3; i++) {
        const [p, q] = [box[i], box[i + 1]].map((w) => spot((w / (Math.PI * 2)) * PARTS, 1));
        const back = (n) => [n[0] - 13, n[1]];
        const ring = [q.slice(0, 2), back(q), back(p), p.slice(0, 2)];
        walls(ring, p[2] - 2, p[2], p[2] + 20, [...MADE_OF.glass[0], 0.4], 4, 0.77);
        level(ring, () => p[2] + 20, [0.5, 0.52, 0.56, 0.1]);
      }
      for (const turn of [0.62, 1.2, 1.94, 2.52, -0.62, -1.2, -1.94, -2.52]) {
        const [x, y, z] = spot(((turn + Math.PI * 2) / (Math.PI * 2)) * PARTS, 1);
        line([[x, y, z], [x, y, z + 32]], () => 0.6, () => [0.3, 0.33, 0.4]);
        for (const [off, up] of [[-3, 32], [3, 32], [0, 36]]) {
          lamp(x + off * Math.sin(turn), y - off * Math.cos(turn), z + up, [0.94, 0.97, 1], 1.5);
        }
      }
    }

    // ---- the Greek Theatre: half a bowl of stone steps around a stage ----------------
    function makeTheatre() {
      const ring = ringOf(CAMPUS.theatre);
      const [sx, sy] = CAMPUS.stage;
      const low = land(sx, sy) + 2;
      const STEPS = 6;
      for (let k = 0; k < STEPS; k++) {
        const [t, u] = [1 - k / STEPS, 1 - (k + 1) / STEPS];
        const at = ([x, y], s) => [lerp(sx, x, s), lerp(sy, y, s)];
        const up = low + 26 * t * t;
        const ink = [...MADE_OF.granite[0].map((n) => n * (k % 2 ? 0.5 : 0.62)), 0.26];
        ring.forEach((p, i) => {
          const q = ring[(i + 1) % ring.length];
          face([[...at(p, t), up], [...at(q, t), up], [...at(q, u), low + 26 * u * u],
            [...at(p, u), low + 26 * u * u]], ink);
        });
      }
      walls(ring, low - 40, low, low + 26, [...MADE_OF.granite[0], 0.2], 0, 0);
      const wide = [[sx - 5, sy - 17], [sx + 5, sy - 17], [sx + 5, sy + 17], [sx - 5, sy + 17]];
      walls(wide, low, low, low + 20, [...MADE_OF.granite[0], 0.8], 2, 0.4);
      level(wide, () => low + 20, [0.6, 0.55, 0.48, 0.2]);
    }
  }

  H.add({
    make,
    // Are the streets, houses or towers there real ones, from data/campus.js?
    taken: (x, y, what) => what === "houses" // a few lamps between the real houses do no harm
      ? inside(campus, x, y)
      : x > WEST && x < EAST && y > SOUTH && y < NORTH,
  });
})();
