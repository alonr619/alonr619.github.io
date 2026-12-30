// The field you are lying in, in the field scene: dark grass, leaves and small
// flowers around the edge of the sky, all leaning towards the middle the way they
// do when you look straight up. Zooming into a constellation lifts you out of it,
// and so does switching to the chart.
// (The idea comes from agniv.me.)
(function () {
  // ---- things worth tuning -----------------------------------------------
  const GRASS = 0.55; // blades per art pixel of screen edge
  const TALL = 0.17; // how far the grass reaches in, as a share of the screen's short side
  const FLOWERS = 15; // how many flowers on a full-size screen
  const SWAY = 1.6; // how far the tips move in the breeze, in art pixels
  const SHADES = ["#080d1f", "#050917", "#02040b"]; // far to near

  // Flower colours. Everything is moonlit, so not too bright.
  const MIDDLES = "#c9a860";
  const PETALS = ["#b25a74", "#a7a2cc", "#b39a56", "#6675cf", "#6ba0c7"];

  // The shaded side of each petal colour.
  const DARKER = PETALS.map((hex) =>
    "#" + hex.slice(1).replace(/../g, (h) =>
      Math.round(parseInt(h, 16) * 0.62).toString(16).padStart(2, "0")
    )
  );

  // ---- painting dots -----------------------------------------------------
  // Thousands of small dots are far quicker to write straight into an image than
  // to draw one by one, so the meadow is painted here and stamped onto the sky.
  const sheet = document.createElement("canvas");
  let image, pixels, W, H, ink;

  // Choose the colour for the next dots, as a canvas pixel: 0xAABBGGRR.
  const inks = {};
  const pick = (hex) =>
    (ink = inks[hex] = inks[hex] || (
      0xff000000 |
      (parseInt(hex.slice(5, 7), 16) << 16) |
      (parseInt(hex.slice(3, 5), 16) << 8) |
      parseInt(hex.slice(1, 3), 16)
    ) >>> 0);

  function dot(x, y, wide) {
    for (let j = Math.max(0, y); j < y + wide && j < H; j++) {
      for (let i = Math.max(0, x); i < x + wide && i < W; i++) pixels[j * W + i] = ink;
    }
  }

  // ---- planting ----------------------------------------------------------
  let blades = [];
  let leaves = [];
  let flowers = [];
  let size = "";
  let painted = -1; // when the grass last moved
  const OUT = -2; // or this, when there was none left to paint

  // A point on the screen's edge, a distance `d` along it, and the way inwards.
  function edge(d, w, h) {
    const p =
      d < w ? [d, 0]
      : d < w + h ? [w, d - w]
      : d < 2 * w + h ? [2 * w + h - d, h]
      : [0, 2 * (w + h) - d];
    const dx = w / 2 - p[0];
    const dy = h / 2 - p[1];
    const n = Math.hypot(dx, dy);
    return { x: p[0], y: p[1], dx: dx / n, dy: dy / n };
  }

  function plant(w, h) {
    const r = Sky.random(19);
    const around = 2 * (w + h);
    const short = Math.min(w, h);

    // Deeper in the corners and along the bottom, with gaps in between.
    const depth = (p) => {
      const corner =
        Math.pow(Math.abs(p.x / w - 0.5) * 2, 3) *
        Math.pow(Math.abs(p.y / h - 0.5) * 2, 3);
      return (
        0.42 +
        0.95 * corner +
        (p.y >= h ? 0.35 : 0) +
        0.25 * Math.sin(p.x * 0.045 + p.y * 0.06)
      );
    };

    blades = Array.from({ length: Math.round(around * GRASS) }, () => {
      const p = edge(r() * around, w, h);
      return {
        ...p,
        long: short * TALL * depth(p) * (0.45 + 0.85 * r()),
        bend: (r() - 0.5) * 0.9,
        shade: Math.floor(r() * 3),
        phase: r() * 6.3,
      };
    }).sort((a, b) => a.shade - b.shade);

    // Clumps of leaves in the four corners and halfway up both sides.
    leaves = [];
    for (const [cx, cy, spread] of [
      [0, 0, 1],
      [w, 0, 1.1],
      [w, h, 1],
      [0, h, 0.8],
      [w, h * 0.55, 0.6],
      [0, h * 0.45, 0.6],
    ]) {
      for (let i = 0; i < 90 * spread; i++) {
        const a = r() * 6.3;
        const d = Math.pow(r(), 0.7) * short * 0.17 * spread;
        leaves.push({
          x: cx + Math.cos(a) * d * 1.25,
          y: cy + Math.sin(a) * d,
          dx: Math.cos(a),
          dy: Math.sin(a),
          long: 4 + r() * 6,
          shade: Math.floor(r() * 3),
          phase: r() * 6.3,
        });
      }
    }
    leaves.sort((a, b) => a.shade - b.shade);

    const count = Math.round(Sky.clamp((FLOWERS * around) / 1300, 5, FLOWERS * 1.6));
    flowers = Array.from({ length: count }, (_, i) => {
      const p = edge(((i + 0.2 + 0.6 * r()) / count) * around, w, h);
      return {
        ...p,
        long: short * TALL * depth(p) * (0.8 + 0.45 * r()),
        bend: (r() - 0.5) * 0.7,
        color: PETALS[i % PETALS.length],
        shade: DARKER[i % PETALS.length],
        kind: Math.floor(r() * 3),
        phase: r() * 6.3,
      };
    });
  }

  // ---- drawing -----------------------------------------------------------
  // Walks from the root to the tip, bending as it goes, and returns the tip.
  function blade(b, wind, away, thick) {
    let x = 0;
    let y = 0;
    const n = Math.round(b.long);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const side = (b.bend * t * t * n) / 2 + wind * t * t;
      x = Math.round(b.x - b.dx * away + b.dx * i - b.dy * side);
      y = Math.round(b.y - b.dy * away + b.dy * i + b.dx * side);
      const wide = thick && t < 0.6 ? 2 : 1;
      dot(x, y, wide);
    }
    return [x, y];
  }

  // p = petal, q = shaded petal, c = middle.
  const FLOWER_SHAPES = [
    [".pp.pp.", "pppqppp", "ppqcqpp", ".qcccq.", "ppqcqpp", "qppqppq", ".qp.qq."], // daisy
    [".p.p.", "ppqpp", ".qcq.", "ppqpp", ".q.q."], // small daisy
    ["p.p.p", "ppppp", "pqppq", "qpqpq", ".qqq."], // tulip
  ];

  Sky.addLayer({
    name: "meadow",
    scene: "field",
    z: 35, // over the stars, but behind the planets so grass does not chop them up
    draw(g, view, time) {
      // How far we have risen out of it. At 1 all of it is outside the window.
      const risen = Math.min(1, Math.max(view.focus, view.chart) * 1.6);
      if (risen === 1 && painted === OUT) return;
      if (size !== view.w + "x" + view.h) {
        size = view.w + "x" + view.h;
        W = sheet.width = view.w;
        H = sheet.height = view.h;
        image = new ImageData(W, H);
        pixels = new Uint32Array(image.data.buffer);
        painted = -1;
        plant(W, H);
        Sky.grass = sheet; // bird.js flies behind it
      }
      // Sway ten times a second, like hand-drawn frames.
      const step = Math.floor(time.now / 100);
      if (risen > 0 || step !== painted) paint(view, time, risen);
      painted = risen === 1 ? OUT : risen > 0 ? -1 : step;
      g.drawImage(sheet, 0, 0);
    },
  });

  function paint(view, time, risen) {
    pixels.fill(0);

    // Rising out of the grass: everything slides back past the edge it grows from.
    const away = Sky.ease(risen) * Math.min(view.w, view.h) * 0.45;
    const beat = time.reduced ? 0 : time.now / 1000;
    const breeze = (b) =>
      SWAY * (
        Math.sin(beat * 0.7 + b.phase * 0.35 + b.x * 0.012) +
        0.4 * Math.sin(beat * 1.7 + b.phase)
      );

    // Leaves and blades, the furthest and lightest shade first.
    let at = 0;
    for (let shade = 0; shade < 3; shade++) {
      pick(SHADES[shade]);
      for (; at < leaves.length && leaves[at].shade === shade; at++) {
        const l = leaves[at];
        const cx = view.w / 2 - l.x;
        const cy = view.h / 2 - l.y;
        const n = Math.hypot(cx, cy);
        const x = l.x - (cx / n) * away + breeze(l) * 0.4;
        const y = l.y - (cy / n) * away;
        for (let i = 0; i < l.long; i++) {
          const fat = Math.round(Math.sin(((i + 1) / (l.long + 1)) * Math.PI) * 2);
          dot(
            Math.round(x + l.dx * i) - (fat >> 1),
            Math.round(y + l.dy * i) - (fat >> 1),
            fat + 1
          );
        }
      }
      for (const b of blades) {
        if (b.shade === shade) blade(b, breeze(b), away, b.long > 14);
      }
    }

    for (const f of flowers) {
      pick(SHADES[2]);
      const [x, y] = blade(f, breeze(f), away, false);
      const shape = FLOWER_SHAPES[f.kind];
      const half = shape.length >> 1;

      shape.forEach((row, j) =>
        [...row].forEach((ch, i) => {
          if (ch === ".") return;
          pick(ch === "c" ? MIDDLES : ch === "q" ? f.shade : f.color);
          dot(x + i - half, y + j - half, 1);
        })
      );
    }

    sheet.getContext("2d").putImageData(image, 0, 0);
  }
})();
