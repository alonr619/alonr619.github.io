// The sky behind the stars in the chart scene: real photographs of the whole
// night sky (data/sky-photo.js), cut down to a few colours and dithered into
// pixels, inside a circle. (The field scene has js/background.js instead.)
//
// Photo credit: ESO/S. Brunier.
(function () {
  // ---- things worth tuning -----------------------------------------------
  const OUTSIDE = "#050815"; // around the circle
  const RIM = ["#2b4073", "#5d6cae", "#b8c3ec"]; // outer ring, inner ring, hour marks
  const DITHER = 20; // how strongly neighbouring colours are mixed. 0 = flat patches
  const ZOOMED = 0.72; // brightness when zoomed in, so the text stays readable

  const { palette, image: source } = window.SKY_PHOTO;

  // The photo is laid out along the Milky Way, so these say where it goes.
  const GALAXY_NORTH = Sky.vec(192.86, 27.13);
  const GALAXY_CENTRE = Sky.vec(266.405, -28.936);
  const GALAXY_EAST = Sky.cross(GALAXY_NORTH, GALAXY_CENTRE);

  // ---- colours -----------------------------------------------------------
  // Turns "#rrggbb" into a canvas pixel: a single number, 0xAABBGGRR.
  const abgr = (hex) =>
    (0xff000000 |
      (parseInt(hex.slice(5, 7), 16) << 16) |
      (parseInt(hex.slice(3, 5), 16) << 8) |
      parseInt(hex.slice(1, 3), 16)) >>> 0;

  // For every possible colour (in 32 steps of red, green and blue), the nearest
  // one in the palette.
  const nearest = new Uint32Array(32768);
  function matchColors() {
    const rgb = palette.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
    const inks = palette.map(abgr);
    for (let i = 0; i < 32768; i++) {
      const r = ((i >> 10) & 31) * 8.226;
      const g = ((i >> 5) & 31) * 8.226;
      const b = (i & 31) * 8.226;
      let best = 0, bestD = 1e9;
      rgb.forEach((c, k) => {
        const d = (c[0] - r) ** 2 * 1.2 + (c[1] - g) ** 2 * 1.6 + (c[2] - b) ** 2;
        if (d < bestD) {
          best = k;
          bestD = d;
        }
      });
      nearest[i] = inks[best];
    }
  }

  // ---- wrapping the photo onto a box -------------------------------------
  // The photo is stored on the six sides of a box around us, which is quicker to
  // look things up in than the flat picture. The small one is for zoomed out.
  function makeBox(side, photo) {
    const row = side + 1;
    const data = new Float32Array(6 * row * row * 3);
    let o = 0;
    for (let face = 0; face < 6; face++) {
      for (let j = 0; j <= side; j++) {
        for (let i = 0; i <= side; i++) {
          // The direction of this point, and where that is in the photo.
          const a = (i / side) * 2 - 1;
          const b = (j / side) * 2 - 1;
          const s = face & 1 ? -1 : 1;
          const v = Sky.unit(face < 2 ? [s, a, b] : face < 4 ? [a, s, b] : [a, b, s]);
          const lon = Math.atan2(Sky.dot(v, GALAXY_EAST), Sky.dot(v, GALAXY_CENTRE)) / Math.PI;
          const lat = Math.asin(Sky.clamp(Sky.dot(v, GALAXY_NORTH), -1, 1)) / Math.PI;
          const x = Math.floor((0.5 - lon / 2) * photo.width) % photo.width;
          const y = Math.min(photo.height - 1, Math.floor((0.5 - lat) * photo.height));
          const p = (y * photo.width + x) * 4;
          data[o++] = photo.data[p];
          data[o++] = photo.data[p + 1];
          data[o++] = photo.data[p + 2];
        }
      }
    }
    return { side, row, data };
  }

  let small = null;
  let large = null;
  function load() {
    const img = new Image();
    img.onload = () => {
      const read = (w, h) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(img, 0, 0, w, h);
        return g.getImageData(0, 0, w, h);
      };
      small = makeBox(120, read(480, 240));
      large = makeBox(340, read(img.width, img.height));
      before = null;
    };
    img.src = source;
  }

  // ---- painting ----------------------------------------------------------
  // How much brighter or darker to make each pixel of a 4x4 block.
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
    (n) => (n / 15 - 0.5) * DITHER
  );

  const sheet = document.createElement("canvas");
  let image, pixels, W = 0, H = 0;

  // Paint rows y0 to y1. `block` is 1 for full detail, or 2 while the view is moving
  // quickly, when each lookup covers 2x2 pixels.
  function paint(view, y0, y1, block) {
    const box = view.scale > 200 ? large : small;
    const { side, row, data } = box;
    const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = view.R;
    const k = 1 / (2 * view.scale);
    const keep = Sky.lerp(1, ZOOMED, view.focus);
    const outside = abgr(OUTSIDE);

    for (let y = y0; y < y1; y += block) {
      const b = (view.cy - y) * k;
      for (let x = 0; x < W; x += block) {
        const a = (x - view.cx) * k;
        const d = a * a + b * b;
        let ink = outside;
        if (d < 1) {
          // The direction behind this pixel: view.unproject for the chart, written out.
          const n = 2 * Math.sqrt(1 - d), z = 1 - 2 * d;
          const X = a * n, Y = b * n;
          const v0 = r0 * X + r3 * Y + r6 * z;
          const v1 = r1 * X + r4 * Y + r7 * z;
          const v2 = r2 * X + r5 * Y + r8 * z;

          // Which side of the box that hits, and where on it.
          const m0 = Math.abs(v0), m1 = Math.abs(v1), m2 = Math.abs(v2);
          let face, u, v;
          if (m0 >= m1 && m0 >= m2) {
            face = v0 < 0 ? 1 : 0;
            u = v1 / m0;
            v = v2 / m0;
          } else if (m1 >= m2) {
            face = v1 < 0 ? 3 : 2;
            u = v0 / m1;
            v = v2 / m1;
          } else {
            face = v2 < 0 ? 5 : 4;
            u = v0 / m2;
            v = v1 / m2;
          }

          // Blend the four points around it.
          u = (u + 1) * side * 0.5;
          v = (v + 1) * side * 0.5;
          const iu = Math.min(side - 1, u | 0), iv = Math.min(side - 1, v | 0);
          u -= iu;
          v -= iv;
          const p = ((face * row + iv) * row + iu) * 3;
          const q = p + row * 3;
          const w0 = (1 - u) * (1 - v) * keep, w1 = u * (1 - v) * keep;
          const w2 = (1 - u) * v * keep, w3 = u * v * keep;
          const dots = BAYER[(((y / block) & 3) << 2) | ((x / block) & 3)];
          let r = data[p] * w0 + data[p + 3] * w1 + data[q] * w2 + data[q + 3] * w3 + dots;
          let g = data[p + 1] * w0 + data[p + 4] * w1 + data[q + 1] * w2 + data[q + 4] * w3 + dots;
          let l = data[p + 2] * w0 + data[p + 5] * w1 + data[q + 2] * w2 + data[q + 5] * w3 + dots;
          r = r < 0 ? 0 : r > 255 ? 255 : r;
          g = g < 0 ? 0 : g > 255 ? 255 : g;
          l = l < 0 ? 0 : l > 255 ? 255 : l;

          ink = nearest[((r >> 3) << 10) | ((g >> 3) << 5) | (l >> 3)];
        }
        const i = y * W + x;
        pixels[i] = ink;
        if (block === 2) {
          if (x + 1 < W) pixels[i + 1] = ink;
          if (y + 1 < H) {
            pixels[i + W] = ink;
            if (x + 1 < W) pixels[i + W + 1] = ink;
          }
        }
      }
    }
    sheet.getContext("2d").putImageData(image, 0, 0, 0, y0, W, y1 - y0);
  }

  // ---- the layers --------------------------------------------------------
  // Everything outside the circle, and the ring around it, with a mark for each
  // of the 24 hours of right ascension that turns along with the stars. Drawn
  // after the shooting stars, so they disappear behind it.
  Sky.addLayer({
    name: "rim",
    scene: "chart",
    z: 25,
    draw(g, view) {
      const r = view.scale * 2;
      const { cx, cy, w, h } = view;
      if (r > Math.hypot(w, h)) return;

      g.fillStyle = OUTSIDE;
      for (let y = 0; y < h; y++) {
        const half = Math.sqrt(Math.max(0, r * r - (y - cy) * (y - cy)));
        g.fillRect(0, y, Math.round(cx - half), 1);
        g.fillRect(Math.round(cx + half), y, w, 1);
      }

      const steps = Math.ceil(r * 7);
      for (const [grow, color] of [[1, RIM[1]], [4, RIM[0]]]) {
        g.fillStyle = color;
        for (let i = 0; i < steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          g.fillRect(
            Math.round(cx + Math.cos(a) * (r + grow)),
            Math.round(cy + Math.sin(a) * (r + grow)),
            1, 1
          );
        }
      }

      const roll = Math.atan2(view.R[3], view.R[0]);
      g.fillStyle = RIM[2];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2 - roll;
        const size = i % 6 ? 1 : 2;
        g.fillRect(
          Math.round(cx + Math.cos(a) * (r + 2.5) - size / 2),
          Math.round(cy + Math.sin(a) * (r + 2.5) - size / 2),
          size, size
        );
      }
    },
  });

  const BANDS = 10; // while the sky only turns slowly, repaint a tenth of it per frame
  let band = 0; // which band to repaint next
  let before = null; // where the view was on the last frame
  let moving = false;

  Sky.addLayer({
    name: "photo",
    scene: "chart",
    z: 0,
    init() {
      matchColors();
      load();
    },
    draw(g, view) {
      if (W !== view.w || H !== view.h) {
        W = sheet.width = view.w;
        H = sheet.height = view.h;
        image = new ImageData(W, H);
        pixels = new Uint32Array(image.data.buffer);
        before = null;
      }
      g.fillStyle = OUTSIDE;
      g.fillRect(0, 0, W, H);
      if (!small) return; // the photo is still being unpacked

      // Roughly how many pixels has the picture moved since the last frame?
      const now = [
        ...view.R.map((n) => n * view.scale * 1.5),
        view.scale * 2,
        view.cx,
        view.cy,
        view.focus * 20,
      ];
      const shift = before ? Math.max(...now.map((n, i) => Math.abs(n - before[i]))) : 99;
      const quick = shift > 1.2;

      if (!before) {
        paint(view, 0, H, 1);
      } else if (quick) {
        paint(view, 0, H, 2);
      } else if (moving) {
        paint(view, 0, H, 1); // just stopped: fill in the detail
      } else if (shift > 0) {
        // More bands at once when the sky turns faster, so they never drift apart.
        const count = Math.min(BANDS, Math.ceil((shift * BANDS) / 0.6));
        for (let i = 0; i < count; i++) {
          paint(view, Math.floor((H * band) / BANDS), Math.floor((H * (band + 1)) / BANDS), 1);
          band = (band + 1) % BANDS;
        }
      }
      moving = quick;
      before = now;
      g.drawImage(sheet, 0, 0);
    },
  });
})();
