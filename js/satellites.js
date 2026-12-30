// Little satellites that cross the sky every once in a while, in both scenes.
//
// Each one flies in a straight line past the middle of the view, at a steady pace. It
// comes out of the Earth's shadow, flashes once when its panels catch the sun, and
// goes. The path stays put over the ground while the stars turn behind it.
//
// SITE.satelliteEvery is the number of seconds between them (0 for none).
// Sky.flySatellite() sends one right away, Sky.flySatellite("station") a certain one.
(function () {
  // ---- things worth tuning -----------------------------------------------
  const PACE = 0.08; // screens per second, where a screen is its average side
  const LONGEST = 15; // seconds, so that one is always gone before the next is due
  const DUE = [0.55, 0.65]; // when in every round of satelliteEvery. bird.js has its own
  const MIDDLE = 0.18; // how far from the middle of the view they may pass, in screens
  const MIDDLE_ANGLE = 0.8; // and in radians, which is less when the whole sky is small
  const FADE = 0.7; // seconds to come out of the shadow, or go into it
  const GLINT = 0.5; // seconds the flash lasts

  // ---- the drawings, flying to the right ---------------------------------
  const COLORS = {
    w: "#f4f6ff", s: "#b4bee6", d: "#6b78b0", // metal: sunny, shaded, dark
    b: "#3f6fd0", c: "#78aef5", // blue solar panels
    o: "#e0935a", p: "#a5603f", // copper ones
  };
  const KINDS = {
    classic: [
      "......s......",
      "bcbc.www.bcbc",
      "cbcbswwdscbcb",
      "bcbc.sdd.bcbc",
      "......s......",
      ".....www.....",
    ],
    station: [
      "op.op.....op.op",
      "op.op..w..op.op",
      "op.op..w..op.op",
      "ssssssswsssssss",
      "op.op.wwd.op.op",
      "op.op..d..op.op",
      "op.op.....op.op",
    ],
    telescope: [
      "...bcbc......",
      "...cbcb......",
      ".....s.....ww",
      ".wwwwwwwwww..",
      "dsssssssssw..",
      ".dddddddddd..",
      ".....s.......",
      "...bcbc......",
      "...cbcb......",
    ],
    sputnik: [
      "ss...........",
      "..sss....ww..",
      ".....ss.wwww.",
      "ddd....swwwws",
      "...ddddsswwss",
      "ddd....dsssss",
      ".....ss.dsss.",
      "..sss....dd..",
      "ss...........",
    ],
  };

  // How they look at each step out of the shadow, and in the flash.
  const NIGHT = Sky.palette.night[1];
  const inks = [0.25, 0.5, 0.75, 1].map((lit) =>
    Object.fromEntries(Object.entries(COLORS).map(([k, hex]) => [k, mix(NIGHT, hex, lit)]))
  );
  const flash = { ...COLORS, b: "#c9d8ff", c: "#ffffff", o: "#ffe9c9", p: "#ffffff", s: "#ffffff" };

  function mix(a, b, t) {
    const channel = (i) => {
      const [from, to] = [a, b].map((hex) => parseInt(hex.slice(i, i + 2), 16));
      return Math.round(Sky.lerp(from, to, t)).toString(16).padStart(2, "0");
    };
    return "#" + channel(1) + channel(3) + channel(5);
  }

  // ---- working out a path ------------------------------------------------
  const STEP = 4; // art pixels between two points of a path
  const pick = ([least, most]) => Sky.lerp(least, most, Math.random());
  function plan(view, name) {
    // A spot near the middle, and a direction to pass it in.
    const screen = Math.sqrt(view.w * view.h);
    const reach = Math.min(MIDDLE * screen, MIDDLE_ANGLE * view.scale);
    const [x, y] = [view.cx + pick([-reach, reach]), view.cy + pick([-reach, reach])];
    const way = Math.random() * 2 * Math.PI;
    const [dx, dy] = [Math.cos(way), Math.sin(way)];

    // Follow that line both ways until it leaves the window or the circle, and note
    // which part of the sky is behind it every few pixels.
    const walk = (step) => {
      const places = [];
      for (let far = 0; ; far += step) {
        const [px, py] = [x + dx * far, y + dy * far];
        const v = view.unproject(px, py);
        if (!v) return places;
        places.push(v);
        if (px < -9 || py < -9 || px > view.w + 9 || py > view.h + 9) return places;
      }
    };
    const path = [...walk(-STEP).reverse(), ...walk(STEP).slice(1)];

    const kinds = Object.keys(KINDS);
    const kind = KINDS[name] ? name : kinds[Math.floor(Math.random() * kinds.length)];
    const long = Math.min(LONGEST, ((path.length - 1) * STEP) / (PACE * screen));
    return {
      path, kind, long,
      time: 0,
      glint: long * pick([0.3, 0.6]), // when it flashes
      pixels: turned(KINDS[kind], dx, dy),
    };
  }

  // A drawing as a list of pixels around its middle, turned to fly towards dx, dy.
  function turned(rows, dx, dy) {
    const steep = Math.abs(dy) > Math.abs(dx);
    const pixels = [];
    rows.forEach((row, j) =>
      [...row].forEach((ink, i) => {
        if (ink === ".") return;
        const ahead = (i - (row.length >> 1)) * ((steep ? dy : dx) < 0 ? -1 : 1);
        const across = j - (rows.length >> 1);
        pixels.push(steep ? { x: across, y: ahead, ink } : { x: ahead, y: across, ink });
      })
    );
    return pixels;
  }

  // Which way it is from us now.
  function direction({ path, time, long, start }, now) {
    const at = Math.min(0.9999, time / long) * (path.length - 1);
    const [a, b] = [path[Math.floor(at)], path[Math.floor(at) + 1]];
    const [x, y, z] = Sky.unit(a.map((n, i) => Sky.lerp(n, b[i], at % 1)));
    // The stars have turned since it set off, but its path has not.
    const day = ((now - start) / 86164100) * 2 * Math.PI;
    return [x * Math.cos(day) - y * Math.sin(day), x * Math.sin(day) + y * Math.cos(day), z];
  }

  // ---- the layer ---------------------------------------------------------
  const SIZE = 19; // of its picture, in art pixels
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext("2d");

  const out = { x: 0, y: 0 };
  let flight = null;
  let round = -1; // of satelliteEvery, the last one that had its satellite
  let due = pick(DUE);

  Sky.flySatellite = (kind) => (flight = plan(Sky.view, kind));

  Sky.addLayer({
    name: "satellites",
    z: 41, // in front of the planets
    draw(g, view, time) {
      const now = time.now / 1000 / window.SITE.satelliteEvery - due;
      if (now > round + 1 && now < Infinity) {
        round = Math.floor(now);
        due = pick(DUE);
        // One that was due while a section was open is left out.
        const late = now - round > 0.05;
        if (!flight && !late && !time.reduced && !view.focus) Sky.flySatellite();
      }
      if (!flight) return;

      flight.start = flight.start || time.date;
      flight.time += time.dt;
      if (flight.time > flight.long || time.reduced) return (flight = null);
      if (!view.project(direction(flight, time.date), out)) return;
      const x = Math.round(out.x) - (SIZE >> 1);
      const y = Math.round(out.y) - (SIZE >> 1);
      if (x < -SIZE || y < -SIZE || x > view.w || y > view.h) return;
      paint(view, x, y);
      g.drawImage(canvas, x, y);
    },
  });

  function paint(view, x, y) {
    const { time, long, glint, pixels } = flight;
    const lit = Sky.clamp(Math.min(time, long - time) / FADE, 0, 1);
    const shine = 1 - Math.abs((time - glint) / GLINT) * 2; // above 0 during the flash
    const colors = shine > 0 ? flash : inks[Math.floor(lit * 3.99)];
    const mid = SIZE >> 1;

    c.clearRect(0, 0, SIZE, SIZE);
    const dot = (dx, dy, color) => {
      if (!view.unproject(x + mid + dx, y + mid + dy)) return; // outside the circle
      c.fillStyle = color;
      c.fillRect(mid + dx, mid + dy, 1, 1);
    };
    for (const p of pixels) dot(p.x, p.y, colors[p.ink]);
    if (shine > 0.3) {
      const arm = shine > 0.65 ? 5 : 3;
      for (let i = -arm; i <= arm; i++) {
        dot(i, 0, "#ffffff");
        dot(0, i, "#ffffff");
      }
    }

    // Grass is nearer, so cut out whatever is behind a blade.
    if (Sky.grass && Sky.scene === "field" && view.focus < 1) {
      c.globalCompositeOperation = "destination-out";
      c.drawImage(Sky.grass, x, y, SIZE, SIZE, 0, 0, SIZE, SIZE);
      c.globalCompositeOperation = "source-over";
    }
  }
})();
