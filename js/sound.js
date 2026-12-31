// The sound of the site: crickets (js/crickets.js), with a button in the bottom right
// corner and a volume slider next to it while they sing. Whether you turned them off, and
// the volume, are remembered for the next visit.
//
// Browsers do not let a site make any sound before the first click or key press, so that
// is when it begins (see `crickets` in content/site.js).
(function () {
  if (!window.AudioContext) return;

  // ---- things worth tuning -----------------------------------------------
  const LOUD = 0.2; // with the slider in the middle, where every first visit starts
  const LOUDEST = 0.8; // and all the way up
  const COME = 4; // seconds they take to come in
  const GO = 0.5; // and to go
  const ECHO = 4.5; // seconds the echo lasts
  const AWAY = 0.45; // how loud they are when you are not lying in the grass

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

  // ---- on and off -----------------------------------------------------------
  let on = false;
  let near = 1; // 1 in the grass, less when you are away from it
  let fixed = null; // the same, but decided by js/flight/ while you are flying
  let ctx = null;
  let field = null; // for coming and going
  let volume = null; // for the slider
  let sleep = 0;

  function start() {
    ctx = new AudioContext({ latencyHint: "playback" });
    field = ctx.createGain();
    volume = ctx.createGain();
    field.gain.value = 0;
    field.connect(volume).connect(ctx.destination);
    const wet = echo(ctx);
    wet.connect(field);
    const plan = Sky.cricketPlayer({ ctx, dry: field, wet });
    setInterval(() => ctx.state === "running" && plan(ctx.currentTime), 400);
    setVolume();
  }

  function fade(seconds) {
    if (ctx) field.gain.setTargetAtTime(on ? near : 0, ctx.currentTime, seconds / 3);
  }

  function set(value) {
    if (on === value) return;
    on = value;
    show();
    clearTimeout(sleep);
    if (on && !ctx) start();
    if (on && !document.hidden) ctx.resume();
    fade(on ? COME : GO);
    if (!on) sleep = setTimeout(() => ctx.suspend(), GO * 3000);
  }

  // Quiet while the page is in the background.
  document.addEventListener("visibilitychange", () => {
    if (!on) return;
    if (document.hidden) ctx.suspend();
    else ctx.resume();
  });

  // The crickets are in the grass, so they are further away when it is.
  Sky.addLayer({
    name: "sound",
    z: 0,
    draw(g, view) {
      const far = Math.max(view.chart, view.focus);
      const next = fixed ?? Sky.lerp(1, AWAY, far);
      const moving = next % 1 && far % 1; // then a few small steps are enough
      if (next === near || (moving && Math.abs(next - near) < 0.03)) return;
      near = next;
      if (on) fade(1);
    },
  });
  Sky.cricketsNear = (much) => {
    fixed = much;
    Sky.layers.find((l) => l.name === "sound").draw(null, Sky.view);
  };

  // ---- remembering it for the next visit ------------------------------------
  // Browsers can forbid this. Then every visit starts afresh.
  const remember = (name, value) => {
    try {
      localStorage.setItem(name, value);
    } catch {
      // never mind
    }
  };
  const remembered = (name) => {
    try {
      return localStorage.getItem(name);
    } catch {
      return null;
    }
  };

  // ---- the button and the slider --------------------------------------------
  // The button looks like the links under your name: an icon, crossed out when it is off,
  // and what a click does when you point at it.
  const corner = document.createElement("div");
  const button = document.createElement("button");
  const slider = document.createElement("label");
  const range = document.createElement("input");
  const MIDDLE = 0.5;
  corner.id = "sound";
  slider.id = "volume";
  button.type = "button";
  button.setAttribute("aria-label", "crickets");
  button.addEventListener("click", () => {
    set(!on);
    remember("crickets", on ? "on" : "off");
  });

  // For js/stargaze.js: they sing, whatever was chosen before.
  Sky.startCrickets = () => {
    set(true);
    remember("crickets", "on");
    if (+range.value) return;
    range.value = MIDDLE;
    setVolume();
    remember("volume", range.value);
  };

  range.type = "range";
  range.min = 0;
  range.max = 1;
  range.step = 0.01;
  range.value = remembered("volume") ?? MIDDLE;
  range.addEventListener("input", () => {
    setVolume();
    remember("volume", range.value);
  });
  function setVolume() {
    const loud = LOUDEST * range.value ** Math.log2(LOUDEST / LOUD);
    if (ctx) volume.gain.setTargetAtTime(loud, ctx.currentTime, 0.03);
  }

  function show() {
    const hint = document.createElement("span");
    hint.className = "name";
    hint.setAttribute("aria-hidden", "true"); // what is spoken is "crickets, pressed"
    hint.textContent = `turn crickets ${on ? "off" : "on"}`;
    button.replaceChildren(Sky.shape("cricket", !on), hint);
    button.setAttribute("aria-pressed", on);
    slider.hidden = !on;
  }
  show();
  slider.append("volume", range);
  corner.append(slider, button);
  document.querySelector("#foot .recentre").after(corner); // above the way to the other scene

  // ---- the first click anywhere ---------------------------------------------
  // It starts the crickets, unless they were turned off before.
  const NOT_YET = ["Escape", "Tab", "Shift", "Control", "Alt", "Meta"];
  const first = (e) => {
    if (e.type === "keydown" && (NOT_YET.includes(e.key) || e.metaKey || e.ctrlKey)) return;
    removeEventListener("click", first, true);
    removeEventListener("keydown", first, true);
    if (!corner.contains(e.target) && remembered("crickets") !== "off") set(true);
  };
  if (SITE.crickets !== false) {
    addEventListener("click", first, true);
    addEventListener("keydown", first, true);
  }
})();
