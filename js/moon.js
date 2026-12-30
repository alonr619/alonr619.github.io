// Paints the Moon, from its small self on the home view up to the big one you read
// about. js/planets.js says where it is, how big, and where the light comes from.
//
// Its surface is a real map (data/moon.js), turned into a few flat colours and
// dithered. The same painting is used at every size, so it can grow without a jump, and
// from every side, so you can fly around it (js/orbit.js).
//
// Up close, the lit side is turned down behind the words, so they are easy to read at
// every phase. It stays well above the dark side, so the phase shows there too.
(function () {
  // ---- things worth tuning -----------------------------------------------
  // Dark to bright. Behind the words nothing gets brighter than the sixth (#505785),
  // on which gold words still have a contrast of 5 to 1.
  const TONES = [
    "#0c1129", "#161b39", "#21274b", "#2e355e", "#3e4671", "#505785",
    "#6b73a2", "#8b93bf", "#adb5d9", "#d0d6ee", "#f1f3fc",
  ];
  const BEHIND_WORDS = [0.37, 0.5]; // how bright sunny ground is there, from 0 to 1
  const AROUND_WORDS = 0.3; // how far from them it is at full brightness, in radiuses
  const DITHER = 0.85; // how much neighbouring colours are mixed up close. 0 = flat patches
  const HALO = { size: 0.3, color: "#8e9df0", steps: [0, 0.07, 0.13, 0.2, 0.28] };

  // ---- the map, and smaller copies of it for when the Moon is small --------
  // Each copy is the six sides of a box around the Moon, `size` by `size`, one under the
  // other: east, west, north, south, near and far.
  const maps = []; // [{ size, data }], biggest first
  function shrink({ size, data }) {
    const half = size >> 1;
    const small = new Float32Array(6 * half * half);
    for (let y = 0; y < 6 * half; y++) {
      for (let x = 0; x < half; x++) {
        const i = 2 * (y * size + x);
        small[y * half + x] = (data[i] + data[i + 1] + data[i + size] + data[i + size + 1]) / 4;
      }
    }
    return { size: half, data: small };
  }

  Sky.loadMoon = (done) => {
    const img = new Image();
    img.onload = () => {
      const size = img.width / 3; // three sides next to each other, in two rows
      const c = document.createElement("canvas");
      [c.width, c.height] = [size, size * 6];
      const g = c.getContext("2d", { willReadFrequently: true });
      for (let i = 0; i < 6; i++) {
        g.drawImage(img, (i % 3) * size, (i > 2) * size, size, size, 0, i * size, size, size);
      }
      const rgba = g.getImageData(0, 0, size, size * 6).data;
      let map = { size, data: Float32Array.from({ length: rgba.length / 4 }, () => 0) };
      for (let i = 0; i < map.data.length; i++) map.data[i] = rgba[i * 4] / 255;
      for (; map.size > 12; map = shrink(map)) maps.push(map);
      done();
    };
    img.src = window.MOON_MAP;
  };

  // ---- painting ----------------------------------------------------------
  // Canvas pixels are single numbers, 0xAABBGGRR.
  const ink = (hex, alpha = 1) =>
    ((Math.round(alpha * 255) << 24) |
      (parseInt(hex.slice(5, 7), 16) << 16) |
      (parseInt(hex.slice(3, 5), 16) << 8) |
      parseInt(hex.slice(1, 3), 16)) >>> 0;
  const tones = TONES.map((hex) => ink(hex));
  const halo = HALO.steps.map((alpha) => (alpha ? ink(HALO.color, alpha) : 0));
  const edge = ink(Sky.palette.ink);
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16);

  // Paints into `pixels`, `wide` by `high`, with the middle of the Moon at x, y.
  //   look = { radius, outline, near (0 = home view, 1 = close up),
  //            light (where the Sun is: right, up, towards us),
  //            ground (right, up and towards us as directions on the Moon: 9 numbers),
  //            earth (how full the Earth is as seen from the Moon, from 0 to 2),
  //            quiet (where the words are, as [left, top, right, bottom] in radiuses) }
  Sky.paintMoon = (pixels, wide, high, x, y, look) => {
    const { radius: R, near } = look;
    const [lx, ly, lz] = look.light;
    const [r0, r1, r2, u0, u1, u2, t0, t1, t2] = look.ground;
    // The night side glows faintly in light from the Earth. The far side never sees it.
    const earthshine = 0.06 + 0.07 * look.earth;
    const { size, data } = maps.findLast((m) => m.size >= R * 1.6) || maps[0];
    const dither = DITHER * Sky.clamp((R - 9) / 20, 0, 1);
    const reach = near > 0 ? R * (1 + HALO.size) : R + 1;

    const x0 = Math.max(0, Math.ceil(x - reach));
    const x1 = Math.min(wide - 1, Math.floor(x + reach));
    const y0 = Math.max(0, Math.ceil(y - reach));
    const y1 = Math.min(high - 1, Math.floor(y + reach));
    for (let py = y0; py <= y1; py++) {
      const b = (y - py) / R;
      for (let px = x0; px <= x1; px++) {
        const a = (px - x) / R;
        const d = a * a + b * b;
        const dot = BAYER[((py & 3) << 2) | (px & 3)];
        const i = py * wide + px;

        if (d > 1) {
          if (near > 0) {
            // Moonlight on the sky, strongest beside the lit edge.
            const far = Math.sqrt(d);
            const side = Math.max(0, (a * lx + b * ly) / far + lz * 0.6 + 0.25);
            const fade = Math.max(0, 1 - (far - 1) / HALO.size);
            const glow = fade * fade * Math.min(1, side) * near * (halo.length - 1);
            pixels[i] = halo[Math.min(halo.length - 1, Math.floor(glow + dot))];
          } else if (look.outline && d < (1 + 1 / R) ** 2) {
            pixels[i] = edge;
          }
          continue;
        }

        // Which way this is from the middle of the Moon: east, north, towards the Earth.
        const z = Math.sqrt(1 - d);
        const east = a * r0 + b * u0 + z * t0;
        const north = a * r1 + b * u1 + z * t1;
        const front = a * r2 + b * u2 + z * t2;

        // Which side of the box that is on, and where.
        const m0 = Math.abs(east), m1 = Math.abs(north), m2 = Math.abs(front);
        let side, u, v;
        if (m0 >= m1 && m0 >= m2) {
          side = east < 0 ? 1 : 0;
          u = north / m0;
          v = front / m0;
        } else if (m1 >= m2) {
          side = north < 0 ? 3 : 2;
          u = east / m1;
          v = front / m1;
        } else {
          side = front < 0 ? 5 : 4;
          u = east / m2;
          v = north / m2;
        }

        // How bright the ground is there: blend the four nearest points of the map.
        u = Math.min(size - 1, Math.max(0, ((u + 1) / 2) * size - 0.5));
        v = Math.min(size - 1, Math.max(0, ((v + 1) / 2) * size - 0.5));
        const iu = Math.min(size - 2, u | 0), iv = Math.min(size - 2, v | 0);
        u -= iu;
        v -= iv;
        const k = (side * size + iv) * size + iu;
        const ground =
          (data[k] * (1 - u) + data[k + 1] * u) * (1 - v) +
          (data[k + size] * (1 - u) + data[k + size + 1] * u) * v;

        const lit = a * lx + b * ly + z * lz;
        let day = (lit + 0.04) / 0.4;
        day = day < 0 ? 0 : day > 1 ? 1 : day;
        day = day * (2 - day);
        let sunny = 0.76 + 0.3 * ground;
        if (near > 0) {
          let far = AROUND_WORDS; // from the nearest words
          for (const [left, top, right, bottom] of look.quiet) {
            const dx = a < left ? left - a : a > right ? a - right : 0;
            const dy = -b < top ? top + b : -b > bottom ? -b - bottom : 0;
            far = Math.min(far, Math.sqrt(dx * dx + dy * dy));
          }
          const limb = 0.78 + 0.22 * Math.sqrt(z); // the edge is darker
          const loud = (0.32 + 0.68 * ground) * limb;
          const hushed = BEHIND_WORDS[0] + (BEHIND_WORDS[1] - BEHIND_WORDS[0]) * ground;
          const close = hushed + (loud - hushed) * (far / AROUND_WORDS);
          sunny += (close - sunny) * near;
        }
        const facing = front > 0 ? 1 : front < -0.3 ? 0.4 : 1 + 2 * front;
        const night = earthshine * facing * (0.3 + 1.5 * ground);
        const tone = (night + (sunny - night) * day) * (tones.length - 1);
        const index = Math.floor(tone + 0.5 + (dot - 0.5) * dither);
        pixels[i] = tones[index < 0 ? 0 : index > tones.length - 1 ? tones.length - 1 : index];
      }
    }
    return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
  };
})();
