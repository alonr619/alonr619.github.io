// Everything you hear: the music (js/music.js) and the crickets (js/crickets.js). Each has
// a button in the bottom right corner, and it is remembered which ones you turned off.
//
// Browsers do not let a site make any sound before the first click or key press, so that
// is when it begins (see `autoplay` in content/music.js).
(function () {
  const MUSIC = window.MUSIC;
  if (!MUSIC || !window.AudioContext) return;

  // ---- things worth tuning -----------------------------------------------
  const COME = 4; // seconds a sound takes to come in
  const GO = 0.5; // and to go
  const ECHO = 4.5; // seconds the echo lasts
  const AWAY = 0.45; // how loud the crickets are when you are not lying in the grass

  // ---- putting it together --------------------------------------------------
  // The echo of a wide open field: noise that dies down, and gets duller while it does.
  function echo(ctx) {
    const rate = ctx.sampleRate;
    const buffer = ctx.createBuffer(2, ECHO * rate, rate);
    for (let side = 0; side < 2; side++) {
      const data = buffer.getChannelData(side);
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        const t = i / data.length;
        last += (Math.random() * 2 - 1 - last) * (0.5 * (1 - t) ** 2 + 0.04);
        data[i] = last * (1 - t) ** 3.2 * Math.min(1, i / (0.03 * rate));
      }
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = buffer;
    return convolver;
  }

  // Works on a real AudioContext, and on an OfflineAudioContext to make a recording.
  // all, music and crickets are how loud they are, from 0 to 1, to be faded.
  Sky.orchestra = (ctx) => {
    const { all = 1, crickets = 1 } = MUSIC.volume || {};
    const volume = ctx.createGain();
    volume.gain.value = all;
    const out = ctx.createGain();
    volume.connect(out).connect(ctx.destination);
    const hall = echo(ctx); // one for both, because it is by far the most work
    hall.connect(volume);

    const room = (most) => {
      const fader = ctx.createConstantSource();
      fader.offset.value = 0;
      fader.start();
      const [dry, wet] = [volume, hall].map((target) => {
        const [into, fixed] = [ctx.createGain(), ctx.createGain()];
        into.gain.value = 0;
        fader.connect(into.gain);
        fixed.gain.value = most;
        into.connect(fixed).connect(target);
        return into;
      });
      return { ctx, dry, wet, loud: fader.offset };
    };
    const rooms = { music: room(1), crickets: room(crickets) };
    const PLAYERS = { music: Sky.musicPlayer, crickets: Sky.cricketPlayer };
    const players = {}; // each begins when it is first turned on
    return {
      all: out.gain,
      music: rooms.music.loud,
      crickets: rooms.crickets.loud,
      plan(name, now, ahead) {
        if (!players[name]) players[name] = PLAYERS[name](rooms[name]);
        players[name](now, ahead);
      },
    };
  };

  // ---- on and off -----------------------------------------------------------
  const on = { music: false, crickets: false };
  const loud = { music: 1, crickets: 1 }; // how loud each is while it is on
  let ctx = null;
  let orchestra = null;
  let sleep = 0;

  function fade(name, to, seconds) {
    if (orchestra) orchestra[name].setTargetAtTime(to, ctx.currentTime, seconds / 3);
  }

  function plan() {
    if (ctx.state !== "running") return;
    for (const name in on) if (on[name]) orchestra.plan(name, ctx.currentTime);
  }

  function set(name, value) {
    if (on[name] === value) return;
    on[name] = value;
    show(name);
    clearTimeout(sleep);
    if (value && !ctx) {
      ctx = new AudioContext({ latencyHint: "playback" });
      orchestra = Sky.orchestra(ctx);
      setInterval(plan, 400);
    }
    if (value && !document.hidden) ctx.resume();
    fade(name, value ? loud[name] : 0, value ? COME : GO);
    const any = on.music || on.crickets;
    fade("all", any ? 1 : 0, GO); // or the echo would ring on for a while
    if (!any) sleep = setTimeout(() => ctx.suspend(), GO * 3000);
  }

  // Quiet while the page is in the background.
  document.addEventListener("visibilitychange", () => {
    if (!on.music && !on.crickets) return;
    if (document.hidden) ctx.suspend();
    else ctx.resume();
  });

  // The crickets are in the grass, so they are further away when it is.
  Sky.addLayer({
    name: "sound",
    z: 0,
    draw(g, view) {
      const far = Math.max(view.chart, view.focus);
      const next = Sky.lerp(1, AWAY, far);
      const moving = far > 0 && far < 1; // then a few small steps are enough
      if (next === loud.crickets || (moving && Math.abs(next - loud.crickets) < 0.03)) return;
      loud.crickets = next;
      if (on.crickets) fade("crickets", next, 1);
    },
  });

  // ---- remembering it for the next visit ------------------------------------
  // Browsers can forbid this. Then every visit starts afresh.
  const remember = (name, value) => {
    try {
      localStorage.setItem(name, value ? "on" : "off");
    } catch {
      // never mind
    }
  };
  const turnedOff = (name) => {
    try {
      return localStorage.getItem(name) === "off";
    } catch {
      return false;
    }
  };

  // ---- the buttons ----------------------------------------------------------
  // They look like the links under your name: an icon, crossed out when it is off, and
  // what a click does when you point at it.
  const ICON = { music: "speaker", crickets: "cricket" };
  const corner = document.createElement("div");
  corner.id = "sound";
  const buttons = {};
  for (const name of Object.keys(ICON)) {
    const button = (buttons[name] = document.createElement("button"));
    button.type = "button";
    button.setAttribute("aria-label", name);
    button.addEventListener("click", () => {
      set(name, !on[name]);
      remember(name, on[name]);
    });
    show(name);
  }
  corner.append(...Object.values(buttons));
  document.getElementById("foot").append(corner);

  function show(name) {
    const hint = document.createElement("span");
    hint.className = "name";
    hint.setAttribute("aria-hidden", "true"); // what is spoken is "music, pressed"
    hint.textContent = `turn ${name} ${on[name] ? "off" : "on"}`;
    buttons[name].replaceChildren(Sky.shape(ICON[name], !on[name]), hint);
    buttons[name].setAttribute("aria-pressed", on[name]);
  }

  // ---- the first click anywhere ---------------------------------------------
  // It starts everything that was not turned off before. If it is on one of the buttons,
  // it does only what that button says.
  const NOT_YET = ["Escape", "Tab", "Shift", "Control", "Alt", "Meta"];
  const first = (e) => {
    if (e.type === "keydown" && (NOT_YET.includes(e.key) || e.metaKey || e.ctrlKey)) return;
    removeEventListener("click", first, true);
    removeEventListener("keydown", first, true);
    if (corner.contains(e.target)) return;
    for (const name of Object.keys(ICON)) if (!turnedOff(name)) set(name, true);
  };
  if (MUSIC.autoplay) {
    addEventListener("click", first, true);
    addEventListener("keydown", first, true);
  }
})();
