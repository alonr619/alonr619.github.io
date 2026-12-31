// Works out where to look in the field scene, so that everything that opens (the
// constellations with a section, and the Moon or a planet with one) is clear of the
// grass, the edges and the words in the corners.
//
// They are spread over most of the sky, and the Moon goes all the way round it every
// month, so no one view always works. This tries a few thousand and improves the best.
(function () {
  // ---- things worth tuning -----------------------------------------------
  const GRASS = 0.13; // how far the grass reaches in, compared with the window's short side
  const ROOM = 45; // CSS pixels everything should stay away from grass and words
  const AHEAD = 120; // seconds. The view should still be fairly good that much later,
  const LATER = 0.35; // and this is how much that counts, compared with now
  const FAR = 70; // most degrees from the pole. Near it, the sky turns on the spot
  const LEAN = 0.4; // how much every degree from the pole counts against a view
  const GOOD = 60; // a view this good is kept, however long ago it was picked

  // ---- how good is a view? -----------------------------------------------
  const corners = new Map(); // where the words in the corners were last seen
  let stars = []; // [direction, how much it counts], now and later
  let sample = []; // a few of them, for a first rough look
  let place = null; // the window, in art pixels

  function prepare(scale, pole) {
    for (const id of ["intro", "views", "index", "foot"]) {
      const r = document.getElementById(id).getBoundingClientRect();
      if (r.width) corners.set(id, [r.left, r.top, r.right, r.bottom].map((n) => n / Sky.px));
    }
    const { w, h } = Sky.view;
    const grass = GRASS * Math.min(w, h);
    place = { w, h, grass, scale, pole, corners: [...corners.values()] };

    const turned = Math.min(40, (AHEAD * (window.SITE.timeLapse || 1)) / 240) * Sky.RAD;
    const [c, s] = [Math.cos(turned), Math.sin(turned)];
    // Every section counts as much as the next, however many stars it has.
    const now = Sky.sections.flatMap(({ body, spots }) =>
      body ? [[body.v, 15]] : spots.map(({ star }) => [star.v, 15 / spots.length])
    );
    const later = now.map(([[x, y, z], n]) => [[x * c + y * s, y * c - x * s, z], n * LATER]);
    stars = [...now, ...later];
    sample = now.filter(([, n], i) => n === 15 || i % 3 === 0);
  }

  // 0 is perfect. R is the way the camera is turned, as in view.R.
  function badness(R, stars) {
    const { w, h, grass, scale, corners } = place;
    let sum = 0;
    for (const [v, counts] of stars) {
      const z = R[6] * v[0] + R[7] * v[1] + R[8] * v[2];
      const k = (2 * scale) / Math.max(0.01, 1 + z);
      const x = w / 2 + (R[0] * v[0] + R[1] * v[1] + R[2] * v[2]) * k;
      const y = h / 2 - (R[3] * v[0] + R[4] * v[1] + R[5] * v[2]) * k;
      let room = Math.min(x, w - x, y, h - y) - grass;
      for (const [left, top, right, bottom] of corners) {
        room = Math.min(room, Math.max(left - x, x - right, top - y, y - bottom));
      }
      const short = Math.min(150, ROOM - room * Sky.px); // further out is no worse
      if (short > 0) sum += counts * short * (1 + short / 80);
    }
    return sum;
  }
  const lean = (R) => Math.acos(Sky.clamp(Sky.dot(R.slice(6), place.pole), -1, 1)) / Sky.RAD;
  const score = (R, some = stars) => badness(R, some) + LEAN * lean(R);

  // ---- finding the best one ----------------------------------------------
  // Turned a little about the camera's own right, up or forward.
  function nudge(R, axis, degrees) {
    const [c, s] = [Math.cos(degrees * Sky.RAD), Math.sin(degrees * Sky.RAD)];
    const [i, j] = [((axis + 1) % 3) * 3, ((axis + 2) % 3) * 3];
    const out = [...R];
    for (let k = 0; k < 3; k++) {
      out[i + k] = R[i + k] * c + R[j + k] * s;
      out[j + k] = R[j + k] * c - R[i + k] * s;
    }
    return out;
  }

  function improve(R) {
    let best = { R, score: score(R) };
    for (let step = 8; step > 0.4; step /= 2) {
      for (let better = true, tries = 0; better && tries < 8; tries++) {
        better = false;
        for (let axis = 0; axis < 3; axis++) {
          for (const degrees of [step, -step]) {
            const next = nudge(best.R, axis, degrees);
            const its = score(next);
            if (its < best.score) [best, better] = [{ R: next, score: its }, true];
          }
        }
      }
    }
    return best;
  }

  // The view to use, as rows like view.R. `current` is the one in use, if any: it is
  // kept if it is still good, and only swapped for one that is clearly better.
  //   scale    art pixels per radian at the centre
  //   pole     the direction the sky turns around
  Sky.findView = (scale, pole, current) => {
    prepare(scale, pole);
    if (current && badness(current, stars) < GOOD) return current;

    const tried = [];
    const count = 340; // spread evenly over the whole sky
    for (let i = 0; i < count; i++) {
      const v = Sky.vec(i * 137.508, Math.asin(1 - (2 * i + 1) / count) / Sky.RAD);
      if (Sky.dot(v, pole) < Math.cos(FAR * Sky.RAD)) continue;
      for (let tilt = 0; tilt < 360; tilt += 10) {
        const R = Sky.lookAt(v, [1, 0.1, 0], tilt);
        tried.push({ R, score: score(R, sample) });
      }
    }
    tried.sort((a, b) => a.score - b.score);
    const best = tried.slice(0, 8).map(({ R }) => improve(R)).sort((a, b) => a.score - b.score)[0];
    if (!current) return best.R;
    const same = improve(current);
    return best.score < same.score * 0.7 ? best.R : same.R;
  };
})();
