// The engine's shared toolbox: maths, camera, layers, events, sprites.
// Nothing in here is about any particular person or constellation; all of that
// lives in content/.
//
// HOW DRAWING WORKS
//   The sky is drawn on a small canvas (one canvas pixel = one "art pixel") that
//   the browser scales up without smoothing. Each file in js/ adds a layer:
//
//     Sky.addLayer({ name, z, scene, init(), draw(g, view, time) })
//
//   Layers draw from low z to high z every frame. `g` is a 2D context in art
//   pixels. Always draw at whole numbers, with fillRect or sprites, never with
//   smoothing, gradients, arcs or partial alpha on edges.
//
//   There are two scenes: "field" (lying in the grass) and "chart" (the whole
//   sky in a circle). Sky.scene is the current one, and Sky.show(name) switches.
//   Everything then slides from its place in one to its place in the other, and
//   view.chart says how far along that is. A layer with a `scene` is only drawn
//   while some of that scene is showing, so during a switch both kinds are.
//
//   view.w, view.h         canvas size in art pixels
//   view.cx, view.cy       where the camera is pointing, in art pixels
//   view.scale             art pixels per radian at the centre
//   view.homeScale         the same, when fully zoomed out
//   view.chart             0 = the field, 1 = the chart, in between while switching
//   view.rim               radius of the circle's edge, in art pixels. It closes in
//                          from outside the window as view.chart goes to 1
//   view.focus             0 = home view, 1 = zoomed into a section
//   view.section           the section being zoomed into, or null
//   view.open              the same, but only once we are there
//   view.zoom              how far the visitor has zoomed in on the home view, 1 = not
//   view.near              how close we are to each planet that opens, such as
//                          { Moon: 0.5 }. 0 = home view, 1 = close enough to read it
//   view.project(v, out)   direction -> out.x, out.y (floats). false = behind us
//   view.around            while a constellation is open, or being left: { con, points,
//                          ... }. You can fly around it, so its stars are points in
//                          space, and so points.get(star) goes into
//   view.projectPoint(p, out)  which works like project. out.near is how much closer
//                          it is than the middle of the constellation: 1 = the same
//   view.unproject(x, y)   art pixel -> direction, or null outside the circle
//
//   Directions are unit vectors [x, y, z] in equatorial coordinates; make them
//   with Sky.vec(raDegrees, decDegrees).
//
//   time.now               milliseconds since load
//   time.dt                seconds since the last frame
//   time.date              simulated Date, sped up by SITE.timeLapse
//   time.reduced           true if the visitor asked their system for less motion
//
// EVENTS
//   Sky.on(name, fn) calls fn with what is in brackets when:
//
//     "enter" (section)    a zoom in starts
//     "leave" (section)    a zoom out starts
//     "scene" (name)       the sky switches between the field and the chart
//     "resize" ()          the canvas changes size
window.SITE = window.SITE || {};
window.SECTIONS = window.SECTIONS || [];
window.ICONS = window.ICONS || {};

window.Sky = (function () {
  const RAD = Math.PI / 180;
  const Sky = { RAD, layers: [], px: 3 };

  Sky.palette = {
    // the sky, dark to bright
    night: ["#0a1024", "#0e162f", "#131e3e", "#19274d", "#21335f", "#2b4073"],
    ink: "#e8ecff", // main text and brightest stars
    dim: "#98a2cf", // small grey text
    gold: "#ffd86b", // anything you can visit
    line: "#5d6cae", // constellation lines
    // star colours from hot to cool, picked by the catalogue's B-V colour index
    stars: ["#9db8ff", "#c9d8ff", "#f4f6ff", "#fff2cc", "#ffd39a", "#ffad75"],
  };

  // ---- maths -------------------------------------------------------------
  Sky.clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  Sky.lerp = (a, b, t) => a + (b - a) * t;
  Sky.ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  Sky.vec = (ra, dec) => [
    Math.cos(dec * RAD) * Math.cos(ra * RAD),
    Math.cos(dec * RAD) * Math.sin(ra * RAD),
    Math.sin(dec * RAD),
  ];
  Sky.dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  Sky.cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  Sky.unit = (a) => {
    const n = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / n, a[1] / n, a[2] / n];
  };

  // Small repeatable random generator, so scattered details do not jump around.
  Sky.random = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // Rotations are 9 numbers: the camera's right, up and forward directions.
  Sky.mul = (a, b) => {
    const o = new Array(9);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
      }
    }
    return o;
  };

  // Look along `forward`, with `towards` pointing up the screen, tilted by degrees.
  Sky.lookAt = (forward, towards, tilt) => {
    const f = Sky.unit(forward);
    let r = Sky.unit(Sky.cross(f, towards));
    let u = Sky.cross(r, f);
    const c = Math.cos((tilt || 0) * RAD);
    const s = Math.sin((tilt || 0) * RAD);
    [r, u] = [
      r.map((x, i) => x * c + u[i] * s),
      u.map((x, i) => x * c - r[i] * s),
    ];
    return [...r, ...u, ...f];
  };

  // Seen from inside the sky, right/up/forward is a mirrored set of axes, which a
  // quaternion cannot hold, so the forward row is flipped on the way in and out.
  const flip = (m) => [m[0], m[1], m[2], m[3], m[4], m[5], -m[6], -m[7], -m[8]];
  Sky.toQuat = (rows) => {
    const m = flip(rows);
    const t = m[0] + m[4] + m[8];
    let q;
    if (t > 0) {
      const s = Math.sqrt(t + 1) * 2;
      q = [s / 4, (m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s];
    } else if (m[0] > m[4] && m[0] > m[8]) {
      const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2;
      q = [(m[7] - m[5]) / s, s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s];
    } else if (m[4] > m[8]) {
      const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2;
      q = [(m[2] - m[6]) / s, (m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s];
    } else {
      const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2;
      q = [(m[3] - m[1]) / s, (m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4];
    }
    return q;
  };

  Sky.fromQuat = ([w, x, y, z]) => flip([
    1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y),
    2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x),
    2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y),
  ]);

  // One rotation after another: first b, then a.
  Sky.after = ([w, x, y, z], [W, X, Y, Z]) => {
    const q = [
      w * W - x * X - y * Y - z * Z,
      w * X + x * W + y * Z - z * Y,
      w * Y - x * Z + y * W + z * X,
      w * Z + x * Y - y * X + z * W,
    ];
    const n = Math.hypot(...q);
    return q.map((k) => k / n);
  };

  // Part of the way (t, 0 to 1) from one rotation to another.
  Sky.slerp = (a, b, t) => {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (d < 0) [b, d] = [b.map((x) => -x), -d];
    let ka = 1 - t;
    let kb = t;
    if (d < 0.9995) {
      const th = Math.acos(d);
      ka = Math.sin((1 - t) * th) / Math.sin(th);
      kb = Math.sin(t * th) / Math.sin(th);
    }
    const q = a.map((x, i) => x * ka + b[i] * kb);
    const n = Math.hypot(...q);
    return q.map((x) => x / n);
  };

  // ---- camera ------------------------------------------------------------
  Sky.scene = Object.keys(window.SITE.scenes || { field: {} })[0];

  // How far things spread out as they get further from where the camera points,
  // where z is 1 straight ahead and -1 right behind. `chart` is as in view.chart.
  //   0   stereographic: shapes stay true, but only about half the sky fits
  //   1   equal-area: the whole sky fits in a circle of radius 2, and things get
  //       squashed towards its edge
  // Anything in between is a mix, which is how the one slides into the other.
  Sky.stretch = (z, chart) => {
    const k = 2 / (1 + z);
    return chart === 0 ? k : chart === 1 ? Math.sqrt(k) : k ** (1 - chart / 2);
  };

  // The way back. `d` is the square of how far from the centre something is, where
  // the circle of the chart has radius 1, and the answer is (1 + z) / 2. There is no
  // formula for the mixes, so those come from a table, made again when `chart` changes.
  const table = new Float64Array(514); // at d / (1 + d) = 0, 1/512, 2/512, ...
  let tableFor = -1;
  Sky.unstretch = (d, chart) => {
    if (chart === 0) return 1 / (1 + d);
    if (chart === 1) return Math.max(0, 1 - d);
    if (tableFor !== chart) {
      tableFor = chart;
      for (let i = 0, c = 1; i < 512; i++) {
        const at = i / (512 - i);
        // Newton's method, starting from the answer before.
        for (let n = 0; n < 4; n++) {
          const p = at * c ** -chart;
          c = Math.max(c / 4, c - (c + p * c - 1) / (1 + p * (1 - chart)));
        }
        table[i] = c;
      }
    }
    const at = (d / (1 + d)) * 512;
    const i = at | 0;
    return table[i] + (table[i + 1] - table[i]) * (at - i);
  };

  const view = (Sky.view = {
    w: 0,
    h: 0,
    cx: 0,
    cy: 0,
    scale: 100,
    homeScale: 100,
    chart: Sky.scene === "chart" ? 1 : 0,
    rim: 200,
    focus: 0,
    section: null,
    zoom: 1,
    near: {},
    around: null,
    R: [1, 0, 0, 0, 1, 0, 0, 0, 1], // which way the camera is turned

    project(v, out) {
      const R = view.R;
      const z = R[6] * v[0] + R[7] * v[1] + R[8] * v[2];
      if (z < (view.chart ? -0.9999999 : -0.86)) return false;
      const k = view.scale * Sky.stretch(z, view.chart);
      out.x = view.cx + (R[0] * v[0] + R[1] * v[1] + R[2] * v[2]) * k;
      out.y = view.cy - (R[3] * v[0] + R[4] * v[1] + R[5] * v[2]) * k;
      return true;
    },

    projectPoint(p, out) {
      const { M, o } = view.around;
      const x = M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + o[0];
      const y = M[3] * p[0] + M[4] * p[1] + M[5] * p[2] + o[1];
      const z = M[6] * p[0] + M[7] * p[1] + M[8] * p[2] + o[2];
      const far = Math.hypot(x, y, z);
      if (z < -0.86 * far) return false;
      const k = (view.scale * Sky.stretch(z / far, view.chart)) / far;
      out.x = view.cx + x * k;
      out.y = view.cy - y * k;
      out.near = 1 / far;
      return true;
    },

    unproject(x, y) {
      const R = view.R;
      const a = (x - view.cx) / (2 * view.scale);
      const b = (view.cy - y) / (2 * view.scale);
      const d = a * a + b * b;
      if (view.chart && d >= (view.rim / view.scale / 2) ** 2) return null;
      const near = Sky.unstretch(d, view.chart);
      const k = 2 * near ** (1 - view.chart / 2);
      const X = a * k;
      const Y = b * k;
      const Z = 2 * near - 1;
      return [
        R[0] * X + R[3] * Y + R[6] * Z,
        R[1] * X + R[4] * Y + R[7] * Z,
        R[2] * X + R[5] * Y + R[8] * Z,
      ];
    },
  });

  // ---- layers and events -------------------------------------------------
  Sky.addLayer = (layer) => {
    Sky.layers.push(layer);
    Sky.layers.sort((a, b) => a.z - b.z);
  };

  const handlers = {};
  Sky.on = (name, fn) => (handlers[name] = handlers[name] || []).push(fn);
  Sky.emit = (name, arg) => (handlers[name] || []).forEach((fn) => fn(arg));

  // ---- sprites -----------------------------------------------------------
  // An icon is { colors: { letter: "#hex" }, rows: ["..aa..", ...] }.
  // "." and " " are see-through.
  const cache = {};
  Sky.icon = (name) => {
    if (cache[name]) return cache[name];
    const icon = window.ICONS[name];
    if (!icon) return null;

    const c = document.createElement("canvas");
    c.width = Math.max(...icon.rows.map((r) => r.length));
    c.height = icon.rows.length;
    const g = c.getContext("2d");
    icon.rows.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch === "." || ch === " ") return;
        g.fillStyle = icon.colors[ch] || "#f0f";
        g.fillRect(x, y, 1, 1);
      })
    );
    return (cache[name] = c);
  };

  // The same icon as an <img>, each art pixel drawn `size` CSS pixels wide.
  Sky.iconImage = (name, size) => {
    const c = Sky.icon(name);
    if (!c) return null;
    const img = new Image(c.width * size, c.height * size);
    img.src = c.toDataURL();
    img.alt = "";
    img.className = "icon";
    return img;
  };

  return Sky;
})();
