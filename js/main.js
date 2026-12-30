// Runs everything: the clock, the turning sky, zooming, switching between the
// two scenes, and pointer input.
(function () {
  const canvas = document.getElementById("sky");
  const g = canvas.getContext("2d");
  const { view } = Sky;
  const SITE = window.SITE;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  // Phones, and phones held sideways. The same sizes as in style.css.
  const phone = matchMedia("(max-width: 699px), (max-height: 479px)");
  Sky.sideways = matchMedia("(max-height: 479px) and (min-width: 480px)");
  const pole = SITE.homePole === "north" ? [0, 0, 1] : [0, 0, -1];

  // ---- the turning sky ---------------------------------------------------
  let skyTime = Date.parse(SITE.startAt) || Date.now(); // the moment the sky is showing
  Sky.speed = Sky.speed || 1; // extra speed on top of SITE.timeLapse, for js/speed-slider.js

  // Real sidereal time: which part of the sky is overhead at this moment.
  const skyAngle = (date) => {
    const days = date.getTime() / 86400000 + 2440587.5 - 2451545;
    return -((280.46061837 + 360.98564736629 * days) % 360) * Sky.RAD;
  };
  const turn = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];

  // ---- cameras -----------------------------------------------------------
  // Where the home view looks in each scene, before the sky's turning is added. The
  // field shows everything that opens (js/start-view.js). The chart shows the whole
  // sky, so it circles the pole, the same way up as the field.
  let looks = { field: null, chart: null };
  const homeLook = () =>
    view.chart === 0 ? looks.field
    : view.chart === 1 ? looks.chart
    : Sky.fromQuat(Sky.slerp(Sky.toQuat(looks.field), Sky.toQuat(looks.chart), view.chart));
  let look = null; // where the visitor has dragged the home view to, if they have
  let zoom = 1;
  let angle = 0;
  // Where the centre of the home view is on screen, and its scale, in each scene.
  const homes = { field: { x: 0, y: 0, scale: 1 }, chart: { x: 0, y: 0, scale: 1 } };
  const home = () => {
    const { field, chart } = homes;
    return {
      q: Sky.toQuat(Sky.mul(look || homeLook(), turn(angle))),
      scale: field.scale * (chart.scale / field.scale) ** view.chart * zoom,
      cx: Sky.lerp(field.x, chart.x, view.chart),
      cy: Sky.lerp(field.y, chart.y, view.chart),
      near: {}, // how close it is to each planet, as in view.near
    };
  };

  // Aim the field's home view again, as things have moved since the last time. Says
  // whether that changed anything.
  function aimHome() {
    const now = looks.field && Sky.mul(looks.field, turn(angle));
    const best = Sky.findView(homes.field.scale, pole, now);
    if (best === now) return false;
    looks = { field: Sky.mul(best, turn(-angle)) };
    looks.chart = Sky.lookAt(pole, looks.field.slice(3, 6), 0);
    return true;
  }

  // The camera flies from `from` to `target`. Each is a function that returns a
  // camera, because the home view keeps turning.
  let from = null;
  let target = home;
  let progress = 1; // 0 = just left, 1 = there
  const FLIGHT = 1.3; // seconds
  const PLANET_ZOOM = 5; // how far the stars spread out behind a planet we fly to

  function camera() {
    const b = target();
    if (progress >= 1 || !from) return b;

    const t = Sky.ease(progress);
    const a = from();
    const { around } = a; // the constellation we are leaving turns back on the way
    const near = {};
    for (const name in { ...a.near, ...b.near }) {
      near[name] = Sky.lerp(a.near[name] || 0, b.near[name] || 0, t);
    }
    return {
      near,
      q: Sky.slerp(a.q, b.q, t),
      scale: Math.exp(Sky.lerp(Math.log(a.scale), Math.log(b.scale), t)),
      cx: Sky.lerp(a.cx, b.cx, t),
      cy: Sky.lerp(a.cy, b.cy, t),
      around: around && { ...around, turned: Sky.slerp([1, 0, 0, 0], around.turned, 1 - t) },
    };
  }

  // Aim at a constellation so all of its clickable stars fit on screen, turning
  // it on its side if that fits much better (unless the section sets a tilt).
  function frame(section) {
    const pts = section.spots.map((s) => s.star.v);
    const small = phone.matches;
    // Leave room for the heading, plus a label over the topmost star.
    const heading = document.getElementById("heading").getBoundingClientRect();
    const top = small || heading.height > 120 ? heading.bottom + 56 : 150;
    const pad = {
      left: (small ? 44 : 150) / Sky.px,
      right: (small ? 44 : 150) / Sky.px,
      top: top / Sky.px,
      bottom: (small ? 120 : 110) / Sky.px,
    };
    if (Sky.sideways.matches) {
      // No room underneath, so the stars go to the right of the heading.
      pad.left = (heading.right + 44) / Sky.px;
      pad.top = pad.bottom = 56 / Sky.px;
    }
    const roomX = Math.max(60, view.w - pad.left - pad.right);
    const roomY = Math.max(60, view.h - pad.top - pad.bottom);

    const tilts =
      typeof section.tilt === "number"
        ? [section.tilt]
        : Array.from({ length: 13 }, (_, i) => i * 15 - 90);
    let best = null;
    for (const tilt of tilts) {
      let f = section.con.center;
      let box;
      let R;
      // Centring the figure changes its shape a little, so do it a few times.
      for (let i = 0; i < 6; i++) {
        R = Sky.lookAt(f, [0, 0, 1], tilt);
        box = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 };
        for (const v of pts) {
          const k = Sky.stretch(Sky.dot(R.slice(6), v), sceneAt());
          const x = Sky.dot(R.slice(0, 3), v) * k;
          const y = Sky.dot(R.slice(3, 6), v) * k;
          box = {
            x0: Math.min(box.x0, x),
            x1: Math.max(box.x1, x),
            y0: Math.min(box.y0, y),
            y1: Math.max(box.y1, y),
          };
        }
        const mx = (box.x0 + box.x1) / 2;
        const my = (box.y0 + box.y1) / 2;
        f = Sky.unit([0, 1, 2].map((k) => R[6 + k] + R[k] * mx + R[3 + k] * my));
      }
      const scale = Math.min(
        roomX / (box.x1 - box.x0),
        roomY / (box.y1 - box.y0),
        view.homeScale * 14
      );
      const score = scale * (1 - Math.abs(tilt) / 400);
      if (!best || score > best.score) best = { score, scale, q: Sky.toQuat(R) };
    }
    return {
      q: best.q,
      scale: best.scale,
      cx: pad.left + roomX / 2,
      cy: pad.top + roomY / 2,
      roomX,
      roomY,
      near: {},
    };
  }

  // Which side of a planet is lit, seen through a camera we may not be using now.
  function litSide(body, R) {
    const project = (v, out) => {
      const k = Sky.stretch(Sky.dot(R.slice(6), v), view.chart);
      out.x = Sky.dot(R.slice(0, 3), v) * k;
      out.y = -Sky.dot(R.slice(3, 6), v) * k;
      return true;
    };
    return Sky.sunAngle({ project }, body);
  }

  // Aim at a planet, and stay on it while it moves against the stars. It is turned so
  // that its lit side is where it was on the home view when we set off. js/words.js
  // says how big it has to be and where, to fit what is on it.
  let tilt = null; // degrees, while a planet is open
  Sky.on("leave", () => (tilt = null));

  function follow({ body }) {
    const { x, y, radius, lines, blocks } = Sky.fitWords();
    body.big = radius;
    body.words = lines; // for js/astronauts.js
    // For js/moon.js: the same boxes with a pixel to spare, measured from its middle.
    body.quiet = blocks.map((b) =>
      [b.left - 1 - x, b.top - 1 - y, b.right + 1 - x, b.bottom + 1 - y].map((n) => n / radius)
    );
    return () => {
      const northUp = Sky.lookAt(body.v, Sky.eclipticNorth, 0);
      tilt ??= litSide(body, Sky.fromQuat(home().q)) - litSide(body, northUp);
      return {
        q: Sky.toQuat(Sky.lookAt(body.v, Sky.eclipticNorth, tilt)),
        scale: view.homeScale * PLANET_ZOOM,
        cx: x,
        cy: y,
        near: { [body.name]: 1 },
      };
    };
  }

  // ---- flying around a constellation -------------------------------------
  // Its stars get a place in space: in the direction they really are, and nearer or
  // further away in the order they really are (data/distances.js). The real distances
  // differ far too much to look like anything from the side, so they are squeezed until
  // it is about as deep as it is wide. The middle of it is at a distance of 1.
  const DEEP = 0.8; // how deep, compared with how wide
  // How much the sky far behind it turns along at first, compared with the constellation.
  const BEHIND = 0.35;

  function inSpace({ con, spots }, middle) {
    const stars = [...new Set([...con.figure, ...spots.map((s) => s.star)])];
    const far = stars.map((s) => Math.log((window.STAR_DISTANCES || {})[s.hip] || 300));
    const mean = far.reduce((a, b) => a + b, 0) / far.length;
    const spread = Math.sqrt(far.reduce((a, b) => a + (b - mean) ** 2, 0) / far.length) || 1;
    const wide = Math.max(...stars.map((s) => Math.acos(Math.min(1, Sky.dot(s.v, middle)))));
    return new Map(stars.map((s, i) => {
      const deep = Sky.clamp((far[i] - mean) / (1.5 * spread), -1, 1) * DEEP * Math.min(wide, 0.7);
      return [s, s.v.map((n) => n * (1 + deep))];
    }));
  }

  // From points in space to what the camera sees of them (right, up, forward), as
  // M * point + o, when the constellation is `turned` around its middle.
  function seen(q, { middle, turned }) {
    const [R, M] = [Sky.fromQuat(q), Sky.fromQuat(Sky.after(turned, q))];
    const o = [0, 3, 6].map(
      (i) => Sky.dot(R.slice(i, i + 3), middle) - Sky.dot(M.slice(i, i + 3), middle)
    );
    return { M, o };
  }

  // The sky behind turns the same way round, but slowly at first, or it would race by.
  // By the time you are at the back it has caught up, so it is right again there.
  function behind([w, ...axis]) {
    const long = Math.hypot(...axis);
    if (!long) return [1, 0, 0, 0];
    const angle = 2 * Math.atan2(long, w);
    const less = angle - (1 - BEHIND) * Math.sin(angle);
    return [Math.cos(less / 2), ...axis.map((n) => (n / long) * Math.sin(less / 2))];
  }

  // The camera for a section, as a function because planets move, and because the
  // visitor can turn a constellation. That happens in js/orbit.js.
  const shoot = (section) => {
    if (section.body) return follow(section);

    const shot = frame(section);
    const { con } = section;
    const middle = Sky.fromQuat(shot.q).slice(6);
    const points = inSpace(section, middle);
    return () => {
      const around = { con, points, middle, turned: Sky.turned(section) };
      // Step back if that is what it takes to keep all of its stars in the window.
      const { M, o } = seen(shot.q, around);
      let scale = shot.scale;
      if (around.turned[0] !== 1) {
        for (const p of points.values()) {
          const v = Sky.unit([0, 1, 2].map((i) => Sky.dot(M.slice(3 * i, 3 * i + 3), p) + o[i]));
          const [x, y] = v.map((n) => Math.abs(n) * Sky.stretch(v[2], sceneAt()));
          scale = Math.min(scale, shot.roomX / 2 / x, shot.roomY / 2 / y);
        }
      }
      return { ...shot, scale, around };
    };
  };

  // The camera R after the sky is dragged by this many CSS pixels.
  function turnedBy(dx, dy, R) {
    const k = 1 / (Sky.px * view.scale);
    const [c, s] = [Math.cos(dx * k), Math.sin(dx * k)];
    const [c2, s2] = [Math.cos(dy * k), Math.sin(dy * k)];
    return Sky.mul([1, 0, 0, 0, c2, -s2, 0, s2, c2], Sky.mul([c, 0, s, 0, 1, 0, -s, 0, c], R));
  }

  function fly(next, now = camera()) {
    from = () => now;
    target = next;
    progress = reduced.matches ? 1 : 0;
  }

  Sky.enter = (section) => {
    if (view.section === section) return;
    const now = camera();
    if (view.section) Sky.emit("leave", view.section);
    view.section = section;
    Sky.hovered = null;
    Sky.emit("enter", section); // first, so the heading is there to be measured

    let shot = shoot(section);
    section.reframe = () => (shot = shoot(section));
    fly(() => shot(), now);
    if (location.hash.slice(1) !== section.slug) {
      history.pushState(null, "", "#" + section.slug);
    }
  };

  Sky.leave = () => {
    const section = view.section;
    if (!section) return;
    view.section = null;
    Sky.hoveredStar = null;
    fly(home);
    if (Sky.scene === "field" && !look) aimHome();
    if (location.hash) history.pushState(null, "", location.pathname + location.search);
    Sky.emit("leave", section);
  };

  // The section is in the address, so the back button and shared links work.
  const followHash = () => {
    const section = Sky.sections.find((s) => "#" + s.slug === location.hash);
    section ? Sky.enter(section) : Sky.leave();
  };
  addEventListener("popstate", followHash);
  addEventListener("hashchange", followHash);

  // ---- switching between the field and the chart -------------------------
  // Both show the same sky, only spread out differently. So everything slides from
  // its place in one to its place in the other, while the grass moves out of the
  // window and the circle's edge closes in. Pressing the button again on the way
  // turns it around from where it is.
  const SHIFT = 1.5; // seconds
  const RIM_START = 4; // how much wider the circle's edge starts out than it ends up
  const sceneAt = () => (Sky.scene === "chart" ? 1 : 0); // where view.chart belongs
  let shift = sceneAt(); // the same, but moving at a steady speed

  Sky.show = (name) => {
    if (name === Sky.scene) return;
    Sky.scene = name;
    measureHomes();
    const now = camera();
    const moved = name === "field" && !look && aimHome();
    if (zoom !== 1 || moved) fly(home, now);
    zoom = 1;
    if (view.section) view.section.reframe();
    Sky.emit("scene", name);
  };

  function slide(dt) {
    const step = reduced.matches ? 1 : dt / SHIFT;
    shift = Sky.clamp(shift + (sceneAt() ? step : -step), 0, 1);
    view.chart = Sky.ease(shift);
  }

  // ---- which planet or constellation is under the pointer ----------------
  function segmentDistance(p, a, b) {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const t = Sky.clamp(Sky.dot(ap, ab) / (Sky.dot(ab, ab) || 1), 0, 1);
    return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t);
  }

  function placeAt(x, y) {
    const planet = Sky.planetUnder(x, y);
    if (planet) return planet; // it is in front
    const p = view.unproject(x / Sky.px, y / Sky.px);
    if (!p) return null;

    let best = null;
    let bestD = 0.2; // about 11 degrees
    for (const con of Object.values(Sky.constellations)) {
      if (Sky.dot(p, con.center) < 0.5) continue;
      for (const [a, b] of con.segments) {
        const d = segmentDistance(p, a.v, b.v) * (con.section ? 0.75 : 1);
        if (d < bestD) [best, bestD] = [con, d];
      }
    }
    return best;
  }

  // ---- pointer: hover, click, drag, scroll and pinch ---------------------
  const pointers = new Map(); // the mouse or fingers that are down
  let mouse = null; // where the pointer is, in CSS pixels
  let dragged = 0; // how far it has moved since it went down
  let pinch = 0; // distance between two fingers
  let pressed = null; // where a press that was not a drag ended
  let named = null; // whose name was already showing when the press began
  let spent = false; // did the press already do something, such as closing a label?

  Sky.moved = () => !!look || zoom !== 1;
  Sky.recentre = () => {
    const now = camera();
    look = null;
    zoom = 1;
    if (Sky.scene === "field") aimHome();
    from = () => now;
    target = home;
    progress = reduced.matches ? 1 : 0;
  };
  const setZoom = (z) => (zoom = Sky.clamp(z, 0.6, 10));

  // Is this point on the planet we have flown to?
  const onOpenPlanet = ({ x, y }) =>
    !!view.section && !!view.section.body && Sky.onPlanet(view.section.body, x, y);

  // The end of a press does not always reach us, for example when it is let go outside the
  // window or a menu pops up. One that is never forgotten would block every later drag.
  const forget = (id) => {
    if (id === undefined) pointers.clear();
    else pointers.delete(id);
    if (!pointers.size) document.body.classList.remove("dragging");
  };
  addEventListener("blur", () => forget());
  addEventListener("pointerdown", (e) => e.isPrimary && forget(), true); // the first finger
  addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse" && !e.buttons && pointers.size) forget();
  }, true);
  for (const type of ["pointerup", "pointercancel"]) {
    addEventListener(type, (e) => forget(e.pointerId));
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) dragged = 0;
    pinch = 0;
    named = Sky.hovered;
    spent = !!e.spent;
    mouse = { x: e.clientX, y: e.clientY };
  });

  // A drag may also begin on stars, labels and words, which lie on top of the canvas.
  // Once it is clear that it is a drag, the canvas takes over, so nothing gets clicked.
  Sky.letDrag = (element) => {
    element.addEventListener("pointerdown", (e) => {
      if (e.button || !view.section) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) dragged = 0;
    });
    element.addEventListener("pointermove", (e) => {
      const last = pointers.get(e.pointerId);
      if (!last) return;
      if (Math.abs(e.clientX - last.x) + Math.abs(e.clientY - last.y) < 6) return;
      canvas.setPointerCapture(e.pointerId);
    });
    element.addEventListener("dragstart", (e) => e.preventDefault());
  };
  Sky.letDrag(document.getElementById("labels"));

  canvas.addEventListener("pointermove", (e) => {
    mouse = { x: e.clientX, y: e.clientY };
    const last = pointers.get(e.pointerId);
    if (!last) return;

    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dragged += Math.abs(dx) + Math.abs(dy);
    if (dragged < 6) return;

    if (view.section) {
      if (pointers.size > 1) return;
      Sky.turnOpen(dx, dy, e.clientX, e.clientY); // js/orbit.js
      document.body.classList.add("dragging");
      return;
    }

    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) setZoom((zoom * d) / pinch);
      pinch = d;
      return;
    }

    look = turnedBy(dx, dy, look || homeLook());
    document.body.classList.add("dragging");
  });

  const release = (e) => {
    const had = pointers.delete(e.pointerId);
    pinch = 0;
    if (pointers.size) return;
    document.body.classList.remove("dragging");
    if (e.type !== "pointerup" || !had || dragged >= 6) {
      if (e.pointerType !== "mouse") mouse = null;
      return;
    }
    pressed = { x: e.clientX, y: e.clientY, touch: e.pointerType !== "mouse" };
  };

  // Act on the click that follows, not on the release. Otherwise buttons that
  // appear under the finger in between would receive that click.
  canvas.addEventListener("click", () => {
    const at = pressed;
    pressed = null;
    if (!at) return;
    if (view.section) {
      if (at.touch) mouse = null; // or the name of whatever is there would show up
      if (progress >= 1 && !spent && !onOpenPlanet(at)) Sky.leave();
      return;
    }

    const place = placeAt(at.x, at.y);
    if (at.touch && place !== named) {
      mouse = at; // on touch there is no hover, so the first tap shows the name
      return;
    }
    if (!place || !place.section) return;
    if (at.touch) mouse = null;
    Sky.enter(place.section);
  });

  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse" && !pointers.size) mouse = null;
  });

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (!view.section) setZoom(zoom * Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });

  addEventListener("keydown", (e) => {
    if (e.key === "Escape") view.section ? Sky.leave() : Sky.recentre();
  });

  // ---- sizing ------------------------------------------------------------
  function resize() {
    const chunky = SITE.pixelSize || 3;
    Sky.px = phone.matches ? Math.max(1, chunky - 1) : chunky;
    view.w = canvas.width = Math.ceil(innerWidth / Sky.px);
    view.h = canvas.height = Math.ceil(innerHeight / Sky.px);
    canvas.style.width = view.w * Sky.px + "px";
    canvas.style.height = view.h * Sky.px + "px";
    measureHomes();

    if (!looks.field || Sky.scene === "field") aimHome();
    if (view.section) view.section.reframe();
    Sky.emit("resize");
  }

  function measureHomes() {
    const { field, chart } = homes;
    field.x = chart.x = view.w / 2;
    field.y = chart.y = view.h / 2;

    // Field: from the pole out to just past the celestial equator.
    field.scale = Math.max(view.h, view.w * 0.55) / 2 / 2.2;

    // Chart: the whole circle just fits.
    let room = Math.min(view.h, view.w);
    const list = document.getElementById("index").getBoundingClientRect();
    if (Sky.sideways.matches) {
      // On a phone held sideways it goes to the right of the list of sections.
      const left = list.right / Sky.px;
      chart.x = (left + view.w) / 2;
      room = Math.min(room, view.w - left);
    } else if (phone.matches) {
      // On phones it goes between your name and the list of sections.
      const links = document.querySelector("#intro .links").getBoundingClientRect();
      const [top, bottom] = [links.bottom / Sky.px, list.top / Sky.px];
      chart.y = (top + bottom) / 2;
      room = Math.min(room, bottom - top);
    }
    chart.scale = (Math.max(60, room) / 2 - 6) / 2;

    view.homeScale = homes[Sky.scene].scale;
  }
  addEventListener("resize", resize);
  // Text changes size when the pixel fonts arrive, and the framing depends on it.
  document.fonts.ready.then(resize);

  // ---- loop --------------------------------------------------------------
  let last = 0;
  let clock = 0;
  const time = { now: 0, dt: 0, date: new Date(), reduced: false };

  function tick(stamp) {
    requestAnimationFrame(tick);
    // 30 fps is plenty when nothing moves fast.
    const busy =
      progress < 1 || shift !== sceneAt() || pointers.size || Sky.birdFlying || Sky.gliding;
    if (stamp - last < (busy ? 12 : 30)) return;

    time.dt = Math.min(0.1, (stamp - last) / 1000);
    last = stamp;
    clock += time.dt * 1000;
    time.now = clock;
    skyTime += time.dt * 1000 * (reduced.matches ? 1 : (SITE.timeLapse || 1) * Sky.speed);
    time.date = new Date(skyTime);
    time.reduced = reduced.matches;
    angle = skyAngle(time.date);
    Sky.placePlanets(time.date); // before the camera, which may be following one

    slide(time.dt);
    if (progress < 1) progress = Math.min(1, progress + time.dt / FLIGHT);
    const cam = camera();
    view.around = cam.around ? { ...cam.around, ...seen(cam.q, cam.around) } : null;
    view.R = Sky.fromQuat(cam.around ? Sky.after(behind(cam.around.turned), cam.q) : cam.q);
    view.open = progress >= 1 ? view.section : null;
    view.scale = cam.scale;
    view.cx = cam.cx;
    view.cy = cam.cy;
    view.rim = 2 * view.scale * RIM_START ** (1 - view.chart);
    view.near = cam.near;
    view.zoom = zoom;
    view.focus = Sky.clamp(view.focus + (view.section ? time.dt : -time.dt) / FLIGHT, 0, 1);
    if (reduced.matches) view.focus = view.section ? 1 : 0;

    Sky.hovered =
      mouse && !view.section && !document.body.classList.contains("dragging")
        ? placeAt(mouse.x, mouse.y)
        : Sky.navHovered || null;
    canvas.style.cursor =
      Sky.hovered && Sky.hovered.section ? "pointer"
      : !view.section ? "grab"
      : mouse && onOpenPlanet(mouse) ? "grab"
      : "zoom-out";
    Sky.mouse = mouse; // CSS pixels, or null when the pointer is elsewhere
    Sky.held = pointers.size > 0;

    const showing = { field: view.chart < 1, chart: view.chart > 0 };
    for (const layer of Sky.layers) {
      if (layer.draw && (!layer.scene || showing[layer.scene])) layer.draw(g, view, time);
    }
  }

  Sky.start = () => {
    const now = new Date(skyTime);
    angle = skyAngle(now);
    Sky.placePlanets(now);
    resize();
    Sky.layers.forEach((l) => l.init && l.init());
    followHash();
    requestAnimationFrame(tick);
  };
  Sky.start();
})();
