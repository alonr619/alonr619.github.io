// The first and the last scene of the flight, in the hills above Berkeley (js/flight/hills.js).
//
//   telescope   a blink, and what you were looking at turns out to be in a telescope. You take
//               your eye off it, look left, look right, and take off, up to the stars
//   landing     down over the bay at night, where js/flight/earth.js leaves off, onto the grass.
//               You sit for a while, and then lie back until you see the sky as the site always
//               shows it
(function () {
  const F = Sky.flight;
  const H = F.hills;
  if (!H) return;
  const { gl } = F;
  const { RAD, view, clamp, lerp } = Sky;
  const { part, spot } = H;

  // ---- things worth tuning -----------------------------------------------
  const AHEAD = 266; // the direction you sit in: a little north of the Golden Gate
  const [LEFT, RIGHT] = [207, 301]; // how far you look around
  const STAND = 1.7; // metres from the ground to your eyes
  const SIT = 0.98;
  const SEEN = 60; // degrees you have to see when you sit: from San Francisco to the stadium

  // When things happen, in seconds from the start of the scene.
  const BLINKS = [[0.42, 0.13, 0.05, 0.16], [0.86, 0.12, 0.1, 0.3]]; // start, shut, stay, open
  const LEAVE = 1.95; // you take your eye off the telescope
  const LOOKS = [ // start, how long, and how many degrees
    [3.55, 0.75, LEFT - AHEAD], [5.15, 1.0, RIGHT - LEFT], [7.05, 0.7, AHEAD + 3 - RIGHT],
  ];
  const JUMP = 8.5;
  const GONE = 3; // seconds from there to the end

  const FLOAT = 7.2; // when you touch the ground again
  const LIE = 11.4; // when you start to lie down
  const DOWN = 14.6;
  const ABOVE = [-7000, 1100]; // you come from above here, at the edge of the bay
  const TURNED = 24; // how much further to the right you look there, in degrees

  // ---- moving like a person does -----------------------------------------
  // From 0 to 1 without a jolt at either end.
  const ease = (x) => ((x = clamp(x, 0, 1)), x * x * x * (10 + x * (6 * x - 15)));
  // The same, but a little too far at first, and then back.
  const glance = (x) => 1.022 * ease(x) - 0.022 * ease((x - 0.96) / 0.4);

  // A smooth line through some [time, value] points, never beyond them.
  function through(points) {
    const n = points.length;
    const slope = points.slice(1).map(([t, a], i) => (a - points[i][1]) / (t - points[i][0]));
    const bend = points.map((_, i) => {
      if (i === 0) return slope[0];
      if (i === n - 1) return 0;
      const [a, b] = [slope[i - 1], slope[i]];
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    });
    return (t) => {
      let i = 0;
      while (i < n - 2 && t > points[i + 1][0]) i++;
      const d = points[i + 1][0] - points[i][0];
      const x = clamp((t - points[i][0]) / d, 0, 1);
      const [x2, x3] = [x * x, x * x * x];
      return (
        points[i][1] * (2 * x3 - 3 * x2 + 1) + points[i + 1][1] * (3 * x2 - 2 * x3) +
        d * (bend[i] * (x3 - 2 * x2 + x) + bend[i + 1] * (x3 - x2))
      );
    };
  }

  // How much you see: the same stretch of the bay on every screen, or on a narrow one as much
  // as fits, and then you look from one end to the other.
  const lens = () => Math.max(view.w / 1.2, view.h / 1.25);
  const hidden = () => {
    const seen = (4 * Math.atan(view.w / (4 * lens()))) / RAD;
    return Math.max(0, (SEEN - seen) / 2);
  };

  // ---- the telescope -----------------------------------------------------
  const metal = F.program(H.AROUND + `
    in vec3 aAt, aNormal;
    in vec4 aInk; // the last one is how much it shines
    out vec3 vAt, vNormal;
    out vec4 vInk;
    void main() {
      vAt = aAt; vNormal = aNormal; vInk = aInk;
      gl_Position = place(aAt - uEye);
    }`, H.AROUND + `
    in vec3 vAt, vNormal;
    in vec4 vInk;
    out vec4 color;
    void main() {
      vec3 n = normalize(vNormal), to = normalize(vAt - uEye);
      float lit = max(dot(n, uMoon), 0.0);
      float edge = pow(1.0 - abs(dot(n, to)), 2.0);
      vec3 half_ = normalize(uMoon - to);
      float shine = pow(max(dot(n, half_), 0.0), 24.0) * vInk.a;
      // Moonlight, a little light from the sky above and from the town below.
      vec3 light = vec3(0.62, 0.72, 1.0) * (0.95 * lit + 0.2 + 0.15 * n.z);
      light += vec3(0.8, 0.46, 0.22) * 0.3 * max(-n.x, 0.0) * (1.0 - 0.5 * n.z);
      vec3 c = vInk.rgb * light;
      // What shines is a mirror for the night sky and for the lights along the horizon.
      vec3 back = reflect(to, n);
      vec3 seen = mix(vec3(0.07, 0.06, 0.08), vec3(0.2, 0.27, 0.5), smoothstep(-0.3, 0.6, back.z));
      seen += vec3(0.72, 0.56, 0.4) * exp(-abs(back.z + 0.06) * 6.0);
      c += vInk.rgb * seen * vInk.a * vInk.a;
      c += vec3(0.7, 0.8, 1.0) * (shine * 0.8 + edge * (0.07 + 1.1 * lit) * (0.3 + vInk.a));
      color = vec4(c, 1.0);
    }`);

  const [WHITE, BLACK, BRASS, WOOD] = [
    [0.72, 0.74, 0.78, 0.5], [0.09, 0.1, 0.13, 0.35], [0.84, 0.6, 0.27, 1], [0.3, 0.17, 0.1, 0.2],
  ];
  const plus = (a, b, t = 1) => a.map((n, i) => n + b[i] * t);
  // The same directions as in js/flight/hills.js: right, ahead and up of where you stand.
  const from = (right, ahead, up) => [...spot(right, ahead), up];

  const EYEPIECE = from(0.06, 0.42, 1.33); // where you look into it
  const INTO = Sky.unit(from(0, 0.82, -0.57)); // the way you look then
  const UPWARDS = Sky.unit(from(-0.36, 0.56, 0.75)); // the way the telescope points
  const GLASS = 0.011; // metres, half the width of the picture in the eyepiece
  let scope = null;

  F.prepare(function* () {
    const [at, normal, ink, index] = [[], [], [], []];
    // A round pipe through these rings: [metres along the way, half its width, colour].
    function pipe(start, way, rings, sides = 20) {
      const u = Sky.unit(Sky.cross(way, Math.abs(way[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
      const v = Sky.cross(way, u);
      for (let i = 0; i < rings.length - 1; i++) {
        const [[a, ra, c], [b, rb]] = [rings[i], rings[i + 1]];
        const first = at.length / 3;
        const lean = Math.atan2(ra - rb, b - a || 1e-6);
        for (let k = 0; k <= sides; k++) {
          const t = (k / sides) * Math.PI * 2;
          const out = u.map((n, j) => n * Math.cos(t) + v[j] * Math.sin(t));
          const n = out.map((x, j) => x * Math.cos(lean) + way[j] * Math.sin(lean));
          for (const [s, r] of [[a, ra], [b, rb]]) {
            at.push(...plus(plus(start, way, s), out, r));
            normal.push(...n);
            ink.push(...c);
          }
          if (k < sides) index.push(...[0, 1, 2, 2, 1, 3].map((j) => first + k * 2 + j));
        }
      }
    }
    // The eyepiece, and the mirror that bends the light up into it.
    const back = INTO.map((n) => -n);
    const corner = plus(EYEPIECE, INTO, 0.105);
    pipe(EYEPIECE, INTO, [
      [0, 0, BLACK], [0, 0.0195, BLACK], [0.012, 0.0205, BLACK], [0.026, 0.0185, BRASS],
      [0.03, 0.0185, BLACK], [0.062, 0.0165, BRASS], [0.075, 0.0165, BRASS], [0.105, 0.0175, BRASS],
    ]);
    pipe(plus(corner, UPWARDS, -0.03), UPWARDS, [
      [0, 0, BLACK], [0, 0.026, BLACK], [0.06, 0.026, BRASS],
    ]);
    pipe(corner, UPWARDS, [
      [0.03, 0.02, BRASS], [0.12, 0.02, BRASS], [0.121, 0.03, BRASS], [0.15, 0.03, BRASS],
      [0.2, 0.045, BRASS], [0.215, 0.045, WHITE], [0.42, 0.045, BRASS], [0.45, 0.045, WHITE],
      [0.8, 0.045, WHITE], [0.8, 0.054, BRASS], [0.815, 0.054, WHITE], [0.97, 0.054, BRASS],
      [0.985, 0.054, BLACK], [0.985, 0.047, BLACK], [0.9, 0.04, BLACK], [0.9, 0, BLACK],
    ], 28);
    yield;
    // The knobs that focus it, and a small telescope to find things with.
    const side = Sky.unit(Sky.cross(UPWARDS, INTO));
    pipe(plus(plus(corner, UPWARDS, 0.085), side, -0.055), side, [
      [0, 0, BLACK], [0, 0.014, BLACK], [0.018, 0.014, BRASS], [0.018, 0.006, BRASS],
      [0.092, 0.006, BLACK], [0.092, 0.014, BLACK], [0.11, 0.014, BLACK], [0.11, 0, BLACK],
    ], 12);
    const top = Sky.unit(plus(back, side, 0.5));
    const small = plus(plus(corner, UPWARDS, 0.2), top, 0.082);
    pipe(small, UPWARDS, [
      [-0.03, 0, BLACK], [-0.03, 0.009, BLACK], [0, 0.009, BRASS], [0.01, 0.012, BLACK],
      [0.16, 0.012, BLACK], [0.17, 0.017, BLACK], [0.22, 0.017, BLACK], [0.22, 0, BLACK],
    ], 12);
    for (const s of [0.04, 0.12]) {
      const down = top.map((n) => -n);
      pipe(plus(small, UPWARDS, s), down, [[0, 0.004, BRASS], [0.05, 0.004, BRASS]], 8);
    }
    // The mount, and three wooden legs in the grass.
    const hold = plus(corner, UPWARDS, 0.44);
    const head = plus(hold, [0, 0, -1], 0.13);
    pipe(hold, [0, 0, -1], [
      [0.03, 0.02, BLACK], [0.09, 0.026, BLACK], [0.1, 0.04, BRASS], [0.13, 0.04, BLACK],
      [0.17, 0.034, BLACK], [0.17, 0, BLACK],
    ]);
    for (const turn of [20, 140, 260]) {
      const out = [Math.sin(turn * RAD), Math.cos(turn * RAD), 0];
      const foot = plus(head, out, 0.46);
      foot[2] = H.land(foot[0], foot[1]) - 0.02;
      const start = plus(head, out, 0.035);
      const way = plus(foot, start, -1);
      const long = Math.hypot(...way);
      pipe(start, Sky.unit(way), [
        [0, 0.017, WOOD], [long * 0.55, 0.017, BRASS], [long * 0.57, 0.012, WOOD],
        [long, 0.01, WOOD],
      ], 8);
    }
    scope = F.mesh(metal, {
      aAt: { data: Float32Array.from(at), size: 3 },
      aNormal: { data: Float32Array.from(normal), size: 3 },
      aInk: { data: Float32Array.from(ink), size: 4 },
    }, Uint16Array.from(index));
  });

  // ---- the picture in the eyepiece ---------------------------------------
  const glass = document.createElement("canvas");
  const gg = glass.getContext("2d");
  const LAYERS = ["background", "faint stars", "figures"];

  // Draws what you were looking at into a circle, on top of everything.
  function lookInto(g, time, x, y, r) {
    if (r < 1.5 || y - r > view.h) return;
    if (glass.width !== view.w || glass.height !== view.h) {
      [glass.width, glass.height] = [view.w, view.h];
    }
    const { before } = F;
    const { R, scale, cx, cy } = view;
    const short = Math.min(view.w, view.h);
    Object.assign(view, {
      R: before.R, scale: (before.scale * r * 1.7) / short, cx: x, cy: y,
      section: before.section, focus: before.focus * clamp((r / short) * 3, 0, 1),
    });
    F.sky(gg, time, [...LAYERS, "planets"]);
    Object.assign(view, { R, scale, cx, cy, section: null });
    // Row by row, so that its edge is made of whole pixels.
    for (let j = Math.max(0, Math.ceil(y - r)); j < Math.min(view.h, y + r); j++) {
      const half = Math.sqrt(Math.max(0, r * r - (j + 0.5 - y) ** 2));
      const a = Math.max(0, Math.round(x - half));
      const b = Math.min(view.w, Math.round(x + half));
      if (b > a) g.drawImage(glass, a, j, b - a, 1, a, j, b - a, 1);
    }
  }

  // How dark it is around it, before your eye gets used to the night.
  const veil = F.program(F.EVERYWHERE, `
    uniform float uDark;
    out vec4 color;
    void main() { color = vec4(0.0, 0.0, 0.0, uDark); }`);

  // ---- telescope ---------------------------------------------------------
  // Seconds after you jump: how high you are (as a power of ten, in metres), and how you look.
  const RISE = through([
    [0, 0], [0.3, 1.25], [0.6, 2.3], [1.0, 3.2], [1.5, 3.95], [2.0, 4.5], [2.5, 4.9], [GONE, 5.3],
  ]);
  const TILT = through([
    [0, 16], [0.12, 10], [0.5, -16], [0.85, -34], [1.3, -50], [1.75, -43], [2.2, 4], [2.6, 56],
    [2.88, 86], [GONE, 90],
  ]);

  function blinking(t) {
    let shut = 0;
    for (const [start, close, stay, open] of BLINKS) {
      const s = t - start;
      shut = Math.max(shut, Math.min(ease(s / close), 1 - ease((s - close - stay) / open)));
    }
    return shut;
  }
  const SWAP = BLINKS[1][0] + BLINKS[1][1] + BLINKS[1][2] / 2; // your eyes are shut then

  F.scene("telescope", {
    seconds: JUMP + GONE,
    crickets: (t) => 1 - part(t, JUMP, JUMP + 0.5),
    start() {
      F.before ??= { ...view, R: [...view.R] };
    },
    draw(g, t, time) {
      const { before } = F;
      if (t < SWAP) { // exactly what you were looking at
        const { R, scale, cx, cy, focus, section } = before;
        Object.assign(view, { R, scale, cx, cy, focus, section });
        F.sky(g, time, [...LAYERS, "planets"]);
        view.section = null;
        F.blink(g, blinking(t));
        return;
      }

      // Your eye, from the eyepiece back to where you stand, and later up into the sky.
      const left = t - LEAVE;
      const jump = t - JUMP;
      const big = Math.min(view.w, view.h) * 0.43;
      const close = (GLASS * lens()) / big; // your eye is so near to it at first
      const start = plus(EYEPIECE, INTO, -close);
      // The circle gets smaller evenly: slow while you are near, and faster further away.
      const long = Math.hypot(...plus([0, 0, STAND], start, -1)) + close;
      const metres = lerp(close ** 0.4, long ** 0.4, ease(left / 1.75)) ** 2.5;
      const away = (metres - close) / (long - close);
      const crouch = part(jump, -0.5, -0.05) * (1 - part(jump, 0, 0.12));
      const eye = start.map((n, i) => lerp(n, i === 2 ? STAND : 0, away));
      eye[2] += 0.05 * Math.sin(Math.PI * away) - 0.42 * crouch;

      let turn = AHEAD;
      let nod = 0;
      for (const [when, takes, by] of LOOKS) {
        turn += by * glance((t - when) / takes);
        nod -= 1.6 * Math.sin(Math.PI * ease((t - when) / takes));
      }
      let tilt = lerp(Math.asin(INTO[2]) / RAD, -3.5, ease((left - 0.35) / 1.4)) + nod;
      tilt += (TILT(0) + 3.5) * ease((jump + 1.05) / 0.62);
      let scale = lens();
      if (jump > 0) {
        eye[2] += 10 ** RISE(jump) - 1;
        tilt = TILT(jump);
        turn = lerp(turn, 270, part(jump, 0.3, 2.8));
        scale = lerp(scale, F.lens(), part(jump, 0, 1.9));
      }
      H.look(turn, tilt, scale);
      view.focus = 0;

      const dark = 1 - part(left, 0.15, 1.15);
      const wisp = 0.62 * part(jump, 0.4, 0.62) * (1 - part(jump, 0.62, 0.95));
      // Outside the telescope the constellation is not lit up.
      const con = before.section?.con;
      const pop = con?.pop;
      if (con) con.pop = 0;
      // The next scene has its own planets. These go while all you see is the city.
      if (dark < 1) F.sky(g, time, jump < 1.2 ? [...LAYERS, "planets"] : LAYERS);
      if (con && left < 2.5) con.pop = pop;
      F.begin();
      if (dark < 1 && tilt < 80) H.draw({ eye, now: time.now / 1000 });
      if (jump < 0.4) {
        gl.clear(gl.DEPTH_BUFFER_BIT); // it is in front of everything
        F.depth(true);
        metal.use(H.shared);
        scope.draw(gl.TRIANGLES);
        F.depth(false);
      }
      if (dark > 0) {
        F.over();
        veil.use({ uDark: dark });
        F.screen();
      }
      F.clouds(wisp, jump * 2.4);
      F.end(g);

      if (left < 2.5) {
        // Where the eyepiece is in the picture now.
        const to = plus(EYEPIECE, eye, -1);
        const far = Math.hypot(...to);
        const R = H.shared.uTurn;
        const [x, y, z] = [0, 3, 6].map((i) =>
          (R[i] * to[0] + R[i + 1] * to[1] + R[i + 2] * to[2]) / far
        );
        const k = (view.scale * 2) / (1 + z);
        const r = Math.min(big, (GLASS / far) * view.scale);
        lookInto(g, time, view.cx + x * k, view.cy - y * k, r);
      }
      F.blink(g, blinking(t));
    },
  });

  // ---- landing -----------------------------------------------------------
  const FALL = through([
    [0, 4.85], [1, 4.3], [1.9, 3.6], [2.6, 3.0], [3.6, 2.6], [4.8, 2.3], [5.9, 1.9], [6.7, 1],
    [FLOAT, 0],
  ]);
  // How much of the way there is left. You glide backwards over the campus.
  const LEFT_TO_GO = through([
    [0, 1], [1, 0.72], [1.9, 0.43], [2.6, 0.32], [3.6, 0.24], [4.8, 0.14], [5.9, 0.04], [6.7, 0.002],
    [FLOAT, 0],
  ]);
  const LEVEL = through([
    [0, -90], [0.7, -87], [1.4, -78], [2.1, -63], [2.8, -52], [3.8, -43], [4.9, -34], [6.1, -20],
    [FLOAT, -10], [8.05, -9],
  ]);

  // Where you are when it begins, for js/flight/earth.js.
  F.landing = () => ({
    east: ABOVE[0], north: ABOVE[1], metres: 10 ** FALL(0),
    heading: AHEAD + hidden() + TURNED, // what is at the top of the screen, on a compass
  });

  F.scene("landing", {
    seconds: 14.9,
    crickets: (t) => part(t, FLOAT, FLOAT + 1.4),
    draw(g, t, time) {
      const home = F.home();
      const lie = ease((t - LIE) / (DOWN - LIE));
      view.focus = 0;
      if (lie >= 1) { // the site as it always is
        Object.assign(view, home);
        F.sky(g, time, [...LAYERS, "meadow", "planets"]);
        return;
      }

      const high = t < FLOAT ? 10 ** FALL(t) - 1 : 0;
      const over = LEFT_TO_GO(t);
      const eye = [ABOVE[0] * over, ABOVE[1] * over, STAND + high];
      // A soft bump, and then you sit down in the grass.
      const after = t - FLOAT;
      const bump = (from, long) => Math.sin(clamp((after - from) / long, 0, 1) * Math.PI);
      const sit = ease((after - 0.45) / 0.85);
      eye[2] += (SIT - STAND) * sit - 0.24 * bump(0, 0.5) - 0.035 * bump(1.25, 0.35) - 0.55 * lie;

      // On a narrow screen you look from the campus to San Francisco.
      const pan = hidden() * lerp(1, -1, ease((after - 1.2) / 2.6));
      const turn = lerp(AHEAD + pan + TURNED * part(over, 0, 1), 270, part(lie, 0, 0.8));
      const nod = 2.2 * bump(0, 0.5) + 0.7 * bump(1.2, 0.4);
      const tilt = lerp(LEVEL(t) - nod, 90, lie);
      const ground = lerp(F.lens(), lens(), part(t, 0, 5)); // from the lens of the scene before
      const scale = Math.exp(lerp(Math.log(ground), Math.log(home.scale), part(lie, 0.12, 1)));
      H.look(turn, tilt, scale);

      // The grass of the site slides in while the hills sink out of the picture.
      const grass = part(lie, 0.5, 1);
      F.sky(g, time, grass > 0 ? LAYERS : [...LAYERS, "planets"]);
      if (tilt < 72) {
        F.begin();
        H.draw({ eye, now: time.now / 1000, zoom: 1 + 2.2 * part(lie, 0.08, 0.7) });
        F.earth?.over(eye, 1 - part(t, 0.1, 1.3)); // the maps make way for the real thing
        F.end(g);
      }
      if (grass > 0) {
        view.focus = 1 - grass;
        F.sky(g, time, ["meadow", "planets"]);
        view.focus = 0;
      }
    },
  });
})();
