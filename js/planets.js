// The Moon and the planets.
//
//   Where they are   worked out for the current (sped-up) date from their real
//                    orbits, so they wander through the right constellations.
//   How they turn    each is a tiny globe wrapped in a surface map. They spin at
//                    their true speeds compared with each other, the right way
//                    round. The Moon always shows us the same face.
//   How they're lit  from wherever the Sun really is, which also gives the Moon
//                    its real phase.
//
// To repaint a planet, edit its `map` below: one row per band from north pole to
// south pole, one letter per colour. A row shorter than the others is repeated
// all the way round, so "c" on its own is a plain band.
(function () {
  const { RAD, palette } = Sky;

  // ---- things worth tuning -----------------------------------------------
  const JUPITER_TURN = 12; // seconds Jupiter takes to spin once. The rest follow in proportion
  const HOVER_REACH = 3; // how near the pointer has to get, in art pixels past the edge
  const POP_TIME = 0.16; // seconds to pop out when hovered
  const SUN_ANGLE = 48; // how far round the side planets are lit from. 0 = flat on, 90 = half lit
  const TINTS = ["#ffffff", "#b9a2b4", "#5b4a78"]; // shading: lit side, middle, far edge

  // ---- the globes --------------------------------------------------------
  // size    diameter in art pixels (keep it odd)
  // hours   length of one spin. Negative = backwards, 0 = always the same face
  // tilt    how far the north pole leans to the right, in degrees
  // nod     how far the north pole tips towards us
  // rings   each one is [how far out, colour], where 1 is the planet's own edge
  // shadow  colour of the line the rings' shadow draws across the planet
  //
  // Furthest first, so nearer ones pass in front.
  const BODIES = [
    {
      name: "Neptune", size: 7, hours: 16.11, tilt: 28, nod: -12,
      colors: { a: "#3f6fe8", b: "#5a8cf5", d: "#2a45b0", w: "#dcebff" },
      map: [
        "d",
        "a",
        "aaaaaawwaaaaaaaaaaaaaa",
        "b",
        "bbddbbbbbbbbbbbbbwwbbb",
        "aaddwwaaaaaaaaaaaaaaaa",
        "d",
      ],
    },
    {
      name: "Uranus", size: 7, hours: 17.24, tilt: 98, nod: 14,
      colors: { a: "#8fe3e3", b: "#a9f0ea", c: "#d6fff6", d: "#6cc7d6" },
      map: [
        "c",
        "cccccbbbcccccccccccbbb",
        "b",
        "bbbbbbbbbbbbcbbbbbbbbb",
        "aaaaccaaaaaaaaaaaaaaaa",
        "a",
        "d",
      ],
      rings: [[1.85, "#4d6f8c"]],
    },
    {
      name: "Saturn", size: 11, hours: 10.66, tilt: 26.6, nod: 22,
      colors: { a: "#e3bd78", b: "#efd397", c: "#c99a5a", d: "#a87e50", w: "#fff0c8" },
      map: [
        "d",
        "c",
        "a",
        "aaaaawwwwbaaaaaaaaaaaacccaaaaaaaaaa",
        "c",
        "bbbbwwwbbbbbbbbbbbbbbbbwwwbbbbbbbbb",
        "b",
        "c",
        "a",
        "aaaaaacccaaaaaaaaaaaaaaaaaacccaaaaa",
        "c",
      ],
      rings: [[1.7, "#f7ecd6"], [2, "#b39c80"]],
      shadow: "#6b4a3c",
    },
    {
      name: "Jupiter", size: 13, hours: 9.925, tilt: 0, nod: 0,
      colors: {
        w: "#fbeed2", c: "#ecd3a4", t: "#d3a673", b: "#b06f45",
        d: "#8a4b34", g: "#a98d78", r: "#e2512f", p: "#f59066",
      },
      map: [
        "g",
        "g",
        "t",
        "ccccccctttccccccccccccccccttttcccccccccc",
        "wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww",
        "bbdbbbbbbdddbbbbbbbbbbddbbbbbbbbdbbbbbbb",
        "wwwtwwwwwwwwtwwwwwwwwwwwwtwwwwwwwwtwwwww",
        "wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww",
        "bbbbdbbbbbbbbbbwprrpwbbbbbdbbbbbbddbbbbb",
        "bbbbbbbbddbbbbwprrrrpwtttbbbbdbbbbbbbdbb",
        "wwwwwwwwwwwwwwwwprrpwwwwwwwwwwwwwwwwwwww",
        "ttcctttttttttttttttttttttccctttttttttttt",
        "g",
      ],
    },
    {
      name: "Mars", size: 9, hours: 24.62, tilt: 25, nod: 6,
      colors: { o: "#e2703a", l: "#f2985a", r: "#b84a2a", d: "#7c3428", w: "#fff4ec" },
      map: [
        "w",
        "owooooooooooooowoooooooloooo",
        "oorrroooooooorrooooolllllooo",
        "oooooooooooodddooolllllllloo",
        "orrrroooooooddddoolllllllllo",
        "rddddrroorrdddddrroooooolloo",
        "dddddddrrrddddrrddroollloooo",
        "rrddrrooooorroollloorrrooooo",
        "o",
      ],
    },
    {
      name: "Venus", size: 9, hours: -5832.5, tilt: 3, nod: 0,
      colors: { a: "#f2dc9c", b: "#fff3c9", c: "#d9b56a", d: "#c49a55" },
      map: [
        "c",
        "aaccaaaaaccccaaaaaacccaaaaaa",
        "bbbaaccaabbbbbaaccaabbbbaacc",
        "abbbbbaaccaabbbbbbaaccaabbba",
        "bbbbbbbbbaaccbbbbbbbbbbaaccb",
        "abbbbbaaccaabbbbbbaaccaabbba",
        "bbbaaccaabbbbbaaccaabbbbaacc",
        "aaccaaaaaccccaaaaaacccaaaaaa",
        "c",
      ],
    },
    {
      name: "Mercury", size: 5, hours: 1407.6, tilt: 0, nod: 0,
      colors: { a: "#c2b3a8", b: "#eadfd3", d: "#94857d" },
      map: [
        "a",
        "aabaaadaaabaaada",
        "adaabaaadaabbaaa",
        "baaadaabaadaaaba",
        "a",
      ],
    },
    {
      // No map: the Moon's dark seas are listed as round patches instead, because
      // it turns to face the Sun and has to look right at every angle.
      name: "Moon", size: 15, hours: 0, tilt: 0, nod: 0,
      tints: ["#ffffff", "#9a9fbd", "#24283f"],
      colors: { land: "#e4e4ea" },
      // latitude, longitude (east = right), radius, all in degrees
      patches: [
        [35, -18, 19, "#9a9cb0"], // Mare Imbrium
        [18, -52, 19, "#9a9cb0"], // Oceanus Procellarum
        [-2, -45, 14, "#9a9cb0"],
        [27, 18, 12, "#9094aa"], // Mare Serenitatis
        [9, 32, 14, "#8b8fa6"], // Mare Tranquillitatis
        [-6, 50, 11, "#9a9cb0"], // Mare Fecunditatis
        [17, 59, 8, "#8b8fa6"], // Mare Crisium
        [-20, -16, 13, "#a3a5b8"], // Mare Nubium
        [-24, -39, 8, "#9094aa"], // Mare Humorum
        [-43, -11, 7, "#ffffff"], // Tycho, the bright crater
        [10, -20, 5, "#f4f4fa"], // Copernicus
      ],
    },
  ];

  // ---- the orbits --------------------------------------------------------
  // JPL's approximate elements, good from 1800 to 2050:
  // https://ssd.jpl.nasa.gov/planets/approx_pos.html
  // Each pair is the value in the year 2000 and its change per century, in this
  // order (angles in degrees):
  //   size (AU), stretch, slope,
  //   mean longitude, perihelion, ascending node
  const ORBITS = {
    Mercury: [
      [0.38709927, 0.00000037], [0.20563593, 0.00001906], [7.00497902, -0.00594749],
      [252.2503235, 149472.67411175], [77.45779628, 0.16047689], [48.33076593, -0.12534081],
    ],
    Venus: [
      [0.72333566, 0.0000039], [0.00677672, -0.00004107], [3.39467605, -0.0007889],
      [181.9790995, 58517.81538729], [131.60246718, 0.00268329], [76.67984255, -0.27769418],
    ],
    Earth: [
      [1.00000261, 0.00000562], [0.01671123, -0.00004392], [-0.00001531, -0.01294668],
      [100.46457166, 35999.37244981], [102.93768193, 0.32327364], [0, 0],
    ],
    Mars: [
      [1.52371034, 0.00001847], [0.0933941, 0.00007882], [1.84969142, -0.00813131],
      [-4.55343205, 19140.30268499], [-23.94362959, 0.44441088], [49.55953891, -0.29257343],
    ],
    Jupiter: [
      [5.202887, -0.00011607], [0.04838624, -0.00013253], [1.30439695, -0.00183714],
      [34.39644051, 3034.74612775], [14.72847983, 0.21252668], [100.47390909, 0.20469106],
    ],
    Saturn: [
      [9.53667594, -0.0012506], [0.05386179, -0.00050991], [2.48599187, 0.00193609],
      [49.95424423, 1222.49362201], [92.59887831, -0.41897216], [113.66242448, -0.28867794],
    ],
    Uranus: [
      [19.18916464, -0.00196176], [0.04725744, -0.00004397], [0.77263783, -0.00242939],
      [313.23810451, 428.48202785], [170.9542763, 0.40805281], [74.01692503, 0.04240589],
    ],
    Neptune: [
      [30.06992276, 0.00026291], [0.00859048, 0.00005105], [1.77004347, 0.00035372],
      [-55.12002969, 218.45945325], [44.96476227, -0.32241464], [131.78422574, -0.00508664],
    ],
  };

  // The Moon is pulled about by the Sun, so its path is a sum of wobbles (Meeus,
  // Astronomical Algorithms, chapter 47, biggest terms only). Each row multiplies
  // four angles, D M M' F, and gives the size of the wobble in degrees.
  const MOON_LONGITUDE = [
    [0, 0, 1, 0, 6.289], [2, 0, -1, 0, 1.274], [2, 0, 0, 0, 0.658], [0, 0, 2, 0, 0.214],
    [0, 1, 0, 0, -0.185], [0, 0, 0, 2, -0.114], [2, 0, -2, 0, 0.059], [2, -1, -1, 0, 0.057],
    [2, 0, 1, 0, 0.053], [2, -1, 0, 0, 0.046], [0, 1, -1, 0, -0.041], [1, 0, 0, 0, -0.035],
    [0, 1, 1, 0, -0.03],
  ];
  const MOON_LATITUDE = [
    [0, 0, 0, 1, 5.128], [0, 0, 1, 1, 0.281], [0, 0, 1, -1, 0.278], [2, 0, 0, -1, 0.173],
    [2, 0, -1, 1, 0.055], [2, 0, -1, -1, 0.046], [2, 0, 0, 1, 0.033], [0, 0, 2, 1, 0.017],
  ];

  // Ecliptic (the plane of Earth's orbit) to equatorial, where the stars live.
  const LEAN = 23.43928 * RAD;
  const toEquator = ([x, y, z]) => [
    x,
    y * Math.cos(LEAN) - z * Math.sin(LEAN),
    y * Math.sin(LEAN) + z * Math.cos(LEAN),
  ];
  const ECLIPTIC_NORTH = toEquator([0, 0, 1]);

  // Where a planet is around the Sun, T centuries after the year 2000.
  function aroundSun(name, T) {
    const [a, e, slope, mean, peri, node] = ORBITS[name].map(
      ([at2000, change]) => at2000 + change * T
    );

    // A planet moves faster when it is near the Sun, so finding how far round it
    // has got takes a few rounds of guessing (Kepler's equation).
    const M = ((mean - peri) % 360) * RAD;
    let E = M;
    for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    const x = a * (Math.cos(E) - e);
    const y = a * Math.sqrt(1 - e * e) * Math.sin(E);

    // Turn that flat oval the way the real one lies in space.
    const [cw, sw] = [Math.cos((peri - node) * RAD), Math.sin((peri - node) * RAD)];
    const [cn, sn] = [Math.cos(node * RAD), Math.sin(node * RAD)];
    const [ci, si] = [Math.cos(slope * RAD), Math.sin(slope * RAD)];
    const u = x * cw - y * sw;
    const v = x * sw + y * cw;
    return [u * cn - v * ci * sn, u * sn + v * ci * cn, v * si];
  }

  function moonDirection(T) {
    const D = 297.8502 + 445267.1114 * T;
    const M = 357.5291 + 35999.0503 * T;
    const M1 = 134.9634 + 477198.8675 * T;
    const F = 93.2721 + 483202.0175 * T;
    const sum = (rows) =>
      rows.reduce(
        (s, r) => s + r[4] * Math.sin((r[0] * D + r[1] * M + r[2] * M1 + r[3] * F) * RAD),
        0
      );

    // The last term undoes the slow drift of the coordinates since 2000 (1.4
    // degrees a century), because the star catalogue is for the year 2000.
    const lon = (218.3164 + 481267.8812 * T + sum(MOON_LONGITUDE) - 1.397 * T) * RAD;
    const lat = sum(MOON_LATITUDE) * RAD;
    return toEquator([
      Math.cos(lat) * Math.cos(lon),
      Math.cos(lat) * Math.sin(lon),
      Math.sin(lat),
    ]);
  }

  let sun = [1, 0, 0];
  function updatePositions(date) {
    const T = (date.getTime() / 86400000 + 2440587.5 - 2451545) / 36525;
    const earth = aroundSun("Earth", T);
    sun = Sky.unit(toEquator(earth.map((x) => -x)));
    for (const body of BODIES) {
      body.v = body.name === "Moon"
        ? moonDirection(T)
        : Sky.unit(toEquator(aroundSun(body.name, T).map((x, i) => x - earth[i])));
    }
  }

  // ---- painting a globe --------------------------------------------------
  // Canvas pixels are single numbers, 0xAABBGGRR. Turns "#rrggbb" into one, seen
  // through a tint like coloured glass, and remembers the answer.
  const inks = {};
  const ink = (hex, tint) => {
    const key = hex + tint;
    if (inks[key]) return inks[key];
    const [r, g, b] = [1, 3, 5].map((i) =>
      Math.round((parseInt(hex.slice(i, i + 2), 16) * parseInt(tint.slice(i, i + 2), 16)) / 255)
    );
    return (inks[key] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0);
  };

  // Colour of the surface at a point on the globe, given how far it is towards the
  // globe's own east, north and front.
  function surface(body, spin, east, north, front) {
    if (body.patches) {
      let color = body.colors.land;
      for (const p of body.patches) {
        if (p.v[0] * east + p.v[1] * north + p.v[2] * front > p.edge) color = p[3];
      }
      return color;
    }
    const row = body.map[
      Math.min(body.map.length - 1, Math.floor(((1 - north) / 2) * body.map.length))
    ];
    const column =
      Math.floor((Math.atan2(east, front) / (2 * Math.PI) + 0.5) * body.around + 0.5) - spin;
    return body.colors[row[((column % row.length) + row.length) % row.length]];
  }

  // Paints a body onto its own little canvas. It is only called when something
  // about the picture has changed; every other frame just copies the canvas.
  //   look = { size, spin (map columns), light [x, y, z], roll (degrees), outline }
  //   x is right, y is up and z is towards us, with the globe's edge at 1
  function paint(body, look) {
    const R = look.size / 2;
    const rings = body.rings || [];
    const reach = Math.max(1, ...rings.map((r) => r[0]));
    const half = Math.ceil(R * reach) + 1;
    const wide = 2 * half + 1;
    if (body.canvas.width !== wide) body.canvas.width = body.canvas.height = wide;

    const g = body.canvas.getContext("2d");
    const image = g.createImageData(wide, wide);
    const pixels = new Uint32Array(image.data.buffer);
    const at = (px, py) => (py + half) * wide + px + half;
    const onGlobe = (px, py) => px * px + py * py <= R * R;

    // Which way the globe's own north, front and east point.
    const tilt = (body.tilt + look.roll) * RAD;
    const nod = body.nod * RAD;
    const north = [
      Math.sin(tilt) * Math.cos(nod),
      Math.cos(tilt) * Math.cos(nod),
      Math.sin(nod),
    ];
    const front = Sky.unit([
      -north[0] * north[2],
      -north[1] * north[2],
      1 - north[2] * north[2],
    ]);
    const east = Sky.cross(north, front);

    // The globe, in three flat tones.
    const [bright, dim] = body.patches ? [0.22, 0.02] : [0.42, -0.05];
    const tints = body.tints || TINTS;
    for (let py = -half; py <= half; py++) {
      for (let px = -half; px <= half; px++) {
        if (!onGlobe(px, py)) continue;
        const p = [px / R, -py / R, Math.sqrt(1 - (px * px + py * py) / (R * R))];
        const lit = Sky.dot(p, look.light);
        const color = surface(
          body,
          look.spin,
          Sky.dot(p, east),
          Sky.dot(p, north),
          Sky.dot(p, front)
        );
        pixels[at(px, py)] = ink(color, tints[lit > bright ? 0 : lit > dim ? 1 : 2]);
      }
    }

    // Rings lie flat around the planet's waist: walk round each one, skipping the
    // part that passes behind. The front part drops a shadow on the planet.
    const ringDots = [];
    for (const [far, color] of rings) {
      for (let a = 0; a < 360; a += 3) {
        const [x, y, z] = [0, 1, 2].map(
          (i) => R * far * (east[i] * Math.cos(a * RAD) + front[i] * Math.sin(a * RAD))
        );
        const [px, py] = [Math.round(x), Math.round(-y)];
        if (z > 0 || !onGlobe(px, py)) ringDots.push([px, py, color]);
      }
    }
    if (body.shadow) {
      for (const [px, py] of ringDots) {
        if (onGlobe(px, py) && onGlobe(px, py + 1)) {
          pixels[at(px, py + 1)] = ink(body.shadow, TINTS[0]);
        }
      }
    }
    for (const [px, py, color] of ringDots) pixels[at(px, py)] = ink(color, TINTS[0]);

    // A bright line all round the outside, but not in the gap inside a ring.
    if (look.outline) {
      const solid = pixels.slice();
      const filled = (px, py) =>
        Math.abs(px) <= half && Math.abs(py) <= half && solid[at(px, py)];
      for (let py = -half; py <= half; py++) {
        for (let px = -half; px <= half; px++) {
          if (filled(px, py)) continue;
          if (
            rings.length &&
            Math.hypot(px, py, (north[0] * px - north[1] * py) / north[2]) < R * reach
          ) continue;
          if (
            filled(px + 1, py) ||
            filled(px - 1, py) ||
            filled(px, py + 1) ||
            filled(px, py - 1)
          ) {
            pixels[at(px, py)] = ink(palette.ink, TINTS[0]);
          }
        }
      }
    }
    g.putImageData(image, 0, 0);
  }

  // ---- drawing them in the sky -------------------------------------------
  const out = { x: 0, y: 0 };

  // Which way direction `to` lies on screen for something at direction `from`, in
  // degrees clockwise from straight up: take a small step that way and look.
  function screenAngle(view, from, to) {
    if (!view.project(from, out)) return 0;
    const { x, y } = out;
    if (!view.project(Sky.unit(from.map((n, i) => n + to[i] * 0.01)), out)) return 0;
    return Math.atan2(out.x - x, y - out.y) / RAD;
  }

  const snap = (x, step) => Math.round(x / step) * step;

  Sky.addLayer({
    name: "planets",
    z: 40,
    init() {
      for (const body of BODIES) {
        body.canvas = document.createElement("canvas");
        body.pop = 0;
        if (body.map) body.around = Math.max(...body.map.map((r) => r.length));
        for (const p of body.patches || []) {
          const [lat, lon] = [p[0] * RAD, p[1] * RAD];
          p.v = [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
          p.edge = Math.cos(p[2] * RAD);
        }
      }
    },
    draw(g, view, time) {
      // A new position every simulated minute is far finer than one pixel.
      if (!this.updated || Math.abs(time.date - this.updated) > 60000) {
        updatePositions(time.date);
        this.updated = +time.date;
      }

      // They grow a little as the visitor zooms in on the home sky.
      const zoom = view.section || view.focus > 0 ? 1 : view.scale / view.homeScale;
      const grown = zoom > 3 ? 2 : zoom > 1.7 ? 1 : 0;

      const mouse =
        !view.section && !document.body.classList.contains("dragging") && Sky.mouse;
      let nearest = Infinity;
      let hovered = null;

      for (const body of BODIES) {
        if (!view.project(body.v, out)) continue;
        body.x = Math.round(out.x);
        body.y = Math.round(out.y);
        const edge = body.size * (body.rings ? 1 : 0.5) + 4;
        if (
          body.x < -edge ||
          body.y < -edge ||
          body.x > view.w + edge ||
          body.y > view.h + edge
        ) continue;

        body.pop = Sky.clamp(
          body.pop + (body === Sky.hoveredPlanet ? time.dt : -time.dt) / POP_TIME,
          0, 1
        );
        body.radius = body.size / 2 + grown + (body.pop > 0.3 ? 1 : 0);

        // Everything is rounded to coarse steps, so it is only repainted now and then.
        const isMoon = !!body.patches;
        const sunAt = snap(screenAngle(view, body.v, sun), isMoon ? 7.5 : 22.5);
        const sunBehind = isMoon
          ? snap(180 - Math.acos(Sky.clamp(Sky.dot(sun, body.v), -1, 1)) / RAD, 3)
          : SUN_ANGLE;
        const roll = isMoon ? snap(screenAngle(view, body.v, ECLIPTIC_NORTH), 7.5) : 0;
        const turns = body.hours && !time.reduced
          ? (time.now / 1000 / JUPITER_TURN) * (9.925 / body.hours)
          : 0;
        const spin = body.map ? Math.floor((turns % 1) * body.around) : 0;

        const picture = [body.radius, spin, sunAt, sunBehind, roll, body.pop > 0.7].join();
        if (picture !== body.picture) {
          body.picture = picture;
          const [across, towards] = [Math.sin(sunBehind * RAD), Math.cos(sunBehind * RAD)];
          paint(body, {
            size: body.radius * 2,
            spin,
            roll,
            outline: body.pop > 0.7,
            light: [across * Math.sin(sunAt * RAD), across * Math.cos(sunAt * RAD), towards],
          });
        }
        const half = (body.canvas.width - 1) / 2;
        g.drawImage(body.canvas, body.x - half, body.y - half);

        if (!mouse) continue;
        const away = Math.hypot(mouse.x / Sky.px - body.x - 0.5, mouse.y / Sky.px - body.y - 0.5);
        if (away < nearest && away <= (body.rings ? half : body.radius) + HOVER_REACH) {
          [nearest, hovered] = [away, body];
        }
      }
      Sky.hoveredPlanet = hovered;
    },
  });

  // Where to hang a planet's name tag, in CSS pixels: x and y are the middle of its
  // bottom edge, and `top` is its top edge, for when the tag has to go above.
  Sky.planetAt = (body) => {
    const half = body.rings ? (body.canvas.width - 1) / 2 : body.radius;
    const middle = body.y + 0.5;
    return {
      x: (body.x + 0.5) * Sky.px,
      y: (middle + half) * Sky.px,
      top: (middle - half) * Sky.px,
    };
  };
})();
