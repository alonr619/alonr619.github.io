// A tiny round planet you can turn in your hand, with a whole toy life on it. It is a small
// software renderer: the ground is a sphere with a few terraces, looked up pixel by pixel in
// a map painted when the world opens; everything that stands on it is a little model of flat
// faces and balls with a depth for every pixel, so it hides behind the edge properly. A tiny
// sun goes round it, and that is the only light there is.
//
// The puzzle: five sheep have to get home, and the planet is a machine for that. One only needs
// a tap, the others need the sun, the rain, the night, or one thing after another. The sun, the
// rain cloud and the planet itself can be dragged; what is tapped shows what it is waiting for.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, hex, mix, pack, bayer, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const SPIN = 0.06; // how fast it turns by itself once all is solved, in radians a second
  const GLIDE = 0.35; // seconds a push takes to die down
  const SUN_ROUND = 280; // seconds the sun takes to go round, once it goes by itself
  // How long these take at best, in seconds: the ice in full sun, the volcano in the middle of
  // the rain, the balloon while the mill turns, the boat one way, the balloon there and back.
  const [MELT, COOL, FILL, SAIL, FLY] = [4, 4.5, 4.5, 5.5, 9];
  // All lengths in the file are in units: 95 of them are the radius of the planet.
  const SHEEP = 50; // how far one gets in a second on its way home
  const TERRACES = [0, 1.3, 4.3, 8.6, 14]; // how high the steps of the land are: sea, beach, land, hills, mesa
  // From straight above you would see nothing but roofs. So everything that has a height is
  // also pushed up the screen a bit, like the little houses on an old map.
  const LEAN = 0.76;
  const START = { lat: 4, lon: 19 }; // the place in the middle at first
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
    storm: "stone stone frost frost white ice violet",
    crag: "ink ink ink ink ink ink ink", // these two change while the volcano cools
    cloud: "plum mauve blush white white frost stone",
  };
  const names = Object.keys(MATERIALS);
  const MAT = Object.fromEntries(names.map((name, i) => [name, i << 4]));
  // A pixel is a material plus how light it is, 0 to 4, plus SHADE when it is in a shadow.
  const SHADE = 8;
  const COLOURS = new Uint32Array(names.length << 4);
  const LINES = new Uint32Array(names.length << 4);
  const inks = (text) => text.split(" ").map((ink) => hex(INKS[ink]));
  function colour(name, colours) {
    const row = colours.map(pack);
    const night = pack(hex(INKS.plum)); // lines in the dark are lighter than what they go around
    for (let v = 0; v < 8; v++) {
      COLOURS[MAT[name] + v] = row[Math.min(v, 4)];
      COLOURS[MAT[name] + SHADE + v] = row[[0, 0, 1, 5, 5][Math.min(v, 4)]];
      LINES[MAT[name] + v] = LINES[MAT[name] + SHADE + v] = v > 2 ? row[6] : v > 1 ? row[1] : night;
    }
  }
  for (const name of names) colour(name, inks(MATERIALS[name]));
  // The volcano, from glowing (0) to cold (1).
  const GLOW = [["crag", "wine brick brick brick coral wine wine", "rock"], ["lava", "coral coral salmon butter butter salmon wine", "earth"]];
  const cooled = (k) => GLOW.forEach(([name, hot, cold]) =>
    colour(name, inks(hot).map((c, i) => mix(c, inks(MATERIALS[cold])[i], k).map(Math.round))));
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
  const between = (a, b, k) => unit(a.map((v, i) => lerp(v, b[i], k)));
  const apart = (a, b) => Math.acos(clamp(dot(a, b), -1, 1)) * 95; // how far, in units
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
  const materialOf = (i) => names[ground[i] >> 6];
  const heightAt = (dir) => TERRACES[ground[cellAt(dir)] & 7];

  // Round lumps of land: latitude, longitude, radius (all in degrees), terrace, kind.
  const LAND = [
    // home: the village, fields, sheep and the forest
    [10, -8, 20, 2, "grass"], [0, 8, 16, 2, "grass"], [20, 8, 15, 2, "grass"], [-9, -14, 13, 2, "grass"],
    [-11, 20, 9, 2, "grass"], [6, 20, 11, 2, "grass"], [19, 23, 9, 2, "grass"], [26, -20, 10, 2, "grass"], [25, -7, 8.5, 3, "grass"],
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
    [-36, -14, 7, 1, "path"], [39, 112, 9, 2, "grass"], [42, 62, 9, 2, "grass"],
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
        const name = paint(a, b, ground[i] & 7, i);
        if (name) ground[i] = (ground[i] & 63) | (names.indexOf(name) << 6);
      }
    }
  }

  // A way through some places, given as latitude and longitude, cut into steps of one unit.
  function way(places) {
    const p = places.map(([lat, lon]) => direction(lat, lon));
    const points = [];
    for (let i = 0; i + 1 < p.length; i++) {
      const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]];
      const n = Math.ceil(apart(b, c));
      for (let k = 0; k < n; k++) {
        const t = k / n; // a smooth curve that touches all the places
        points.push(unit(b.map((v, j) => v + 0.5 * t * (c[j] - a[j] + t * (2 * a[j] - 5 * v + 4 * c[j] - d[j] + t * (3 * (v - c[j]) + d[j] - a[j]))))));
      }
    }
    return points;
  }
  // Turns a spot so that its x looks along `ahead`, as far as the ground allows.
  function turnTo(at, ahead) {
    const k = dot(ahead, at.up);
    at.x = unit(ahead.map((v, j) => v - at.up[j] * k));
    at.z = cross(at.x, at.up);
  }


  const ROADS = [way([[4, 9], [4, 0], [6, -11], [8, -24]]), way([[-9, 5], [-11, 12], [-15, 19]])];
  const PASSAGE = way([[-23, 32], [-30, 23], [-34, 11], [-35, -3]]); // for the boat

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
    for (const side of [1, -1]) {
      const slope = (x, up) => [x * side, h - 0.1 + d * 0.62 * up, side * ((d / 2 + 1) * (1 - up) + 0.15)];
      for (const x of [-w * 0.24, w * 0.24]) face("window", slope(x - 1.1, 0.22), slope(x + 1.1, 0.22), slope(x + 1.1, 0.72), slope(x - 1.1, 0.72));
    }
    box(w * 0.3, h, -d * 0.2, 1.4, d * 0.62 + 0.6, 1.4, "roof");
  });

  const leafy = (...crowns) => build(() => {
    stick("wood", [0, -0.5, 0], [0, 3.4, 0]);
    for (const crown of crowns) ball(...crown);
  });

  const MODELS = {
    cottage: house(8, 4.4, 6.4, "roof"),
    blue: house(7.5, 5, 6, "slate"),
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
      tower(0, 0, 11, [[25, -7], [17, 5], [10.5, 15], [6.2, 24]], ["moss", "crag", ["crag", "lava", "crag", "crag"]], 0, 0.13);
      tower(0, 0, 11, [[6.2, 24], [4, 21.5], [0, 21.4]], ["dark", "lava"], 0, 0.02);
    }),
    peak: build(() => tower(0, 0, 7, [[12, -4], [7.4, 6.5], [4, 12], [0, 18]], ["rock", ["rock", "snow", "rock"], "snow"], 0, 0.22)),
    tree: leafy([0, 5, 0, 3.2, "leaves"]),
    oak: leafy([-1.4, 4.7, 0.4, 2.7, "young"], [1.2, 6, -0.4, 3, "young"]),
    maple: leafy([0, 5.2, 0, 3.3, "roof"]),
    cherry: leafy([-1.8, 5, 0.6, 2.7, "blossom"], [1.7, 5.8, 0, 3, "blossom"]),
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
    pyramid: build(() => {
      tower(0, 0, 4, [[13, -2], [2.6, 10]], ["gold"], 0.5);
      tower(0, 0, 4, [[2.6, 10], [0, 13]], ["lamp"], 0.5);
      pane(0, -0.5, 8, 2.2, 3, 1, "dark");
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
    }),
    canvas: build(() => {
      for (const [m, a, b, c] of [["wall", [-1, 4, 0], [-1, 16.4, 0], [-7, 4, 0]], ["roof", [0, 6, 0], [5, 6, 0], [0, 15, 0]]]) {
        face(m, a, b, c);
        face(m, c, b, a);
      }
    }),
    islet: build(() => tower(0, 0, 9, [[11, -1.6], [9, 0], [0, 0.6]], ["shallow", "path"])),
    block: build(() => { // of ice
      box(0.8, -0.5, 0, 14, 11, 8, "glacier");
      for (const x of [-4, 2]) stick("snow", [x, 4, 4.4], [x + 3, 8.5, 4.4]);
    }),
    basket: build(() => box(0, 0, 0, 2.4, 2, 2.4, "wood")),
  };
  // These always show you their side, like cut-outs on a stick that turns.
  for (const name of ["palm", "post", "shepherd", "flowers", "boat", "canvas", "sails"]) MODELS[name].flat = true;

  // ---- what stands where -------------------------------------------------
  // [model, latitude, longitude, turn, size]
  const FOLD = [5, 21];
  const STANDING = [
    ["fold", ...FOLD, 0], ["post", ...FOLD, 0],
    // the village, the fields and the mill
    ["cottage", 10, 0, 0.1], ["cottage", 0.5, 4, -0.2], ["blue", 5, -5.5, 0.3], ["cottage", -2, -4, 0.15], ["cottage", 10, -25, 0.4],
    ["cottage", -14, 11, 0.3], ["light", -18, 21, 0], ["mill", 25, 15, 0.2, 1.2], ["peak", 28, -9, 0.4], ["peak", 30, -1, 1, 0.62], ["peak", 21, -14, 2.3, 0.6],
    // the volcano
    ["cottage", -8, 64, 0.2], ["blue", -12, 69, -0.3], ["volcano", 9, 77, 0],
    // the desert
    ["pyramid", -4, 158, 0.3, 1.15], ["pyramid", -9, 169, 0.5, 0.5], ["pyramid", 4, 165, 0.2, 0.42],
    ["palm", 5, 149, 0.2], ["palm", 13, 170, 2], ["palm", -10, 184, 0.7], ["palm", -12, 153, 1],
    // the blossom island
    ["pagoda", 18, -102, 0.3], ["gate", -12, -99, 0.1], ["cottage", 6, -86, -0.4],
    // the cold ends
    ["igloo", 74, 30, 0], ["igloo", -79, -20, 3.1],
    ["snowfir", 68, -66, 0], ["snowfir", 76, -72, 0], ["snowfir", 80, -30, 0], ["snowfir", 68, 45, 0], ["snowfir", 78, 60, 0],
    ["snowfir", 73, 150, 0], ["snowfir", 71, 160, 0], ["peak", 84, 110, 0, 0.9], ["snowfir", -72, -128, 3], ["snowfir", -69, -136, 3],
    // small islands
    ["palm", -36.5, -17, 0.5, 1.2],
    ["giant", 43, 62, 0, 1.15],
  ];
  // Trees are strewn over round places: [model, latitude, longitude, radius in units, how many].
  const WOODS = [
    ["tree", 32, 9, 11, 9], ["oak", 15, -17, 6, 3], ["fir", 32, -20, 9, 6], ["fir", 14, -33, 8, 4], ["tree", -14, -20, 7, 5],
    ["tree", 16, 60, 8, 4], ["tree", -12, 78, 7, 4], ["palm", -3, 88, 8, 4],
    ["cherry", 11, -96, 17, 13], ["cherry", 24, -112, 8, 4], ["cherry", 1, -89, 6, 3], ["oak", 40, 70, 5, 2], ["maple", 39, 112, 9, 6],
  ];
  const CROPS = ["gold", "roof", "meadow", "roof", "gold", "moss"]; // in the fields, three by two

  // A model at a place. When it is touched it stretches and shrinks like a spring.
  const thing = (name, up, turn, size = 1) => ({
    name, model: MODELS[name], at: spot(up, turn), size, full: size, high: heightAt(up), stretch: 0, speed: 0,
  });

  // Everything that is always at the same place. It is made once, the first time a planet opens.
  let world = null;
  function makeWorld() {
    paintMap();
    for (const road of ROADS) for (const up of road) dab(spot(up), 1.1, null, (a, b, level) => (level ? "path" : null));
    dab(spot(direction(0, -22), 0.12), 16.5, 11, (a, b, level) => {
      const [u, v] = [(a + 16.5) / 11, (b + 11) / 11];
      const [column, row] = [Math.floor(u), Math.floor(v)];
      if (level !== 2) return null;
      if (Math.min(u - column, v - row) < 0.09) return "moss";
      return Math.floor(((row + column) & 1 ? u : v) * 5.5) & 1 ? "grass" : CROPS[row * 3 + column];
    });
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
    // Little waves, all over the open sea.
    const waves = [];
    while (waves.length < 110) {
      const up = unit([r() - 0.5, r() - 0.5, r() - 0.5]);
      if (coast[cellAt(up)] > 60 && waves.every((w) => dot(w.up, up) < 0.994)) waves.push({ up, seed: r() });
    }
    world = { things, waves };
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
      const top = tall * (1 - u * u) * (0.55 + 0.45 * r());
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

  // ---- one planet --------------------------------------------------------
  function open(canvas, { w, h, reduced, done, from, safe, sing, tell, found }) {
    if (!world) makeWorld();
    const pic = screen(canvas);
    // As big as it can be between the words above and below, which it may just touch.
    const room = h - safe.top - safe.bottom;
    const upright = h > w;
    const R = Math.min(Math.max(room * 0.44, h * 0.36), w * 0.415);
    const cx = Math.round(w * 0.5);
    const cy = Math.round(safe.top + room * (upright ? 0.53 : 0.5));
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
    // Nothing is drawn outside of this.
    let [left, right] = [Math.max(1, Math.floor(cx - reach)), Math.min(w - 1, Math.ceil(cx + reach))];
    let [top, bottom] = [Math.max(1, Math.floor(cy - reach)), Math.min(h - 1, Math.ceil(cy + reach))];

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
    // The same for something that can be pointed at: it also learns where on the screen it is.
    function place(t, number, high, size, middle = 0) {
      id = t.id = number;
      t.seen = stand(t.at, high, size, t.stretch);
      if (t.seen) [t.x, t.y, t.z] = [ox, py(0, middle, 0), oz];
      return t.seen;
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
    let glass = false; // true while something is drawn that one can see through: every other pixel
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
              if (!glass || !owner[p] || (p - y * w + y) & 1) paint[p] = code;
              depth[p] = z;
              owner[p] = who;
            }
        }
      }
    }
    // Goes over the pixels of the planet at most `size` away from one of them.
    function around(x, y, size, each) {
      for (let j = Math.max(top, Math.floor(y - size)); j < Math.min(bottom, y + size); j++) {
        for (let i = Math.max(left, Math.floor(x - size)); i < Math.min(right, x + size); i++) each(j * w + i, i, j);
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
    function turnSails(angle) {
      [spin.c, spin.s] = [Math.cos(angle), Math.sin(angle)];
    }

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
    {
      const c = random(upright ? 12 : 4);
      const put = (map, x, y, broad, high) => heap(map, long, h, x * w, y * h, broad, high, c);
      if (upright) {
        put(farther, 0.1, 0.2, 120, 40); put(farther, 1, 0.13, 90, 26); put(farther, 1.7, 0.24, 130, 40);
        put(nearer, 0.95, 0.86, 170, 78); put(nearer, 2, 0.84, 160, 60);
        put(nearer, 0.1, 0.98, 190, 62); put(nearer, 1.5, 1, 210, 54);
      } else {
        put(farther, 0.13, 0.36, 130, 40); put(farther, 0.62, 0.17, 90, 20); put(farther, 1.2, 0.3, 150, 36);
        put(nearer, 0.84, 0.82, 250, h * 0.44); put(nearer, 0.12, 0.94, 190, h * 0.26); put(nearer, 1.4, 0.9, 170, h * 0.3);
        put(nearer, 0.2, 1.05, 260, h * 0.2); put(nearer, 0.93, 1.06, 200, h * 0.17);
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
    // The sun is a toy with rays, and the moon across from it a ball that it shines on.
    const SUN = ["#ffc95c", "#ffe08a", "#fff6d0"].map((c) => pack(hex(c)));
    const MOON = ["#8e97c8", "#c9cde8", "#fffaf0"].map((c) => pack(hex(c)));
    const GOLD = ["#f5d391", "#fff1c4"].map((c) => pack(hex(c))); // around all that can be touched
    // Four small arrows around what can be dragged.
    function handles(x, y, far, t) {
      far += Math.sin(t * 3) * 1.5;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (let along = -1; along < 6; along++) {
          for (let off = along - 5; off <= 5 - along; off++) {
            const edge = along < 0 || Math.abs(off) > 3 - along;
            pic.set(x + a * (far + along) + b * off, y + b * (far + along) + a * off, edge ? LINES[MAT.dark] : GOLD[0]);
          }
        }
      }
    }
    const breath = (t) => GOLD[+(Math.sin(t * 3) > 0)];
    function toySun(x, y, size, t) {
      const reach = Math.ceil(size * 2.5);
      for (let j = -reach; j <= reach; j++) {
        for (let i = -reach; i <= reach; i++) {
          const [a, b] = [i / size, j / size];
          const far = Math.sqrt(a * a + b * b);
          if (far < 1) pic.set(x + i, y + j, SUN[far > 0.8 && j > 0 ? 0 : (a + 0.25) ** 2 + (b + 0.3) ** 2 < 0.3 ? 2 : 1]);
          else if (far > 1.25 && far < 1.8) {
            const ray = Math.abs((((Math.atan2(j, i) / TAU) * 10 + t * 0.12 + 10) % 1) - 0.5) * 2; // 1 on a ray
            if (far < 0.95 + ray * 0.85) pic.set(x + i, y + j, SUN[0]);
          }
        }
      }
    }
    function toyMoon(x, y, size) {
      for (let j = -size; j <= size; j++) {
        for (let i = -size; i <= size; i++) {
          const hole = (i - 1) ** 2 + (j + 2) ** 2 < 3;
          if (i * i + j * j < size * size + 1) pic.set(x + i, y + j, MOON[i * sx - j * sy < -1 ? 0 : hole ? 1 : 2]);
        }
      }
    }

    // ---- everything that lives -------------------------------------------
    const things = world.things.map((t) => ({ ...t }));
    const [fold, mill, volcano, lighthouse, giant] = ["fold", "mill", "volcano", "light", "giant"].map((name) => things.find((t) => t.name === name));
    const HOUSES = new Set(["cottage", "blue", "pagoda", "igloo", "giant", "mill"]);
    const windows = things.filter((t) => HOUSES.has(t.name));
    for (const t of windows) t.when = 1.6 + 3 * Math.sqrt(apart(t.at.up, fold.at.up) / 300);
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
    const mover = () => ({ at: spot([0, 0, 1]), high: 22, stretch: 0, speed: 0 });
    const [boat, balloon, rain] = [0, 1, 2].map(mover);
    const penguins = [0, 1, 2, 3, 4, 5].map(mover);
    const bouncy = [...things, boat, balloon, ...penguins];
    function grow(t, size) {
      t.size = size;
      things.push(t);
      bouncy.push(t);
    }

    // ---- the puzzle ------------------------------------------------------
    // Everything that can be half done stays half done, from 0 to 1: how far the ice is melted,
    // the volcano cold and the balloon full, where the boat is on its way to the island, and how
    // far the balloon has flown.
    let melt, cool, full, sail, fly;
    let stage = done ? 5 : Math.min(from, 4);
    let part = 0; // how far this rescue is
    let aboard = false, freed = false, lit = false;
    let notes = 0; // how many we have sung in this round
    let since = done ? 1e9 : -1; // seconds since the last one came home
    let told = done;
    let follow = null, watching = 0; // the place the planet turns to by itself, and for how long
    let thought = null; // what somebody is waiting for: { of, what, left }

    const LANTERN = [4.6, 10, 0]; // where it hangs on its post
    const inFold = [[-8.4, 1.6], [0, 4.6], [8.4, 1.6], [-5, -5.4], [5, -5.4]];
    const sheep = inFold.map(([x, z], i) => ({
      home: spot(step(fold.at, x, z), [2.6, 2.9, 0.3, 0.2, 2.8][i]), ...mover(), way: -1, wait: 1 + i, jump: 0,
    }));
    const [meadow, ice, isle] = [[-3, -93], [-71, 24], [-35.5, -11.5]].map(([lat, lon]) => spot(direction(lat, lon), 0.3));
    const rim = spot(step(volcano.at, -3.6, 3.8), 0.4);
    const crown = spot(step(giant.at, 0, 1));
    const SEA = between(lighthouse.at.up, PASSAGE[PASSAGE.length >> 1], 0.6); // in the middle of the boat's trip
    const moor = direction(18, 27.5); // of the balloon
    // Where each of them is stuck.
    const stuck = [
      () => [meadow, heightAt(meadow.up)],
      () => [ice, heightAt(ice.up)],
      () => [rim, volcano.high + 23.4],
      () => (aboard ? [{ ...boat.at, up: step(boat.at, 2.6, 0) }, 3] : [isle, heightAt(isle.up)]),
      () => (aboard ? [balloon.at, balloon.high + 1.5] : [crown, giant.high + 29]),
    ];
    const CLOUD_REST = unit([-0.62, upright ? 0 : -0.42, 0.66]);
    let cloudAt = unit([-0.9, -0.3, 0.3]); // the rain cloud hangs in front of us, whatever turns below it
    let cloudGoal = CLOUD_REST;

    function begin() {
      [melt, cool, full, sail, fly] = [+(stage > 1), +(stage > 2), +(stage > 4), 0, 0];
      [part, aboard, freed, lit, notes, thought] = [0, false, false, false, 0, null];
      cloudGoal = CLOUD_REST;
      cooled(cool);
      if (stage < 5) sheep[stage].way = -1;
    }
    begin();
    for (let i = 0; i < stage * 2; i++) bloomAt(i, 1);

    function free() {
      const s = sheep[stage];
      [s.at, s.high] = stuck[stage]();
      freed = true;
      s.from = { up: s.at.up, high: s.high };
      const far = apart(s.at.up, s.home.up);
      s.lasts = clamp(far / SHEEP, 1.2, 2.6);
      s.hops = Math.max(3, Math.round(far / 10));
      [s.way, s.hop, s.jump] = [0, 0, 0];
      s.at = spot(s.at.up);
      [follow, watching] = [s, 1e9];
      tell("good");
    }
    function comeHome() {
      for (let i = 0; i < 2; i++) bloomAt(stage * 2 + i, 0);
      for (let i = 0; i < 5; i++) puff(step(fold.at, (r() - 0.5) * 14, (r() - 0.5) * 14), 7, 1.6, 1.6, "blossom", 9);
      stage++;
      [follow, watching] = [{ at: fold.at }, stage < 5 ? 1.2 : 9];
      // For the ice the planet stops a bit lower, so that the words do not lie over the sheep.
      if (stage === 1) [follow.to, watching] = [[0, 0.62, 0.78], 2];
      if (stage === 5) since = 0;
      begin();
    }
    // Bushes come up around the fold for every one of them.
    function bloomAt(i, size) {
      const a = (i / 10) * TAU + 0.3;
      grow(thing("bloom", step(fold.at, Math.cos(a) * 16, Math.sin(a) * 16), 0), size);
    }

    const sunOn = (up) => dot(seen(up), [sx, sy, sz]); // -1 to 1: how high the sun stands there
    // How much it rains on a place, if that is at most `reach` from the middle of the cloud.
    const wetAt = (up, reach) => (stage > 1 ? clamp((reach - apart(rain.at.up, up)) / 10) : 0);
    let gust = 0; // how hard it blows on the mill
    let gloom = 0; // how dark it is getting at the lighthouse
    let steam = 0, sprout = 0;
    function puzzle(t, dt) {
      if (stage === 5) {
        if (done) sail = 0.5 - 0.5 * Math.cos(t * 0.1);
        return;
      }
      if (freed) {
        part = 1;
        return;
      }
      steam -= dt;
      sprout -= dt;
      const puffing = steam < 0;
      if (puffing) steam = 0.16;
      let now = 0; // the part of the work that stays
      let near = 0; // how well things stand right now
      if (stage === 0) near = 3 * clamp((seen(meadow.up)[2] + 0.3) / 1.2);
      if (stage === 1) {
        const sun = sunOn(ice.up);
        const warm = clamp((sun - 0.05) / 0.6);
        near = clamp((sun + 0.5) / 1.1);
        if (warm > 0) melt += (dt * lerp(0.25, 1, warm)) / MELT;
        if (warm > 0 && puffing && r() < 0.3 + warm) puff(step(ice, (r() - 0.5) * 13, 3), 9, 1.1, 0.7, "shallow", -11);
        if (melt >= 1) free();
        now = melt;
      } else if (stage === 2) {
        const wet = wetAt(volcano.at.up, 32);
        near = clamp(1 - (apart(rain.at.up, volcano.at.up) - 20) / 110);
        if (wet) {
          cool += (dt * wet) / COOL;
          cooled(Math.floor(cool * 6) / 6);
          if (puffing) puff(step(volcano.at, (r() - 0.5) * 22, (r() - 0.5) * 22), volcano.high + 14, 2.6, 1.1, "cloud", 12);
        }
        if (cool >= 1) free();
        now = cool;
      } else if (stage === 3) {
        // The darker it is at the lighthouse, the better.
        near = lit || sail > 0 ? 1 : 2.6 * gloom;
        if (lit && !aboard) sail += dt / SAIL;
        if (lit && aboard) sail -= dt / SAIL;
        if (sail > 1.15) [aboard, sheep[3].jump, sail] = [true, 1, 1.1];
        if (aboard && sail <= 0) free();
        now = lit || sail > 0 ? 0.2 + 0.4 * (aboard ? 2 - Math.min(1, sail) : Math.min(1, sail)) : 0;
      } else if (stage === 4) {
        // The cloud blows, the mill turns, and as long as it turns it fills the balloon.
        near = clamp(1 - (apart(rain.at.up, mill.at.up) - 20) / 100);
        if (full < 1 && full + (dt * gust) / FILL >= 1) tell("good");
        full = Math.min(1, full + (dt * gust) / FILL);
        if (fly > 0) fly += dt / FLY;
        if (fly > 0.5 && !aboard) [aboard, sheep[4].jump] = [true, 1];
        if (fly >= 1) free();
        now = full * 0.62 + (fly > 0 ? 0.08 + fly * 0.3 : 0);
        if (fly > 0) near = 1;
      }
      if (freed) return;
      // Where rain has no work to do, flowers come up.
      if (sprout < 0 && (stage === 2 || stage === 3) && !wetAt(volcano.at.up, 32)) {
        sprout = 1.1;
        useGround(step(rain.at, (r() - 0.5) * 9, (r() - 0.5) * 9));
      }
      part = Math.min(0.93, 0.16 * near + 0.78 * now);
      if (now * 5 > notes + 1) sing(notes++);
    }

    // A tap. What is not ready yet shows what it is waiting for.
    const needs = () => ({
      sheep: [, "sun", "rain", "night", fly > 0 ? null : "balloon"][stage],
      light: stage === 3 && !lit && "night",
      boat: stage === 3 && !lit && "night",
      volcano: stage === 2 && "rain",
      mill: stage === 4 && full < 1 && "wind",
      balloon: stage === 4 && full < 1 && "mill",
    });
    function tap(x, y) {
      const s = sheep[stage];
      const t = (s && !freed && nearest(x, y, [s], 18)) || nearest(x, y, bouncy, 12);
      if (!t) {
        const up = placeAt(x, y);
        if (up) useGround(up);
        return;
      }
      t.speed += 12;
      if (t === s && stage === 0) return free();
      if (t === balloon && stage === 4 && full === 1 && !fly) {
        fly = 0.001;
        return tell("good");
      }
      const what = needs()[t === s ? "sheep" : t === boat ? "boat" : t === balloon ? "balloon" : t.name];
      if (!what) return;
      thought = { of: t, what, left: 3 };
      tell("bad");
    }
    // Flowers, or a ring on the water.
    function useGround(up) {
      if (!heightAt(up)) return ring(up, 9);
      if (materialOf(cellAt(up)) === "bed") return;
      const plant = thing("flowers", up, 0);
      if (plants.length < PLANTS) grow(plant, 0);
      else Object.assign(plants[0], plant, { size: 0 });
      plants.push(plants.length < PLANTS ? plant : plants.shift());
    }

    // ---- the sheep -------------------------------------------------------
    function moveSheep(s, i, dt) {
      s.jump = Math.max(0, s.jump - dt * 2.2);
      s.wait -= dt;
      if (s.wait < 0) [s.jump, s.wait] = [1, i < stage ? 5 + r() * 9 : 2 + r()];
      if (i < stage) [s.at, s.high] = [s.home, heightAt(s.home.up)];
      else if (!freed) [s.at, s.high] = stuck[i]();
      else {
        s.way += dt / s.lasts;
        if (s.way >= 1) return comeHome();
        const up = between(s.from.up, s.home.up, s.way);
        const ahead = up.map((v, j) => v - s.at.up[j]);
        s.at.up = up;
        if (Math.hypot(...ahead) > 1e-6) turnTo(s.at, ahead);
        const hop = (s.way * s.hops) % 1;
        s.high = lerp(s.from.high, heightAt(up), clamp(s.way * s.lasts * 2.5) ** 2) + Math.sin(hop * Math.PI) * 6;
        s.jump = 0;
        if (hop < s.hop && !heightAt(up)) ring(up, 5);
        s.hop = hop;
      }
    }
    // The sheep at the place where stand() or pose() has been last.
    function woolly() {
      faceYou();
      for (const x of [-2.6, -1.4, 1.2, 2.4]) lineAt("dark", x, 0, 1, x, 2, 1);
      ballAt(-1.5, 4.2, 0, 2.8, "snow");
      ballAt(1.1, 4.4, 0, 2.7, "snow");
      ballAt(4.4, 5.6, 0.6, 1.7, "dark");
      ballAt(3.4, 7.3, 0.4, 1.3, "snow");
      ballAt(2.9, 3.4, 2, 0.8, "roof");
    }
    function iced() {
      woolly();
      if (melt > 0.97) return;
      const [wide, tall] = [1 - melt * 0.3, 1 - melt * 0.85];
      [ax, ay, bx, by] = [ax * wide, ay * wide, bx * tall, by * tall];
      glass = true;
      draw(MODELS.block);
      glass = false;
    }
    function drawSheep(s, size, n) {
      const frozen = stage === 1 && n === 1 && !freed;
      const high = s.high + Math.sin(s.jump * Math.PI) * (frozen ? 0.8 : 6);
      if (place(s, 5000 + n, high, size, 3)) (frozen ? iced : woolly)();
    }

    const side = w < 250 || h < 230 ? 36 : 45; // of a picture of what the shepherd thinks

    // ---- turning and dragging --------------------------------------------
    let [vx, vy, vz] = [0, done ? SPIN : 0, 0]; // how fast it turns, around right, up and towards you
    let hold = null; // what the pointer has: { what: "sun", "cloud", "thing" or "planet", from, moved, grip }
    let hot = null; // the thing the pointer is at
    const sunWide = Math.min(R * 1.66, w / 2 - (upright ? 12 : side + 27));
    const sunTall = Math.min(R * 1.36, room * (upright ? 0.5 : 0.56));
    let sunA = 2.5; // where it is on its round: 0 is right, a quarter is up
    const sunPlace = (a) => [Math.round(cx + Math.cos(a) * sunWide), Math.round(cy - Math.sin(a) * sunTall)];
    // It may not rest where the words are.
    const behindWords = ([x, y]) => Math.abs(x - cx) < w / 4 + 14 && (y < safe.top + 12 || y > h - safe.bottom - 12);
    function restingPlace(a) {
      for (let d = 0; d < 2; d += 0.03) for (const b of [a + d, a - d]) if (!behindWords(sunPlace(b))) return b;
      return a;
    }
    const grip = (x, y) => {
      const [a, b] = [(x - cx) / R, (cy - y) / R];
      const d = a * a + b * b;
      return unit([a, b, d < 0.5 ? Math.sqrt(1 - d) : 0.5 / Math.sqrt(d)]);
    };
    // The place under a pixel that is `high` above the ground, seen from us.
    function under(x, y, high) {
      const q = 1 + high * UNIT;
      let [a, b] = [(x - cx) / R / q, (cy - y) / R];
      let [c, up] = [0.8, 0];
      for (let i = 0; i < 4; i++) {
        up = (b - LEAN * high * UNIT * c) / q;
        const far = Math.hypot(a, up);
        if (far > 0.93) [a, up] = [(a / far) * 0.93, (up / far) * 0.93];
        c = Math.sqrt(1 - a * a - up * up);
      }
      return [a, up, c];
    }
    function placeAt(x, y) {
      if (Math.hypot(x - cx, y - cy) > R * 0.98) return null;
      const high = heightAt(unit(back(...under(x, y, 0))));
      return unit(back(...under(x, y, high)));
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

    function handle(t, dt, p) {
      if (hold && !p?.down) {
        if (!hold.moved) tap(...hold.from);
        hold = null;
      }
      const turning = hold?.what === "planet";
      if (hold) {
        if (!hold.moved && Math.hypot(p.x - hold.from[0], p.y - hold.from[1]) > 4) {
          hold.moved = true;
          if (hold.what === "thing") tap(...hold.from); // it cannot be dragged, so this was meant
        }
        if (hold.moved && hold.what === "sun") {
          const a = restingPlace(Math.atan2((cy - p.y) / sunTall, (p.x - cx) / sunWide));
          sunA += Math.atan2(Math.sin(a - sunA), Math.cos(a - sunA)) * Math.min(1, dt * 25);
        }
        if (hold.moved && hold.what === "cloud") cloudGoal = under(p.x, p.y - 4, 21);
        if (turning) {
          const now = grip(p.x, p.y);
          const move = cross(hold.grip || now, now);
          hold.grip = now;
          turn(...move);
          [vx, vy, vz] = [vx, vy, vz].map((v, i) => lerp(v, move[i] / Math.max(dt, 0.004), Math.min(1, dt * 14)));
          if (hold.moved && since < 0) watching = 0; // whoever turns it knows better
        }
      }
      if (stage === 5 && hold?.what !== "sun") sunA -= (dt * TAU) / SUN_ROUND;
      // Only if it was let go on its way past the words it goes on to where it can be reached.
      else if (!hold && behindWords(sunPlace(sunA))) sunA = lerp(sunA, restingPlace(sunA), 1 - Math.exp(-dt * 9));
      cloudAt = unit(cloudAt.map((v, i) => lerp(v, cloudGoal[i], 1 - Math.exp(-dt * (hold ? 11 : 2)))));
      if (!turning) {
        const k = 1 - Math.exp(-dt / GLIDE);
        const wish = since > 9 ? [Math.sin(t * 0.021) * 0.45, 1, 0].map((v) => v * (reduced ? 0.02 : SPIN)) : [0, 0, 0];
        [vx, vy, vz] = [vx, vy, vz].map((v, i) => lerp(v, wish[i], k));
        if (watching > 0 && follow) {
          watching -= dt;
          const v = seen(follow.at.up);
          const pull = cross(v, unit(follow.to || [0, 0.03, 1]));
          const long = Math.hypot(...pull) || 1;
          const far = Math.min(2, long * 2.6 + (v[2] < 0 ? 1 : 0)) / long;
          [vx, vy, vz] = [vx, vy, vz].map((u, i) => lerp(u, pull[i] * far, 1 - Math.exp(-dt * 4)));
        }
        turn(vx * dt, vy * dt, vz * dt);
      }
      const before = hot;
      hot = p && !hold?.moved ? nearest(p.x, p.y, sheep, 15) || nearest(p.x, p.y, bouncy, 12) : null;
      if (hot && hot !== before) hot.speed += 7;
    }

    // ---- drawing what lives ----------------------------------------------
    // Warm light on the ground around the last thing that stood somewhere.
    function pool(size) {
      if (day > 1.7) return;
      size *= R * K;
      around(ox, oy, size, (p, x, y) => {
        if (owner[p] !== 1 || (paint[p] & 7) > 1 || Math.abs(depth[p] - oz) > 0.12) return;
        if (1.15 - Math.hypot(x + 0.5 - ox, y + 0.5 - oy) / size > bayer(x, y)) paint[p] = (paint[p] & ~15) | 2;
      });
    }
    function drawBoat(t) {
      const far = clamp(sail) * (PASSAGE.length - 1);
      const i = Math.min(PASSAGE.length - 2, far | 0);
      boat.at.up = between(PASSAGE[i], PASSAGE[i + 1], far - i);
      turnTo(boat.at, PASSAGE[i + 1].map((v, j) => (v - PASSAGE[i][j]) * (aboard ? -1 : 1)));
      if (!place(boat, 1010, Math.abs(boat.stretch) * 8, 1.6, 6)) return;
      if (lit) pool(9);
      turnSails(Math.sin(t * 1.3) * 0.12);
      draw(MODELS.boat);
      if (lit) day = 3; // its lantern shines on the sails
      draw(MODELS.canvas);
      turnSails(0);
      if (lit) ballAt(-0.6, 5, 2, 1.2, "lamp");
    }

    function drawPenguin(p, t, i) {
      const a = (i / 6) * TAU + t * 0.12;
      p.at = spot(step(ice, Math.cos(a) * 14, Math.sin(a) * 11), -a);
      if (!place(p, 1030 + i, heightAt(p.at.up) + Math.abs(p.stretch) * 9, 1)) return;
      faceYou();
      ballAt(0, 1.7, 0, 1.9, "dark");
      ballAt(0, 1.6, 0.8, 1.4, "wall");
      ballAt(0, 4, 0, 1.3, "dark");
      lineAt("gold", 1, 4, 1.6, 2.2, 3.8, 1.6);
    }

    // The balloon, more or less full, where stand() or pose() has been last.
    function blownUp(full, t) {
      draw(MODELS.basket);
      const high = 5 + 6.5 * full;
      for (const x of [-1, 1]) lineAt("wood", x, 2, 0, x * (1 + 2 * full), high - 4 * full, 0);
      ballAt(0, high, 0, 3.4 + 3.4 * full, "roof", t * 0.15 + 10);
    }
    function drawBalloon(t) {
      const there = step(giant.at, 7, 3);
      const k = fly < 0.5 ? smooth(0, 0.42, fly) : 1 - smooth(0.58, 1, fly);
      balloon.at.up = between(moor, there, k);
      const loose = smooth(0, 0.1, k);
      // At its rope it tugs at it as soon as there is wind.
      const tug = full === 1 ? 5 + Math.abs(Math.sin(t * 3)) * 6 : 0;
      balloon.high = heightAt(moor) * (1 - loose) + lerp(tug, giant.high + 22, loose);
      if (!place(balloon, 1040, balloon.high, 1.1, 9)) return;
      if (!k) lineAt("wood", 0, 0, 0, 0, -tug, 0);
      blownUp(full, t);
    }

    // The cloud, where stand() or pose() has been last: raining, or blowing with round cheeks.
    function rainy(t, blowing) {
      for (const [x, y, z, size] of [[-5.4, 0, 0.6, 3.6], [-1, 1.4, -0.6, 4.9], [4, 0.4, 0, 4.2], [7.6, -0.4, 0.8, 2.6], [0.8, -0.4, 1.8, 3.8]]) ballAt(x, y, z, size, "storm");
      if (blowing) {
        for (const x of [0, 5]) ballAt(x, 2.4, 9, 0.9, "dark");
        for (const x of [-2.4, 7.4]) ballAt(x, -0.4, 9, 1.5, "blossom");
        ballAt(2.5, -0.8 + Math.sin(t * 5) * 0.2, 9, 1.3, "dark");
        return;
      }
      for (let i = 0; i < 9; i++) {
        const y = -4 - ((t * 1.1 + i * 0.37) % 1) * 12;
        lineAt("foam", i * 1.3 - 5, y, 3, i * 1.3 - 5, y - 2.6, 3);
      }
    }
    // The shadow of the cloud lies right under it, so that one sees where it rains.
    function shadeCloud() {
      const [x, y, z] = seen(rain.at.up);
      const wide = 9 * UNIT;
      around(cx + x * R, cy - y * R, wide * R, (p, i, j) => {
        const [a, b, d] = [(i + 0.5 - cx) / R - x, (cy - j - 0.5) / R - y, depth[p] - z];
        if (owner[p] === 1 && a * a + b * b + d * d < wide * wide) paint[p] |= SHADE;
      });
    }

    // Gusts of wind: from the cloud to the mill, and from there past the balloon to the tree.
    function drawWind(t) {
      id = CLOUD;
      const to = gust > 0.05 ? mill.at.up : between(rain.at.up, mill.at.up, 0.3);
      for (let i = 0; i < 12; i++) {
        const u = (t * 0.45 + i * 0.381) % 1;
        const second = i > 6;
        if (second && gust < 0.3 && !fly) continue;
        const at = spot(second ? between(between(mill.at.up, moor, clamp(u * 3)), giant.at.up, clamp(u * 1.5 - 0.5)) : between(rain.at.up, to, u));
        turnTo(at, (second ? giant : mill).at.up);
        if (stand(at, 19 + (i % 3) * 3)) lineAt("foam", -3, 0, (i % 4) * 4 - 6, 3, 0, (i % 4) * 4 - 6);
      }
    }

    let glow = 0, lampX = 0, lampY = 0; // how bright its lamp is, and where
    function drawLighthouse(t) {
      // A weak flicker as it gets darker, then all of it.
      glow = lit ? 1 : smooth(0.45, 1, gloom) * (0.45 + 0.15 * Math.sin(t * 5));
      if (glow < 0.02 || lighthouse.z < 0.1 || !stand(lighthouse.at, lighthouse.high)) return (glow = 0);
      [lampX, lampY] = [px(0, 18, 0), py(0, 18, 0)];
      if (!lit) return;
      // A beam that sweeps over sea and land and warms what it touches.
      const [c, s] = [Math.cos(t * 0.6), Math.sin(t * 0.6)];
      const [lx, ly] = [px(0, 18, 0), py(0, 18, 0)];
      const [ex, ey] = [px(c * 40, 12, s * 40) - lx, py(c * 40, 12, s * 40) - ly];
      const far = Math.hypot(ex, ey);
      around(lx, ly, far + 8, (p, x, y) => {
        if (!owner[p] || (paint[p] & 7) > 1) return;
        const [a, b] = [x + 0.5 - lx, y + 0.5 - ly];
        const along = (a * ex + b * ey) / (far * far + 1);
        const off = Math.abs(a * ey - b * ex) / (far + 0.01);
        if (along < 0.02 || along > 1 || off > 1 + along * 6) return;
        if (1.1 - along > bayer(x, y)) paint[p] = (owner[p] === 1 && along < 0.55 ? MAT.gold : paint[p] & ~15) | 2;
      });
    }

    const WET = new Set(["deep", "water", "shallow"].map((n) => names.indexOf(n)));
    function drawWaves(t) {
      for (const { up, seed } of world.waves) {
        const on = (t * 0.16 + seed) % 1;
        const [a, b, c] = seen(up);
        if (on > 0.62 || c < 0.35) continue;
        const [x, y] = [Math.round(cx + a * R + on * 4), Math.round(cy - b * R)];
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
          const [c, s] = [Math.cos((i / 20) * TAU) * far, Math.sin((i / 20) * TAU) * far];
          const p = Math.floor(py(c, 0, s)) * w + Math.floor(px(c, 0, s));
          if (owner[p] === 1 && WET.has(paint[p] >> 4) && (i & 1 || q.age < 0.6)) paint[p] = MAT.foam | (paint[p] & 15);
        }
      }
    }

    // Puts it on the screen, with a line around whatever stands in front of something.
    const CREAM = pack(hex("#fff6d8"));
    const INK = pack(hex(INKS.ink));
    const PAPER = pack(hex("#d2efec"));
    const RIM = pack(hex("#b9a2dc")); // the edge of the dark side against the sky
    function show() {
      const out = pic.data;
      for (let y = top; y < bottom; y++) {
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
              out[p] = edge >= 5000 ? INK : !own && (paint[from] & 7) < 2 ? RIM : LINES[paint[own ? p : from]];
              continue;
            }
          }
          if (own) out[p] = COLOURS[paint[p]];
        }
      }
    }

    // A gold edge around a thing, outside of its line, that breathes: it can be touched.
    const ROUND = [[2, 0], [0, 2], [1, 1], [1, -1], [3, 0], [0, 3], [2, 2], [2, -2], [2, 1], [1, 2], [2, -1], [1, -2]];
    function gild(q, t) {
      const mine = (p) => owner[p] === q.id;
      const steps = ROUND.slice(0, q === rain ? 12 : 4).map(([x, y]) => y * w + x);
      around(q.x, q.y, 27 * R * K, (p) => {
        if (mine(p) || mine(p - 1) || mine(p + 1) || mine(p - w) || mine(p + w)) return;
        if (steps.some((d) => mine(p - d) || mine(p + d))) pic.data[p] = breath(t);
      });
    }

    // The light that is lost: a warm speck with a soft edge, breathing.
    const SPECK = pack(hex("#fffae6"));
    function speck(x, y, size, t, core = 1) {
      x = Math.round(x);
      y = Math.round(y);
      const wide = size * (1 + 0.14 * Math.sin(t * 2.1));
      for (let j = -Math.ceil(wide); j <= wide; j++) {
        for (let i = -Math.ceil(wide); i <= wide; i++) {
          const far = Math.hypot(i, j);
          if (far < core * (size > 5 ? 1.6 : 1.1)) pic.set(x + i, y + j, SPECK);
          else if (far < wide && (1 - far / wide) * 0.9 > bayer(x + i, y + j)) pic.set(x + i, y + j, GOLD[0]);
        }
      }
    }

    // ---- what the shepherd thinks of -------------------------------------
    // Small pictures made of the same models. pose() stands in for stand(): x and y are where
    // the middle of its foot is, and `scale` is how many pixels a unit has.
    function pose(x, y, scale, light = 3) {
      const k = scale / R;
      grown = k / K;
      [ox, oy, oz, day, lean] = [Math.round(x), Math.round(y), 0, light, 0];
      [ax, ay, az, bx, by, bz, dx, dy, dz] = [0.9, 0.18, -0.4, 0, 0.91, 0.41, 0.43, -0.37, 0.82].map((v) => v * k);
      id++;
    }
    const PICTURES = { // each in a square 34 wide, seen from the middle of its lower edge
      sheep: (x, y, s) => (pose(x - 2 * s, y - 7 * s, 2.3 * s), woolly()),
      fold(x, y, s) {
        for (const name of ["fold", "post"]) pose(x, y - 11 * s, s), draw(MODELS[name]);
      },
      ice: (x, y, s) => (pose(x - s, y - 7 * s, 2 * s), iced()),
      fire(x, y, s) {
        pose(x, y - 6 * s, 0.66 * s), draw(MODELS.volcano);
        pose(x - 2 * s, y - 21 * s, 1.1 * s), woolly();
      },
      isle(x, y, s) {
        pose(x, y - 9 * s, 1.5 * s), draw(MODELS.islet);
        pose(x - 4 * s, y - 9 * s, 1.7 * s), draw(MODELS.palm);
        pose(x + 4 * s, y - 7 * s, 1.5 * s), woolly();
      },
      tree(x, y, s) {
        pose(x, y - 3 * s, 0.82 * s), draw(MODELS.giant);
        pose(x - s, y - 23 * s, 1.1 * s), woolly();
      },
      sun: (x, y, s, t) => toySun(Math.round(x), Math.round(y - 17 * s), 7.5 * s, t),
      rain: (x, y, s, t) => (pose(x - 2 * s, y - 20 * s, 1.5 * s), rainy(t)),
      wind(x, y, s, t) {
        pose(x - 4 * s, y - 19 * s, 1.45 * s), rainy(t, true);
        for (const i of [0, 1, 2]) lineAt("slate", 9 + ((t * 5 + i * 3) % 5), -4 - i * 3, 9, 13 + ((t * 5 + i * 3) % 5), -4 - i * 3, 9);
      },
      boat(x, y, s) {
        pose(x + s, y - 7 * s, 1.45 * s), draw(MODELS.boat);
        pose(x + s, y - 7 * s, 1.45 * s), draw(MODELS.canvas);
        lineAt("slate", -10, 0, 2, 9, 0, 2);
      },
      night(x, y, s, t) {
        pose(x, y - 4 * s, 1.15 * s, 0), draw(MODELS.light);
        for (let i = -2; i <= 2; i++) for (const q of [-1, 1]) lineAt("window", q * 3, 18, 0, q * 13, 18 + i * 1.6, 0);
      },
      balloon: (x, y, s, t) => (pose(x, y - 4 * s, 1.35 * s), blownUp(1, t)),
      mill(x, y, s, t) {
        pose(x, y - 3 * s, 1.15 * s), draw(MODELS.mill);
        pose(x, y - 16 * s, 1.15 * s), (oz = 1), turnSails(t * 2), draw(MODELS.sails), turnSails(0);
      },
    };
    // One of them in a frame, x and y from its upper left corner.
    function picture(what, x, y, size, t, edge) {
      const keep = [left, right, top, bottom, sx, sy, sz];
      const s = size / 34;
      for (let j = -2; j < size + 2; j++) {
        for (let i = -2; i < size + 2; i++) {
          const [a, b] = [Math.min(i, size - 1 - i), Math.min(j, size - 1 - j)]; // how far inside
          if (a + b > -4) pic.set(x + i, y + j, a < -1 || b < -1 || a + b < -1 ? INK : a < 0 || b < 0 ? edge : what === "night" ? COLOURS[MAT.hide + 1] : PAPER);
        }
        if (j >= 0 && j < size) owner.fill(0, (y + j) * w + x, (y + j) * w + x + size), depth.fill(-9, (y + j) * w + x, (y + j) * w + x + size);
      }
      [left, right, top, bottom] = [x + 1, x + size - 1, y + 1, y + size - 1];
      [sx, sy, sz] = [-0.45, 0.6, 0.66];
      id = 3000;
      PICTURES[what](x + size / 2, y + size, s, t);
      show();
      [left, right, top, bottom, sx, sy, sz] = keep;
    }
    let asked = 0; // how much help the page gives now
    // The one we look for, and with more help also what it needs, then what to do next.
    const wanted = () => [
      ["sheep", "fold"], ["ice", "sun"], ["fire", "rain"], ["isle", "boat", "night"], ["tree", "balloon", asked < 2 ? "mill" : "wind"],
    ][stage]?.slice(0, asked + (stage > 2 ? 2 : 1)) || [];
    function corner(t, here) {
      const list = wanted();
      if (!list.length || freed) return;
      const [x, y] = upright ? [25, 30] : [7, 27];
      list.forEach((what, i) => picture(what, x + (upright ? i * (side + 3) : 0), y + (upright ? 0 : i * (side + 3)), side, t, here ? breath(t) : pack(hex(INKS.stone))));
      // He stands on a little cloud of his own.
      const [fx, fy] = upright ? [12, y + side + 4] : [x + side / 2, y + list.length * (side + 3) + 27];
      const keep = [left, right, top, bottom];
      [left, right, top, bottom] = [1, upright ? 23 : 50, fy - 22, fy + 10]; // beside the card
      for (let j = top; j < bottom; j++) owner.fill(0, j * w, j * w + right), depth.fill(-9, j * w, j * w + right);
      id = CLOUD;
      for (const [i, j, size] of [[-6, 2, 4], [1, 3, 5.5], [7, 2, 4]]) round(fx + i, fy + j, -1, size, MAT.cloud);
      pose(fx, fy, 1.7);
      draw(MODELS.shepherd);
      show();
      [left, right, top, bottom] = keep;
    }
    // Where the sheep is when it is behind the edge.
    function arrow(t, up) {
      const v = seen(up);
      const d = Math.hypot(v[0], v[1]) || 1;
      const [a, b] = [v[0] / d, -v[1] / d];
      const size = 11 + Math.sin(t * 3) * 1.5;
      const far = R + 8 + size / 3;
      const x = Math.round(clamp(cx + a * far, 16, w - 16));
      const y = Math.round(clamp(cy + b * far, safe.top + 14, h - safe.bottom - 14));
      for (let j = -16; j <= 16; j++) {
        for (let i = -16; i <= 16; i++) {
          // A broad arrowhead: two arms that meet at the tip.
          const [along, off] = [i * a + j * b, Math.abs(j * a - i * b)];
          const q = Math.abs(along + off - size / 2);
          if (q < 5 && off < size + 1.5) pic.set(x + i, y + j, q < 3.4 && off < size ? breath(t) : INK);
        }
      }
    }

    // ---- one frame -------------------------------------------------------
    let frames = 0, was = 0, sunWas = 0;
    let smoke = 0;
    const lamp = { x: 0, y: 0, z: 0, seen: false };
    // Can the sheep be seen from here, and not behind the words?
    const onOurSide = () => {
      const [a, b, c] = seen(stuck[stage]()[0].up);
      return c > 0.14 && !behindWords([cx + a * R, cy - b * R + 6]);
    };
    function frame(t, dt, p) {
      handle(t, dt, p);
      // The sun, and with it all the light.
      [sunX, sunY] = sunPlace(sunA);
      [sx, sy, sz] = unit([Math.cos(sunA), Math.sin(sunA), 0.56]);
      if (since >= 0 && since < 1e8) since += dt;
      evening = since < 0 ? 0 : smooth(0, 3.4, since) * (1 - smooth(19, 26, since));
      for (let i = 0; i < 258; i++) {
        light[i] = Math.round(lerp(dayFor(i / 128 - 1, DAY), dayFor(i / 128 - 1, EVENING), evening) * 32);
      }
      const dusk = lightLevel(sunOn(lighthouse.at.up));
      gloom = clamp((1 - sunOn(lighthouse.at.up)) / 1.07);
      const sailing = stage === 3 && !freed && sail > 0;
      lit = dusk < (lit ? 2.05 : 1.6) || (sailing && watching > 1e8);
      // While the boat sails the planet turns so that one can see all of it: as far into the
      // dark as needed, and not further. Whoever takes hold of the planet can turn it himself.
      if (stage === 3 && !freed && lit && !hold) [follow, watching] = [{ at: spot(SEA), to: [-0.5 * Math.cos(sunA), -0.5 * Math.sin(sunA), 0.87] }, 1e9];
      rain.at = spot(unit(back(...cloudAt)));
      gust = lerp(gust, stage === 4 && !freed && rain.seen ? clamp((48 - apart(rain.at.up, mill.at.up)) / 18) : 0, Math.min(1, dt * 2));
      puzzle(t, dt);

      for (const b of bouncy) {
        b.speed += (-b.stretch * 160 - b.speed * 5) * dt;
        b.stretch = clamp(b.stretch + b.speed * dt * 0.35, -0.4, 0.6);
        if (b.size < b.full) b.size = Math.min(b.full, b.size + dt * 1.6);
      }

      owner.fill(0, top * w, bottom * w);
      depth.fill(-9, top * w, bottom * w);
      drawGround(t);
      drawWaves(t);
      for (const s of things) {
        s.seen = stand(s.at, s.high, s.size, s.stretch);
        if (s.seen) shadow(s.model);
      }
      if (stand(boat.at, 0, 1.6)) shadow(MODELS.boat);
      if (stage > 1) shadeCloud();

      things.forEach((s, i) => {
        if (!s.seen) return;
        place(s, i + 2, s.high, s.size, s.model.middle);
        const unlit = since >= 0 && since < s.when;
        if (s.when && !unlit) pool(9);
        draw(s.model, unlit);
        if (s === mill) {
          s.angle = (s.angle || 0.4) + dt * Math.max(gust * 6, full === 1 ? 2 : 0);
          // Like in a real mill the sails turn to the wind, which always comes from you.
          [ox, oy, oz] = [px(0, 12.6, 0), py(0, 12.6, 0), pz(0, 12.6, 0) + 0.06];
          turnSails(s.angle);
          draw(MODELS.sails);
          turnSails(0);
        }
      });
      drawBoat(t);
      drawBalloon(t);
      penguins.forEach((q, i) => drawPenguin(q, t, i));
      sheep.forEach((s, i) => {
        if (i > stage) return;
        moveSheep(s, i, dt);
        drawSheep(s, i < stage ? 0.8 : 1.2, i);
      });
      id = 1060;
      lamp.seen = stand(fold.at, fold.high);
      if (lamp.seen) {
        pool(8 + stage * 4);
        faceYou();
        [lamp.x, lamp.y, lamp.z] = [px(...LANTERN), py(...LANTERN), pz(...LANTERN)];
        ballAt(...LANTERN, 2.4, told ? "lamp" : "dark");
        lineAt("dark", LANTERN[0], 12, 0, LANTERN[0], 13, 0);
      }

      for (const q of rings) q.age += dt * 0.7;
      while (rings.length && rings[0].age > 1) rings.shift();

      // Smoke out of the volcano, less when it is cold.
      smoke -= dt;
      if (smoke < 0) {
        smoke = lerp(0.7, 2.6, cool);
        puff(step(volcano.at, (r() - 0.5) * 5, (r() - 0.5) * 5), volcano.high + 23, lerp(5, 2.4, cool) + r(), 6, cool < 0.5 && r() < 0.4 ? "lava" : "chalk", 4.4);
      }
      for (const q of puffs) {
        if (q.age >= q.life) continue;
        q.age += dt;
        const u = clamp(q.age / q.life);
        q.high += q.rise * dt * (1 - u * 0.5);
        id = CLOUD;
        if (stand(q.at, q.high)) ballAt(0, 0, 0, q.size * Math.sin(Math.PI * Math.pow(u, 0.55)), q.material);
      }
      if (stage > 1 && place(rain, 2000, 21, 1.25)) rainy(t, stage > 3);
      if (stage === 4) drawWind(t);
      drawLighthouse(t);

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
      const strips = !frames ? 1 : evening !== was || Math.abs(sunA - sunWas) > 0.002 ? 4 : 10;
      for (let i = 1; i < 3970 && frames % strips === 0; i++) {
        const [across, down] = [((i - 1) % 63) / 31 - 1, Math.floor((i - 1) / 63) / 31 - 1];
        cloudTone[i] = 0.5 + across * sx * 0.55 - down * (0.45 + 0.3 * sy);
      }
      paintSky(Math.floor((h * (frames % strips)) / strips), Math.floor((h * ((frames % strips) + 1)) / strips), t);
      [was, sunWas] = [evening, sunA];
      frames++;
      pic.data.set(behind);
      toySun(sunX, sunY, clamp(R * 0.085, 6, 9), t);
      if (stage > 0 && since < 0) handles(sunX, sunY, Math.round(clamp(R * 0.085, 6, 9) * 2.1), t);
      toyMoon(2 * cx - sunX, 2 * cy - sunY, Math.round(clamp(R * 0.06, 4, 6)));
      show();
      for (const q of golden()) if (q.seen) gild(q, t);
      if (stage > 1 && since < 0 && rain.seen) {
        gild(rain, t);
        handles(rain.x, rain.y, Math.round(R * K * 18), t);
      }
      if (glow) speck(lampX, lampY, 3 + 8 * glow, t, 0);
      const free = lamp.seen && depth[Math.round(lamp.y) * w + Math.round(lamp.x)] <= lamp.z + 0.05;

      // The light is in the lantern. It grows with every sheep, and rises at the end.
      const up = told ? 0 : smooth(4, 7.4, since);
      const [x, y] = [lamp.x, lamp.y - up * R * 0.42];
      if (free || (lamp.seen && up > 0)) speck(x, y, told ? 5 : [4.4, 5.4, 6.4, 7.6, 9, 11][stage] + up * 3, t, +!told);
      if (!told && since > 8) {
        told = true;
        found(x, y);
      }
      if (stage < 5) {
        const here = onOurSide();
        if (!here && !freed && !sailing) arrow(t, stuck[stage]()[0].up);
        corner(t, here);
      }
      if (thought && (thought.left -= dt) > 0 && thought.of.seen) {
        const q = thought.of;
        const dy = q.y > safe.top + 60 ? -side - 12 : 12;
        picture(thought.what, Math.round(clamp(q.x + 6, 4, w - side - 4)), Math.round(q.y + dy), side, t, CREAM);
      }
      pic.show();
    }

    // ---- what the page asks ----------------------------------------------
    const near = (t) => t.seen && t.z > 0.2;
    // What a tap does something with now.
    function golden() {
      if (stage > 4 || freed) return [];
      return [sheep[stage], ...(stage === 3 ? [boat, lighthouse] : stage === 4 ? (full < 1 ? [mill, balloon] : [balloon]) : [])];
    }
    function help(level) {
      asked = level;
      if (stage > 4 || freed) return "";
      const lost = !onOurSide();
      const say = [
        lost ? ["turn the planet until you see the sheep", "drag the planet. the gold arrow points to the sheep", "pull the planet from the gold arrow towards the middle"]
          : ["tap the sheep to send it home", "it has a gold edge, like all that can be tapped", "tap the white sheep with the gold edge"],
        ["melt the ice with the sun", "drag the sun around the planet. the ice melts where it shines",
          lost ? "pull the planet from the gold arrow towards the middle" : "drag the sun closer to the ice until it drips, and wait"],
        ["cool the volcano so the sheep can climb down", "the grey cloud brings rain. it can be dragged",
          lost ? "pull the planet from the gold arrow towards the middle" : "drag the cloud onto the volcano and leave it there"],
        ["get the boat to fetch the sheep from the island", "the boat sails at night. which side of the planet is dark?",
          lit ? "the lighthouse burns, and the boat is on its way" : "turn the planet until the lighthouse is on the dark side"],
        [full === 1 && !fly ? "the balloon is full. tap it" : "get the balloon to the sheep in the tree", "tap the balloon, then the mill. they show what they need",
          fly > 0 ? "the balloon is on its way" : full < 1 ? "drag the cloud next to the mill, so that it blows on it" : "the balloon is full. tap it"],
      ];
      return say[stage][Math.min(level, 2)];
    }
    // Where the hand goes: a list of places, pressed or not.
    function demo(level) {
      const s = sheep[stage];
      const tapAt = (q) => [[q.x + 16, q.y + 18], [q.x, q.y], [q.x, q.y, true], [q.x, q.y]];
      const pull = (...way) => [way[0], ...way.map(([x, y]) => [x, y, true]), way.at(-1)];
      // A drag that turns the planet must not begin on something that is meant to be tapped.
      const aside = ([from, to]) => {
        for (const d of [0, 20, -20, 40, -40]) {
          const [x, y] = [from[0] - sy * d, from[1] - sx * d];
          if (!golden().some((q) => q.seen && Math.hypot(q.x - x, q.y - y) < 16)) return pull([x, y], [to[0] - sy * d, to[1] - sx * d]);
        }
        return pull(from, to);
      };
      const turnFrom = (v, far) => {
        const d = Math.hypot(v[0], v[1]) || 1;
        const [a, b] = [(v[0] / d) * R * 0.8, (-v[1] / d) * R * 0.8];
        return aside([[cx + a, cy + b], [cx + a * (1 - far), cy + b * (1 - far)]]);
      };
      if (stage === 0) return onOurSide() ? tapAt(s) : turnFrom(seen(meadow.up), 1.6);
      if (level < 2 || stage > 4) return null;
      const over = (up) => { // where the cloud has to be to rain on a place
        const [a, b, c] = seen(up).map((v) => v * (1 + 21 * UNIT));
        return pull([rain.x, rain.y], [cx + a * R, cy - (b + LEAN * 21 * UNIT * c * 0.82) * R]);
      };
      if (stage === 1) {
        const v = seen(ice.up);
        if (!onOurSide()) return turnFrom(v, 1.1);
        const to = restingPlace(Math.atan2(v[1], v[0]));
        const far = Math.atan2(Math.sin(to - sunA), Math.cos(to - sunA));
        return pull(...[0, 0.25, 0.5, 0.75, 1].map((k) => sunPlace(sunA + far * k)));
      }
      if (stage === 2) return onOurSide() ? over(volcano.at.up) : turnFrom(seen(volcano.at.up), 1.1);
      // Away from the sun, until the lighthouse is in the dark.
      if (stage === 3) return lit ? null : aside([[cx + sx * R * 0.35, cy - sy * R * 0.35], [cx - sx * R * 0.35, cy + sy * R * 0.35]]);
      if (fly > 0) return null;
      if (!near(mill)) return turnFrom(seen(mill.at.up), 0.9);
      return full < 1 ? over(step(mill.at, -26, 4)) : tapAt(balloon);
    }
    return {
      frame,
      press(x, y) {
        const close = (q, x2, y2, far) => q && Math.hypot(x2 - x, y2 - y) < far;
        const what = close(stage > 0, sunX, sunY, 17) ? "sun" : close(stage > 1 && rain.seen, rain.x, rain.y, 18) ? "cloud" : golden().some((q) => q.seen && close(true, q.x, q.y, 11)) ? "thing" : "planet";
        hold = { what, from: [x, y], moved: false, grip: null };
      },
      goal: () => ({ round: stage, of: 5, part }),
      help,
      demo,
      again() {
        if (stage > 4) return;
        watching = 0;
        begin();
      },
    };
  }

  MOTES.add({ id: "planet", title: "a planet for your hand", glow: "#8fe3b4", open });
})();
