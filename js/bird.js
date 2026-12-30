// A small bird that flits across the grass every once in a while.
//
// It is a simulated barn swallow. It glides in with its wings half tucked,
// sinking along a parabola, then spreads them, pulls up with a flap or two, and
// glides out on a second, rising arc. The path comes from the forces on it, and
// the pictures from a tiny 3D model, so every flight is a little different.
//
// SITE.birdEvery is the number of seconds between birds (0 for none).
// Sky.flyBird() starts one right away. Sky.birdFlying is true while one is out.
(function () {
  // ---- things worth tuning ------------------------------------------------
  // Pairs are [least, most], and every flight picks something in between.
  const SPEED = [6.6, 7.8]; // metres per second as it comes in
  const SLOW = 5.2; // it levels off rather than climb itself slower than this
  const FLAPS = [1, 1, 2, 2, 3]; // how many flaps, one of these at random
  const BEAT = 0.14; // seconds one flap takes
  const ENTER = [-12, 0]; // direction it comes in, in degrees above level
  const DIVE = [-32, -22]; // its steepest way down
  const CLIMB = [26, 38]; // its steepest way up
  const EXIT = [10, 22]; // direction it leaves in
  const ACROSS = [0.4, 0.56]; // where the lowest point is, 0 = the side it came from
  const DOWN = [0.6, 0.74]; // and how far down the screen that is
  const DOWN_TALL = [0.4, 0.62]; // the same on phones, to stay above the list of sections
  const COLORS = {
    belly: "#c3cbee",
    throat: "#c98a6a",
    near: "#7a88c2", // the wing on our side
    far: "#6473ad", // the other one
    tail: "#7a88c2",
  };

  const G = 9.81;
  const RATE = 240; // steps per second when working out a path
  const SIZE = 36; // of the bird's picture, in art pixels
  const between = ([a, b]) => Sky.lerp(a, b, Math.random());
  const smooth = (t, from, to) => {
    const x = Sky.clamp((t - from) / (to - from), 0, 1);
    return x * x * (3 - 2 * x);
  };

  // ---- flight -------------------------------------------------------------
  // What the wings do `t` seconds after it starts to pull up: how far they are
  // raised (radians), how far they are spread (0 tucked, 1 wide open) and how hard
  // they push it along.
  function wings(flaps, t) {
    const beat = (t - 0.08) / BEAT; // up, down past the middle at 0.5, and up again
    const beating = smooth(beat, -0.3, 0.15) * (1 - smooth(beat, flaps - 0.1, flaps + 0.4));
    const rising = Math.cos(beat * 2 * Math.PI); // below 0 on the way down
    const glide = 0.45 + 0.5 * smooth(t, -0.14, 0.02) - 0.25 * smooth(t, 0.35, 0.8);
    return {
      raised: 0.12 + beating * (0.05 + 0.85 * Math.sin(beat * 2 * Math.PI)),
      spread: Sky.lerp(glide, 1 - 0.45 * Math.max(0, rising), beating), // folds on the way up
      push: beating * Math.max(0, -rising),
    };
  }

  // Fly from one side to the other and note where the bird is at every step.
  function plan(w, h) {
    const metre = Sky.clamp(w / 7, 38, 84); // in art pixels
    const margin = SIZE / 2 / metre;
    const end = w / metre + margin;
    const flaps = FLAPS[Math.floor(Math.random() * FLAPS.length)];
    const [enter, dive, climb, exit] = [ENTER, DIVE, CLIMB, EXIT].map((d) => between(d) * Sky.RAD);
    const pull = between([3, 3.7]); // lift in the pull-up, in multiples of its weight

    let speed = between(SPEED);
    // It takes a while to come round, so the pull-up starts before the lowest point.
    const turn = (w / metre) * between(ACROSS) - speed * 0.2;
    let [x, y, t, angle, lift, low] = [-margin, 0, 0, enter, 0.6, 0];
    let turned = false;
    const path = [];
    while (x < end && path.length < 8 * RATE) { // it never takes 8 seconds, just in case
      t = x < turn ? (x - turn) / speed : Math.max(0, t) + 1 / RATE;
      // The slope its speed can pay for, over what is left of the way.
      const spare = (speed ** 2 - SLOW ** 2) / (2 * G);
      const slope = Math.atan((0.8 * spare) / Math.max(0.3, end - x));
      turned = turned || angle > Math.min(climb, slope * 1.5);
      // The lift that bends its path to the angle it wants by the time it gets there.
      // This is below its weight on the way in and out, which is what makes the arcs.
      const [goal, room] = x < turn ? [dive, turn - x] : [Math.min(exit, slope), end - x];
      const bend = (goal - angle) / Math.max(0.3, room); // radians per metre
      let want = Math.cos(angle) + (bend * speed ** 2) / G;
      const most = 3.8 * (speed / 8) ** 2; // wings can only lift so much at this speed
      if (x >= turn && !turned) want = Math.min(pull, most);
      lift += (want - lift) / (0.03 * RATE); // wings take a moment to move

      const drag = 0.1 * (speed / 8) ** 2 + 0.02 * lift ** 2 * (8 / speed) ** 2;
      const push = 1.8 * wings(flaps, t).push;
      speed += ((push - drag - Math.sin(angle)) * G) / RATE;
      angle += ((lift - Math.cos(angle)) * G) / speed / RATE;
      x += (speed * Math.cos(angle)) / RATE;
      y += (speed * Math.sin(angle)) / RATE;
      low = Math.min(low, y);
      // More lift for the same speed takes a steeper body.
      const tilt = angle + 0.03 + 0.05 * lift * (8 / speed) ** 2;
      path.push({ t, x, y, tilt, lift });
    }

    // From metres to art pixels, flying whichever way.
    const fromLeft = Math.random() < 0.5;
    const bottom = h * between(h > w ? DOWN_TALL : DOWN);
    for (const step of path) {
      step.x = fromLeft ? step.x * metre : w - step.x * metre;
      step.y = bottom - (step.y - low) * metre;
    }
    return {
      w,
      h,
      metre,
      flaps,
      path,
      fromLeft,
      time: 0,
      yaw: between([-0.35, 0.35]), // flying slightly towards us or away
      below: between([0.6, 0.85]), // how much we look up at its belly
    };
  }

  // ---- pixels -------------------------------------------------------------
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext("2d");
  const image = c.createImageData(SIZE, SIZE);
  const pixels = new Uint32Array(image.data.buffer);
  const INK = {};
  for (const [name, hex] of Object.entries(COLORS)) {
    const [r, green, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    INK[name] = ((255 << 24) | (b << 16) | (green << 8) | r) >>> 0;
  }

  function dot(x, y, ink) {
    if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) pixels[y * SIZE + x] = ink;
  }

  function line([ax, ay], [bx, by], ink) {
    const [x, y] = [Math.floor(ax), Math.floor(ay)];
    const [dx, dy] = [Math.floor(bx) - x, Math.floor(by) - y];
    const n = Math.max(Math.abs(dx), Math.abs(dy), 1);
    for (let i = 0; i <= n; i++) {
      dot(x + Math.round((dx * i) / n), y + Math.round((dy * i) / n), ink);
    }
  }

  function inside(shape, x, y) {
    let odd = false;
    for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
      const [ax, ay] = shape[i];
      const [bx, by] = shape[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
    }
    return odd;
  }

  // Fill every pixel that is at least half covered.
  const CORNERS = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]];
  function fill(shape, ink) {
    let [x0, x1, y0, y1] = [SIZE, 0, SIZE, 0];
    for (const [x, y] of shape) {
      x0 = Math.min(x0, Math.floor(x));
      x1 = Math.max(x1, Math.floor(x));
      y0 = Math.min(y0, Math.floor(y));
      y1 = Math.max(y1, Math.floor(y));
    }
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        let hits = 0;
        for (const [dx, dy] of CORNERS) hits += inside(shape, x + dx, y + dy);
        if (hits >= 2) dot(x, y, ink);
      }
    }
  }

  // ---- the bird itself ----------------------------------------------------
  const BODY = [ // from the side: [forward, up] in metres
    [0.077, 0.002],
    [0.062, 0.015],
    [0.035, 0.019],
    [-0.03, 0.012],
    [-0.062, 0.004],
    [-0.062, -0.004],
    [-0.03, -0.013],
    [0.005, -0.022],
    [0.04, -0.018],
    [0.063, -0.009],
  ];
  const POSE = Math.PI / 24; // it tilts in steps, so its outline does not crawl

  function paint(flight, step) {
    pixels.fill(0);
    const now = wings(flight.flaps, step.t);
    const late = wings(flight.flaps, step.t - 0.018); // wingtips trail behind
    const tilt = Math.round(step.tilt / POSE) * POSE;
    const [ct, st] = [Math.cos(tilt), Math.sin(tilt)];
    const [cy, sy] = [Math.cos(flight.yaw), Math.sin(flight.yaw)];
    const [cb, sb] = [Math.cos(flight.below), Math.sin(flight.below)];
    // Model (forward, up, towards us) to pixels, seen from below and to the side.
    const place = ([f, u, s]) => {
      const x = (f * cy - s * sy) * flight.metre;
      const y = (u * cb + (f * sy + s * cy) * sb) * flight.metre;
      const across = x * ct - y * st;
      return [SIZE / 2 + (flight.fromLeft ? across : -across), SIZE / 2 - x * st - y * ct];
    };

    const wing = (side, ink) => {
      const arm = 0.055 * Sky.lerp(0.72, 1, now.spread); // shoulder to wrist
      const hand = Sky.lerp(0.066, 0.102, late.spread); // wrist to tip
      const back = Sky.lerp(0.066, 0.01, now.spread); // tucked wings sweep back
      const at = (a, b, forward) => {
        const flat = a * Math.cos(now.raised) + b * Math.cos(late.raised);
        const up = a * Math.sin(now.raised) + b * Math.sin(late.raised);
        return place([forward - up * 0.2, 0.009 + up, side * (0.01 + flat)]);
      };
      const shoulder = at(0, 0, 0.031);
      const wrist = at(arm, 0, 0.04 - back * 0.1);
      const bend = at(arm, hand * 0.6, 0.018 - back * 0.7);
      const tip = at(arm, hand, -0.026 - back * 1.3);
      fill([
        shoulder,
        wrist,
        bend,
        tip,
        at(arm, hand * 0.45, -0.005 - back * 0.8),
        at(arm, 0, -0.004 - back * 0.4),
        at(0, 0, -0.016),
      ], ink);
      // The front edge is always there, even when the wing is seen edge on.
      line(shoulder, wrist, ink);
      line(wrist, bend, ink);
      line(bend, tip, ink);
    };

    const body = () => {
      line(place([-0.05, 0, 0]), place([0.07, 0, 0]), INK.belly); // so it never has gaps
      fill(BODY.map(([f, u]) => place([f, u, 0])), INK.belly);
      // The throat goes just behind the tip of the beak.
      const [x, y] = place([0.07 - 1.4 / flight.metre, -0.003, 0]);
      dot(Math.floor(x), Math.floor(y), INK.throat);
    };

    wing(-1, INK.far);
    // A forked tail, which fans out in the pull-up.
    const fork = Sky.lerp(0.016, 0.034, Sky.clamp(step.lift - 1, 0, 1));
    const root = place([-0.08, 0, 0]);
    line(place([-0.05, 0, 0]), root, INK.tail);
    line(root, place([-0.115, 0, -fork]), INK.tail);
    line(root, place([-0.115, 0, fork]), INK.tail);
    if (now.raised > 0) wing(1, INK.near);
    body();
    if (now.raised <= 0) wing(1, INK.near);
    c.putImageData(image, 0, 0);
  }

  // ---- layer --------------------------------------------------------------
  let flight = null;
  // Each round of birdEvery has one bird, 0.2 to 0.3 of the way in. js/satellites.js
  // has its own moment, so the two do not keep coming together.
  let round = -1; // the last one that had its bird
  let due = 0.2 + 0.1 * Math.random();

  function land() {
    flight = null;
    Sky.birdFlying = false;
  }

  Sky.flyBird = () => {
    Sky.birdFlying = true; // asks main.js for smooth frames
    return (flight = plan(Sky.view.w, Sky.view.h));
  };
  Sky.birdFlying = false;

  Sky.addLayer({
    name: "bird",
    z: 45, // in front of the planets
    draw(g, view, time) {
      if (!flight) {
        const every = window.SITE.birdEvery;
        // One that is out when the scenes switch finishes its flight, but new ones
        // only come over the grass.
        if (!(every > 0) || time.reduced || view.focus > 0 || view.chart > 0) return;
        const now = time.now / 1000 / every - due;
        if (now < round + 1) return;
        round = Math.floor(now);
        due = 0.2 + 0.1 * Math.random();
        if (now - round > 0.05) return; // it was due while there was no grass to cross
        Sky.flyBird();
      }

      flight.time += time.dt;
      const step = flight.path[Math.round(flight.time * RATE)];
      if (!step || time.reduced) return land();
      paint(flight, step);
      // If the window changes size on the way, the path stretches with it.
      const x = Math.round((step.x * view.w) / flight.w) - SIZE / 2;
      const y = Math.round((step.y * view.h) / flight.h) - SIZE / 2;
      // Grass is nearer than the bird, so cut out whatever is behind a blade.
      if (Sky.grass) {
        c.globalCompositeOperation = "destination-out";
        c.drawImage(Sky.grass, x, y, SIZE, SIZE, 0, 0, SIZE, SIZE);
        c.globalCompositeOperation = "source-over";
      }
      g.drawImage(canvas, x, y);
    },
  });
})();
