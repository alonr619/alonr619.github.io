// The faint drawing of what a constellation stands for, behind its stars: the hunter, the
// centaur, the scorpion. It shows while you point at the constellation or are zoomed
// into it. The drawings are in data/drawings.js, which only loads once the site is running.
//
// How it works: a drawing is a flat sheet, pinned to the sky by three of its stars. Every
// pixel on the screen looks up where on that sheet it lands, so the drawing turns, bends and
// grows exactly as the sky does.
(function () {
  // ---- things worth tuning -----------------------------------------------
  const COLOR = [150, 170, 255]; // red, green and blue of the brightest parts
  const HOVERED = 0.42; // how strongly it shows while you point at it, 0 to 1
  const OPEN = 0.2; // and zoomed in, where there are words on top of it
  const SHADES = 7; // how many shades it has. Fewer looks more like pixel art
  const DITHER = 0.7; // how much of each step is dithered, as in js/background.js

  // These have no drawing of their own. The ship is in three pieces: the Argo, which
  // astronomers cut up. And the snake is held by the snake bearer.
  const PART_OF = { Pup: "Car", Vel: "Car", Ser: "Oph" };

  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
    (n) => 0.5 + ((n + 0.5) / 16 - 0.5) * DITHER
  );

  // ---- loading -----------------------------------------------------------
  const drawings = {}; // id -> { pin, sizes }, or null while it loads or if there is none

  // The light of a drawing as plain numbers, in its full size, half of that, and so on, so
  // that a small one does not flicker as the sky turns.
  function read(img) {
    const sizes = [];
    let [w, h] = [img.naturalWidth, img.naturalHeight];
    let from = img;
    while (Math.min(w, h) >= 8) {
      const c = document.createElement("canvas");
      [c.width, c.height] = [w, h];
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(from, 0, 0, w, h);
      const rgba = g.getImageData(0, 0, w, h).data;
      sizes.push({ w, h, light: Float32Array.from({ length: w * h }, (_, i) => rgba[i * 4] / 255) });
      from = c;
      [w, h] = [w >> 1, h >> 1];
    }
    return sizes;
  }

  function drawingOf(con) {
    const id = PART_OF[con.id] || con.id;
    const it = window.SKY_DRAWINGS && window.SKY_DRAWINGS[id];
    if (!it) return null;
    if (!(id in drawings)) {
      drawings[id] = null;
      const img = new Image();
      img.src = it.image;
      img.decode().then(() => (drawings[id] = { pin: it.pin, sizes: read(img) }), () => {});
    }
    return drawings[id];
  }

  // ---- drawing -----------------------------------------------------------
  const spot = { x: 0, y: 0 };

  // The part of the screen a drawing is on, from points all over it.
  function boundsOf({ pin }, view, spread) {
    const [a, b, c, d, e, f, g, h, i] = pin;
    // The pin turned around: from the sheet to the sky.
    const back = [
      e * i - f * h, c * h - b * i, b * f - c * e,
      f * g - d * i, a * i - c * g, c * d - a * f,
      d * h - e * g, b * g - a * h, a * e - b * d,
    ];
    const sign = Math.sign(a * back[0] + b * back[3] + c * back[6]);
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let v = 0; v <= 1; v += 0.125) {
      for (let u = 0; u <= 1; u += 0.125) {
        const at = [0, 3, 6].map((r) => sign * (back[r] * u + back[r + 1] * v + back[r + 2]));
        // A corner behind us could be anywhere, so then it is the whole screen.
        if (!view.project(Sky.unit(at), spot)) return [0, 0, view.w, view.h];
        x0 = Math.min(x0, spot.x);
        x1 = Math.max(x1, spot.x);
        y0 = Math.min(y0, spot.y);
        y1 = Math.max(y1, spot.y);
      }
    }
    return [
      Sky.clamp(Math.floor(x0 - spread), 0, view.w), Sky.clamp(Math.floor(y0 - spread), 0, view.h),
      Sky.clamp(Math.ceil(x1 + spread), 0, view.w), Sky.clamp(Math.ceil(y1 + spread), 0, view.h),
    ];
  }

  // Paints a drawing onto its own small canvas, which stays the same until the sky moves.
  function paint(it, drawing, con, view) {
    const { R, scale, cx, cy, chart } = view;
    const push = Sky.popOf(con, view); // its stars spread out while you point at it
    const [x0, y0, x1, y1] = boundsOf(drawing, view, push.most);
    const [w, h] = [x1 - x0, y1 - y0];
    it.x = x0;
    it.y = y0;
    it.empty = w <= 0 || h <= 0;
    if (it.empty) return;
    if (it.canvas.width !== w || it.canvas.height !== h) {
      [it.canvas.width, it.canvas.height] = [w, h];
      it.image = it.g.createImageData(w, h);
      it.pixels = new Uint32Array(it.image.data.buffer);
    }

    // The size that has about one pixel for each one on the screen.
    let level = 0;
    const { sizes } = drawing;
    const wide = Math.max(w, h);
    while (level < sizes.length - 1 && Math.max(sizes[level].w, sizes[level].h) > wide * 1.6) level++;
    const { w: sw, h: sh, light } = sizes[level];

    // From the camera's axes straight to the sheet.
    const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = Sky.mul(
      drawing.pin,
      [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]
    );
    const k = 1 / (2 * scale);
    const columns = Float64Array.from({ length: w }, (_, x) => (push.back(x + x0, 0) - cx) * k);

    const ink = COLOR[0] | (COLOR[1] << 8) | (COLOR[2] << 16);
    const inks = Uint32Array.from({ length: SHADES + 2 }, (_, i) =>
      i ? ink | (Math.min(255, (i / SHADES) * 255) << 24) : 0
    );
    const { pixels } = it;
    pixels.fill(0);
    for (let y = 0, p = 0; y < h; y++) {
      const b0 = (cy - push.back(y + y0, 1)) * k;
      const row = ((y + y0) & 3) * 4; // of BAYER
      for (let x = 0; x < w; x++, p++) {
        // The direction behind this pixel, as in js/background.js.
        let a = columns[x];
        let b = b0;
        const d = a * a + b * b;
        let z = (1 - d) / 2;
        if (chart) {
          const near = Sky.unstretch(d, chart);
          const n = 2 * (chart === 1 ? Math.sqrt(near) : near ** (1 - chart / 2));
          a *= n;
          b *= n;
          z = 2 * near - 1;
        }
        const deep = m6 * a + m7 * b + m8 * z;
        if (deep <= 0) continue;
        let u = ((m0 * a + m1 * b + m2 * z) / deep) * sw - 0.5;
        let v = ((m3 * a + m4 * b + m5 * z) / deep) * sh - 0.5;
        if (!(u >= 0 && v >= 0 && u < sw - 1 && v < sh - 1)) continue;

        // Blend the four points around it.
        const iu = u | 0;
        const iv = v | 0;
        u -= iu;
        v -= iv;
        const o = iv * sw + iu;
        const q = o + sw;
        const lit =
          (light[o] * (1 - u) + light[o + 1] * u) * (1 - v) +
          (light[q] * (1 - u) + light[q + 1] * u) * v;
        pixels[p] = inks[(lit * SHADES + BAYER[row + ((x + x0) & 3)]) | 0];
      }
    }
    it.g.putImageData(it.image, 0, 0);
  }

  // ---- the layer ---------------------------------------------------------
  const showing = new Map(); // constellation -> its canvas, and the view it was painted for

  Sky.addLayer({
    name: "drawings",
    z: 10,
    draw(g, view) {
      for (const con of Object.values(Sky.constellations)) {
        if (!con.pop) {
          showing.delete(con);
          continue;
        }
        const drawing = drawingOf(con);
        if (!drawing) continue;
        let it = showing.get(con);
        if (!it) {
          const canvas = document.createElement("canvas");
          it = { canvas, g: canvas.getContext("2d"), since: 0, before: null };
          showing.set(con, it);
        }

        // Paint it again once the sky has moved by a good part of a pixel.
        const now = [...view.R.map((n) => n * view.scale), view.scale, view.cx, view.cy];
        now.push(view.w, view.h, view.chart * 999, Sky.popOf(con, view).much * 99);
        if (!it.before || now.some((n, i) => Math.abs(n - it.before[i]) > 0.3)) {
          paint(it, drawing, con, view);
          it.before = now;
        }
        if (it.empty) continue;

        const strength = Sky.lerp(HOVERED, OPEN, view.section ? view.focus : 0);
        g.globalAlpha = strength * Sky.ease(con.pop);
        g.drawImage(it.canvas, it.x, it.y);
        g.globalAlpha = 1;
      }
    },
  });
})();
