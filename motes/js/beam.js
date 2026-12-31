// The room you arrive in: an attic, a skylight, and the sunbeam with all its dust. It draws
// everything but the marbles with the worlds in them, which are in js/main.js, and says where
// in the light those float.
//
// The picture is one number for each pixel, from dark to light, that goes through one row of
// colours at the end. What the room is made of (`room`) and how well each spot catches the
// light (`takes`) are worked out once. The light itself changes all the time.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, ramp, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const COLOURS = [
    "#070914", "#0b0e20", "#12142c", "#1c1a38", "#2a2142", "#3d2a48", "#55354a", "#704348",
    "#8f5647", "#b07049", "#cd8f54", "#e5b26c", "#f5d391", "#fdebbf", "#fffae6",
  ];
  const DUST = 0.0058; // specks for each art pixel
  const CLOUD = 47; // seconds between clouds in front of the sun
  const STIR = 9; // art pixels around the pointer in which the air moves with it

  MOTES.beam = (canvas, { w, h, reduced }) => {
    const pic = screen(canvas);
    const tone = ramp(COLOURS);
    const upright = h > w;
    const r = random(20);

    // ---- where the light goes --------------------------------------------
    // It comes in at the top right and falls to the lower left. `along` is how far a spot is
    // from the window, and `across` how far it is from the middle of the beam.
    const slope = upright ? [-0.4, 0.917] : [-0.79, 0.613];
    const half = upright ? w * 0.46 : Math.min(w * 0.21, h * 0.33);
    const window_ = upright ? [w * 0.74, h * 0.1] : [w * 0.5 + h * 0.62, h * 0.16];
    const along = (x, y) => (x - window_[0]) * slope[0] + (y - window_[1]) * slope[1];
    const across = (x, y) => (x - window_[0]) * slope[1] - (y - window_[1]) * slope[0];
    const at = (l, s) => [
      window_[0] + slope[0] * l + slope[1] * s,
      window_[1] + slope[1] * l - slope[0] * s,
    ];
    const ground = Math.round(h * (upright ? 0.86 : 0.8)); // where the wall meets the floor
    const PANES = 3;
    const pane = (s) => {
      const p = ((s / half + 1) / 2) * PANES;
      if (p <= 0 || p >= PANES) return 0;
      return Math.min(p % 1, 1 - (p % 1)); // 0 at the bars, a half in the middle of a pane
    };

    // ---- the room ----------------------------------------------------------
    const room = new Float32Array(w * h);
    const takes = new Float32Array(w * h);
    const beam = new Float32Array(w * h);
    const sway = new Float32Array(w * h); // which leaves outside a ray comes past
    const eye = [w * 0.46, h * (upright ? 0.62 : 0.42)]; // where the floorboards run to
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const [l, s] = [along(x, y), across(x, y)];
        const near = Math.exp(-Math.abs(l) / (h * 0.9)) * Math.exp(-Math.max(0, Math.abs(s) - half) / (h * 0.28));
        const grain = noise(x * 0.31, y * 0.045, 3) * 0.02;
        sway[i] = s / half;
        if (l < 0) {
          // The roof, which leans like the window in it.
          const board = (((-l + 200) % 15) + 15) % 15;
          room[i] = 0.07 + near * 0.13 + noise(s * 0.05, l * 0.4, 9) * 0.02 - (board < 1 ? 0.06 : board < 2 ? -0.025 : 0);
          const rafter = (((s + half * 3) % (half * 0.98)) + half) % (half * 0.98);
          if (Math.abs(s) > half + 5 && rafter < 7) room[i] = rafter < 1 ? 0.16 * near + 0.05 : 0.035;
        } else if (y < ground) {
          const wide = 23;
          const board = x % wide;
          const own = noise(Math.floor(x / wide) * 3.7, 1.5) * 0.03;
          room[i] = 0.085 + near * 0.12 + own + grain - (board < 1 ? 0.05 : board < 2 ? -0.02 : 0);
          if (y > ground - 6) room[i] += y === ground - 6 ? 0.06 : y === ground - 1 ? -0.06 : 0.015;
        } else {
          const u = (x - eye[0]) / (y - eye[1]) * 7 + 50;
          const board = Math.floor(u);
          const seam = (u % 1) * (y - eye[1]) / 7;
          const deep = (y - ground) / (h - ground);
          const cut = Math.abs(((deep * 2.2 + board * 0.37) % 1) - 0.5) < 0.012 / (0.3 + deep);
          room[i] = 0.1 + near * 0.16 + noise(board * 5.1, 2.5) * 0.035 + noise(u * 5, y * 0.03 + board) * 0.03;
          if (seam < 1 || cut) room[i] -= 0.06;
          room[i] *= 1 - deep * 0.25;
        }
        // The corners fall away into the dark.
        const [cx, cy] = [(x / w - 0.5) * 2, (y / h - 0.5) * 2];
        room[i] *= 1 - 0.5 * smooth(0.55, 1.5, cx * cx + cy * cy);
        takes[i] = 1;
      }
    }

    // ---- the light in the air, on the floor, and in the window -------------
    // On the floor it makes a patch with the bars of the window in it.
    const reach = (ground + (h - ground) * 0.42 - window_[1]) / slope[1];
    const patch = { from: ground + (h - ground) * 0.12, to: ground + (h - ground) * 0.8 };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const [l, s] = [along(x, y), across(x, y)];
        const blur = 0.02 + clamp(l / reach) * 0.1;
        const edge = pane(s);
        if (l < 0) {
          const deep = -l;
          const inFrame = Math.abs(s) < half + 4 && deep < 30;
          if (inFrame) {
            const bar = edge * ((2 * half) / PANES) < 2 || deep < 3 || deep > 27 || Math.abs(deep - 15) < 1.2;
            beam[i] = bar ? 0 : 1;
            takes[i] = bar ? 0 : 1.05;
            room[i] = bar ? (deep < 1.2 || (deep > 14 && deep < 15) ? 0.62 : 0.12) : 0.02;
          }
          continue;
        }
        const soft = smooth(0, blur, edge);
        const fall = 1 - 0.42 * clamp(l / reach);
        let v = soft * fall * lerp(0.56, 0.34, clamp(l / reach));
        if (y >= ground) {
          // The patch is cut off in front and behind, and leans the way the boards do.
          const d = (y - patch.from) / (patch.to - patch.from);
          const lean = across(x + (y - (patch.from + patch.to) / 2) * (upright ? 0.5 : 1.15), (patch.from + patch.to) / 2);
          const p = pane(lean);
          const sharp = smooth(0.012, 0.06, p) * smooth(0, 0.09, d) * smooth(1, 0.9, d) * (Math.abs(d - 0.5) < 0.035 ? 0.35 : 1);
          v = Math.max(v * (d < 0.5 ? 1 - Math.max(0, d) : smooth(1.25, 0.5, d) * 0.5), sharp * 0.72);
        } else {
          v *= 1 - 0.25 * smooth(ground - 30, ground, y);
        }
        beam[i] = v;
      }
    }

    // ---- things in the room ------------------------------------------------
    // Everything here stands in front of the light: it hides it, and has a thin lit edge.
    const put = (x, y, value, lit = 0) => {
      x = Math.round(x);
      y = Math.round(y);
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      room[y * w + x] = value;
      takes[y * w + x] = lit;
    };
    const line = (x0, y0, x1, y1, thick, value, lit) => {
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
      const [nx, ny] = [-(y1 - y0) / n, (x1 - x0) / n];
      for (let i = 0; i <= n * 2; i++) {
        const [x, y] = [lerp(x0, x1, i / n / 2), lerp(y0, y1, i / n / 2)];
        const t = typeof thick === "number" ? thick : lerp(thick[0], thick[1], i / n / 2);
        for (let k = -t / 2; k <= t / 2; k += 0.5) {
          const rim = Math.abs(k) > t / 2 - 1 && ny * k < 0;
          put(x + nx * k, y + ny * k, rim ? lit : value, 0);
        }
      }
    };
    const shadow = (x, y, wide, tall) => {
      for (let j = -tall; j <= tall; j++) {
        for (let i = -wide; i <= wide; i++) {
          if ((i / wide) ** 2 + (j / tall) ** 2 > 1) continue;
          const at_ = Math.round(y + j) * w + Math.round(x + i);
          room[at_] *= 0.55;
          takes[at_] *= 0.35;
        }
      }
    };

    // A telescope that looks out of the window, in the dark on the right.
    const scope = upright ? { x: w * 0.83, y: h * 0.965, big: 0.8 } : { x: w * 0.5 + h * 0.56, y: h * 0.945, big: h / 300 };
    {
      const { x, y, big } = scope;
      const top = y - 62 * big;
      shadow(x, y - 1, 30 * big, 4);
      line(x + 1, top, x - 23 * big, y, 2.5, 0.05, 0.24);
      line(x + 1, top, x + 22 * big, y - 3, 2.5, 0.04, 0.13);
      line(x + 1, top, x + 4 * big, y - 8, 2.5, 0.04, 0.12);
      line(x - 11 * big, y - 28 * big, x + 12 * big, y - 30 * big, 1.5, 0.06, 0.16);
      const [ux, uy] = upright ? [0.28, -0.96] : [0.42, -0.907];
      const on = (k) => [x + ux * k * big, top - 3 + uy * k * big];
      line(...on(-30), ...on(-20), 4 * big, 0.08, 0.3);
      line(...on(-21), ...on(8), 7 * big, 0.07, 0.36);
      line(...on(6), ...on(40), 9.5 * big, 0.09, 0.42);
      line(...on(5), ...on(8), 11 * big, 0.16, 0.6);
      line(...on(39), ...on(43), 12 * big, 0.17, 0.62);
    }
    // A pile of books with a cup on it, on the left.
    const pile = upright ? { x: w * 0.6, y: h * 0.925 } : { x: w * 0.5 - h * 0.6, y: h * 0.9 };
    {
      let y = Math.round(pile.y);
      shadow(pile.x + 2, y, 24, 3);
      const books = [[38, 7, 0, 0.13], [33, 5, 2, 0.2], [35, 8, -1, 0.1], [27, 5, 1, 0.24], [29, 6, -2, 0.15]];
      for (const [wide, tall, dx, v] of books) {
        for (let j = 0; j < tall; j++) {
          for (let i = 0; i < wide; i++) {
            const x = pile.x - wide / 2 + dx + i;
            const pages = i > wide - 4 && j > 0 && j < tall - 1;
            const band = i === 5 || i === wide - 9;
            put(x, y - j, j === tall - 1 ? v + 0.2 : pages ? 0.34 : j === 0 ? v * 0.4 : band ? v + 0.13 : v, 0.12);
          }
        }
        y -= tall;
      }
      for (let j = 0; j < 9; j++) {
        for (let i = 0; i < 10; i++) put(pile.x - 6 + i, y - j, i > 7 ? 0.5 : i < 2 ? 0.14 : j === 8 ? 0.42 : 0.26, 0.15);
      }
      for (const [i, j] of [[-1, 2], [-2, 3], [-2, 4], [-2, 5], [-1, 6]]) put(pile.x - 6 + i, y - j, 0.3, 0.1);
      pile.top = y - 9;
    }
    // The cat has found the warm patch and sleeps in it, rolled up. It is made of a few round
    // shapes, lit from the window, with stripes.
    const cat = { big: (h / 300) * (upright ? 0.62 : 1), y: Math.round(lerp(patch.from, patch.to, 0.7)) };
    cat.x = Math.round(upright ? w * 0.23 : at(reach, 0)[0] - 30 * cat.big);
    const fur = [];
    {
      const b = cat.big;
      const ovals = [ // middle, size, how far it leans over the others
        { x: 0, y: -13, rx: 25, ry: 13, z: 0, name: "back" },
        { x: 13, y: -10, rx: 14, ry: 10.5, z: 6, name: "hip" },
        { x: -17, y: -9.5, rx: 10.5, ry: 8.2, z: 9, name: "head" },
      ];
      const ears = [[-25, -14, -27.5, -23.5, -19, -17.4], [-15.5, -17.2, -11, -24.5, -8.5, -14.5]];
      const side = (ax, ay, bx, by, x, y) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
      const inEar = (x, y) => ears.findIndex(([ax, ay, bx, by, cx, cy]) => {
        const [k, l, m] = [side(ax, ay, bx, by, x, y), side(bx, by, cx, cy, x, y), side(cx, cy, ax, ay, x, y)];
        return (k >= 0 && l >= 0 && m >= 0) || (k <= 0 && l <= 0 && m <= 0);
      });
      const look = (px, py) => {
        const [x, y] = [px / b, py / b];
        let top = null;
        for (const o of ovals) {
          const [dx, dy] = [(x - o.x) / o.rx, (y - o.y) / o.ry];
          const inside = 1 - dx * dx - dy * dy;
          if (inside > 0 && (!top || o.z + Math.sqrt(inside) * 9 > top.high)) {
            top = { o, dx, dy, high: o.z + Math.sqrt(inside) * 9, up: Math.sqrt(inside) };
          }
        }
        // The tail comes round the front and ends under the chin.
        const bend = -2.6 - 1.7 * Math.sin(((x + 20) / 44) * Math.PI);
        const tail = x > -20 && x < 25 && Math.abs(y - bend) < 2.7 - Math.max(0, -12 - x) * 0.16;
        const ear = inEar(x, y);
        if (!top && !tail && ear < 0) return null;
        if (y > 0.5) return null;
        if (tail) return { v: 0.5 - (y - bend) * 0.09 - (Math.abs((((x + 40) % 7) - 3)) < 1.1 ? 0.13 : 0), part: "tail" };
        if (!top || (ear >= 0 && y < -15.5)) return { v: ear === 1 ? 0.46 : 0.38, part: "ear" };
        const light = clamp(top.dx * 0.42 - top.dy * 0.72 + top.up * 0.35, -0.4, 1);
        let v = 0.36 + light * 0.34;
        if (top.o.name === "back") v -= Math.abs((((x * 0.9 + y * 0.35 + 60) % 8) - 4)) < 1.2 && y < -11 ? 0.13 : 0;
        if (top.o.name === "hip") v -= Math.abs((((Math.hypot(x - 15, y + 4)) % 6) - 3)) < 0.9 && y < -6 ? 0.1 : 0;
        if (top.o.name === "head") {
          const [ex, ey] = [x + 17, y + 9.5];
          if (Math.abs(ey - 0.6 + Math.abs(Math.abs(ex + 0.5) - 4.4) * 0.45) < 0.62 && Math.abs(Math.abs(ex + 0.5) - 4.4) < 2.3) v = 0.1; // shut eyes
          else if (Math.abs(ex + 0.5) < 1 && ey > 2 && ey < 3.3) v = 0.16; // nose
          else if (Math.abs(ex + 0.5) < 3.4 && ey > 2.2) v += 0.12;
          else if (ey < -3 && Math.abs(((ex + 21) % 3.4) - 1.7) < 0.6) v -= 0.12;
        }
        return { v, part: top.o.name };
      };
      const [across_, high] = [Math.ceil(30 * b), Math.ceil(27 * b)];
      for (let y = -high; y <= 1; y++) {
        for (let x = -across_; x <= across_; x++) {
          const here = look(x, y);
          if (!here) continue;
          // A dark line where one shape lies in front of another, and under the whole.
          const [left, over] = [look(x - 1, y), look(x, y - 1)];
          const border = (left && left.part !== here.part) || (over && over.part !== here.part);
          const rim = !over || !look(x + 1, y);
          fur.push({ x, y, v: border ? here.v * 0.45 : rim ? Math.min(0.95, here.v + 0.2) : here.v, part: here.part });
        }
      }
    }
    function drawCat(t) {
      const breath = Math.sin(t * 1.35) > 0.25;
      const twitch = t % 17 > 16.6;
      for (const f of fur) {
        const up = breath && (f.part === "back" || (f.part === "hip" && f.y < -12 * cat.big)) ? 1 : 0;
        const ear = twitch && f.part === "ear" ? 1 : 0;
        const [x, y] = [cat.x + f.x + ear, cat.y + f.y - up];
        if (x >= 0 && x < w && y >= 0 && y < h) live[y * w + x] = f.v * (0.4 + 0.92 * sun);
      }
    }
    shadow(cat.x - 2, cat.y, Math.round(31 * cat.big), Math.max(2, Math.round(3 * cat.big)));

    // ---- the dust ----------------------------------------------------------
    // Specks everywhere in the room, that only show where there is light. A few are close to
    // the eye and out of focus.
    const many = Math.round(w * h * DUST);
    const dust = Array.from({ length: many }, () => ({
      x: r() * w,
      y: r() * h,
      z: r() ** 2,
      vx: 0,
      vy: 0,
      turn: r() * TAU,
      quick: 0.5 + r() * 1.6,
    }));
    function drift(d, dt, t, stir) {
      // The air turns in slow circles, and never piles the dust up anywhere.
      const [a, b, c] = [d.x * 0.011 + d.z * 3, d.y * 0.011 - t * 0.02, t * 0.05];
      const here = noise(a, b, c);
      const wind = [(noise(a, b + 0.1, c) - here) * 9, (here - noise(a + 0.1, b, c)) * 9];
      const pull = Math.min(1, dt * 1.2);
      d.vx += (wind[0] * 7 * (1 + d.z) - 0.6 - d.vx) * pull;
      d.vy += (wind[1] * 5 * (1 + d.z) + 0.8 - d.vy) * pull;
      if (stir) {
        const [dx, dy] = [d.x - stir.x, d.y - stir.y];
        const much = Math.exp(-(dx * dx + dy * dy) / (2 * (STIR * 2.4) ** 2));
        if (much > 0.02) {
          // Carried along, and round the sides of where it went.
          d.vx += (stir.vx * 0.5 - dy * 1.1 * stir.fast) * much * dt * 5;
          d.vy += (stir.vy * 0.5 + dx * 1.1 * stir.fast) * much * dt * 5;
        }
      }
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.x < -3) d.x += w + 6;
      if (d.x > w + 3) d.x -= w + 6;
      if (d.y < -3) d.y += h + 6;
      if (d.y > h + 3) d.y -= h + 6;
    }

    // ---- where the marbles float -------------------------------------------
    // In the beam, as far from each other as they can be, and away from the words in the
    // corners. The last place is for the pale blue dot.
    function places(count, big, taken = []) {
      const list = [];
      const rr = random(5);
      const lowest = reach * (upright ? 0.95 : 0.93);
      const fits = [];
      for (let i = 0; i < 6000; i++) {
        const l = lerp(big * (upright ? 1.6 : 1.3), lowest, rr());
        const s = (rr() * 2 - 1) * (half - big * (upright ? 0.7 : 0.95));
        const [x, y] = at(l, s);
        if (x < big + 4 || x > w - big - 4 || y < big + 4 || y > ground - big * 1.7) continue;
        if (taken.some((b) => x > b.left - big && x < b.right + big && y > b.top - big && y < b.bottom + big)) continue;
        fits.push([x, y]);
      }
      if (!fits.length) return list;
      list.push([...fits[0]]);
      while (list.length < count) {
        let best = null;
        let far = -1;
        for (const f of fits) {
          let d = Infinity;
          for (const p of list) d = Math.min(d, Math.hypot(f[0] - p[0], f[1] - p[1]));
          if (d > far) [best, far] = [f, d];
        }
        list.push([...best]);
      }
      // Then let them push each other to an even distance.
      const inside = (x, y) => fits.some((f) => Math.abs(f[0] - x) < 5 && Math.abs(f[1] - y) < 5);
      for (let k = 0; k < 160; k++) {
        for (const p of list) {
          let [fx, fy] = [0, 0];
          for (const q of list) {
            if (p === q) continue;
            const [dx, dy] = [p[0] - q[0], p[1] - q[1]];
            const d = Math.hypot(dx, dy) || 1;
            fx += (dx / d) * (900 / (d * d));
            fy += (dy / d) * (900 / (d * d));
          }
          const [x, y] = [p[0] + clamp(fx, -1, 1), p[1] + clamp(fy, -1, 1)];
          if (inside(x, y)) [p[0], p[1]] = [x, y];
        }
      }
      return list;
    }

    // ---- a frame -----------------------------------------------------------
    const live = new Float32Array(w * h);
    const thick = new Float32Array(((w >> 3) + 2) * ((h >> 3) + 2)); // how dusty the air is
    const leaves = new Float32Array(256);
    let sun = 1;
    let was = null;
    const calm = reduced ? 0.25 : 1;
    for (const d of dust) for (let i = 0; i < 20; i++) drift(d, 0.05, i * 0.05);

    function frame(t, dt, pointer) {
      t *= calm;
      const cloud = smooth(0.2, 0.75, 0.5 + noise(t / CLOUD + 4.85, 0.5) * 1.3);
      sun = 1.06 - 0.42 * cloud;

      // Leaves move somewhere outside, and their shadows run through the rays.
      for (let i = 0; i < 256; i++) {
        const s = i / 32;
        leaves[i] = 1 - 0.3 * smooth(-0.1, 0.5, noise(s * 2.1, t * 0.07, 2) + 0.4 * noise(s * 6, t * 0.16, 8));
      }
      const cols = (w >> 3) + 2;
      for (let y = 0; y < (h >> 3) + 2; y++) {
        for (let x = 0; x < cols; x++) {
          thick[y * cols + x] = 0.94 + 0.34 * noise(x * 0.16 + t * 0.03, y * 0.2 - t * 0.02, t * 0.03);
        }
      }
      for (let y = 0, i = 0; y < h; y++) {
        const [gy, ty] = [y >> 3, (y & 7) / 8];
        for (let x = 0; x < w; x++, i++) {
          let v = room[i];
          const b = beam[i];
          if (b > 0) {
            const g = gy * cols + (x >> 3);
            const tx = (x & 7) / 8;
            const a = thick[g] + (thick[g + 1] - thick[g]) * tx;
            const c = thick[g + cols] + (thick[g + cols + 1] - thick[g + cols]) * tx;
            const leaf = leaves[((sway[i] + 1.5) * 64) & 255];
            v += b * sun * leaf * (a + (c - a) * ty) * takes[i];
          }
          live[i] = v;
        }
      }
      drawCat(t);
      // Steam from the cup.
      for (let k = 0; k < 16; k++) {
        const x = Math.round(pile.x - 1 + Math.sin(k * 0.45 - t * 1.4) * (1 + k * 0.12) + noise(k * 0.2, t * 0.3) * 3);
        const y = Math.round(pile.top - 1 - k);
        if (x > 0 && x < w && y > 0) live[y * w + x] += 0.12 * (1 - k / 16) * (0.6 + sun * 0.4);
      }

      const { data } = pic;
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) data[i] = tone(live[i], x, y);

      // The pointer moves the air.
      let stir = null;
      if (pointer && was) {
        const [vx, vy] = [(pointer.x - was.x) / dt, (pointer.y - was.y) / dt];
        const speed = Math.hypot(vx, vy);
        if (speed > 2) stir = { x: pointer.x, y: pointer.y, vx: clamp(vx, -260, 260), vy: clamp(vy, -260, 260), fast: Math.min(1, speed / 160) };
      }
      was = pointer && { x: pointer.x, y: pointer.y };
      for (const d of dust) {
        drift(d, dt * calm, t, stir);
        const [x, y] = [Math.round(d.x), Math.round(d.y)];
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
        const i = y * w + x;
        const light = y >= ground ? Math.min(beam[i], 0.2) : along(x, y) < 0 ? 0 : beam[i];
        if (light < 0.02) continue;
        const glint = 0.55 + 0.45 * Math.sin(t * d.quick + d.turn);
        const much = light * sun * (0.5 + glint * 1.5) * leaves[((sway[i] + 1.5) * 64) & 255];
        data[i] = tone(live[i] + 0.08 + much, 3, 3);
        if (d.z > 0.55) {
          // Close by, and out of focus: a soft little disc.
          for (const [a, b] of [[1, 0], [0, 1], [1, 1], [-1, 0], [-1, 1], [0, 2], [1, 2], [0, -1], [1, -1], [2, 0], [2, 1]]) {
            const j = i + a + b * w;
            if (j > 0 && j < data.length) data[j] = tone(live[j] + much * 0.32, x + a, y + b);
          }
        } else if (glint > 0.93 && d.z > 0.2) {
          data[i + 1] = tone(live[i] + much * 0.8, 3, 3);
          data[i + w] = data[i + 1];
          data[i + w + 1] = data[i + 1];
        }
      }
    }

    return {
      pic,
      frame,
      places,
      show: pic.show,
      light: (x, y) => {
        const i = Math.round(y) * w + Math.round(x);
        return (beam[i] || 0) * sun;
      },
      close() {},
    };
  };
})();
