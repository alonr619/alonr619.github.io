// The stars themselves, and the constellation figures that light up on hover.
(function () {
  const P = Sky.palette;
  const out = { x: 0, y: 0 };
  const mix = (a, b, t) => {
    const n = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
    return (
      "#" +
      [0, 1, 2]
        .map((i) => Math.round(Sky.lerp(n(a, i), n(b, i), t)).toString(16).padStart(2, "0"))
        .join("")
    );
  };

  // Each star colour in five brightness steps, so twinkling moves in pixel-art
  // jumps rather than smooth fades. After those comes the middle of a big star.
  const FIELD = [0.22, 0.42, 0.64, 0.84, 1];
  const CHART = [0.45, 0.6, 0.76, 0.9, 1]; // brighter, as there is more to see
  const rampOf = (steps, hex, middle = P.ink) =>
    [...steps.map((t) => mix(P.night[1], hex, t)), middle];

  // While a constellation is open, its stars with something on them are gold through and
  // through, and the others are silver. They change on the way there, in a few jumps, and
  // change back on the way out.
  const OPENING = 1.3; // seconds that takes, as long as the flight there (js/main.js)
  const JUMPS = 6;
  const OPEN = [0.4, 0.62, 0.84, 0.94, 1];
  const openGold = rampOf(OPEN, P.gold, mix(P.gold, "#ffffff", 0.4));
  const openSilver = rampOf(OPEN, P.silver, mix(P.silver, "#ffffff", 0.6));
  const change = (from, to) =>
    Array.from({ length: JUMPS + 1 }, (_, i) => from.map((c, k) => mix(c, to[k], i / JUMPS)));

  const inks = (steps) => {
    const ramp = (hex) => rampOf(steps, hex);
    const stars = P.stars.map((hex) => change(ramp(hex), openSilver));
    return { steps, ramp, stars, gold: change(ramp(P.gold), openGold), custom: {} };
  };
  // From the one to the other in a few jumps, for while the scenes switch.
  const allInks = [0, 0.25, 0.5, 0.75, 1].map((t) =>
    inks(FIELD.map((b, i) => Sky.lerp(b, CHART[i], t)))
  );

  // The smallest stars are one pixel, so they can come and go in finer steps.
  // `light` is from 0 (as dark as the haze) to 1 (the full colour).
  const SHADES = 16;
  const shades = P.stars.map((hex) =>
    Array.from({ length: SHADES + 1 }, (_, i) => mix(P.night[3], hex, i / SHADES))
  );
  Sky.starShade = (hue, light) => shades[hue][Math.round(light * SHADES)];

  // Line colours. Where there are two, the first is for ordinary constellations
  // and the second for the ones with a section.
  const chosenColor = mix(P.night[1], P.line, 0.8); // zoomed in
  const hoverColors = [mix(P.line, P.ink, 0.35), mix(P.gold, "#ffffff", 0.45)];
  const glowColor = mix(P.night[1], P.gold, 0.42); // either side of a hovered gold line
  // Always on. The gold ones step back while you are zoomed in on something else, and
  // the others come up in these steps when the scene they are always on in slides in.
  const restColors = [0.16, 0.32, 0.48, 0.64].map((t) => mix(P.night[1], P.line, t));
  const restGold = [0.95, 0.75, 0.55, 0.4].map((t) => mix(P.night[1], P.gold, t));
  const scenes = window.SITE.scenes || {};
  const alwaysOn = (con, { lines } = {}) =>
    lines === "all" || (lines === "mine" && con.section) ? 1 : 0;

  // Light of the stars that lines join, when there is no room for them otherwise.
  const JOINT = 0.5;
  // Gold stars are at least size 2, or 1 when stars have to look this much fainter.
  const CROWDED = -1.1;

  const cross = (g, x, y, r) => {
    g.fillRect(x - r, y, 2 * r + 1, 1);
    g.fillRect(x, y - r, 1, 2 * r + 1);
  };

  // size 1 is one pixel, 6 is a big sparkle. `b` is brightness 0-4.
  function drawStar(g, x, y, size, colors, b) {
    if (size >= 2) {
      g.fillStyle = colors[Math.max(0, b - 3)];
      cross(g, x, y, size === 2 ? 1 : size + (b > 3 ? 1 : 0));
    }
    if (size >= 3) {
      g.fillStyle = colors[Math.max(0, b - 2)];
      cross(g, x, y, size - 1);
      g.fillRect(x - 1, y - 1, 3, 3);
    }
    if (size >= 5) {
      g.fillStyle = colors[Math.max(0, b - 1)];
      g.fillRect(x - 2, y - 1, 5, 3);
      g.fillRect(x - 1, y - 2, 3, 5);
    }
    g.fillStyle = colors[size >= 3 ? 5 : b];
    if (size >= 4) cross(g, x, y, 1);
    else g.fillRect(x, y, 1, 1);
  }

  // From the magnitude. 0 is a single pixel that is fainter still.
  const sizeAtHome = (m) => (m < 0.3 ? 4 : m < 1.6 ? 3 : m < 3 ? 2 : m < 4.4 ? 1 : 0);
  const sizeUpClose = (m) => (m < 1 ? 5 : m < 3 ? 4 : 3);

  // A constellation pops out while you point at it: everything moves away from its middle,
  // by this much of how far it is from there, but never by more than `most` pixels.
  // `back` is where something on the screen was before that (axis 0 is x, and 1 is y).
  Sky.popOf = (con, view) => {
    const most = con.section ? 10 : 6;
    const much = (con.section ? 0.13 : 0.07) * con.pop * (1 - view.focus);
    const { x, y } = con.screen;
    const back = (at, axis) => {
      const far = at - (axis ? y : x);
      return at - Sky.clamp(far * (much / (1 + much)), -most, most);
    };
    return { most, much, back };
  };

  // How far a star is drawn from its true spot because of that.
  const popOut = (star, con, view) => {
    if (!con || con.pop < 0.01) return;

    const c = con.screen;
    const { most, much } = Sky.popOf(con, view);
    out.x += Sky.clamp((out.x - c.x) * much, -most, most);
    out.y += Sky.clamp((out.y - c.y) * much, -most, most);
    if (!view.chart) return;

    // On the chart, never past the rim.
    const far = Math.hypot(out.x - view.cx, out.y - view.cy) / (view.rim - 2);
    if (far > 1) {
      out.x = view.cx + (out.x - view.cx) / far;
      out.y = view.cy + (out.y - view.cy) / far;
    }
  };

  const owner = new Map(); // star id -> the constellation it is drawn with

  // Screen position of a star in CSS pixels, as it is actually drawn.
  Sky.starAt = (star) => {
    if (!Sky.view.project(star.v, out)) return null;
    popOut(star, owner.get(star.hip), Sky.view);
    return { x: (Math.round(out.x) + 0.5) * Sky.px, y: (Math.round(out.y) + 0.5) * Sky.px };
  };

  // Dots along a path of screen points, drawn as far as `amount` (0 to 1). Each
  // one is `dash` pixels long, and a new one starts every `gap` pixels. `fat` is
  // how many extra pixels to paint on every side.
  function dotted(g, path, amount, offset, dash, gap, fat = 0) {
    let total = 0;
    for (let i = 1; i < path.length; i++) {
      total += Math.max(
        Math.abs(path[i].x - path[i - 1].x),
        Math.abs(path[i].y - path[i - 1].y)
      );
    }
    if (total > 4000) return;

    let walked = 0;
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]];
      const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      // Near the edge of the chart a line can jump from one side to the other.
      const jump = path.length > 2 && n > 60;
      const { w, h } = Sky.view;
      const unseen =
        Math.max(a.x, b.x) < -2 || Math.max(a.y, b.y) < -2 ||
        Math.min(a.x, b.x) > w + 2 || Math.min(a.y, b.y) > h + 2;
      for (let j = 0; j < n && !jump && !unseen; j++) {
        const at = walked + j;
        if (at < 3 || at > total * amount - 2) continue;
        if (Math.floor(at + offset) % gap >= dash) continue;
        g.fillRect(
          Math.round(Sky.lerp(a.x, b.x, j / n)) - fat,
          Math.round(Sky.lerp(a.y, b.y, j / n)) - fat,
          1 + 2 * fat,
          1 + 2 * fat
        );
      }
      walked += n;
    }
  }

  Sky.addLayer({
    name: "figures",
    z: 30,
    init() {
      for (const con of Object.values(Sky.constellations)) {
        con.screen = { x: 0, y: 0, visible: false };
        con.open = 0; // how far its stars have turned gold and silver, 0 to 1
        con.figure.forEach((s) => owner.set(s.hip, con));
      }
      // A section's own stars always go with it.
      for (const { con, spots } of Sky.sections) {
        spots.forEach((s) => owner.set(s.star.hip, con));
      }
      Sky.stars.forEach((s) => (s.pop = 0));
    },

    draw(g, view, time) {
      const { w, h, focus } = view;
      const active = view.section && view.section.con;
      const { steps, ramp, stars, gold: goldRamp, custom } = allInks[Math.round(view.chart * 4)];

      for (const con of Object.values(Sky.constellations)) {
        const on = con === Sky.hovered || con === active;
        // Some stars are in two figures. They go with the one that lights up.
        if (on) con.figure.forEach((s) => s.item || owner.set(s.hip, con));
        con.pop = Sky.clamp(con.pop + (on ? time.dt * 3.5 : -time.dt * 3), 0, 1);
        const step = time.reduced ? 1 : time.dt / OPENING;
        con.open = Sky.clamp(con.open + (con === active ? step : -step), 0, 1);
        con.screen.visible = view.project(con.center, out);
        con.screen.x = out.x;
        con.screen.y = out.y;

        // How strongly its lines are always there: 0 to 4.
        const [field, chart] = [scenes.field, scenes.chart].map((s) => alwaysOn(con, s));
        const always = Math.round(Sky.lerp(field, chart, view.chart) * 4);
        con.always = always / 4;
        if (always && con !== active && con.pop < 1) {
          g.fillStyle = con.section ? restGold[Math.round(focus * 3)] : restColors[always - 1];
          trace(g, con, view, 1, 0, con.section ? 2 : 1, 3);
        }
        if (con.pop > 0 && con.section && con !== active) {
          // A solid bright line with a glow around it.
          g.fillStyle = glowColor;
          trace(g, con, view, Sky.ease(con.pop), 0, 1, 1, 1);
          g.fillStyle = hoverColors[1];
          trace(g, con, view, Sky.ease(con.pop), 0, 1, 1);
        } else if (con.pop > 0) {
          g.fillStyle = con === active ? chosenColor : hoverColors[0];
          trace(
            g,
            con,
            view,
            Sky.ease(con.pop),
            time.reduced ? 0 : 3 - (Math.floor(time.now / 260) % 4),
            2,
            4
          );
        }
      }

      // Zooming in brings out fainter stars, as a telescope would (js/faint-stars.js).
      const { shown, bright, boost } = Sky.starsShown(view);
      const beat = time.now / 1000;
      for (let i = 0; i < Sky.stars.length; i++) {
        const star = Sky.stars[i];
        if (star.hidden || (i >= shown && !star.major)) continue;
        const con = star.major && owner.get(star.hip);
        const gold = con && con.section && star.item;
        // How far it has lit up. Gold ones always are, and so is a whole figure that
        // is pointed at. Where lines always show, so do the stars they join.
        let fade = gold || i < bright ? 1 : Sky.starFade(i, shown);
        if (con && con.pop > fade) fade = con.pop;
        const joint = con ? JOINT * con.always : 0;
        if (!fade && !joint) continue;

        if (!view.project(star.v, out)) continue;
        if (con) popOut(star, con, view);
        const x = Math.round(out.x);
        const y = Math.round(out.y);
        if (x < -8 || y < -8 || x > w + 8 || y > h + 8) continue;

        const chosen = con && con === active;
        const mag = star.mag - boost;
        let size = fade < 1 ? 0 : sizeAtHome(mag);
        if (con && con.open) size = Math.round(Sky.lerp(size, sizeUpClose(star.mag), con.open));
        if (gold) size = Math.max(size, boost < CROWDED ? 1 : 2);
        if (con && con === Sky.hovered && !chosen) {
          size = Math.max(size, 1) + (con.pop > 0.4 ? 1 : 0) + (gold && con.pop > 0.8 ? 1 : 0);
        }

        if (star.pop || Sky.hoveredStar === star) {
          const change = Sky.hoveredStar === star ? time.dt * 6 : -time.dt * 5;
          star.pop = Sky.clamp(star.pop + change, 0, 1);
        }
        if (star.pop > 0.3) size += star.pop > 0.7 ? 2 : 1;

        const wave = time.reduced
          ? 0.5
          : Math.sin(beat * (1 + star.phase * 1.8) + star.phase * 40);
        let b =
          (mag < 3.5 ? 4 : mag < 5 ? 3 : 2) -
          (wave < -0.55 ? 1 : 0) -
          (wave < -0.9 ? 1 : 0);
        if (gold) b = Math.max(b, 3);
        if (con && con.pop > 0.3) b = 4;
        if (view.section && !chosen && focus > 0.5) b = Math.min(b, 2); // let it stand out

        if (size <= 0) {
          const light = steps[Math.max(0, b - 1)] * fade;
          g.fillStyle = Sky.starShade(star.hue, Math.max(light, joint));
          g.fillRect(x, y, 1, 1);
          continue;
        }
        let colors = (gold ? goldRamp : stars[star.hue])[Math.round(con ? con.open * JUMPS : 0)];
        const tint = star.item && star.item.color;
        if (tint && star.pop > 0) colors = custom[tint] = custom[tint] || ramp(tint);
        drawStar(g, x, y, size, colors, b);
      }
    },
  });

  // Straight lines on the sky are curved on the chart, so these are a few points
  // along each one. They never change, so they are only worked out once.
  const between = new Map();
  function pointsOn(line) {
    if (!between.has(line)) {
      const [a, b] = line;
      between.set(line, [1, 2, 3, 4, 5, 6, 7].map((i) =>
        Sky.unit(a.v.map((n, k) => Sky.lerp(n, b.v[k], i / 8)))
      ));
    }
    return between.get(line);
  }

  // All the lines of one constellation.
  function trace(g, con, view, ...dots) {
    for (const line of con.segments) {
      const [a, b] = line;
      if (!view.project(a.v, out)) continue;
      popOut(a, con, view);
      const path = [{ ...out }];
      for (const v of view.chart ? pointsOn(line) : []) {
        if (!view.project(v, out)) continue;
        popOut(a, con, view);
        path.push({ ...out });
      }

      if (!view.project(b.v, out)) continue;
      popOut(b, con, view);
      path.push({ ...out });
      dotted(g, path, ...dots);
    }
  }
})();
