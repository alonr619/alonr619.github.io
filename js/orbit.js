// Flying around the planet you have open. It turns slowly by itself, and you can turn it
// by dragging it or with the left and right arrow keys. Its light turns with it, because
// it is you who moves, not the planet.
//
// It always opens the way it looks in the sky. When you leave, it turns back on the way
// out, the shorter way round.
(function () {
  // ---- things worth tuning -----------------------------------------------
  const DRIFT = 360 / 300; // degrees per second by itself: once around in five minutes
  const STEEPEST = 50; // most degrees you can look down on it from above, or from below
  const GLIDE = 0.5; // seconds a push takes to fade into the slow turning
  const FASTEST = 6; // radians per second, for a very hard push
  const KEY_PUSH = 0.8; // radians per second for an arrow key
  const KEY_STEP = 12; // degrees per press, for visitors who asked for less motion

  // ---- how it is turned, in radians --------------------------------------
  let across = 0; // sideways, from -π to π
  let up = 0; // and up or down
  let speed = 0; // sideways, per second
  let way = 1; // which way it turns by itself: 1 = the ground moves to the right
  let dragged = 0; // how far it was dragged sideways since the last frame
  let still = false; // no moving by itself

  const drift = () => (still ? 0 : way * DRIFT * Sky.RAD);
  const open = () => {
    const { section, near } = Sky.view;
    return section && section.body && near[section.body.name] === 1 ? section.body : null;
  };

  // How it is turned, as 9 numbers: from the way it looks in the sky to the way it looks
  // now, or `ahead` seconds from now if nobody touches it. `near` is as in view.near.
  Sky.orbit = (near, ahead = 0) => {
    const glided = still ? 0 : (speed - drift()) * GLIDE * (1 - Math.exp(-ahead / GLIDE));
    const a = (across + drift() * ahead + glided) * near;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const [c2, s2] = [Math.cos(up * near), Math.sin(up * near)];
    return [c, 0, s, -s * s2, c2, c * s2, -s * c2, -s2, c * c2];
  };

  // ---- dragging ----------------------------------------------------------
  // Called by js/main.js with how far the pointer moved and where it is now, in CSS
  // pixels. Whatever ground was under the pointer stays under it.
  Sky.dragPlanet = (dx, dy, x, y) => {
    const body = open();
    if (!body) return true;
    const size = body.radius * Sky.px;
    const place = (px, py) => [px / size - body.x / body.radius, body.y / body.radius - py / size];
    const [right, above] = place(x, y);
    const [right0, above0] = place(x - dx, y - dy);
    const before = across;

    if (Math.max(Math.hypot(right, above), Math.hypot(right0, above0)) > 0.95) {
      // Outside the planet, or nearly: turn it as much as in the middle.
      across += dx / size;
      up -= dy / size;
    } else {
      // Undo the turning to see which ground that was,
      const front = Math.sqrt(1 - right0 ** 2 - above0 ** 2);
      const [c, s] = [Math.cos(up), Math.sin(up)];
      const north = above0 * c - front * s;
      const [wide, east] = [Math.sqrt(1 - north ** 2), Math.atan2(right0, above0 * s + front * c)];
      // turn it sideways until it is as far to the right as the pointer,
      const there = Math.asin(Sky.clamp(right / wide, -0.98, 0.98));
      across += there - east;
      // and then tilt it until it is as high up.
      const deep = wide * Math.cos(there);
      up = Math.asin(Sky.clamp(above / Math.hypot(north, deep), -1, 1)) - Math.atan2(north, deep);
    }
    up = Sky.clamp(up, -STEEPEST * Sky.RAD, STEEPEST * Sky.RAD);
    dragged += across - before;
    return true;
  };

  addEventListener("keydown", (e) => {
    const push = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!push || !open() || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    way = push;
    if (still) across += push * KEY_STEP * Sky.RAD;
    else speed = push * KEY_PUSH;
  });

  // ---- turning by itself -------------------------------------------------
  Sky.addLayer({
    name: "orbit",
    z: 39, // before the planets are drawn
    draw(g, view, time) {
      still = time.reduced;
      if (!Object.values(view.near).some((n) => n > 0)) across = up = 0;
      if (!open()) speed = 0;
      else if (Sky.held) {
        // As fast as the pointer, so it carries on like that when let go.
        speed += (dragged / time.dt - speed) * Math.min(1, time.dt / 0.06);
        speed = Sky.clamp(speed, -FASTEST, FASTEST);
        if (Math.abs(speed) > 0.2) way = Math.sign(speed);
      } else if (still) speed = 0;
      else {
        speed += (drift() - speed) * (1 - Math.exp(-time.dt / GLIDE));
        across += speed * time.dt;
      }
      dragged = 0;
      across -= 2 * Math.PI * Math.round(across / (2 * Math.PI));
      Sky.gliding = Math.abs(speed) > 0.1; // asks main.js for smooth frames
    },
  });
})();
