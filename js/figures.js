// The stars themselves, and the constellation figures that light up on hover.
(function () {
  const P = Sky.palette;
  const out = { x: 0, y: 0 };
  const mix = (a, b, t) => {
    const n = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
    return "#" + [0, 1, 2].map((i) => Math.round(Sky.lerp(n(a, i), n(b, i), t)).toString(16).padStart(2, "0")).join("");
  };
  // Each star colour in five brightness steps, so twinkling moves in pixel-art
  // jumps rather than smooth fades.
  const steps = [0.22, 0.42, 0.64, 0.84, 1];
  const ramp = (hex) => steps.map((t) => mix(P.night[1], hex, t));
  const ramps = P.stars.map(ramp);
  const goldRamp = ramp(P.gold);
  const custom = {};
  const lineColors = [0.35, 0.7, 1].map((t) => mix(P.night[1], P.line, t));

  const cross = (g, x, y, r) => {
    g.fillRect(x - r, y, 2 * r + 1, 1);
    g.fillRect(x, y - r, 1, 2 * r + 1);
  };
  // size 0 is one faint pixel, 6 is a big sparkle. `b` is brightness 0-4.
  Sky.drawStar = (g, x, y, size, colors, b) => {
    if (size <= 0) {
      g.fillStyle = colors[Math.max(0, b - 1)];
      return g.fillRect(x, y, 1, 1);
    }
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
    g.fillStyle = size >= 3 ? P.ink : colors[b];
    if (size >= 4) cross(g, x, y, 1);
    else g.fillRect(x, y, 1, 1);
  };

  const sizeAtHome = (m) => (m < 0.3 ? 4 : m < 1.6 ? 3 : m < 3 ? 2 : m < 4.4 ? 1 : 0);
  const sizeUpClose = (m) => (m < 1 ? 5 : m < 3 ? 4 : 3);

  // How far a star is drawn from its true spot while its constellation pops out.
  const popOut = (star, con, view) => {
    if (!con || con.pop < 0.01) return;
    const c = con.screen;
    const k = 0.07 * con.pop * (1 - view.focus);
    out.x += (out.x - c.x) * k;
    out.y += (out.y - c.y) * k;
  };
  const owner = new Map();

  // Screen position of a star in CSS pixels, as it is actually drawn.
  Sky.starAt = (star) => {
    if (!Sky.view.project(star.v, out)) return null;
    popOut(star, owner.get(star.hip), Sky.view);
    return { x: (Math.round(out.x) + 0.5) * Sky.px, y: (Math.round(out.y) + 0.5) * Sky.px };
  };

  function dotted(g, x0, y0, x1, y1, amount, offset) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    if (n > 2000) return;
    for (let i = 3; i < n * amount - 2; i++) {
      if ((i + offset) % 4 > 1) continue;
      g.fillRect(Math.round(Sky.lerp(x0, x1, i / n)), Math.round(Sky.lerp(y0, y1, i / n)), 1, 1);
    }
  }

  Sky.addLayer({
    name: "figures",
    z: 30,
    init() {
      for (const con of Object.values(Sky.constellations)) {
        con.screen = { x: 0, y: 0, visible: false };
        con.figure.forEach((s) => owner.set(s.hip, con));
        if (con.section) con.section.spots.forEach((s) => owner.set(s.star.hip, con));
      }
      Sky.stars.forEach((s) => (s.pop = 0));
    },
    draw(g, view, time) {
      const { w, h, focus } = view;
      const active = view.section && view.section.con;

      for (const con of Object.values(Sky.constellations)) {
        const on = con === Sky.hovered || con === active;
        con.pop = Sky.clamp(con.pop + (on ? time.dt * 3.5 : -time.dt * 3), 0, 1);
        con.screen.visible = view.project(con.center, out);
        con.screen.x = out.x;
        con.screen.y = out.y;
        if (con.pop > 0) drawLines(g, con, view, time, con === active);
      }

      const faintest = Sky.lerp(5.3, 6.6, focus);
      const beat = time.now / 1000;
      for (const star of Sky.stars) {
        if (star.hidden || (star.mag > faintest && !star.major)) continue;
        if (!view.project(star.v, out)) continue;
        const con = star.major && owner.get(star.hip);
        if (con) popOut(star, con, view);
        const x = Math.round(out.x);
        const y = Math.round(out.y);
        if (x < -8 || y < -8 || x > w + 8 || y > h + 8) continue;

        const chosen = con && con === active;
        const gold = con && con.section && star.item;
        let size = sizeAtHome(star.mag);
        if (chosen) size = Math.round(Sky.lerp(size, sizeUpClose(star.mag), focus));
        if (gold) size = Math.max(size, 2);
        if (con && con === Sky.hovered && !chosen) size = Math.max(size, 1) + (con.pop > 0.4 ? 1 : 0);

        star.pop = Sky.clamp(star.pop + (Sky.hoveredStar === star ? time.dt * 6 : -time.dt * 5), 0, 1);
        if (star.pop > 0.3) size += star.pop > 0.7 ? 2 : 1;

        const wave = time.reduced ? 0.5 : Math.sin(beat * (1 + star.phase * 1.8) + star.phase * 40);
        let b = (star.mag < 3.5 ? 4 : star.mag < 5 ? 3 : 2) - (wave < -0.55 ? 1 : 0) - (wave < -0.9 ? 1 : 0);
        if (con && con.pop > 0.3) b = 4;
        if (active && !chosen && focus > 0.5) b = Math.min(b, 2); // let the chosen figure stand out

        let colors = gold ? goldRamp : ramps[star.hue];
        if (star.item && star.item.color && star.pop > 0) colors = custom[star.item.color] = custom[star.item.color] || ramp(star.item.color);
        Sky.drawStar(g, x, y, size, colors, b);
      }
    },
  });

  function drawLines(g, con, view, time, chosen) {
    const amount = Sky.ease(con.pop);
    const offset = time.reduced ? 0 : 3 - (Math.floor(time.now / 260) % 4);
    g.fillStyle = lineColors[chosen ? 1 : 2];
    for (const [a, b] of con.segments) {
      if (!view.project(a.v, out)) continue;
      popOut(a, con, view);
      const x0 = out.x, y0 = out.y;
      if (!view.project(b.v, out)) continue;
      popOut(b, con, view);
      dotted(g, x0, y0, out.x, out.y, amount, offset);
    }
  }
})();
