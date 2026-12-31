// The flight you go on when you click "looking at the stars" (js/stargaze.js): you look up from
// a telescope in the Berkeley hills, take off, go around the planets, turn back, and zoom out
// until the whole universe is in view. Then all the way back, onto the grass.
//
// It is a film in scenes, one after the other:
//
//   F.scene(name, { seconds, start(), draw(g, t, time) })
//
//   start() is called when the scene begins, with Sky.view as the one before left it. draw()
//   points the camera (view.R, view.scale, view.cx, view.cy) and draws everything, t seconds
//   into the scene. The scenes are in the other files in js/flight/, and STORY has their order.
//
//   F.sky(g, time, names)   draws layers of the ordinary sky, such as "background", "figures" (the stars
//                           and lines), "faint stars", "planets" and "meadow"
//   F.clouds(much, t)       a bank of cloud in front of everything, between F.begin() and F.end().
//                           0 = none, 1 = only cloud
//   F.blink(g, shut)        your eyelids. 0 = open, 1 = shut
//   F.home()                the camera of the grass view, where the flight ends
//   F.prepare(fn)           work to do beforehand. fn may be a generator: a yield every few ms
//                           keeps the page smooth
//
// In the browser's console, Sky.flight.play({ scene: "planets", at: 3 }) starts anywhere, and
// with hold: true it stays there. { scene: "away", zoom: 5, hold: true } is the view from
// 10^5 light years, and "back" has the same for the way back.
(function () {
  const F = Sky.flight;
  const { view } = Sky;

  const TOO_SLOW = 0.13; // with this many seconds per frame for a while, we go back to the grass
  const STORY = ["telescope", "planets", "away", "back", "landing"];

  const scenes = {};
  F.scene = (name, scene) => (scenes[name] = scene);

  // ---- getting ready -----------------------------------------------------
  const jobs = [];
  F.prepare = (fn) => jobs.push(fn);
  F.ready = false;

  // Does the work in small bits, so that nothing stutters. With `hurry` it takes most of the
  // time there is.
  let hurry = false;
  function* work() {
    for (const job of jobs) {
      const steps = job();
      if (steps && steps.next) yield* steps;
      yield;
    }
  }
  F.getReady = () => {
    if (F.waiting) return F.waiting;
    const steps = work();
    return (F.waiting = new Promise((done, failed) => {
      const some = () => {
        const until = performance.now() + (hurry ? 24 : 5);
        try {
          while (performance.now() < until) {
            if (steps.next().done) {
              F.ready = true;
              return done();
            }
          }
        } catch (e) {
          return failed(e);
        }
        setTimeout(some, hurry ? 0 : 12);
      };
      some();
    }));
  };

  // ---- for the scenes ----------------------------------------------------
  F.home = () => {
    const { q, scale, cx, cy } = Sky.homeCamera(); // js/main.js
    return { R: Sky.fromQuat(q), scale, cx, cy };
  };
  F.sky = (g, time, names) => {
    for (const layer of Sky.layers) if (names.includes(layer.name)) layer.draw(g, view, time);
  };

  // Two lids that meet a little below the middle.
  F.blink = (g, shut) => {
    if (shut <= 0) return;
    const { w, h } = view;
    g.fillStyle = "#02030a";
    const meet = h * 0.56;
    for (let x = 0; x < w; x++) {
      const side = ((x + 0.5) / w) * 2 - 1;
      const open = (1 - shut) * (1 - 0.45 * side * side);
      const top = Math.round(meet - open * h * 0.78);
      const bottom = Math.round(meet + open * h * 0.72);
      if (top > 0) g.fillRect(x, 0, 1, Math.min(h, top));
      if (bottom < h) g.fillRect(x, Math.max(0, bottom), 1, h);
    }
  };

  const cloud = F.gl && F.program(F.EVERYWHERE, `
    uniform float uMuch, uTime;
    out vec4 color;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                 mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    float puffs(vec2 p) {
      float n = 0.0, a = 0.5;
      for (int i = 0; i < 5; i++) { n += a * noise(p); p = p * 2.1 + 7.3; a *= 0.5; }
      return n;
    }
    void main() {
      vec2 p = (gl_FragCoord.xy - uLens.yz) / uSize.y;
      float n = puffs(p * 3.0 * (1.0 - 0.25 * uTime) + vec2(3.0, uTime * 1.5));
      float a = smoothstep(0.0, 0.35, n - 1.05 + uMuch * 1.4);
      vec3 c = mix(vec3(0.10, 0.13, 0.25), vec3(0.42, 0.48, 0.68), smoothstep(0.3, 0.75, n));
      color = vec4(c * a, a);
    }`);
  F.clouds = (much, t) => {
    if (much <= 0) return;
    F.over();
    cloud.use({ uMuch: much, uTime: t });
    F.screen();
  };

  // ---- out and back ------------------------------------------------------
  // How far out the camera is after so many seconds: [seconds, log10 of the light years].
  // It goes through these points without a jolt, and rests where one follows another closely.
  const OUT = [
    [0, -5], [1.6, -3.7], [4.1, -2.75], [5, -1.3], [6.2, 0.2], [9.8, 1.9], [12.3, 3.1],
    [15.3, 4.25], [18.3, 4.88], [20.5, 4.93], [23.2, 6.4], [24.7, 6.62], [26.6, 7.3],
    [28.8, 8.2], [32.4, 10.3], [35.4, 10.96], [37.9, 11.01],
  ];
  // On the way back you dive into the galaxy, through its stars to the Sun, and come down on
  // the Earth. Only the last bit is another scene, "landing", so it does not rest at the end.
  const BACK = [
    [0, 11.01], [0.5, 10.9], [2.3, 6.4], [3.1, 5.25], [4.3, 4.72], [6.1, 3.8], [7.4, 2.95],
    [9.2, 2.0], [10.9, 1.05], [12.2, -0.4], [13.1, -2.4], [14, -3.7], [15, -4.75], [15.7, -6],
    [16.5, -7.6], [17.6, -8.42], [18.8, -8.64], [20.3, -8.86], [21.6, -9.12], [22.8, -9.6],
    [24, -10.2], [25.2, -10.8], [25.8, -11.12],
  ];

  // Smooth and never overshooting (Fritsch and Carlson's way of joining dots). `end` is how fast
  // it still goes at the last point, where 0 is not at all.
  const curve = (F.curve = (points, end = 0) => {
    const n = points.length;
    const slopes = [];
    for (let i = 0; i < n - 1; i++) {
      slopes.push((points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]));
    }
    const bend = points.map((_, i) => {
      if (i === 0) return slopes[0];
      if (i === n - 1) return slopes[n - 2] * end;
      const [a, b] = [slopes[i - 1], slopes[i]];
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    });
    return (t) => {
      let i = 0;
      while (i < n - 2 && t > points[i + 1][0]) i++;
      const [[t0, a], [t1, b]] = [points[i], points[i + 1]];
      const d = t1 - t0;
      const x = Sky.clamp((t - t0) / d, 0, 1);
      const [x2, x3] = [x * x, x * x * x];
      return (
        a * (2 * x3 - 3 * x2 + 1) + b * (3 * x2 - 2 * x3) +
        d * (bend[i] * (x3 - 2 * x2 + x) + bend[i + 1] * (x3 - x2))
      );
    };
  });

  // Everything in space knows how to draw itself from any distance: furthest first.
  const PARTS = ["universe", "stars", "earth"];
  function space(g, zoom, homing, time) {
    const p = F.path(10 ** zoom, homing);
    const parts = PARTS.map((name) => F.parts[name]).filter(Boolean);
    g.fillStyle = "#03040c";
    g.fillRect(0, 0, view.w, view.h);
    for (const part of parts) part.under?.(g, p, time); // with the ordinary sky's layers
    F.begin();
    for (const part of parts) part.draw?.(p, time);
    return p;
  }

  const outAt = curve(OUT, 0.3);
  F.scene("away", {
    seconds: OUT.at(-1)[0],
    draw(g, t, time) {
      space(g, now.zoom ?? outAt(t), false, time);
      F.end(g);
    },
  });

  const backAt = curve(BACK, 1);
  F.scene("back", {
    seconds: BACK.at(-1)[0],
    start: () => Sky.recentre(), // the sky has turned, so aim the grass view again for landing
    draw(g, t, time) {
      space(g, now.zoom ?? backAt(t), true, time);
      F.end(g);
    },
  });

  // ---- playing it --------------------------------------------------------
  let now = null; // { scene: its place in STORY, t, hold }
  let closing = 0; // while the eyes close and open again after skipping it

  let last = 0; // when the last frame was, and how long they take lately, in seconds
  let pace = 0;
  let left = null; // the camera as the last frame had it. js/main.js moves its own in between

  function next(i) {
    if (i >= STORY.length) return stop();
    now = { ...now, i, t: 0 };
    if (left) Object.assign(view, left);
    scenes[STORY[i]]?.start?.();
  }

  // js/main.js calls this every frame in place of drawing the sky.
  function draw(g, time) {
    if (!F.ready) {
      F.blink(g, 1); // eyes shut until everything is there
      return;
    }
    if (!now.started) {
      now.started = true;
      const { t } = now;
      next(now.i);
      now.t = t;
    }
    const real = performance.now() / 1000;
    if (last) pace = Sky.lerp(pace, Math.min(0.3, real - last), 0.05);
    last = real;
    if (pace > TOO_SLOW && !now.hold) F.skip("slow");
    let scene = scenes[STORY[now.i]];
    if (!now.hold) now.t += time.dt;
    while (!scene || now.t >= scene.seconds) {
      const over = scene ? now.t - scene.seconds : 0;
      next(now.i + 1);
      if (!now) return Sky.layers.forEach((l) => l.draw?.(g, view, time));
      now.t = over;
      scene = scenes[STORY[now.i]];
    }
    // Crickets are only heard on the grass.
    Sky.cricketsNear?.(scene.crickets ? scene.crickets(now.t) : 0);
    scene.draw(g, now.t, time);
    left = { R: view.R, scale: view.scale, cx: view.cx, cy: view.cy };
  }

  // `then` is called at the end, with "lost", "slow" or "broken" if that was too early.
  let done = null;
  F.play = ({ scene = STORY[0], at = 0, zoom, hold = false, then = null } = {}) => {
    done = then;
    left = null;
    last = pace = 0;
    now = { i: STORY.indexOf(scene), t: at, zoom, hold, started: false };
    hurry = true;
    document.body.classList.add("flying");
    Sky.film = draw;
    F.getReady().catch((e) => {
      console.warn("[sky] no flight today:", e);
      if (Sky.flight === F) forgetFlight(); // js/load.js. The next click tries again
      stop("broken");
    });
  };

  function stop(why) {
    if (!now) return;
    now = null;
    closing = 0;
    Sky.film = null;
    Sky.cricketsNear?.(null);
    document.body.classList.remove("flying");
    done?.(why);
    done = null;
  }

  // The back button of the browser can open a section in the middle of it.
  Sky.on("enter", () => stop());

  // Skipping it: a blink, and you are back on the grass.
  F.skip = (why) => {
    if (!now || closing) return;
    const film = Sky.film;
    const start = performance.now();
    closing = 1;
    Sky.film = (g, time) => {
      const t = (performance.now() - start) / 1000;
      if (t < 0.22) {
        film(g, time);
        if (Sky.film) F.blink(g, t / 0.22);
        return;
      }
      stop(why);
    };
  };
})();
