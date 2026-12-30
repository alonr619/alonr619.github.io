// One or two little astronauts hopping about on the Moon while it is open.
//
// Each one crosses the Moon in straight lines: it picks a spot, hops there, has a
// rest and picks the next. The lines go around the words and stay well away from the
// other astronaut's. One is there from the start. Now and then a second one comes
// over the horizon, and after a while whoever has been there longest leaves that way.
(function () {
  // ---- things worth tuning -----------------------------------------------
  // Pairs are [least, most], and something in between is picked every time.
  const LINE = [0.3, 0.9]; // how long a line is, compared with the Moon's radius
  const APART = 0.6; // least distance between their two lines, compared with the radius
  const CORNER = 12; // art pixels of a line that may cut across the edge of the words
  const REST = [0.8, 3]; // seconds between two lines
  const ALONE = [5, 18]; // seconds before a second one comes
  const TOGETHER = [20, 45]; // seconds before one of the two wants to leave

  const HOP = [12, 20]; // how long a hop is, in art pixels
  const PACE = 9; // art pixels per second along the ground
  const GRAVITY = 9; // the Moon's 1.62 m/s², for an astronaut of 11 pixels
  const CROUCH = 0.22; // seconds on the ground between hops
  const PRINTS = 14; // seconds until footprints are gone

  // ---- the drawings, facing right ----------------------------------------
  const COLORS = {
    o: "#0c1129", // dark edge, so they show on bright ground
    w: "#f4f6ff", s: "#b4bee6", d: "#6f7db3", // suit, its shaded side, boots and gloves
    v: "#ffb84a", g: "#ffe9a8", // gold visor and the light on it
    b: "#8b97c9", r: "#e8643c", // backpack, red stripe
  };
  const POSES = {
    stand: [
      "...www...",
      "..swwww..",
      "..swgvv..",
      "..swvvv..",
      ".bbwwww..",
      ".bbwrrw..",
      ".bbswwdd.",
      "..bswww..",
      "...sw.w..",
      "...sw.w..",
      "...dd.dd.",
    ],
    crouch: [
      ".........",
      ".........",
      "...www...",
      "..swwww..",
      "..swgvv..",
      ".bswvvv..",
      ".bbwwww..",
      ".bbwrrwd.",
      ".bbswwww.",
      "...sw.ww.",
      "..dd..dd.",
    ],
    rise: [
      "...www...",
      "..swwww.d",
      "..swgvv.w",
      "..swvvvww",
      ".bbwwwww.",
      ".bbwrrw..",
      ".bbswww..",
      "..bswww..",
      "..sww.w..",
      ".dsw..w..",
      ".d....dd.",
    ],
    fall: [
      "...www...",
      "..swwww..",
      "..swgvv..",
      "..swvvv..",
      ".bbwwwwwd",
      ".bbwrrw..",
      ".bbswww..",
      "..bswwww.",
      "...sw..w.",
      "...sw..dd",
      "...dd....",
    ],
    wave: [
      "...www..d",
      "..swwww.w",
      "..swgvv.w",
      "..swvvvw.",
      ".bbwwww..",
      ".bbwrrw..",
      ".bbswww..",
      "..bswww..",
      "...sw.w..",
      "...sw.w..",
      "...dd.dd.",
    ],
  };
  const TALL = 11;

  // Each pose as [x, y, color], measured from between the feet, dark edge first.
  const inks = {};
  for (const [name, rows] of Object.entries(POSES)) {
    const at = (i, j) => (rows[j] && rows[j][i] && rows[j][i] !== "." ? rows[j][i] : null);
    const [edge, suit] = [[], []];
    for (let j = -1; j <= TALL; j++) {
      for (let i = -1; i <= 9; i++) {
        const spot = [i - 4, j - TALL + 1];
        if (at(i, j)) suit.push([...spot, COLORS[at(i, j)]]);
        else if (at(i - 1, j) || at(i + 1, j) || at(i, j - 1) || at(i, j + 1)) {
          edge.push([...spot, COLORS.o]);
        }
      }
    }
    inks[name] = [...edge, ...suit];
  }

  // ---- choosing where to go ----------------------------------------------
  const pick = ([least, most]) => Sky.lerp(least, most, Math.random());
  let moon = null; // { x, y, r }: the Moon on screen, in art pixels
  let words = []; // the boxes the words are in
  let crew = []; // the astronauts, longest here first
  let prints = []; // { x, y, age }
  let change = 0; // seconds until a second one comes, or until one wants to leave

  // Would somebody hopping past here be on top of any words?
  const onWords = ({ x, y }) =>
    words.some(
      (r) => x + 5 > r.left && x - 5 < r.right && y + 2 > r.top && y - TALL - 3 < r.bottom
    );

  // Somewhere on the Moon, clear of the words and the edges, or null.
  function spot() {
    const { w, h } = Sky.view;
    const [x0, x1] = [Math.max(8, moon.x - moon.r), Math.min(w - 8, moon.x + moon.r)];
    const [y0, y1] = [Math.max(TALL + 8, moon.y - moon.r), Math.min(h - 5, moon.y + moon.r)];
    for (let i = 0; i < 40; i++) {
      const p = { x: pick([x0, x1]), y: pick([y0, y1]) };
      if (Math.hypot(p.x - moon.x, p.y - moon.y) < moon.r - 7 && !onWords(p)) return p;
    }
    return null;
  }

  // Somewhere to come from and leave to: over the horizon at the top of the Moon, or
  // out of the window where the Moon is bigger than that. Null if it is neither.
  function door() {
    const { w, h } = Sky.view;
    const a = Math.random() * 2 * Math.PI;
    const [dx, dy] = [Math.sin(a), -Math.cos(a)];
    const toSide = (dx > 0 ? w + 8 - moon.x : moon.x + 8) / Math.abs(dx);
    const toEnd = (dy > 0 ? h + TALL + 8 - moon.y : moon.y + 4) / Math.abs(dy);
    const horizon = moon.r + 10;
    const far = Math.min(toSide, toEnd, horizon);
    if (far === horizon ? dy > -0.76 : far > moon.r - 7) return null;
    return { x: moon.x + dx * far, y: moon.y + dy * far, door: true };
  }

  // Points along a line, a few pixels apart.
  const along = ({ from, to }) => {
    const n = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 3);
    return Array.from({ length: n + 1 }, (_, i) => ({
      x: Sky.lerp(from.x, to.x, i / (n || 1)),
      y: Sky.lerp(from.y, to.y, i / (n || 1)),
    }));
  };

  // A line for `who`, as { from, to }, or null if there is none right now.
  function route(who, start, finish) {
    const others = crew.filter((c) => c !== who).flatMap(along);
    for (let i = 0; i < 60; i++) {
      const line = { from: start(), to: finish() };
      if (!line.from || !line.to) continue;
      const long = Math.hypot(line.to.x - line.from.x, line.to.y - line.from.y) / moon.r;
      if (long < LINE[0] || long > LINE[1]) continue;
      const points = along(line);
      const over = points.filter(onWords).length;
      if (over && (over + 1) * 3 > CORNER) continue;
      const near = (p) => others.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < APART * moon.r);
      if (!points.some(near)) return line;
    }
    return null;
  }

  // ---- coming, hopping, resting and leaving ------------------------------
  // Everything about an astronaut:
  //   x, y, up, pose, left     where it is, how high, and how it is drawn
  //   from, to                 the line it is on. While it rests, both are where it is
  //   hop                      { start, long, air } on that line, or null while it rests
  //   time, rest               seconds since the hop or the rest began, and how long to rest
  const astronaut = (from, to = from) => ({
    ...from, up: 0, pose: "stand", left: Math.random() < 0.5,
    from, to, hop: null, time: 0, rest: pick(REST), waves: false, leaving: false,
  });

  function setOff(who, line) {
    Object.assign(who, line);
    if (Math.abs(line.to.x - line.from.x) > 2) who.left = line.to.x < line.from.x;
    hop(who, 0);
  }

  // The next hop, from `start` pixels along the line. They end exactly at its end.
  function hop(who, start) {
    const ahead = Math.hypot(who.to.x - who.from.x, who.to.y - who.from.y) - start;
    let long = pick(HOP);
    if (ahead < long + HOP[0]) long = ahead > HOP[1] ? ahead / 2 : ahead;
    who.hop = { start, long, air: (long || HOP[0]) / PACE, last: long === ahead };
    who.time = 0;
  }

  function land(who) {
    prints.push({ x: Math.round(who.x), y: Math.round(who.y), age: 0 });
    if (!who.hop.last) return hop(who, who.hop.start + who.hop.long);
    if (who.to.door) {
      crew = crew.filter((c) => c !== who);
      change = pick(ALONE);
    }
    const here = { x: who.x, y: who.y };
    Object.assign(who, { from: here, to: here, hop: null, time: 0, rest: pick(REST) });
    who.waves = Math.random() < 0.4;
  }

  function move(who, dt) {
    who.time += dt;
    if (!who.hop) {
      const waving = who.waves && who.time > 0.5 && who.time % 0.5 < 0.25;
      who.pose = who.time < CROUCH ? "crouch" : waving ? "wave" : "stand";
      if (who.time < who.rest) return;
      const here = () => who.from;
      const higher = () => {
        const p = spot();
        return p && p.y < who.y ? p : null; // closer to the horizon
      };
      const line =
        (who.leaving && (route(who, here, door) || route(who, here, higher))) ||
        route(who, here, spot);
      if (line) setOff(who, line);
      else hop(who, 0); // nowhere to go right now, so jump on the spot
      return;
    }
    const { start, long, air } = who.hop;
    const t = Sky.clamp((who.time - CROUCH) / air, 0, 1);
    const length = Math.hypot(who.to.x - who.from.x, who.to.y - who.from.y) || 1;
    who.x = Sky.lerp(who.from.x, who.to.x, (start + long * t) / length);
    who.y = Sky.lerp(who.from.y, who.to.y, (start + long * t) / length);
    who.up = (GRAVITY / 2) * air * air * t * (1 - t); // up and down again in `air` seconds
    who.pose = t === 0 ? "crouch" : t < 0.5 ? "rise" : "fall";
    if (t === 1) land(who);
  }

  // There are always one or two of them.
  function changeCrew(dt) {
    change -= dt;
    if (change > 0) return;
    if (crew.length > 1) {
      crew[0].leaving = true;
      change = Infinity; // until it has left
      return;
    }
    const line = route(null, door, spot);
    change = line ? pick(TOGETHER) : 1;
    if (!line) return;
    crew.push(astronaut(line.from));
    setOff(crew[1], line);
  }

  // ---- drawing -----------------------------------------------------------
  function draw(g, who) {
    // Past the horizon it stays at the edge of the Moon and sinks behind it.
    const out = Math.hypot(who.x - moon.x, who.y - moon.y);
    const past = Math.max(0, out - moon.r);
    const x = Math.round(who.x - ((who.x - moon.x) / (out || 1)) * past);
    const ground = Math.round(who.y - ((who.y - moon.y) / (out || 1)) * past);
    if (!past) {
      const wide = who.up > 3 ? 2 : 3;
      g.fillStyle = "rgba(5, 8, 24, 0.5)";
      g.fillRect(x - wide, ground + 1, 2 * wide + 1, 1);
    }
    const y = ground - Math.round(who.up) + Math.round(past * 1.8);
    for (const [i, j, color] of inks[who.pose]) {
      const px = x + (who.left ? -i : i);
      if (past && Math.hypot(px - moon.x, y + j - moon.y) < moon.r) continue;
      g.fillStyle = color;
      g.fillRect(px, y + j, 1, 1);
    }
  }

  const clear = () => {
    crew = [];
    prints = [];
  };
  Sky.on("enter", clear);
  Sky.on("resize", clear);

  Sky.addLayer({
    name: "astronauts",
    z: 41, // on top of the Moon
    draw(g, view, time) {
      const body = view.section && view.section.body;
      if (!body || body.name !== "Moon" || view.near.Moon !== 1) return;
      moon = { x: body.x, y: body.y, r: body.radius };
      words = body.words;

      if (!crew.length) {
        const first = spot();
        if (!first) return;
        crew = [astronaut(first)];
        change = pick(ALONE);
      }
      if (!time.reduced) {
        changeCrew(time.dt);
        [...crew].forEach((who) => move(who, time.dt));
      }
      prints = prints.filter((p) => (p.age += time.dt) < PRINTS);
      for (const p of prints) {
        g.fillStyle = `rgba(5, 8, 24, ${p.age < PRINTS * 0.6 ? 0.45 : 0.22})`;
        g.fillRect(p.x - 1, p.y, 1, 1);
        g.fillRect(p.x + 1, p.y + 1, 1, 1);
      }
      [...crew].sort((a, b) => a.y - b.y).forEach((who) => draw(g, who));
    },
  });
})();
