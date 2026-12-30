// How many stars show at each zoom, and the faintest ones, which only come out when
// you are really close.
//
// The more room there is on screen, the more stars: a few hundred in the whole circle,
// tens of thousands at the closest zoom. They come and go in order of brightness, each
// one lighting up in a few steps. js/figures.js draws the brighter ones from
// data/stars.js; this file draws the rest from data/faint-stars.js.
(function () {
  // ---- things worth tuning -----------------------------------------------
  const STARS = 2800; // stars in the whole sky, when it is ROOM art pixels big
  const ROOM = 108000; // about what it is on the grass, before zooming
  // 1 = as crowded at every zoom, less = calmer the closer you are.
  const GROWTH = [0.7, 0.85]; // on the grass and on the chart
  const ON_CHART = 0.38; // share of them on the chart, which has all the lines as well
  const BEHIND = 0.35; // share of them while a section is open, so it stands out
  const FADE = 0.6; // a star is fully lit once there is room for this many times more
  const BOOST = 0.6; // 1 = stars look brighter the closer you are, 0 = always the same
  const LIGHT = [0.42, 0.6]; // how bright the faintest ones are, on the grass and the chart

  // ---- how many there are ------------------------------------------------
  // Returns how many stars show, how many of those are fully lit, and how many magnitudes
  // brighter than usual they all look.
  Sky.starsShown = (view) => {
    // The size of the whole sky in art pixels, if it were as spread out everywhere as in
    // the middle of the window. On the grass it gets more spread out away from there, so
    // take something in between that and the average over the window.
    const middle = 4 * Math.PI * view.scale ** 2;
    const room = Math.sqrt(middle * (middle + (1 - view.chart) * view.w * view.h));
    const shown =
      STARS * (room / ROOM) ** Sky.lerp(...GROWTH, view.chart) *
      Sky.lerp(1, ON_CHART, view.chart) * Sky.lerp(1, BEHIND, view.focus);
    return {
      shown,
      bright: shown / (1 + FADE),
      boost: BOOST * 2 * Math.log10(shown / STARS),
    };
  };

  // How far a star has lit up, 0 to 1, when `rank` stars are brighter than it.
  Sky.starFade = (rank, shown) => Sky.clamp((shown / rank - 1) / FADE, 0, 1);

  // ---- reading data/faint-stars.js ---------------------------------------
  // Three bytes for each star. tools/build-data.js says what is in them.
  function unpack({ steps, stars }) {
    const bytes = atob(stars);
    const total = bytes.length / 3;
    const [v, hue, rank] = [new Float32Array(total * 3), new Uint8Array(total), []];
    let ra = 0;
    let i = 0;
    for (const n of steps) {
      const before = Sky.stars.length + i;
      for (let k = 0; k < n; k++, i++) {
        ra += bytes.charCodeAt(i * 3);
        const rest = (bytes.charCodeAt(i * 3 + 1) << 8) | bytes.charCodeAt(i * 3 + 2);
        v.set(Sky.vec((ra * 360) / 8192, ((rest >> 3) * 180) / 8191 - 90), i * 3);
        hue[i] = rest & 7;
        // Within a step they are in order of place, so mix them up.
        rank.push(before + ((k * 0.6180339) % 1) * n);
      }
    }
    return { v, hue, rank: Float32Array.from(rank), total };
  }

  // ---- drawing -----------------------------------------------------------
  let faint = null; // unpacked the first time they are needed

  Sky.addLayer({
    name: "faint stars",
    z: 29, // behind the others
    draw(g, view) {
      const { shown, bright } = Sky.starsShown(view);
      if (shown <= Sky.stars.length || !window.FAINT_STARS) return;
      faint = faint || unpack(window.FAINT_STARS);

      const { w, h, cx, cy, scale, chart } = view;
      const [r0, r1, r2, r3, r4, r5, r6, r7, r8] = view.R;
      const light = Sky.lerp(...LIGHT, chart);
      // Skip whatever is further from the middle than the corners of the window.
      const corners = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => view.unproject(x, y));
      const edge = Math.max(-0.86, Math.min(...corners.map((c) =>
        c ? Sky.dot(c, [r6, r7, r8]) : -1
      )) - 0.01);

      const { v, hue, rank, total } = faint;
      for (let i = 0, o = 0; i < total; i++, o += 3) {
        const a = v[o], b = v[o + 1], c = v[o + 2];
        const z = r6 * a + r7 * b + r8 * c;
        if (z < edge || rank[i] >= shown) continue;
        const k = scale * Sky.stretch(z, chart);
        const x = Math.round(cx + (r0 * a + r1 * b + r2 * c) * k);
        const y = Math.round(cy - (r3 * a + r4 * b + r5 * c) * k);
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const fade = rank[i] < bright ? 1 : Sky.starFade(rank[i], shown);
        g.fillStyle = Sky.starShade(hue[i], light * fade);
        g.fillRect(x, y, 1, 1);
      }
    },
  });
})();
