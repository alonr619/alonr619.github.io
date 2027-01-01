// Dusk over a winter marsh, and a few thousand starlings flying as one body before they go to
// roost. Every bird is steered by itself. The body has a path through the air, each bird follows
// it a little later than the bird in front, and around that it minds its nearest neighbours and
// keeps well clear of the falcon, which is the pointer.
//
// The game: one of the birds carries the light. A falcon that dives through the flock where it
// shimmers tears it loose, and one that then stays beside it makes a friend.
(function () {
  const { TAU, clamp, lerp, smooth, random, noise, hex, mix, pack, BAYER, screen } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const BIRDS = 4200; // on a 480 by 300 picture. Smaller pictures get fewer, never under 3000
  const GHOSTS = 4; // birds that only copy a steered one, a few pixels off. They make the smoke
  const DUSK = 150; // seconds for the light to go and come back
  const ROOST = { first: 44, every: 100, sleep: 1.5 }; // seconds
  const HERON = { first: 12, every: 75, speed: 17 };
  const HUNT = { first: 26, every: 44, long: 5 }; // when the falcon goes out by itself
  const GREAT = { every: 80, long: 8.5 }; // the great bird, once the light has been found
  const GAME = {
    reach: 34, // pixels (on a 480 by 300 picture) that count as "through the light"
    dives: 3, // before it stays loose
    beside: 3.6, // seconds wing to wing
    forget: 24, // seconds until one dive is undone again
  };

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
  const PAINTS = [...SKY, ...INK, ...LIGHT].map((pair) => pair.map(hex));
  const LAST = SKY.length - 1;
  const BLACK = SKY.length; // the first of the dark ones; BLACK + 6 is the palest
  const WHITE = BLACK + INK.length; // the light itself, then its halo, a lit edge, and the star
  const [HALO, EDGE, COLD] = [WHITE + 1, WHITE + 2, WHITE + 3];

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

  // Where things are, for a window of this shape. `unit` is how big a bird's world is.
  function plan(w, h) {
    const tall = h > w * 1.2;
    const horizon = Math.round(h * 0.68);
    const unit = tall ? 0.77 : clamp(Math.min(h / 300, w / 440), 0.68, 1.25);
    return {
      w, h, tall, horizon, unit,
      glow: w * (tall ? 0.36 : 0.33), // where the sun went down
      church: Math.round(w * (tall ? 0.52 : 0.415)),
      roost: w * (tall ? 0.7 : 0.69),
      post: { foot: [w * 0.18, lerp(horizon, h, 0.7)], top: [w * 0.18 + h * 0.055, horizon - h * 0.045] },
      star: [Math.round(w * 0.79), Math.round(horizon * 0.17)],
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
    drawShore(place, (x, y, paint) => { // y counts up from the water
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
      // somebody is at home in the church: only after the light was found
      window() {
        for (const y of [8, 9]) shore[(horizon - y) * w + place.church] = base[(horizon - y) * w + place.church] = HALO;
      },
      // clouds hardly move, so a few rows a frame are enough
      frame(t) {
        for (let n = 0; n < 3; n++) row((next = (next + 7) % horizon), t);
      },
    };
  }

  function drawShore({ w, church, tall, glow }, dot) {
    const [FAR, NEAR] = [BLACK + 6, BLACK + 5];
    const r = random(4);
    for (let x = 0; x < w; x++) {
      const hedge = 2.2 + 7 * Math.max(0, noise(x / 27, 5) - 0.12) + 1.4 * noise(x / 5, 8);
      dot(x, 0, Math.min(5, Math.round((Math.abs(x - glow) / w) * 6))); // mist on the water
      for (let y = 1; y < hedge; y++) dot(x, y, FAR);
    }
    // the church: a tower with a spire, and the long roof of the nave
    for (let y = 1; y < 22; y++) {
      const half = y < 11 ? 2 : (22 - y) * 0.2;
      for (let x = -2; x <= 2; x++) if (Math.abs(x) <= half) dot(church + x, y, x > -2 ? NEAR : FAR);
    }
    for (let y = 1; y < 8; y++) for (let x = 3; x < 15 - Math.max(0, y - 4); x++) dot(church + x, y, NEAR);
    dot(church + 11, 8, NEAR);
    // bare poplars in a row, each a stem with branches that all go up
    const count = tall ? 5 : 9;
    for (let i = 0; i < count; i++) {
      const x = w * (tall ? 0.7 : 0.77) + i * (tall ? 9 : 8.5) + r() * 3;
      const high = 13 + r() * 7 - Math.abs(i - 4) * 0.6;
      for (let y = 1; y < high; y++) {
        dot(x, y, NEAR);
        const room = Math.sin(clamp((y - 3) / (high - 2)) * Math.PI) * 2.2;
        if (y > 3 && room > 0.8 && r() < 0.75) dot(x - 1 - (r() < room - 1.2), y, FAR);
        if (y > 3 && room > 0.8 && r() < 0.75) dot(x + 1 + (r() < room - 1.2), y, FAR);
      }
    }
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

  // ---- the birds -----------------------------------------------------------
  const FEEL = { // pixels are those of a 480 by 300 picture
    home: 3.2, // how hard a bird is pulled to its place in the body
    match: 1.8, // and to the speed the body has there
    neighbours: 7,
    room: 5, // pixels: nearer than this is too near
    push: 26,
    copy: 0.8, // how much it turns with its neighbours
    fear: 46, // pixels: how far the falcon is felt
    flee: 900,
    rest: 2.4, // seconds before a bird passes on another alarm
  };
  const STEP = 1 / 60;
  const FALL = 5.2; // seconds from the body of the flock down into the reeds

  function makeFlock(place, reduced) {
    const { w, h, horizon, unit, roost, tall } = place;
    const count = Math.round(clamp(BIRDS * unit * unit, 3000, 5400));
    const path = makePath(place);
    const r = random(3);
    const bell = () => (r() + r() + r() + r() - 2) / 1.2;
    const list = () => new Float32Array(count);
    const [X, Y, Z, VX, VY, VZ, AX, AY, AZ] = Array.from({ length: 9 }, list);
    const [lag, side, offX, offY, offZ, beat, alarm, roll] = Array.from({ length: 8 }, list);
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

    // Bird 0 carries the light. A few others stay with it when it is torn loose.
    const FRIENDS = 9;
    [lag[0], side[0], offX[0], offY[0], offZ[0]] = [0.42, 0.1, 0, 0, 0];
    for (let i = 1; i < FRIENDS; i++) {
      lag[i] = 0.42 + (r() - 0.5) * 0.06;
      side[i] = 0.1 + (r() - 0.5) * 0.3;
    }
    // where it is, how loose it is (0 or 1), and how much the whole flock leans towards it
    const light = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, loose: 0, call: 0 };

    // ---- where bird i belongs right now: place in goal[0..2], speed in goal[3..5]
    const goal = new Float32Array(6);
    const from = new Float32Array(3);
    const spout = new Float32Array(3);
    const lip = new Float32Array(9); // the path where the first bird left it to go to roost
    const lean = [0, 0];
    const great = greatPlaces(count);
    let [pourAt, riseAt, greatAt] = [Infinity, Infinity, -Infinity];
    let long = 8; // seconds from the first bird to the last
    let clock = 0;
    let truce = false; // when falcon and starling fly together, nobody is afraid
    let grip = 1; // more than 1 where a shape matters more than flying freely
    const aim = (i, t) => {
      grip = 1;
      const bunched = lag[i] + 0.07 * Math.sin(lag[i] * 11 - t * 0.7);
      const f = clamp(((bunched * long) / REACH) * (NODES - 1), 0, NODES - 1.001);
      const n = Math.floor(f);
      const k = f - n, a = path.at, s = side[i], q = s * s - 0.33;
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
      goal[0] += offX[i] + Math.sin(drift) * 3 * unit + lean[0];
      goal[1] += offY[i] + Math.sin(drift * 0.83) * 3 * unit + lean[1];
      goal[2] += offZ[i];
      const top = horizon * 0.17; // up there the sky pushes back a little
      if (goal[1] < top) goal[1] = top - (top - goal[1]) * 0.4;
      if (t > pourAt && t < riseAt + waking(i)) pour(i, t);
      if (t < greatAt + GREAT.long + 2) gather(i, t - greatAt);
      if (light.loose && i < FRIENDS) {
        const o = i * GHOSTS * 2;
        grip = 3;
        goal[0] = light.x - light.vx * i * 0.05 + ghost[o] * 1.4;
        goal[1] = light.y - light.vy * i * 0.05 + ghost[o + 1] * 1.4;
        goal[2] = light.z + ghost[o + 2];
        goal[3] = light.vx;
        goal[4] = light.vy;
        goal[5] = light.vz;
      }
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

    // ---- one step of time
    let [tick, owed, nextAlarm, nextPour] = [0, 0, 0, 0];
    function plans(busy) {
      if (pourAt < Infinity) {
        if (clock > riseAt + 7) {
          asleep.fill(0);
          [pourAt, riseAt] = [Infinity, Infinity];
        }
      } else if (clock > nextPour && !busy && clock > greatAt + 16) {
        // it begins when the path comes by above the reeds
        path.point(clock, lip, 0);
        if (Math.abs(lip[0] - roost) < 34 * unit && lip[1] > horizon * 0.3) {
          pourAt = clock;
          riseAt = clock + 0.95 * long + FALL + ROOST.sleep;
          nextPour = clock + ROOST.every;
        }
      }
      if (clock > nextAlarm && !reduced) {
        // now and then a few birds at one end take fright at nothing, and it runs through everybody
        nextAlarm = clock + 5 + r() * 5;
        const end = r() < 0.5 ? 0.1 : 0.75;
        for (let i = 0; i < count; i++) if (Math.abs(lag[i] - end) < 0.025) alarm[i] = 0;
      }
    }

    function step(falcon, busy) {
      clock += STEP;
      long = 7.7 + 1.7 * Math.sin(clock * 0.16 + 1) + 1.1 * Math.sin(clock * 0.35);
      if (tick % 2 === 0) path.frame(clock);
      plans(busy);
      sortIntoBoxes();
      for (let i = tick % 3; i < count; i += 3) if (!asleep[i]) look(i);
      tick++;
      const gathered = clock < greatAt + GREAT.long + 1;
      const reach = FEEL.fear * unit * falcon.scare;
      const fear = falcon.out && !(truce && gathered);
      // where the falcon is, at the depth it is at
      const size = 300 / (300 + falcon.z / unit);
      const fx = w / 2 + (falcon.x - w / 2) / size, fy = horizon + (falcon.y - horizon) / size, fz = falcon.z;
      if (fear && clock > pourAt + 9 && clock < riseAt && Math.hypot(fx - roost, fy - horizon) < 50 * unit) riseAt = clock;
      for (let i = light.loose ? 1 : 0; i < count; i++) {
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
          dz = (Z[i] - fz) * 0.6;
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
    const flock = {
      light,
      heart: [w * 0.5, horizon * 0.55 - wing * 0.08], // of the great bird
      get down() { return pourAt < Infinity; }, // on the way to the reeds, in them or coming up
      start(t) {
        clock = t;
        nextPour = t + ROOST.first;
        nextAlarm = t + 3;
        path.frame(t);
        for (let i = 0; i < count; i++) {
          aim(i, t);
          [X[i], Y[i], Z[i], VX[i], VY[i], VZ[i]] = goal;
        }
      },
      gather(together) {
        greatAt = clock;
        truce = !!together;
        riseAt = Math.min(riseAt, clock); // in case they were asleep
      },
      // everybody near the light takes fright at once
      fright() {
        for (let i = 0; i < count; i++) if (Math.abs(lag[i] - lag[0]) < 0.05) alarm[i] = 0;
      },
      frame(dt, falcon, busy) {
        // everybody leans a little towards the light once it has found company
        for (const [d, to] of [[0, light.x - w * 0.5], [1, light.y - horizon * 0.5]]) {
          lean[d] += (to * light.call - lean[d]) * dt * 0.8;
        }
        owed += reduced ? dt * 0.6 : dt;
        for (; owed >= STEP - 1e-4; owed -= STEP) step(falcon, busy);
        if (light.loose) [X[0], Y[0], Z[0], VX[0], VY[0], VZ[0]] = [light.x, light.y, light.z, light.vx, light.vy, light.vz];
        else [light.x, light.y, light.z, light.vx, light.vy, light.vz] = [X[0], Y[0], Z[0], VX[0], VY[0], VZ[0]];
      },
      // where bird 0 would be if it were with the others
      home() {
        const was = light.loose;
        light.loose = 0;
        aim(0, clock);
        light.loose = was;
        return goal;
      },
      asleep: () => asleep[0] && !light.loose,
      // how far away the birds around x, y are
      depth(x, y, was) {
        let [sum, seen] = [0, 0];
        for (let i = 0; i < count; i += 5) {
          if (Math.abs(X[i] - x) < 26 && Math.abs(Y[i] - y) < 26) {
            sum += Z[i];
            seen++;
          }
        }
        return seen > 2 ? sum / seen : was;
      },
      middle() {
        let [x, y, n] = [0, 0, 0];
        for (let i = 0; i < count; i += 16) {
          x += X[i];
          y += Y[i];
          n++;
        }
        return [x / n, y / n];
      },
      // from the air to the picture
      see(x, y, z) {
        const size = FAR / (FAR + z);
        return [w / 2 + (x - w / 2) * size, horizon + (y - horizon) * size];
      },
      // Everyone's shadow on the sky: `ink` counts how much bird there is in each pixel.
      draw(ink) {
        const put = (x, y, much) => {
          if (x >= 0 && x < w && y >= 0 && y < horizon) ink[(y | 0) * w + (x | 0)] += much;
        };
        // the great bird is darker and has sharper edges
        const since = clock - greatAt;
        const tight = smooth(0.5, 3, since) * (1 - smooth(GREAT.long - 0.5, GREAT.long + 1, since));
        const [spread, copies] = [1 - 0.35 * tight, 1 + Math.round(2 * tight)];
        for (let i = 0; i < count; i++) {
          if (asleep[i]) continue;
          const size = FAR / (FAR + Z[i]);
          const x = w / 2 + (X[i] - w / 2) * size;
          const y = horizon + (Y[i] - horizon) * size;
          put(x, y, size > 1 ? 3 : 2);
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
    return flock;
  }

  // ---- the falcon ----------------------------------------------------------
  // It sits on the old post until there is something to fly to. In the air it has weight: it
  // can only turn so fast, so it swings past what it wants and comes round again.
  const PERCHED = [ // looking left. o: the pale cheek and breast
    "...###...", "..#####..", ".##o###..", "#..####..", "...####..", "..######.", ".########", ".#o######", ".oo######", ".oo######",
    ".ooo#####", ".#oo#####", "..oo####.", "..#oo###.", "...#####.", "...#.###.", "...#..##.", "......##.", "......##.", ".......#.",
  ];
  function makeFalcon(place) {
    const { unit, post } = place;
    const [px, py] = post.top;
    const FAST = 225 * Math.max(0.8, unit);
    const falcon = { x: px, y: py - 5, z: 0, vx: 0, vy: 0, out: false, scare: 1, rush: 0, facing: 1 };
    let [round, flap, bank] = [0, 0, 0];
    return Object.assign(falcon, {
      // to: { x, y, vx, vy } or null to go home
      frame(dt, to) {
        falcon.rush = Math.max(0, falcon.rush - dt);
        if (!to && !falcon.out) return;
        falcon.out = true;
        round += dt * 3.1;
        let [tx, ty, tvx, tvy] = to ? [to.x, to.y, to.vx || 0, to.vy || 0] : [px, py - 5, 0, 0];
        let off = Math.hypot(tx - falcon.x, ty - falcon.y);
        if (to && off < 40) {
          // there is nothing to stand on up here, so it circles
          tx += Math.cos(round) * 15 * unit;
          ty += Math.sin(round) * 8 * unit;
        }
        if (!to && off < 60) ty += (off - 6) * 0.25; // comes in low and swings up onto the post
        const [dx, dy] = [tx - falcon.x, ty - falcon.y];
        off = Math.hypot(dx, dy) + 0.01;
        const speed = Math.min(FAST * (falcon.rush ? 1.5 : to ? 1 : 0.6), off * 3.2);
        let ax = ((dx / off) * speed + tvx - falcon.vx) * 5.5;
        let ay = ((dy / off) * speed + tvy - falcon.vy) * 5.5;
        const a = Math.hypot(ax, ay);
        const most = 760 * Math.max(0.8, unit) * (falcon.rush ? 1.6 : 1);
        if (a > most) [ax, ay] = [(ax / a) * most, (ay / a) * most];
        falcon.vx += ax * dt;
        falcon.vy += ay * dt;
        falcon.x += falcon.vx * dt;
        falcon.y += falcon.vy * dt;
        const v = Math.hypot(falcon.vx, falcon.vy);
        falcon.scare = (0.72 + 0.5 * (v / FAST)) * (falcon.rush ? 1.4 : 1);
        if (Math.abs(falcon.vx) > 8) falcon.facing = Math.sign(falcon.vx);
        bank += (clamp((falcon.vx * ay - falcon.vy * ax) / (v + 1) / 500, -1, 1) - bank) * Math.min(1, dt * 7);
        flap += dt * (falcon.rush || v > FAST * 0.85 ? 3 : 13 + 5 * clamp(-falcon.vy / 60, 0, 1));
        if (!to && off < 4) [falcon.out, falcon.x, falcon.y, falcon.vx, falcon.vy] = [false, px, py - 5, 0, 0];
      },
      draw(dot) {
        const { x, y, facing } = falcon;
        if (!falcon.out) {
          PERCHED.forEach((row, j) => [...row].forEach((c, i) => {
            if (c !== ".") dot(px + (facing > 0 ? 4 - i : i - 4), py - 16 + j, c === "#" ? BLACK : BLACK + 5);
          }));
          return;
        }
        // Wings like a scythe, worked out in three dimensions: along the way it flies, across, and up.
        const put = (a, b) => dot(a, b, BLACK);
        const v = Math.hypot(falcon.vx, falcon.vy) + 0.01;
        const [ax, ay] = [falcon.vx / v, falcon.vy / v];
        const glide = falcon.rush || v > FAST * 0.85;
        const fold = falcon.rush ? 0.5 : 1 - 0.25 * smooth(FAST * 0.75, FAST, v);
        const wave = Math.sin(flap) * (glide ? 0.2 : 0.75) - 0.15;
        const big = Math.max(0.85, Math.min(1.2, unit));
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

  // ---- the lost light ------------------------------------------------------
  // It is bird 0 of the flock. Each dive through it tears it loose for a while, and the third
  // time it stays out. Then it swerves and tires, until the falcon has been beside it for long
  // enough. After that nobody is hunting any more.
  function makeLight(place, flock, falcon, found) {
    const { w, horizon, unit } = place;
    const { light } = flock;
    // how many times it was torn loose, seconds it stays out, how close you two are from 0 to 1,
    // seconds until the next dive counts, and how tired it is
    const reach = Math.max(GAME.reach * unit, 26);
    let [dives, free, bond, wait, tired] = [0, 0, 0, 0, 0];
    let [cover, bright, climb, gone] = [1, 0, -1, false];
    const trail = [];

    const fly = (t, dt, tx, ty, speed, hunted) => {
      const [dx, dy] = [tx - light.x, ty - light.y];
      const off = Math.hypot(dx, dy) + 0.01;
      const go = Math.min(speed, off * 1.6);
      let [ax, ay] = [((dx / off) * go - light.vx) * 2.4, ((dy / off) * go - light.vy) * 2.4];
      const [fx, fy] = [light.x - falcon.x, light.y - falcon.y];
      const near = Math.hypot(fx, fy) + 0.01;
      if (hunted && near < 75 * unit) {
        const flee = 420 * unit * (1 - near / (75 * unit)) * (1 - 0.9 * tired);
        ax += (fx / near) * flee;
        ay += (fy / near) * flee;
        // a swerve every now and then
        const v = Math.hypot(light.vx, light.vy) + 1;
        const swerve = Math.sin(t * 2.6) * 190 * unit * (1 - tired);
        ax += (-light.vy / v) * swerve;
        ay += (light.vx / v) * swerve;
      }
      // back in from the edges of the sky
      const rim = 34 * unit;
      ax += (Math.max(0, rim - light.x) - Math.max(0, light.x - w + rim)) * 14;
      ay += (Math.max(0, rim - light.y) - Math.max(0, light.y - horizon + rim)) * 14;
      light.vx += ax * dt;
      light.vy += ay * dt;
      light.vz += (-light.z * 3 - light.vz * 3) * dt;
      light.x += light.vx * dt;
      light.y += light.vy * dt;
      light.z += light.vz * dt;
    };

    return {
      get busy() { return dives > 0 || climb >= 0; },
      get climbing() { return climb >= 0 && climb < GREAT.long; },
      get gone() { return gone; },
      get loose() { return light.loose > 0 && climb < 0; },
      get warm() { return climb >= 0 ? smooth(0, 3, climb) * (1 - smooth(GREAT.long, GREAT.long + 6, climb)) : 0; },
      frame(t, dt, hunting) {
        if (gone) {
          climb += dt;
          return;
        }
        wait = Math.max(0, wait - dt);
        free = Math.max(0, free - dt);
        const [sx, sy] = flock.see(light.x, light.y, light.z);
        const near = Math.hypot(sx - falcon.x, sy - falcon.y);
        const speed = Math.hypot(falcon.vx, falcon.vy);

        if (climb >= 0) {
          // up together, wing to wing, and the flock after them
          climb += dt;
          const up = smooth(0, 3, climb);
          const round = climb * 3.2;
          const wide = lerp(10, 5, up) * unit;
          const [cx, cy] = flock.heart;
          const [mx, my] = [lerp(light.fromX, cx, up) + Math.cos(round) * wide * 1.6, lerp(light.fromY, cy, up) + Math.sin(round) * wide * 0.7];
          [light.vx, light.vy] = [(mx - light.x) * 6, (my - light.y) * 6];
          light.x += light.vx * dt;
          light.y += light.vy * dt;
          light.z *= 1 - dt * 2;
          light.call = 1 - up;
          if (climb > 6.4) {
            gone = true;
            light.loose = 0;
            light.call = 0;
            found(light.x, light.y);
          }
          return;
        }

        if (hunting && !wait && near < reach && speed > 70 * unit && !flock.asleep() && dives < GAME.dives) {
          dives = Math.min(GAME.dives, Math.ceil(dives - 0.5) + 1); // half forgotten still counts
          free = 1.4 + dives * 1.3;
          wait = free + 1.5; // it has to be among the others again before it can be torn loose again
          light.loose = 1;
          // thrown out sideways, away from where the falcon came from
          const kick = 110 * unit;
          light.vx += (falcon.vx / speed) * kick * 0.6;
          light.vy += (falcon.vy / speed) * kick * 0.6 - kick * 0.4;
          flock.fright();
        }
        if (!wait && (!hunting || near > 90 * unit)) dives = Math.max(0, dives - dt / GAME.forget);

        if (light.loose) {
          const out = free > 0 || dives > GAME.dives - 1;
          if (out) {
            // to the part of the sky where the others are not
            const [mx] = flock.middle();
            const tx = w * 0.5 + clamp(w * 0.5 - mx, -w * 0.25, w * 0.25) * 1.1 + Math.sin(t * 0.7) * 40 * unit;
            fly(t, dt, tx, horizon * 0.45 + Math.sin(t * 0.9) * 34 * unit, 92 * unit, hunting);
          } else {
            const home = flock.home();
            fly(t, dt, home[0] + home[3] * 0.4, home[1] + home[4] * 0.4, 130 * unit, false);
            if (Math.hypot(home[0] - light.x, home[1] - light.y) < 9 * unit) light.loose = 0;
          }
          const beside = hunting && near < reach * 1.25;
          // before the third dive it only gets a little used to you
          if (beside && (out || bond > 0)) bond = Math.max(bond, Math.min(dives > GAME.dives - 1 ? 1 : 0.12 * dives, bond + dt / GAME.beside));
          else bond = Math.max(0, bond - dt / 9);
        } else bond = Math.max(0, bond - dt / 9);
        tired = Math.max(tired - dt / 12, bond);
        light.call = 0.35 * bond;
        if (bond >= 1) {
          climb = 0;
          [light.fromX, light.fromY] = [light.x, light.y];
          flock.gather(true);
        }
      },

      draw(t, dt, ink, dot) {
        if (gone || flock.asleep()) {
          bright = 0.1;
          return;
        }
        const [x, y] = flock.see(light.x, light.y, light.z).map(Math.round);
        // how many birds are in front of it, taken slowly so that it glimmers and does not flicker
        let sum = 0;
        for (let j = -2; j <= 2; j++) {
          for (let i = -2; i <= 2; i++) {
            const at = (y + j) * w + x + i;
            if (x + i >= 0 && x + i < w && y + j >= 0 && y + j < horizon) sum += Math.min(4, ink[at]);
          }
        }
        cover += (clamp(sum / 60) - cover) * Math.min(1, dt * 3);
        const breath = 0.5 + 0.5 * Math.sin(t * 1.7);
        const want = climb >= 0 ? 1.3 : light.loose ? 0.62 + 0.12 * dives + 0.4 * bond : 0.5 - 0.3 * cover + 0.1 * dives;
        bright += (want - bright) * Math.min(1, dt * 2.5);

        // it lights up the wings of the birds around it, and the air close by
        const size = Math.max(0.85, unit);
        const air = (2.5 + 3.2 * bright + 0.8 * breath) * size;
        const wings = (5 + 9 * bright) * size;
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
        // a thread of light behind it, longer the closer you two are
        trail.push([x, y]);
        if (trail.length > 46) trail.shift();
        const long = climb >= 0 ? 46 : bond * 40;
        for (let n = 1; n < long && n < trail.length; n++) {
          const [px, py] = trail[trail.length - 1 - n];
          if (1 - n / long > BAYER[(py & 7) * 8 + (px & 7)]) dot(px, py, HALO);
        }
        if (bright > 0.45) for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) dot(x + i, y + j, bright > 0.75 || i > 0 ? WHITE : HALO);
        dot(x, y, bright > 0.18 + 0.1 * breath ? WHITE : HALO);
      },

      // while the flock sleeps, a glimmer between the stems
      glimmer(t, dot) {
        if (gone || !flock.asleep()) return;
        const breath = Math.sin(t * 1.7);
        const [x, y] = [place.roost, horizon + 2];
        if (breath > -0.7) dot(x, y, breath > 0.5 ? WHITE : HALO);
        if (breath > 0) for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) dot(x + i, y + j, breath > 0.6 ? HALO : EDGE);
      },
    };
  }

  MOTES.add({
    id: "starlings",
    title: "starlings, before roost",
    hint: "one of them is not afraid enough",
    glow: "#e8a06c",
    open(canvas, { w, h, reduced, done, found }) {
      const pic = screen(canvas);
      const { data } = pic;
      const place = plan(w, h);
      const { horizon, unit } = place;
      const sky = makeSky(place);
      const flock = makeFlock(place, reduced);
      const falcon = makeFalcon(place);
      const reeds = makeReeds(place);
      const light = done ? null : makeLight(place, flock, falcon, (x, y) => {
        sky.window();
        found?.(x, y);
      });
      if (done) sky.window();
      const deep = h - horizon; // of water
      const squash = (horizon * 0.92) / deep; // it shows nearly the whole sky, so a little flatter
      const ink = new Uint8ClampedArray(w * horizon);
      const colours = new Uint32Array(PAINTS.length);
      const lit = new Uint32Array(behind.length); // [paint, how many birds] -> colour now
      flock.start(104); // a good moment to walk in on

      let last = null; // where the pointer was, and how long ago
      let away = 9;
      let huntUntil = 0;
      let nextHunt = HUNT.first;
      let nextGreat = done ? 35 : Infinity;
      let heron = { from: HERON.first, way: 1 };

      // What the falcon flies to: the pointer, its own idea of a hunt, or nothing.
      function wish(t, dt, pointer) {
        if (pointer) {
          last = { x: pointer.x, y: Math.min(pointer.y, horizon - 6) };
          away = 0;
          nextHunt = Math.max(nextHunt, t + 20);
          if (light?.loose) {
            // close to the light it helps, so that staying beside it is a pleasure
            const [lx, ly] = flock.see(flock.light.x, flock.light.y, flock.light.z);
            const near = 1 - smooth(30 * unit, 85 * unit, Math.hypot(lx - last.x, ly - last.y));
            return {
              x: lerp(last.x, lx, near * 0.7), y: lerp(last.y, ly, near * 0.7),
              vx: flock.light.vx * near, vy: flock.light.vy * near,
            };
          }
          return last;
        }
        away += dt;
        if (away < 2) return last;
        if (t > nextHunt && !flock.down && !reduced) [huntUntil, nextHunt] = [t + HUNT.long, t + HUNT.every];
        if (t < huntUntil) {
          const [x, y] = flock.middle();
          const u = 1 - (huntUntil - t) / HUNT.long;
          return { x: x + Math.sin(u * 7) * 60 * unit, y: y + Math.cos(u * 5) * 22 * unit };
        }
        return null;
      }

      const dot = (x, y, paint) => {
        x = Math.round(x);
        y = Math.round(y);
        if (x >= 0 && x < w && y >= 0 && y < h) data[y * w + x] = colours[paint];
      };
      const mirror = (y) => horizon + (horizon - y) / squash; // where in the water something shows

      return {
        press() {
          falcon.rush = 0.8; // it folds its wings and stoops
        },
        frame(t, dt, pointer) {
          const night = (0.5 - 0.5 * Math.cos((t / DUSK) * TAU)) * (1 - 0.8 * (light?.warm || 0));
          for (let p = 0; p < PAINTS.length; p++) colours[p] = pack(mix(PAINTS[p][0], PAINTS[p][1], night));
          for (let n = 0; n < lit.length; n++) lit[n] = colours[behind[n]];
          sky.frame(t);

          if (light?.climbing && !light.gone) {
            const l = flock.light;
            const a = t * 3.2;
            falcon.frame(dt, { x: l.x - Math.cos(a) * 18 * unit, y: l.y - Math.sin(a) * 9 * unit, vx: l.vx, vy: l.vy });
          } else falcon.frame(dt, wish(t, dt, pointer));
          if (falcon.out) falcon.z += (flock.depth(falcon.x, falcon.y, falcon.z) - falcon.z) * Math.min(1, dt * 4);
          flock.frame(dt, falcon, light?.busy || t < huntUntil);
          light?.frame(t, dt, away < 2 && falcon.out); // a finger may let go for a moment
          if (light?.gone && nextGreat === Infinity) nextGreat = t + GREAT.every;
          if (t > nextGreat && !flock.down) {
            nextGreat = t + GREAT.every;
            flock.gather();
          }

          ink.fill(0);
          flock.draw(ink);
          if (t > heron.from) {
            const x = (t - heron.from) * HERON.speed - 20;
            drawHeron(heron.way > 0 ? x : w - x, horizon - h * 0.085 + Math.sin(t * 0.5) * 2, t * 4.6, heron.way, (a, b) => {
              [a, b] = [Math.round(a), Math.round(b)];
              if (a >= 0 && a < w && b >= 0 && b < horizon) ink[b * w + a] = 9;
            });
            if (x > w + 20) heron = { from: t + HERON.every, way: -heron.way };
          }

          if (falcon.out) falcon.draw((x, y) => {
            if (x >= 0 && x < w && y >= 0 && y < horizon) ink[(y | 0) * w + (x | 0)] = 9;
          });

          const { base } = sky;
          for (let i = 0; i < ink.length; i++) data[i] = lit[(base[i] << 4) | (ink[i] > 15 ? 15 : ink[i])];
          // the first star, when it is dark enough for it
          const star = clamp((night - 0.6) * 4);
          const [sx, sy] = place.star;
          if (star > 0 && ink[sy * w + sx] < 3) {
            dot(sx, sy, star > 0.5 ? COLD : LAST - 6);
            if (star > 0.9 && Math.sin(t * 0.9) > -0.4) for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) dot(sx + i, sy + j, LAST - 5);
          }
          light?.draw(t, dt, ink, dot);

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
              data[y * w + x] = lit[(p << 4) | k];
            }
          }
          // the light and the star break up into a few glints on it
          const glint = (x, y, long, paint) => {
            for (let k = 0; k < long; k++) {
              if (Math.sin(k * 2.3 + t * 1.9) > -0.35) dot(x + Math.round(Math.sin(k * 1.4 + t * 1.2)), mirror(y) + k * 2 - long, paint);
            }
          };
          if (star > 0.5) glint(sx, sy, 2, LAST - 6);
          if (light && !light.gone && !flock.asleep()) glint(...flock.see(flock.light.x, flock.light.y, flock.light.z), light.loose || light.climbing ? 6 : 3, HALO);
          reeds.draw(t, dot, reduced ? 0.4 : 1);
          light?.glimmer(t, dot);
          falcon.draw(dot);
          pic.show();
        },
      };
    },
  });
})();
