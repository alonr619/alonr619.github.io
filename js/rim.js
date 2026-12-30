// The edge of the chart scene: the ring around the circle, and the dark outside it.
(function () {
  // ---- things worth tuning -----------------------------------------------
  const OUTSIDE = "#050815"; // around the circle
  const RIM = ["#2b4073", "#5d6cae", "#b8c3ec"]; // outer ring, inner ring, hour marks

  // ---- the layer ---------------------------------------------------------
  // Everything outside the circle, and the ring around it, with a mark for each
  // of the 24 hours of right ascension that turns along with the stars.
  function paint(g, view) {
    const { cx, cy, w, h, rim: r } = view;
    if (r > Math.hypot(w, h)) return;

    g.fillStyle = OUTSIDE;
    for (let y = 0; y < h; y++) {
      const half = Math.sqrt(Math.max(0, r * r - (y - cy) * (y - cy)));
      g.fillRect(0, y, Math.round(cx - half), 1);
      g.fillRect(Math.round(cx + half), y, w, 1);
    }

    const steps = Math.ceil(r * 7);
    for (const [grow, color] of [[1, RIM[1]], [4, RIM[0]]]) {
      g.fillStyle = color;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const x = Math.round(cx + Math.cos(a) * (r + grow));
        const y = Math.round(cy + Math.sin(a) * (r + grow));
        if (x >= 0 && y >= 0 && x < w && y < h) g.fillRect(x, y, 1, 1);
      }
    }

    const roll = Math.atan2(view.R[3], view.R[0]);
    g.fillStyle = RIM[2];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 - roll;
      const size = i % 6 ? 1 : 2;
      g.fillRect(
        Math.round(cx + Math.cos(a) * (r + 2.5) - size / 2),
        Math.round(cy + Math.sin(a) * (r + 2.5) - size / 2),
        size, size
      );
    }
  }

  // Drawn after the shooting stars, so they disappear behind it. While the scenes
  // switch it is drawn over the stars, planets and grass as well, because that is
  // when they slide in and out under its edge.
  Sky.addLayer({
    name: "rim",
    scene: "chart",
    z: 25,
    draw: (g, view) => view.chart === 1 && paint(g, view),
  });
  Sky.addLayer({
    name: "rim, switching",
    scene: "chart",
    z: 42,
    draw: (g, view) => view.chart < 1 && paint(g, view),
  });
})();
