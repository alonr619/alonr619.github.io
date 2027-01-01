// The page: the marbles in the sunbeam, looking into one, falling into it, and getting out
// again with its light. Everything is drawn on one canvas of big pixels. The words and buttons
// lie on top.
//
// In every world a light is lost. A world calls found() when somebody has got it back. The light
// then follows the pointer, and goes to its lamp in the attic when they come home. When all the
// lamps burn, the telescope shows js/ending.js. The browser remembers which lights are home.
//
// Where you are is in the address, such as #whale, so the back button and links work.
(function () {
  const { clamp, lerp, smooth, hex, pack, bayer } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const PIXELS = 140000; // about how many art pixels a big window gets. More is slower
  const MARBLE = 11; // how big a marble is, in art pixels from its middle
  const PEEK = 36; // and while you look into it
  const PEEK_ZOOM = 0.34; // and how small the world looks in there, at least
  const FALL = 1.7; // seconds it takes to fall in
  const RISE = 1.2; // and to come back out
  const HOME = 2.4; // seconds a light takes to its lamp
  const QUIET = 3500; // ms without a move until the buttons fade

  const $ = (id) => document.getElementById(id);
  const stage = $("stage");
  const ctx = stage.getContext("2d", { alpha: false });
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const small = matchMedia("(max-width: 699px), (max-height: 479px)");

  const marbles = new Image();
  marbles.src = MOTES.marbles;

  // ---- what the browser remembers ----------------------------------------
  const KEY = "motes";
  let have = []; // the worlds whose lights are found, in that order
  let over = false; // have they seen the ending?
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    have = (saved.have || []).filter((id) => MOTES.list.some((m) => m.id === id));
    over = !!saved.over;
  } catch {} // not allowed here, or nothing sensible in it
  const remember = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ have, over }));
    } catch {}
  };

  // ---- the motes ---------------------------------------------------------
  const motes = MOTES.list.map((m, i) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mote";
    button.setAttribute("aria-label", m.title);
    $("motes").append(button);
    return { ...m, i, button, open: 0, wanted: false, light: hex(m.glow), at: [0, 0] };
  });
  const find = (id) => motes.find((m) => m.id === id && !m.broken);
  const dot = { at: [0, 0] }; // the pale blue one, which is home

  let w = 0;
  let h = 0;
  let px = 3;
  let room = null; // js/beam.js
  let roomPicture = null;
  let inside = null; // the mote we are in
  let trip = null; // { mote, way: 1 in or -1 out, at: 0 to 1, from: the mote we were in }
  let ending = null; // the ending while it plays
  let lights = []; // the ones that are found but not at their lamps yet
  let clock = 0;
  let pointer = null; // { x, y, down } in art pixels

  // ---- worlds ------------------------------------------------------------
  // A world only runs while it can be seen.
  const loading = {};
  const fetchScript = (src) =>
    (loading[src] ??= new Promise((done, failed) => {
      const script = document.createElement("script");
      script.src = src;
      script.onload = done;
      script.onerror = failed;
      document.head.append(script);
    }));

  async function wake(mote) {
    if (mote.live || mote.broken) return;
    try {
      if (!MOTES.worlds[mote.id]) await fetchScript(`worlds/${mote.id}.js`);
      if (mote.live) return;
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [w, h];
      const world = MOTES.worlds[mote.id];
      mote.hint = world.hint || "";
      const live = world.open(canvas, {
        w,
        h,
        reduced: reduced.matches,
        done: have.includes(mote.id),
        found: (x, y) => found(mote, x, y),
      });
      mote.live = { ...live, canvas, t: 0, was: null };
      step(mote, 0, null); // so there is something to see
    } catch (error) {
      console.warn(`${mote.id} does not work here:`, error);
      mote.broken = true;
      mote.button.hidden = true;
    }
  }
  function sleep(mote) {
    const { live } = mote;
    if (!live) return;
    mote.live = null;
    live.close?.();
    live.canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  function step(mote, dt, p) {
    const { live } = mote;
    if (!live) return;
    live.t += dt;
    const was = live.was;
    live.was = p;
    live.frame(live.t, dt, p && { ...p, dx: was ? p.x - was.x : 0, dy: was ? p.y - was.y : 0 });
  }

  // ---- the size of everything --------------------------------------------
  function measure() {
    px = small.matches ? 2 : Math.max(3, Math.round(Math.sqrt((innerWidth * innerHeight) / PIXELS)));
    w = Math.ceil(innerWidth / px);
    h = Math.ceil(innerHeight / px);
    [stage.width, stage.height] = [w, h];
    stage.style.width = w * px + "px";
    stage.style.height = h * px + "px";
    document.documentElement.style.setProperty("--px", px + "px");
    roomPicture = document.createElement("canvas");
    [roomPicture.width, roomPicture.height] = [w, h];
    room?.close();
    openRoom();

    const words = [$("title"), $("sound")].map((e) => {
      const b = e.getBoundingClientRect();
      return { left: b.left / px, right: b.right / px, top: b.top / px, bottom: b.bottom / px };
    });
    const places = room.places(motes.length + 1, MARBLE + 3, words);
    // Home is the one in the brightest light. The others follow the beam down.
    places.sort((a, b) => a[1] - b[1]);
    const home = places.splice(Math.min(3, places.length - 1), 1)[0] || [w / 2, h / 2];
    dot.at = home.map(Math.round);
    motes.forEach((m, i) => (m.at = (places[i] || [w / 2, h / 2]).map(Math.round)));
    for (const m of motes) sleep(m);
    if (inside) wake(inside);
    place($("cat"), room.cat);
    place($("telescope"), room.telescope);
  }
  function openRoom() {
    const home = have.filter((id) => !lights.some((l) => l.id === id));
    room = MOTES.beam(roomPicture, { w, h, reduced: reduced.matches, have: home, over });
  }
  function place(button, { x, y, r }) {
    button.style.width = button.style.height = 2 * r * px + "px";
    button.style.transform = `translate(${(x - r) * px}px, ${(y - r) * px}px)`;
  }
  let sized = [0, 0];
  let later = 0;
  addEventListener("resize", () => {
    clearTimeout(later);
    later = setTimeout(() => {
      // The bars of a phone's browser come and go. That is not worth starting over for.
      const bars = innerWidth === sized[0] && Math.abs(innerHeight - sized[1]) < 130 && small.matches;
      if (bars) return;
      sized = [innerWidth, innerHeight];
      if (ending) finish();
      measure();
    }, 200);
  });

  // ---- drawing -----------------------------------------------------------
  // A round hole with pixel edges, for whatever is drawn next.
  function hole(c, x, y, r) {
    c.beginPath();
    for (let j = Math.max(-Math.floor(r), -y); j <= r && y + j < h; j++) {
      const wide = Math.round(Math.sqrt(r * r - j * j));
      c.rect(x - wide, y + j, wide * 2 + 1, 1);
    }
  }
  function look(c, mote, x, y, r, zoom) {
    [x, y] = [Math.round(x), Math.round(y)];
    const { canvas } = mote.live;
    c.save();
    c.imageSmoothingEnabled = zoom < 1; // or the dots of the shading would flicker
    c.imageSmoothingQuality = "high";
    if (r < Math.hypot(w, h)) {
      hole(c, x, y, r + 1);
      c.fillStyle = mote.glow;
      c.fill();
      hole(c, x, y, r);
      c.clip();
    }
    const [wide, tall] = [Math.round(w * zoom), Math.round(h * zoom)];
    c.drawImage(canvas, x - (wide >> 1), y - (tall >> 1), wide, tall);
    c.restore();
  }

  const peekZoom = () => Math.max(PEEK_ZOOM, (PEEK * 2 + 4) / Math.min(w, h)); // it fills the hole

  function glow(data, [x0, y0], r, [red, green, blue], strength) {
    const far = r + 9;
    const colour = pack([red, green, blue]);
    for (let y = -far; y <= far; y++) {
      for (let x = -far; x <= far; x++) {
        const d = Math.hypot(x, y);
        if (d > far || d < r - 1) continue;
        const [i, j] = [x0 + x, y0 + y];
        if (i < 0 || j < 0 || i >= w || j >= h) continue;
        const much = (1 - (d - r) / 9) ** 2 * strength;
        if (bayer(i, j) < much) data[j * w + i] = colour;
      }
    }
  }

  function drawRoom(dt) {
    const free = !inside && !trip && !ending;
    room.frame(clock, dt, free ? pointer : null);
    const { data } = room.pic;
    const c = room.pic.ctx;
    for (const m of motes) {
      if (m.broken) continue;
      m.now = [
        m.at[0] + Math.round(Math.sin(clock * 0.31 + m.i * 2.4) * 2.2),
        m.at[1] + Math.round(Math.sin(clock * 0.23 + m.i * 1.7) * 2.6),
      ];
      const r = MARBLE + (PEEK - MARBLE) * smooth(0, 1, m.open);
      const breathe = 0.34 + 0.12 * Math.sin(clock * 0.9 + m.i * 1.9);
      glow(data, m.now, Math.round(r), have.includes(m.id) ? GOLD : m.light, breathe + m.open * 0.25 + (m.waiting ? 0.3 : 0));
    }
    // The pale blue dot.
    const [x, y] = dot.at;
    const shine = 0.75 + 0.25 * Math.sin(clock * 1.1) + (dot.near ? 0.5 : 0);
    glow(data, dot.at, 1, [150, 196, 255], dot.near ? 0.6 : 0.2);
    room.pic.set(x, y, pack([170 * shine, 208 * shine, 255].map((v) => Math.min(255, v))));
    room.pic.set(x + 1, y, pack([126, 170, 238]));
    room.pic.set(x, y + 1, pack([110, 150, 226]));
    room.pic.set(x + 1, y + 1, pack([92, 128, 206]));
    room.show();

    for (const m of motes) {
      if (m.broken) continue;
      const [mx, my] = m.now;
      const r = MARBLE + (PEEK - MARBLE) * smooth(0, 1, m.open);
      if (m.live && m.open > 0.02) {
        look(c, m, mx, my, r, lerp((MARBLE * 2.6) / Math.min(w, h), peekZoom(), smooth(0, 1, m.open)));
      } else {
        const wide = MARBLE * 2 + 1;
        if (marbles.naturalWidth) {
          c.drawImage(marbles, m.i * wide, 0, wide, wide, mx - MARBLE, my - MARBLE, wide, wide);
        } else {
          hole(c, mx, my, MARBLE);
          c.fillStyle = m.glow;
          c.fill();
        }
      }
      // A window's reflection in the glass.
      c.fillStyle = "#fffdf2";
      const k = Math.round(r * 0.62);
      c.fillRect(mx + k - 2, my - k, 2, 1);
      c.fillRect(mx + k, my - k + 1, 1, 2);
    }
  }

  function drawTrip() {
    const { mote, way } = trip;
    const p = way > 0 ? trip.at : 1 - trip.at; // 0 in the room, 1 in the world
    const near = p * p * (3 - 2 * p); // how close we are
    const [mx, my] = trip.from || !mote.now ? [w / 2, h / 2] : mote.now;
    ctx.imageSmoothingEnabled = false;
    if (trip.from?.live) ctx.drawImage(trip.from.live.canvas, 0, 0);
    else {
      const zoom = reduced.matches ? 1 : 1 + near * 1.6;
      const [x, y] = [lerp(mx, w / 2, near), lerp(my, h / 2, near)];
      ctx.drawImage(roomPicture, Math.round(x - mx * zoom), Math.round(y - my * zoom), Math.round(w * zoom), Math.round(h * zoom));
    }
    if (!mote.live) return;
    // First the marble grows until it is as high (or wide) as the window, and then it opens.
    const side = Math.min(w, h) / 2;
    const grown = trip.from ? 1 : smooth(0, 0.72, p);
    const zoom = lerp(peekZoom(), 1, grown);
    const opened = trip.from ? near : smooth(0.62, 1, p);
    const r = lerp(trip.from ? 0 : Math.min(lerp(PEEK, side, grown), side * zoom), Math.hypot(w, h) / 2 + 4, opened);
    look(ctx, mote, lerp(mx, w / 2, grown), lerp(my, h / 2, grown), r, zoom);
  }

  // ---- the lights --------------------------------------------------------
  const GOLD = hex("#f5d391");
  const halo = document.createElement("canvas");
  halo.width = halo.height = 23;
  {
    const c = halo.getContext("2d");
    for (let y = -11; y <= 11; y++) {
      for (let x = -11; x <= 11; x++) {
        const much = (1 - Math.hypot(x, y) / 11.5) ** 2 * 0.85;
        c.fillStyle = Math.hypot(x, y) < 3.4 ? "#ffe9b5" : "#f5d391";
        if (bayer(x + 16, y + 16) < much) c.fillRect(x + 11, y + 11, 1, 1);
      }
    }
    c.fillStyle = "#fffae6";
    c.fillRect(10, 9, 3, 5);
    c.fillRect(9, 10, 5, 3);
  }
  function found(mote, x, y) {
    if (have.includes(mote.id)) return;
    have.push(mote.id);
    remember();
    lights.push({ id: mote.id, x, y, vx: 0, vy: -14, age: 0, trail: [], home: null });
    MOTES.sounds?.one("found");
    document.body.classList.add("found");
    say();
    stir();
  }
  function moveLights(dt) {
    let first = true;
    lights.forEach((l, i) => {
      l.age += dt;
      l.trail.unshift([l.x, l.y]);
      l.trail.length = Math.min(l.trail.length, 26);
      if (!inside && !trip) {
        // One after the other to its lamp, in a curve through the beam.
        if (!l.home) {
          if (!first) return;
          l.home = { x: l.x, y: l.y, at: 0 };
        }
        first = false;
        l.home.at = Math.min(1, l.home.at + dt / (reduced.matches ? 0.4 : HOME));
        const p = smooth(0, 1, l.home.at);
        const [x, y] = room.lamp(l.id);
        const bend = Math.sin(p * Math.PI) * h * 0.14;
        [l.x, l.y] = [lerp(l.home.x, x, p) - bend * 0.5, lerp(l.home.y, y, p) + bend];
        if (l.home.at === 1) arrive(l);
        return;
      }
      // They follow the pointer like ducklings, or wait in the lower middle.
      const lead = lights[i - 1] || pointer || { x: w / 2, y: h * 0.72 };
      const far = i ? 9 : 13;
      const turn = clock * 1.3 + i * 2;
      const [gx, gy] = [lead.x + Math.cos(turn) * far, lead.y + Math.sin(turn * 1.3) * far * 0.6 - (i ? 0 : 9)];
      const pull = smooth(0.5, 2.2, l.age) * 9;
      l.vx += ((gx - l.x) * pull - l.vx * 3.6) * dt;
      l.vy += ((gy - l.y) * pull - l.vy * 3.6) * dt;
      l.x += l.vx * dt;
      l.y += l.vy * dt;
    });
    lights = lights.filter((l) => !l.done);
  }
  function arrive(light) {
    light.done = true;
    room.arrive(light.id);
    if (atNight()) MOTES.sounds?.play("night");
    MOTES.sounds?.one("found");
    say();
  }
  function drawLights() {
    for (const l of lights) {
      l.trail.forEach(([x, y], i) => {
        if (i < 2 || (i + Math.round(x)) % 3) return;
        ctx.fillStyle = i < 10 ? "#f5d391" : i < 18 ? "#cd8f54" : "#704348";
        ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
      });
      if (Math.sin(clock * 2.6) > -0.75) ctx.drawImage(halo, Math.round(l.x) - 11, Math.round(l.y) - 11);
      else ctx.drawImage(halo, 6, 6, 11, 11, Math.round(l.x) - 5, Math.round(l.y) - 5, 11, 11);
    }
  }

  // ---- the ending --------------------------------------------------------
  async function lookOut() {
    if (ending || inside || trip || !room.ready()) return;
    ending = { t: 0 }; // so that nobody can press twice
    try {
      if (!MOTES.ending) await fetchScript("js/ending.js");
    } catch {
      return (ending = null);
    }
    const from = room.telescope;
    // The attic they come back to is the one of the next morning.
    over = true;
    const evening = document.createElement("canvas");
    [evening.width, evening.height] = [w, h];
    evening.getContext("2d").drawImage(roomPicture, 0, 0);
    room.close();
    openRoom();
    drawRoom(0);
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [w, h];
    const live = MOTES.ending.open(canvas, { w, h, reduced: reduced.matches, attic: roomPicture, dot: dot.at });
    ending = { t: 0, live, canvas, evening, from };
    document.body.classList.add("ending");
    $("motes").inert = $("attic").inert = true;
    $("skip").hidden = false;
    MOTES.sounds?.one("fall");
    MOTES.sounds?.play("space");
  }
  function finish() {
    ending.live?.close?.();
    ending = null;
    remember();
    document.body.classList.remove("ending");
    $("motes").inert = $("attic").inert = false;
    $("skip").hidden = true;
    $("line").textContent = "";
    MOTES.sounds?.play(here());
    say();
  }
  function drawEnding(dt) {
    const { live, canvas, evening, from } = ending;
    ending.t += dt;
    live.frame(ending.t, dt, pointer);
    const p = clamp(ending.t / 1.6);
    if (p < 1) {
      ctx.drawImage(evening, 0, 0);
      ctx.save();
      hole(ctx, Math.round(lerp(from.x, w / 2, p)), Math.round(lerp(from.y, h / 2, p)), 2 + Math.hypot(w, h) * p ** 2.2);
      ctx.clip();
      ctx.drawImage(canvas, 0, 0);
      ctx.restore();
    } else ctx.drawImage(canvas, 0, 0);
    const words = live.line?.() || "";
    if (words !== ending.words) {
      ending.words = words;
      $("line").classList.toggle("shown", !!words);
      if (words) $("line").textContent = words;
    }
    if (live.over()) finish();
  }

  // ---- a frame -----------------------------------------------------------
  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    clock += dt;

    for (const m of motes) {
      const open = m.wanted && m.live ? 1 : 0;
      m.open = trip?.mote === m && !trip.from ? 1 : clamp(m.open + (open > m.open ? dt * 3.4 : -dt * 4.5) * (open !== m.open));
      const seen = m.open > 0 || m.wanted || m === inside || m === trip?.mote || m === trip?.from;
      if (m.live && !seen) sleep(m);
      else if (m.live) step(m, dt, m === inside && !trip && pointer ? { ...pointer } : null);
    }
    if (!inside || (trip && !trip.from)) drawRoom(dt);
    moveLights(dt);
    if (ending?.live) {
      drawEnding(dt);
    } else if (trip) {
      trip.at = Math.min(1, trip.at + dt / (reduced.matches ? 0.35 : trip.way > 0 ? FALL : RISE));
      drawTrip();
      if (trip.at === 1) land();
    } else if (inside) {
      if (inside.live) ctx.drawImage(inside.live.canvas, 0, 0);
    } else {
      ctx.drawImage(roomPicture, 0, 0);
    }
    drawLights();
    const ready = room.ready();
    if ($("telescope").hidden === ready) $("telescope").hidden = !ready;
    placeWords();
  }

  // ---- going in and out --------------------------------------------------
  function land() {
    const { from, way, mote } = trip;
    trip = null;
    if (from) sleep(from);
    if (way < 0) mote.open = mote.wanted ? 1 : 0.99;
  }
  async function go(id) {
    const mote = find(id) || null;
    if (trip) land();
    if (mote === inside || ending) return;
    for (const l of lights) if (l.home) arrive(l); // no time to watch it now
    lights = lights.filter((l) => !l.done);
    if (mote) {
      mote.waiting = true;
      await wake(mote);
      mote.waiting = false;
      if (mote.broken) return leave();
      if (trip || (location.hash.slice(1) !== id)) return; // they changed their mind
      trip = { mote, way: 1, at: 0, from: inside };
    } else {
      trip = { mote: inside, way: -1, at: 0, from: null };
    }
    inside = mote;
    for (const m of motes) m.wanted = false;
    document.body.classList.toggle("in", !!mote);
    document.body.classList.remove("found");
    $("motes").inert = $("attic").inert = !!mote;
    $("inside").inert = !mote;
    say();
    document.title = mote ? `${mote.title} · motes` : "motes";
    if (!mote) trip.mote.button.focus({ preventScroll: true, focusVisible: false });
    MOTES.sounds?.one(mote ? "fall" : "rise");
    MOTES.sounds?.play(here());
    stir();
  }
  const follow = () => go(location.hash.slice(1));
  addEventListener("hashchange", follow);

  let came = false; // did we get in from the room, so that going back leads there?
  const enter = (mote) => {
    came = true;
    location.hash = mote.id;
  };
  function leave() {
    if (came) history.back();
    else {
      history.pushState(null, "", location.pathname + location.search);
      follow();
    }
    came = false;
  }
  function another(way) {
    const good = motes.filter((m) => !m.broken);
    const next = good[(good.indexOf(inside) + way + good.length) % good.length];
    history.replaceState(null, "", "#" + next.id);
    follow();
  }

  // ---- words and buttons -------------------------------------------------
  function say() {
    const home = have.length - lights.filter((l) => !l.done).length;
    $("count").textContent = over
      ? "all the lights are home"
      : !have.length
        ? "eleven lights are lost in the dust"
        : home === motes.length
          ? "all the lights are home. the night is clear"
          : `${home} of ${motes.length} lights ${home === 1 ? "is" : "are"} home`;
    $("again").hidden = !over;
    $("again").textContent = "start over";
    if (!inside) return;
    $("name").textContent = inside.title;
    $("hint").textContent = have.includes(inside.id) ? (lights.length ? "you have its light. bring it home" : "") : inside.hint || "";
  }

  const tag = $("tag");
  function placeWords() {
    if (inside && !trip) {
      const words = inside.live?.caption?.() || "";
      if ($("caption").textContent !== words) $("caption").textContent = words;
      return;
    }
    let shown = null;
    for (const m of motes) {
      const [x, y] = m.now || m.at;
      m.button.style.transform = `translate(${(x + 0.5) * px}px, ${(y + 0.5) * px}px) translate(-50%, -50%)`;
      if (m.wanted && !trip) shown = { x, y: y + (m.open > 0.3 ? PEEK : MARBLE) + 5, text: m.title };
    }
    $("home").style.transform = `translate(${(dot.at[0] + 1) * px}px, ${(dot.at[1] + 1) * px}px) translate(-50%, -50%)`;
    if (dot.near && !trip && !ending) shown = { x: dot.at[0] + 1, y: dot.at[1] + 7, text: "home" };
    tag.hidden = !shown;
    if (!shown) return;
    if (tag.textContent !== shown.text) tag.textContent = shown.text;
    const half = tag.offsetWidth / 2 + 10;
    const under = shown.y * px + tag.offsetHeight < innerHeight - 6;
    const y = under ? shown.y * px : (shown.y - PEEK * 2 - 10) * px - tag.offsetHeight;
    tag.style.transform = `translate(${Math.round(clamp(shown.x * px, half, innerWidth - half) - tag.offsetWidth / 2)}px, ${Math.round(y)}px)`;
  }

  for (const m of motes) {
    let soon = 0;
    const want = (yes) => {
      clearTimeout(soon);
      if (!yes) return (m.wanted = false);
      for (const other of motes) other.wanted = other === m;
      soon = setTimeout(() => {
        if (!m.wanted) return; // the mouse was on its way elsewhere
        wake(m);
        MOTES.sounds?.one("peek");
      }, 90);
    };
    m.button.addEventListener("pointerenter", (e) => e.pointerType !== "touch" && want(true));
    m.button.addEventListener("pointerleave", () => want(false));
    m.button.addEventListener("focus", () => m.button.matches(":focus-visible") && want(true));
    m.button.addEventListener("blur", () => want(false));
    m.button.addEventListener("click", () => enter(m));
  }
  for (const [on, off] of [["pointerenter", "pointerleave"], ["focus", "blur"]]) {
    $("home").addEventListener(on, () => (dot.near = true));
    $("home").addEventListener(off, () => (dot.near = false));
  }
  $("cat").addEventListener("click", () => room.pet() && MOTES.sounds?.one("purr"));
  $("telescope").addEventListener("click", lookOut);
  $("skip").addEventListener("click", finish);
  $("again").addEventListener("click", () => {
    // Once to ask, once to do it.
    if ($("again").textContent === "start over") return ($("again").textContent = "sure? every light goes out again");
    [have, over, lights] = [[], false, []];
    remember();
    measure();
    say();
  });
  $("out").addEventListener("click", leave);
  $("next").addEventListener("click", () => another(1));

  let quiet = 0;
  function stir() {
    document.body.classList.remove("quiet");
    clearTimeout(quiet);
    quiet = setTimeout(() => document.body.classList.add("quiet"), QUIET);
  }

  addEventListener("keydown", (e) => {
    stir();
    if (ending?.live && e.key === "Escape") finish();
    if (e.altKey || e.ctrlKey || e.metaKey || !inside) return;
    if (e.key === "Escape") leave();
    if (e.key === "ArrowRight") another(1);
    if (e.key === "ArrowLeft") another(-1);
  });

  // ---- the pointer -------------------------------------------------------
  // A mouse is always somewhere, a finger only while it touches.
  const spot = (e) => ({ x: e.clientX / px, y: e.clientY / px, down: e.buttons > 0 });
  addEventListener("pointermove", (e) => {
    if (e.isPrimary) pointer = spot(e);
    stir();
  });
  stage.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary) return;
    pointer = { ...spot(e), down: true };
    stage.setPointerCapture(e.pointerId);
    if (inside && !trip) inside.live?.press?.(pointer.x, pointer.y);
    if (!inside && !trip && !ending) {
      const heard = room.press(pointer.x, pointer.y);
      if (heard) MOTES.sounds?.one(heard);
    }
    stir();
  });
  const gone = (e) => {
    if (!e.isPrimary) return;
    pointer = e.pointerType === "mouse" && e.type === "pointerup" ? { ...spot(e), down: false } : null;
  };
  for (const type of ["pointerup", "pointercancel"]) addEventListener(type, gone);
  document.documentElement.addEventListener("pointerleave", gone);

  // ---- sound -------------------------------------------------------------
  // With all the lights home it is night in the attic, until the morning after the ending.
  const atNight = () => !over && lights.every((l) => l.done) && have.length === motes.length;
  const here = () => (inside ? inside.id : atNight() ? "night" : "beam");
  const sound = $("sound");
  let loud = false;
  sound.hidden = !MOTES.sounds;
  sound.addEventListener("click", () => {
    loud = !loud;
    sound.textContent = loud ? "sound on" : "sound off";
    sound.setAttribute("aria-pressed", loud);
    MOTES.sounds.volume(loud ? 1 : 0);
    if (loud) MOTES.sounds.play(here());
  });

  sized = [innerWidth, innerHeight];
  say();
  measure();
  document.fonts?.ready.then(() => !inside && !trip && measure()); // the words have their size now
  if (find(location.hash.slice(1))) follow();
  requestAnimationFrame(frame);
})();
