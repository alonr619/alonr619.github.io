// Three little astronauts on the Moon while it is open, spread out so far that you see
// one at a time. Turn the Moon to find the others. One of them drives a rover.
//
// Whoever is in sight crosses the Moon in straight lines: it picks a spot, hops or
// drives there, has a rest and picks the next. The lines go around the words. The others
// stand on the far side. One that would come into sight too early moves along with the
// horizon, where nobody can see it, until the first one is gone.
//
// They stand on the ground, so they turn with it (js/orbit.js). Every plan is made for
// where the ground will be by then.
//
// Places on the ground are directions from the middle of the Moon, [east, north,
// towards the Earth]. On screen they are { x, y, z }, in art pixels, where z is 1 in
// the middle of the Moon, 0 at its edge and less behind it.
(function () {
  // ---- things worth tuning -----------------------------------------------
  // Pairs are [least, most], and something in between is picked every time.
  const HOW_MANY = 3;
  const LINE = [0.3, 0.9]; // how long a line is, compared with the Moon's radius
  const CORNER = 12; // art pixels of a line that may cut across the edge of the words
  const REST = [0.8, 3]; // seconds between two lines

  const HOP = [12, 20]; // how long a hop is, in art pixels
  const PACE = 9; // art pixels per second along the ground
  const HURRY = 2; // how much faster it goes to get out from under the words
  const GRAVITY = 9; // the Moon's 1.62 m/s², for an astronaut of 11 pixels
  const CROUCH = 0.22; // seconds on the ground between hops
  const DRIVE = 13; // art pixels per second the rover does
  const TRACK = 3; // art pixels between the marks its wheels leave
  const PRINTS = 14; // seconds until footprints and tracks are gone

  // ---- the drawings, facing right ----------------------------------------
  const COLORS = {
    o: "#9aa3c8", // light edge, so they show on dark ground
    w: "#262834", s: "#181920", d: "#8b8f9f", // suit, its shaded side, boots and gloves
    v: "#ffb84a", g: "#ffe9a8", // gold visor and the light on it
    b: "#3d4050", r: "#e8643c", // backpack, red stripe
    m: "#5d658c", k: "#1b1d29", f: "#d9833a", // the rover, its wheels and fenders
    n: "#b98a3e", p: "#e6eaf7", // the box on its back and its dish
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
    drive: [
      "..........p.p",
      "...www....ppp",
      "..swwww....m.",
      "..swgvv....m.",
      "..swvvv....m.",
      ".bbwwww.d..m.",
      "nbbwrrwwwk.m.",
      "mmmmmmmmmmmmm",
      "fffffmmmfffff",
      "fkkkf...fkkkf",
      "kkmkk...kkmkk",
      ".kkk.....kkk.",
    ],
  };
  // The rover's wheels a little later.
  POSES.roll = [...POSES.drive.slice(0, -2), "kmkmk...kmkmk", ".kkk.....kkk."];
  const TALL = 11;

  // Each pose as [x, y, color], measured from the ground under it, edge first.
  const inks = {};
  for (const [name, rows] of Object.entries(POSES)) {
    const at = (i, j) => (rows[j] && rows[j][i] && rows[j][i] !== "." ? rows[j][i] : null);
    const [wide, tall] = [rows[0].length, rows.length];
    const [edge, suit] = [[], []];
    for (let j = -1; j <= tall; j++) {
      for (let i = -1; i <= wide; i++) {
        const spot = [i - (wide >> 1), j - tall + 1];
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
  const gone = (p) => behind(p) > 12 || !within(p, -9, -2, -TALL - 8);
  const barely = (p) => behind(p) > 7 || !within(p, -3, 3, 4 - TALL); // a helmet or a boot
  const inFront = (p) => p.z > 0.3 && within(p, 8, TALL + 8, 5);

  // Would somebody hopping or driving past here be on top of any words?
  const onWords = ({ x, y }, drives) => {
    const half = drives ? 8 : 5;
    return body.words.some(
      (r) => x + half > r.left && x - half < r.right && y + 2 > r.top && y - TALL - 3 < r.bottom
    );
  };

  // ---- lines -------------------------------------------------------------
  // A line is a list of hops, so where it is at any time is known beforehand.
  // The rover does it in one go, without any. `kind` is "cross", "come" (from out of
  // sight) or "stay".
  function line(from, to, kind, drives, hurry) {
    const pace = (drives ? DRIVE : PACE) * (hurry ? HURRY : 1);
    const angle = Math.acos(Sky.clamp(Sky.dot(from, to), -1, 1));
    const length = angle * body.radius;
    if (drives) return { from, to, kind, angle, length, drives, hops: [], time: length / pace };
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
  const stay = (place, drives) => line(place, place, "stay", drives);

  // Where the astronaut is on a line after so many seconds: { place, up, pose, hop },
  // where hop is how many times it has left a mark on the ground.
  function along({ from, to, angle, length, hops, time, drives }, seconds) {
    const between = (far) => {
      const s = Math.sin(angle) || 1;
      const [a, b] = angle ? [Math.sin((1 - far) * angle) / s, Math.sin(far * angle) / s] : [1, 0];
      return from.map((n, i) => n * a + to[i] * b);
    };
    if (drives) {
      const far = time ? Math.min(1, seconds / time) : 1;
      const hop = Math.floor((far * length) / TRACK);
      const bump = far < 1 && hop % 7 === 3 ? 1 : 0;
      return { place: between(far), up: bump, pose: hop % 2 ? "roll" : "drive", hop };
    }
    if (seconds >= time) return { place: to, up: 0, pose: "stand", hop: hops.length };
    const hop = hops.findLastIndex((h) => h.time <= seconds);
    const { start, long, time: began, air } = hops[hop];
    const t = Sky.clamp((seconds - began - CROUCH) / air, 0, 1);
    const far = (start + long * t) / (length || 1);
    return {
      place: between(far),
      up: (GRAVITY / 2) * Math.min(air, HOP[1] / PACE) ** 2 * t * (1 - t),
      pose: t === 0 ? "crouch" : t < 0.5 ? "rise" : "fall",
      hop,
    };
  }

  // ---- choosing where to go ----------------------------------------------
  let who = null; // the astronaut in sight. See astronaut()
  let others = []; // the others, as { place, drives }
  let prints = []; // { place, age, drives }
  let wait = 0; // seconds until somebody comes, when nobody is in sight

  // How much is wrong with being on this line from `since` seconds along it: 0 is good.
  function trouble(line, since, seconds) {
    let [words, hidden, late] = [0, 0, 0];
    let arrived = line.kind !== "come";
    for (let step = 0; step * STEP <= seconds; step++) {
      const p = onScreen(along(line, since + step * STEP).place, step);
      if (line.kind === "come" && barely(p)) late++;
      if (inFront(p)) arrived = true;
      else hidden += arrived ? 1 : 0.04; // no more than 25 steps
      if (p.z >= 0 && onWords(p, line.drives)) words++;
    }
    if (!arrived) hidden += 10;
    hidden += Math.max(0, late - 5); // newcomers show up within a second and a half
    const over = words ? (words + 1) * STEP * (line.drives ? DRIVE : PACE) : 0;
    return Math.max(0, over - CORNER) + 3 * (hidden < 1 ? 0 : hidden);
  }

  // Somewhere in sight, clear of the words, or null.
  function clear(drives) {
    const { w, h } = Sky.view;
    const { x, y, radius: r } = body;
    const [x0, x1] = [Math.max(8, x - r), Math.min(w - 8, x + r)];
    const [y0, y1] = [Math.max(TALL + 8, y - r), Math.min(h - 5, y + r)];
    for (let i = 0; i < 40; i++) {
      const p = { x: pick([x0, x1]), y: pick([y0, y1]) };
      if (Math.hypot(p.x - x, p.y - y) < r * 0.94 && !onWords(p, drives)) return p;
    }
    return null;
  }

  // Somewhere just out of sight: over the horizon, or out of the window where the Moon
  // is bigger than that. Null if it is neither.
  function edge() {
    const { w, h } = Sky.view;
    const { x, y, radius: r } = body;
    const a = Math.random() * 2 * Math.PI;
    const [dx, dy] = [Math.sin(a), -Math.cos(a)];
    const toSide = (dx > 0 ? w + 8 - x : x + 8) / Math.abs(dx);
    const toEnd = (dy > 0 ? h + TALL + 3 - y : y + 1.5) / Math.abs(dy);
    let far = Math.min(toSide, toEnd);
    const back = far > r + 9;
    if (back) far = r * Math.cos(9.5 / r);
    return back || far < r * 0.95 ? { x: x + dx * far, y: y + dy * far, back } : null;
  }

  // The best of many lines, as { line, rest, wrong }, or null. It stops at the first one
  // with nothing wrong.
  function best(kind, drives, hurry) {
    const pace = (drives ? DRIVE : PACE * 0.88) * (hurry ? HURRY : 1); // hops take longer
    const here = kind === "cross" && along(who.line, who.time).place;
    let found = null;
    for (let i = 0; i < 40 && !(found && !found.wrong); i++) {
      const start = here ? onScreen(here) : edge();
      const end = clear(drives);
      if (!start || !end) continue;
      const from = here || onGround(start);
      // The ground turns while they are on their way, so aim for what will be there then.
      const steps = Math.hypot(end.x - start.x, end.y - start.y) / pace / STEP;
      const to = onGround(end, Math.round(steps));
      const long = Math.acos(Sky.clamp(Sky.dot(from, to), -1, 1));
      if (long < LINE[0] || long > LINE[1]) continue;
      const way = line(from, to, kind, drives, hurry);
      const rest = pick(REST);
      const wrong = trouble(way, 0, way.time + rest);
      if (!found || wrong < found.wrong) found = { line: way, rest, wrong };
    }
    return found;
  }

  // ---- coming, crossing and resting ---------------------------------------
  // Everything about the astronaut in sight:
  //   line, time      the line it is on, and for how many seconds. After the last hop it
  //   rest            has a rest for so many seconds
  //   hop, checked    which hop it is on, and when it last looked out for trouble
  //   left, waves     whether it faces left, and whether it waves while it rests
  const astronaut = (line) => ({
    line, rest: pick(REST), time: 0, hop: 0, checked: 0, left: Math.random() < 0.5, waves: false,
  });

  function setOff({ line, rest }) {
    Object.assign(who, { line, rest, time: 0, hop: 0, checked: 0, waves: Math.random() < 0.4 });
    const [a, b] = [onScreen(line.from), onScreen(line.to, Math.round(line.time / STEP))];
    if (Math.abs(b.x - a.x) > 2) who.left = b.x < a.x;
  }

  // On the ground, so this is the moment to go somewhere else if that is better.
  function decide() {
    const { line: now, time, rest } = who;
    const rested = time >= now.time + rest;
    const wrong = trouble(now, time, rested ? 5 : now.time + rest - time);
    if (!rested && (!wrong || time < who.checked)) return;
    who.checked = time + 0.5;

    const way = best("cross", now.drives, !!wrong);
    if (way && (!way.wrong || way.wrong < wrong)) return setOff(way);
    if (!rested) return;
    // Nowhere to go right now, so jump on the spot.
    setOff({ line: stay(along(now, time).place, now.drives), rest: pick(REST) });
  }

  function move(dt) {
    who.time += dt;
    const { place, hop } = along(who.line, who.time);
    const landed = hop !== who.hop;
    who.hop = hop;
    if (landed) prints.push({ place, age: 0, drives: who.line.drives });
    if (landed || who.time >= who.line.time) decide();
  }

  // Turned around the Moon by this much, as seen on screen.
  function aside(place, degrees) {
    const p = onScreen(place);
    const [x, y] = [(p.x - body.x) / body.radius, (p.y - body.y) / body.radius];
    const [c, s] = [Math.cos(degrees * Sky.RAD), Math.sin(degrees * Sky.RAD)];
    const [right, away] = [x * c + p.z * s, p.z * c - x * s];
    const M = look(0);
    return Sky.unit([0, 1, 2].map((i) => M[i] * right - M[3 + i] * y + M[6 + i] * away));
  }

  // The nearest place out of sight: straight on over the horizon.
  function hide(place) {
    const p = onScreen(place);
    const out = Math.atan2(p.y - body.y, p.x - body.x);
    const far = body.radius * Math.cos(13 / body.radius);
    const [dx, dy] = [far * Math.cos(out), far * Math.sin(out)];
    return onGround({ x: body.x + dx, y: body.y + dy, back: true });
  }

  // Who is in sight now that the Moon has turned a little?
  function lookAround(dt, still) {
    if (who && gone(onScreen(along(who.line, who.time).place))) {
      others.push({ place: along(who.line, who.time).place, drives: who.line.drives });
      who = null;
      wait = 0.4;
    }
    if (!who) {
      const next = others.findIndex(({ place }) => !gone(onScreen(place)));
      if (next >= 0) {
        const [{ place, drives }] = others.splice(next, 1);
        who = { ...astronaut(stay(place, drives)), rest: 0.3 };
      }
    }
    for (const one of others) if (!gone(onScreen(one.place))) one.place = hide(one.place);
    if (who || still || (wait -= dt) > 0) return;

    // Nobody has turned up, so the one nearest to being in sight comes in.
    wait = 0.3;
    others.sort((a, b) => onScreen(b.place).z - onScreen(a.place).z);
    const way = best("come", others[0].drives, true);
    if (!way) return;
    others.shift();
    who = astronaut(way.line);
    setOff(way);
  }

  // ---- drawing -----------------------------------------------------------
  function draw(g) {
    const { place, up, pose } = along(who.line, who.time);
    const p = onScreen(place);
    const { x: cx, y: cy, radius: r } = body;
    const far = Math.hypot(p.x - cx, p.y - cy) || 1;
    const [dx, dy] = [(p.x - cx) / far, (p.y - cy) / far];

    // At the edge of the Moon it steps onto the horizon, and behind it it sinks. In the
    // lower half it goes down over the edge instead.
    const over = Math.max(0, behind(p));
    const rim = Sky.clamp(1 - p.z / 0.35, 0, 1) * 4.5 * Math.abs(dx);
    const out = (over ? r : far) + (dy < 0 ? rim - 1.5 * over : 1.5 * over - rim);
    const [x, ground] = [Math.round(cx + dx * out), Math.round(cy + dy * out)];

    if (p.z > 0.2) {
      const wide = who.line.drives ? 6 : up > 3 ? 2 : 3;
      g.fillStyle = "rgba(5, 8, 24, 0.5)";
      g.fillRect(x - wide, ground + 1, 2 * wide + 1, 1);
    }
    const resting = who.time - who.line.time;
    const waving = who.waves && resting > 0.5 && resting % 0.5 < 0.25;
    const shape =
      who.line.drives ? pose
      : resting > 0 && resting < CROUCH ? "crouch"
      : waving ? "wave"
      : pose;
    const y = ground - Math.round(up);
    for (const [i, j, color] of inks[shape]) {
      const px = x + (who.left ? -i : i);
      if (over && Math.hypot(px - cx, y + j - cy) < r === dy < 0) continue;
      g.fillStyle = color;
      g.fillRect(px, y + j, 1, 1);
    }
  }

  const clearAll = () => {
    who = null;
    others = [];
    prints = [];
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

      if (who || others.length) lookAround(time.dt, time.reduced);
      if (time.reduced && !Sky.held) {
        // Nobody moves, so if nobody is in sight and clear of the words, start afresh.
        if (!who || onWords(onScreen(who.line.to), who.line.drives)) clearAll();
      }
      if (!who && !others.length) {
        const rover = Math.floor(Math.random() * HOW_MANY); // who has it
        const first = clear(rover === 0);
        if (!first) return;
        const start = onGround(first);
        for (let i = 0; i < HOW_MANY; i++) {
          others.push({ place: aside(start, (360 / HOW_MANY) * i), drives: i === rover });
        }
        const { place, drives } = others.shift();
        who = astronaut(stay(place, drives));
      }
      if (who && !time.reduced) move(time.dt);

      prints = prints.filter((p) => (p.age += time.dt) < PRINTS);
      for (const { place, age, drives } of prints) {
        const p = onScreen(place);
        if (p.z < 0.15) continue;
        const [x, y] = [Math.round(p.x), Math.round(p.y)];
        g.fillStyle = `rgba(5, 8, 24, ${age < PRINTS * 0.6 ? 0.45 : 0.22})`;
        if (drives) {
          // From the wheels on this side and the far one.
          g.fillRect(x - 4, y + 1, 2, 1);
          g.fillRect(x - 4, y - 1, 2, 1);
          continue;
        }
        g.fillRect(x - 1, y, 1, 1);
        g.fillRect(x + 1, y + 1, 1, 1);
      }
      if (who) draw(g);
    },
  });
})();
