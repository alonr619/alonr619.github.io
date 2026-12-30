// Turning whatever you have open, by dragging or with the arrow keys. Its middle never
// moves.
//
// A planet is a ball that you fly around, any way you like, with no top or bottom to get
// stuck at. It also turns slowly by itself. Its light turns with it, because it is you who
// moves, not the planet.
//
// Around a constellation the whole sky spins like a picture. It only moves when you turn
// it, so the stars are easy to point at.
//
// Everything opens the way it looks in the sky. When you leave, it turns back on the way
// out, the shortest way.
(function () {
  // ---- things worth tuning -----------------------------------------------
  const DRIFT = 360 / 300; // degrees per second a planet turns: once around in five minutes
  const GLIDE = 0.5; // seconds a push takes to fade
  const FASTEST = 6; // radians per second, for a very hard push
  const GRIP = [0.95, 0.7]; // see onPlanet: from where the ground slips to where it holds
  const CLOSE = 60; // CSS pixels. Closer to the middle than this, the sky spins slower
  const KEY_PUSH = 0.8; // radians per second for an arrow key
  const KEY_STEP = 12; // degrees per press, for visitors who asked for less motion

  // ---- turning -----------------------------------------------------------
  // A turn is [x, y, z]: the line it goes around (to the right, up, towards you), as long
  // as the angle in radians. [0, 1, 0] moves the front to the right, [-1, 0, 0] up.
  // How something is turned is a quaternion, as in js/core.js.
  const NOT = [1, 0, 0, 0];
  let turned = NOT;
  let whose = null; // the section that is turned like that
  let speed = [0, 0, 0]; // the turn it makes per second
  let way = [0, 1, 0]; // which way a planet turns by itself
  let dragged = [0, 0, 0]; // the turn it was dragged since the last frame
  let still = false; // no moving by itself

  const times = (a, k) => a.map((n) => n * k);
  const plus = (a, b) => a.map((n, i) => n + b[i]);
  const size = (a) => Math.hypot(...a);

  function turn(q, by) {
    const angle = size(by);
    if (!angle) return q;
    return Sky.after([Math.cos(angle / 2), ...times(by, Math.sin(angle / 2) / angle)], q);
  }

  // Start afresh with something else.
  function take(section) {
    if (whose === section) return;
    whose = section;
    turned = NOT;
    speed = [0, 0, 0];
  }

  const drift = () => times(way, still || !whose || !whose.body ? 0 : DRIFT * Sky.RAD);

  // How a section is turned now, or `ahead` seconds from now if nobody touches it.
  Sky.turned = (section, ahead = 0) => {
    if (section !== whose) return NOT;
    if (!ahead || still) return turned;
    const glided = GLIDE * (1 - Math.exp(-ahead / GLIDE));
    return turn(turned, plus(times(drift(), ahead - glided), times(speed, glided)));
  };

  // The same as 9 numbers, from the way it looks in the sky to the way it looks now.
  // `near` is as in view.near.
  Sky.orbit = (section, near, ahead) => {
    const q = Sky.turned(section, ahead);
    const m = Sky.fromQuat(near === 1 ? q : Sky.slerp(NOT, q, near));
    return [...m.slice(0, 6), ...times(m.slice(6), -1)]; // towards you, not forward
  };

  // ---- dragging ----------------------------------------------------------
  // The ground under the pointer stays under it. That cannot work near the edge, where
  // the ground curves away, so from there on it rolls as far as the pointer moves.
  function onPlanet(body, dx, dy, x, y) {
    const R = body.radius * Sky.px;
    const place = (px, py) => [px / R - body.x / body.radius, body.y / body.radius - py / R];
    const [now, before] = [place(x, y), place(x - dx, y - dy)];
    const [slips, holds] = GRIP;
    const grip = Sky.clamp((slips - Math.max(size(now), size(before))) / (slips - holds), 0, 1);
    const rolled = [dy / R, dx / R, 0];
    if (!grip) return rolled;
    const [a, b] = [before, now].map(([i, j]) => [i, j, Math.sqrt(1 - i * i - j * j)]);
    const around = Sky.cross(a, b);
    const held = times(Sky.unit(around), Math.atan2(size(around), Sky.dot(a, b)));
    return plus(times(rolled, 1 - grip), times(held, grip));
  }

  // The sky follows the pointer around the middle of the constellation.
  function aroundMiddle(dx, dy, x, y) {
    const { cx, cy } = Sky.view;
    const [i, j] = [x - cx * Sky.px, y - cy * Sky.px];
    const [i0, j0] = [i - dx, j - dy];
    const angle = Math.atan2(i0 * j - j0 * i, i0 * i + j0 * j);
    const far = (Math.hypot(i, j) * Math.hypot(i0, j0)) / CLOSE ** 2;
    return [0, 0, -angle * Math.min(1, far)];
  }

  // Called by js/main.js with how far the pointer moved and where it is now, in CSS pixels.
  Sky.turnOpen = (dx, dy, x, y) => {
    const { open } = Sky.view;
    if (!open) return;
    take(open);
    const by = open.body ? onPlanet(open.body, dx, dy, x, y) : aroundMiddle(dx, dy, x, y);
    turned = turn(turned, by);
    dragged = plus(dragged, by);
  };

  const KEYS = {
    ArrowLeft: [0, -1, 0], ArrowRight: [0, 1, 0], ArrowUp: [-1, 0, 0], ArrowDown: [1, 0, 0],
  };
  const SPINS = { ArrowLeft: [0, 0, 1], ArrowRight: [0, 0, -1] }; // for a constellation
  addEventListener("keydown", (e) => {
    const { open } = Sky.view;
    const push = (open && open.con ? SPINS : KEYS)[e.key];
    if (!push || !open || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.type === "range") return; // the arrows move the volume slider
    e.preventDefault();
    take(open);
    if (open.body) way = push;
    if (still) turned = turn(turned, times(push, KEY_STEP * Sky.RAD));
    else speed = times(push, KEY_PUSH);
  });

  // By now js/main.js knows how a constellation was turned, and turns it back.
  Sky.on("leave", (section) => section.con && take(null));

  // ---- moving by itself --------------------------------------------------
  Sky.addLayer({
    name: "orbit",
    z: 39, // before the planets are drawn
    draw(g, view, time) {
      still = time.reduced;
      const { open } = view;
      if (open && open.body) take(open);
      else if (whose && whose.body && !view.near[whose.body.name]) take(null);

      if (!open || still) speed = [0, 0, 0];
      else if (Sky.held) {
        // As fast as the pointer, so a planet carries on like that when let go.
        const fresh = Math.min(1, time.dt / 0.06);
        speed = plus(times(speed, 1 - fresh), times(dragged, fresh / time.dt));
        speed = times(speed, Math.min(1, FASTEST / (size(speed) || 1)));
        const flat = [speed[0], speed[1], 0]; // it never spins on the spot by itself
        if (open.con) speed = [0, 0, 0]; // stays where you let go
        else if (size(flat) > 0.2) way = Sky.unit(flat);
      } else {
        speed = plus(drift(), times(plus(speed, times(drift(), -1)), Math.exp(-time.dt / GLIDE)));
        if (open.con && size(speed) < 0.01) speed = [0, 0, 0];
        turned = turn(turned, times(speed, time.dt));
      }
      dragged = [0, 0, 0];
      Sky.gliding = size(speed) > 0.1; // asks main.js for smooth frames
    },
  });
})();
