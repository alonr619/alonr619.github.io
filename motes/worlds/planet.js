// A tiny round planet you can turn in your hand, with a whole toy life on it. It is a small
// software renderer: the ground is a sphere with a few terraces, looked up pixel by pixel in
// a map painted when the world opens; everything that stands on it is a little model of flat
// faces and balls with a depth for every pixel, so it hides behind the edge properly. A tiny
// sun goes round it, and that is the only light there is.
//
// The game: five sheep have wandered off to silly places. Press one and it hops home to the
// fold. When all are back it gets evening everywhere, and the shepherd's lantern burns.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, hex, mix, pack, bayer, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const SPIN = 0.06; // how fast it turns by itself, in radians a second
  const GLIDE = 1.5; // seconds a push takes to die down
  const SUN_ROUND = 280; // seconds the sun takes to go round
  const TRAIN = 11; // how far these get in a second. All lengths in the
  const BOAT = 3.2; //  file are in units: 95 of them are the radius of the planet
  const SHEEP = 27;
  const TERRACES = [0, 1.3, 4.3, 8.6, 14]; // how high the steps of the land are: sea, beach, land, hills, mesa
  // From straight above you would see nothing but roofs. So everything that has a height is
  // also pushed up the screen a bit, like the little houses on an old map.
  const LEAN = 0.76;
  const START = { lat: 8, lon: 19 }; // the place in the middle at first
  const FACE = 168; // the map is the six sides of a box, this many cells wide
  const PLANTS = 14; // how many flowers and trees of the visitor's own stay

  // ---- colours -----------------------------------------------------------
  const INKS = {
    ink: "#1d2354", navy: "#2a3069", indigo: "#3d3c7e", violet: "#59488f", plum: "#7d5599", mauve: "#a96a9c",
    rose: "#de8493", peach: "#f6b08f", wine: "#8a3d69", brick: "#c95161", coral: "#f3775f", salmon: "#ff9f7d",
    amber: "#f5c15a", butter: "#ffdf86", cream: "#fff2c6", pine: "#256f72", leaf: "#36977a", grass: "#63c283",
    mint: "#98dd96", lime: "#caf0ac", lagoon: "#1c89a5", sea: "#2fadb9", turquoise: "#5fcfc6", foam: "#a6ebd9",
    milk: "#f8eddc", white: "#fffaf0", frost: "#d3dfee", ice: "#a9c3e6", umber: "#7a5270", clay: "#b3775f",
    tan: "#dba67c", sand: "#f7dca2", stone: "#a79cb4", pebble: "#cfc4cb", pink: "#f8b4bc", blush: "#ffd9d0",
  };
  // What each thing looks like at night, at dusk, in the evening, by day, in full sun and in a
  // shadow by day, and the line that is drawn on it around something in front.
  const MATERIALS = {
    none: "ink ink ink ink ink ink ink",
    deep: "ink indigo plum lagoon sea lagoon lagoon",
    water: "ink indigo mauve sea turquoise lagoon lagoon",
    shallow: "navy violet rose turquoise foam sea lagoon",
    foam: "indigo plum peach foam white turquoise lagoon",
    grass: "navy violet tan grass mint leaf pine",
    meadow: "indigo plum peach mint lime grass leaf",
    moss: "navy indigo clay leaf grass pine pine",
    snow: "violet mauve blush white white frost ice",
    ice: "indigo plum pink frost white ice sea",
    dune: "violet plum peach sand cream tan clay",
    ridge: "indigo plum rose tan sand clay clay",
    furrow: "indigo violet rose amber butter tan clay",
    path: "indigo plum peach sand cream tan clay",
    earth: "ink wine brick clay tan umber umber",
    rock: "ink indigo mauve stone pebble umber umber",
    chalk: "indigo plum rose pebble milk stone umber",
    canyon: "ink wine brick salmon peach brick wine",
    glacier: "navy violet mauve ice frost ice lagoon",
    leaves: "ink navy umber leaf grass pine pine",
    young: "navy indigo clay grass mint leaf pine",
    needles: "ink navy violet pine leaf pine ink",
    blossom: "violet plum rose pink blush rose mauve",
    wood: "ink indigo wine clay tan umber umber",
    wall: "violet mauve peach milk white frost stone",
    roof: "wine wine brick coral salmon brick wine",
    slate: "ink navy violet lagoon sea pine ink",
    gold: "violet plum peach butter cream amber clay",
    window: "butter butter amber lagoon sea lagoon ink",
    lamp: "cream cream butter white white frost stone",
    lava: "coral coral salmon salmon butter coral wine",
    dark: "ink ink indigo indigo violet indigo ink",
    hide: "ink navy violet indigo violet navy ink",
    wool: "mauve pink blush white white frost ink",
    cloud: "plum mauve blush white white frost stone",
    ash: "violet plum rose pebble milk stone stone",
  };
  const names = Object.keys(MATERIALS);
  const MAT = Object.fromEntries(names.map((name, i) => [name, i << 4]));
  // A pixel is a material plus how light it is, 0 to 4, plus SHADE when it is in a shadow.
  const SHADE = 8;
  const COLOURS = new Uint32Array(names.length << 4);
  const LINES = new Uint32Array(names.length << 4);
  names.forEach((name, i) => {
    const row = MATERIALS[name].split(" ").map((ink) => pack(hex(INKS[ink])));
    [0, 1, 2, 3, 4].forEach((v) => (COLOURS[(i << 4) + v] = row[v]));
    [0, 0, 1, 5, 5].forEach((from, v) => (COLOURS[(i << 4) + SHADE + v] = row[from]));
    const night = pack(hex(INKS.ink));
    for (let v = 0; v < 16; v++) LINES[(i << 4) + v] = (v & 7) > 2 ? row[6] : (v & 7) > 1 ? row[1] : night;
  });
  // What the side of a terrace is made of, for what lies on top of it.
  const cliffOf = new Uint8Array(names.length).fill(names.indexOf("earth"));
  for (const [top, side] of Object.entries({
    snow: "glacier", ice: "glacier", dune: "canyon", ridge: "canyon", moss: "rock", blossom: "chalk",
    shallow: "foam",
  })) cliffOf[names.indexOf(top)] = names.indexOf(side);

  // ---- places on a ball --------------------------------------------------
  // The ball has radius 1. From its middle, x goes to longitude 90, y to the north pole and
  // z to where latitude and longitude are 0.
  const UNIT = 1 / 95;
  const RAD = Math.PI / 180;
  const direction = (lat, lon) => [
    Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD),
  ];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  // A spot to put something: `up` from the ground, `x` to its right and `z` to its front.
  // With no turn the front looks south.
  function spot(up, turn = 0) {
    const east = unit(cross(Math.abs(up[1]) > 0.999 ? [0, 0, 1] : [0, 1, 0], up));
    const south = cross(east, up);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const x = east.map((e, i) => e * c + south[i] * s);
    return { up, x, z: cross(x, up) };
  }
  const step = (at, x, z) => unit(at.up.map((u, i) => u + (at.x[i] * x + at.z[i] * z) * UNIT));

  // Which cell of the map is in this direction. It need not have length 1.
  function cell(x, y, z) {
    const ax = x < 0 ? -x : x;
    const ay = y < 0 ? -y : y;
    const az = z < 0 ? -z : z;
    let side, u, v, k;
    if (ax >= ay && ax >= az) {
      side = x > 0 ? 0 : 1;
      k = (FACE * 0.5) / ax;
      u = y;
      v = z;
    } else if (ay >= az) {
      side = y > 0 ? 2 : 3;
      k = (FACE * 0.5) / ay;
      u = z;
      v = x;
    } else {
      side = z > 0 ? 4 : 5;
      k = (FACE * 0.5) / az;
      u = x;
      v = y;
    }
    u = (u * k + FACE * 0.5) | 0;
    v = (v * k + FACE * 0.5) | 0;
    if (u >= FACE) u = FACE - 1;
    if (v >= FACE) v = FACE - 1;
    return (side * FACE + v) * FACE + u;
  }

  // ---- the map -----------------------------------------------------------
  // For each cell: the terrace it is on (bits 0 to 2), the highest terrace anywhere near
  // (bits 3 to 5), and the material (from bit 6). coast is how far out at sea it is.
  const ground = new Uint16Array(6 * FACE * FACE);
  const coast = new Uint8Array(6 * FACE * FACE);
  const cellAt = (dir) => cell(dir[0], dir[1], dir[2]);
  const heightAt = (dir) => TERRACES[ground[cellAt(dir)] & 7];

  // Round lumps of land: latitude, longitude, radius (all in degrees), terrace, kind.
  const LAND = [
    // home: the village, fields, sheep and the forest
    [10, -8, 20, 2, "grass"], [0, 8, 16, 2, "grass"], [20, 8, 15, 2, "grass"], [-9, -14, 13, 2, "grass"],
    [-11, 20, 9, 2, "grass"], [6, 20, 11, 2, "grass"], [26, -20, 10, 2, "grass"], [25, -7, 8.5, 3, "grass"],
    // the volcano, and the harbour below it
    [7, 73, 18, 2, "moss"], [-10, 65, 12, 2, "moss"], [17, 60, 9, 2, "moss"], [8, 77, 11, 3, "moss"],
    // the desert on the other side
    [-2, 160, 22, 2, "dune"], [-14, 178, 15, 2, "dune"], [10, 184, 14, 2, "dune"], [8, 145, 12, 2, "dune"],
    [10, 180, 9, 3, "dune"], [11, 181, 5.5, 4, "dune"], [-15, 172, 5, 3, "dune"],
    // the blossom island
    [13, -98, 15, 2, "blossom"], [2, -90, 10, 2, "blossom"], [22, -110, 9, 2, "blossom"], [18, -102, 7.5, 3, "blossom"],
    // snow at both ends
    [90, 0, 21, 2, "snow"], [71, -60, 9, 2, "snow"], [70, 40, 8, 2, "snow"], [73, 160, 10, 2, "snow"], [84, 100, 8, 3, "snow"],
    [-90, 0, 18, 2, "snow"], [-74, 20, 8, 2, "snow"], [-70, -130, 9, 2, "snow"],
    // small islands
    [-32, -50, 6, 1, "path"], [-34, 112, 8, 2, "grass"], [39, 112, 9, 2, "grass"], [41, -150, 9, 2, "grass"], [-42, -160, 6, 1, "path"],
  ].map(([lat, lon, r, level, kind]) => ({ at: direction(lat, lon), r: r * RAD * 95, level, kind }));

  function paintMap() {
    const half = FACE / 2;
    const middles = Float32Array.from(LAND.flatMap((l) => [...l.at, Math.cos((l.r + 48) * UNIT)]));
    for (let i = 0; i < ground.length; i++) {
      const side = (i / (FACE * FACE)) | 0;
      const v = ((((i / FACE) | 0) % FACE) + 0.5) / half - 1;
      const u = ((i % FACE) + 0.5) / half - 1;
      const sign = side & 1 ? -1 : 1;
      const l = 1 / Math.sqrt(1 + u * u + v * v);
      const x = (side < 2 ? sign : side < 4 ? v : u) * l;
      const y = (side < 2 ? u : side < 4 ? sign : v) * l;
      const z = (side < 2 ? v : side < 4 ? u : sign) * l;

      let level = 0, near = 0, best = -99, kind = "", rim = 0, rough = 9;
      for (let j = 0; j < LAND.length; j++) {
        const c = x * middles[j * 4] + y * middles[j * 4 + 1] + z * middles[j * 4 + 2];
        if (c < middles[j * 4 + 3]) continue; // far away
        const land = LAND[j];
        if (rough === 9) rough = noise(x * 5, y * 5, z * 5) * 9;
        // Roughly how far inside the lump this is.
        const inside = land.r - Math.sqrt(Math.max(0, 2 - 2 * c)) * 95 + rough;
        if (land.level > 2) {
          if (inside > -3.5 * TERRACES[land.level]) near = Math.max(near, land.level);
          if (inside > 0 && best > 6) level = Math.max(level, land.level);
        } else if (inside > best) {
          best = inside;
          kind = land.kind;
          rim = land.level;
        }
      }
      if (Math.abs(best) < 21) best += noise(x * 13, y * 13, z * 13) * 3;
      if (best > -16) near = Math.max(near, 2);
      let name;
      if (best <= 0) {
        level = 0;
        name = best > -5.5 ? "shallow" : best > -17 ? "water" : "deep";
        coast[i] = Math.min(255, -best * 8);
      } else {
        const patch = noise(x * 7 + 9, y * 7, z * 7);
        level = (best < 10 && best < 2.5 + 7 * noise(x * 4, y * 4 + 5, z * 4)) || rim === 1 ? 1 : Math.max(level, 2);
        if (level === 1) name = kind === "snow" ? "ice" : rim === 1 && best > 4 ? "grass" : "path";
        else if (kind === "grass") name = level > 2 || patch > 0.12 ? "meadow" : "grass";
        else if (kind === "blossom") name = patch > 0.1 ? "blossom" : "meadow";
        else if (kind === "moss") name = patch > 0.2 ? "grass" : "moss";
        else if (kind === "dune") name = Math.sin((x * 0.4 + y) * 34 + patch * 7 + z * 6) > 0.72 ? "ridge" : "dune";
        else name = patch < -0.28 ? "ice" : kind;
      }
      ground[i] = level | (near << 3) | (names.indexOf(name) << 6);
    }
  }
  // Goes over a rectangle on the ground, or a round patch if `deep` is left out, and paints
  // what `paint` answers, if it does.
  function dab(at, wide, deep, paint) {
    const long = deep ?? wide;
    for (let b = -long; b <= long; b += 0.45) {
      for (let a = -wide; a <= wide; a += 0.45) {
        if (deep === null && a * a + b * b > wide * wide) continue;
        const i = cell(
          at.up[0] + (at.x[0] * a + at.z[0] * b) * UNIT,
          at.up[1] + (at.x[1] * a + at.z[1] * b) * UNIT,
          at.up[2] + (at.x[2] * a + at.z[2] * b) * UNIT
        );
        const name = paint(a, b, ground[i] & 7);
        if (name) ground[i] = (ground[i] & 63) | (names.indexOf(name) << 6);
      }
    }
  }

  // A way through some places, given as latitude and longitude, cut into steps of one unit.
  function way(places, closed) {
    const p = places.map(([lat, lon]) => direction(lat, lon));
    const n = p.length;
    const get = (i) => (closed ? p[(i + n) % n] : p[clamp(i, 0, n - 1)]);
    const fine = [];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
      for (let k = 0; k < 40; k++) {
        const t = k / 40;
        fine.push(unit(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t +
          (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t))));
      }
    }
    if (closed) fine.push(fine[0]);
    const points = [];
    let left = 0;
    for (let i = 1; i < fine.length; i++) {
      const long = Math.hypot(...fine[i].map((v, j) => v - fine[i - 1][j])) * 95;
      for (; left < long; left++) points.push(unit(fine[i].map((v, j) => lerp(fine[i - 1][j], v, left / long))));
      left -= long;
    }
    return points;
  }
  // Puts a spot `far` units along a closed way, looking ahead along x.
  function along(points, far, at) {
    const n = points.length;
    far = ((far % n) + n) % n;
    const i = far | 0;
    const [a, b, c] = [points[i], points[(i + 1) % n], points[(i + 3) % n]];
    at.up = unit(a.map((v, j) => lerp(v, b[j], far - i)));
    turnTo(at, c.map((v, j) => v - a[j]));
    return at;
  }
  // Turns a spot so that its x looks along `ahead`, as far as the ground allows.
  function turnTo(at, ahead) {
    const k = dot(ahead, at.up);
    at.x = unit(ahead.map((v, j) => v - at.up[j] * k));
    at.z = cross(at.x, at.up);
  }

  const RAILS = way([[3, 9], [12, 11], [18, 21], [19, 36], [17, 50], [10, 57], [0, 59], [-9, 55], [-13, 44], [-12, 32], [-7, 18]], true);
  const BOAT_WAY = way([[-20, -8], [-26, 12], [-30, 34], [-32, 56], [-24, 82], [-6, 98], [14, 100], [32, 84], [36, 60], [40, 36],
    [44, 12], [43, -14], [36, -40], [18, -46], [2, -42], [-14, -34]], true);
  const RIVER = way([[25, -8], [18, -12], [11, -10], [4, -13], [-3, -9], [-10, -12], [-26, -10]], false);
  const ROADS = [
    way([[6, 7], [4, 0], [5, -9], [9, -19], [4, -27]], false),
    way([[4, 1], [-4, 2], [-9, 8], [-13, 17]], false),
    way([[-9, 57], [-13, 62], [-18, 63]], false),
  ];

  // ---- models ------------------------------------------------------------
  // A model is a list of corners, flat faces that point outwards, balls and single lines, in
  // units, with y up. `build` collects what the helpers inside it make.
  let making;
  function build(fill) {
    making = { corners: [], faces: [], balls: [], lines: [], middle: 0 };
    fill();
    // Where to point at it: a bit below its middle.
    making.middle = 0.45 * Math.max(4, ...making.corners.map((c) => c[1]), ...making.balls.map((b) => b[1] + b[3]));
    return making;
  }
  function face(material, ...points) {
    const [p, q, r] = points;
    const n = unit(cross(q.map((v, i) => v - p[i]), r.map((v, i) => v - p[i])));
    making.faces.push({ m: MAT[material], n, a: making.corners.length, count: points.length });
    making.corners.push(...points);
  }
  // A box standing on y, w wide, h high and d deep.
  function box(x, y, z, w, h, d, side, top = side) {
    const [l, r, b, f, t] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2, y + h];
    face(side, [l, y, f], [r, y, f], [r, t, f], [l, t, f]);
    face(side, [r, y, b], [l, y, b], [l, t, b], [r, t, b]);
    face(side, [r, y, f], [r, y, b], [r, t, b], [r, t, f]);
    face(side, [l, y, b], [l, y, f], [l, t, f], [l, t, b]);
    face(top, [l, t, f], [r, t, f], [r, t, b], [l, t, b]);
  }
  // A roof with its ridge along x, or a tent if it starts at the ground.
  function gable(x, y, z, w, h, d, material, end = material) {
    const [l, r, b, f, t] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2, y + h];
    face(material, [l, y, f], [r, y, f], [r, t, z], [l, t, z]);
    face(material, [r, y, b], [l, y, b], [l, t, z], [r, t, z]);
    face(end, [r, y, f], [r, y, b], [r, t, z]);
    face(end, [l, y, b], [l, y, f], [l, t, z]);
  }
  // A round thing out of rings: each is [radius, y], and between two of them is one material,
  // or a list of them to go round with. `rough` moves the corners a bit, for rocks.
  function tower(x, z, sides, rings, materials, turn = 0, rough = 0) {
    const r = random(sides * 7 + rings.length);
    const point = rings.map(([radius, y]) => Array.from({ length: sides }, (_, i) => {
      const a = ((i + turn) / sides) * TAU;
      const k = radius * (1 + (r() - 0.5) * rough);
      return [x + Math.cos(a) * k, y + (radius ? (r() - 0.5) * rough * 4 : 0), z - Math.sin(a) * k];
    }));
    for (let j = 0; j + 1 < rings.length; j++) {
      const [low, high] = [point[j], point[j + 1]];
      for (let i = 0; i < sides; i++) {
        const k = (i + 1) % sides;
        const name = [materials[j % materials.length]].flat();
        const corners = rings[j + 1][0] ? [low[i], low[k], high[k], high[i]] : [low[i], low[k], high[k]];
        face(name[i % name.length], ...corners);
      }
    }
  }
  const ball = (x, y, z, r, material) => making.balls.push([x, y, z, r, MAT[material]]);
  const stick = (material, ...points) => {
    for (let i = 1; i < points.length; i++) making.lines.push([...points[i - 1], ...points[i], MAT[material]]);
  };
  // A window or a door on the front (side 1) or the back (side -1).
  function pane(x, y, z, w, h, side, material) {
    const points = [[x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z]];
    face(material, ...(side > 0 ? points : points.reverse()));
  }

  const house = (w, h, d, roof, wall = "wall") => build(() => {
    box(0, -1, 0, w, h + 1, d, wall);
    gable(0, h - 0.3, 0, w + 1.6, d * 0.62, d + 2, roof, wall);
    for (const side of [1, -1]) {
      const z = side * (d / 2 + 0.12);
      pane(-w * 0.25 * side, h * 0.3, z, 1.8, 2, side, "window");
      pane(w * 0.25 * side, h * (side > 0 ? 0 : 0.3), z, 1.8, side > 0 ? h * 0.72 : 2, side, side > 0 ? "wood" : "window");
    }
    // Windows in the roof, because that is what you see most of.
    const slope = (x, up) => [x, h - 0.1 + d * 0.62 * up, (d / 2 + 1) * (1 - up) + 0.15];
    for (const x of [-w * 0.24, w * 0.24]) face("window", slope(x - 1, 0.25), slope(x + 1, 0.25), slope(x + 1, 0.68), slope(x - 1, 0.68));
    box(w * 0.3, h, -d * 0.2, 1.4, d * 0.62 + 0.6, 1.4, "roof");
  });

  const MODELS = {
    cottage: house(8, 4.4, 6.4, "roof"),
    barn: house(9, 5, 7, "roof", "wood"),
    cabin: house(7.5, 4, 6.4, "snow", "wood"),
    blue: house(7.5, 5, 6, "slate"),
    church: build(() => {
      box(1.5, -1, 0, 9, 6.4, 6, "wall");
      gable(1.5, 5.2, 0, 10, 4, 7.4, "slate", "wall");
      box(-4.4, -1, 0, 4.4, 11.4, 4.4, "wall");
      tower(-4.4, 0, 4, [[3.7, 10.2], [0, 17]], ["slate"], 0.5);
      pane(-4.4, 5.6, 2.4, 1.6, 2.4, 1, "window");
      pane(-4.4, 0, 2.4, 1.7, 3, 1, "wood");
      for (const x of [1.2, 4]) for (const side of [1, -1]) pane(x, 1.4, 3.15 * side, 1.6, 2.6, side, "window");
    }),
    mill: build(() => {
      tower(0, 0, 8, [[4.6, -1], [3.1, 12]], ["wall"]);
      tower(0, 0, 8, [[3.9, 11.8], [0, 16]], ["roof"]);
      pane(0, 0, 4.75, 2, 3.4, 1, "wood");
      pane(0, 6, 4.2, 1.6, 2, 1, "window");
    }),
    sails: build(() => {
      for (let i = 0; i < 4; i++) {
        const [c, s] = [Math.cos((i / 4) * TAU), Math.sin((i / 4) * TAU)];
        const at = (far, off) => [c * far - s * off, s * far + c * off, 0];
        const sail = [at(2.4, 0), at(10, 0), at(10, 3), at(2.4, 3)];
        face("gold", ...sail);
        face("gold", ...sail.reverse());
        stick("wood", [0, 0, 0], at(10, 0));
      }
    }),
    light: build(() => {
      tower(0, 0, 7, [[8, -3], [6.4, 1.6], [0, 2.2]], ["rock"], 0, 0.3);
      tower(0, 0, 8, [[3.7, 1], [3.3, 6], [2.9, 11], [2.5, 16]], ["wall", "roof", "wall"]);
      tower(0, 0, 8, [[3.5, 15.6], [3.5, 16.6], [0, 16.7]], ["dark"]);
      tower(0, 0, 6, [[2, 16.6], [2, 19.6]], ["lamp"]);
      tower(0, 0, 8, [[3, 19.4], [0, 22.6]], ["roof"]);
    }),
    volcano: build(() => {
      tower(0, 0, 11, [[25, -7], [17, 5], [10.5, 15], [6.2, 24]], ["moss", ["rock", "rock", "rock", "chalk"], ["rock", "lava", "rock", "rock"]], 0, 0.13);
      tower(0, 0, 11, [[6.2, 24], [4, 21.5], [0, 21.4]], ["dark", "lava"], 0, 0.02);
    }),
    peak: build(() => tower(0, 0, 7, [[12, -4], [7.4, 6.5], [4, 12], [0, 18]], ["rock", ["rock", "snow", "rock"], "snow"], 0, 0.22)),
    tree: build(() => {
      stick("wood", [0, -0.5, 0], [0, 3, 0]);
      ball(0, 5, 0, 3.2, "leaves");
    }),
    oak: build(() => {
      stick("wood", [0, -0.5, 0], [0, 3.4, 0]);
      ball(-1.4, 4.7, 0.4, 2.7, "young");
      ball(1.2, 6, -0.4, 3, "young");
    }),
    maple: build(() => {
      stick("wood", [0, -0.5, 0], [0, 3, 0]);
      ball(0, 5.2, 0, 3.3, "roof");
    }),
    cherry: build(() => {
      stick("wood", [0, -0.5, 0], [0.3, 3.4, 0]);
      ball(-1.8, 5, 0.6, 2.7, "blossom");
      ball(1.7, 5.8, 0, 3, "blossom");
    }),
    fir: build(() => {
      stick("wood", [0, -0.5, 0], [0, 2, 0]);
      tower(0, 0, 6, [[3.5, 1.4], [0, 7]], ["needles"]);
      tower(0, 0, 6, [[2.6, 4.6], [0, 10]], ["needles"], 0.5);
    }),
    snowfir: build(() => {
      stick("wood", [0, -0.5, 0], [0, 2, 0]);
      tower(0, 0, 6, [[3.5, 1.4], [0, 7]], ["needles"]);
      tower(0, 0, 6, [[2.8, 4.6], [0, 10]], ["snow"], 0.5);
    }),
    giant: build(() => {
      tower(0, 0, 6, [[3.4, -1], [1.9, 5], [2.2, 14]], ["wood"]);
      for (const [x, y, z, r] of [[-6, 14, 2, 5.4], [6, 15, 1, 5.6], [0, 15, -5, 5.6], [1, 15, 6, 5.2], [0, 20, 0, 6.6]]) ball(x, y, z, r, "leaves");
      box(0, 7, 4.4, 5, 3, 3.4, "gold");
      gable(0, 10, 4.4, 6, 2, 4.4, "roof");
      pane(0, 7.8, 6.25, 1.7, 1.7, 1, "window");
    }),
    palm: build(() => {
      stick("wood", [0, -0.5, 0], [0.8, 3.5, 0], [2.2, 7.4, 0]);
      for (const [x, y] of [[-4.6, -2.4], [-3, 1.6], [3, 1.6], [4.6, -2.4]]) {
        stick("leaves", [2.2, 7.6, 0], [2.2 + x * 0.55, 8.6 + y * 0.3, 0], [2.2 + x, 7.8 + y, 0]);
        stick("young", [2.2, 8.5, 0], [2.2 + x * 0.55, 9.5 + y * 0.3, 0], [2.2 + x * 0.9, 8.8 + y, 0]);
      }
      ball(2.2, 7.6, 0, 1, "wood");
    }),
    cactus: build(() => {
      box(0, -0.5, 0, 1.8, 7, 1.8, "leaves");
      for (const [x, y] of [[-2.6, 2.4], [2.6, 3.6]]) {
        box(x * 0.6, y, 0, 2.8, 1.2, 1.4, "leaves");
        box(x, y, 0, 1.4, 3, 1.4, "leaves");
      }
    }),
    pyramid: build(() => {
      tower(0, 0, 4, [[13, -2], [2.6, 10]], ["gold"], 0.5);
      tower(0, 0, 4, [[2.6, 10], [0, 13]], ["lamp"], 0.5);
      pane(0, -0.5, 8, 2.2, 3, 1, "dark");
    }),
    dome: build(() => {
      tower(0, 0, 9, [[6, -1], [6, 4.6]], ["wall"]);
      ball(0, 4.6, 0, 5.6, "ice");
      pane(0, 0, 6.05, 2, 3, 1, "wood");
    }),
    pagoda: build(() => {
      let y = -1;
      for (const s of [1, 0.78, 0.58]) {
        box(0, y, 0, 6.4 * s, 4.6, 6.4 * s, "roof");
        for (const side of [1, -1]) pane(0, y + 1.4, side * (3.2 * s + 0.15), 1.8, 1.8, side, "window");
        tower(0, 0, 4, [[7.8 * s, y + 4], [2.6 * s, y + 6.4]], ["slate"], 0.5);
        y += 5.6;
      }
      stick("gold", [0, y, 0], [0, y + 3.4, 0]);
    }),
    gate: build(() => {
      for (const x of [-4, 4]) box(x, -1, 0, 1.6, 10, 1.6, "roof");
      box(0, 5.6, 0, 10, 1.3, 1.4, "roof");
      box(0, 8.8, 0, 14, 1.8, 2.4, "roof", "dark");
    }),
    igloo: build(() => {
      ball(0, 0.4, 0, 4.8, "snow");
      box(0, -0.5, 4.4, 3.4, 3, 2.6, "snow");
      pane(0, 0, 5.8, 1.9, 2, 1, "window");
    }),
    snowman: build(() => {
      ball(0, 1.6, 0, 2.4, "snow");
      ball(0, 5, 0, 1.8, "snow");
      box(0, 6.4, 0, 2.6, 2, 2.6, "dark");
      stick("roof", [0, 5.2, 1.6], [0, 5, 3.4]);
      for (const x of [-1, 1]) stick("wood", [1.8 * x, 3.4, 0], [4 * x, 5, 0]);
    }),
    tent: build(() => gable(0, -0.3, 0, 7, 5, 6.6, "gold", "roof")),
    stones: build(() => {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        box(Math.cos(a) * 6.4, -1, Math.sin(a) * 6.4, 1.9, 5 + (i % 3), 1.9, "chalk");
      }
    }),
    castle: build(() => {
      box(0, -1, 0, 9, 7, 9, "chalk");
      for (const x of [-4.5, 4.5]) for (const z of [-4.5, 4.5]) {
        tower(x, z, 6, [[2.1, -1], [2.1, 9]], ["chalk"]);
        tower(x, z, 6, [[2.7, 8.8], [0, 13]], ["roof"]);
      }
      pane(0, 0, 4.7, 2.6, 3.8, 1, "wood");
      for (const x of [-1.8, 1.8]) pane(x, 3.6, 4.65, 1.3, 1.5, 1, "window");
    }),
    bloom: build(() => ball(0, 1.6, 0, 2.2, "blossom")),
    flowers: build(() => {
      for (const [x, z, m] of [[-2.6, 0, "roof"], [2.6, 0.6, "gold"], [0, 2.4, "blossom"]]) {
        stick("leaves", [x, 0, 0], [x, 3 + z, 0]);
        ball(x, 4 + z, 0, 1.5, m);
      }
    }),
    // The shepherd's place: a round fence with a gap, and the post the lantern hangs on.
    fold: build(() => {
      const post = (i) => [Math.cos((i / 11) * TAU) * 13, Math.sin((i / 11) * TAU) * 13];
      for (let i = 0; i < 11; i++) {
        const [[x, z], [x2, z2]] = [post(i), post(i + 1)];
        box(x, -0.5, z, 1.3, 3.7, 1.3, "wall");
        if (i !== 5) stick("wall", [x, 2, z], [x2, 2, z2]);
      }
    }),
    post: build(() => {
      box(0, -0.5, 0, 1.4, 14.5, 1.4, "wood");
      box(2.2, 13, 0, 5.8, 1.2, 1.2, "wood");
      stick("wood", [0.4, 10, 0], [3, 13, 0]);
    }),
    shepherd: build(() => {
      tower(0, 0, 6, [[1.9, 0], [1, 4]], ["slate"]);
      ball(0, 5, 0, 1.3, "blossom");
      tower(0, 0, 6, [[2.5, 5.6], [0.8, 6.4], [0, 8]], ["gold"]);
      stick("wood", [2.4, 0, 0.6], [2.4, 7, 0.6], [1.2, 7.4, 0.6]);
    }),
    // These move about.
    boat: build(() => {
      face("wood", [-4, 0, 2], [3.4, 0, 2], [5.6, 2.6, 0], [-4.4, 2.6, 2.4]);
      face("wood", [3.4, 0, -2], [-4, 0, -2], [-4.4, 2.6, -2.4], [5.6, 2.6, 0]);
      face("wood", [-4, 0, -2], [-4, 0, 2], [-4.4, 2.6, 2.4], [-4.4, 2.6, -2.4]);
      face("gold", [-4.4, 2.6, 2.4], [5.6, 2.6, 0], [-4.4, 2.6, -2.4]);
      stick("wood", [-0.6, 2, 0], [-0.6, 17, 0]);
      const sails = [["wall", [-1, 4, 0], [-1, 16.4, 0], [-7, 4, 0]], ["roof", [0, 6, 0], [5, 6, 0], [0, 15, 0]]];
      for (const [m, a, b, c] of sails) {
        face(m, a, b, c);
        face(m, c, b, a);
      }
    }),
    engine: build(() => {
      box(0.4, 0.6, 0, 6.4, 2.6, 3, "roof");
      box(-1.7, 3, 0, 2.4, 2.4, 3.2, "roof", "dark");
      box(2.4, 3, 0, 1.3, 2.2, 1.3, "dark");
      for (const side of [1, -1]) pane(-1.7, 3.5, side * 1.75, 1.3, 1.4, side, "window");
    }),
    basket: build(() => box(0, 0, 0, 2.4, 2, 2.4, "wood")),
  };
  ["gold", "slate", "wall"].forEach((m, i) => {
    MODELS["wagon" + i] = build(() => {
      box(0, 0.8, 0, 5.6, 3.4, 3.2, m, m === "wall" ? "roof" : "wall");
      for (const side of [1, -1]) for (const x of [-1.5, 1.3]) pane(x, 2, side * 1.75, 1.2, 1.4, side, "window");
    });
  });

  // These always show you their side, like cut-outs on a stick that turns.
  for (const name of ["palm", "post", "shepherd", "snowman", "flowers", "boat", "sails"]) MODELS[name].flat = true;

  // ---- what stands where -------------------------------------------------
  // [model, latitude, longitude, turn, size]
  const FOLD = [5, 21];
  const STANDING = [
    ["fold", ...FOLD, 0], ["post", ...FOLD, 0], ["shepherd", -3.6, 22, 0, 1.35],
    // the village
    ["church", 10, 0, 0.1], ["cottage", 0.5, 4, -0.2], ["blue", 5, -5.5, 0.3], ["cottage", -2, -4, 0.15], ["cottage", 14.5, 5, -0.3],
    ["barn", 9, -25, 0.4], ["cottage", -14, 13, 0.3], ["blue", -12, 22, -0.2],
    ["mill", 24.5, 16, 0.2, 1.2], ["stones", 31, -22, 0], ["peak", 27, -8, 0.4], ["peak", 23, -1, 1, 0.62], ["peak", 22, -13, 2.3, 0.6],
    // the harbour, and what is above it
    ["cottage", -8, 64, 0.2], ["blue", -12, 69, -0.3], ["cottage", -4, 66, 0.5], ["light", -20, 63, 0], ["volcano", 9, 77, 0],
    // the desert
    ["pyramid", -4, 158, 0.3, 1.15], ["pyramid", -9, 169, 0.5, 0.5], ["pyramid", 4, 165, 0.2, 0.42], ["dome", 11, 181, 0.2],
    ["cactus", 5, 149, 0.2], ["cactus", -9, 148, 1], ["cactus", -17, 163, 0.4], ["cactus", 13, 170, 2], ["cactus", -10, 184, 0.7],
    ["cactus", 1, 188, 0], ["palm", -12, 153, 1], ["palm", -14, 156, 3],
    // the blossom island
    ["pagoda", 18, -102, 0.3], ["gate", -12, -99, 0.1], ["cottage", 6, -86, -0.4],
    // the cold ends
    ["igloo", 74, 30, 0], ["snowman", 70, 14, 0.2], ["cabin", 73, -52, 0.3], ["igloo", -77, 5, 3.1],
    ["snowfir", 68, -66, 0], ["snowfir", 76, -72, 0], ["snowfir", 72, -78, 0], ["snowfir", 80, -30, 0], ["snowfir", 68, 45, 0],
    ["snowfir", 78, 60, 0], ["snowfir", 73, 150, 0], ["snowfir", 71, 160, 0], ["snowfir", 76, 168, 0], ["peak", 84, 110, 0, 0.9],
    ["snowfir", -72, -128, 3], ["snowfir", -69, -136, 3],
    // small islands
    ["palm", -31, -51, 0.5], ["palm", -33, -48, 2.6], ["tent", -34, 110, 0.5, 1.1], ["fir", -30, 114, 0], ["fir", -36, 118, 0], ["fir", -38, 108, 0],
    ["castle", 40, 112, 0.1], ["maple", 35, 106, 0], ["maple", 35, 118, 0], ["maple", 44, 104, 0], ["maple", 45, 119, 0],
    ["giant", 41, -150, 0, 1.15], ["palm", -42, -161, 1.4],
  ];
  // Trees are strewn over round places: [model, latitude, longitude, radius in units, how many].
  const WOODS = [
    ["tree", 29, 5, 14, 14], ["oak", 20, 2, 8, 4], ["fir", 33, -3, 9, 6], ["fir", 14, -33, 9, 6], ["tree", -14, -20, 7, 5], ["oak", 2, -36, 6, 3],
    ["oak", -4, 12, 3, 1], ["tree", 16, 58, 8, 5], ["tree", -12, 77, 7, 5], ["palm", -3, 86, 9, 5], ["palm", 1, 62, 4, 1],
    ["cherry", 11, -96, 17, 13], ["cherry", 24, -112, 8, 4], ["cherry", 1, -89, 6, 3], ["oak", 42, -141, 5, 2],
  ];
  // Fields: [latitude, longitude, turn, what grows in each patch of three by two].
  const FIELDS = [[1, -20, 0.12, ["gold", "roof", "meadow", "roof", "gold", "moss"]], [6, -90, -0.2, ["moss", "blossom", "gold"]]];

  // A model at a place. When it is touched it stretches and shrinks like a spring, and is awake.
  const thing = (name, up, turn, size = 1) => ({
    name, model: MODELS[name], at: spot(up, turn), size, full: size, high: heightAt(up), stretch: 0, speed: 0, wake: 0,
  });

  // Everything that is always at the same place. It is made once, the first time a planet opens.
  let world = null;
  function makeWorld() {
    paintMap();
    const river = (a, b, level) => (level ? "water" : null);
    for (const up of RIVER) dab(spot(up), 1.5, null, river);
    for (const road of ROADS) for (const up of road) dab(spot(up), 1.1, null, (a, b, level) => (level ? "path" : null));
    // The railway lies on the second terrace everywhere, through hills and beaches alike.
    for (const up of RAILS) {
      dab(spot(up), 2, null, (a, b, level) => (level ? "path" : null));
      const at = spot(up);
      for (let a = -3; a <= 3; a += 0.5) {
        for (let b = -3; b <= 3; b += 0.5) {
          const i = cellAt(step(at, a, b));
          if (ground[i] & 7) ground[i] = (ground[i] & ~7) | 2;
        }
      }
    }
    for (const [lat, lon, turn, crops] of FIELDS) {
      const at = spot(direction(lat, lon), turn);
      dab(at, 16.5, crops.length > 3 ? 11 : 5, (a, b, level) => {
        const column = Math.floor((a + 16.5) / 11);
        const row = Math.floor((b + 11) / 11);
        const crop = crops[(row * 3 + column) % crops.length];
        const [u, v] = [(a + 16.5) % 11, (b + 11) % 11];
        if (level !== 2 || u < 1 || v < 1) return level === 2 ? "moss" : null;
        return (Math.floor(((row + column) & 1 ? u : v) / 2) & 1) === 0 ? crop : crop === "gold" ? "furrow" : "grass";
      });
    }
    dab(spot(direction(...FOLD)), 13.4, null, () => "path");
    dab(spot(direction(9, 77)), 24, null, (a, b, level) => (level > 1 ? "moss" : null));

    const things = [];
    for (const [name, lat, lon, turn, size] of STANDING) things.push(thing(name, direction(lat, lon), turn, size));
    const r = random(21);
    const free = (up) => things.every((t) => dot(t.at.up, up) < (t.name === "volcano" ? 0.972 : t.name === "peak" || t.name === "fold" ? 0.987 : 0.9972));
    const plain = new Set(["grass", "meadow", "moss", "blossom"].map((n) => names.indexOf(n)));
    for (const [name, lat, lon, wide, many] of WOODS) {
      const middle = spot(direction(lat, lon));
      for (let left = many, tries = 0; left && tries < 300; tries++) {
        const up = step(middle, (r() * 2 - 1) * wide, (r() * 2 - 1) * wide);
        const here = ground[cellAt(up)];
        if ((here & 7) < 1 || !(plain.has(here >> 6) || name === "palm") || !free(up)) continue;
        things.push(thing(name, up, r() * 6, 0.85 + r() * 0.35));
        left--;
      }
    }
    // Where the railway has no land under it there is a bridge.
    // Each piece of it is a model of its own, with a bit of the red arches above.
    const dry = (i) => (ground[cellAt(RAILS[(i + RAILS.length) % RAILS.length])] & 7) > 1;
    for (let i = 0; i < RAILS.length; i++) {
      if (dry(i) || !dry(i - 1)) continue;
      let long = 0;
      while (!dry(i + long)) long++;
      const arches = Math.max(1, Math.round(long / 15));
      const rise = (x) => 6 * Math.abs(Math.sin((x / long) * Math.PI * arches));
      for (let j = 0; j < long + 2; j += 3) {
        const piece = thing("bridge", RAILS[0], 0);
        along(RAILS, i + j, piece.at);
        piece.model = build(() => {
          box(0, -1.4, 0, 3.6, 1.4, 4.6, "wall", "path");
          if (j % 9 === 3) box(0, -7, 0, 2, 6, 3.4, "chalk");
          for (const up of [0, 0.7, 1.4]) stick("roof", [-1.7, up + rise(Math.max(0, j - 1.5)), -2.6], [1.7, up + rise(Math.min(long, j + 1.5)), -2.6]);
        });
        things.push({ ...piece, high: TERRACES[2], still: true });
      }
    }
    // Little waves, all over the open sea.
    const waves = [];
    while (waves.length < 110) {
      const up = unit([r() - 0.5, r() - 0.5, r() - 0.5]);
      if (coast[cellAt(up)] > 60 && waves.every((w) => dot(w.up, up) < 0.994)) waves.push({ up, seed: r() });
    }
    const ties = [];
    for (let i = 0; i < RAILS.length - 1; i += 3) ties.push(along(RAILS, i, spot(RAILS[0])));
    world = { things, waves, ties, ice: spot(direction(-75, 22)) };
  }

  // ---- light -------------------------------------------------------------
  // How light the ground is (0 night, 1 dusk, 2 evening, 3 day, 4 full sun) when the sun
  // stands this much above it: -1 is right below your feet, 1 right overhead.
  const DAY = [[-1, 0], [-0.62, 0], [-0.5, 1], [-0.2, 1], [-0.11, 2], [0.03, 2], [0.15, 3], [0.75, 3], [0.84, 4], [1.01, 4]];
  const EVENING = [[-1, 0], [-0.5, 0], [-0.4, 1], [0.6, 1], [0.7, 2], [1.01, 2]];
  const dayFor = (sun, curve) => {
    let i = 1;
    while (sun > curve[i][0]) i++;
    const [[a, from], [b, to]] = [curve[i - 1], curve[i]];
    return lerp(from, to, (sun - a) / (b - a));
  };
  // A side of a thing that looks `d` towards the sun, on ground that is `day` light. At
  // night the moon takes over, which is always across from the sun: `m` is the same for it.
  const tone = (d, day, m) =>
    day > 2.4 ? (d > 0.5 ? 4 : d > -0.02 ? 3 : 3 + SHADE) : day > 1.5 ? (d > 0.15 ? 2 : 1) : m > 0.2 ? 1 : 0;

  // ---- the sky -----------------------------------------------------------
  // From next to the sun to far away from it, by day and on the one evening. Then the clouds,
  // from their shadows to their bright edges.
  const SKY = ["#fff6d4", "#f6f8dd", "#def3e2", "#c4ece6", "#abe1ea", "#99d4ec", "#92c4ea", "#9ab6e6"];
  const EVENING_SKY = ["#ffe6b0", "#ffcf9f", "#fab39b", "#ea99a8", "#c986b3", "#a07cbb", "#7a72b6", "#5e65a6"];
  const CLOUDS = ["#a9bfe6", "#c8d0ee", "#ecdfe6", "#fcf0de", "#fffdf5"];
  const EVENING_CLOUDS = ["#6c66a8", "#9877b3", "#cd8aaf", "#f4ae9d", "#ffdcae"];
  const blend = (a, b) => (t) => Uint32Array.from(a, (c, i) => pack(mix(hex(c), hex(b[i]), t).map(Math.round)));
  const skyColours = blend(SKY, EVENING_SKY);
  const cloudColours = blend(CLOUDS, EVENING_CLOUDS);

  // One heap of cloud, drawn as round puffs from the back to the front. Every pixel keeps
  // which way it looks, in 63 steps across and down, so that the sun can light it later.
  function heap(map, wide, high, x, base, broad, tall, r) {
    const puffs = [];
    const many = Math.ceil(broad / 11);
    for (let i = 0; i < many; i++) {
      const u = ((i + 0.5) / many) * 2 - 1;
      const top = tall * Math.pow(1 - u * u, 0.7) * (0.55 + 0.45 * r());
      for (let y = top; y > -4; y -= 9 + r() * 7) {
        const size = lerp(0.26, 0.17, y / tall) * tall * (0.7 + 0.7 * r()) + 4;
        puffs.push([x + u * broad * 0.5 + (r() - 0.5) * 6, base - y, Math.min(size, 6 + top * 0.5), u, y / tall]);
      }
    }
    puffs.sort((a, b) => a[1] + a[2] * 0.4 - b[1] - b[2] * 0.4);
    for (const [px, py, size, u, up] of puffs) {
      for (let y = Math.max(0, Math.ceil(py - size)); y <= Math.min(high - 1, py + size); y++) {
        for (let i = Math.ceil(px - size); i <= px + size; i++) {
          const [a, b] = [(i - px) / size, (py - y) / size];
          if (a * a + b * b > 1 || y > base + noise(i * 0.06, base) * 7) continue; // the underside is nearly flat
          const across = clamp(a * 0.62 + u * 0.4, -1, 1);
          const down = clamp(b * 0.62 + lerp(0.5, -0.5, clamp((base - y) / tall)), -1, 1);
          map[y * wide + (((i % wide) + wide) % wide)] = 1 + Math.round(across * 31 + 31) + 63 * Math.round(down * 31 + 31);
        }
      }
    }
  }

  MOTES.add({
    id: "planet",
    title: "a planet for your hand",
    hint: "someone is counting sheep, and has none",
    glow: "#8fe3b4",
    open(canvas, { w, h, reduced, done, found }) {
      if (!world) makeWorld();
      const pic = screen(canvas);
      const R = Math.min(h * 0.318, w * 0.415);
      const cx = Math.round(w * 0.5);
      const cy = Math.round(h * 0.51);
      const K = UNIT * Math.pow(95 / R, 0.3); // models shrink less than the planet on a small screen
      const r = random(5);

      // Turning: three rows of three, from directions on the planet to right, up, towards you.
      let m0, m1, m2, m3, m4, m5, m6, m7, m8;
      {
        const { up, x, z } = spot(direction(START.lat, START.lon));
        [m0, m1, m2, m3, m4, m5, m6, m7, m8] = [...x, ...z.map((v) => -v), ...up];
      }
      const seen = (v) => [m0 * v[0] + m1 * v[1] + m2 * v[2], m3 * v[0] + m4 * v[1] + m5 * v[2], m6 * v[0] + m7 * v[1] + m8 * v[2]];
      const back = (x, y, z) => [m0 * x + m3 * y + m6 * z, m1 * x + m4 * y + m7 * z, m2 * x + m5 * y + m8 * z];
      function turn(x, y, z) {
        const angle = Math.hypot(x, y, z);
        if (angle < 1e-7) return;
        const [c, s] = [Math.cos(angle), Math.sin(angle) / angle];
        const k = (1 - c) / (angle * angle);
        const about = (a, b, d) => {
          const e = (x * a + y * b + z * d) * k;
          return [a * c + (y * d - z * b) * s + x * e, b * c + (z * a - x * d) * s + y * e, d * c + (x * b - y * a) * s + z * e];
        };
        // Straighten it a little every time, or it would slowly become crooked.
        const right = unit(about(m0, m3, m6));
        const up = about(m1, m4, m7);
        const lean = dot(right, up);
        const top = unit(up.map((v, i) => v - right[i] * lean));
        const near = cross(right, top);
        [m0, m3, m6, m1, m4, m7, m2, m5, m8] = [...right, ...top, ...near];
      }

      // ---- the picture of the planet ---------------------------------------
      // For every pixel: how near it is, its material and light, and which thing it belongs
      // to (0 sky, 1 ground).
      const depth = new Float32Array(w * h);
      const paint = new Uint16Array(w * h);
      const owner = new Uint16Array(w * h);
      const CLOUD = 60000; // things from here on get no line around them
      const reach = R * 1.6;
      const [left, right] = [Math.max(1, Math.floor(cx - reach)), Math.min(w - 1, Math.ceil(cx + reach))];
      const [top, bottom] = [Math.max(1, Math.floor(cy - reach)), Math.min(h - 1, Math.ceil(cy + reach))];

      // The sun, seen from the middle of the planet, and how light it makes everything.
      let sx = 0, sy = 0, sz = 1;
      let evening = 0; // 1 on the evening all the sheep are back
      const light = new Uint8Array(258); // for the sun from -1 to 1, in steps of 1/32
      const lightLevel = (sun) => light[((sun + 1) * 128) | 0] / 32;

      function drawGround(t) {
        const [ha, hb, hc] = back(sx * 0.055, sy * 0.055, sz * 0.055);
        // Names of its own for what is needed for every pixel: that is a good deal faster.
        const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = [m0, m1, m2, m3, m4, m5, m6, m7, m8];
        const [lx, ly, lz] = [sx * 128, sy * 128, sz * 128];
        const surf = t * 0.16;
        const most = OUTER[4];
        for (let row = top; row < bottom; row++) {
          const b = (cy - row - 0.5) / R;
          if (b * b >= most) continue;
          const half = Math.sqrt(most - b * b) * R;
          const last = Math.min(right - 1, Math.floor(cx + half));
          for (let column = Math.max(left, Math.floor(cx - half)); column <= last; column++) {
            const x = (column + 0.5 - cx) / R;
            const round = 1 - x * x - b * b;
            const flat = round > 0 ? Math.sqrt(round) : 0;
            // Look down from the highest terrace there could be here until there is ground.
            let level = 4, under = -1;
            if (flat > 0.35) {
              under = cell(r0 * x + r3 * b + r6 * flat, r1 * x + r4 * b + r7 * flat, r2 * x + r5 * b + r8 * flat);
              level = (ground[under] >> 3) & 7;
            }
            let i = 0, here = 0, bx = 0, by = 0, bz = 0, y = 0, z = 0;
            for (; level >= 0; level--) {
              y = b - LIFT[level] * flat;
              const rest = OUTER[level] - x * x - y * y;
              if (rest <= 0) continue;
              z = Math.sqrt(rest);
              bx = r0 * x + r3 * y + r6 * z;
              by = r1 * x + r4 * y + r7 * z;
              bz = r2 * x + r5 * y + r8 * z;
              i = level === 0 && under >= 0 ? under : cell(bx, by, bz);
              here = ground[i];
              if ((here & 7) >= level) break;
            }
            if (level < 0) continue;
            const p = row * w + column;
            let name = here >> 6;
            let shade = 0;
            if ((here & 7) > level) {
              // The side of a terrace. It looks towards you, more or less.
              name = cliffOf[name];
              const k = 0.87 * z - 0.5 * y;
              if (-x * k * sx + (-0.5 - y * k) * sy + (0.87 - z * k) * sz < 0.1) shade = SHADE;
            } else {
              if (level === 0 && coast[i] < 60) {
                // Surf: a line that always lies on the beach, and one that keeps rolling in.
                const far = coast[i];
                if (far < 9 || (far < 44 && (far * 0.02 + surf + ragged[i & 4095]) % 1 < 0.14)) name = FOAM;
              }
              // In the shadow of a higher terrace? Only worth a look where there is one.
              if (((here >> 3) & 7) > level && (level || coast[i] < 60) && (ground[cell(bx + ha, by + hb, bz + hc)] & 7) > level) shade = SHADE;
            }
            // Between two steps of light the pixels are mixed.
            const v = light[((x * lx + y * ly + z * lz) * FLATTER[level] + 128) | 0] + 3 + bayer(column, row) * 26;
            depth[p] = z;
            owner[p] = 1;
            paint[p] = (name << 4) | shade | (v >> 5);
          }
        }
      }
      const LIFT = TERRACES.map((high) => LEAN * high * UNIT);
      const OUTER = TERRACES.map((high) => (1 + high * UNIT) ** 2);
      const FOAM = names.indexOf("foam");
      const FLATTER = TERRACES.map((high) => 1 / (1 + high * UNIT));
      const ragged = Float32Array.from({ length: 4096 }, (_, i) => (((i % 64) >> 4) * 0.21 + (i >> 10) * 0.33) % 1);

      // ---- drawing models --------------------------------------------------
      // stand() says where the next thing is: after it, x, y and z in units lead to a pixel.
      let ox = 0, oy = 0, oz = 0, day = 3, id = 2;
      let ax, ay, az, bx, by, bz, dx, dy, dz, lean, grown;
      function stand(at, high, size = 1, stretch = 0) {
        const { up, x, z } = at;
        grown = size;
        bz = m6 * up[0] + m7 * up[1] + m8 * up[2];
        if (bz < -0.55) return false;
        bx = m0 * up[0] + m1 * up[1] + m2 * up[2];
        by = m3 * up[0] + m4 * up[1] + m5 * up[2];
        ax = m0 * x[0] + m1 * x[1] + m2 * x[2];
        ay = m3 * x[0] + m4 * x[1] + m5 * x[2];
        az = m6 * x[0] + m7 * x[1] + m8 * x[2];
        dx = m0 * z[0] + m1 * z[1] + m2 * z[2];
        dy = m3 * z[0] + m4 * z[1] + m5 * z[2];
        dz = m6 * z[0] + m7 * z[1] + m8 * z[2];
        day = lightLevel(bx * sx + by * sy + bz * sz);
        const q = 1 + high * UNIT;
        lean = LEAN * Math.max(0, bz);
        // Whole pixels, so that a model does not change its shape at every step.
        ox = Math.round(cx + bx * q * R);
        oy = Math.round(cy - (by * q + lean * high * UNIT) * R);
        oz = bz * q;
        const [k, tall] = [K * size * (1 - stretch * 0.4), K * size * (1 + stretch)];
        ax *= k; ay *= k; az *= k;
        dx *= k; dy *= k; dz *= k;
        bx *= tall; by = by * tall + lean * tall; bz *= tall;
        return true;
      }
      // Turns whatever stands there now towards you, so that you always see it from the side.
      function faceYou() {
        const [u, v] = [bx, by + 0.004 * grown];
        const long = Math.hypot(u, v) || 1;
        const k = K * grown;
        const way = (ax * v - ay * u < 0 ? -k : k) / long;
        [ax, ay, az] = [v * way, -u * way, 0];
        const open = clamp(bz * 60);
        [bx, by, bz] = [(u / long) * k, (v / long) * k, 1.3 * k * open];
        oz += 0.02 * open;
        [dx, dy, dz] = [0, 0, k];
        return way > 0;
      }
      const spin = { c: 1, s: 0 }; // an extra turn in the plane of x and y, for sails
      const VX = new Float32Array(400), VY = new Float32Array(400), VZ = new Float32Array(400);
      const px = (x, y, z) => ox + (ax * x + bx * y + dx * z) * R;
      const py = (x, y, z) => oy - (ay * x + by * y + dy * z) * R;
      const pz = (x, y, z) => oz + az * x + bz * y + dz * z;

      function triangle(i, j, k, code) {
        const x1 = VX[i], y1 = VY[i], x2 = VX[j], y2 = VY[j], x3 = VX[k], y3 = VY[k];
        const area = (x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1);
        if (area > -0.02) return; // it looks away
        const z1 = VZ[i] / area, z2 = VZ[j] / area, z3 = VZ[k] / area;
        const xa = Math.max(left, Math.floor(Math.min(x1, x2, x3)));
        const xb = Math.min(right - 1, Math.ceil(Math.max(x1, x2, x3)));
        const ya = Math.max(top, Math.floor(Math.min(y1, y2, y3)));
        const yb = Math.min(bottom - 1, Math.ceil(Math.max(y1, y2, y3)));
        const who = id;
        for (let y = ya; y <= yb; y++) {
          // a, b and c say on which side of the three edges a pixel is.
          const v = y + 0.5, u = xa + 0.5;
          let a = (x3 - x2) * (v - y2) - (u - x2) * (y3 - y2);
          let b = (x1 - x3) * (v - y3) - (u - x3) * (y1 - y3);
          let c = (x2 - x1) * (v - y1) - (u - x1) * (y2 - y1);
          for (let p = y * w + xa, end = y * w + xb; p <= end; p++, a -= y3 - y2, b -= y1 - y3, c -= y2 - y1) {
            if (a > 0.25 || b > 0.25 || c > 0.25) continue;
            const z = a * z1 + b * z2 + c * z3;
            if (code < 0) {
              if (owner[p] === 1 && Math.abs(depth[p] - z) < 0.08) paint[p] |= SHADE;
            } else if (z > depth[p]) {
              depth[p] = z;
              owner[p] = who;
              paint[p] = code;
            }
          }
        }
      }
      function dotAt(x, y, z, code) {
        x = Math.floor(x);
        y = Math.floor(y);
        if (x < left || x >= right || y < top || y >= bottom) return;
        const p = y * w + x;
        if (z <= depth[p]) return;
        depth[p] = z;
        owner[p] = id;
        paint[p] = code;
      }
      function line(x1, y1, z1, x2, y2, z2, code) {
        const n = Math.max(1, Math.round(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1))));
        for (let i = 0; i <= n; i++) dotAt(lerp(x1, x2, i / n), lerp(y1, y2, i / n), lerp(z1, z2, i / n) + 0.004, code);
      }
      // A ball, in pixels. With stripes it is a balloon.
      function round(x, y, z, size, material, stripes = 0) {
        x = Math.round(x);
        y = Math.round(y);
        for (let j = Math.max(top, Math.ceil(y - size - 0.5)); j < Math.min(bottom, y + size); j++) {
          for (let i = Math.max(left, Math.ceil(x - size - 0.5)); i < Math.min(right, x + size); i++) {
            const [a, b] = [(i + 0.5 - x) / size, (y - j - 0.5) / size];
            const c = 1 - a * a - b * b;
            if (c <= 0) continue;
            const e = Math.sqrt(c);
            const p = j * w + i;
            const near = z + (e * size) / R;
            if (near <= depth[p]) continue;
            depth[p] = near;
            owner[p] = id;
            const m = stripes && Math.floor((a / Math.sqrt(1 - b * b)) * 2.5 + stripes) & 1 ? MAT.wall : material;
            paint[p] = m | tone(a * sx + b * sy + e * sz, day, e * sz - a * sx - b * sy);
          }
        }
      }
      const ballAt = (x, y, z, size, material, stripes) =>
        round(px(x, y, z), py(x, y, z), pz(x, y, z), Math.max(1, size * K * R * grown), MAT[material], stripes);
      const lineAt = (material, x1, y1, z1, x2, y2, z2) =>
        line(px(x1, y1, z1), py(x1, y1, z1), pz(x1, y1, z1), px(x2, y2, z2), py(x2, y2, z2), pz(x2, y2, z2), MAT[material] | tone(0.2, day, 1));

      function draw(model, unlit) {
        const { corners, faces, balls, lines } = model;
        if (model.flat && !faceYou()) dz = -dz; // from its other side
        for (let i = 0; i < corners.length; i++) {
          const q = corners[i];
          const x = q[0] * spin.c - q[1] * spin.s, y = q[0] * spin.s + q[1] * spin.c, z = q[2];
          VX[i] = px(x, y, z);
          VY[i] = py(x, y, z);
          VZ[i] = pz(x, y, z);
        }
        const k = 1 / (K * grown);
        for (const { m, n, a, count } of faces) {
          const d = ((ax * n[0] + (bx) * n[1] + dx * n[2]) * sx + (ay * n[0] + (by - lean * K * grown) * n[1] + dy * n[2]) * sy +
            (az * n[0] + bz * n[1] + dz * n[2]) * sz) * k;
          const near = (az * n[0] + bz * n[1] + dz * n[2]) * k;
          const code = (unlit && m === MAT.window ? MAT.slate : m) | tone(d, day, 2 * sz * near - d);
          triangle(a, a + 1, a + 2, code);
          if (count > 3) triangle(a, a + 2, a + 3, code);
        }
        for (const [x, y, z, size, m] of balls) round(px(x, y, z), py(x, y, z), pz(x, y, z), size * K * R * grown, m);
        for (const [x1, y1, z1, x2, y2, z2, m] of lines) {
          line(px(x1, y1, z1), py(x1, y1, z1), pz(x1, y1, z1), px(x2, y2, z2), py(x2, y2, z2), pz(x2, y2, z2), m | tone(0.2, day, 1));
        }
      }
      // The shadow a model throws on the ground: the same faces, laid flat away from the sun.
      function shadow(model) {
        if (day < 1.9) return;
        const k = 1 / (K * grown);
        const across = (ax * sx + ay * sy + az * sz) * k;
        const along = (dx * sx + dy * sy + dz * sz) * k;
        const over = (bx * sx + (by - lean * K * grown) * sy + bz * sz) * k;
        const long = 1 / Math.max(0.36, over);
        const flat = (i, x, y, z) => {
          const [a, b] = [x - Math.max(0, y) * across * long, z - Math.max(0, y) * along * long];
          VX[i] = px(a, 0, b);
          VY[i] = py(a, 0, b);
          VZ[i] = pz(a, 0, b);
        };
        model.corners.forEach(([x, y, z], i) => flat(i, x, y, z));
        for (const { n, a, count } of model.faces) {
          if (n[0] * across + n[1] * over + n[2] * along <= 0) continue;
          for (let i = 2; i < count; i++) triangle(a, a + i - 1, a + i, -1);
        }
        for (const [x, y, z, size] of model.balls) {
          for (let i = 0; i < 6; i++) flat(i, x + Math.cos(i * 1.05) * size, y, z - Math.sin(i * 1.05) * size);
          for (let i = 2; i < 6; i++) triangle(0, i - 1, i, -1);
        }
      }

      // ---- the sky behind it -----------------------------------------------
      const behind = new Uint32Array(w * h);
      const long = w + 260; // the clouds go round and come back
      const farther = new Uint16Array(long * h);
      const nearer = new Uint16Array(long * h);
      const front = new Uint16Array(long * h); // these pass in front of the planet
      {
        const tall = h > w;
        const c = random(tall ? 12 : 4);
        const put = (map, x, y, broad, high) => heap(map, long, h, x * w, y * h, broad, high, c);
        if (tall) {
          put(farther, 0.1, 0.2, 120, 40); put(farther, 1, 0.13, 90, 26); put(farther, 1.7, 0.24, 130, 40);
          put(nearer, 0.95, 0.86, 170, 78); put(nearer, 2, 0.84, 160, 60);
          put(front, 0.1, 0.98, 190, 62); put(front, 1.5, 1, 210, 54);
        } else {
          put(farther, 0.13, 0.36, 130, 40); put(farther, 0.62, 0.17, 90, 20); put(farther, 1.2, 0.3, 150, 36);
          put(nearer, 0.84, 0.82, 250, h * 0.44); put(nearer, 0.12, 0.94, 190, h * 0.26); put(nearer, 1.4, 0.9, 170, h * 0.3);
          put(front, 0.2, 1.05, 260, h * 0.2); put(front, 0.93, 1.06, 200, h * 0.17); put(front, 1.35, 1.05, 160, h * 0.15);
        }
      }
      let colours, cloudInks;
      const cloudTone = new Float32Array(3970);
      const mixed = (v, last, x, y) => clamp(Math.floor(v * last + 0.5 + (bayer(x, y) - 0.5) * 0.4), 0, last);
      const drift = (t, speed) => Math.floor(t * speed) % long;
      let sunX = 0, sunY = 0;
      function paintSky(from, to, t) {
        const [d1, d2] = [drift(t, 0.7), drift(t, 1.3)];
        const wide = 1 / Math.hypot(w * 0.8, h * 0.8);
        for (let y = from; y < to; y++) {
          for (let x = 0; x < w; x++) {
            let a = x + d2;
            if (a >= long) a -= long;
            let code = nearer[y * long + a];
            if (!code) {
              a = x + d1;
              if (a >= long) a -= long;
              code = farther[y * long + a];
            }
            if (code) behind[y * w + x] = cloudInks[mixed(cloudTone[code], 4, x, y)];
            else {
              const far = Math.sqrt((x - sunX) * (x - sunX) + (y - sunY) * (y - sunY)) * wide;
              behind[y * w + x] = colours[mixed(far, 7, x, y)];
            }
          }
        }
      }
      function paintFront(t) {
        const d = drift(t, 2);
        for (let y = Math.floor(h * 0.72); y < h; y++) {
          for (let x = 0, a = d; x < w; x++, a = a + 1 === long ? 0 : a + 1) {
            const code = front[y * long + a];
            if (code) pic.data[y * w + x] = cloudInks[mixed(cloudTone[code], 4, x, y)];
          }
        }
      }
      // The sun is a toy with rays, and the moon a ball that it shines on.
      const SUN = ["#ffc95c", "#ffe08a", "#fff6d0"].map((c) => pack(hex(c)));
      const MOON = ["#8e97c8", "#c9cde8", "#fffaf0"].map((c) => pack(hex(c)));
      function paintSun(t) {
        const size = clamp(R * 0.085, 5.5, 9);
        for (let y = -17; y <= 17; y++) {
          for (let x = -17; x <= 17; x++) {
            const [a, b] = [x / size, y / size];
            const far = Math.sqrt(a * a + b * b);
            if (far < 1) pic.set(sunX + x, sunY + y, SUN[far > 0.8 && y > 0 ? 0 : (a + 0.25) ** 2 + (b + 0.3) ** 2 < 0.3 ? 2 : 1]);
            else if (far > 1.25 && far < 1.8) {
              const ray = Math.abs((((Math.atan2(y, x) / TAU) * 10 + t * 0.12 + 10) % 1) - 0.5) * 2; // 1 on a ray
              if (far < 0.95 + ray * 0.85) pic.set(sunX + x, sunY + y, SUN[0]);
            }
            if (far > 0.72) continue;
            const lit = a * sx - b * sy + Math.sqrt(0.52 - far * far) * 0.2;
            const hole = (a - 0.18) ** 2 + (b + 0.22) ** 2 < 0.05 || (a + 0.3) ** 2 + (b - 0.18) ** 2 < 0.03;
            pic.set(2 * cx - sunX + x, 2 * cy - sunY + y, MOON[lit < 0 ? 0 : hole ? 1 : 2]);
          }
        }
      }

      // ---- everything that lives -------------------------------------------
      const things = world.things.map((t) => ({ ...t }));
      const fold = things.find((t) => t.name === "fold");
      const shepherd = things.find((t) => t.name === "shepherd");
      const mill = things.find((t) => t.name === "mill");
      const volcano = things.find((t) => t.name === "volcano");
      const lighthouse = things.find((t) => t.name === "light");
      const HOUSES = new Set(["cottage", "barn", "cabin", "blue", "church", "pagoda", "castle", "igloo", "giant", "mill"]);
      const windows = things.filter((t) => HOUSES.has(t.name));
      for (const t of windows) t.when = 1.6 + 3 * Math.sqrt(Math.acos(clamp(dot(t.at.up, fold.at.up), -1, 1)) / Math.PI);
      const plants = []; // what the visitor made grow
      const puffs = Array.from({ length: 70 }, () => ({ age: 1, life: 0 }));
      let nextPuff = 0;
      function puff(up, high, size, life, material, rise) {
        nextPuff = (nextPuff + 1) % puffs.length;
        Object.assign(puffs[nextPuff], { at: { up, x: up, z: up }, high, size, life, age: 0, material, rise });
      }
      const rings = [];
      const ring = (up, size) => {
        if (rings.length > 11) rings.shift();
        rings.push({ at: spot(up), size, age: 0 });
      };
      const bodies = []; // whales and fish, on their way through the air
      function leap(up, turned, size, life) {
        if (bodies.length < 4) bodies.push({ at: spot(up, turned), size, life, age: 0 });
      }

      const mover = () => ({ at: spot([0, 0, 1]), high: 22, stretch: 0, speed: 0, wake: 0 });
      const train = [0, 1, 2, 3].map(mover);
      const boat = mover();
      const balloon = mover();
      const penguins = [0, 1, 2, 3, 4, 5].map(mover);
      const drifting = [[20, -30, 1], [-14, 40, 0], [30, 70, 1], [4, 165, 0], [-20, -110, 1], [48, -170, 0]].map(([lat, lon, wet]) => (
        { up: direction(lat, lon), wet, seed: r() }));
      const bouncy = [...things.filter((t) => !t.still), ...train, boat, balloon, ...penguins];

      // ---- the sheep -------------------------------------------------------
      const LANTERN = [4.6, 10, 0]; // where it hangs on its post
      const inFold = [[-8.4, 1.6], [0, 4.6], [8.4, 1.6], [-5, -5.4], [5, -5.4]];
      const sheep = inFold.map(([x, z], i) => ({
        home: spot(step(fold.at, x, z), [2.6, 2.9, 0.3, 0.2, 2.8][i]),
        ...mover(), back: done, way: -1, wait: 2 + i * 1.3, jump: 0,
      }));
      const rim = spot(step(volcano.at, -3.6, 3.8), 0.4);
      const ice = spot(direction(-73, 28), 0.3);
      const tip = spot(direction(-4, 158), 0.5);
      // Where each of them is until somebody calls it.
      const lost = [
        (s) => Object.assign(s, { at: train[1].at, high: 4.3 + 5 }),
        (s) => Object.assign(s, { at: { ...boat.at, up: step(boat.at, 2.6, 0) }, high: 3 }),
        (s) => Object.assign(s, { at: rim, high: volcano.high + 23.4 }),
        (s) => Object.assign(s, { at: ice, high: heightAt(ice.up) }),
        (s) => Object.assign(s, { at: tip, high: heightAt(tip.up) + 13.5 }),
      ];
      const backHome = () => sheep.filter((s) => s.back).length;
      let since = done ? 1e9 : -1; // seconds since the last one came home
      let told = done;
      let follow = null; // the place the planet turns to by itself, and for how long
      let watching = 0;

      function call(s) {
        s.way = 0;
        s.from = { up: s.at.up.slice(), high: s.high };
        s.angle = Math.acos(clamp(dot(s.from.up, s.home.up), -1, 1));
        s.lasts = Math.max(2.2, (s.angle * 95) / SHEEP);
        s.hops = Math.max(3, Math.round((s.angle * 95) / 9));
        s.at = spot(s.from.up);
        follow = s;
        watching = 1e9;
      }
      function comeHome(s) {
        s.back = true;
        s.way = -1;
        s.at = s.home;
        s.high = heightAt(s.home.up);
        follow = { at: fold.at };
        watching = 2;
        shepherd.speed += 9;
        // Flowers come up around the fold for every one of them.
        const n = backHome();
        for (let i = 0; i < 2; i++) bloomAt((n - 1) * 2 + i, 0);
        for (let i = 0; i < 5; i++) puff(step(fold.at, (r() - 0.5) * 14, (r() - 0.5) * 14), 7, 1.6, 1.6, "blossom", 9);
        if (n === 5) {
          since = 0;
          watching = 9;
        }
      }
      function bloomAt(i, size) {
        const a = (i / 10) * TAU + 0.3;
        grow(thing("bloom", step(fold.at, Math.cos(a) * 16, Math.sin(a) * 16), 0), size);
      }
      function grow(t, size) {
        t.size = size;
        things.push(t);
        bouncy.push(t);
      }
      if (done) for (let i = 0; i < 10; i++) bloomAt(i, 1);

      function moveSheep(s, i, t, dt) {
        s.jump = Math.max(0, s.jump - dt * 2.2);
        s.wait -= dt;
        if (s.back) {
          s.high = heightAt(s.home.up);
          s.at = s.home;
          if (s.wait < 0) [s.jump, s.wait] = [1, 5 + r() * 9];
        } else if (s.way < 0) {
          lost[i](s);
          if (s.wait < 0) [s.jump, s.wait] = [1, 2.6 + r() * 2];
        } else {
          s.way += dt / s.lasts;
          if (s.way >= 1) return comeHome(s);
          const up = unit(s.from.up.map((v, j) => (v * Math.sin((1 - s.way) * s.angle) + s.home.up[j] * Math.sin(s.way * s.angle)) / Math.sin(s.angle)));
          const ahead = up.map((v, j) => v - s.at.up[j]);
          s.at.up = up;
          if (Math.hypot(...ahead) > 1e-6) turnTo(s.at, ahead);
          const down = clamp((s.way * s.angle * 95) / 22);
          const hop = (s.way * s.hops) % 1;
          s.high = lerp(s.from.high, heightAt(up), down * down) + Math.sin(hop * Math.PI) * 6;
          if (hop < s.hop && !heightAt(up)) ring(up, 5);
          s.hop = hop;
        }
      }
      function drawSheep(s, size, n) {
        id = s.id = 5000 + n;
        const high = s.high + Math.sin(s.jump * Math.PI) * 6;
        s.seen = stand(s.at, high, size, s.stretch);
        if (!s.seen) return;
        faceYou();
        [s.x, s.y, s.z] = [ox, py(0, 3, 0), oz];
        for (const x of [-2.6, -1.4, 1.2, 2.4]) lineAt("dark", x, 0, 1, x, 2, 1);
        ballAt(-1.5, 4.2, 0, 2.8, "wool");
        ballAt(1.1, 4.4, 0, 2.7, "wool");
        ballAt(4.4, 5.6, 0.6, 1.7, "dark");
        ballAt(3.4, 7.3, 0.4, 1.3, "wool");
        ballAt(2.9, 3.4, 2, 0.8, "roof");
      }

      // ---- turning, hovering, pressing -------------------------------------
      let [vx, vy, vz] = [0, SPIN, 0]; // how fast it turns, around right, up and towards you
      let held = null; // where the pointer took hold of it
      let wanted = null; // a press on the ground, which counts once the pointer is let go without dragging
      let hot = null; // the thing the pointer is at
      let over = 0; // how long it has been over open sea
      const grip = (x, y) => {
        const [a, b] = [(x - cx) / R, (cy - y) / R];
        const d = a * a + b * b;
        return unit([a, b, d < 0.5 ? Math.sqrt(1 - d) : 0.5 / Math.sqrt(d)]);
      };
      // The place on the ground under a pixel, if there is one.
      function placeAt(x, y) {
        const [a, b] = [(x - cx) / R, (cy - y) / R];
        if (a * a + b * b > 0.96) return null;
        const c = Math.sqrt(1 - a * a - b * b);
        const up = unit(back(a, b, c));
        const high = heightAt(up) * UNIT * LEAN * c;
        return unit(back(a, b - high, Math.sqrt(Math.max(0.01, 1 - a * a - (b - high) ** 2))));
      }
      function nearest(x, y, list, limit) {
        let best = null;
        for (const t of list) {
          if (!t.seen || t.z < 0.05) continue;
          const d = Math.hypot(t.x - x, t.y - y);
          if (d < limit) [best, limit] = [t, d];
        }
        return best;
      }
      const poke = (t, much = 7) => {
        t.speed += much;
        t.wake = 1;
        if (t.jump === 0) t.jump = 1;
      };
      function useGround(x, y) {
        const up = placeAt(x, y);
        if (!up) return;
        if (!heightAt(up)) {
          ring(up, 9);
          if (coast[cellAt(up)] > 60) leap(up, r() * 6, 0.45, 1.1);
          return;
        }
        // Something grows there that belongs there.
        const kind = names[ground[cellAt(up)] >> 6];
        const pick = (...from) => from[Math.floor(r() * from.length)];
        const name = { snow: "snowfir", ice: "snowfir", dune: "cactus", ridge: "cactus", blossom: "cherry", path: "palm", moss: "tree" }[kind] || pick("flowers", "oak", "tree", "flowers", "maple");
        const plant = thing(name, up, r() * 6);
        if (plants.length < PLANTS) grow(plant, 0);
        else Object.assign(plants[0], plant, { size: 0 });
        plants.push(plants.length < PLANTS ? plant : plants.shift());
      }

      function handle(t, dt, p) {
        if (p && p.down) {
          const now = grip(p.x, p.y);
          if (held) {
            const move = cross(held, now);
            turn(...move);
            const k = Math.min(1, dt * 14);
            [vx, vy, vz] = [lerp(vx, move[0] / dt, k), lerp(vy, move[1] / dt, k), lerp(vz, move[2] / dt, k)];
          }
          held = now;
          if (wanted && Math.hypot(p.x - wanted[0], p.y - wanted[1]) > 5) wanted = null;
          if (Math.hypot(p.dx, p.dy) > 1 && since < 0) watching = 0; // whoever turns it knows better
        } else {
          held = null;
          if (wanted) useGround(...wanted);
          wanted = null;
          const speed = Math.hypot(vx, vy, vz) || 1;
          // It keeps the way it was pushed, and slowly remembers its own axis, which sways.
          const own = [Math.sin(t * 0.021) * 0.45, 1, Math.sin(t * 0.013) * 0.2];
          const keep = Math.exp(-dt / 9);
          const goal = unit([vx, vy, vz].map((v, i) => lerp(own[i], v / speed, keep)));
          const wish = (reduced ? 0.02 : SPIN) * (hot ? 0.3 : 1);
          const k = 1 - Math.exp(-dt / GLIDE);
          [vx, vy, vz] = [vx, vy, vz].map((v, i) => lerp(v, goal[i] * wish, k));
          if (watching > 0 && follow) {
            watching -= dt;
            const v = seen(follow.at.up);
            const pull = cross(v, [0, 0.06, 1]);
            const long = Math.hypot(...pull) || 1;
            const hard = 1 - Math.exp(-dt * 3);
            const far = Math.min(1.5, long * 2.2 + (v[2] < 0 ? 1 : 0)) / long;
            [vx, vy, vz] = [vx, vy, vz].map((u, i) => lerp(u, pull[i] * far, hard));
          }
          turn(vx * dt, vy * dt, vz * dt);
        }

        const before = hot;
        hot = p ? nearest(p.x, p.y, sheep, 14) || nearest(p.x, p.y, bouncy, 13) : null;
        if (hot && hot !== before) poke(hot);
        if (hot) hot.wake = 1;
        const up = p && !hot && !p.down ? placeAt(p.x, p.y) : null;
        over = up && coast[cellAt(up)] > 120 ? over + dt : 0;
        if (over > 0.35 && !bodies.some((b) => b.size > 0.8)) leap(up, r() * 6, 1, 5);
      }

      // ---- one frame -------------------------------------------------------
      function pool(size) {
        // Warm light on the ground around the last thing that stood somewhere.
        if (day > 1.7) return;
        size *= R * K;
        for (let y = Math.max(top, Math.floor(oy - size)); y < Math.min(bottom, oy + size); y++) {
          for (let x = Math.max(left, Math.floor(ox - size)); x < Math.min(right, ox + size); x++) {
            const p = y * w + x;
            if (owner[p] !== 1 || Math.abs(depth[p] - oz) > 0.12) continue;
            const far = Math.hypot(x + 0.5 - ox, y + 0.5 - oy) / size;
            if (1.15 - far > bayer(x, y) && (paint[p] & 7) < 2) paint[p] = (paint[p] & ~15) | 2;
          }
        }
      }
      function drawTrain(t) {
        train.forEach((car, i) => {
          along(RAILS, t * TRAIN - i * 8.6 + 16, car.at);
          id = 1000 + i;
          car.id = id;
          car.seen = stand(car.at, 4.3 + Math.abs(car.stretch) * 5, 1.25, car.stretch);
          if (!car.seen) return;
          [car.x, car.y, car.z] = [ox, oy, oz];
          draw(i ? MODELS["wagon" + (i - 1)] : MODELS.engine);
        });
      }
      function drawRails() {
        id = 1;
        for (const side of [-1.1, 1.1]) {
          let last = null;
          for (let i = 0; i <= RAILS.length; i += 3) {
            const at = world.ties[(i / 3) % world.ties.length | 0];
            const ok = stand(at, 4.5);
            const now = ok ? [px(0, 0, side), py(0, 0, side), pz(0, 0, side)] : null;
            if (last && now) line(...last, ...now, MAT.wood | tone(0.2, day, 1));
            last = now;
          }
        }
      }

      function drawBoat(t) {
        along(BOAT_WAY, t * BOAT + 170, boat.at);
        const rock = Math.sin(t * 1.3) * 0.12;
        Object.assign(spin, { c: Math.cos(rock), s: Math.sin(rock) });
        id = boat.id = 1010;
        boat.seen = stand(boat.at, Math.abs(boat.stretch) * 8, 1.35, boat.stretch);
        if (boat.seen) {
          draw(MODELS.boat);
          [boat.x, boat.y, boat.z] = [ox, py(0, 5, 0), oz];
        }
        Object.assign(spin, { c: 1, s: 0 });
      }

      function drawBody(b) {
        // It swims along a circle that is mostly under water: head, back and then the tail.
        const p = b.age / b.life;
        if (!stand(b.at, 0, b.size)) return;
        id = 1020;
        const whale = b.size > 0.8;
        const [arc, gap] = whale ? [13, 0.16] : [9, 0.2];
        faceYou();
        const head = lerp(-1.5, 3, p);
        for (let i = 0; i < 10; i++) {
          const a = head - i * gap;
          if (Math.abs(a) > 1.9) continue;
          const [x, y] = [Math.sin(a) * arc, Math.cos(a) * arc - (whale ? 7.5 : 2)];
          const m = whale ? "hide" : "roof";
          ballAt(x, y, 0, [3, 3.7, 4, 4, 3.8, 3.3, 2.7, 2.1, 1.6, 1.4][i], m);
          if (i === 9) for (const [along, off] of [[-1.6, 1.4], [-2.8, 2.8], [-1.6, -1.4], [-2.8, -2.8]]) ballAt(x + along * Math.cos(a) + off * Math.sin(a), y - along * Math.sin(a) + off * Math.cos(a), 0, 1.4, m);
        }
        if (whale && !b.blown && p > 0.28) {
          b.blown = true;
          for (let i = 0; i < 5; i++) puff(step(b.at, 4 + (r() - 0.5) * 3, (r() - 0.5) * 3), 6 + i * 1.5, 1.7, 1.2 + i * 0.12, "foam", 5);
        }
      }

      function drawPenguin(p, t, i) {
        const a = (i / 6) * TAU + t * 0.12;
        p.at = spot(step(world.ice, Math.cos(a) * 11, Math.sin(a) * 8), -a);
        id = p.id = 1030 + i;
        const high = heightAt(p.at.up);
        p.seen = stand(p.at, high + Math.abs(p.stretch) * 9, 1, p.stretch);
        if (!p.seen) return;
        faceYou();
        [p.x, p.y, p.z] = [ox, oy, oz];
        ballAt(0, 1.7, 0, 1.9, "dark");
        ballAt(0, 1.6, 0.8, 1.4, "wall");
        ballAt(0, 4, 0, 1.3, "dark");
        lineAt("gold", 1, 4, 1.6, 2.2, 3.8, 1.6);
      }

      function drawBalloon(t, dt) {
        const a = t * 0.045 + 0.5;
        balloon.at.up = unit([Math.sin(a), 0.42 + Math.sin(t * 0.03) * 0.3, Math.cos(a)]);
        turnTo(balloon.at, [Math.cos(a), 0, -Math.sin(a)]);
        balloon.high = lerp(balloon.high, balloon.wake > 0.1 ? 34 : 21 + Math.sin(t * 0.4) * 2, dt * 1.5);
        id = balloon.id = 1040;
        balloon.seen = stand(balloon.at, balloon.high, 1, balloon.stretch * 0.5);
        if (!balloon.seen) return;
        [balloon.x, balloon.y, balloon.z] = [ox, py(0, 9, 0), oz];
        draw(MODELS.basket);
        for (const x of [-1, 1]) lineAt("wood", x, 2, 0, x * 3, 7, 0);
        ballAt(0, 11.5, 0, 6.8, "roof", t * 0.15 + 10);
        if (balloon.wake > 0.1) ballAt(0, 3.6, 0, 1, "lamp");
      }

      function drawClouds(t, dt, slip) {
        for (const c of drifting) {
          // They hang in the air, which only slowly follows the planet when it is spun.
          const v = seen(c.up);
          const push = cross(slip, v).map((q) => -q * dt);
          push[0] += dt * 0.012;
          c.up = unit(back(...v.map((q, i) => q + push[i])));
          c.at = spot(c.up);
          id = CLOUD;
          c.seen = stand(c.at, 21);
          if (!c.seen) continue;
          [c.x, c.y, c.z] = [ox, oy, oz];
          for (const [x, y, z, size] of [[-5.4, 0, 0.6, 3.6], [-1, 1.4, -0.6, 4.9], [4, 0.4, 0, 4.2], [7.6, -0.4, 0.8, 2.6], [0.8, -0.4, 1.8, 3.8]]) ballAt(x, y, z, size, "cloud");
          if (!c.wet || (t * 0.05 + c.seed) % 1 > 0.6) continue;
          id = CLOUD;
          for (let i = 0; i < 11; i++) {
            const y = -3 - ((t * 1.1 + i * 0.37) % 1) * 15;
            lineAt("shallow", i * 1.05 - 5, y, (i % 3) - 1, i * 1.05 - 5, y - 1.6, (i % 3) - 1);
          }
        }
      }
      // Their shadows: a few round patches on the ground, straight away from the sun.
      function shadeClouds() {
        for (const c of drifting) {
          const v = seen(c.up).map((q) => q * (1 + 21 * UNIT));
          for (const [x, size] of [[-4.4, 4], [0.6, 5.4], [5, 4.2]]) {
            const o = [v[0] + x * UNIT, v[1], v[2]];
            const along = o[0] * sx + o[1] * sy + o[2] * sz;
            const rest = along * along - dot(o, o) + 1;
            if (along < 0.2 || rest < 0) continue;
            const far = along - Math.sqrt(rest);
            const [qx, qy, qz] = [o[0] - sx * far, o[1] - sy * far, o[2] - sz * far];
            const wide = size * UNIT;
            for (let y = Math.max(top, Math.floor(cy - (qy + wide) * R)); y <= Math.min(bottom - 1, cy - (qy - wide) * R); y++) {
              for (let i = Math.max(left, Math.floor(cx + (qx - wide) * R)); i <= Math.min(right - 1, cx + (qx + wide) * R); i++) {
                const p = y * w + i;
                if (owner[p] !== 1) continue;
                const [a, b, d] = [(i + 0.5 - cx) / R - qx, (cy - y - 0.5) / R - qy, depth[p] - qz];
                if (a * a + b * b + d * d < wide * wide) paint[p] |= SHADE;
              }
            }
          }
        }
      }

      // From time to time, for a quarter of a minute, a rainbow stands next to a rain cloud.
      let bow = null;
      function drawRainbow(dt) {
        if (!bow || evening) return (bow = null);
        bow.age += dt;
        if (bow.age > 14) return (bow = null);
        if (!stand(bow.at, 2)) return;
        id = CLOUD;
        const [from, to] = [smooth(11, 14, bow.age), smooth(0, 3, bow.age)];
        ["roof", "gold", "young", "slate"].forEach((m, band) => {
          const far = 17 - band;
          for (let i = Math.floor(from * 24); i < Math.floor(to * 24); i++) {
            const [a, b] = [Math.PI * (1 - i / 24), Math.PI * (1 - (i + 1) / 24)];
            lineAt(m, Math.cos(a) * far, Math.sin(a) * far, 0, Math.cos(b) * far, Math.sin(b) * far, 0);
          }
        });
      }

      function drawBirds(t) {
        id = CLOUD;
        const a = t * 0.2 + 2;
        const [c, s] = [Math.cos(0.5), Math.sin(0.5)];
        const at = { up: [Math.cos(a), Math.sin(a) * s, Math.sin(a) * c], x: [-Math.sin(a), Math.cos(a) * s, Math.cos(a) * c] };
        at.z = cross(at.x, at.up);
        if (!stand(at, 27)) return;
        for (let i = 0; i < 7; i++) {
          const side = i - 3;
          const [x, y] = [px(-Math.abs(side) * 4, 0, side * 4), py(-Math.abs(side) * 4, 0, side * 4)];
          const wing = Math.floor(t * 3 + i * 0.4) % 3 === 0 ? 0 : -1;
          for (const [q, up] of [[-2, wing], [-1, 0], [0, 0.99], [1, 0], [2, wing]]) dotAt(x + q, y + up, oz, MAT.dark | 1);
        }
      }

      function drawLighthouse(t, dt) {
        const l = lighthouse;
        if (!stand(l.at, l.high) || (day > 1.7 && l.wake < 0.05)) return;
        // Two beams that sweep over sea and land, and warm what they touch.
        l.angle = (l.angle || 0) + dt * (0.55 + l.wake * 2);
        const [c, s] = [Math.cos(l.angle), Math.sin(l.angle)];
        const [lx, ly] = [px(0, 18, 0), py(0, 18, 0)];
        const [ex, ey] = [px(c * 40, 12, s * 40) - lx, py(c * 40, 12, s * 40) - ly];
        const far = Math.hypot(ex, ey);
        const size = Math.ceil(far + 8);
        for (let y = Math.max(top, Math.floor(ly - size)); y < Math.min(bottom, ly + size); y++) {
          for (let x = Math.max(left, Math.floor(lx - size)); x < Math.min(right, lx + size); x++) {
            const p = y * w + x;
            if (!owner[p]) continue;
            const [a, b] = [x + 0.5 - lx, y + 0.5 - ly];
            const along = (a * ex + b * ey) / (far * far + 1);
            if (along < 0.02 || along > 1) continue;
            const off = Math.abs(a * ey - b * ex) / (far + 0.01);
            if (off > 1 + along * 6 || (paint[p] & 7) > 1) continue;
            if (1.1 - along > bayer(x, y)) paint[p] = (owner[p] === 1 && along < 0.55 ? MAT.gold : paint[p] & ~15) | 2;
          }
        }
      }

      function drawWaves(t) {
        id = 1;
        for (const { up, seed } of world.waves) {
          const on = (t * 0.16 + seed) % 1;
          if (on > 0.62) continue;
          const z = m6 * up[0] + m7 * up[1] + m8 * up[2];
          if (z < 0.35) continue;
          const x = Math.round(cx + (m0 * up[0] + m1 * up[1] + m2 * up[2]) * R + on * 4);
          const y = Math.round(cy - (m3 * up[0] + m4 * up[1] + m5 * up[2]) * R);
          const wide = on < 0.12 || on > 0.5 ? 1 : 2;
          for (let i = -wide; i <= wide; i++) {
            const p = (y + (Math.abs(i) === wide ? 1 : 0)) * w + x + i;
            if (owner[p] === 1 && WET.has(paint[p] >> 4)) paint[p] = MAT.shallow | (paint[p] & 15);
          }
        }
        for (const q of rings) {
          if (!stand(q.at, 0.3)) continue;
          const far = q.size * (0.25 + q.age);
          for (let i = 0; i < 20; i++) {
            const a = (i / 20) * TAU;
            const [x, y] = [Math.floor(px(Math.cos(a) * far, 0, Math.sin(a) * far)), Math.floor(py(Math.cos(a) * far, 0, Math.sin(a) * far))];
            const p = y * w + x;
            if (owner[p] === 1 && WET.has(paint[p] >> 4) && (i & 1 || q.age < 0.6)) paint[p] = MAT.foam | (paint[p] & 15);
          }
        }
      }
      const WET = new Set(["deep", "water", "shallow"].map((n) => names.indexOf(n)));

      // Puts it all on the screen, with a line around whatever stands in front of something.
      const CREAM = pack(hex("#fff6d8"));
      const INK = pack(hex(INKS.ink));
      function show(bob, warm) {
        const out = pic.data;
        for (let y = top; y < bottom; y++) {
          const to = (y + bob) * w;
          if (to < 0 || to >= out.length) continue;
          for (let x = left, p = y * w + left; x < right; x++, p++) {
            const own = owner[p], l = owner[p - 1], e = owner[p + 1], n = owner[p - w], s = owner[p + w];
            if (l !== own || e !== own || n !== own || s !== own) {
              const near = depth[p] + 0.014;
              let edge = own ? 1 : 0, from = 0;
              if (l > edge && l < CLOUD && l !== own && depth[p - 1] > near) edge = l, from = p - 1;
              if (e > edge && e < CLOUD && e !== own && depth[p + 1] > near) edge = e, from = p + 1;
              if (n > edge && n < CLOUD && n !== own && depth[p - w] > near) edge = n, from = p - w;
              if (s > edge && s < CLOUD && s !== own && depth[p + w] > near) edge = s, from = p + w;
              if (from) {
                out[to + x] = edge >= 5000 ? INK : edge === warm ? CREAM : LINES[paint[own ? p : from]];
                continue;
              }
            }
            if (own) out[to + x] = COLOURS[paint[p]];
          }
        }
      }

      // The light that is lost: a warm speck with a soft edge, breathing.
      const SPECK = pack(hex("#fffae6"));
      const HALO = pack(hex("#f5d391"));
      function speck(x, y, size, t, core = 1) {
        x = Math.round(x);
        y = Math.round(y);
        const wide = size * (1 + 0.14 * Math.sin(t * 2.1));
        for (let j = -Math.ceil(wide); j <= wide; j++) {
          for (let i = -Math.ceil(wide); i <= wide; i++) {
            const far = Math.hypot(i, j);
            if (far < core * (size > 5 ? 1.6 : 1.1)) pic.set(x + i, y + j, SPECK);
            else if (far < wide && (1 - far / wide) * 0.9 > bayer(x + i, y + j)) pic.set(x + i, y + j, HALO);
          }
        }
      }
      // What the shepherd thinks of, now and then, while there is one missing.
      const THOUGHT = ["...####", ".##oooo##.##", "#oooooooo####", "#oooooooo#o##", "#oooooooo###", ".#oooooo##", "..#.#..#.#", "..#.#..#.#"];
      function think(bob) {
        const [x, y] = [Math.round(shepherd.x + 13), Math.round(shepherd.y + bob - 10)];
        for (let j = -5; j < 13; j++) {
          for (let i = -5; i < 18; i++) {
            const q = Math.max(Math.abs(i - 6) - 5, 0) ** 2 + Math.max(Math.abs(j - 3.5) - 2, 0) ** 2;
            if (q < 31) pic.set(x + i, y + j, q > 21 || (THOUGHT[j] || "")[i] === "#" ? INK : CREAM);
          }
        }
        for (const i of [-10, -7]) for (let k = 0; k < 4; k++) pic.set(x + i + (k & 1), y + 7 + (k >> 1), CREAM);
      }

      let frames = 0, was = 0;
      let sway = [0, 0, 0]; // how fast the air turns
      let steam = 0, smoke = 0;
      const lamp = { x: 0, y: 0, z: 0, seen: false };
      return {
        frame(t, dt, pointer) {
          // The sun, and with it all the light.
          const a = 2.5 - (t / SUN_ROUND) * TAU;
          sunX = Math.round(cx + Math.cos(a) * Math.min(R * 1.66, w / 2 - 12));
          sunY = Math.round(cy - Math.sin(a) * Math.min(R * 1.4, h / 2 - 14));
          [sx, sy, sz] = unit([Math.cos(a), Math.sin(a), 0.78]);
          if (since >= 0 && since < 1e8) since += dt;
          evening = since < 0 ? 0 : smooth(0, 3.4, since) * (1 - smooth(19, 26, since));
          for (let i = 0; i < 258; i++) {
            light[i] = Math.round(lerp(dayFor(i / 128 - 1, DAY), dayFor(i / 128 - 1, EVENING), evening) * 32);
          }
          const p = pointer && { ...pointer };
          const bob = reduced ? 0 : Math.round(Math.sin(t * 0.5) * 2.2);
          if (p) p.y -= bob;
          handle(t, dt, p);

          for (const b of bouncy) {
            b.speed += (-b.stretch * 160 - b.speed * 5) * dt;
            b.stretch = clamp(b.stretch + b.speed * dt * 0.35, -0.4, 0.6);
            b.wake = Math.max(0, b.wake - dt * 0.7);
            if (b.size < b.full) b.size = Math.min(b.full, b.size + dt * 1.6);
          }

          owner.fill(0, top * w, bottom * w);
          depth.fill(-9, top * w, bottom * w);
          drawGround(t);
          drawWaves(t);
          drawRails();
          for (const s of things) {
            const tall = stand(s.at, s.high, s.size, s.stretch);
            s.seen = tall;
            if (tall) shadow(s.model);
          }
          train.forEach((car, i) => stand(car.at, 4.3, 1.25) && shadow(i ? MODELS.wagon0 : MODELS.engine));
          if (stand(boat.at, 0, 1.35)) shadow(MODELS.boat);
          shadeClouds();

          things.forEach((s, i) => {
            if (!s.seen) return;
            id = s.id = i + 2;
            stand(s.at, s.high, s.size, s.stretch);
            [s.x, s.y, s.z] = [ox, py(0, s.model.middle, 0), oz];
            const unlit = since >= 0 && since < s.when;
            if (s.when && !unlit) pool(9);
            draw(s.model, unlit);
            if (s === mill) {
              s.angle = (s.angle || 0) + dt * (0.7 + s.wake * 7);
              // Like in a real mill the sails turn to the wind, which always comes from you.
              Object.assign(spin, { c: Math.cos(s.angle), s: Math.sin(s.angle) });
              [ox, oy, oz] = [px(0, 12.6, 0), py(0, 12.6, 0), pz(0, 12.6, 0) + 0.06];
              id = 1050;
              draw(MODELS.sails);
              Object.assign(spin, { c: 1, s: 0 });
            }
          });
          drawTrain(t);
          drawBoat(t);
          penguins.forEach((q, i) => drawPenguin(q, t, i));

          // The sheep, the lantern, and a lamb once they are all there.
          sheep.forEach((s, i) => {
            moveSheep(s, i, t, dt);
            drawSheep(s, s.back ? 0.8 : 1.15, i);
          });
          const many = backHome();
          if (since > 7) {
            const at = spot(step(fold.at, Math.sin(t * 0.3) * 1.5, 9.6), 0);
            drawSheep({ at, high: fold.high, jump: (t * 0.7) % 3 > 2 ? (t * 0.7) % 1 : 0, stretch: 0 }, 0.6, 9);
          }
          id = 1060;
          lamp.seen = stand(fold.at, fold.high);
          if (lamp.seen) {
            pool(8 + many * 4);
            faceYou();
            [lamp.x, lamp.y, lamp.z] = [px(...LANTERN), py(...LANTERN), pz(...LANTERN)];
            ballAt(...LANTERN, 2.4, told ? "lamp" : "dark");
            lineAt("dark", LANTERN[0], 12, 0, LANTERN[0], 13, 0);
          }

          for (const b of bodies) {
            b.age += dt;
            drawBody(b);
          }
          while (bodies.length && bodies[0].age > bodies[0].life) bodies.shift();
          for (const q of rings) q.age += dt * 0.7;
          while (rings.length && rings[0].age > 1) rings.shift();

          // Smoke out of the volcano and steam out of the train.
          smoke -= dt * (1 + volcano.wake * 5);
          if (smoke < 0) {
            smoke = 0.9 + r() * 0.5;
            puff(step(volcano.at, (r() - 0.5) * 5, (r() - 0.5) * 5), volcano.high + 23, 4 + r() * 1.6, 6, volcano.wake > 0.2 && r() < 0.6 ? "lava" : "ash", 4.4);
          }
          steam -= dt * (1 + train[0].speed * 0.2);
          if (steam < 0) {
            steam = 0.5;
            puff(step(train[0].at, 2.4, 0), 10.5, 1.9, 2.2, "cloud", 4);
          }
          for (const q of puffs) {
            if (q.age >= q.life) continue;
            q.age += dt;
            q.high += q.rise * dt * (1 - (q.age / q.life) * 0.5);
            id = CLOUD;
            if (!q.at || !stand(q.at, q.high)) continue;
            const u = q.age / q.life;
            ballAt(0, 0, 0, q.size * Math.sin(Math.PI * Math.pow(clamp(u), 0.55)), q.material);
          }
          drawBalloon(t, dt);
          drawBirds(t);
          drawRainbow(dt);
          const slip = [vx - sway[0], vy - sway[1], vz - sway[2]];
          sway = sway.map((v, i) => v + slip[i] * Math.min(1, dt * 1.4));
          drawClouds(t, dt, slip);
          drawLighthouse(t, dt);

          // Now and then: a whale by itself, and a rainbow.
          if (Math.floor(t / 21) !== Math.floor((t - dt) / 21)) {
            const open = world.waves.filter((q) => seen(q.up)[2] > 0.55 && coast[cellAt(q.up)] > 100);
            if (open.length) leap(open[Math.floor(r() * open.length)].up, r() * 6, 1, 6);
          }
          if (Math.floor((t - 11) / 37) !== Math.floor((t - 11 - dt) / 37)) {
            const wet = drifting.find((c) => c.wet && c.seen && c.z > 0.6);
            if (wet) {
              const at = spot(wet.up);
              turnTo(at, back(1, 0, 0));
              bow = { at, age: 0 };
            }
          }
          if (since > 0) {
            // Out of every house comes a paper lantern as its windows light up.
            for (const s of windows) {
              if (since > s.when && since - dt <= s.when) puff(s.at.up, s.high + 9, 2, 9, "window", 4.6);
            }
          }

          // The sky changes slowly, so it is painted a strip at a time.
          if (!frames || evening !== was) {
            colours = skyColours(evening);
            cloudInks = cloudColours(evening);
          }
          const strips = !frames ? 1 : evening !== was ? 4 : 10;
          for (let i = 1; i < 3970 && frames % strips === 0; i++) {
            const [across, down] = [((i - 1) % 63) / 31 - 1, Math.floor((i - 1) / 63) / 31 - 1];
            cloudTone[i] = 0.5 + (across * sx - down * sy) * 0.5 - down * 0.3;
          }
          paintSky(Math.floor((h * (frames % strips)) / strips), Math.floor((h * ((frames % strips) + 1)) / strips), t);
          was = evening;
          frames++;
          pic.data.set(behind);
          paintSun(t);
          show(bob, hot ? hot.id : 0);
          paintFront(t);

          if (!told) {
            // The light is in the lantern. It grows with every sheep, and rises at the end.
            const up = smooth(4, 7.4, since);
            const free = depth[clamp(Math.round(lamp.y), 0, h - 1) * w + clamp(Math.round(lamp.x), 0, w - 1)] <= lamp.z + 0.05;
            const [x, y] = [lamp.x, lamp.y + bob - up * R * 0.42];
            if (lamp.seen && (free || up > 0)) speck(x, y, [4.4, 5.4, 6.4, 7.6, 9, 11][many] + up * 3, t);
            if (since > 8) {
              told = true;
              found(x, y);
            }
          }
          else if (lamp.seen && depth[Math.round(lamp.y) * w + Math.round(lamp.x)] <= lamp.z + 0.05) speck(lamp.x, lamp.y + bob, 5, t, 0);
          if (many < 5 && shepherd.seen && shepherd.z > 0.4 && ((t + 9.5) % 13 < 3.4 || shepherd.wake > 0.1)) think(bob);
          pic.show();
        },
        press(x, y) {
          const s = nearest(x, y, sheep.filter((q) => !q.back && q.way < 0), 16);
          const t = nearest(x, y, bouncy, 9);
          wanted = null;
          if (s) call(s);
          else if (t) poke(t, 12);
          else wanted = [x, y];
        },
      };
    },
  });
})();
