// Shooting stars. How often they come is shootingStarEvery in content/site.js.
//
// Each one lights up a line of pixels as it passes. The pixels stay where they
// are, step down through the colours below, and break into dashes as they go out.
//
// To see some without waiting, type in the browser console:
//   Sky.shootingStar()   Sky.shootingStar("bright")   Sky.shootingStar("shower")
(function () {
  // ---- things worth tuning -----------------------------------------------
  // Colours from the head to the end of the trail. More copies = more common.
  const BLUE = ["#ffffff", "#c9d8ff", "#8ea4e6", "#5767a8", "#343f72"];
  const GOLD = ["#fff8e2", "#ffdf94", "#c79b5a", "#7d6148", "#453a45"];
  const GREEN = ["#f2fff8", "#b4f0d6", "#6db5a4", "#3f7478", "#2a4358"];
  const COLORS = [BLUE, BLUE, BLUE, BLUE, BLUE, BLUE, BLUE, BLUE, GOLD, GREEN];

  // Path is a share of the screen size, speed is screens per second, and fade is
  // how many seconds the trail lasts. Each is picked between the two numbers.
  // Light is how bright it is, where 1 is the full colours above.
  const KINDS = {
    faint: { path: [0.07, 0.16], speed: [0.22, 0.38], fade: [0.3, 0.45], light: 0.68 },
    normal: { path: [0.14, 0.3], speed: [0.3, 0.55], fade: [0.4, 0.65], light: 0.9 },
    bright: { path: [0.28, 0.42], speed: [0.38, 0.55], fade: [0.6, 0.9], light: 1.05 },
  };
  const FAINT_SHARE = 0.5; // half are faint
  const BRIGHT_SHARE = 0.06; // about 1 in 17 is bright
  const SHOWER_SHARE = 0.012; // about 1 in 80 brings a small shower
  const SHOWER_SIZE = [6, 10];
  const ZOOMED = 0.7; // brightness when zoomed into a constellation

  // Slopes that make tidy, regular pixel stairs.
  const SLOPES = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 1];

  // As the trail dims, the pixels with the highest numbers here vanish first.
  const DASHES = [0.05, 0.2, 0.45, 0.95, 0.8, 0.65];

  // ---- sending them off --------------------------------------------------
  const active = [];
  let wait = 2.5; // seconds until the next one
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const within = ([lo, hi]) => Sky.lerp(lo, hi, Math.random());

  // One step along the path always moves one whole pixel along its longer side.
  function direction() {
    const slope = pick(SLOPES) * (Math.random() < 0.5 ? -1 : 1);
    const steep = Math.random() < 0.4;
    const way = Math.random() < 0.5 ? -1 : 1;
    if (steep) return { x: slope, y: Math.random() < 0.8 ? 1 : -1 }; // mostly falling
    return { x: way, y: Math.random() < 0.75 ? Math.abs(slope) : -Math.abs(slope) };
  }

  function launch(kind, from, delay) {
    const { w, h } = Sky.view;
    const size = Math.sqrt(w * h);
    const k = KINDS[kind];
    const d = direction();
    const stretch = Math.hypot(d.x, d.y);
    const steps = Math.round((within(k.path) * size) / stretch);

    // Centre the path somewhere on screen, or point it away from `from`.
    let x = w * within([0.08, 0.92]) - (d.x * steps) / 2;
    let y = h * within([0.05, 0.85]) - (d.y * steps) / 2;
    if (from) {
      const away = (within([0.06, 0.4]) * size) / stretch;
      x = from.x + d.x * away;
      y = from.y + d.y * away;
    }

    active.push({
      x: Math.round(x),
      y: Math.round(y),
      d,
      steps,
      kind,
      speed: (within(k.speed) * size) / stretch,
      fade: within(k.fade),
      light: k.light,
      colors: pick(COLORS),
      age: -(delay || 0),
    });
  }

  Sky.shootingStar = (kind) => {
    if (kind !== "shower") {
      return launch(kind || (Math.random() < FAINT_SHARE ? "faint" : "normal"));
    }

    // A shower: several in a row, all coming from the same point, one of them bright.
    const { w, h } = Sky.view;
    const from = { x: w * within([0.25, 0.75]), y: h * within([0.15, 0.5]) };
    let delay = 0;
    for (let i = Math.round(within(SHOWER_SIZE)); i > 0; i--) {
      launch(i === 2 ? "bright" : Math.random() < 0.4 ? "faint" : "normal", from, delay);
      delay += within([0.15, 0.9]);
    }
  };

  // ---- drawing -----------------------------------------------------------
  function drawOne(g, s, dim) {
    const wide = Math.abs(s.d.x) >= Math.abs(s.d.y); // mostly sideways?
    const head = Math.floor(s.age * s.speed);
    for (
      let i = Math.max(0, Math.floor((s.age - s.fade) * s.speed));
      i <= Math.min(head, s.steps);
      i++
    ) {
      const along = i / s.steps;
      const left = 1 - (s.age - i / s.speed) / s.fade; // 1 at the head, 0 when gone
      if (left <= 0) continue;

      // Swells in from nothing, then dies away over the last stretch.
      const swell = Math.min(1, 0.35 + along * 2.2, 0.25 + (1 - along) * 3.5);
      const b = Math.min(1, Math.pow(left, 1.6) * swell * s.light * dim);
      if (b < DASHES[i % DASHES.length] * 0.55) continue;

      const step = Math.min(4, Math.floor((1 - b) * 5.5));
      const x = Math.round(s.x + s.d.x * i);
      const y = Math.round(s.y + s.d.y * i);
      g.fillStyle = s.colors[step];
      g.fillRect(x, y, 1, 1);

      if (s.kind !== "bright" || b < 0.62) continue;
      // Bright ones are a little thicker near the head, with a small glint on it.
      g.fillStyle = s.colors[Math.min(4, step + 3)];
      g.fillRect(x + (wide ? 0 : 1), y + (wide ? 1 : 0), 1, 1);
      if (i !== head) continue;
      g.fillStyle = s.colors[2];
      g.fillRect(x - 1, y, 3, 1);
      g.fillRect(x, y - 1, 1, 3);
      g.fillStyle = s.colors[0];
      g.fillRect(x, y, 1, 1);
    }
  }

  Sky.addLayer({
    name: "shooting stars",
    z: 20,
    draw(g, view, time) {
      const every = window.SITE.shootingStarEvery;
      if (time.reduced) {
        active.length = 0;
        return;
      }

      wait -= time.dt;
      if (every > 0 && wait <= 0) {
        // Uneven gaps that still average out to `every`.
        wait = every * (0.3 - 0.7 * Math.log(1 - Math.random()));
        const luck = Math.random();
        Sky.shootingStar(
          luck < SHOWER_SHARE ? "shower"
          : luck < SHOWER_SHARE + BRIGHT_SHARE ? "bright"
          : undefined // faint or normal
        );
      }

      const dim = Sky.lerp(1, ZOOMED, view.focus);
      for (let i = active.length - 1; i >= 0; i--) {
        const s = active[i];
        s.age += time.dt;
        if (s.age > s.steps / s.speed + s.fade) active.splice(i, 1);
        else if (s.age > 0) drawOne(g, s, dim);
      }
    },
  });
})();
