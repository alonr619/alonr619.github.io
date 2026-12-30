// One or two little astronauts hopping about on the Moon while it is open.
//
// Each one crosses the Moon in straight lines: it picks a spot, hops there, has a
// rest and picks the next. The lines go around the words and stay well away from the
// other astronaut. One is there from the start. Now and then a second one comes over
// the horizon, and after a while whoever has been there longest leaves that way.
//
// They stand on the ground, so they turn with it (js/orbit.js). Every plan is made for
// where the ground will be by then. If you turn the Moon yourself, whoever ends up
// under the words or too close to the other one hops away, and whoever goes over the
// horizon is gone, and somebody else comes.
//
// Places on the ground are directions from the middle of the Moon, [east, north,
// towards the Earth]. On screen they are { x, y, z }, in art pixels, where z is 1 in
// the middle of the Moon, 0 at its edge and less behind it.
(function () {
  // ---- things worth tuning -----------------------------------------------
  // Pairs are [least, most], and something in between is picked every time.
  const LINE = [0.3, 0.9]; // how long a line is, compared with the Moon's radius
  const APART = 0.6; // least distance between the two, compared with the radius
  const CORNER = 12; // art pixels of a line that may cut across the edge of the words
  const REST = [0.8, 3]; // seconds between two lines
  const ALONE = [5, 18]; // seconds before a second one comes
  const TOGETHER = [20, 45]; // seconds before one of the two wants to leave

  const HOP = [12, 20]; // how long a hop is, in art pixels
  const PACE = 9; // art pixels per second along the ground
  const HURRY = 2; // how much faster they go to get out from under the words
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

  // ---- the ground, turning under them ------------------------------------
  const pick = ([least, most]) => Sky.lerp(least, most, Math.random());
  const STEP = 0.3; // seconds between the moments a plan is checked at
  let body = null; // the Moon, as in js/planets.js
  let looks = []; // how it will be turned that many STEPs from now
  const look = (step) => (looks[step] = looks[step] || body.facing(step * STEP));

  function onScreen(place, step = 0) {
    const M = look(step);
    const [right, up, z] = [0, 3, 6].map((i) => Sky.dot(M.slice(i, i + 3), place));
    return { x: body.x + right * body.radius, y: body.y - up * body.radius, z };
  }

  // The other way around: what is at x, y on screen by then, on the front or the back.
  function onGround({ x, y, back }, step = 0) {
    const M = look(step);
    const [right, up] = [(x - body.x) / body.radius, (body.y - y) / body.radius];
    const z = Math.sqrt(Math.max(0, 1 - right * right - up * up)) * (back ? -1 : 1);
    return Sky.unit([0, 1, 2].map((i) => M[i] * right + M[3 + i] * up + M[6 + i] * z));
  }

  // How far behind the horizon something is, along the ground, in art pixels.
  const behind = (p) => -Math.asin(Sky.clamp(p.z, -1, 1)) * body.radius;
  // Is it at least this far from the sides, top and bottom of the window?
  const within = (p, side, top, bottom) =>
    p.x > side && p.x < Sky.view.w - side && p.y > top && p.y < Sky.view.h - bottom;
  const gone = (p) => behind(p) > 12 || !within(p, -7, -2, -TALL - 7);
  const barely = (p) => behind(p) > 7 || !within(p, -3, 3, 4 - TALL); // a helmet or a boot
  const inFront = (p) => p.z > 0.3 && within(p, 8, TALL + 8, 5);

  // Would somebody hopping past here be on top of any words?
  const onWords = ({ x, y }) =>
    body.words.some(
      (r) => x + 5 > r.left && x - 5 < r.right && y + 2 > r.top && y - TALL - 3 < r.bottom
    );

  // ---- lines -------------------------------------------------------------
  // A line is a list of hops, so where somebody is at any time is known beforehand.
  // `kind` is "cross", "come" (from out of sight), "go" (out of sight) or "stay".
  function line(from, to, kind, pace = PACE) {
    const angle = Math.acos(Sky.clamp(Sky.dot(from, to), -1, 1));
    const length = angle * body.radius;
    const hops = [];
    let time = 0;
    for (let start = 0; !hops.length || length - start > 0.01; ) {
      const ahead = length - start;
      let long = pick(HOP);
      if (ahead < long + HOP[0]) long = ahead > HOP[1] ? ahead / 2 : ahead;
      const air = (long || HOP[0]) / pace;
      hops.push({ start, long, time, air });
      start += long;
      time += CROUCH + air;
    }
    return { from, to, kind, angle, length, hops, time };
  }
  const stay = (place) => ({ ...line(place, place, "stay"), hops: [], time: 0 });

  // Where somebody is on a line after so many seconds: { place, up, pose, hop }.
  function along({ from, to, angle, length, hops, time }, seconds) {
    if (seconds >= time) return { place: to, up: 0, pose: "stand", hop: hops.length };
    const hop = hops.findLastIndex((h) => h.time <= seconds);
    const { start, long, time: began, air } = hops[hop];
    const t = Sky.clamp((seconds - began - CROUCH) / air, 0, 1);
    const far = (start + long * t) / (length || 1);
    const s = Math.sin(angle) || 1;
    const [a, b] = angle ? [Math.sin((1 - far) * angle) / s, Math.sin(far * angle) / s] : [1, 0];
    return {
      place: from.map((n, i) => n * a + to[i] * b),
      up: (GRAVITY / 2) * Math.min(air, HOP[1] / PACE) ** 2 * t * (1 - t),
      pose: t === 0 ? "crouch" : t < 0.5 ? "rise" : "fall",
      hop,
    };
  }

  // ---- choosing where to go ----------------------------------------------
  let crew = []; // the astronauts, longest here first. See astronaut()
  let prints = []; // { place, age }
  let change = 0; // seconds until a second one comes, or until one wants to leave
  let started = false; // is anybody there yet?

  // How much is wrong with being on this line from `since` seconds along it: 0 is good.
  function trouble(who, line, since, seconds) {
    let [words, close, hidden, late] = [0, 0, 0, 0];
    let arrived = line.kind !== "come";
    let left = false;
    for (let step = 0; step * STEP <= seconds; step++) {
      const p = onScreen(along(line, since + step * STEP).place, step);
      if (line.kind === "go" && gone(p)) {
        left = true;
        break;
      }
      if (line.kind === "come" && barely(p)) late++;
      if (inFront(p)) arrived = true;
      else if (line.kind !== "go") hidden += arrived ? 1 : 0.04; // no more than 25 steps
      if (p.z < 0) continue;
      if (onWords(p)) words++;
      for (const other of crew) {
        if (other === who) continue;
        const q = onScreen(along(other.line, other.time + step * STEP).place, step);
        if (q.z > 0 && Math.hypot(p.x - q.x, p.y - q.y) < APART * body.radius) close++;
      }
    }
    if (!arrived || (line.kind === "go" && !left)) hidden += 10;
    hidden += Math.max(0, late - 5); // newcomers show up within a second and a half
    const over = words ? (words + 1) * STEP * PACE : 0;
    return Math.max(0, over - CORNER) + 4 * close + 3 * (hidden < 1 ? 0 : hidden);
  }

  // Somewhere in sight, clear of the words, or null.
  function clear() {
    const { w, h } = Sky.view;
    const { x, y, radius: r } = body;
    const [x0, x1] = [Math.max(8, x - r), Math.min(w - 8, x + r)];
    const [y0, y1] = [Math.max(TALL + 8, y - r), Math.min(h - 5, y + r)];
    for (let i = 0; i < 40; i++) {
      const p = { x: pick([x0, x1]), y: pick([y0, y1]) };
      if (Math.hypot(p.x - x, p.y - y) < r * 0.94 && !onWords(p)) return p;
    }
    return null;
  }

  // Somewhere just out of sight: `past` art pixels over the horizon, or out of the
  // window where the Moon is bigger than that. Null if it is neither.
  function edge(past) {
    const { w, h } = Sky.view;
    const { x, y, radius: r } = body;
    const a = Math.random() * 2 * Math.PI;
    const [dx, dy] = [Math.sin(a), -Math.cos(a)];
    const toSide = (dx > 0 ? w + 7 - x : x + 7) / Math.abs(dx);
    const toEnd = (dy > 0 ? h + TALL + 3 - y : y + 1.5) / Math.abs(dy);
    let far = Math.min(toSide, toEnd);
    const back = far > r + 9;
    if (back) far = r * Math.cos(past / r);
    return back || far < r * 0.95 ? { x: x + dx * far, y: y + dy * far, back } : null;
  }

  // The best of many lines, as { line, rest, wrong }, or null. It stops at the first one
  // with nothing wrong.
  function best(who, kind, pace = PACE) {
    const here = who && along(who.line, who.time).place;
    let found = null;
    for (let i = 0; i < 40 && !(found && !found.wrong); i++) {
      const start = here ? onScreen(here) : edge(8.5);
      const end = kind === "go" ? edge(13) : clear();
      if (!start || !end) continue;
      const from = here || onGround(start);
      // The ground turns while they are on their way, so aim for what will be there then.
      const steps = Math.hypot(end.x - start.x, end.y - start.y) / (pace * 0.88) / STEP;
      const to = onGround(end, Math.round(steps));
      const long = Math.acos(Sky.clamp(Sky.dot(from, to), -1, 1));
      if (long < LINE[0] || long > LINE[1]) continue;
      const way = line(from, to, kind, pace);
      const rest = pick(REST);
      const wrong = trouble(who, way, 0, way.time + rest);
      if (!found || wrong < found.wrong) found = { line: way, rest, wrong };
    }
    return found;
  }

  // ---- coming, crossing, resting and going --------------------------------
  // Everything about an astronaut:
  //   line, time      the line it is on, and for how many seconds. After the last hop it
  //   rest            has a rest for so many seconds
  //   hop, checked    which hop it is on, and when it last looked out for trouble
  //   left, waves     whether it faces left, and whether it waves while it rests
  //   leaving         whether it wants to go
  const astronaut = (line, rest = pick(REST)) => ({
    line, rest, time: 0, hop: 0, checked: 0, left: Math.random() < 0.5,
    waves: false, leaving: false,
  });

  function setOff(who, { line, rest }) {
    Object.assign(who, { line, rest, time: 0, hop: 0, checked: 0, waves: Math.random() < 0.4 });
    const [a, b] = [onScreen(line.from), onScreen(line.to, Math.round(line.time / STEP))];
    if (Math.abs(b.x - a.x) > 2) who.left = b.x < a.x;
  }

  // On the ground, so this is the moment to go somewhere else if that is better.
  function decide(who) {
    const { line: now, time, rest } = who;
    const rested = time >= now.time + rest;
    const wrong = trouble(who, now, time, rested ? 5 : now.time + rest - time);
    if (!rested && (!wrong || time < who.checked)) return;
    who.checked = time + 0.5;

    const pace = wrong ? PACE * HURRY : PACE;
    // Only leave if somebody else is staying. If that would help, ask for somebody.
    const free = crew.some((other) => other !== who && other.line.kind !== "go");
    if (wrong && !free) change = Math.min(change, 0);
    let way = null;
    for (const kind of !free ? ["cross"] : who.leaving ? ["go", "cross"] : ["cross", "go"]) {
      const next = way && !way.wrong ? null : best(who, kind, pace);
      if (next && !(way && way.wrong <= next.wrong)) way = next;
    }
    if (way && (!way.wrong || way.wrong < wrong)) return setOff(who, way);
    if (!rested) return;
    const here = along(now, time).place; // nowhere to go right now, so jump on the spot
    setOff(who, { line: line(here, here, "stay"), rest: pick(REST) });
  }

  function move(who, dt) {
    who.time += dt;
    const { place, hop } = along(who.line, who.time);
    const landed = hop !== who.hop;
    who.hop = hop;
    if (landed) prints.push({ place, age: 0 });
    if (landed || hop === who.line.hops.length) decide(who);
  }

  // There are always one or two of them.
  function changeCrew(dt) {
    const before = crew.length;
    crew = crew.filter((who) => !gone(onScreen(along(who.line, who.time).place)));
    change = crew.length < Math.min(2, before) ? pick(ALONE) : change - dt;
    if (crew.length > 1) {
      if (change < 0) crew[0].leaving = true;
      return;
    }

    // The last one in sight never goes before there is somebody else.
    const [last] = crew;
    const lost = (step) => barely(onScreen(along(last.line, last.time + step * STEP).place, step));
    const soon = last ? [2, 4, 8, 12, 16, 20, 26, 32].find(lost) : 0; // in STEPs
    const hurry = soon !== undefined;
    if (change > 0 && !hurry) return;
    const way = best(null, "come", last ? PACE : PACE * HURRY);
    if (way && (!way.wrong || soon <= 8)) {
      const who = astronaut(way.line);
      setOff(who, way);
      crew.push(who);
      change = pick(TOGETHER);
    } else change = 1;
  }

  // ---- drawing -----------------------------------------------------------
  function draw(g, who) {
    const { place, up, pose } = along(who.line, who.time);
    const p = onScreen(place);
    const { x: cx, y: cy, radius: r } = body;
    const far = Math.hypot(p.x - cx, p.y - cy) || 1;
    const [dx, dy] = [(p.x - cx) / far, (p.y - cy) / far];

    // At the edge of the Moon they step onto the horizon, and behind it they sink. In the
    // lower half they go down over the edge instead.
    const over = Math.max(0, behind(p));
    const rim = Sky.clamp(1 - p.z / 0.35, 0, 1) * 4.5 * Math.abs(dx);
    const out = (over ? r : far) + (dy < 0 ? rim - 1.5 * over : 1.5 * over - rim);
    const [x, ground] = [Math.round(cx + dx * out), Math.round(cy + dy * out)];

    if (p.z > 0.2) {
      const wide = up > 3 ? 2 : 3;
      g.fillStyle = "rgba(5, 8, 24, 0.5)";
      g.fillRect(x - wide, ground + 1, 2 * wide + 1, 1);
    }
    const resting = who.time - who.line.time;
    const waving = who.waves && resting > 0.5 && resting % 0.5 < 0.25;
    const shape = resting > 0 && resting < CROUCH ? "crouch" : waving ? "wave" : pose;
    const y = ground - Math.round(up);
    for (const [i, j, color] of inks[shape]) {
      const px = x + (who.left ? -i : i);
      if (over && Math.hypot(px - cx, y + j - cy) < r === dy < 0) continue;
      g.fillStyle = color;
      g.fillRect(px, y + j, 1, 1);
    }
  }

  const clearAll = () => {
    crew = [];
    prints = [];
    started = false;
  };
  Sky.on("enter", clearAll);
  Sky.on("resize", clearAll);

  Sky.addLayer({
    name: "astronauts",
    z: 41, // on top of the Moon
    draw(g, view, time) {
      body = view.section && view.section.body;
      if (!body || body.name !== "Moon" || view.near.Moon !== 1 || !body.facing) return;
      looks = [];

      if (time.reduced && crew.length && !Sky.held) {
        // Nobody moves, so somebody turned out of sight or under the words starts afresh.
        const p = onScreen(crew[0].line.to);
        if (gone(p) || onWords(p)) started = false;
      }
      if (!started) {
        const first = clear();
        if (!first) return;
        crew = [astronaut(stay(onGround(first)))];
        change = pick(ALONE);
        started = true;
      }
      if (!time.reduced) {
        changeCrew(time.dt);
        [...crew].forEach((who) => move(who, time.dt));
      }

      prints = prints.filter((p) => (p.age += time.dt) < PRINTS);
      for (const { place, age } of prints) {
        const p = onScreen(place);
        if (p.z < 0.15) continue;
        const [x, y] = [Math.round(p.x), Math.round(p.y)];
        g.fillStyle = `rgba(5, 8, 24, ${age < PRINTS * 0.6 ? 0.45 : 0.22})`;
        g.fillRect(x - 1, y, 1, 1);
        g.fillRect(x + 1, y + 1, 1, 1);
      }
      crew
        .map((who) => [onScreen(along(who.line, who.time).place).y, who])
        .sort((a, b) => a[0] - b[0])
        .forEach(([, who]) => draw(g, who));
    },
  });
})();
