// The room you arrive in: an attic, a skylight, and the sunbeam with all its dust. It draws
// everything but the marbles with the worlds in them, which are in js/main.js, and says where
// in the light those float. What stands about in the room is in js/keepsakes.js.
//
// For each pixel there are two numbers: how light it is, and what it is made of. At the end
// they are looked up in one table of colours, which goes with the hour of the day. What the room
// is made of (`room`) and how well each spot catches the beam (`takes`) are worked out once. The
// light itself changes all the time.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, hex, mix, pack, BAYER, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const DUST = 0.0058; // specks for each art pixel
  const CLOUD = 47; // seconds between clouds in front of the sun
  const STIR = 9; // art pixels around the pointer in which the air moves with it
  const TURN = 4; // seconds the day takes to move on when a light comes home
  const COMES = 2.4; // seconds until a keepsake is all there
  // When everything is home, in seconds after the last light: the lamps come loose one after the
  // other, each flies for a while, the telescope turns, and is ready.
  const NIGHT = { loose: 5, every: 0.36, flight: 3.4, turn: 6, ready: 12.2 };

  // The hours, by how many lights are home (12 is the morning after). `room` is a row of colours
  // for everything made of wood, from dark to light, and `sky` one for what is outside. `sun` is
  // how strong the beam is, `air` how light it is elsewhere, `lamps` how much a lamp does, and
  // `tint` what the light does to the colours of other things.
  const HOURS = [
    {
      at: 0, sun: 1, air: 1, lamps: 0.85, tint: "#fff0d8",
      room: ["#070914", "#0b0e20", "#12142c", "#1c1a38", "#2a2142", "#3d2a48", "#55354a", "#704348", "#8f5647", "#b07049", "#cd8f54", "#e5b26c", "#f5d391", "#fdebbf", "#fffae6"],
      sky: ["#7a4540", "#a05e46", "#c17e4c", "#d99c5e", "#ecb974", "#f7d698", "#fdecc0", "#fffae6"],
    },
    {
      at: 3, sun: 1, air: 1, lamps: 0.88, tint: "#ffe2bc",
      room: ["#080815", "#0e0c22", "#17122f", "#23183b", "#341e43", "#4a2646", "#663045", "#853d40", "#a54f3b", "#c3673a", "#db8440", "#eda554", "#f8c878", "#fde5aa", "#fff7dc"],
      sky: ["#6e3440", "#97453f", "#bd5c3e", "#dc7d42", "#f0a255", "#fac77a", "#fde6ac", "#fff8de"],
    },
    {
      at: 6, sun: 0.95, air: 1, lamps: 0.92, tint: "#ffd2cc",
      room: ["#080817", "#0d0d27", "#151537", "#211b47", "#331f54", "#4b265c", "#682f60", "#873c62", "#a64e62", "#c26564", "#d9806c", "#ea9f7c", "#f5c096", "#fcdfbb", "#fff5e4"],
      sky: ["#4f2a5c", "#753668", "#9f486c", "#c76170", "#e38377", "#f3a987", "#fbd0a4", "#fff0d2"],
    },
    {
      at: 8.5, sun: 0.84, air: 1, lamps: 0.96, tint: "#e0cdf4",
      room: ["#06081a", "#0a0e2a", "#11163c", "#1a1f4e", "#28285f", "#3a316d", "#503b78", "#69477f", "#845684", "#a06889", "#ba7d8f", "#d19799", "#e4b4aa", "#f3d3c4", "#fdf0e4"],
      sky: ["#2a2560", "#3f3076", "#5a3d88", "#7b4f96", "#a0669c", "#c585a0", "#e3aaa8", "#f8d6c2"],
    },
    {
      at: 10, sun: 0.68, air: 1.05, lamps: 1, tint: "#b4c4f4",
      room: ["#050818", "#081027", "#0d1939", "#14244b", "#1e305c", "#2c3d6b", "#3d4b78", "#525a83", "#6a6a8d", "#857c97", "#a191a2", "#bbaab0", "#d3c5c2", "#e8dfd8", "#f8f4ee"],
      sky: ["#0f1c48", "#17295c", "#223870", "#324a84", "#4b5f95", "#6f78a2", "#9c97ae", "#cdbfc0"],
    },
    {
      at: 11, sun: 0.74, air: 1.2, lamps: 1, tint: "#9cc0f2",
      room: ["#04070f", "#070d1c", "#0a142a", "#0e1d3a", "#14284b", "#1c355c", "#27456e", "#365880", "#4a6d93", "#6384a5", "#809cb7", "#9fb5c9", "#bfcfdb", "#dde7ec", "#f6fafb"],
      sky: ["#060d24", "#0a1633", "#102244", "#183056", "#234169", "#33557d", "#4c6f95", "#7b9ab8"],
    },
    {
      at: 12, sun: 1.02, air: 2, lamps: 0.34, tint: "#fffcf4",
      room: ["#161c3e", "#1e2850", "#293863", "#384c76", "#4d6286", "#697890", "#898c94", "#a99f92", "#c5b28e", "#dac592", "#ead6a0", "#f5e5b6", "#fbf0cf", "#fef8e4", "#fffdf4"],
      sky: ["#4f8fc4", "#66a4d3", "#7fb8df", "#9ccae7", "#b9dbee", "#d4e9f3", "#ebf5f6", "#ffffff"],
    },
  ];
  // Wood by lamplight, at any hour.
  const LAMPLIGHT = ["#0a0812", "#160e18", "#24141e", "#361c24", "#4c2629", "#65332d", "#814432", "#9e5838", "#ba7040", "#d28c4c", "#e5aa60", "#f2c77e", "#f9dfa4", "#fdf1cb", "#fffae6"];
  const STEPS = LAMPLIGHT.length;

  const LAMP = [
    "..bbB..",
    "..bbB..",
    ".ggggG.",
    "giiiiwG",
    "gifffiG",
    "giifiiG",
    "giifiiG",
    "giiiiiG",
    ".giiiG.",
    "..ggG..",
  ]; // brass, glass, inside, the wire, and where the glass is lighter

  let dot = null; // where the pale blue dot is, for the cat. It outlives the room

  MOTES.beam = (canvas, { w, h, reduced, have = [], over = false }) => {
    const pic = screen(canvas);
    const upright = h > w;
    const small = !upright && h < 240;
    const r = random(20);
    const { STUFF, things, cat: makeCat, mouse: makeMouse } = MOTES.keepsakes;
    const names = Object.keys(STUFF);
    const id = Object.fromEntries(names.map((name, i) => [name, i]));

    // ---- where the light goes --------------------------------------------
    // It comes in at the top right and falls to the lower left. `along` is how far a spot is
    // from the window, and `across` how far it is from the middle of the beam.
    const slope = upright ? [-0.4, 0.917] : [-0.79, 0.613];
    const half = upright ? w * 0.4 : Math.min(w * 0.21, h * 0.33);
    const deep = upright ? 29 : Math.round(h * 0.147); // how high the window is in the roof
    // On an upright window the words are above the skylight, and the roof stays dark there.
    const window_ = upright ? [w * 0.9, Math.max(h * 0.2, 106)] : [w * 0.5 + h * 0.62, h * 0.16];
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
    const reach = (ground + (h - ground) * 0.42 - window_[1]) / slope[1];
    const patch = { from: ground + (h - ground) * 0.12, to: ground + (h - ground) * 0.8 };

    // ---- where things stand ------------------------------------------------
    // On a wide window everything keeps its distance to the beam, and the sides are left over.
    const X = (k) => Math.round(w / 2 + k * h);
    const big = (h / 300) * (upright ? 0.62 : small ? 1.1 : 1); // of the cat and the telescope
    const put = upright
      ? {
          string: [[-1, 58], [w * 0.5, 82], [w * 0.99, 122]],
          books: { x: w * 0.62, y: h * 0.925 },
          cat: { x: w * 0.25, y: h * 0.945 },
          scope: { x: w * 0.85, y: h * 0.965 },
          shelf: { x: w * 0.63, y: h * 0.715, wide: w * 0.36 },
          trunk: { x: w * 0.27, y: ground + 7, wide: 50, tall: 22 },
          whale: { x: 27, y: h * 0.31 },
          sunsets: { x: 3, y: h * 0.44 },
          tree: { x: 14, y: ground + 14 },
          aurora: { x: w * 0.2, y: ground + 4 },
          mouse: { x: w * 0.765, y: ground - 1, to: w * 0.55 },
        }
      : {
          string: [[X(small ? -1.06 : -0.82), small ? 50 : h * 0.2], [X(-0.45), small ? 47 : h * 0.18], [X(-0.12), h * 0.075], [X(0.265), 8]],
          books: { x: X(-0.64), y: h * 0.9 },
          cat: { x: X(-0.33), y: h * 0.922 },
          scope: { x: X(0.58), y: h * 0.945 },
          shelf: { x: X(-0.77), y: h * 0.545, wide: h * 0.33 },
          trunk: { x: X(0.17), y: ground + 9, wide: 56, tall: 25 },
          whale: { x: X(-0.31), y: h * 0.33 },
          sunsets: { x: X(small ? -1.05 : -0.76), y: h * (small ? 0.42 : 0.29) },
          tree: { x: X(0.1), y: h * 0.885 },
          aurora: { x: X(0.72), y: ground + 7 },
          // On a low window there is no room between the trunk and the hole, so it runs the other way.
          mouse: { x: X(small ? 0.5 : 0.47), y: ground - 1, to: X(small ? 0.8 : 0.38) },
        };
    for (const one of Object.values(put)) if (!Array.isArray(one)) for (const k in one) one[k] = Math.round(one[k]);
    {
      const { shelf, trunk, books, cat } = put;
      const third = shelf.wide / 3;
      const lid = trunk.y - trunk.tall;
      Object.assign(put, {
        planet: { x: Math.round(shelf.x + third * 0.5), y: shelf.y - 1 },
        deep: { x: Math.round(shelf.x + third * 1.42), y: shelf.y - 1 },
        dunes: { x: Math.round(shelf.x + third * 2.42), y: shelf.y - 1, room: Math.max(1, Math.round(third / 2 - 12)) },
        koi: { x: Math.round(trunk.x + trunk.wide * 0.27), y: lid + 1 },
        hole: { x: Math.round(trunk.x + trunk.wide * 0.76), y: lid + 1 },
        starlings: { x: books.x + 8, y: books.y - 31 },
        rain: { x: cat.x + 1, y: cat.y - 3, wide: Math.round(48 * big + 10), tall: Math.round(9 * big + 4) },
      });
    }

    // ---- the room ----------------------------------------------------------
    const room = new Float32Array(w * h);
    const takes = new Float32Array(w * h);
    const beam = new Float32Array(w * h);
    const sway = new Uint8Array(w * h); // which leaves outside a ray comes past
    const plank = new Int16Array(w * h); // which floorboard this is, 0 for none
    const eye = [w * 0.46, h * (upright ? 0.62 : 0.42)]; // where the floorboards run to
    const outside = []; // the pixels of the window: where, how deep, how far across, is it a bar
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const [l, s] = [along(x, y), across(x, y)];
        const near = Math.exp(-Math.abs(l) / (h * 0.9)) * Math.exp(-Math.max(0, Math.abs(s) - half) / (h * 0.28));
        const grain = noise(x * 0.31, y * 0.045, 3) * 0.02;
        sway[i] = clamp((s / half + 1.5) * 64, 0, 255);
        if (l < 0) {
          // The roof, which leans like the window in it.
          const board = (((-l + 200) % 15) + 15) % 15;
          room[i] = 0.07 + near * 0.13 + noise(s * 0.05, l * 0.4, 9) * 0.02 - (board < 1 ? 0.06 : board < 2 ? -0.025 : 0);
          const rafter = (((s + half * 3) % (half * 0.98)) + half) % (half * 0.98);
          if (Math.abs(s) > half + 5 && rafter < 7) room[i] = rafter < 1 ? 0.16 * near + 0.1 : 0.04;
          if (upright) room[i] *= 0.75;
          if (Math.abs(s) < half + 4 && -l < deep) {
            outside.push({ i, line: y & 3, d: -l, s, side: (pane(s) * (2 * half)) / PANES < 2 });
            room[i] = 0;
          }
        } else if (y < ground) {
          const wide = 23;
          const board = x % wide;
          const own = noise(Math.floor(x / wide) * 3.7, 1.5) * 0.03;
          room[i] = 0.085 + near * 0.12 + own + grain - (board < 1 ? 0.05 : board < 2 ? -0.02 : 0);
          if (y > ground - 6) room[i] += y === ground - 6 ? 0.06 : y === ground - 1 ? -0.06 : 0.015;
          // A beam of wood under the roof
          if (!upright && y < 9) room[i] = y === 8 ? 0.02 : y > 5 ? 0.22 + near * 0.1 : 0.14 + near * 0.06 + noise(x * 0.03, y * 0.5) * 0.05;
          if (!upright && y > 8 && y < 13) room[i] *= 0.5 + (y - 9) * 0.12;
        } else {
          const u = ((x - eye[0]) / (y - eye[1])) * 7 + 50;
          const board = Math.floor(u);
          const seam = ((u % 1) * (y - eye[1])) / 7;
          const down = (y - ground) / (h - ground);
          const length = down * 2.2 + board * 0.37;
          const cut = Math.abs((length % 1) - 0.5) < 0.012 / (0.3 + down);
          plank[i] = board * 8 + Math.floor(length + 0.5) + 1;
          room[i] = 0.1 + near * 0.16 + noise(board * 5.1, 2.5) * 0.035 + noise(u * 5, y * 0.03 + board) * 0.03;
          if (seam < 1 || cut) room[i] -= 0.06;
          room[i] *= 1 - down * 0.25;
        }
        // The corners fall away into the dark.
        const [cx, cy] = [(x / w - 0.5) * 2, (y / h - 0.5) * 2];
        room[i] = Math.max(0, room[i] * (1 - 0.5 * smooth(0.55, 1.5, cx * cx + cy * cy)));
        takes[i] = 1;
        if (l < 0) continue;

        // The light in the air, and on the floor a patch with the bars of the window in it.
        const blur = 0.02 + clamp(l / reach) * 0.1;
        const soft = smooth(0, blur, pane(s));
        const fall = 1 - 0.42 * clamp(l / reach);
        let v = soft * fall * lerp(0.56, 0.34, clamp(l / reach));
        if (y >= ground) {
          // It is cut off in front and behind, and leans the way the boards do.
          const d = (y - patch.from) / (patch.to - patch.from);
          const middle = (patch.from + patch.to) / 2;
          const p = pane(across(x + (y - middle) * (upright ? 0.5 : 1.15), middle));
          const sharp = smooth(0.012, 0.06, p) * smooth(0, 0.09, d) * smooth(1, 0.9, d) * (Math.abs(d - 0.5) < 0.035 ? 0.35 : 1);
          v = Math.max(v * (d < 0.5 ? 1 - Math.max(0, d) : smooth(1.25, 0.5, d) * 0.5), sharp * 0.72);
        } else {
          v *= 1 - 0.25 * smooth(ground - 30, ground, y);
        }
        beam[i] = v;
      }
    }

    // ---- things that never move --------------------------------------------
    // How much light a thing gets here: from the room, from the beam and from the lamps.
    const [AIR, SUN, WARM] = [0.52, 0.98, 1.5];
    const fix = (x, y, light) => {
      [x, y] = [Math.round(x), Math.round(y)];
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      room[y * w + x] = light * AIR;
      takes[y * w + x] = light * SUN;
    };
    const shadow = (x, y, wide, tall) => {
      for (let j = -tall; j <= tall; j++) {
        for (let i = -wide; i <= wide; i++) {
          const k = Math.round(y + j) * w + Math.round(x + i);
          if ((i / wide) ** 2 + (j / tall) ** 2 > 1 || x + i < 0 || x + i >= w || k >= w * h) continue;
          room[k] *= 0.55;
          takes[k] *= 0.35;
        }
      }
    };
    {
      // A shelf with nothing on it yet but dust and two old books.
      const { x, y, wide } = put.shelf;
      for (let i = 0; i < wide; i++) {
        fix(x + i, y, 0.78);
        fix(x + i, y + 1, 0.5);
        fix(x + i, y + 2, 0.4);
        for (let j = 3; j < 7; j++) if (y + j < h) room[(y + j) * w + x + i] *= 0.45 + j * 0.07;
      }
      for (const b of [0.14, 0.84]) {
        for (let j = 3; j < 12; j++) for (let i = 0; i < 2; i++) fix(x + wide * b + i, y + j, i ? 0.6 : 0.3);
        for (let j = 0; j < 7; j++) fix(x + wide * b - 7 + j, y + 3 + j, 0.4);
      }
    }
    {
      // An old trunk at the edge of the light.
      const { x, y, wide, tall } = put.trunk;
      shadow(x + wide / 2, y, wide / 2 + 3, 3);
      for (let j = 0; j < tall; j++) {
        for (let i = 0; i < wide; i++) {
          const up = tall - 1 - j; // from the floor
          const strap = [0.2, 0.76].some((k) => Math.abs(i - wide * k) < 2.5);
          const lid = j < 9;
          let v = 0.44 + noise(i * 0.12, j * 0.9, 5) * 0.12 + (i > wide * 0.5 ? 0.08 : 0);
          if (strap) v += Math.abs(i - wide * 0.2) < 1 || Math.abs(i - wide * 0.76) < 1 ? 0.22 : 0.1;
          if (j < 2) v = j ? 0.74 : 0.92; // the edge of the top
          if (j === 9) v = 0.12;
          if (j === 10) v += 0.16;
          if (up < 2 || i < 1) v *= 0.55;
          if ((i < 4 || i > wide - 5) && (up < 4 || (lid && j > 5) || j < 3)) v = i > wide - 5 ? 0.86 : 0.62; // corners
          if (Math.abs(i - wide * 0.48) < 3 && j > 6 && j < 14) v = j === 10 && Math.abs(i - wide * 0.48) < 1 ? 0.05 : 0.8; // the lock
          fix(x + i, y - tall + 1 + j, v);
        }
      }
    }
    shadow(put.books.x + 2, put.books.y, 24, 3);
    shadow(put.scope.x, put.scope.y - 1, 28 * big, 3);

    // ---- colours -----------------------------------------------------------
    // One table for daylight and one for lamplight: a row for each stuff, STEPS colours long.
    const table = new Uint32Array(2 * names.length * STEPS);
    const LIT = names.length * STEPS; // where the half for lamplight begins
    const sample = (row, v) => {
      const k = clamp(v) * (row.length - 1);
      const low = Math.min(row.length - 2, Math.floor(k));
      return mix(row[low], row[low + 1], k - low);
    };
    const hours = HOURS.map((one) => ({ ...one, tint: hex(one.tint), room: one.room.map(hex), sky: one.sky.map(hex) }));
    const lamplight = LAMPLIGHT.map(hex);
    const rows = names.map((name) => STUFF[name] && { ...STUFF[name], row: STUFF[name].row.map(hex) });
    const glows = rows.map((stuff) => !!stuff?.glows);
    const day = {}; // the hour as it is now
    let mixed = -1;
    function setHour(hour) {
      if (Math.abs(hour - mixed) < 0.004) return;
      mixed = hour;
      let n = 0;
      while (n < hours.length - 2 && hours[n + 1].at <= hour) n++;
      const [a, b] = [hours[n], hours[n + 1]];
      const k = clamp((hour - a.at) / (b.at - a.at));
      for (const name of ["sun", "air", "lamps"]) day[name] = lerp(a[name], b[name], k);
      day.late = hour > 11 ? 0 : smooth(5, 10.5, hour);
      day.stars = hour > 11 ? 0 : smooth(8, 11, hour);
      const tint = mix(a.tint, b.tint, k);
      for (let s = 0; s < STEPS; s++) {
        const v = s / (STEPS - 1);
        const wood = mix(a.room[s], b.room[s], k);
        rows.forEach((stuff, m) => {
          const i = m * STEPS + s;
          const byLamp = mix(wood, lamplight[s], clamp(0.3 + 0.8 * day.lamps));
          let [plain, warm] = [wood, byLamp];
          if (m === id.sky) plain = warm = mix(sample(a.sky, v), sample(b.sky, v), k);
          else if (stuff) {
            const own = sample(stuff.row, v);
            if (stuff.glows) plain = warm = own;
            else {
              plain = mix(wood, own.map((c, j) => (c * tint[j]) / 255), stuff.own);
              warm = mix(byLamp, [own[0], own[1] * 0.86, own[2] * 0.66], stuff.own);
            }
          }
          table[i] = pack(plain);
          table[LIT + i] = pack(warm);
        });
      }
    }
    // The colour of a pixel that is this light.
    const colour = (v, stuff, x, y) => {
      const k = clamp(v) * (STEPS - 1);
      const low = Math.floor(k);
      return table[stuff * STEPS + (k - low > BAYER[(y & 7) * 8 + (x & 7)] ? low + 1 : low)];
    };

    // From light and stuff to the colours of the whole picture.
    function develop() {
      const { data } = pic;
      for (let y = 0, i = 0; y < h; y++) {
        const line = (y & 7) * 8;
        for (let x = 0; x < w; x++, i++) {
          const m = made[i];
          // Things are drawn with a steady hand, only large faces are mixed from two colours.
          const grain = BAYER[line + (x & 7)];
          const v = live[i] * (STEPS - 1) + (m > 1 ? 0.3 + grain * 0.4 : grain);
          const step = v <= 0 ? 0 : v >= STEPS ? STEPS - 1 : v | 0;
          data[i] = table[(warmed[i] === 1 ? LIT : 0) + m * STEPS + step];
        }
      }
    }

    // ---- the painter -------------------------------------------------------
    // What is in the picture now. js/keepsakes.js says how it is used.
    const live = new Float32Array(w * h);
    const made = new Uint8Array(w * h);
    const warm = new Float32Array(w * h); // the light of the lamps
    const warmed = new Uint8Array(w * h); // is this pixel in the colours of lamplight?
    let [sun, sunny] = [1, 1]; // with clouds, and with the hour as well
    let here = 1; // how much of the thing that is being painted has arrived, from 0 to 1
    let fixed = 0; // a light that is the same for the whole thing, if it is not 0
    const p = {
      ground,
      late: 0,
      sun: 1,
      above: (x) => (upright ? Math.max(0, Math.round(window_[1] - ((x - window_[0]) * slope[0]) / slope[1])) : 8),
      dot(x, y, stuff, light, own = 0) {
        x = Math.round(x);
        y = Math.round(y);
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        const i = y * w + x;
        let what = id[stuff];
        if (here < 1) {
          // It comes out of the light, one pixel after the other.
          const grain = BAYER[((y * 5 + 3) & 7) * 8 + ((x * 3) & 7)];
          if (grain > here * 1.5) return;
          if (grain > here * 1.5 - 0.5) {
            what = id.lamp;
            light = 0.5 + light * 0.4;
            own = 0.2;
          } else own += (1 - here) * 0.3;
        }
        const falls = glows[what] ? 1 : (fixed || AIR * day.air + beam[i] * sunny * SUN) + warm[i] * WARM;
        live[i] = light * falls + own;
        made[i] = what;
      },
      line(x0, y0, x1, y1, stuff, light, thick = 1) {
        const [dx, dy] = [x1 - x0, y1 - y0];
        const n = Math.max(1, Math.round(Math.max(Math.abs(dx), Math.abs(dy))));
        const flat = Math.abs(dx) > Math.abs(dy);
        for (let i = 0; i <= n; i++) {
          for (let k = 0; k < thick; k++) {
            const [x, y] = [x0 + (dx * i) / n, y0 + (dy * i) / n];
            p.dot(flat ? x : Math.round(x) + k, flat ? Math.round(y) + k : y, stuff, light + (thick > 1 && (flat ? k === 0 : k === thick - 1) ? 0.26 : 0));
          }
        }
      },
      art(drawing, x, y, turn = 1) {
        const span = Math.max(1, Math.round(drawing.wide * Math.abs(turn)));
        const left = Math.round(x - span / 2);
        for (let j = 0; j < drawing.tall; j++) {
          for (let i = 0; i < span; i++) {
            const u = Math.floor(((i + 0.5) / span) * drawing.wide);
            const cell = drawing.cells[j * drawing.wide + (turn < 0 ? drawing.wide - 1 - u : u)];
            if (cell) p.dot(left + i, Math.round(y) - drawing.tall + 1 + j, cell[0], cell[1], cell[2]);
          }
        }
      },
      see(x, y) {
        const i = clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1);
        return made[i] + clamp(live[i], 0, 0.999);
      },
      look(x, y, seen) {
        [x, y] = [Math.round(x), Math.round(y)];
        if (x < 0 || y < 0 || x >= w || y >= h || here < 0.9) return;
        made[y * w + x] = Math.floor(seen);
        live[y * w + x] = seen % 1;
      },
    };

    // ---- the lamps ---------------------------------------------------------
    // They hang on a string between a few nails, in the order of js/list.js.
    const hang = (x) => {
      const s = put.string;
      let n = 0;
      while (n < s.length - 2 && x > s[n + 1][0]) n++;
      const [[x0, y0], [x1, y1]] = [s[n], s[n + 1]];
      const u = clamp((x - x0) / (x1 - x0));
      return lerp(y0, y1, u) + u * (1 - u) * (x1 - x0) * (upright ? 0.34 : 0.36);
    };
    const home = new Set(have);
    const all = MOTES.list.length;
    const lamps = MOTES.list.map((one, i) => {
      const [a, b] = [put.string[0][0], put.string.at(-1)[0]];
      const x = Math.round(lerp(Math.max(a, 0), b, (i + (upright ? 0.55 : 0.5)) / all));
      return { id: one.id, x, y: Math.round(hang(x)) + 5, lit: home.has(one.id) ? 1 : 0, flare: 0, swing: 0, speed: 0, way: null };
    });
    // Where they end up: a string of stars, seen through the panes.
    const STARS = upright
      ? [[-70, 10], [-63, 19], [-54, 23], [-47, 11], [-40, 6], [-33, 10], [-31, 21], [-20, 24], [-16, 11], [-9, 6], [-4, 18]]
      : [[-36, 12], [-28, 26], [-20, 33], [-10, 28], [-3, 15], [6, 9], [15, 14], [22, 28], [40, 30], [48, 16], [57, 10]];
    const starry = STARS.map(([s, d]) => {
      const k = upright ? 1 : h / 300;
      return at(-d * k, s * k).map(Math.round);
    });
    const middle = [0, 1].map((k) => starry.reduce((sum, one) => sum + one[k], 0) / all);

    // How the light of a lamp falls off, as a stamp.
    const FAR = 58;
    const strength = upright ? 0.5 : 1; // they hang closer together there
    const stamp = new Float32Array((FAR * 2 + 1) ** 2);
    for (let y = -FAR, i = 0; y <= FAR; y++) {
      for (let x = -FAR; x <= FAR; x++, i++) {
        const d = Math.hypot(x, y);
        stamp[i] = (0.95 / (1 + (d / 8.5) ** 2)) * smooth(FAR, FAR * 0.5, d);
      }
    }
    function shine(x0, y0, much) {
      [x0, y0] = [Math.round(x0), Math.round(y0)];
      for (let y = Math.max(0, y0 - FAR); y <= Math.min(h - 1, y0 + FAR); y++) {
        let i = y * w + Math.max(0, x0 - FAR);
        let k = (y - y0 + FAR) * (FAR * 2 + 1) + Math.max(0, x0 - FAR) - x0 + FAR;
        for (let x = Math.max(0, x0 - FAR); x <= Math.min(w - 1, x0 + FAR); x++, i++, k++) warm[i] += stamp[k] * much;
      }
    }
    let turnOf = -1; // which quarter of the lines fillRoom does next, or -1 for all of them
    const comes = { x: 0, y: 0, much: 0 }; // the light around a keepsake that is just arriving
    let shone = -1;
    function lampLight() {
      // Only when something about them has changed.
      const now = lamps.reduce((sum, l) => sum * 1.7 + (l.lit + l.flare) * (l.x + l.y * 3), day.lamps) + comes.much;
      if (now === shone) return;
      shone = now;
      turnOf = -1; // every line has to be new now
      warm.fill(0);
      for (const l of lamps) if (l.lit) shine(l.x, l.y, (l.lit * day.lamps + l.flare) * strength);
      if (comes.much > 0.01) shine(comes.x, comes.y, comes.much);
      for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i++) {
          if (warm[i] === 0) {
            warmed[i] = 0;
            continue;
          }
          // Many of them together are not that much lighter than one, and in the sun they are nothing.
          warm[i] = (warm[i] / (1 + warm[i] * 0.65)) * (1 - 1.1 * Math.min(0.7, beam[i] * day.sun));
          const much = warm[i] * 7;
          warmed[i] = much > 0.02 && BAYER[(x & 7) * 8 + ((y + 3) & 7)] < (much / (much + 0.8 * day.air)) * (1 - beam[i] * day.sun) ? 1 : 0;
        }
      }
    }
    function drawLamp(l, t) {
      const lean = Math.round(l.swing);
      for (let j = 0; j < LAMP.length; j++) {
        for (let i = 0; i < 7; i++) {
          const c = LAMP[j][i];
          if (c === ".") continue;
          const [x, y] = [l.x - 3 + i + Math.round(lean * j * 0.14), l.y - 4 + j];
          const glass = c === "g" || c === "G";
          if (c === "b" || c === "B") p.dot(x, y, "brass", c === "B" ? 0.95 : 0.6);
          else if (l.lit > 0.25) p.dot(x, y, "lamp", glass ? 0.7 : c === "i" ? 0.86 : 1);
          else if (c === "f") p.dot(x, y, "brass", 0.62);
          else p.dot(x, y, "snow", glass ? (c === "G" ? 0.72 : 0.5) : c === "w" ? 1 : 0.22);
        }
      }
    }
    function drawString(t) {
      const [a, b] = [put.string[0][0], put.string.at(-1)[0]];
      for (let x = Math.max(0, a); x <= b; x++) {
        const y = hang(x);
        const next = hang(x + 1);
        for (let j = 0; j <= Math.max(0, Math.abs(Math.round(next) - Math.round(y)) - 1); j++) p.dot(x, Math.min(y, next) + j, "iron", 0.6);
      }
      for (const [x, y] of put.string) for (const j of [-1, 0]) p.dot(x, y + j, "brass", j ? 0.95 : 0.6);
      for (const l of lamps) if (!l.way) drawLamp(l, t);
    }

    // ---- a frame, one part after the other ---------------------------------
    const thick = new Float32Array(((w >> 3) + 2) * ((h >> 3) + 2)); // how dusty the air is
    const leaves = new Float32Array(256);
    const calm = reduced ? 0.25 : 1;

    // The empty room with its light changes slowly, so a quarter of the lines is new each time.
    const still = new Float32Array(w * h);
    const stillMade = new Uint8Array(w * h);
    function fillRoom(t) {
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
      const { air } = day;
      for (let y = Math.max(0, turnOf); y < h; y += turnOf < 0 ? 1 : 4) {
        const gy = (y >> 3) * cols;
        const ty = (y & 7) / 8;
        for (let x = 0, i = y * w; x < w; x++, i++) {
          let v = room[i] * (air + warm[i] * 6.5);
          const b = beam[i];
          if (b > 0) {
            const g = gy + (x >> 3);
            const tx = (x & 7) / 8;
            const a = thick[g] + (thick[g + 1] - thick[g]) * tx;
            const c = thick[g + cols] + (thick[g + cols + 1] - thick[g + cols]) * tx;
            v += b * sunny * leaves[sway[i]] * (a + (c - a) * ty) * takes[i];
          }
          still[i] = v;
        }
      }
      fillWindow(t);
      turnOf = (turnOf + 1) & 3;
      live.set(still);
      made.set(stillMade);
    }

    // The skylight: sky, a twig in front of it, and the bars. The sash can stand open a little.
    let sash = 0; // from 0 to 1
    let opened = -99;
    // A branch of the tree outside, from the edge of the window inwards: [across, up the roof].
    const branch = upright ? [[34, 26], [18, 21], [5, 15], [-3, 7]] : [[106, 40], [88, 26], [72, 20], [63, 9]].map((one) => one.map((v) => (v * h) / 300));
    const onBranch = (u) => {
      const n = Math.min(2, Math.floor(u * 3));
      return [0, 1].map((k) => lerp(branch[n][k], branch[n + 1][k], u * 3 - n));
    };
    const twig = Array.from({ length: 15 }, (_, i) => {
      const [s, d] = onBranch(Math.min(1, (i + 0.5) / 14));
      return { s, d, way: (i % 2 ? 1 : -1) * (0.7 + r() * 0.5), long: 4 + r() * 3, k: r() * 9 };
    });
    const faint = Array.from({ length: 60 }, () => [Math.floor(r() * outside.length), r(), r() * TAU]);
    function fillWindow(t) {
      const lift = sash * 11;
      const lit = 0.24 + 0.36 * sunny;
      for (const { i, line, d: d0, s, side } of outside) {
        if (turnOf >= 0 && line !== turnOf) continue;
        const d = d0 < lift ? -1 : ((d0 - lift) * deep) / (deep - lift);
        const bar = d >= 0 && (side || d < 3 || d > deep - 3 || Math.abs(d - deep / 2) < 1.2);
        stillMade[i] = bar ? id.wood : id.sky;
        if (bar) still[i] = d < 1.3 || (d > deep / 2 - 1.2 && d < deep / 2 - 0.2) ? lit : 0.1;
        else {
          const cloud = noise(s * 0.03 + t * 0.012, d0 * 0.09, t * 0.008);
          still[i] = 0.46 + (d0 / deep) * -0.16 + (s / half) * 0.1 + smooth(-0.05, 0.5, cloud) * 0.42 + (d < 0 ? 0.25 : 0);
        }
      }
    }
    function drawWindow(t) {
      for (const [k, bright, phase] of faint) {
        const { i } = outside[k];
        if (made[i] !== id.sky || bright > day.stars * 1.2) continue;
        made[i] = id.snow;
        live[i] = 0.34 + 0.4 * bright * (0.8 + 0.2 * Math.sin(t * 0.8 + phase)) * day.stars;
      }
      // In front of the sky and nothing else
      const dark = (x, y, v) => {
        [x, y] = [Math.round(x), Math.round(y)];
        const k = y * w + x;
        if (x < 0 || y < 0 || x >= w || y >= h || (made[k] !== id.sky && made[k] !== id.snow)) return;
        made[k] = id.sky;
        live[k] = v;
      };
      const wind = Math.sin(t * 0.5) + noise(t * 0.4) * 2;
      for (let u = 0; u <= 1; u += 0.02) {
        const [s, d] = onBranch(u);
        const [x, y] = at(-d, s + wind * u);
        dark(x, y, 0);
        if (u < 0.6) dark(x + 1, y, 0);
      }
      const toTip = Math.atan2(...[1, 0].map((k) => at(-branch[3][1], branch[3][0])[k] - at(-branch[0][1], branch[0][0])[k]));
      twig.forEach((l, n) => {
        const [x, y] = at(-l.d, l.s + (wind * n) / 14);
        const a = toTip + l.way + Math.sin(t * 0.7 + l.k) * 0.2;
        const [ux, uy] = [Math.cos(a), Math.sin(a)];
        for (let u = 0; u <= l.long; u += 0.5) {
          const fat = 1.7 * Math.sin((u / l.long) * Math.PI);
          for (let k = -fat; k <= fat; k += 0.5) dark(x + ux * u - uy * k, y + uy * u + ux * k, k < 0 ? 0.14 : 0.03);
        }
      });
    }

    // A pile of books with a cup on it.
    const BOOKS = [[38, 7, 0, 0.34], [33, 5, 2, 0.5], [35, 8, -1, 0.3], [27, 5, 1, 0.58], [29, 6, -2, 0.4]]; // width, height, how far it sticks out, how light
    let slid = 0;
    let slides = 0;
    let steams = -99; // when somebody pressed the cup
    function drawBooks(t) {
      const { x } = put.books;
      let { y } = put.books;
      BOOKS.forEach(([wide, tall, dx, v], n) => {
        const off = n === 3 ? Math.round(slid * -7) : 0;
        for (let j = 0; j < tall; j++) {
          for (let i = 0; i < wide; i++) {
            const pages = i > wide - 4 && j > 0 && j < tall - 1;
            const band = i === 5 || i === wide - 9;
            p.dot(x - (wide >> 1) + dx + i + off, y - j, pages ? "paper" : "wood", j === tall - 1 ? v + 0.36 : pages ? 0.6 + (j % 2) * 0.12 : j === 0 ? v * 0.4 : band ? v + 0.2 : v);
          }
        }
        y -= tall;
      });
      const left = x - 13;
      for (let j = 0; j < 9; j++) {
        for (let i = 0; i < 10; i++) p.dot(left + i, y - j, "paper", i > 7 ? 0.86 : i < 2 ? 0.36 : j === 8 ? 0.8 : j === 7 && i > 1 ? 0.3 : 0.6);
      }
      for (const [i, j] of [[-1, 2], [-2, 3], [-2, 4], [-2, 5], [-1, 6]]) p.dot(left + i, y - j, "paper", 0.55);
      // Steam from the cup
      const more = Math.exp(-(t - steams) * 0.25);
      const high = Math.round(16 + more * 22);
      for (let k = 0; k < high; k++) {
        const sx = Math.round(left + 5 + Math.sin(k * 0.45 - t * 1.4) * (1 + k * 0.12) + noise(k * 0.2, t * 0.3) * 3);
        for (let i = 0; i <= (more > 0.2 && k > 3 ? 2 : 0); i++) {
          const at_ = (y - 10 - k) * w + sx + i;
          if (sx + i < w && y - 10 - k > 0) live[at_] += (0.12 + more * 0.1) * (1 - k / high) * (0.6 + sunny * 0.4);
        }
      }
    }

    // A telescope. It looks at the dust in the beam, and at the end at the stars.
    const pivot = [put.scope.x, put.scope.y - Math.round(68 * big)];
    const rest = upright ? -2.05 : -2.2;
    const skyward = Math.atan2(middle[1] - pivot[1], middle[0] - pivot[0]);
    let aim = rest;
    let nudged = -99;
    // From the eye to the glass: from where to where, how thick, how light, and what.
    const TUBE = [
      [-31, -28, 3, 0.35, "iron"], [-28, -19, 2, 0.5, "brass"], [-19, -17, 4.6, 0.8, "brass"], [-17, 10, 4, 0.62, "red"],
      [10, 13, 5.8, 0.82, "brass"], [13, 37, 5, 0.62, "red"], [37, 40, 6.6, 0.85, "brass"], [40, 46, 6, 0.5, "brass"],
    ];
    const tube = Array.from({ length: 80 }, (_, i) => TUBE.find((one) => i - 32 >= one[0] && i - 32 < one[1]) || null);
    function drawTelescope(t) {
      const [x, y] = pivot;
      const foot = put.scope.y;
      for (const [dx, up, light] of [[4, 7, 0.42], [21, 2, 0.5], [-23, 0, 0.56]]) p.line(x, y + 4, x + dx * big, foot - up * big, "fur", light, 2);
      p.line(x - 10 * big, y + 34 * big, x + 9 * big, y + 33 * big, "brass", 0.55);
      for (let j = 1; j < 6; j++) for (let i = -2; i <= 2; i++) p.dot(x + i, y + j, "brass", i > 0 ? 0.84 : 0.45);
      const a = aim + 0.1 * Math.exp(-(t - nudged) * 1.5) * Math.sin((t - nudged) * 7);
      const [ux, uy] = [Math.cos(a), Math.sin(a)];
      const over_ = ux > 0 ? 1 : -1; // which side of the tube is up
      const far = Math.ceil(48 * big);
      for (let j = -far; j <= far; j++) {
        for (let i = -far; i <= far; i++) {
          const k = ((j * ux - i * uy) * over_) / big;
          if (k > 7 || k < -7) continue;
          const one = tube[Math.floor((i * ux + j * uy) / big) + 32];
          if (!one || Math.abs(k) > one[2]) continue;
          const round = -k / one[2]; // 1 along the top, -1 underneath
          const gleam = round > 0.3 && round < 0.62 ? 0.34 : 0;
          p.dot(x + i, y + j, one[4], clamp(one[3] + round * 0.3 + gleam - (round < -0.55 ? 0.16 : 0), 0.08, 1), 0.02);
        }
      }
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) p.dot(x + i, y + j, "brass", 0.9 - (i + j < 0 ? 0 : 0.3));
      // A glint on the glass, when there is something to see.
      if (!ready()) return;
      const k = ((t * calm) % 3.6) / 0.9;
      if (k > 1) return;
      const size = Math.round(Math.sin(k * Math.PI) * 6);
      const [gx, gy] = [x + ux * 45 * big, y + uy * 45 * big];
      for (let i = -size; i <= size; i++) {
        p.dot(gx + i, gy, "lamp", 1 - Math.abs(i) * 0.08);
        p.dot(gx, gy + i, "lamp", 1 - Math.abs(i) * 0.08);
        if (Math.abs(i) < size / 2) for (const o of [-1, 1]) p.dot(gx + o, gy + i, "lamp", 0.8);
      }
    }

    // ---- what comes home ---------------------------------------------------
    const spots = MOTES.list.map(({ id: name }) => {
      if (!things[name] || !put[name]) return null;
      return { name, ...things[name]({ ...put[name], small: small || upright, r: random(name.length + 3) }), age: -1, poked: 99, others: 0 };
    }).filter(Boolean);
    const thing = (name) => spots.find((one) => one.name === name);
    have.forEach((name, i) => {
      const one = thing(name);
      if (one) Object.assign(one, { age: 99, others: have.length - 1 - i });
    });
    const mouse = makeMouse({ ...put.mouse, reduced });
    const cat = makeCat({ ...put.cat, big, reduced, sits: over });
    // From back to front. The cat and the things on the floor are in between.
    const ORDER = ["sunsets", "aurora", "planet", "deep", "dunes", "koi", "hole", "tree"];
    function drawThing(one, t, dt, part = "draw") {
      if (!one || one.age < 0) return;
      here = one.age < COMES + 1 ? smooth(1, COMES + 1, one.age) : 1;
      if (part === "draw") {
        one.age += dt;
        one.poked += dt;
      }
      if (here > 0) one[part](p, t, dt, one);
      here = 1;
    }
    function drawGlow({ glow: g, age }) {
      const much = g.much * smooth(2, 4, age) * (0.12 + 0.88 * day.late);
      for (let j = -g.far; j <= g.far; j++) {
        for (let i = -g.far; i <= g.far; i++) {
          const [x, y] = [g.x + i, g.y + j];
          const d = Math.hypot(i, j) / g.far;
          if (d > 1 || x < 0 || y < 0 || x >= w || y >= h) continue;
          if (BAYER[(y & 7) * 8 + (x & 7)] < (1 - d) ** 2 * much) [made[y * w + x], live[y * w + x]] = [id.jelly, 0.08 + 0.12 * (1 - d)];
        }
      }
    }

    // Warm dust that falls from the lamp to where the keepsake will be.
    const sparks = [];
    function sprinkle(lamp, box) {
      for (let i = 0; i < (reduced ? 0 : 70); i++) {
        sparks.push({
          from: [lamp.x + (r() - 0.5) * 6, lamp.y + 2],
          to: [lerp(box[0], box[2], r()), lerp(box[1], box[3], r())],
          bend: (r() - 0.5) * 50,
          age: -r() * 1.1,
          big: r() < 0.4,
          long: 1 + r() * 0.7,
        });
      }
    }
    function drawSparks(dt) {
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.age += dt;
        if (s.age < 0) continue;
        const k = s.age / s.long;
        if (k > 1.25) {
          sparks[i] = sparks[sparks.length - 1];
          sparks.pop();
          continue;
        }
        const u = smooth(0, 1, k);
        const x = lerp(s.from[0], s.to[0], u) + Math.sin(u * Math.PI) * s.bend;
        const y = lerp(s.from[1], s.to[1], u ** 1.3);
        p.dot(x, y, "lamp", k > 1 ? 0.5 : 0.94);
        if (s.big && k < 1) for (const [a, b] of [[1, 0], [0, 1], [1, 1]]) p.dot(x + a, y + b, "lamp", a * b ? 0.6 : 0.8);
        p.dot(x - Math.sign(s.to[0] - s.from[0]), y - 1, "lamp", 0.5);
      }
    }

    // ---- the night the lamps leave -----------------------------------------
    // `night` counts the seconds since the last light came home. It is -1 until then.
    let night = home.size >= all && !over ? 999 : -1;
    const ready = () => over || night >= NIGHT.ready;
    if (night > 0) {
      aim = skyward;
      for (const l of lamps) l.way = 1;
    }
    function flight(l, i) {
      const k = clamp((night - NIGHT.loose - i * NIGHT.every) / NIGHT.flight);
      if (k <= 0) return;
      l.way ??= { x: l.x, y: l.y };
      if (l.way === 1 || k === 1) {
        l.way = 1;
        [l.x, l.y] = starry[i];
        l.lit = 0;
        return;
      }
      // Loose from the string, into the beam, and up along it.
      const u = smooth(0, 1, k);
      const side = ((i * 7) % all) / all - 0.5;
      const points = [[l.way.x, l.way.y], [l.way.x + 14, l.way.y + 22], at(h * 0.34, side * half), at(h * 0.04, side * half * 0.6), starry[i]];
      while (points.length > 1) {
        for (let n = 0; n < points.length - 1; n++) points[n] = [0, 1].map((c) => lerp(points[n][c], points[n + 1][c], u));
        points.pop();
      }
      if (reduced) points[0] = k < 0.5 ? [l.way.x, l.way.y] : starry[i];
      [l.x, l.y] = points[0].map(Math.round);
      l.lit = 1 - 0.75 * smooth(0.5, 1, k);
      l.near = k < 0.75;
    }
    function drawStars(t) {
      if (night < 0) return;
      lamps.forEach((l, i) => {
        if (!l.way) return;
        if (l.way !== 1) {
          if (l.near) drawLamp(l, t);
          else for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [0, -1], [-1, 0], [2, 0], [0, 2]]) p.dot(l.x + a, l.y + b, "lamp", a + b > 0 && a * b ? 0.8 : 0.95);
          return;
        }
        const glint = 0.84 + 0.16 * Math.sin(t * 1.1 + i * 1.7);
        p.dot(l.x, l.y, "lamp", glint);
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) p.dot(l.x + a, l.y + b, "lamp", 0.5 * glint);
        // A thread from each to the next, as in an atlas.
        const next = lamps[i + 1];
        if (next?.way !== 1) return;
        const n = Math.round(Math.hypot(next.x - l.x, next.y - l.y));
        for (let k = 3; k < n - 2; k += 2) {
          const [x, y] = [Math.round(lerp(l.x, next.x, k / n)), Math.round(lerp(l.y, next.y, k / n))];
          if (x >= 0 && y >= 0 && x < w && y < h && made[y * w + x] === id.sky) p.dot(x, y, "snow", 0.4, 0.14);
        }
      });
    }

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
      const a = d.x * 0.011 + d.z * 3;
      const b = d.y * 0.011 - t * 0.02;
      const c = t * 0.05;
      const level = noise(a, b, c);
      const pull = Math.min(1, dt * 1.2);
      d.vx += ((noise(a, b + 0.1, c) - level) * 63 * (1 + d.z) - 0.6 - d.vx) * pull;
      d.vy += ((level - noise(a + 0.1, b, c)) * 45 * (1 + d.z) + 0.8 - d.vy) * pull;
      if (stir) {
        const dx = d.x - stir.x;
        const dy = d.y - stir.y;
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
    function drawDust(t, dt, stir) {
      const { data } = pic;
      for (const d of dust) {
        drift(d, dt * calm, t, stir);
        const [x, y] = [Math.round(d.x), Math.round(d.y)];
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
        const i = y * w + x;
        const light = y >= ground ? Math.min(beam[i], 0.2) : beam[i];
        if (light < 0.02) continue;
        const glint = 0.55 + 0.45 * Math.sin(t * d.quick + d.turn);
        const much = light * sunny * (0.5 + glint * 1.5) * leaves[sway[i]];
        const base = room[i] + light * sunny; // not what stands there, so that dust is dust colour
        data[i] = colour(base + 0.08 + much, 0, 3, 3);
        if (d.z > 0.55) {
          // Close by, and out of focus: a soft little disc.
          for (const [a, b] of [[1, 0], [0, 1], [1, 1], [-1, 0], [-1, 1], [0, 2], [1, 2], [0, -1], [1, -1], [2, 0], [2, 1]]) {
            const j = i + a + b * w;
            if (j > 0 && j < data.length) data[j] = colour(live[j] + much * 0.32, made[j], x + a, y + b);
          }
        } else if (glint > 0.93 && d.z > 0.2) {
          data[i + 1] = data[i + w] = data[i + w + 1] = colour(base + much * 0.8, 0, 3, 3);
        }
      }
    }
    // Leaves that come in through the open skylight, and the puff of dust from a floorboard.
    const blown = [];
    const blow = (one) => blown.length < 40 && blown.push(one);
    function drawBlown(t, dt) {
      for (let i = blown.length - 1; i >= 0; i--) {
        const b = blown[i];
        b.age += dt;
        if (b.leaf) {
          const lies = b.y >= b.floor;
          if (!lies) {
            b.x += (b.vx + Math.sin(b.age * 2.1 + b.k) * 16) * dt;
            b.y += (11 + Math.cos(b.age * 4.2 + b.k) * 7) * dt;
            b.vx *= 1 - dt * 0.2;
          }
          const flat = lies ? 0 : Math.round(Math.sin(b.age * 2.1 + b.k));
          const what = b.k > 3 ? "clay" : "leaf";
          for (const k of [-2, -1, 0, 1, 2]) p.dot(b.x + k, b.y + Math.round(k * 0.7) * flat, what, k > 0 ? 0.95 : 0.74, 0.08);
          for (const k of [-1, 0, 1]) p.dot(b.x + k, b.y - 1 + k * flat, what, 0.84, 0.08);
        } else {
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.vy *= 1 - dt * 1.6;
          b.vx *= 1 - dt * 1.2;
          p.dot(b.x, b.y, "paper", 0.8 - b.age * 0.2, 0.06);
        }
        if (b.age > (b.leaf ? 40 : b.long)) {
          blown[i] = blown[blown.length - 1];
          blown.pop();
        }
      }
    }

    // ---- where the marbles float -------------------------------------------
    // In the beam, as far from each other as they can be, and away from the words in the
    // corners and from everything that stands or hangs there, now or later. The last place is
    // for the pale blue dot.
    const boxes = [
      ...spots.map((one) => one.box),
      cat.box,
      ...lamps.map((l) => [l.x - 4, l.y - 6, l.x + 4, l.y + 7]),
      [put.books.x - 20, put.books.y - 42, put.books.x + 20, put.books.y],
      [put.trunk.x, put.trunk.y - put.trunk.tall, put.trunk.x + put.trunk.wide, put.trunk.y],
      [put.shelf.x, put.shelf.y - 2, put.shelf.x + put.shelf.wide, put.shelf.y + 6],
      [pivot[0] - 30 * big, pivot[1] - 40 * big, pivot[0] + 16 * big, put.scope.y],
    ];
    function places(count, wide, taken = []) {
      const list = [];
      const rr = random(5);
      const lowest = reach * (upright ? 0.95 : 0.93);
      const keep = [...taken.map((b) => [b.left - 2, b.top - 2, b.right + 2, b.bottom + 2]), ...boxes];
      const fits = [];
      for (let y = wide + 4; y < Math.min(h - wide - 4, ground - wide * 1.1); y++) {
        for (let x = wide + 4; x < w - wide - 4; x++) {
          const l = along(x, y);
          if (l < wide * 1.25 || l > lowest || Math.abs(across(x, y)) > half - wide * (upright ? 0.4 : 0.8)) continue;
          // A round thing next to a box: from its middle to the nearest spot of the box.
          if (keep.some((b) => Math.hypot(x - clamp(x, b[0], b[2]), y - clamp(y, b[1], b[3])) < wide - 1)) continue;
          if (rr() < 0.08) fits.push([x, y]);
        }
      }
      if (!fits.length) return list;
      // The best spot for one is the one farthest from its nearest neighbour.
      const freest = (others) => {
        let best = fits[0];
        let far = -1;
        for (const f of fits) {
          let d = Infinity;
          for (const q of others) d = Math.min(d, (f[0] - q[0]) ** 2 + (f[1] - q[1]) ** 2);
          if (d > far) [best, far] = [f, d];
        }
        return best;
      };
      while (list.length < count) list.push(freest(list));
      // Then everyone looks for a better one a few times, now that the others are there.
      for (let k = 0; k < 6; k++) list.forEach((_, i) => (list[i] = freest(list.filter((__, j) => j !== i))));
      for (let i = 0; i < list.length; i++) list[i] = [...list[i]];
      // The page takes the fourth from the top for the pale blue dot.
      const high = [...list].sort((a, b) => a[1] - b[1])[Math.min(3, list.length - 1)];
      dot = { x: high[0], y: high[1], w, h };
      return list;
    }

    // ---- a frame -----------------------------------------------------------
    let was = null;
    let now = 0;
    let hour = over ? 12 : home.size;
    let [hourFrom, hourTo, turned] = [hour, hour, 1];
    let gives = { board: 0, at: -99 }; // the floorboard somebody stood on
    setHour(hour);
    for (const d of dust) for (let i = 0; i < 20; i++) drift(d, 0.05, i * 0.05);

    function frame(time, dt, pointer) {
      now += dt;
      const t = now * calm;
      if (turned < 1) {
        turned = Math.min(1, turned + dt / TURN);
        hour = lerp(hourFrom, hourTo, smooth(0, 1, turned));
        setHour(hour);
      }
      if (night >= 0 && night < 999) night += dt;
      const cloud = smooth(0.2, 0.75, 0.5 + noise(t / CLOUD + 4.85, 0.5) * 1.3);
      sun = 1.06 - 0.42 * cloud * (1 - 0.7 * day.stars);
      sunny = p.sun = sun * day.sun;
      p.late = day.late;

      // The pointer moves the air, and the lamps it comes past.
      let stir = null;
      if (pointer && was && dt > 0) {
        const [vx, vy] = [(pointer.x - was.x) / dt, (pointer.y - was.y) / dt];
        const speed = Math.hypot(vx, vy);
        if (speed > 2) stir = { x: pointer.x, y: pointer.y, vx: clamp(vx, -260, 260), vy: clamp(vy, -260, 260), fast: Math.min(1, speed / 160) };
      }
      was = pointer && { x: pointer.x, y: pointer.y };
      lamps.forEach((l, i) => {
        if (l.lit < 1 && home.has(l.id) && !l.way) l.lit = Math.min(1, l.lit + dt / 0.6);
        l.flare = l.flare > 0.01 ? l.flare * Math.exp(-dt * 1.1) : 0;
        if (stir && Math.hypot(stir.x - l.x, stir.y - l.y) < 12) l.speed += stir.vx * dt * 0.8;
        l.speed += (-l.swing * 22 - l.speed * 1.1 + Math.sin(t * 0.6 + i) * 3) * dt;
        l.swing = clamp(l.swing + l.speed * dt, -3, 3);
        if (night >= 0) flight(l, i);
      });
      if (night >= 0) aim = lerp(rest, skyward, smooth(NIGHT.turn, NIGHT.ready - 0.6, night));
      const young = spots.reduce((a, b) => (b.age >= 0 && (a.age < 0 || b.age < a.age) ? b : a));
      comes.much = young.age >= 0 && young.age < 6 ? 0.9 * smooth(0.9, 2.2, young.age) * smooth(6, 3, young.age) : 0;
      comes.x = (young.box[0] + young.box[2]) / 2;
      comes.y = (young.box[1] + young.box[3]) / 2;
      lampLight();
      const opens = now - opened < 14 ? 1 : 0;
      sash += clamp(opens - sash, -dt * 0.9, dt * 0.9);
      if (opens && sash > 0.6 && r() < dt * (now - opened < 2.5 ? 3 : 0.6)) {
        const [x, y] = at(2, (r() * 1.2 - 0.6) * half);
        blow({ leaf: true, x: Math.min(x, w - 4), y: Math.max(y, 0), vx: -14 - r() * 16, age: 0, k: r() * 6, floor: ground + 6 + r() * (h - ground - 14) });
      }
      slid += clamp(slides - slid, -dt * 1.6, dt * 1.6);

      fillRoom(t);
      drawWindow(t);
      const sunk = now - gives.at;
      if (sunk < 0.9) {
        const much = Math.sin(Math.min(1, sunk / 0.9) * Math.PI);
        for (let i = ground * w; i < w * h; i++) if (plank[i] === gives.board) live[i] = live[i] * (1 - 0.3 * much) + (plank[i - w] !== gives.board ? -0.1 * much : 0);
      }
      const seen = mouse.frame(p, dt, pointer);
      if (seen && r() < dt * 0.5) cat.look(seen, 1.5);
      const jar = thing("deep");
      if (jar?.age > 0) drawGlow(jar);
      for (const name of ORDER) drawThing(thing(name), t, dt);
      drawString(t);
      drawThing(thing("whale"), t, dt);
      drawTelescope(now);
      drawBooks(now);
      drawThing(thing("starlings"), t, dt);
      drawThing(thing("rain"), t, dt, "behind");
      fixed = 0.42 * day.air + 0.7 * sunny;
      cat.frame(p, dt * (reduced ? 0.5 : 1), pointer, dot && dot.w === w && dot.h === h ? dot : null);
      fixed = 0;
      drawThing(thing("rain"), t, dt);
      drawBlown(t, dt);
      drawSparks(dt);
      drawStars(t);

      develop();
      drawDust(t, dt, stir);
    }

    // ---- what the page asks ------------------------------------------------
    function arrive(name) {
      if (home.has(name)) return;
      home.add(name);
      for (const one of spots) if (one.age >= 0) one.others++;
      const one = thing(name);
      const lamp = lamps.find((l) => l.id === name);
      if (lamp) {
        lamp.speed += 14;
        lamp.flare = 1.6;
      }
      if (one) {
        one.age = 0;
        if (lamp) sprinkle(lamp, one.box);
        cat.look({ x: (one.box[0] + one.box[2]) / 2, y: (one.box[1] + one.box[3]) / 2 }, 5);
      }
      if (!over) [hourFrom, hourTo, turned] = [hour, home.size, 0];
      if (home.size >= all && night < 0 && !over) {
        night = 0;
        cat.sit(40);
      }
    }
    const inBox = (x, y, [left, top, right, bottom], more = 3) => x > left - more && x < right + more && y > top - more && y < bottom + more;
    function press(x, y) {
      const { books, trunk } = put;
      const [l, s] = [along(x, y), across(x, y)];
      if (l < 4 && l > -deep - 2 && Math.abs(s) < half + 4) {
        opened = now - opened < 14 ? -99 : now;
        return "creak";
      }
      if (Math.hypot(x - mouse.x, y - mouse.y + 3) < 9) {
        mouse.peek();
        return "peek";
      }
      const lamp = lamps.find((one) => !one.way && Math.abs(one.x - x) < 7 && Math.abs(one.y - y) < 9);
      if (lamp) {
        lamp.speed += x < lamp.x ? 26 : -26;
        return "peek";
      }
      if (inBox(x, y, [books.x - 18, books.y - 42, books.x - 5, books.y - 32], 1)) {
        steams = now;
        return "peek";
      }
      const one = [...spots].reverse().find((it) => it.age > 2 && it.name !== "rain" && inBox(x, y, it.box));
      if (one) {
        one.poked = 0;
        return one.sound || "peek";
      }
      if (inBox(x, y, [books.x - 19, books.y - 31, books.x + 19, books.y], 1)) {
        slides = slides ? 0 : 1;
        return "paper";
      }
      if (inBox(x, y, [pivot[0] - 24 * big, pivot[1] - 36 * big, pivot[0] + 20 * big, put.scope.y], 0)) {
        nudged = now;
        return "creak";
      }
      const train = thing("rain");
      if (train?.age > 2 && inBox(x, y, train.box)) {
        train.poked = 0;
        return "whistle";
      }
      if (inBox(x, y, [trunk.x, trunk.y - trunk.tall, trunk.x + trunk.wide, trunk.y], 0)) {
        for (let i = 0; i < 14; i++) blow({ x: lerp(trunk.x, trunk.x + trunk.wide, r()), y: trunk.y - trunk.tall + 9, vx: (r() - 0.5) * 14, vy: -6 - r() * 10, age: 0, long: 1 + r() * 1.4 });
        return "creak";
      }
      if (y >= ground) {
        gives = { board: plank[Math.min(h - 1, Math.round(y)) * w + clamp(Math.round(x), 0, w - 1)], at: now };
        for (let i = 0; i < 9; i++) blow({ x: x + (r() - 0.5) * 16, y: y - 1, vx: (r() - 0.5) * 20, vy: -8 - r() * 14, age: 0, long: 0.8 + r() * 1.2 });
        return "creak";
      }
      return null;
    }

    const round = (one) => ({ x: Math.round(one.x), y: Math.round(one.y), r: Math.round(one.r) });
    return {
      pic,
      frame,
      places,
      show: pic.show,
      lamp(name) {
        const l = lamps.find((one) => one.id === name);
        return l ? [l.x, l.y] : [w / 2, 10];
      },
      arrive,
      ready,
      cat: round({ x: put.cat.x, y: put.cat.y - 14 * big, r: 27 * big }),
      telescope: round({ x: pivot[0], y: pivot[1] + 6 * big, r: 36 * big }),
      pet: cat.pet,
      press,
      close() {},
    };
  };
})();
