// Dusk over a winter marsh, and a few thousand starlings flying as one body before they go to
// roost. Every bird is steered by itself: it has a place in the body, minds its nearest
// neighbours and keeps well clear of the falcon, which is the pointer.
//
// The puzzle: they flee from the falcon, so it can herd them like a dog herds sheep. First into
// a ring of gold dots, then into one behind a steeple that they will not go near, and at last
// half of them into each of two rings. A fast dive through the middle cuts the flock in two.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, hex, mix, pack, BAYER, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  // Pixels are those of a 480 by 300 picture here. Everything shrinks with the window.
  const BIRDS = 4200; // smaller pictures get fewer, never under 3000
  const GHOSTS = 4; // birds that only copy a steered one, a few pixels off. They make the smoke
  const HERD = {
    size: 44, // how far from the middle of the flock most birds are
    half: 0.74, // how big half a flock is next to a whole one
    reach: 112, // from how far away the falcon pushes the flock,
    fast: 108, // and how fast it flees from right beside it, in pixels a second
    cut: 115, // the falcon has to be faster than this to cut the flock in two,
    through: 30, // and go this close to its middle
  };
  const NEED = 0.8; // this share of the birds has to be in
  const HOLD = 1.5; // for so many seconds
  const JOY = 2.2; // seconds between two rounds
  const FINGER = 22; // a finger hides what is under it, so the falcon flies this far above it
  const DUSK = 150; // seconds for the light to go and come back once it is all over,
  const ROOST = { first: 30, every: 100, sleep: 1.5 }; // for the flock to go down into the reeds
  const GREAT = { first: 62, every: 90, long: 8.5 }; // and for the great bird to come again
  const HERON = { first: 12, every: 75, speed: 17 };

  // Low in the sky to high in the sky, while it is light and when it is nearly gone.
  const SKY = [
    ["#f8cf98", "#e0a27c"], ["#f2b67e", "#cc8a6e"], ["#e69e6b", "#b2766a"], ["#d68a62", "#986868"],
    ["#c07e69", "#835e68"], ["#b07b73", "#735768"], ["#a3797c", "#645168"], ["#997682", "#554a66"],
    ["#877086", "#484461"], ["#756885", "#3d3e5b"], ["#646080", "#343854"], ["#555878", "#2c324c"],
    ["#484f6e", "#252c45"], ["#3e4664", "#1f263d"],
  ];
  // Birds, reeds and everything else that stands against it, dark to less dark.
  const INK = [
    ["#141322", "#0c0f1c"], ["#1d1a2c", "#121526"], ["#292438", "#1a1c30"], ["#3a2f45", "#25253c"],
    ["#4e3b4e", "#312e47"], ["#664a56", "#403951"], ["#80595b", "#54455a"],
  ];
  const LIGHT = [["#fffae6", "#fffae6"], ["#f5d391", "#f5d391"], ["#a8664e", "#7c5550"], ["#b9bdd8", "#c9d0ea"]];
  const EMBER = [["#3a1d26", "#3a1d26"], ["#74382f", "#74382f"], ["#c0703f", "#b96a3e"], ["#f0b267", "#f0b267"]]; // birds inside a ring
  const PAINTS = [...SKY, ...INK, ...LIGHT, ...EMBER].map((pair) => pair.map(hex));
  const LAST = SKY.length - 1;
  const BLACK = SKY.length; // the first of the dark ones; BLACK + 6 is the palest
  const WHITE = BLACK + INK.length; // the light itself, then its halo, a lit edge, and moon and star
  const [HALO, EDGE, COLD, WARM] = [WHITE + 1, WHITE + 2, WHITE + 3, WHITE + 4];

  // What a paint becomes behind so many birds: always another paint from the same box.
  const DARKER = [0, 0.24, 0.42, 0.56, 0.67, 0.76, 0.83, 0.89, 0.93, 0.97, 1, 1, 1, 1, 1, 1];
  const behind = new Uint8Array(PAINTS.length * 16);
  for (let p = 0; p < PAINTS.length; p++) {
    for (let k = 1; k < 16; k++) {
      const want = mix(PAINTS[p][0], PAINTS[BLACK][0], DARKER[k]);
      let best = 1e9;
      for (let q = 0; q < WHITE; q++) {
        const [r, g, b] = PAINTS[q][0];
        const off = 2 * (r - want[0]) ** 2 + 4 * (g - want[1]) ** 2 + 3 * (b - want[2]) ** 2;
        if (off < best) [best, behind[p * 16 + k]] = [off, q];
      }
    }
    behind[p * 16] = p;
  }

  // The same for birds inside a ring. The second sixteen are the ones that catch the light.
  const inside = Uint8Array.from({ length: 32 }, (_, k) => WARM + (k > 16 ? 3 : k < 3 ? 2 : k < 7 ? 1 : 0));

  // Where things are, for a window of this shape. `unit` is how big a bird's world is.
  function plan(w, h) {
    const tall = h > w * 1.2;
    const horizon = Math.round(h * 0.68);
    const unit = tall ? 0.72 : clamp(Math.min(h / 300, w / 440), 0.66, 1.25);
    return {
      w, h, tall, horizon, unit,
      glow: w * (tall ? 0.36 : 0.33), // where the sun went down
      church: Math.round(w * (tall ? 0.42 : 0.36)),
      spire: Math.round(tall ? 112 : Math.min(74 * unit, horizon * 0.34)), // how high it is
      roost: w * (tall ? 0.7 : 0.72),
      post: { foot: [w * (tall ? 0.12 : 0.15), lerp(horizon, h, 0.7)], top: [w * (tall ? 0.12 : 0.15) + h * 0.055, horizon - h * 0.045] },
      star: [Math.round(w * 0.79), Math.round(horizon * 0.17)],
      moon: [Math.round(w * 0.14), Math.round(horizon * 0.2)],
      middle: [w * 0.5, horizon * 0.5],
      roam: tall ? [w * 0.24, h * 0.15, 60 * unit] : [w * 0.25, horizon * 0.19, 72 * unit],
    };
  }

  // Calls dot for every pixel of a straight line, both ends included.
  function line(x0, y0, x1, y1, dot) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (let n = 0; n <= steps; n++) dot(lerp(x0, x1, n / steps), lerp(y0, y1, n / steps), n / steps);
  }

  // ---- the sky and the far shore -------------------------------------------
  // A cloud is a long lens with a flat, lit underside. Clouds lie on two sheets that slide by
  // at different speeds; a sheet holds how much darker (or lighter) a cloud makes the sky.
  function cloudSheet(wide, high, clouds) {
    const sheet = new Float32Array(wide * high);
    for (const [cx, cy, long, thick, dark, lit, seed] of clouds) {
      for (let i = 0; i < long; i++) {
        const u = (i / long) * 2 - 1;
        const bulk = Math.pow(1 - u * u, 0.8);
        const up = thick * bulk * (0.55 + 0.75 * Math.abs(noise(i / 26, seed, 0)) + 0.35 * noise(i / 7, seed, 3));
        const under = cy + noise(i / 40, seed, 9) * thick * 0.5;
        const x = (Math.round(cx) + i) % wide;
        for (let y = Math.floor(under - up); y <= under + 1; y++) {
          if (y < 0 || y >= high) continue;
          const deep = (under - y) / Math.max(1, up); // 0 at the bottom, 1 at the top
          sheet[y * wide + x] += deep < 0.18 || up < 1.4 ? -lit * bulk : dark * bulk * (1 - 0.7 * deep * deep);
        }
      }
    }
    return sheet;
  }

  function makeSky(place) {
    const { w, horizon, glow, tall } = place;
    const base = new Uint8Array(w * horizon); // a paint for each pixel
    const plain = new Float32Array(w * horizon);
    for (let y = 0; y < horizon; y++) {
      const up = (horizon - y) / horizon;
      for (let x = 0; x < w; x++) {
        const side = Math.abs(x - glow) / w;
        plain[y * w + x] =
          0.9 + 11.6 * Math.pow(up, 0.9) +
          4.2 * smooth(0.05, 0.85, side) * (1 - up) * (1 - up) -
          1.6 * Math.exp(-((side * 4.5) ** 2 + (up * 6) ** 2));
      }
    }
    const wide = Math.ceil(w * 1.5);
    const r = random(12);
    const lay = (list) =>
      cloudSheet(wide, horizon, list.map(([x, y, long, thick, dark, lit]) =>
        [x * wide, y * horizon, long * Math.max(w, 300), thick * (tall ? 1.2 : horizon / 204), dark, lit, r() * 99]));
    const low = lay([ // across the peach
      [0.0, 0.885, 0.42, 5, 3.6, 1.2], [0.05, 0.8, 0.8, 9, 3.4, 1.6], [0.3, 0.92, 0.34, 3, 3, 1],
      [0.2, 0.735, 0.36, 4, 2.6, 1.3], [0.42, 0.85, 0.5, 6, 3.2, 1.3], [0.6, 0.765, 0.62, 9, 3, 1.5],
      [0.76, 0.9, 0.3, 4, 3, 1],
    ]);
    const high = lay([ // thin ones that still catch the last light
      [0.0, 0.3, 0.6, 5, 0.2, 1.7], [0.12, 0.37, 0.4, 3, 0.2, 1.5], [0.4, 0.16, 0.66, 6, 0.3, 1.5],
      [0.55, 0.23, 0.36, 3, 0.2, 1.3], [0.72, 0.5, 0.5, 4, 0.3, 1.3], [0.25, 0.58, 0.5, 4, 0.4, 1.4],
      [0.86, 0.1, 0.3, 4, 0.2, 1.2],
    ]);

    const shore = new Uint8Array(w * horizon).fill(255);
    const windows = drawShore(place, (x, y, paint) => { // y counts up from the water
      x = Math.round(x);
      y = Math.round(horizon - 1 - y);
      if (x >= 0 && x < w && y >= 0) shore[y * w + x] = paint;
    });

    const row = (y, t) => {
      const [a, b] = [Math.round(t * 0.55), Math.round(t * 0.22)];
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (shore[i] !== 255) {
          base[i] = shore[i];
          continue;
        }
        const v = clamp(plain[i] + low[y * wide + ((x + a) % wide)] + high[y * wide + ((x + b) % wide)], 0, LAST);
        const step = Math.floor(v);
        // mostly flat, with the pattern only where one colour turns into the next
        base[i] = Math.min(LAST, step + ((v - step - 0.5) * 2.3 + 0.5 > BAYER[(y & 7) * 8 + (x & 7)]));
      }
    };
    for (let y = 0; y < horizon; y++) row(y, 0);
    let next = 0;
    return {
      base,
      // somebody lights the candles in the church, once the first ring is done
      light() {
        for (const [x, y] of windows) {
          const i = (horizon - 1 - y) * w + x;
          shore[i] = base[i] = HALO;
        }
      },
      // clouds hardly move, so a few rows a frame are enough
      frame(t) {
        for (let n = 0; n < 3; n++) row((next = (next + 7) % horizon), t);
      },
    };
  }

  // Draws everything on the far side and says where the windows of the church are.
  function drawShore({ w, church, spire, tall, glow, unit }, dot) {
    const [FAR, NEAR] = [BLACK + 6, BLACK + 5];
    const r = random(4);
    for (let x = 0; x < w; x++) {
      const hedge = 2.2 + 7 * Math.max(0, noise(x / 27, 5) - 0.12) + 1.4 * noise(x / 5, 8);
      dot(x, 0, Math.min(5, Math.round((Math.abs(x - glow) / w) * 6))); // mist on the water
      for (let y = 1; y < hedge; y++) dot(x, y, FAR);
    }
    // bare poplars in a row, each a stem with branches that all go up
    const count = tall ? 5 : 9;
    for (let i = 0; i < count; i++) {
      const x = w * (tall ? 0.73 : 0.77) + i * (tall ? 9 : 8.5) + r() * 3;
      const high = 13 + r() * 7 - Math.abs(i - 4) * 0.6;
      for (let y = 1; y < high; y++) {
        dot(x, y, NEAR);
        const room = Math.sin(clamp((y - 3) / (high - 2)) * Math.PI) * 2.2;
        if (y > 3 && room > 0.8 && r() < 0.75) dot(x - 1 - (r() < room - 1.2), y, FAR);
        if (y > 3 && room > 0.8 && r() < 0.75) dot(x + 1 + (r() < room - 1.2), y, FAR);
      }
    }
    // the church on its bank: a long nave, a tower with four pinnacles, and the steeple
    const windows = [];
    const big = clamp(spire / 74, 0.6, 1.4);
    const [half, tower, nave, roof] = [Math.round(4.5 * big), Math.round(spire * 0.46), Math.round(44 * big), Math.round(spire * 0.25)];
    for (let x = -half - 16 * big; x < nave + 14 * big; x++) {
      const bank = 4 * big * (0.6 + noise(x / 7, 3)) * smooth(0, 9, Math.min(x + half + 16 * big, nave + 14 * big - x));
      for (let y = 1; y < 2 + bank; y++) dot(church + x, y, NEAR - 1);
    }
    for (let x = half; x < nave; x++) {
      const eaves = roof * 0.62;
      const top = eaves + Math.min(roof - eaves, (nave - x) * 0.9);
      for (let y = 1; y < top; y++) dot(church + x, y, y > eaves ? FAR : x % 7 === half % 7 ? FAR : NEAR);
      if (x % 7 === (half + 3) % 7 && x < nave - 3) for (let y = Math.round(eaves * 0.35); y < eaves * 0.7; y++) windows.push([church + x, y]);
    }
    for (let y = 1; y <= spire; y++) {
      const wide = y <= tower ? half : Math.max(0.2, (half - 1) * (1 - (y - tower) / (spire - tower)));
      for (let x = -half; x <= half; x++) if (Math.abs(x) <= wide) dot(church + x, y, x > wide - 1.5 - half * 0.25 || y === tower ? FAR : NEAR);
    }
    for (const x of [-half, half]) for (let y = 1; y < 4 * big; y++) dot(church + x, tower + y, NEAR);
    for (const x of [-1, 1]) for (let y = Math.round(tower * 0.7); y < tower * 0.86; y++) windows.push([church + x, y]);
    return windows;
  }

  // ---- the path of the flock -----------------------------------------------
  // The flock is a ribbon that flies along itself. At every moment of the path there is a middle,
  // a direction across (`span`) and a bend, all turning slowly in three dimensions. Seen from the
  // side the ribbon is thin smoke. Where it turns its edge to us or folds over, it goes dark.
  const waves = (t, list) => {
    let sum = 0;
    for (const [much, speed, start] of list) sum += much * Math.sin(speed * t + start);
    return sum;
  };
  const PATH = [ // [how much, how fast, where it starts] for left and right, up and down, near and far
    [[0.86, 0.23, 0.4], [0.32, 0.59, 1.3]],
    [[0.6, 0.37, 2.1], [0.4, 0.73, 0.4], [0.22, 1.21, 0]],
    [[0.8, 0.29, 1.1], [0.4, 0.51, 4]],
  ];
  const TEMPO = 0.82; // how fast it flies along its path
  const NODES = 84;
  const REACH = 16; // seconds of path that are kept
  function makePath({ middle, roam, unit }) {
    const at = new Float32Array(NODES * 18); // middle, span, bend, and how fast each changes
    const point = (now, out, o) => {
      const t = now * TEMPO;
      const turn = 0.52 * t + 1.3 * Math.sin(0.23 * t) + 0.6;
      // where the path is fast the ribbon is stretched, and like dough it gets narrower there
      let fast = 0;
      for (let d = 0; d < 3; d++) {
        const here = roam[d] * waves(t, PATH[d]);
        fast += (roam[d] * waves(t + 0.1, PATH[d]) - here) ** 2;
        out[o + d] = here + (d < 2 ? middle[d] : 0);
      }
      const dough = clamp(1.3 - (Math.sqrt(fast) * 10 * TEMPO) / (62 * unit), 0.45, 1.1);
      const wide = dough * unit * (50 + 19 * Math.sin(0.83 * t + 2) + 10 * Math.sin(0.31 * t));
      const bend = dough * unit * (30 + 16 * Math.sin(0.37 * t));
      out[o + 3] = wide * 0.5 * Math.sin(0.27 * t + 1);
      out[o + 4] = wide * Math.cos(turn);
      out[o + 5] = wide * Math.sin(turn);
      out[o + 6] = bend * Math.sin(0.41 * t);
      out[o + 7] = bend * 0.8 * Math.sin(turn + 0.5);
      out[o + 8] = bend * -Math.cos(turn + 0.5);
    };
    const later = new Float32Array(9);
    return {
      at,
      point,
      frame(t) {
        for (let n = 0; n < NODES; n++) {
          const then = t - (n / (NODES - 1)) * REACH;
          point(then, at, n * 18);
          point(then + 0.05, later, 0);
          for (let k = 0; k < 9; k++) at[n * 18 + 9 + k] = (later[k] - at[n * 18 + k]) * 20;
        }
      },
    };
  }

  // ---- the great bird --------------------------------------------------------
  // The shape the flock takes when the light goes home: a bird from wing tip to wing tip, seen
  // from below. Gives each starling its place in it, in shares of the length of one wing.
  function greatPlaces(count) {
    const r = random(21);
    const places = new Float32Array(count * 2);
    const wrist = [0.42, -0.26];
    for (let i = 0; i < count; i++) {
      const mirror = r() < 0.5 ? -1 : 1;
      const part = r();
      let x, y;
      if (part < 0.09) { // body and head
        const a = r() * TAU;
        const far = Math.sqrt(r());
        [x, y] = r() < 0.2
          ? [Math.cos(a) * far * 0.045, -0.27 + Math.sin(a) * far * 0.06]
          : [Math.cos(a) * far * 0.075, Math.sin(a) * far * 0.22];
      } else if (part < 0.18) { // tail, a fan of five
        const a = (Math.floor(r() * 3) / 2) * 0.5 + r() * 0.1;
        const far = 0.12 + r() * 0.34;
        [x, y] = [Math.sin(a) * far, 0.08 + Math.cos(a) * far];
      } else if (part < 0.55) { // the arm, and the feathers that hang from it
        const a = r();
        const hang = r() * (0.27 - 0.03 * a);
        [x, y] = [lerp(0.05, wrist[0], a) + hang * 0.16, lerp(-0.12, wrist[1], Math.sqrt(a)) + hang];
      } else { // the hand: seven long feathers spread like fingers
        const f = Math.floor(r() * 7);
        const a = -0.22 + f * 0.24 + (r() - 0.5) * 0.03;
        const far = r() * (0.62 - Math.abs(f - 1.5) * 0.045);
        const thick = (r() - 0.5) * 0.05 * (1.15 - far);
        [x, y] = [wrist[0] + Math.cos(a) * far - Math.sin(a) * thick, wrist[1] + Math.sin(a) * far + Math.cos(a) * thick];
      }
      places[i * 2] = x * mirror;
      places[i * 2 + 1] = y;
    }
    return places;
  }

  // ---- the herd --------------------------------------------------------------
  // While there is a puzzle the flock is a small knot of the same kind of ribbon, going round and
  // round a middle that can be pushed about. It comes in one piece or in two halves. The birds
  // further back follow a little later, so the knot has a tail when it moves.
  const TAIL = 0.6; // seconds
  const LONG = 6; // seconds from the first bird to the last, round the knot
  function makeGroup(unit, tau) {
    const spot = new Float32Array(9);
    const later = new Float32Array(9);
    const past = new Float32Array(128); // where the middle was in the last 64 steps
    let now = 0;
    const knot = (t, out, big) => {
      const turn = 0.8 * t + 0.9 * Math.sin(0.31 * t);
      const wide = big * (20 + 7 * Math.sin(0.6 * t));
      const bend = big * 9;
      out[0] = big * (25 * Math.sin(0.93 * t) + 13 * Math.sin(1.71 * t + 1));
      out[1] = big * (19 * Math.sin(0.77 * t + 2) + 11 * Math.sin(1.93 * t));
      out[2] = big * 24 * Math.cos(0.83 * t);
      out[3] = wide * 0.5 * Math.sin(0.5 * t);
      out[4] = wide * Math.cos(turn);
      out[5] = wide * Math.sin(turn);
      out[6] = bend * Math.sin(0.6 * t);
      out[7] = bend * 0.8 * Math.sin(turn + 0.5);
      out[8] = bend * -Math.cos(turn + 0.5);
    };
    const group = {
      on: false, x: 0, y: 0, vx: 0, vy: 0, size: 1, want: 1, fear: 0, home: -1,
      at: new Float32Array(NODES * 18), // the same table as the path of the free flock
      put(x, y) {
        [group.x, group.y, group.vx, group.vy] = [x, y, 0, 0];
        for (let n = 0; n < 128; n += 2) [past[n], past[n + 1]] = [x, y];
      },
      // `table`: whether to work out the whole knot again. Every other step is enough
      step(table) {
        tau += STEP * (1 + 1.3 * group.fear); // frightened birds turn faster
        group.size += (group.want - group.size) * STEP * 2.5;
        now = (now + 1) % 64;
        [past[now * 2], past[now * 2 + 1]] = [group.x, group.y];
        if (!table) return;
        const { at } = group;
        const big = group.size * unit;
        for (let n = 0; n < NODES; n++) {
          const ago = (n / (NODES - 1)) * REACH;
          knot(tau - ago, spot, big);
          knot(tau - ago + 0.05, later, big);
          const o = n * 18;
          const was = ((now - Math.min(62, Math.round(((ago / LONG) * TAIL) / STEP)) + 64) % 64) * 2;
          for (let k = 0; k < 9; k++) {
            at[o + k] = spot[k];
            at[o + 9 + k] = (later[k] - spot[k]) * 20;
          }
          at[o] += past[was];
          at[o + 1] += past[was + 1];
          at[o + 9] += group.vx;
          at[o + 10] += group.vy;
        }
      },
    };
    return group;
  }

  // ---- the birds -----------------------------------------------------------
  const FEEL = {
    home: 3.2, // how hard a bird is pulled to its place in the body
    match: 1.8, // and to the speed the body has there
    neighbours: 7,
    room: 5, // nearer than this is too near
    push: 26,
    copy: 0.8, // how much it turns with its neighbours
    fear: 40, // how far off a single bird feels the falcon, besides what the herd does
    flee: 800,
    rest: 2.4, // seconds before a bird passes on another alarm
  };
  const STEP = 1 / 60;
  const FALL = 5.2; // seconds from the body of the flock down into the reeds

  function makeFlock(place, reduced) {
    const { w, h, horizon, unit, roost, tall } = place;
    const count = Math.round(clamp(BIRDS * unit * unit, 3000, 5400));
    const path = makePath(place);
    const groups = [makeGroup(unit, 20), makeGroup(unit, 57)];
    groups[0].on = true;
    let free = false; // no puzzle any more: it flies its long path over the whole marsh
    const r = random(3);
    const bell = () => (r() + r() + r() + r() - 2) / 1.2;
    const list = () => new Float32Array(count);
    const [X, Y, Z, VX, VY, VZ, AX, AY, AZ] = Array.from({ length: 9 }, list);
    const [lag, side, offX, offY, offZ, beat, alarm, roll] = Array.from({ length: 8 }, list);
    const half = new Uint8Array(count); // which of the two groups
    const asleep = new Uint8Array(count);
    const ghost = new Float32Array(count * GHOSTS * 2);
    for (let i = 0; i < count; i++) {
      const loose = r() < 0.12 ? 3 : 1; // some birds keep less order
      const u = Math.pow(r(), 1.25);
      lag[i] = u + (loose > 1 ? r() * 0.35 : 0);
      side[i] = (r() * 2 - 1) * Math.pow(Math.sin(Math.PI * Math.pow(0.04 + 0.92 * u, 0.7)), 0.55);
      side[i] += 0.085 * Math.sin(side[i] * 9 + u * 5); // closer together in streaks along the body
      offX[i] = bell() * 2.4 * loose * unit;
      offY[i] = bell() * 2.4 * loose * unit;
      offZ[i] = bell() * 4 * loose * unit;
      beat[i] = r();
      alarm[i] = 9;
      for (let g = 0; g < GHOSTS * 2; g++) ghost[i * GHOSTS * 2 + g] = bell() * 4 * loose * unit;
    }

    // ---- where bird i belongs right now: place in goal[0..2], speed in goal[3..5]
    const goal = new Float32Array(6);
    const from = new Float32Array(3);
    const spout = new Float32Array(3);
    const lip = new Float32Array(9); // the path where the first bird left it to go to roost
    const great = greatPlaces(count);
    let [pourAt, riseAt, greatAt] = [Infinity, Infinity, -Infinity];
    let long = 8; // seconds from the first bird to the last
    let clock = 0;
    let truce = false; // when falcon and flock fly together, nobody is afraid
    let grip = 1; // more than 1 where a shape matters more than flying freely
    const aim = (i, t) => {
      grip = 1;
      const bunched = lag[i] + 0.07 * Math.sin(lag[i] * 11 - t * 0.7);
      const f = clamp(((bunched * (free ? long : LONG)) / REACH) * (NODES - 1), 0, NODES - 1.001);
      const n = Math.floor(f);
      const k = f - n, a = free ? path.at : groups[half[i]].at, s = side[i], q = s * s - 0.33;
      for (let d = 0; d < 3; d++) {
        const o = n * 18 + d;
        const p0 = a[o] + a[o + 3] * s + a[o + 6] * q;
        const p1 = a[o + 18] + a[o + 21] * s + a[o + 24] * q;
        const v0 = a[o + 9] + a[o + 12] * s + a[o + 15] * q;
        const v1 = a[o + 27] + a[o + 30] * s + a[o + 33] * q;
        goal[d] = p0 + (p1 - p0) * k;
        goal[d + 3] = v0 + (v1 - v0) * k;
      }
      const drift = t * 0.5 + beat[i] * 40;
      goal[0] += offX[i] + Math.sin(drift) * 3 * unit;
      goal[1] += offY[i] + Math.sin(drift * 0.83) * 3 * unit;
      goal[2] += offZ[i];
      const top = horizon * 0.17; // up there the sky pushes back a little
      if (goal[1] < top) goal[1] = top - (top - goal[1]) * 0.4;
      if (t > pourAt && t < riseAt + waking(i)) pour(i, t);
      if (t < greatAt + GREAT.long + 2) gather(i, t - greatAt);
    };

    // they come up again like smoke, the first ones first
    const waking = (i) => lag[i] * 3.6 + beat[i] * 1.2;

    // To roost, the birds leave the path one after the other where the first one left it, so
    // the whole body runs out of the sky at one place, like water over an edge.
    const pour = (i, t) => {
      const q = (t - pourAt - lag[i] * long - beat[i] * 0.8) / FALL;
      if (q <= 0) return;
      asleep[i] = q >= 1.02 ? 1 : 0;
      const s = side[i];
      for (let d = 0; d < 3; d++) from[d] = lip[d] + lip[d + 3] * s + lip[d + 6] * (s * s - 0.33);
      funnel(i, q + 0.02);
      const x = spout[0], y = spout[1], z = spout[2];
      funnel(i, q);
      goal.set(spout);
      grip = 5;
      goal[3] = (x - spout[0]) / 0.02 / FALL;
      goal[4] = (y - spout[1]) / 0.02 / FALL;
      goal[5] = (z - spout[2]) / 0.02 / FALL;
    };
    const funnel = (i, q) => {
      q = clamp(q);
      const close = smooth(0, 0.42, q);
      const turn = side[i] * 1.5 + q * 7 + beat[i] * 2.5;
      // a wide mouth, a narrow spout that sways like a rope, and a splash of birds at the bottom
      const round = unit * (2 + 26 * Math.pow(1 - q, 4) + 24 * smooth(0.84, 1, q));
      const sway = Math.sin(q * 5 + clock * 0.9) * 13 * unit * q * (1 - q) * 4;
      spout[0] = lerp(from[0], lerp(lip[0], roost, smooth(0.1, 0.9, q)) + sway + Math.cos(turn) * round, close);
      spout[1] = lerp(from[1], horizon + 2, Math.pow(q, 1.4)) + Math.sin(turn) * round * 0.35 * (1 - q);
      spout[2] = lerp(from[2], Math.sin(turn) * round, close);
    };

    // The great bird, `t` seconds after it was called. It beats its wings slowly, and the tips
    // come later than the shoulders.
    const wing = tall ? w * 0.47 : Math.min(w * 0.37, horizon * 0.8);
    const gather = (i, t) => {
      const much = smooth(0, 1.8, t - lag[i] * 1.6) * (1 - smooth(0, 2, t - GREAT.long + 0.5 - beat[i]));
      if (much <= 0) return;
      grip = 1 + 3 * much;
      const x = great[i * 2], y = great[i * 2 + 1], far = Math.abs(x);
      const phase = t * 1.7 - far * 1.0 - 0.6;
      const lift = Math.pow(far, 1.4) * 0.22;
      const gx = w * 0.5 + x * wing * (1 - 0.1 * Math.abs(Math.sin(phase)) * far);
      const gy = horizon * 0.55 + (y - lift * (0.1 + Math.sin(phase))) * wing;
      goal[0] = lerp(goal[0], gx, much);
      goal[1] = lerp(goal[1], gy, much);
      goal[2] = lerp(goal[2], 0, much);
      goal[3] *= 1 - much;
      goal[4] = lerp(goal[4], -lift * Math.cos(phase) * 1.7 * wing, much);
      goal[5] *= 1 - much;
    };

    // ---- neighbours
    // Boxes a little bigger than a bird's view, so its neighbours are in eight of them.
    const box = 12 * unit;
    const [bw, bh, bd] = [Math.ceil(w / box) + 12, Math.ceil(h / box) + 6, 26];
    const starts = new Uint32Array(bw * bh * bd + 1);
    const inBox = new Uint32Array(count);
    const sorted = new Uint16Array(count);
    const cell = (v, shift, size) => clamp(Math.floor(v / box + shift), 0, size - 1);
    function sortIntoBoxes() {
      starts.fill(0);
      for (let i = 0; i < count; i++) {
        const c = asleep[i] ? 0 : (cell(Z[i], 13, bd) * bh + cell(Y[i], 3, bh)) * bw + cell(X[i], 6, bw);
        inBox[i] = c;
        starts[c]++;
      }
      for (let c = 0, sum = 0; c < starts.length; c++) {
        sum += starts[c];
        starts[c] = sum;
      }
      for (let i = count - 1; i >= 0; i--) sorted[--starts[inBox[i]]] = i;
    }

    // What bird i does about its neighbours. This and what follows runs thousands of times a
    // frame, so it is written the plain way, without making any lists.
    const room = FEEL.room * unit;
    const near = room * room;
    function look(i) {
      const x = X[i], y = Y[i], z = Z[i];
      const bx = clamp(Math.floor(x / box + 5.5), 0, bw - 2);
      const by = clamp(Math.floor(y / box + 2.5), 0, bh - 2);
      const bz = clamp(Math.floor(z / box + 12.5), 0, bd - 2);
      let seen = 0, ax = 0, ay = 0, az = 0, vx = 0, vy = 0, vz = 0, scared = false;
      for (let n = 0; n < 8 && seen < FEEL.neighbours; n++) {
        const m = (n + i) & 7; // everyone starts looking in another corner
        const c = ((bz + (m >> 2)) * bh + by + ((m >> 1) & 1)) * bw + bx + (m & 1);
        const end = starts[c + 1];
        for (let s = starts[c]; s < end && seen < FEEL.neighbours; s++) {
          const j = sorted[s];
          const dx = x - X[j], dy = y - Y[j], dz = z - Z[j];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > near || j === i) continue;
          seen++;
          const d = Math.sqrt(d2) + 0.01;
          const push = (FEEL.push * unit * (1 - d / room)) / d;
          ax += dx * push;
          ay += dy * push;
          az += dz * push;
          vx += VX[j];
          vy += VY[j];
          vz += VZ[j];
          if (alarm[j] > 0.02 && alarm[j] < 0.16) scared = true;
        }
      }
      if (seen) {
        ax += (vx / seen - VX[i]) * FEEL.copy;
        ay += (vy / seen - VY[i]) * FEEL.copy;
        az += (vz / seen - VZ[i]) * FEEL.copy;
      }
      AX[i] = ax;
      AY[i] = ay;
      AZ[i] = az;
      if (scared && alarm[i] > FEEL.rest) alarm[i] = 0;
    }

    // ---- two halves
    // Gives the birds of a group their places along the knot again, in the order they had.
    const settle = (g) => {
      const all = [];
      for (let i = 0; i < count; i++) if (half[i] === g) all.push(i);
      all.sort((a, b) => lag[a] - lag[b]);
      all.forEach((i, n) => (lag[i] = Math.pow((n + 0.5) / all.length, 1.25) * (i % 9 ? 1 : 1.25)));
    };

    // ---- one step of time
    let [tick, owed, nextAlarm, nextPour, nextGreat] = [0, 0, 0, 0, 0];
    function plans() {
      if (clock > nextAlarm && !reduced) {
        // now and then a few birds at one end take fright at nothing, and it runs through everybody
        nextAlarm = clock + 5 + r() * 5;
        const end = r() < 0.5 ? 0.1 : 0.75;
        for (let i = 0; i < count; i++) if (Math.abs(lag[i] - end) < 0.025) alarm[i] = 0;
      }
      if (!free) return;
      if (pourAt < Infinity) {
        if (clock > riseAt + 7) {
          asleep.fill(0);
          [pourAt, riseAt] = [Infinity, Infinity];
        }
      } else if (clock > nextGreat) {
        nextGreat = clock + GREAT.every;
        greatAt = clock;
      } else if (clock > nextPour && clock > greatAt + 16) {
        // it begins when the path comes by above the reeds
        path.point(clock, lip, 0);
        if (Math.abs(lip[0] - roost) < 34 * unit && lip[1] > horizon * 0.3) {
          pourAt = clock;
          riseAt = clock + 0.95 * long + FALL + ROOST.sleep;
          nextPour = clock + ROOST.every;
        }
      }
    }

    function step(falcon) {
      clock += STEP;
      long = 7.7 + 1.7 * Math.sin(clock * 0.16 + 1) + 1.1 * Math.sin(clock * 0.35);
      if (!free) for (const g of groups) g.on && g.step(tick % 2 === 0);
      else if (tick % 2 === 0) path.frame(clock);
      plans();
      sortIntoBoxes();
      for (let i = tick % 3; i < count; i += 3) if (!asleep[i]) look(i);
      tick++;
      const gathered = clock < greatAt + GREAT.long + 1;
      const reach = FEEL.fear * unit * falcon.scare;
      const fear = falcon.low > 0.5 && !(truce && gathered);
      const fx = falcon.x, fy = falcon.y;
      if (fear && clock > pourAt + 9 && clock < riseAt && Math.hypot(fx - roost, fy - horizon) < 50 * unit) riseAt = clock;
      for (let i = 0; i < count; i++) {
        aim(i, clock);
        if (asleep[i]) {
          if (clock < riseAt + waking(i)) {
            X[i] = goal[0];
            Y[i] = goal[1];
            Z[i] = goal[2];
            VX[i] = VZ[i] = 0;
            VY[i] = -46 * unit; // ready to go up
            continue;
          }
          asleep[i] = 0;
        }
        const mind = grip > 1 ? 0.25 : 1; // in a shape they fly closer together
        let ax = AX[i] * mind, ay = AY[i] * mind, az = AZ[i] * mind;
        let dx = goal[0] - X[i], dy = goal[1] - Y[i], dz = goal[2] - Z[i];
        const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const firm = Math.sqrt(grip);
        const most = 50 * unit * firm;
        const pull = FEEL.home * grip * (far > most ? most / far : 1);
        const match = FEEL.match * firm;
        ax += dx * pull + (goal[3] - VX[i]) * match;
        ay += dy * pull + (goal[4] - VY[i]) * match;
        az += dz * pull + (goal[5] - VZ[i]) * match;

        if (fear) {
          dx = X[i] - fx;
          dy = Y[i] - fy;
          dz = Z[i] * 0.4;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.1;
          if (d < reach) {
            const much = (FEEL.flee * unit * (1 - d / reach) ** 2) / d;
            ax += dx * much;
            ay += dy * much;
            az += dz * much;
            if (d < reach * 0.5 && alarm[i] > FEEL.rest) alarm[i] = 0;
          }
        }
        alarm[i] += STEP;
        if (alarm[i] < 0.4) {
          // a frightened bird rolls to one side and back
          const jink = (alarm[i] < 0.2 ? 160 : -160) * unit;
          ay += jink;
          az -= jink * 0.5;
        }
        VX[i] += ax * STEP;
        VY[i] += ay * STEP;
        VZ[i] += az * STEP;
        X[i] += VX[i] * STEP;
        Y[i] += VY[i] * STEP;
        Z[i] += VZ[i] * STEP;
        // a bird that turns shows its whole wings
        roll[i] += (Math.sqrt(ax * ax + ay * ay) / (60 * unit) - roll[i]) * 0.12;
      }
    }

    const FAR = 300 * unit;
    return {
      count, groups,
      // everybody in one piece at x, y; `there`: already, instead of flying to it
      start(x, y, there) {
        half.fill(0);
        settle(0);
        groups[1].on = false;
        groups[0].want = 1;
        groups[0].home = -1;
        groups[0].put(x, y);
        if (!there) return;
        groups[0].step(true);
        for (let i = 0; i < count; i++) {
          aim(i, clock);
          [X[i], Y[i], Z[i], VX[i], VY[i], VZ[i]] = goal;
        }
      },
      // in two, along the way the falcon flies: nx, ny points across it
      cut(nx, ny) {
        const [a, b] = groups;
        const across = Array.from({ length: count }, (_, i) => X[i] * nx + Y[i] * ny);
        const middle = [...across].sort((p, q) => p - q)[count >> 1];
        for (let i = 0; i < count; i++) {
          half[i] = across[i] < middle ? 1 : 0;
          alarm[i] = 0;
        }
        b.put(a.x, a.y);
        b.on = true;
        b.size = a.size;
        for (const g of [0, 1]) {
          settle(g);
          groups[g].want = HERD.half;
          groups[g].home = -1;
          groups[g].vx = nx * (g ? -1 : 1) * 190 * unit;
          groups[g].vy = ny * (g ? -1 : 1) * 190 * unit;
        }
      },
      join() {
        const [a, b] = groups;
        if (!b.on) return;
        half.fill(0);
        settle(0);
        [a.x, a.y, a.want, a.home, b.on] = [(a.x + b.x) / 2, (a.y + b.y) / 2, 1, -1, false];
        alarm.fill(0);
      },
      // the puzzle is over: back to the long path
      release(t) {
        free = true;
        half.fill(0);
        nextPour = clock + (t ?? ROOST.first);
        nextGreat = clock + GREAT.first;
        path.frame(clock);
      },
      place() { // everybody at once to where they belong
        for (let i = 0; i < count; i++) {
          aim(i, clock);
          [X[i], Y[i], Z[i], VX[i], VY[i], VZ[i]] = goal;
        }
      },
      gather() { // the great bird, with the falcon in the middle of it
        greatAt = clock;
        truce = true;
      },
      heart: [w * 0.5, horizon * 0.55 - wing * 0.08], // of the great bird
      fright: () => alarm.fill(0),
      set clock(t) { clock = t; },
      frame(dt, falcon) {
        owed += reduced ? dt * 0.6 : dt;
        for (; owed >= STEP - 1e-4; owed -= STEP) step(falcon);
      },
      // Everyone's shadow on the sky: `ink` counts how much bird there is in each pixel, and `warm`
      // is set where that bird is inside a ring. Counts for every ring how many of each half are in.
      draw(ink, warm, rings) {
        let kind = 0;
        const put = (x, y, much) => {
          if (x < 0 || x >= w || y < 0 || y >= horizon) return;
          const p = (y | 0) * w + (x | 0);
          ink[p] += much;
          if (kind > warm[p]) warm[p] = kind;
        };
        // the great bird is darker and has sharper edges
        const since = clock - greatAt;
        const tight = smooth(0.5, 3, since) * (1 - smooth(GREAT.long - 0.5, GREAT.long + 1, since));
        const spread = 1 - 0.35 * tight, copies = 1 + Math.round(2 * tight);
        for (const ring of rings) ring.count = 0;
        for (let i = 0; i < count; i++) {
          if (asleep[i]) continue;
          const size = FAR / (FAR + Z[i]);
          const x = w / 2 + (X[i] - w / 2) * size;
          const y = horizon + (Y[i] - horizon) * size;
          kind = 0;
          for (const ring of rings) {
            const dx = x - ring.x, dy = y - ring.y;
            if (dx * dx + dy * dy > ring.r * ring.r) continue;
            ring.count++;
            kind = beat[i] < 0.24 ? 2 : 1;
          }
          put(x, y, size > 1 ? 3 : 2);
          if (kind) kind = 1;
          if (roll[i] > 1.1 || alarm[i] < 0.4) put(x + 1, y, 2);
          if (size > 1.12) {
            const flap = (clock * 4.5 + beat[i] * 7) % 1;
            const lift = flap < 0.4 ? -1 : flap < 0.7 ? 0 : 1;
            put(x - 1, y + lift, 2);
            put(x + 1, y + lift, 2);
          }
          for (let g = 0; g < GHOSTS; g++) {
            const o = (i * GHOSTS + g) * 2;
            put(x + ghost[o] * size * spread, y + ghost[o + 1] * size * spread, copies);
          }
        }
      },
    };
  }

  // ---- the falcon ----------------------------------------------------------
  // In the air it has weight: it can only turn so fast, so it swings past what it wants and comes
  // round again. With nothing to chase it circles high up, small, and nobody minds it. When the
  // puzzle is over it sits on the old post instead.
  const PERCHED = [ // looking left. o: the pale cheek and breast
    "...###...", "..#####..", ".##o###..", "#..####..", "...####..", "..######.", ".########", ".#o######", ".oo######", ".oo######",
    ".ooo#####", ".#oo#####", "..oo####.", "..#oo###.", "...#####.", "...#.###.", "...#..##.", "......##.", "......##.", ".......#.",
  ];
  function makeFalcon(place) {
    const { w, horizon, unit, post } = place;
    const [px, py] = post.top;
    const FAST = 235 * Math.max(0.8, unit);
    const falcon = { x: w * 0.3, y: horizon * 0.15, vx: 40, vy: 0, out: true, tame: false, low: 0, scare: 1, facing: 1 };
    let [round, flap, bank] = [0, 0, 0];
    return Object.assign(falcon, {
      // to: { x, y, vx, vy } or null if there is nothing to do
      frame(dt, to) {
        const rest = !to && falcon.tame; // to the post
        if (rest && !falcon.out) return;
        falcon.out = true;
        round += dt * (to ? 3.1 : 0.5);
        const { x: tx0, y: ty0, vx: tvx = 0, vy: tvy = 0 } = to || (rest
          ? { x: px, y: py - 5 }
          : { x: w * (0.5 + 0.34 * Math.cos(round)), y: horizon * 0.16 + 9 * unit * Math.sin(round * 2) });
        let [tx, ty] = [tx0, ty0];
        let off = Math.hypot(tx - falcon.x, ty - falcon.y);
        // it comes down only where it is wanted, so that it scares nobody on the way there
        const down = to ? falcon.low > 0.5 || off < 40 * unit : 0;
        falcon.low = clamp(falcon.low + (down ? dt / 0.25 : -dt / 0.45));
        if (to && off < 20 * unit) {
          // there is nothing to stand on up here, so it circles
          tx += Math.cos(round) * 7 * unit;
          ty += Math.sin(round) * 4 * unit;
        }
        if (rest && off < 60) ty += (off - 6) * 0.25; // comes in low and swings up onto the post
        const [dx, dy] = [tx - falcon.x, ty - falcon.y];
        off = Math.hypot(dx, dy) + 0.01;
        const speed = Math.min(FAST * (to ? 1.25 - 0.25 * falcon.low : rest ? 0.6 : 0.5), off * 4.2);
        let ax = ((dx / off) * speed + tvx - falcon.vx) * 7;
        let ay = ((dy / off) * speed + tvy - falcon.vy) * 7;
        const a = Math.hypot(ax, ay);
        const most = 1100 * Math.max(0.8, unit);
        if (a > most) [ax, ay] = [(ax / a) * most, (ay / a) * most];
        falcon.vx += ax * dt;
        falcon.vy += ay * dt;
        falcon.x += falcon.vx * dt;
        falcon.y += falcon.vy * dt;
        const v = Math.hypot(falcon.vx, falcon.vy);
        falcon.scare = 0.72 + 0.5 * (v / FAST);
        if (Math.abs(falcon.vx) > 8) falcon.facing = Math.sign(falcon.vx);
        bank += (clamp((falcon.vx * ay - falcon.vy * ax) / (v + 1) / 500, -1, 1) - bank) * Math.min(1, dt * 7);
        flap += dt * (v > FAST * 0.85 ? 3 : to || rest ? 13 : 2.2);
        if (rest && off < 4) [falcon.out, falcon.x, falcon.y, falcon.vx, falcon.vy] = [false, px, py - 5, 0, 0];
      },
      draw(dot, mine) {
        const { x, y, facing } = falcon;
        if (!falcon.out) {
          PERCHED.forEach((row, j) => [...row].forEach((c, i) => {
            if (c !== ".") dot(px + (facing > 0 ? 4 - i : i - 4), py - 16 + j, c === "#" ? BLACK : BLACK + 5);
          }));
          return;
        }
        // Wings like a scythe, worked out in three dimensions: along the way it flies, across, and up.
        const body = [];
        const put = (a, b) => body.push([Math.round(a), Math.round(b)]);
        const v = Math.hypot(falcon.vx, falcon.vy) + 0.01;
        const [ax, ay] = [falcon.vx / v, falcon.vy / v];
        const glide = v > FAST * 0.85;
        const fold = 1 - 0.25 * smooth(FAST * 0.75, FAST, v);
        const wave = Math.sin(flap) * (glide ? 0.2 : 0.75) - 0.15;
        const big = Math.max(0.9, Math.min(1.2, unit)) * (falcon.tame ? 1 : 0.95 + 0.25 * falcon.low);
        const at = (along, across) => [x + (ax * along + across[0]) * big, y + (ay * along + across[1]) * big];
        for (const s of [-1, 1]) {
          // the wings go towards us and away from us, seen a little from below, and roll with the turn
          const open = 0.5 + 0.4 * Math.abs(bank);
          const lift = wave - s * bank * 0.8;
          const across = (far) => [-ay * s * far * open * fold, (ax * s * open - lift * 0.9) * far * fold];
          const [wx, wy] = at(2.6, across(5)); // the wrist
          const [ex, ey] = at(-5, across(12)); // the tip
          for (let n = 0; n <= 5; n++) {
            const [bx, by] = at(2.4 - n * 0.9, [0, 0]);
            const [mx, my] = [wx - ax * n * 0.75 * big, wy - ay * n * 0.75 * big];
            line(bx, by, mx, my, put);
            if (n < 4) line(mx, my, ex, ey, put);
          }
        }
        line(...at(-7.5, [0, 0]), ...at(4, [0, 0]), put);
        line(...at(-7, [-ay, ax]), ...at(2, [-ay * 0.7, ax * 0.7]), put);
        // everything you can move has a gold edge
        if (mine) {
          for (const [a, b] of body) for (let n = 0; n < 9; n++) dot(a + (n % 3) - 1, b + Math.floor(n / 3) - 1, HALO);
        }
        for (const [a, b] of body) dot(a, b, BLACK);
      },
    });
  }

  // ---- the heron -----------------------------------------------------------
  function drawHeron(x, y, beat, way, dot) {
    const at = (dx, dy) => dot(x + dx * way, y + dy);
    const up = Math.sin(beat);
    y -= up * 1.5; // the body sinks as the wings go up
    line(-7, 1, 5, 0, (dx, dy, u) => { for (let k = 0; k < 1 + 2.6 * Math.sin(Math.PI * u); k++) at(dx, dy + k); });
    line(-7, 2, -17, 4, at); // legs
    line(5, 1, 8, 3, (dx, dy) => { at(dx, dy); at(dx - 1, dy); }); // the neck folded back
    line(8, 3, 9, -1, at);
    line(8, -1, 15, 0, at); // the bill
    for (let n = 0; n < 9; n++) {
      const [ex, ey] = [1 - n * 0.8, -8 * up - 2 + n * 0.25]; // the elbow, then the tip that comes later
      line(4 - n, 0, ex, ey, at);
      line(ex, ey, ex - 4 - n * 0.5, ey - 9 * Math.sin(beat - 0.9) + n * 0.5, at);
    }
  }

  // ---- what stands in the water ----------------------------------------------
  function makeReeds(place) {
    const { w, h, horizon, roost, post, unit, tall } = place;
    const r = random(9);
    // the reed bed where the flock sleeps, in the middle distance: a height for every column
    const bed = new Float32Array(w);
    const shade = Uint8Array.from({ length: w }, (_, x) => BLACK + 3 + (noise(x / 9, 7) + r() * 0.7 > 0.3) + (r() < 0.12));
    const foot = horizon + Math.round(5 * unit);
    for (let x = 0; x < w; x++) {
      const inside = smooth(roost - 70 * unit, roost - 30 * unit, x);
      bed[x] = inside * (6 + 5 * noise(x / 23, 2) + 2 * noise(x / 5, 6) + 3 * r() * r()) * (0.8 + 0.4 * unit);
    }
    // the near ones: stalks in clumps, all bowed the way the wind has blown all winter
    const stalks = [];
    const tufts = Float32Array.from({ length: w }, (_, x) => 6 * Math.pow(r(), 4) * (1 + noise(x / 20, 1)));
    const clump = (x, wide, count, high) => {
      for (let i = 0; i < count; i++) {
        const u = r() * 2 - 1;
        const tallness = high * (1 - 0.55 * Math.abs(u)) * (0.55 + 0.6 * r());
        stalks.push({
          x: x + u * wide, high: tallness, bow: -tallness * (0.1 + 0.22 * r()),
          paint: BLACK + (r() < 0.35), plume: r() < 0.6 ? (11 + r() * 8) * Math.max(0.75, unit) : 0, phase: r() * 6,
          leaves: Array.from({ length: 2 + Math.floor(r() * 3) }, () => [0.25 + r() * 0.5, r() < 0.65 ? -1 : 1, 9 + r() * 14]),
        });
      }
    };
    clump(w * 1.01, w * (tall ? 0.3 : 0.17), tall ? 22 : 40, h * (tall ? 0.3 : 0.5));
    clump(w * -0.01, w * 0.1, 13, h * 0.24);
    clump(w * 0.6, w * 0.045, 6, h * 0.1);

    return {
      draw(t, dot, still) {
        // reed bed and its reflection
        for (let x = 0; x < w; x++) {
          const high = bed[x];
          if (high < 1) continue;
          const sway = Math.round(noise(t * 0.4 - x * 0.03, 4) * 1.4);
          for (let y = 0; y < high; y++) {
            const u = y / high;
            dot(x + (u > 0.6 ? sway : 0), foot - y, u > 0.8 ? shade[x] + 1 : u < 0.3 ? BLACK + 3 : shade[x]);
          }
          for (let y = 1; y < high * 0.9; y++) {
            if (y / high < BAYER[(y & 7) * 8 + (x & 7)] + 0.2) dot(x + Math.round(Math.sin(y * 1.7 + t)), foot + y, BLACK + 3);
          }
        }
        // the old post
        const [[x0, y0], [x1, y1]] = [post.foot, post.top];
        const thick = 6 * Math.max(0.75, unit);
        for (let y = Math.round(y1); y <= y0; y++) {
          const u = (y - y1) / (y0 - y1);
          const x = lerp(x1, x0, u);
          const wide = thick - 1.2 + u * 2.7;
          for (let k = 0; k < wide; k++) {
            if (y - y1 < k * 0.8 - 1.5) continue; // rotted away on one side
            const lit = k > wide - 1.2 && u < 0.75;
            const crack = (k === 1 && y % 29 < 17) || (k === 3 && (y + 9) % 37 < 13);
            dot(x + k - thick / 2, y, lit ? EDGE : crack ? BLACK + 3 : BLACK + (u < 0.6));
          }
        }
        for (let y = 1; y < h - y0; y++) {
          const u = y / (y0 - y1);
          const wave = Math.round(Math.sin(y * 0.9 - t * 1.6) * (0.4 + u * 2));
          for (let k = 0; k < thick + 1; k++) {
            if ((y * 3) % 7 < 5.5 - u * 3) dot(lerp(x0, x1, u) + k - thick / 2 + wave, y0 + y, BLACK + 1);
          }
        }
        // the near reeds
        for (const s of stalks) {
          const gust = still * (noise(t * 0.35 + s.x * 0.012, s.phase * 0.2) * 7 + noise(t * 1.1 + s.phase) * 1.6);
          const at = (u) => s.x + (s.bow + gust * unit) * u * u;
          for (let y = 0; y <= s.high; y++) {
            dot(at(y / s.high), h - y, s.paint);
            if (y < s.high * 0.25) dot(at(y / s.high) + 1, h - y, s.paint);
          }
          for (const [where, way, long] of s.leaves) {
            const [lx, ly] = [at(where), h - s.high * where];
            for (let n = 0; n < long; n++) {
              const v = n / long;
              dot(lx + way * n * 0.75 - v * v * 2, ly - long * 0.75 * v * (1.25 - v), s.paint);
            }
          }
          // the plume leans over like a flag, its strands blown out on one side
          const [tx, ty] = [at(1), h - s.high];
          for (let n = 0; n < s.plume; n++) {
            const v = n / s.plume;
            const [cx, cy] = [tx - n * (0.25 + 0.5 * v), ty - n * (0.95 - 0.55 * v)];
            const strand = (1 + 5 * Math.pow(Math.sin(Math.PI * (0.06 + 0.9 * v)), 0.8)) * (n % 3 ? 1 : 0.6);
            for (let k = 0; k < strand; k++) dot(cx - k * 0.8, cy + k * 0.75, k > strand - 1.3 && n % 4 < 2 ? EDGE : s.paint + 1);
          }
        }
        // the dark they grow out of
        for (let x = 0; x < w; x++) {
          const edge = Math.abs(x / w - 0.42) * 2;
          const high = h * 0.04 * (edge * edge * 2.2 - 0.45) + 3 * noise(x / 9, 3) + tufts[x];
          for (let y = 0; y < high; y++) dot(x, h - 1 - y, BLACK);
        }
      },
    };
  }

  // ---- the puzzle ------------------------------------------------------------
  // Three rounds: where the flock begins and where the rings are, [x, y, radius]. x counts from the
  // steeple, in units, and y goes from the top of the sky to the water.
  function makeRounds({ horizon, unit, tall, church }, safe) {
    const at = (x, y) => [church + x * unit, horizon * y];
    const ring = (x, y, r) => {
      const [a, b] = at(x, y);
      return [a, b, Math.min(r * unit, b - safe.top - 2)];
    };
    if (tall) {
      return [
        { from: at(85, 0.7), rings: [ring(30, 0.34, 72)] },
        { from: at(-60, 0.76), rings: [ring(90, 0.76, 54)] },
        { from: at(20, 0.33), rings: [ring(-63, 0.78, 46), ring(92, 0.7, 46)] },
      ];
    }
    return [
      { from: at(220, 0.52), rings: [ring(103, 0.48, 72)] },
      { from: at(-95, 0.7), rings: [ring(150, 0.66, 54)] },
      { from: at(45, 0.38), rings: [ring(-96, 0.68, 45), ring(178, 0.62, 45)] },
    ];
  }

  function makePuzzle(place, flock, falcon, { from, safe, sing, tell, won }) {
    const { w, horizon, unit, tall, church, spire } = place;
    const rounds = makeRounds(place, safe);
    const { groups } = flock;
    const top = horizon - spire;
    let round = from;
    let rings = [];
    let joy = Infinity; // seconds since a round was solved
    let was = null; // what flies to where during that time: the rings and the flock
    let level = 0; // how much help they asked for
    let [alone, seam, refused, bell] = [0, null, null, 0];
    let pass = null; // the falcon flying through the flock: { way: [[x, y]], fast, close }
    let notice = { text: "", left: 0 }; // what just went wrong, for a few seconds
    let touched = false; // nothing counts before somebody has moved
    const say = (text) => (notice = { text, left: 4 });

    const lay = () => rounds[round].rings.map(([x, y, r]) => ({ x, y, r, count: 0, fill: 0, hold: 0, note: 0, closed: false, over: 0, far: 1 }));
    const zone = (g) => (HERD.size * 0.84 * g.size + 5) * unit; // how near to the steeple they go
    const begin = (there) => {
      flock.start(...rounds[round].from, there);
      rings = lay();
      [alone, seam, refused, pass, notice.left] = [0, null, null, null, 0];
    };
    begin(true);

    // The point of the steeple that is nearest to x, y, and how far it is.
    const nearest = (x, y) => {
      const sy = clamp(y, top, horizon);
      const d = Math.hypot(x - church, y - sy) + 0.01;
      return { d, ax: (x - church) / d, ay: (y - sy) / d };
    };
    // Where a group should fly next to get to a ring: straight there, or over the steeple first.
    function next(g, ring) {
      const far = Math.hypot(ring.x - g.x, ring.y - g.y);
      for (let n = 0; n <= 12; n++) {
        const at = nearest(lerp(g.x, ring.x, n / 12), lerp(g.y, ring.y, n / 12));
        if (at.d > zone(g) || Math.sign(g.x - church) === Math.sign(ring.x - church)) continue;
        const [x, y] = [church, top - zone(g) - 8 * unit];
        // first up, then across
        const low = g.y > y + 10 * unit && Math.abs(g.x - church) > 12 * unit;
        return { x: low ? g.x + Math.sign(church - g.x) * 14 * unit : x + Math.sign(ring.x - church) * 30 * unit, y: low ? y - 10 * unit : y, way: Math.hypot(x - g.x, y - g.y) + Math.hypot(ring.x - x, ring.y - y), low };
      }
      return { x: ring.x, y: ring.y, way: far };
    }
    // Which group belongs to which ring: the shorter way for both together.
    function pairs() {
      if (rings.length === 1) return [[groups[0], rings[0]]];
      if (!groups[1].on) return [];
      const [a, b] = groups;
      const done = a.home >= 0 ? a.home : b.home >= 0 ? 1 - b.home : -1; // the ring of a
      if (done >= 0) return [[a, rings[done]], [b, rings[1 - done]]];
      const way = (g, n) => next(g, rings[n]).way;
      const swap = way(a, 0) + way(b, 1) > way(a, 1) + way(b, 0);
      return [[a, rings[swap ? 1 : 0]], [b, rings[swap ? 0 : 1]]];
    }
    const open = () => pairs().filter(([g, ring]) => !ring.closed);

    function push(g, dt, hunting) {
      let [wx, wy] = [0, 0];
      const [dx, dy] = [g.x - falcon.x, g.y - falcon.y];
      const d = Math.hypot(dx, dy) + 0.01;
      const reach = HERD.reach * unit;
      // those that are in their ring only mind a falcon that flies right into it
      const safeHome = g.home >= 0 && Math.hypot(rings[g.home].x - falcon.x, rings[g.home].y - falcon.y) > rings[g.home].r * 0.7;
      if (hunting && d < reach && !safeHome) {
        // a falcon that shoots through them cuts more than it pushes
        const dive = rings.length > 1 && !groups[1].on && Math.hypot(falcon.vx, falcon.vy) > HERD.cut * unit;
        const v = HERD.fast * unit * Math.pow(1 - d / reach, 1.3) * (dive ? 0.3 : 1);
        // in a ring they feel at home, and are not so easily chased out again
        const snug = rings.some((ring) => Math.hypot(ring.x - g.x, ring.y - g.y) < ring.r * 0.6) ? 0.5 : 1;
        const calm = g.home >= 0 ? 0.3 : snug;
        [wx, wy] = [(dx / d) * v * calm, (dy / d) * v * calm];
      }
      g.fear = Math.hypot(wx, wy) / (HERD.fast * unit);
      // a ring that has most of them already draws in the rest
      for (const [n, ring] of rings.entries()) {
        if (ring.closed && g.home !== n) continue;
        const off = Math.hypot(ring.x - g.x, ring.y - g.y);
        if (off > ring.r * 0.5 || g.fear > 0.25 || (rings.length > 1 && !groups[1].on)) continue;
        const pull = Math.min(1, (16 * unit) / (off + 0.01));
        wx += (ring.x - g.x) * pull;
        wy += (ring.y - g.y) * pull;
      }
      // never near the steeple or low over the land around it
      const at = nearest(g.x, g.y);
      const deep = zone(g) - at.d;
      if (deep > -1) {
        const into = wx * at.ax + wy * at.ay;
        if (into < 0) {
          wx -= into * at.ax;
          wy -= into * at.ay;
          if (into < -14 * unit && touched) refused = { x: g.x, y: g.y, age: refused && refused.age < 1 ? refused.age : 0 };
        }
        wx += at.ax * Math.max(0, deep) * 6;
        wy += at.ay * Math.max(0, deep) * 6;
      }
      const ease = Math.min(1, dt * (g.fear > 0.05 ? 6 : 4));
      g.vx += (wx - g.vx) * ease;
      g.vy += (wy - g.vy) * ease;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      // nor out of the sky or behind the buttons: there is always room for the falcon to come round
      const rim = HERD.size * g.size * unit;
      const [x, y] = [clamp(g.x, rim * 1.3, w - rim * 1.3), clamp(g.y, safe.top + 8 * unit + rim * 0.85, horizon - rim * 0.8)];
      if (x !== g.x) g.vx *= 1 - Math.min(1, dt * 12);
      if (y !== g.y) g.vy *= 1 - Math.min(1, dt * 12);
      g.x += (x - g.x) * Math.min(1, dt * 9);
      g.y += (y - g.y) * Math.min(1, dt * 9);
    }

    function halves(dt, hunting) {
      const [a, b] = groups;
      alone = Math.max(0, alone - dt);
      if (b.on) {
        if (!alone && a.home < 0 && b.home < 0 && Math.hypot(a.x - b.x, a.y - b.y) < HERD.size * 1.05 * unit) {
          flock.join();
          tell("bad");
          alone = 0.8;
        }
        return;
      }
      const speed = Math.hypot(falcon.vx, falcon.vy);
      const off = Math.hypot(a.x - falcon.x, a.y - falcon.y);
      if (!hunting || off > HERD.size * 1.15 * unit) {
        // out again on the other side, and still one flock?
        const { way, fast } = pass || { way: [], fast: 0 };
        const long = way.length && Math.hypot(way.at(-1)[0] - way[0][0], way.at(-1)[1] - way[0][1]);
        if (long > HERD.size * unit && fast > 70 * unit) {
          seam = { way, age: 0, missed: true };
          say("faster, right through the middle");
          tell("bad");
        }
        pass = null;
        return;
      }
      pass ||= { way: [], fast: 0 };
      pass.way.push([falcon.x, falcon.y]);
      if (pass.way.length > 90) pass.way.shift();
      pass.fast = Math.max(pass.fast, speed);
      if (alone || speed < HERD.cut * unit || off > HERD.through * unit) return;
      seam = { way: pass.way, age: 0, missed: false };
      pass = null;
      notice.left = 0;
      flock.cut(-falcon.vy / speed, falcon.vx / speed);
      alone = 1.6;
      tell("good");
      sing(4);
    }

    function fill(ring, n, dt) {
      const split = groups[1].on;
      const needed = flock.count * NEED * (rings.length > 1 ? 0.5 : 1);
      ring.fill += (Math.min(1, ring.count / needed) - ring.fill) * Math.min(1, dt * 12);
      const notes = Math.floor(ring.fill * 6.02);
      if (notes > ring.note && !ring.closed && touched) sing(notes - 1);
      ring.note = notes > ring.note ? notes : Math.min(ring.note, notes + 1);
      // both halves in one ring is no good
      const over = rings.length > 1 && !split && ring.fill > 0.9;
      if (over && ring.over < 1 && ring.over + dt >= 1) tell("bad");
      ring.over = over ? Math.min(1.5, ring.over + dt) : 0;
      if (ring.closed) {
        if (ring.fill > 0.4) return;
        ring.closed = false;
        ring.hold = 0.4;
        for (const g of groups) if (g.home === n) g.home = -1;
      }
      ring.hold = clamp(ring.hold + (ring.fill > 0.985 && !over ? dt / HOLD : -dt / 0.8));
      if (ring.hold < 1) return;
      ring.closed = true;
      for (const g of groups) if (g.on && Math.hypot(g.x - ring.x, g.y - ring.y) < ring.r) g.home = n;
      tell("good");
    }

    // The flock flies to where the next round begins, and the dots of the rings with it.
    function solved() {
      const old = rings;
      round++;
      joy = 0;
      was = { rings: old, groups: groups.map(({ x, y }) => [x, y]) };
      flock.fright();
      if (round === rounds.length) won(old.map(({ x, y, r }) => [x, y, r]));
      else rings = lay();
    }
    function between(dt) {
      joy += dt;
      const p = smooth(0.5, JOY - 0.1, joy);
      const to = rounds[round].from;
      groups.forEach((g, i) => {
        const x = lerp(was.groups[i][0], to[0], p);
        const y = lerp(was.groups[i][1], to[1], p) - Math.sin(p * Math.PI) * 14 * unit;
        [g.vx, g.vy, g.x, g.y] = [(x - g.x) / dt, (y - g.y) / dt, x, y];
        g.fear = 0.7 * Math.sin(Math.min(1, joy) * Math.PI);
      });
      if (joy >= JOY) {
        joy = Infinity;
        for (const g of groups) [g.vx, g.vy, g.home] = [0, 0, -1];
        flock.join();
      }
    }

    // The dots of the rings jump for joy, and then fly to where the next rings will be.
    function drawJoy(t, dot) {
      const glad = smooth(0, 0.3, joy) * (1 - smooth(0.3, 0.8, joy));
      const p = smooth(0.7, JOY - 0.1, joy);
      const n = Math.round((TAU * was.rings[0].r) / 3.4);
      const many = Math.max(was.rings.length, rings.length);
      for (let k = 0; k < many; k++) {
        const [old, now] = [was.rings[k % was.rings.length], rings[k % rings.length]];
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU - Math.PI / 2;
          const late = smooth(0, 1, clamp(p * 1.5 - (i / n) * 0.5));
          const r = lerp(old.r, now.r, late) + 7 * glad;
          const x = lerp(old.x, now.x, late) + Math.cos(a) * r;
          const y = lerp(old.y, now.y, late) + Math.sin(a) * r - Math.sin(late * Math.PI) * 16 * unit;
          dot(x, y, p < 0.1 ? WHITE : HALO);
          dot(x + Math.cos(a), y + Math.sin(a), HALO);
        }
      }
    }

    const over = () => round >= rounds.length;
    const puzzle = {
      get round() { return round; },
      get rings() { return joy < JOY ? was.rings : over() ? [] : rings; },
      frame(dt, hunting, moved) {
        touched ||= moved;
        notice.left -= dt;
        if (over()) return void (joy += dt);
        if (joy < JOY) return between(dt);
        for (const g of groups) if (g.on) push(g, dt, hunting);
        if (rings.length > 1) halves(dt, hunting);
        rings.forEach((ring, n) => fill(ring, n, dt));
        if (rings.every((ring) => ring.closed)) solved();
        bell = Math.max(0, bell - dt);
        if (refused && refused.age === 0 && !bell) {
          tell("bad");
          say("they will not go near the steeple: take them over it");
          bell = 2.5;
        }
      },
      goal() {
        const of = rounds.length;
        if (over()) return { round, of, part: 1 };
        if (!touched) return { round, of, part: 0 };
        if (joy < JOY) return { round: round - 1, of, part: 1 }; // won, and the next one is not there yet
        // how full the rings are, and a little for how near the birds have come
        const start = rounds[round].from;
        let part = rings.length > 1 && groups[1].on ? 0.12 : 0;
        const rest = 1 - (rings.length > 1 ? 0.12 : 0);
        for (const [g, ring] of pairs()) {
          const { way } = next(g, ring);
          // from the furthest they have been, so that every bit of coming back counts
          ring.far = Math.max(ring.far, way, next({ x: start[0], y: start[1], size: g.want }, ring).way);
          part += (rest / rings.length) * 0.45 * clamp(1 - way / ring.far);
        }
        for (const ring of rings) part += (rest / rings.length) * 0.55 * ring.fill;
        return { round, of, part: clamp(part) };
      },
      help(now) {
        level = now;
        if (over() || joy < JOY) return "";
        if (notice.left > 0) return notice.text;
        if (round === 0) {
          return ["you are the falcon: chase them into the ring", "they fly away from the falcon. go behind them, so that away is towards the ring", "put the falcon where the arrow is, and follow them"][now];
        }
        if (round === 1) {
          return [
            "take them over the steeple, into the ring",
            "they will not go near the steeple. push from below until they are higher than it",
            next(groups[0], rings[0]).low ? "put the falcon under them, at the arrow: up they go" : "put the falcon at the arrow, and follow them",
          ][now];
        }
        return [
          groups[1].on ? "push half of the birds into each ring" : "dash through them: half the birds in each ring",
          groups[1].on ? "slow and from behind. a half that is in its ring stays there" : "dive through the middle of them, fast: that cuts the flock in two",
          groups[1].on ? "put the falcon at the arrow and push this half to its ring" : "one quick sweep along the arrow, right through them",
        ][now];
      },
      // for the little hand, and for the arrow: from where to where the falcon should go
      way() {
        if (over() || joy < JOY) return null;
        if (rings.length > 1 && !groups[1].on) {
          // a dash right through them, from the side where the falcon is
          const { x, y } = groups[0];
          const d = Math.hypot(x - falcon.x, y - falcon.y) + 0.01;
          const [dx, dy] = [(x - falcon.x) / d, (y - falcon.y) / d];
          const spot = (far) => [clamp(x + dx * far * unit, 4, w - 4), clamp(y + dy * far * unit, 6, horizon - 6)];
          return { cut: true, x, y, from: spot(-72), to: spot(66) };
        }
        const todo = open()[0];
        if (!todo) return null;
        const [g, ring] = todo;
        const to = next(g, ring);
        const d = Math.hypot(to.x - g.x, to.y - g.y) + 0.01;
        const [dx, dy] = [(to.x - g.x) / d, (to.y - g.y) / d];
        const spot = (far) => [clamp(g.x - dx * far * unit, 4, w - 4), clamp(g.y - dy * far * unit, 6, horizon - 6)];
        return { x: g.x, y: g.y, dx, dy, from: spot(78), to: spot(46) };
      },
      demo(now) {
        const way = puzzle.way();
        if (!way) return null;
        const under = tall ? FINGER : 0; // where the finger has to be for that
        const list = [way.from, way.to];
        if (now === 0) list.push([way.to[0] + way.dx * 30 * unit, way.to[1] + way.dy * 30 * unit]);
        return list.map(([x, y]) => [x, y + under]);
      },
      again() {
        if (over() || joy < JOY) return;
        begin(false);
      },

      // ---- what can be seen of it
      draw(t, dt, ink, dot) {
        if (over() && joy > 0.8) return;
        if (joy < JOY) return drawJoy(t, dot);
        for (const ring of rings) drawRing(ring, t, dot);
        if (seam && (seam.age += dt) < 1.3) {
          // the way the falcon flew: a bright line where it cut, and only dashes where it did not
          if (seam.age < 0.35) seam.way.push([falcon.x, falcon.y]);
          const keep = 1 - smooth(0.6, 1.3, seam.age);
          seam.way.forEach(([x, y], n) => {
            if (!n) return;
            line(...seam.way[n - 1], x, y, (px, py) => {
              if (BAYER[(Math.round(py) & 7) * 8 + (Math.round(px) & 7)] > keep) return;
              const gap = seam.missed && (Math.round(px) + Math.round(py) * 2) % 8 > 3;
              dot(px, py, gap ? EDGE : WHITE);
              dot(px, py + 1, gap ? EDGE : HALO);
            });
          });
        }
        if (refused && (refused.age += dt) < 1.2) {
          // the steeple lights up, and waves go out from it towards the birds
          const sy = clamp(refused.y, top, horizon - 20);
          const turn = Math.atan2(refused.y - sy, refused.x - church);
          const fade = 1 - smooth(0.7, 1.2, refused.age);
          const ray = (x, y, paint) => BAYER[(Math.round(y) & 7) * 8 + (Math.round(x) & 7)] < fade && dot(x, y, paint);
          for (let y = top - 3; y < top + spire * 0.5; y++) {
            const wide = 2 + Math.max(0, y - top) * 0.07;
            for (const s of [-1, 1]) ray(church + s * wide, y, WHITE);
          }
          for (let n = 0; n < 3; n++) {
            const far = (10 + ((refused.age * 14 + n * 8) % 24)) * unit;
            for (let a = -0.9; a <= 0.9; a += 0.8 / far) for (const thick of [0, 1]) ray(church + Math.cos(turn + a) * (far + thick), sy + Math.sin(turn + a) * (far + thick), thick ? HALO : WHITE);
          }
        }
        if (level < 1) return;
        // the way to go, in small moving dots
        for (const [g, ring] of open()) {
          const bend = next(g, ring);
          const stops = [[g.x, g.y], ...(bend.way > Math.hypot(ring.x - g.x, ring.y - g.y) + 1 ? [[church, top - zone(g) - 8 * unit]] : []), [ring.x, ring.y]];
          let left = (t * 14) % 9;
          for (let n = 1; n < stops.length; n++) {
            const [[ax, ay], [bx, by]] = [stops[n - 1], stops[n]];
            const d = Math.hypot(bx - ax, by - ay);
            for (; left < d; left += 9) dot(lerp(ax, bx, left / d), lerp(ay, by, left / d), HALO);
            left -= d;
          }
        }
        const way = level > 1 && puzzle.way();
        if (way) drawArrow(way, t, dot);
      },
    };
    return puzzle;
  }

  // The ring is a dial: gold dashes all round, and as much of it is thick and bright as there are
  // birds in it. Both halves in one ring is too much: then it goes rusty and shakes.
  function drawRing(ring, t, dot) {
    const { x, y, r } = ring;
    const shake = ring.over > 1 ? Math.round(Math.sin(t * 22) * 1.2) : 0;
    const n = Math.round(TAU * r);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU - Math.PI / 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const at = (far, paint) => dot(x + c * (r + far) + shake, y + s * (r + far), paint);
      if (ring.closed) {
        for (let far = -2; far < 2; far++) at(far, HALO); // calm and solid: this one is done
      } else if (i / n < ring.fill - 0.001) {
        at(-1, ring.over ? EDGE : HALO);
        at(0, ring.over ? EDGE : WHITE);
        at(1, ring.over ? EDGE : HALO);
        if (i / n < ring.hold && i % 3) at(-5, WHITE);
      } else if (i % 7 < 5) {
        // a shimmer that goes round slowly
        at(0, Math.sin(a * 3 - t * 1.3) > 0.72 ? WHITE : HALO);
        at(1, HALO);
        at(2, EDGE);
      }
    }
    if (!ring.closed) return;
    // and a tick in a gold seal
    const [sx, sy] = [Math.round(x + r * 0.71), Math.round(y + r * 0.71)];
    for (let j = -7; j <= 7; j++) for (let i = -7; i <= 7; i++) if (Math.hypot(i, j) < 7.4) dot(sx + i, sy + j, Math.hypot(i, j) > 5.8 ? WHITE : HALO);
    for (const [ax, ay, bx, by] of [[-3, 0, -1, 2], [-1, 2, 3, -2]]) line(sx + ax, sy + ay, sx + bx, sy + by, (px, py) => (dot(px, py, BLACK), dot(px, py + 1, BLACK)));
  }
  function drawArrow({ from: [ax, ay], to: [bx, by], cut }, t, dot) {
    const d = Math.hypot(bx - ax, by - ay) + 0.01;
    const [dx, dy] = [(bx - ax) / d, (by - ay) / d];
    const nudge = Math.round(Math.sin(t * 4) * 1.6);
    const long = (cut ? d * 0.32 : d * 0.8) + nudge;
    const [tx, ty] = [ax + dx * long, ay + dy * long];
    if (cut) for (let n = long + 4 + ((t * 20) % 6); n < d; n += 6) dot(ax + dx * n, ay + dy * n, WHITE);
    const both = (x, y) => {
      dot(x, y, WHITE);
      dot(x + 1, y, HALO);
      dot(x, y + 1, HALO);
    };
    line(ax + dx * nudge, ay + dy * nudge, tx, ty, both);
    for (const s of [-1, 1]) line(tx, ty, tx - dx * 5 - dy * s * 5, ty - dy * 5 + dx * s * 5, both);
  }

  // A thin new moon and the first star, once the second ring is done.
  function drawMoon({ w, moon, star, unit }, night, t, ink, dot) {
    const free = (x, y) => ink[y * w + x] < 2;
    const r = Math.round(6 * Math.max(0.8, unit));
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        if (Math.hypot(i, j) > r + 0.2 || Math.hypot(i - r * 0.42, j + r * 0.3) < r * 0.98) continue;
        if (free(moon[0] + i, moon[1] + j)) dot(moon[0] + i, moon[1] + j, night > 0.3 || BAYER[((j & 7) * 8) | (i & 7)] < night * 3 ? WHITE : HALO);
      }
    }
    const [x, y] = star;
    if (night < 0.25 || !free(x, y)) return;
    dot(x, y, COLD);
    if (Math.sin(t * 0.9) > -0.4) for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) dot(x + i, y + j, LAST - 5);
  }

  // The freed light: a small white speck that lights up the wings around it.
  function drawLight(x, y, bright, t, ink, { w, horizon, unit }, dot) {
    const size = Math.max(0.85, unit);
    const air = (2 + 5 * bright + 0.8 * Math.sin(t * 1.7)) * size;
    const wings = (4 + 13 * bright) * size;
    [x, y] = [Math.round(x), Math.round(y)];
    for (let j = Math.ceil(-wings); j <= wings; j++) {
      for (let i = Math.ceil(-wings); i <= wings; i++) {
        const [px, py] = [x + i, y + j];
        if (px < 0 || px >= w || py < 0 || py >= horizon) continue;
        const off = Math.hypot(i, j);
        const mark = BAYER[(py & 7) * 8 + (px & 7)];
        if (1 - off / air > mark * 0.9) dot(px, py, HALO);
        else if (ink[py * w + px] > 2 && (1 - off / wings) * 1.3 > mark + 0.12) dot(px, py, off < wings * 0.45 ? 2 : 4);
      }
    }
    for (const [i, j] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) dot(x + i, y + j, WHITE);
  }

  MOTES.add({
    id: "starlings",
    title: "starlings, before roost",
    glow: "#e8a06c",
    open(canvas, { w, h, reduced, done, from = 0, safe, sing, tell, found }) {
      const pic = screen(canvas);
      const { data } = pic;
      const place = plan(w, h);
      const { horizon, unit } = place;
      const sky = makeSky(place);
      const flock = makeFlock(place, reduced);
      const falcon = makeFalcon(place);
      const reeds = makeReeds(place);
      const deep = h - horizon; // of water
      const squash = (horizon * 0.92) / deep; // it shows nearly the whole sky, so a little flatter
      const ink = new Uint8ClampedArray(w * horizon);
      const warm = new Uint8Array(w * horizon); // 1: this bird is in a ring, 2: and it catches the light
      const colours = new Uint32Array(PAINTS.length);
      const lit = new Uint32Array(behind.length); // [paint, how many birds] -> colour now
      const ember = new Uint32Array(inside.length);

      // When the last ring closes, all the gold dots fly together and are the light.
      let end = null; // { t, sparks }
      const won = (rings) => {
        const sparks = [];
        for (const [x, y, r] of rings) {
          const n = Math.round((TAU * r) / 5);
          for (let i = 0; i < n; i++) sparks.push([x + Math.cos((i / n) * TAU) * r, y + Math.sin((i / n) * TAU) * r, (i / n) * 1.3]);
        }
        end = { t: 0, sparks, free: false };
      };
      const puzzle = done ? null : makePuzzle(place, flock, falcon, { from, safe, sing, tell, won });
      if (done) {
        flock.clock = 104; // a good moment to walk in on
        flock.release();
        flock.place();
        falcon.tame = true;
        [falcon.out, falcon.x, falcon.y] = [false, place.post.top[0], place.post.top[1] - 5];
      }

      let night = done ? 0 : 0.22 * from; // how dark it is
      let lamps = 0; // what is lit by now: 1 the windows, 2 moon and star
      let heron = { from: HERON.first, way: 1 };
      let show = null; // what the little hand is showing just now: { way, t, level }
      let finger = false;
      let had = false; // was there a pointer a moment ago?

      const dot = (x, y, paint) => {
        x = Math.round(x);
        y = Math.round(y);
        if (x >= 0 && x < w && y >= 0 && y < h) data[y * w + x] = colours[paint];
      };
      const mirror = (y) => horizon + (horizon - y) / squash; // where in the water something shows

      // What the falcon flies to. A mouse is there before it presses, a finger is not.
      function wish(pointer) {
        if (pointer && !had) finger = pointer.down;
        had = !!pointer;
        if (end && end.t < GREAT.long && !done) {
          const [x, y] = flock.heart;
          const a = end.t * 2.6;
          return { x: x - Math.cos(a) * 20 * unit, y: y - Math.sin(a) * 9 * unit };
        }
        if (!pointer && show) pointer = shown();
        if (!pointer) return null;
        return { x: pointer.x, y: clamp(pointer.y - (finger ? FINGER : 0), 4, horizon - 5) };
      }

      // Where the page has its little hand (js/main.js, drawHand): the falcon flies along with it, so
      // that one can see who is who.
      function shown() {
        finger = place.tall;
        let left = show.t - 0.6;
        const { way } = show;
        for (let i = 0; i < way.length; i++) {
          const was = way[Math.max(0, i - 1)];
          const long = i ? 0.12 + Math.hypot(way[i][0] - was[0], way[i][1] - was[1]) / 80 : 0.5;
          if (left < long) {
            const k = smooth(0, 1, left / long);
            return { x: lerp(was[0], way[i][0], k), y: lerp(was[1], way[i][1], k) };
          }
          left -= long;
        }
        if (left > 0.4) show = null;
        return { x: way.at(-1)[0], y: way.at(-1)[1] };
      }

      function finale(t, dt) {
        end.t += dt;
        if (end.t > 0.5 && !end.free) {
          end.free = true;
          flock.join();
          flock.release();
          flock.gather();
        }
        const [x, y] = flock.heart;
        let home = 0;
        for (const [sx, sy, late] of end.sparks) {
          const p = smooth(0, 1, clamp((end.t - 0.7 - late) / 1.4));
          if (p === 1) home++;
          else if (!end.found) dot(lerp(sx, x, p) + Math.sin(p * Math.PI) * (sy - y) * 0.5, lerp(sy, y, p) - Math.sin(p * Math.PI) * (sx - x) * 0.3, p > 0 ? WHITE : HALO);
        }
        if (end.found) return;
        if (home) drawLight(x, y, (home / end.sparks.length) * 1.1, t, ink, place, dot);
        if (end.t > 6) {
          end.found = true;
          falcon.tame = true;
          found(x, y);
        }
      }

      return {
        goal: () => puzzle?.goal() || { round: 3, of: 3, part: 1 },
        help: (level) => puzzle?.help(level) || "",
        demo(level) {
        const way = puzzle?.demo(level);
        show = way && { way, t: 0, level };
        return way;
      },
        again: () => puzzle?.again(),
        frame(t, dt, pointer) {
          // it gets darker with every round, and warm again at the end
          if (end?.found && !end.at) end.at = t;
          const calm = done || end?.found;
          const dark = calm ? 0.5 - 0.5 * Math.cos(((t - (end ? end.at : 0)) / DUSK) * TAU) : end ? 0.05 : 0.3 * puzzle.round;
          night += clamp(dark - night, -0.25 * dt, 0.14 * dt);
          for (let p = 0; p < PAINTS.length; p++) colours[p] = pack(mix(PAINTS[p][0], PAINTS[p][1], night));
          for (let n = 0; n < lit.length; n++) lit[n] = colours[behind[n]];
          for (let n = 0; n < ember.length; n++) ember[n] = colours[inside[n]];
          const now = done ? 3 : puzzle.round;
          if (now > 0 && !lamps) sky.light();
          lamps = now;
          sky.frame(t);

          if (pointer) show = null;
          else if (show) show.t += dt;
          const to = wish(pointer);
          falcon.frame(dt, to);
          // the hand only really pushes the birds at the very beginning, and never into the ring
          const real = pointer || (show && !show.level && !puzzle?.rings.some((ring) => ring.count));
          puzzle?.frame(dt, !!real && falcon.low > 0.5, !!pointer);
          flock.frame(dt, falcon);

          ink.fill(0);
          warm.fill(0);
          flock.draw(ink, warm, puzzle?.rings || []);
          const put = (x, y) => {
            [x, y] = [Math.round(x), Math.round(y)];
            if (x < 0 || x >= w || y < 0 || y >= horizon) return;
            ink[y * w + x] = 9;
            warm[y * w + x] = 0;
          };
          if (!calm) heron.from = t + HERON.first; // another dark bird would only confuse
          if (t > heron.from) {
            const x = (t - heron.from) * HERON.speed - 20;
            drawHeron(heron.way > 0 ? x : w - x, horizon - h * 0.07 + Math.sin(t * 0.5) * 2, t * 4.6, heron.way, put);
            if (x > w + 20) heron = { from: t + HERON.every, way: -heron.way };
          }
          if (falcon.out) falcon.draw(put);

          const { base } = sky;
          for (let i = 0; i < ink.length; i++) {
            const k = ink[i] > 15 ? 15 : ink[i];
            data[i] = warm[i] && k ? ember[((warm[i] - 1) << 4) | k] : lit[(base[i] << 4) | k];
          }
          if (lamps > 1) drawMoon(place, night, t, ink, dot);
          puzzle?.draw(t, dt, ink, dot);
          if (end) finale(t, dt);

          // still water: the same picture upside down, a little darker the nearer it is
          for (let y = horizon; y < h; y++) {
            const down = (y - horizon) / deep;
            const wobble = Math.round(Math.sin(y * 1.9 + t * 1.3) * down * 2.4);
            const from = clamp(horizon - 1 - Math.round((y - horizon) * squash + wobble), 0, horizon - 2) * w;
            const shift = Math.round(Math.sin(y * 0.7 - t * 0.9) * (0.4 + down * 1.6));
            // here and there a breath of wind leaves a long pale streak
            const breeze = noise(y * 0.31, t * 0.045, 5) - 0.3;
            const [mid, half] = [w * (0.5 + 0.6 * noise(y * 0.17, t * 0.02, 9)), breeze * w * 0.7];
            for (let x = 0; x < w; x++) {
              const s = from + clamp(x + shift, 0, w - 1);
              const k = Math.min(9, (Math.max(ink[s], ink[s + w]) * 0.8) | 0);
              let p = base[s];
              if (p <= LAST) p = Math.min(LAST, p + ((0.8 + down * 2.2 - (Math.abs(x - mid) < half ? 1.3 : 0) + BAYER[(y & 7) * 8 + (x & 7)]) | 0));
              data[y * w + x] = warm[s] && k ? ember[k] : lit[(p << 4) | k];
            }
          }
          // gold breaks up into a few glints on it
          const glint = (x, y) => {
            if (Math.sin(x * 2.3 + y + t * 1.9) > 0.1) dot(x + Math.round(Math.sin(y * 1.4 + t * 1.2)), mirror(y), HALO);
          };
          for (const { x, y, r, fill, closed } of puzzle?.rings || []) {
            for (let a = 0; a < (closed ? 1 : fill); a += 0.045) glint(x + Math.sin(a * TAU) * r, y - Math.cos(a * TAU) * r);
          }
          if (end && end.t > 2 && !end.found) for (let k = -3; k < 4; k++) glint(flock.heart[0], flock.heart[1] + k * 4);
          reeds.draw(t, dot, reduced ? 0.4 : 1);
          falcon.draw(dot, !falcon.tame);
          pic.show();
        },
      };
    },
  });
})();
