// Flying around the planet you have open. It turns slowly by itself, and you can roll it
// any way you like, as a ball, by dragging it or with the arrow keys. It has no top or
// bottom to get stuck at. Its light turns with it, because it is you who moves, not the
// planet.
//
// It always opens the way it looks in the sky. When you leave, it turns back on the way
// out, the shortest way.
(function () {
  // ---- things worth tuning -----------------------------------------------
  const DRIFT = 360 / 300; // degrees per second by itself: once around in five minutes
  const GLIDE = 0.5; // seconds a push takes to fade into the slow turning
  const FASTEST = 6; // radians per second, for a very hard push
  const GRIP = [0.95, 0.7]; // see dragPlanet: from where the ground slips to where it holds
  const KEY_PUSH = 0.8; // radians per second for an arrow key
  const KEY_STEP = 12; // degrees per press, for visitors who asked for less motion

  // ---- turning -----------------------------------------------------------
  // A turn is [x, y, z]: the line it goes around (to the right, up, towards you), as long
  // as the angle in radians. [0, 1, 0] moves the ground to the right, [-1, 0, 0] up.
  // How the planet is turned is a quaternion, as in js/core.js.
  const NOT = [1, 0, 0, 0];
  let turned = NOT;
  let speed = [0, 0, 0]; // the turn it makes per second
  let way = [0, 1, 0]; // which way it turns by itself
  let dragged = [0, 0, 0]; // the turn it was dragged since the last frame
  let still = false; // no moving by itself

  const times = (a, k) => a.map((n) => n * k);
  const plus = (a, b) => a.map((n, i) => n + b[i]);
  const size = (a) => Math.hypot(...a);

  function turn(q, by) {
    const angle = size(by);
    if (!angle) return q;
    const [x, y, z] = times(by, Math.sin(angle / 2) / angle);
    const w = Math.cos(angle / 2);
    const [W, X, Y, Z] = q;
    const next = [
      w * W - x * X - y * Y - z * Z,
      w * X + x * W + y * Z - z * Y,
      w * Y - x * Z + y * W + z * X,
      w * Z + x * Y - y * X + z * W,
    ];
    return times(next, 1 / size(next));
  }

  const drift = () => times(way, still ? 0 : DRIFT * Sky.RAD);
  const open = () => {
    const { section, near } = Sky.view;
    return section && section.body && near[section.body.name] === 1 ? section.body : null;
  };

  // How it is turned, as 9 numbers: from the way it looks in the sky to the way it looks
  // now, or `ahead` seconds from now if nobody touches it. `near` is as in view.near.
  Sky.orbit = (near, ahead = 0) => {
    let q = turned;
    if (ahead && !still) {
      const glided = GLIDE * (1 - Math.exp(-ahead / GLIDE));
      q = turn(q, plus(times(drift(), ahead - glided), times(speed, glided)));
    }
    const m = Sky.fromQuat(near === 1 ? q : Sky.slerp(NOT, q, near));
    return [...m.slice(0, 6), ...times(m.slice(6), -1)]; // towards you, not forward
  };

  // ---- dragging ----------------------------------------------------------
  // Called by js/main.js with how far the pointer moved and where it is now, in CSS
  // pixels. The ground under the pointer stays under it. That cannot work near the edge,
  // where the ground curves away, so from there on it rolls as far as the pointer moves.
  Sky.dragPlanet = (dx, dy, x, y) => {
    const body = open();
    if (!body) return true;
    const R = body.radius * Sky.px;
    const place = (px, py) => [px / R - body.x / body.radius, body.y / body.radius - py / R];
    const [now, before] = [place(x, y), place(x - dx, y - dy)];
    const [slips, holds] = GRIP;
    const grip = Sky.clamp((slips - Math.max(size(now), size(before))) / (slips - holds), 0, 1);

    let by = [dy / R, dx / R, 0];
    if (grip) {
      const [a, b] = [before, now].map(([i, j]) => [i, j, Math.sqrt(1 - i * i - j * j)]);
      const around = Sky.cross(a, b);
      const held = times(Sky.unit(around), Math.atan2(size(around), Sky.dot(a, b)));
      by = plus(times(by, 1 - grip), times(held, grip));
    }
    turned = turn(turned, by);
    dragged = plus(dragged, by);
    return true;
  };

  const KEYS = {
    ArrowLeft: [0, -1, 0], ArrowRight: [0, 1, 0], ArrowUp: [-1, 0, 0], ArrowDown: [1, 0, 0],
  };
  addEventListener("keydown", (e) => {
    const push = KEYS[e.key];
    if (!push || !open() || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    way = push;
    if (still) turned = turn(turned, times(push, KEY_STEP * Sky.RAD));
    else speed = times(push, KEY_PUSH);
  });

  // ---- turning by itself -------------------------------------------------
  Sky.addLayer({
    name: "orbit",
    z: 39, // before the planets are drawn
    draw(g, view, time) {
      still = time.reduced;
      if (!Object.values(view.near).some((n) => n > 0)) turned = NOT;
      if (!open()) speed = [0, 0, 0];
      else if (Sky.held) {
        // As fast as the pointer, so it carries on like that when let go.
        const fresh = Math.min(1, time.dt / 0.06);
        speed = plus(times(speed, 1 - fresh), times(dragged, fresh / time.dt));
        speed = times(speed, Math.min(1, FASTEST / (size(speed) || 1)));
        const flat = [speed[0], speed[1], 0]; // it never spins on the spot by itself
        if (size(flat) > 0.2) way = Sky.unit(flat);
      } else if (still) speed = [0, 0, 0];
      else {
        speed = plus(drift(), times(plus(speed, times(drift(), -1)), Math.exp(-time.dt / GLIDE)));
        turned = turn(turned, times(speed, time.dt));
      }
      dragged = [0, 0, 0];
      Sky.gliding = size(speed) > 0.1; // asks main.js for smooth frames
    },
  });
})();
