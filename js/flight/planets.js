// The second scene of the flight (js/flight/flight.js): from the Moon to Neptune, swinging
// around one after the other, and then out and away from all of them, looking back.
//
// THE PATH around each one is the path a real spacecraft takes: a hyperbola, which comes in
// along one straight line, bends around the planet and leaves along another. The line out of
// one is the line into the next. Time runs along it so that the planet grows from a dot,
// slowly turns past and shrinks to a dot again.
//
//   heading(east, up)   a direction to fly in, in degrees. 0, 0 is straight away from the
//                       Sun, east is the way the planets go round, up is to the north
//
// DISTANCES are in radiuses of the planet they are from. The directions of all the poles, of
// the stars and of the Sun are the real ones. The Sun is always behind you as you come in,
// and shows up beside the dark side as you leave.
//
// The globes are drawn by js/flight/globes.js.
(function () {
  const F = Sky.flight;
  if (!F.gl) return;
  const { gl } = F;
  const { RAD, view, dot, unit, cross, clamp, lerp } = Sky;

  // ---- things worth tuning -----------------------------------------------
  const heading = (east, up) => F.ecliptic(97 + east, up);
  const FIRST = heading(-48, 16); // the way you leave the Earth

  // at      when you are closest, in seconds
  // near    how close that is
  // out     where you go from there
  // stay    how long you keep looking at it afterwards, in seconds
  // face    the longitude on it that is under you then
  // spin    how fast it turns, in degrees a second
  // pole    right ascension and declination of its north pole
  // slow    how fast you go round it. More is faster
  const STOPS = [
    { name: "moon", at: 1.35, near: 2.6, out: heading(20, 4), stay: 0.05, face: 124, spin: 0,
      pole: [269.99, 66.54], slow: 1.1 },
    { name: "mars", at: 3.45, near: 2.35, out: heading(-46, -13), stay: 0.12, face: -60, spin: 5,
      pole: [317.68, 52.89], slow: 1.0 },
    { name: "jupiter", at: 6, near: 1.95, out: heading(46, 13), stay: 0.28, face: -20, spin: 12,
      pole: [268.06, 64.5], slow: 0.78 },
    { name: "saturn", at: 8.85, near: 2.95, out: heading(-44, -3), stay: 0.35, face: 0, spin: 10,
      pole: [40.59, 83.54], slow: 0.82 },
    { name: "uranus", at: 11.4, near: 2.45, out: heading(66, -16), stay: 0.12, face: 0, spin: -7,
      pole: [257.31, -15.18], slow: 0.95 },
    { name: "neptune", at: 13.7, near: 2.3, out: F.WAY_OUT, stay: 0.1, face: 20, spin: 7,
      pole: [299.36, 43.46], slow: 0.95 },
  ];
  const HURRY = 0.46; // how much faster you go between two planets
  const KICK = 0.4; // and how much each one speeds you up
  const LEAD = 0.48; // how far you look ahead of a planet, as a part of the room beside it
  const TALL = 0.12; // how many seconds longer you look at each one on an upright phone
  const TURN = 1.25; // seconds to look ahead again after a planet
  const BANK = 24; // how far you lean into a turn, in degrees
  const SETTLE = 1.0; // seconds to get from what you saw before onto the path
  const CALM = 0.075; // seconds over which the camera's movements are smoothed

  // Leaving Neptune: [seconds after it, how far round the path, how fast]. The end has to
  // fit the scene after this one, which goes on from there.
  const TURN_BACK = [0.75, 2.5]; // when you turn around, in seconds after Neptune
  const LEAVE = [[0, 0, 0.95], [1.9, 1.35, 1.3]];
  // Pluto passes by while you turn around. `after` is when, in seconds after Neptune.
  const PLUTO = { name: "pluto", after: 1.6, near: 3, up: 0.4, slow: 1.5, face: 122, spin: 0,
    pole: [312.99, 6.16] };
  const END = 3.8; // seconds after Neptune
  const END_AT = 1e-5; // light years from it
  const END_SPEED = 0.8; // how fast that grows, in powers of ten a second

  const SECONDS = STOPS.at(-1).at + END;

  // ---- one planet's part of the path -------------------------------------
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const mix = (a, b, x) => unit(a.map((n, i) => lerp(n, b[i], x)));
  const part = F.part;

  // A smooth curve through points, each with how steep it is there.
  function through(points, x) {
    let i = 0;
    while (i < points.length - 2 && x > points[i + 1][0]) i++;
    const [[x0, y0, s0], [x1, y1, s1]] = [points[i], points[i + 1]];
    const d = x1 - x0;
    const t = Math.min(1, (x - x0) / d);
    return y0 * (1 + 2 * t) * (1 - t) ** 2 + s0 * d * t * (1 - t) ** 2 +
      y1 * t * t * (3 - 2 * t) + s1 * d * t * t * (t - 1);
  }

  STOPS.forEach((stop, i) => {
    stop.in = i ? STOPS[i - 1].out : FIRST;
    const bend = Math.acos(dot(stop.in, stop.out));
    stop.e = 1 / Math.sin(bend / 2); // how open the hyperbola is
    stop.a = stop.near / (stop.e - 1);
    stop.b = stop.a * Math.sqrt(stop.e ** 2 - 1);
    stop.north = Sky.vec(...stop.pole);
    stop.over = unit(add(stop.in, stop.out, -1)); // from the planet to where you are closest
    stop.along = unit(add(stop.in, stop.out)); // and the way you go there
  });

  const last = STOPS.at(-1);
  PLUTO.north = Sky.vec(...PLUTO.pole);
  PLUTO.over = F.WAY_OUT.map((n) => -n);
  const endFar = END_AT / F.NEPTUNE;
  const endRound = Math.acosh((endFar / last.a + 1) / last.e);
  LEAVE.push([END, endRound, END_SPEED * Math.LN10]);

  // How far round the path you are, some seconds after being closest. 0 is closest.
  function round(stop, s) {
    if (stop === last && s > 0) return through(LEAVE, s);
    return clamp(stop.slow * s + (s > 0 ? KICK * s * s : 0) + HURRY * s ** 3, -30, 30);
  }
  // Where you are, seen from the planet.
  function place(stop, t) {
    const s = t - stop.at;
    const h = round(stop, s);
    const x = stop.a * (stop.e - Math.cosh(h));
    const y = stop.b * Math.sinh(h);
    const at = add(stop.over.map((n) => n * x), stop.along, y);
    if (stop !== last || s <= 0) return at;
    // The end is exactly straight out from Neptune, not a little beside that.
    const side = add(at, stop.out, -dot(at, stop.out));
    return add(at, side, -part(s, 1, END));
  }
  // The same for Pluto, which you pass in a straight line, with it on your left.
  function pluto(t) {
    const s = t - last.at - PLUTO.after;
    const far = Math.sinh(clamp(PLUTO.slow * s + 0.6 * s ** 3, -30, 30));
    const right = unit(cross(F.WAY_OUT, north));
    const up = cross(right, F.WAY_OUT);
    return add(add(F.WAY_OUT.map((n) => n * far * PLUTO.near), right, PLUTO.near), up, PLUTO.up);
  }
  // Which way you are flying.
  function flying(stop, t) {
    const h = round(stop, t - stop.at);
    return unit(add(stop.over.map((n) => -n * stop.a * Math.tanh(h)), stop.along, stop.b));
  }

  // ---- where you look ----------------------------------------------------
  // From direction a towards b by some radians.
  function towards(a, b, angle) {
    const side = unit(add(b, a, -dot(a, b)));
    return add(a.map((n) => n * Math.cos(angle)), side, Math.sin(angle));
  }
  const between = (a, b) => Math.acos(clamp(dot(a, b), -1, 1));

  // How far a planet is from the way you are flying, and how much of that you look away.
  function glance(stop, t, ahead, lead, longer) {
    const s = t - stop.at;
    const to = unit(place(stop, t).map((n) => -n));
    const off = between(ahead, to);
    const seen = part(s, -1.6, -0.7) * (1 - part(s - longer, stop.stay, stop.stay + TURN));
    return towards(ahead, to, Math.max(0, off - lead * part(s, -1.0, -0.1)) * seen);
  }

  const north = Sky.eclipticNorth;
  function lookAt(t, lead, longer) {
    let i = STOPS.findIndex((s) => s.at > t);
    if (i < 0) i = STOPS.length;
    const near = STOPS.slice(Math.max(0, i - 1), i + 1); // the one before, and the one after
    // The way you fly is bent a little by both.
    let ahead = near[0].out;
    if (near.length === 1) ahead = flying(near[0], t);
    else ahead = unit(add(add(flying(near[0], t), flying(near[1], t)), near[0].out, -1));

    let look = ahead.map((n) => n * (1 - near.length));
    let up = north;
    for (const stop of near) {
      look = add(look, glance(stop, t, ahead, lead, longer));
      const s = (t - stop.at + 0.25) / 0.7;
      const inside = add(stop.over, ahead, -dot(stop.over, ahead)); // away from the planet
      up = add(up, inside, -Math.tan(BANK * RAD) * Math.exp(-s * s));
    }
    look = unit(look);

    // And at last, turn around.
    const back = part(t - last.at, ...TURN_BACK);
    if (back > 0) {
      const side = unit(cross(north, F.WAY_OUT));
      const a = back * Math.PI;
      const flat = add(look.map((n) => n * Math.cos(a)), side, Math.sin(a));
      look = unit(back < 1 ? flat : F.WAY_OUT.map((n) => -n));
      up = mix(up, north, back);
    }
    return { look, up: unit(up), ahead };
  }

  // ---- all of it, worked out beforehand ----------------------------------
  // Sixty times a second: where you look, what is up, and how far you have come through
  // the dust.
  const RATE = 60;
  const COUNT = Math.ceil(SECONDS * RATE) + 2;
  const ROW = 12;
  let track = null;
  let trackFor = 0;

  // How fast you are going, from 0 beside a planet to 1 half way between two.
  function rush(t) {
    let k = 1;
    for (const { at } of STOPS) k *= 1 - Math.exp(-(((t - at) / 0.75) ** 2));
    return k;
  }

  function plan() {
    const half = 2 * Math.atan(view.w / 4 / F.lens()); // of the view's width, as an angle
    if (track && trackFor === half) return;
    trackFor = half;
    const lead = LEAD * Math.min(half - 0.28, 0.65);
    const longer = view.h > view.w ? TALL : 0;
    const rough = Array.from({ length: COUNT }, (_, i) => lookAt(i / RATE, lead, longer));
    const reach = Math.round(CALM * 3 * RATE);
    const weights = Array.from({ length: 2 * reach + 1 }, (_, i) =>
      Math.exp(-(((i - reach) / RATE / CALM) ** 2) / 2)
    );
    track = new Float64Array(COUNT * ROW);
    let through = [0, 0, 0];
    for (let i = 0; i < COUNT; i++) {
      let [look, up] = [[0, 0, 0], [0, 0, 0]];
      weights.forEach((w, k) => {
        const from = rough[clamp(i + k - reach, 0, COUNT - 1)];
        look = add(look, from.look, w);
        up = add(up, from.up, w);
      });
      const { ahead } = rough[i];
      through = add(through, ahead, lerp(...SPEED, rush(i / RATE)) / RATE);
      track.set([...unit(look), ...unit(up), ...ahead, ...through], i * ROW);
    }
  }
  function read(t, from) {
    const x = clamp(t * RATE, 0, COUNT - 1.001);
    const i = Math.floor(x);
    const o = i * ROW + from;
    return [0, 1, 2].map((k) => lerp(track[o + k], track[o + ROW + k], x - i));
  }

  // ---- dust ----------------------------------------------------------------
  // Specks that fly past, as streaks when you go fast.
  const SPEED = [5, 46]; // beside a planet and between two
  const DUST = 520;
  const ROOM = 46; // they are in a box of this size, which repeats
  const STREAK = 1 / 30; // seconds of movement in one streak

  let dust, dustLines;
  function makeDust() {
    dust = F.program(`
      in vec4 aSpeck;
      in float aEnd;
      uniform vec3 uAt, uStreak;
      out float vLight;
      void main() {
        vec3 p = fract(aSpeck.xyz - uAt) - 0.5;
        float far = length(p);
        vec4 a = place(p), b = place(p + uStreak);
        gl_Position = a.x > 8.0 || b.x > 8.0 ? vec4(9.0, 9.0, 9.0, 1.0) : aEnd < 0.5 ? a : b;
        float dash = length((a.xy - b.xy) * uSize) * 0.5;
        vLight = smoothstep(0.5, 0.25, far) * smoothstep(0.02, 0.06, far) * aSpeck.w
          * mix(1.0, 0.25, aEnd) / (1.0 + dash * 0.03);
      }`, `
      uniform float uLight;
      in float vLight;
      out vec4 color;
      void main() { color = vec4(vec3(0.62, 0.74, 1.0) * vLight * uLight, 0.0); }`);
    const random = Sky.random(11);
    const specks = [];
    for (let i = 0; i < DUST; i++) {
      const one = [random(), random(), random(), 0.25 + 0.75 * random() ** 2];
      specks.push(...one, ...one);
    }
    dustLines = F.mesh(dust, {
      aSpeck: { data: new Float32Array(specks), size: 4 },
      aEnd: { data: Float32Array.from({ length: DUST * 2 }, (_, i) => i & 1), size: 1 },
    });
  }

  function drawDust(t) {
    const light = part(t, 0, 0.5) * (1 - part(t, SECONDS - 1.6, SECONDS - 0.1));
    if (!light) return;
    const at = read(t, 9);
    const speed = lerp(...SPEED, rush(t));
    F.glow();
    dust.use({
      uAt: at.map((n) => (((n / ROOM) % 1) + 1) % 1),
      uStreak: read(t, 6).map((n) => (n * speed * STREAK) / ROOM),
      uLight: light * lerp(0.7, 1.9, rush(t)),
    });
    dustLines.draw(gl.LINES);
    F.over();
  }

  // ---- the asteroid belt ---------------------------------------------------
  // A few rocks between Mars and Jupiter. The real belt is almost empty.
  const BELT = { from: 4.5, to: 5.1, rocks: 18 };
  const rocks = [];
  let rock;
  function* makeRocks() {
    rock = F.program(`
      in vec3 aAt, aFlat;
      uniform vec3 uAt;
      uniform float uWide;
      uniform mat3 uTumble;
      flat out vec3 vFlat;
      void main() {
        vFlat = aFlat * uTumble;
        gl_Position = place(uAt + aAt * uTumble * uWide);
      }`, `
      uniform vec3 uSun, uColor;
      flat in vec3 vFlat;
      out vec4 color;
      void main() {
        float lit = max(dot(normalize(vFlat), uSun), 0.0);
        color = vec4(uColor * (0.03 + 0.95 * lit), 1.0);
      }`);
    const random = Sky.random(5);
    const shapes = [];
    for (let i = 0; i < 3; i++) {
      shapes.push(F.mesh(rock, boulder(random)));
      yield;
    }
    for (let i = 0; i < BELT.rocks; i++) {
      const t = lerp(BELT.from, BELT.to, (i + random()) / BELT.rocks);
      const angle = i * 2.4 + random();
      const big = i % 5 === 2;
      const away = big ? 7 + 5 * random() : 1.6 + 9 * random() ** 1.5;
      const size = big ? 1.3 + 0.7 * random() : 0.18 + 0.75 * random() ** 2;
      const ahead = read(t, 6);
      const side = unit(cross(ahead, north));
      const at = add(
        add(read(t, 9), side, Math.cos(angle) * away),
        cross(side, ahead), Math.sin(angle) * away
      );
      const free = (other) => Math.hypot(...add(at, other.at, -1)) > 2 * (size + other.size);
      if (!rocks.every(free)) continue;
      rocks.push({
        shape: shapes[i % 3], at, size, angle,
        axis: unit([random() - 0.5, random() - 0.5, random() - 0.5]),
        spin: 0.8 + 2.2 * random(),
        color: i % 3 ? [0.62, 0.56, 0.52] : [0.66, 0.5, 0.42],
      });
    }
  }

  // A lumpy ball of flat triangles, with a few big dents.
  function boulder(random) {
    const g = (1 + Math.sqrt(5)) / 2;
    let points = [
      [-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g],
      [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1],
    ].map(unit);
    let faces = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4],
      [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8],
      [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ].map((f) => f.map((i) => points[i]));
    for (let n = 0; n < 2; n++) {
      faces = faces.flatMap(([a, b, c]) => {
        const [ab, bc, ca] = [unit(add(a, b)), unit(add(b, c)), unit(add(c, a))];
        return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]];
      });
    }
    const dents = Array.from({ length: 9 }, () => ({
      at: unit([random() - 0.5, random() - 0.5, random() - 0.5]),
      wide: 0.45 + 0.6 * random(),
      deep: 0.18 + 0.32 * random(),
    }));
    const long = [1.15, 0.6 + 0.25 * random(), 0.5 + 0.2 * random()];
    const shaped = (p) => {
      let r = 1;
      for (const { at, wide, deep } of dents) {
        r -= deep * Math.max(0, 1 - Math.hypot(...add(p, at, -1)) / wide) ** 0.7;
      }
      return p.map((n, i) => n * r * long[i]);
    };
    const [at, flat] = [[], []];
    for (const face of faces) {
      const [a, b, c] = face.map(shaped);
      const n = unit(cross(add(b, a, -1), add(c, a, -1)));
      at.push(...a, ...b, ...c);
      flat.push(...n, ...n, ...n);
    }
    return {
      aAt: { data: new Float32Array(at), size: 3 },
      aFlat: { data: new Float32Array(flat), size: 3 },
    };
  }

  // Turned by an angle about an axis.
  function tumbled([x, y, z], a) {
    const [c, s, k] = [Math.cos(a), Math.sin(a), 1 - Math.cos(a)];
    return [
      c + x * x * k, x * y * k - z * s, x * z * k + y * s,
      y * x * k + z * s, c + y * y * k, y * z * k - x * s,
      z * x * k - y * s, z * y * k + x * s, c + z * z * k,
    ];
  }

  function drawRocks(t, sun) {
    if (t < BELT.from - 0.9 || t > BELT.to + 0.4) return;
    const here = read(t, 9);
    F.depth(true);
    for (const r of rocks) {
      const from = add(r.at, here, -1);
      const size = r.size * (1 - part(Math.hypot(...from), 26, 50)); // they come up small
      if (!size) continue;
      rock.use({
        uAt: from, uWide: size, uSun: sun, uColor: r.color,
        uTumble: tumbled(r.axis, t * r.spin + r.angle),
      });
      r.shape.draw(gl.TRIANGLES);
    }
    F.depth(false);
  }

  // ---- drawing -------------------------------------------------------------
  // How big the Sun looks: it gets smaller on the way. In art pixels, how far its rays reach.
  const SUN = [[0, 60], [3.4, 52], [6, 46], [8.8, 38], [11.4, 30], [13.7, 24], [SECONDS, 4]];
  function sunRays(t) {
    let i = 0;
    while (i < SUN.length - 2 && t > SUN[i + 1][0]) i++;
    const [[a, x], [b, y]] = [SUN[i], SUN[i + 1]];
    return lerp(x, y, clamp((t - a) / (b - a), 0, 1));
  }

  // It is far away, so it only starts to move once you race away from Neptune.
  function sunFrom(t, fromNeptune) {
    if (t < last.at) return F.toSun;
    return unit(add(F.NEPTUNE_AT, fromNeptune, F.NEPTUNE).map((n) => -n));
  }

  // Io passes in front of Jupiter, closer than it really is. The angle is how far it has got
  // on its way round, from right between Jupiter and the Sun.
  const IO = { name: "io", size: 0.034, far: 1.5, angle: 31, speed: -9, up: 0.14, face: 180,
    spin: 0 };
  function io(t, jupiter, sun) {
    const side = unit(add(jupiter.over, sun, -dot(jupiter.over, sun)));
    const a = (IO.angle + IO.speed * (t - jupiter.at)) * RAD;
    const flat = add(sun.map((n) => n * Math.cos(a)), side, Math.sin(a));
    return add(flat.map((n) => n * IO.far), jupiter.north, IO.up);
  }

  F.prepare(function* () {
    yield* F.globes.make();
    makeDust();
    yield;
    plan();
    yield;
    yield* makeRocks();
  });

  let before = null; // the camera of the scene before

  F.scene("planets", {
    seconds: SECONDS,
    start() {
      const { scale, cx, cy, R } = view;
      before = { q: Sky.toQuat(R), scale, cx, cy };
      plan();
    },
    draw(g, t, time) {
      plan(); // again if the window has changed
      const on = part(t, 0, SETTLE); // 0 = as the scene before left it, 1 = on the path
      const R = Sky.lookAt(read(t, 0), read(t, 3), 0);
      view.R = on < 1 ? Sky.fromQuat(Sky.slerp(before.q, Sky.toQuat(R), on)) : R;
      view.scale = lerp(before.scale, F.lens(), on);
      view.cx = lerp(before.cx, view.w / 2, on);
      view.cy = lerp(before.cy, view.h / 2, on);

      F.sky(g, time, ["background", "faint stars", "figures"]);
      F.begin();
      const eyes = [...STOPS.map((stop) => place(stop, t)), pluto(t)];
      const sun = sunFrom(t, eyes[STOPS.length - 1]);
      const rays = sunRays(t);
      F.globes.sun(sun, rays);

      // The furthest first.
      const seen = [...STOPS, PLUTO]
        .map((stop, i) => ({ stop, eye: eyes[i], far: Math.hypot(...eyes[i]) }))
        .filter(({ far }) => far < 4000)
        .sort((a, b) => b.far - a.far);
      let open = 1; // how much of the Sun is not behind something
      for (const { stop, eye } of seen) {
        const spin = stop.spin * (t - stop.at || 0);
        const moon = stop.name === "jupiter" && Math.abs(t - stop.at) < 1.5 && io(t, stop, sun);
        const shadow = moon ? [...moon, IO.size] : null;
        open = Math.min(open, F.globes.draw(stop, eye, sun, spin, shadow));
        if (moon) {
          IO.north = stop.north;
          IO.over = stop.over;
          F.globes.draw(IO, add(eye, moon, -1).map((n) => n / IO.size), sun, 0);
        }
      }
      F.globes.glare(sun, rays, open);
      drawDust(t);
      drawRocks(t, sun);
      F.end(g);
    },
  });
})();
