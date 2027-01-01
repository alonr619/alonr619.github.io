// How the places sound. There are no recordings and nothing goes round in circles: it is all
// made on the spot, out of two things. Noise through filters that wander is air, surf and
// far-off rumbling. And showers, thousands of tiny sounds added up half a second at a time,
// are leaves, rain, bubbles, wings and sand.
//
// It is silent until the page calls MOTES.sounds.volume(v), which has to be from a click or
// a key press, or browsers do not allow it. After that, MOTES.sounds.play(id) goes to a
// place, and MOTES.sounds.one(name) is a single small sound on top of it.
(function () {
  const { TAU, clamp, lerp } = MOTES.tools;

  // ---- things worth tuning -----------------------------------------------
  const LOUDEST = 0.4; // with the volume all the way up
  const COME = 1.5; // seconds a place takes to come in
  const GO = 1.5; // and to go
  const ECHO = 2.5; // seconds the echo lasts

  // How loud each is. These make one place about as loud as the next, except for the quiet
  // ones: the room, the hole, the snow, the night and space.
  const PLACE_LOUD = {
    beam: 0.5, whale: 0.8, sunsets: 0.85, hole: 0.5, rain: 0.53, tree: 0.45, starlings: 0.42,
    deep: 0.68, aurora: 0.9, planet: 1.2, koi: 1.6, dunes: 0.63, night: 0.73, space: 0.62,
  };
  const ONE_LOUD = {
    peek: 0.12, fall: 0.7, rise: 0.7, found: 0.4, purr: 0.19, creak: 0.14, paper: 0.24, night: 0.05,
    whistle: 0.1, round: 0.3, good: 0.2, bad: 0.35,
  };

  const AHEAD = 1.6; // seconds that are planned ahead, so that a busy page is never heard
  const SHOWER = 0.5; // seconds of a shower that are added up at once

  const pick = ([least, most]) => least + (most - least) * Math.random();
  const either = (much) => (Math.random() * 2 - 1) * much;
  const any = (list) => list[Math.floor(Math.random() * list.length)];
  const several = (count, make) => Array.from({ length: Math.round(count) }, (_, i) => make(i));
  // Between two pitches, the way ears hear it.
  const pitched = ([low, high]) => low * (high / low) ** Math.random();
  // How loud something is on the left and on the right, for a side from -1 to 1.
  const ears = (side) => [Math.cos, Math.sin].map((f) => f(((side + 1) * Math.PI) / 4));

  let ctx = null;
  let master = null; // where everything goes
  let rate = 44100;

  // ---- noise -----------------------------------------------------------------
  // One long stretch of it, as strong in every octave, which is how most of nature sounds. It is
  // begun somewhere else every time, and filters make everything else out of it.
  const LONG = 8; // seconds
  let made = null;
  function noise() {
    if (made) return made;
    const length = LONG * rate;
    const seam = Math.floor(rate / 4);
    const data = new Float32Array(length + seam);
    // The sum of four that change slowly to quickly is close to even.
    let [a, b, c, d] = [0, 0, 0, 0];
    for (let i = -seam; i < data.length; i++) {
      const v = Math.random() - 0.5;
      const w = Math.random() - 0.5;
      a += 0.045 * v - 0.002 * a;
      b += 0.118 * w - 0.014 * b;
      c += 0.3 * v - 0.09 * c;
      d += 0.707 * w - 0.5 * d;
      if (i >= 0) data[i] = a + b + c + d; // before that it gets going
    }
    // The end runs on into the beginning, so there is no seam to hear.
    for (let i = 0; i < seam; i++) {
      const [out, into] = ears((2 * i) / seam - 1);
      data[i] = data[i] * into + data[length + i] * out;
    }
    let power = 0;
    for (let i = 0; i < length; i++) power += data[i] * data[i];
    const scale = 0.1 / Math.sqrt(power / length);
    for (let i = 0; i < length; i++) data[i] *= scale;
    // The other ear hears the same, but half of it later, and so something else.
    const buffer = ctx.createBuffer(2, length, rate);
    const half = length >> 1;
    buffer.copyToChannel(data.subarray(0, length), 0);
    buffer.copyToChannel(data.subarray(half, length), 1);
    buffer.copyToChannel(data.subarray(0, half), 1, length - half);
    return (made = buffer);
  }

  // The echo of a wide open place: noise that dies down, and gets duller while it does.
  let echo = null;
  function echoes() {
    if (echo) return echo;
    const buffer = ctx.createBuffer(2, ECHO * rate, rate);
    for (let side = 0; side < 2; side++) {
      const data = buffer.getChannelData(side);
      let [last, much, dull] = [0, 0, 0];
      for (let i = 0; i < data.length; i++) {
        if (i % 64 === 0) {
          const left = 1 - i / data.length;
          much = left ** 3.5 * Math.min(1, i / (0.02 * rate));
          dull = 0.4 * left * left + 0.03;
        }
        last += (Math.random() * 2 - 1 - last) * dull;
        data[i] = last * much;
      }
    }
    echo = ctx.createConvolver();
    echo.buffer = buffer;
    echo.connect(master);
    return echo;
  }

  // ---- tiny sounds -----------------------------------------------------------
  // Short lists of numbers, as loud as 1 at their loudest, and silent at both ends.
  function finish(data) {
    const { length } = data;
    let most = 1e-9;
    for (let i = 0; i < length; i++) {
      data[i] *= Math.min(1, 6 * (1 - i / length));
      most = Math.max(most, Math.abs(data[i]));
    }
    for (let i = 0; i < length; i++) data[i] /= most;
    return data;
  }
  // `value` gets the seconds, and how much of the sound that is, from 0 to 1.
  function shaped(seconds, value, r = rate) {
    const data = new Float32Array(Math.ceil(seconds * r));
    for (let i = 0; i < data.length; i++) data[i] = value(i / r, i / data.length);
    return finish(data);
  }

  // A speck of noise around a pitch: a leaf on a leaf, a drop on glass, a grain of sand. The
  // higher `ring`, the more it has a pitch at all. `soft` is how much of it is the coming.
  function speck(seconds, pitch, ring, soft = 0.05) {
    const keep = Math.exp((-Math.PI * pitch) / ring / rate);
    const turn = 2 * keep * Math.cos((TAU * pitch) / rate);
    let a = 0;
    let b = 0;
    return shaped(seconds, (t, part) => {
      const hit = part < soft ? part / soft : ((1 - part) / (1 - soft)) ** 2;
      const next = (Math.random() - 0.5) * hit + turn * a - keep * keep * b;
      b = a;
      a = next;
      return a - b; // without what is far below the pitch
    });
  }

  // A bubble of air in water rings, the smaller the higher and the shorter, and gets higher
  // while it comes up. That is what nearly all sounds of water are made of.
  function bubble(pitch, rise = 0.1) {
    const size = 3 / pitch; // metres
    const fade = 0.13 / size + 0.0072 / size ** 1.5; // the physics of it, each second
    let turn = 0;
    return shaped(5 / fade, (t) => {
      turn += (TAU * pitch * (1 + rise * fade * t)) / rate;
      return Math.sin(turn) * Math.exp(-fade * t) * Math.min(1, t * pitch * 0.7);
    });
  }

  // What wood, glass or metal makes of being knocked, scraped or rolled on, given as a list
  // of pushes. Each of its `tones` is [pitch, seconds it rings, how loud].
  function body(pushes, tones) {
    const data = new Float32Array(pushes.length);
    for (const [pitch, long, loud] of tones) {
      const keep = Math.exp(-1 / (long * rate));
      const turn = 2 * keep * Math.cos((TAU * pitch) / rate);
      const much = loud * Math.sin((TAU * pitch) / rate);
      let a = 0;
      let b = 0;
      for (let i = 0; i < data.length; i++) {
        const next = pushes[i] * much + turn * a - keep * keep * b;
        b = a;
        a = next;
        data[i] += next;
      }
    }
    return finish(data);
  }
  // The pushes of something that touches a few times: [seconds from the start, how hard].
  function touches(seconds, hits, blunt = 0.0004) {
    const data = new Float32Array(Math.ceil(seconds * rate));
    const width = Math.max(2, Math.round(blunt * rate));
    for (const [at, hard] of hits) {
      const from = Math.floor(at * rate);
      for (let i = 0; i < width; i++) {
        data[from + i] += hard * Math.sin((Math.PI * (i + 0.5)) / width) ** 2;
      }
    }
    return data;
  }

  // Several tiny sounds as one: [seconds from the start, how loud, the sound].
  function together(parts) {
    const from = parts.map(([at]) => Math.floor(at * rate));
    const data = new Float32Array(Math.max(...parts.map((p, i) => from[i] + p[2].length)));
    parts.forEach(([, loud, sound], k) => {
      for (let i = 0; i < sound.length; i++) data[from[k] + i] += loud * sound[i];
    });
    return data;
  }

  // ---- one place, or one sound -------------------------------------------------
  // Everything a place is made of goes through here, so that all of it can fade, and be let
  // go of. `build` (see PLACES and ONES below) says what there is, and what to do when. That is
  // planned a little ahead of time, again and again.
  function open(build, loud) {
    const start = ctx.currentTime + 0.03;
    const gain = (value) => {
      const g = ctx.createGain();
      g.gain.value = value;
      return g;
    };
    const [dry, wet] = [gain(0), gain(0)]; // straight to the speakers, and by way of the echo
    const sources = new Set();
    const steps = [];
    dry.connect(master);

    function sound(buffer, way, at, from = 0, until = 0, speed = 1) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = speed;
      source.connect(way.in);
      source.onended = () => {
        sources.delete(source);
        source.disconnect();
      };
      sources.add(source);
      source.loop = !!until;
      source.start(at, from);
      if (until && until < Infinity) source.stop(until);
    }

    const k = {
      start,
      filter(type, frequency, Q = 0.7) {
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = frequency;
        f.Q.value = Q;
        return f;
      },
      side(value) {
        const p = ctx.createStereoPanner();
        p.pan.value = value;
        return p;
      },

      // The way out for a sound: through these filters, this loud, and how much of it comes
      // back as an echo. The more, the further away it seems.
      way(much, through = [], echo = 0) {
        const g = gain(much);
        const all = [...through, g];
        all.forEach((node, i) => i && all[i - 1].connect(node));
        g.connect(dry);
        if (echo) {
          wet.connect(echoes());
          g.connect(gain(echo)).connect(wet);
        }
        return { in: all[0], loud: g.gain };
      },

      // Noise, forever or from one moment to another.
      noise: (way, at = start, until = Infinity) =>
        sound(noise(), way, at, Math.random() * LONG, until),

      // One tiny sound. `speed` is for low ones that were made with fewer numbers.
      once(data, way, at, much = 1, side = 0, speed = 1) {
        const buffer = ctx.createBuffer(2, data.length, rate);
        ears(side).forEach((ear, i) => {
          const to = buffer.getChannelData(i);
          for (let j = 0; j < data.length; j++) to[j] = data[j] * ear * much;
        });
        sound(buffer, way, at, 0, 0, speed);
      },

      // Do something `first` seconds from the start, and again after as many seconds as it says.
      each(first, step) {
        steps.push({ next: start + first, step });
      },

      // A strength from 0 to 1 that wanders like the wind: a new one every few moments, on
      // the way to a goal that changes now and then. The higher `calm`, the rarer it is
      // strong. `follow` is what goes with it: [what, from strength to value].
      // It gives back how strong it is at a time.
      wander(every, { calm = 1, rough = 0.12, change = 0.35 }, ...follow) {
        let value = Math.random() ** calm;
        let goal = value;
        let past = [{ at: 0, from: value, to: value, slow: 1 }];
        const strength = (t) => {
          const { at, from, to, slow } = past.find((p) => p.at <= t) ?? past.at(-1);
          return to + (from - to) * Math.exp((at - t) / slow);
        };
        for (const [param, how] of follow) param.setValueAtTime(how(value), start);
        k.each(0, (t) => {
          // The next goal is a different one: up when it is calm, down when it is strong.
          if (Math.random() < change) {
            const other = Math.random() ** calm;
            const near = Math.abs(other - goal) < 0.3;
            goal = near ? clamp(goal < 0.4 ? goal + 0.5 : goal - 0.5) : other;
          }
          // Wind comes faster than it goes.
          value = clamp(lerp(value, goal, goal > value ? 0.6 : 0.4) + either(rough));
          const seconds = pick(every);
          const slow = seconds / 2;
          // The newest is the first.
          past = [{ at: t, from: strength(t), to: value, slow }, ...past.slice(0, 9)];
          for (const [param, how] of follow) param.setTargetAtTime(how(value), t, slow);
          return seconds;
        });
        return strength;
      },

      // Up from `low` to `high` and back, once.
      swell(param, t, low, high, long) {
        param.setTargetAtTime(high, t, long / 5);
        param.setTargetAtTime(low, t + long * 0.45, long / 4.5);
      },

      // `many(t)` tiny sounds a second, at random. Most are far away, a few are near.
      shower({ sounds, many, way, wide = 0.9, far = 3 }) {
        const longest = Math.max(...sounds.map((s) => s.length));
        k.each(0, (t) => {
          const gap = 1 / Math.max(0.01, many(t));
          let at = -Math.log(1 - Math.random()) * gap;
          if (at >= SHOWER) return SHOWER;
          const buffer = ctx.createBuffer(2, Math.ceil(SHOWER * rate) + longest, rate);
          const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)];
          for (; at < SHOWER; at -= Math.log(1 - Math.random()) * gap) {
            const data = any(sounds);
            const much = 0.03 + 0.97 * Math.random() ** far;
            const [l, r] = ears(either(wide)).map((ear) => ear * much);
            const from = Math.floor(at * rate);
            for (let i = 0; i < data.length; i++) {
              left[from + i] += data[i] * l;
              right[from + i] += data[i] * r;
            }
          }
          sound(buffer, way, t);
          return SHOWER;
        });
      },
    };

    // ONES say how many seconds they last.
    const long = build(k);

    const place = {
      quiet: start + long, // for ONES, when only the echo is left
      over: Infinity, // when it can be let go of
      fade(to, slow) {
        for (const g of [dry.gain, wet.gain]) {
          g.cancelScheduledValues(ctx.currentTime);
          g.setTargetAtTime(to, ctx.currentTime, slow);
        }
      },
      go(seconds = GO) {
        place.over = ctx.currentTime + 1.4 * seconds;
        place.fade(0, seconds / 5);
      },
      plan(now) {
        for (const s of steps) {
          while (s.next < Math.min(now + AHEAD, place.over)) {
            s.next = Math.max(s.next, now); // after the computer was busy for long
            s.next += s.step(s.next);
          }
        }
      },
      end() {
        for (const source of sources) source.stop();
        dry.disconnect();
        wet.disconnect();
      },
    };
    place.plan(ctx.currentTime);
    if (long) {
      place.over = place.quiet + ECHO;
      dry.gain.value = wet.gain.value = loud;
    } else {
      place.fade(loud, COME / 3);
    }
    return place;
  }

  // ---- things that are in more than one place ------------------------------------
  // A small wave on a beach: it swells, breaks, runs up the sand, and seeps away hissing.
  // `foam` gets a note of it, for the shower of tiny bubbles it leaves.
  function wave(k, t, size, foam) {
    const swell = lerp(0.8, 2, size) * pick([0.85, 1.2]);
    const run = lerp(0.8, 2.2, size) * pick([0.75, 1.25]);
    const sudden = pick([0.12, 0.35]); // some topple, some only spill
    const breaks = t + swell;
    const until = breaks + run * 5;
    const side = either(0.6);
    const loud = size * pick([0.7, 1.1]);

    const dull = k.filter("lowpass", 180);
    const water = k.way(0, [dull, k.filter("highpass", 90), k.side(side)]);
    k.noise(water, t, until);
    water.loud.setTargetAtTime(0.4 * loud, t, swell / 2.5);
    water.loud.setTargetAtTime(loud, breaks, sudden);
    water.loud.setTargetAtTime(0.3 * loud, breaks + 3 * sudden, run / 2.2);
    water.loud.setTargetAtTime(0, breaks + run, run / 2);
    dull.frequency.setTargetAtTime(500, t, swell / 2);
    dull.frequency.setTargetAtTime(1200 + 1500 * size, breaks, sudden);
    dull.frequency.setTargetAtTime(500, breaks + 3 * sudden, run / 2);

    const sheet = k.filter("bandpass", 4200, 0.5);
    const hiss = k.way(0, [sheet, k.side(side * 0.6)]);
    k.noise(hiss, t, until);
    hiss.loud.setTargetAtTime(0.08 * loud, t + swell / 2, swell / 4);
    hiss.loud.setTargetAtTime(0.6 * loud, breaks, 1.5 * sudden);
    hiss.loud.setTargetAtTime(0, breaks + 0.8 * run, run / 1.6);
    sheet.frequency.setTargetAtTime(2300, breaks + 0.5, run);

    foam.push({ at: breaks + 0.35, much: loud, slow: run * 0.7 });
    if (foam.length > 4) foam.shift();
  }
  // How much of the foam is left at a time.
  const foaming = (foam) => (t) =>
    foam.reduce((sum, { at, much, slow }) => {
      const late = t - at;
      return sum + (late < 0 ? 0 : much * Math.min(1, late * 3) * Math.exp(-late / slow));
    }, 0);
  const fizz = () => [
    ...several(16, () => speck(pick([0.003, 0.008]), pitched([1800, 5000]), 2, 0.3)),
    ...several(16, () => bubble(pitched([1800, 5500]))),
  ];

  // Two of the crickets of the main page (js/crickets.js), chirping:
  // every beat of the wings is a very short whistle that gets a little lower.
  const CRICKETS = [
    { pitch: 2960, groups: [2, 3, 3], step: 0.023, fall: 0.015, first: 0.5, every: 0.62 },
    { pitch: 3951, groups: [4], step: 0.037, fall: 0.05, first: 0.35, every: 0.45 },
  ];
  function chirp({ pitch, groups, step, fall, first }) {
    const parts = [];
    const last = groups.reduce((a, b) => a + b) - 1;
    let at = 0;
    for (const beats of groups) {
      for (let i = 0; i < beats; i++, at += step) {
        const speed = (TAU * pitch * pick([0.995, 1.005])) / rate;
        let turn = 0;
        const whistle = shaped(0.0185, (t, part) => {
          turn += speed * (1 + fall * (0.5 - part)) * pick([0.96, 1.04]);
          return Math.sin(Math.PI * part ** 0.7) ** 2 * (Math.sin(turn) + 0.04 * Math.sin(2 * turn));
        });
        const loud = lerp(first, 1, Math.min(1, (1.4 * parts.length) / last));
        parts.push([at, loud * pick([0.88, 1]), whistle]);
      }
      at += step * 0.6;
    }
    return together(parts);
  }

  // A note of a bird is a quick glide over three pitches.
  function note(seconds, low, top, end) {
    let turn = 0;
    return shaped(seconds, (t, part) => {
      const pitch = part < 0.4 ? lerp(low, top, part / 0.4) : lerp(top, end, (part - 0.4) / 0.6);
      turn += (TAU * pitch * pick([0.97, 1.03])) / rate;
      return Math.sin(Math.PI * part ** 0.8) ** 2 * (Math.sin(turn) + 0.08 * Math.sin(2 * turn));
    });
  }
  const BIRDS = [
    // a sparrow, chirping to itself
    () => {
      let at = 0;
      return several(pick([2, 5]), () => {
        const high = pick([0.92, 1.08]);
        const one = note(pick([0.06, 0.1]), 3100 * high, 4500 * high, 2900 * high);
        at += pick([0.28, 0.7]);
        return [at, pick([0.5, 1]), one];
      });
    },
    // a tit: a few thin ones, then a quick scold
    () => {
      const thin = several(pick([2, 3.4]), (i) => [i * 0.12, 0.6, note(0.07, 6600, 6900, 6300)]);
      const from = thin.length * 0.12 + 0.03;
      const scold = several(pick([4, 9]), (i) => [
        from + i * 0.047, pick([0.55, 0.8]), note(0.034, 4600, 4300, 3500),
      ]);
      return [...thin, ...scold];
    },
    // a warbler: one long rattle that comes and goes
    () => {
      const beats = Math.round(pick([10, 18]));
      const every = pick([0.066, 0.078]);
      return several(beats, (i) => [
        i * every, Math.sin((Math.PI * (i + 1)) / (beats + 1)), note(0.05, 5200, 4900, 3700),
      ]);
    },
  ];

  // ---- what is where -----------------------------------------------------------
  const PLACES = {
    // A dark room. Now and then the air moves a curtain, far off.
    beam(k) {
      const room = k.way(0, [k.filter("lowpass", 260), k.filter("highpass", 70)]);
      k.noise(room);
      k.wander([2, 5], {}, [room.loud, (v) => 0.4 + 0.25 * v]);

      const weave = k.filter("bandpass", 380, 0.6);
      const curtain = k.way(0.03, [weave, k.filter("lowpass", 1500)], 0.6);
      k.noise(curtain);
      k.each(3, (t) => {
        const long = pick([4, 7]);
        k.swell(curtain.loud, t, 0.03, pick([0.2, 0.5]), long);
        k.swell(weave.frequency, t, 380, pick([550, 850]), long);
        return long * pick([1.8, 3.5]);
      });
    },

    // High up, with thin wind. Very rarely a call from far away, below everything.
    whale(k) {
      const thin = k.filter("bandpass", 1500, 1.1);
      const high = k.way(0, [thin]);
      k.noise(high);
      k.wander([0.6, 1.8], { calm: 1.4 },
        [high.loud, (v) => 0.1 + 0.7 * v], [thin.frequency, (v) => 1000 + 1500 * v]);
      const wide = k.filter("bandpass", 380, 0.6);
      const low = k.way(0, [wide, k.filter("highpass", 120)]);
      k.noise(low);
      k.wander([1.5, 4], {},
        [low.loud, (v) => 0.15 + 0.35 * v], [wide.frequency, (v) => 260 + 260 * v]);

      const voice = k.way(0.07, [k.filter("lowpass", 380)], 2.5);
      k.each(pick([6, 9]), (t) => {
        k.once(call(), voice, t, pick([0.6, 1]), either(0.5), 1 / 8);
        return pick([24, 55]);
      });
    },

    // Small waves on a beach, no two alike, and the rest of the sea behind them.
    sunsets(k) {
      const sea = k.filter("lowpass", 420);
      const far = k.way(0, [sea, k.filter("highpass", 90)]);
      k.noise(far);
      k.wander([1.5, 4], {},
        [far.loud, (v) => 0.15 + 0.2 * v], [sea.frequency, (v) => 320 + 400 * v]);

      const foam = [];
      const left = foaming(foam);
      k.each(0, (t) => {
        wave(k, t, pick([0.35, 1]), foam);
        return pick([2.8, 7.5]);
      });
      const bubbles = k.way(0, [k.filter("highpass", 1200)]);
      k.each(0, (t) => {
        bubbles.loud.setTargetAtTime(0.12 * Math.min(1, left(t)), t, 0.2);
        return 0.25;
      });
      k.shower({ sounds: fizz(), many: (t) => 60 + 900 * left(t), way: bubbles });
    },

    // Something huge, turning slowly around you in the dark.
    hole(k) {
      const deep = k.way(0, [k.filter("lowpass", 80)]);
      k.noise(deep);
      k.wander([2, 5], {}, [deep.loud, (v) => 0.7 + 0.6 * v]);

      const [dull, side] = [k.filter("lowpass", 200), k.side(0)];
      const mass = k.way(0.5, [k.filter("highpass", 90), dull, side]);
      k.noise(mass);
      const [thin, across] = [k.filter("bandpass", 420, 0.8), k.side(0)];
      const gas = k.way(0.1, [thin, across]);
      k.noise(gas);
      let turn = Math.random() * TAU;
      let speed = TAU / 22; // once around in 22 seconds, more or less
      k.each(0, (t) => {
        speed = clamp(speed + either(0.03), TAU / 32, TAU / 16);
        turn += speed * 0.5;
        const near = 0.5 + 0.5 * Math.cos(turn); // otherwise it is behind you, and duller
        side.pan.setTargetAtTime(0.8 * Math.sin(turn), t, 0.6);
        across.pan.setTargetAtTime(-0.7 * Math.sin(turn), t, 0.6);
        dull.frequency.setTargetAtTime(140 + 200 * near, t, 0.6);
        mass.loud.setTargetAtTime(0.4 + 0.5 * near, t, 0.6);
        gas.loud.setTargetAtTime(0.14 - 0.09 * near, t, 0.6);
        return 0.5;
      });
    },

    // In a train at night, rain on the window next to you.
    rain(k) {
      const glass = k.way(0.3, [k.filter("lowpass", 4200)]);
      const taps = several(30, () =>
        speck(pick([0.004, 0.012]), pitched([1500, 4800]), pick([1.5, 4]), 0.02)
      );
      const drops = several(12, () =>
        speck(pick([0.015, 0.03]), pitched([600, 1500]), pick([2, 4]), 0.02)
      );
      const hard = k.wander([1, 3], {});
      k.shower({ sounds: taps, many: (t) => 60 + 280 * hard(t), way: glass, far: 4 });
      k.shower({ sounds: drops, many: (t) => 3 + 9 * hard(t), way: glass, far: 2 });

      const roof = k.way(0, [k.filter("bandpass", 1500, 0.4)]);
      k.noise(roof);
      k.wander([1, 3], {}, [roof.loud, (v) => 0.1 + 0.14 * v]);
      const floor = k.way(0, [k.filter("lowpass", 210), k.filter("highpass", 60)]);
      k.noise(floor);
      k.wander([0.7, 2], {}, [floor.loud, (v) => 0.35 + 0.35 * v]);

      // Each joint of the rails is passed by the two wheels at this end of the carriage, and
      // then by the two of the next one. In metres behind the first, and how loud.
      const RAIL = 25;
      const WHEELS = [[0, 1], [2.5, 0.8], [7.3, 0.45], [9.8, 0.38]];
      const under = k.way(0.4, [k.filter("lowpass", 520), k.filter("highpass", 55)]);
      const knocks = several(6, () =>
        together([
          [0, 1, speck(0.16, pick([85, 120]), 1.6, 0.04)],
          [0, 0.6, speck(0.07, pick([230, 340]), 2, 0.04)],
        ])
      );
      let speed = 16; // metres a second
      k.each(0.4, (t) => {
        speed = clamp(speed + either(0.25), 14, 18);
        const worn = pick([0.45, 1]);
        for (const [behind, loud] of WHEELS) {
          const much = loud * worn * pick([0.8, 1]);
          k.once(any(knocks), under, t + behind / speed, much, either(0.15));
        }
        return RAIL / speed;
      });
    },

    // Wind in the leaves of one tree, and now and then a bird further off.
    tree(k) {
      const air = k.filter("bandpass", 350, 0.6);
      const low = k.way(0, [air, k.filter("highpass", 110)]);
      k.noise(low);
      const crown = k.filter("bandpass", 3000, 0.45);
      const leaves = k.way(0, [crown]);
      k.noise(leaves);
      const near = k.way(0, [k.filter("highpass", 900), k.filter("lowpass", 7000)]);
      const wind = k.wander([0.4, 1.3], { calm: 1.2, change: 0.4 },
        [low.loud, (v) => 0.12 + 0.3 * v], [air.frequency, (v) => 260 + 260 * v],
        [leaves.loud, (v) => 0.12 + 0.36 * v ** 1.5], [crown.frequency, (v) => 2300 + 1500 * v],
        [near.loud, (v) => 0.12 + 0.12 * v]);
      const rustles = several(40, () =>
        speck(pick([0.004, 0.022]), pitched([1500, 5500]), pick([0.8, 2]), 0.3)
      );
      k.shower({ sounds: rustles, many: (t) => 70 + 650 * wind(t) ** 1.5, way: near });

      const away = k.way(0.07, [k.filter("lowpass", 5500)], 2);
      k.each(pick([3, 6]), (t) => {
        if (wind(t) > 0.55) return 1; // it waits for a quieter moment
        k.once(together(any(BIRDS)()), away, t, pick([0.4, 1]), either(0.8));
        return pick([7, 20]);
      });
    },

    // Thousands of wings, turning all at once, over reeds.
    starlings(k) {
      const [band, side] = [k.filter("bandpass", 900, 0.5), k.side(0)];
      const rush = k.way(0, [band, side]);
      k.noise(rush);
      const wings = k.way(0, [k.filter("highpass", 350), k.filter("lowpass", 5000)]);
      const flock = k.wander([0.5, 1.2], { calm: 1.4, change: 0.3, rough: 0.08 },
        [rush.loud, (v) => 0.1 + 0.75 * v ** 1.5], [band.frequency, (v) => 550 + 1300 * v],
        [wings.loud, (v) => 0.06 + 0.2 * v]);
      k.wander([1, 2.5], { rough: 0.2 }, [side.pan, (v) => 1.4 * v - 0.7]);
      const beats = several(30, () =>
        speck(pick([0.02, 0.045]), pitched([600, 2600]), pick([0.7, 1.4]), 0.4)
      );
      k.shower({ sounds: beats, many: (t) => 40 + 700 * flock(t), way: wings });

      const reeds = k.way(0, [k.filter("bandpass", 2600, 0.5)]);
      k.noise(reeds);
      const breeze = k.wander([0.7, 2], { calm: 1.5 }, [reeds.loud, (v) => 0.04 + 0.12 * v]);
      const dry = several(20, () =>
        speck(pick([0.004, 0.015]), pitched([1800, 5000]), pick([1.5, 3]), 0.1)
      );
      const stalks = k.way(0.1, [k.filter("lowpass", 6000)]);
      k.shower({ sounds: dry, many: (t) => 6 + 90 * breeze(t) ** 2, way: stalks });
    },

    // Under water, a long way down.
    deep(k) {
      const muffled = k.filter("lowpass", 260);
      const murmur = k.way(0, [muffled, k.filter("highpass", 90)]);
      k.noise(murmur);
      k.wander([1.5, 4], {},
        [murmur.loud, (v) => 0.45 + 0.45 * v], [muffled.frequency, (v) => 200 + 260 * v]);
      const drift = k.filter("bandpass", 420, 1);
      const current = k.way(0, [drift, k.filter("lowpass", 900)]);
      k.noise(current);
      k.wander([1, 3], { calm: 1.3 },
        [current.loud, (v) => 0.1 + 0.5 * v], [drift.frequency, (v) => 280 + 380 * v]);

      // They come up in strings, the big ones a little before the small ones.
      const water = k.way(0.17, [k.filter("lowpass", 1300)], 0.5);
      let [count, left, side] = [0, 0, 0];
      k.each(pick([2, 5]), (t) => {
        if (!left) {
          count = left = Math.round(pick([3, 16]));
          side = either(0.7);
        }
        const part = 1 - left / count;
        const pitch = lerp(420, 650, part) * pitched([0.6, 1.7]);
        k.once(bubble(pitch, pick([0.05, 0.2])), water, t, pick([0.2, 1]) * (1 - 0.6 * part), side);
        side = clamp(side + either(0.1), -1, 1);
        left--;
        return left ? pick([0.03, 0.16]) * (Math.random() < 0.2 ? 3.5 : 1) : pick([5, 14]);
      });
    },

    // A still night over snow and a frozen lake. Far out, the ice cracks.
    aurora(k) {
      const thin = k.filter("bandpass", 900, 1.2);
      const wind = k.way(0, [thin]);
      k.noise(wind);
      k.wander([1, 3], { calm: 1.6 },
        [wind.loud, (v) => 0.1 + 0.55 * v], [thin.frequency, (v) => 650 + 800 * v]);
      const still = k.way(0, [k.filter("lowpass", 260), k.filter("highpass", 70)]);
      k.noise(still);
      k.wander([2, 5], {}, [still.loud, (v) => 0.15 + 0.12 * v]);

      const lake = k.way(0.12, [k.filter("lowpass", 1900)], 5);
      k.each(pick([4, 8]), (t) => {
        k.once(crack(), lake, t, pick([0.35, 1]), either(0.8));
        return pick([10, 32]);
      });
    },

    // A planet so small that its sea, its meadow and its one sheep are all close by.
    planet(k) {
      const air = k.filter("bandpass", 500, 0.6);
      const breeze = k.way(0, [air, k.filter("highpass", 120)]);
      k.noise(breeze);
      const blades = k.way(0, [k.filter("highpass", 1500), k.filter("lowpass", 6500)]);
      const wind = k.wander([0.6, 1.8], { calm: 1.4 },
        [breeze.loud, (v) => 0.1 + 0.4 * v], [air.frequency, (v) => 380 + 420 * v],
        [blades.loud, (v) => 0.03 + 0.09 * v]);
      const grass = several(24, () =>
        speck(pick([0.004, 0.014]), pitched([2200, 5500]), pick([0.8, 2]), 0.3)
      );
      k.shower({ sounds: grass, many: (t) => 15 + 260 * wind(t), way: blades });

      const foam = [];
      const left = foaming(foam);
      k.each(1, (t) => {
        wave(k, t, pick([0.12, 0.45]), foam);
        return pick([2.2, 5]);
      });
      const bubbles = k.way(0.05, [k.filter("lowpass", 6000)]);
      k.shower({ sounds: fizz(), many: (t) => 700 * left(t), way: bubbles });

      // It grazes: a few uneven clonks when it moves its head, then nothing for a while.
      const meadow = k.way(0.12, [k.filter("lowpass", 3200)], 1);
      k.each(pick([3, 6]), (t) => {
        const side = either(0.7);
        let at = t;
        several(pick([2, 6]), () => {
          k.once(clonk(), meadow, at, pick([0.25, 1]), side);
          at += pick([0.16, 0.65]);
        });
        return pick([8, 20]);
      });
    },

    // A pond with a trickle of water running into it.
    koi(k) {
      const spout = k.way(0.12, [], 0.2);
      const drips = several(48, () => bubble(pitched([1000, 5200]), pick([0.02, 0.2])));
      const flow = k.wander([0.4, 1.4], { rough: 0.2 });
      k.shower({ sounds: drips, many: (t) => 20 + 70 * flow(t), way: spout, wide: 0.5 });
      const sheet = k.way(0, [k.filter("bandpass", 1700, 0.5)]);
      k.noise(sheet);
      k.wander([0.4, 1.4], {}, [sheet.loud, (v) => 0.05 + 0.08 * v]);
      const garden = k.way(0, [k.filter("bandpass", 260, 0.5)]);
      k.noise(garden);
      k.wander([2, 5], {}, [garden.loud, (v) => 0.08 + 0.12 * v]);

      const pond = k.way(0.13, [], 0.45);
      k.each(pick([1, 3]), (t) => {
        // a drop: the tick of it landing, and then the bubble it leaves under water
        const tick = [0, 0.12, speck(0.004, 3000, 1.5)];
        const drop = [pick([0.008, 0.03]), 1, bubble(pitched([650, 1700]), pick([0.1, 0.3]))];
        k.once(together([tick, drop]), pond, t, pick([0.25, 0.8]), either(0.8));
        return pick([1, 5]);
      });
      k.each(pick([5, 9]), (t) => {
        // a plop: a fish that was at the surface
        const splash = [0, 0.2, speck(pick([0.08, 0.16]), 900, 0.8, 0.15)];
        const plops = several(3, (i) => [
          0.03 + i * pick([0.03, 0.07]), 0.9 - 0.3 * i,
          bubble(pick([330, 560]) * (1 + 0.4 * i), pick([0.15, 0.35])),
        ]);
        k.once(together([splash, ...plops]), pond, t, pick([0.6, 1]), either(0.7));
        return pick([9, 24]);
      });
    },

    // Wind over dunes, and the sand that goes with it.
    dunes(k) {
      const over = k.filter("bandpass", 300, 0.7);
      const low = k.way(0, [over, k.filter("highpass", 110)]);
      k.noise(low);
      const sheet = k.filter("bandpass", 4500, 0.6);
      const hiss = k.way(0, [sheet]);
      k.noise(hiss);
      const near = k.way(0, [k.filter("highpass", 2500)]);
      const wind = k.wander([0.5, 1.6], { calm: 1.3, change: 0.3 },
        [low.loud, (v) => 0.15 + 0.7 * v], [over.frequency, (v) => 220 + 380 * v],
        [hiss.loud, (v) => 0.05 + 1.2 * v ** 2], [sheet.frequency, (v) => 3400 + 2600 * v],
        [near.loud, (v) => 0.03 + 0.09 * v]);
      const sand = several(40, () =>
        speck(pick([0.001, 0.004]), pitched([3000, 8000]), pick([1, 3]), 0.3)
      );
      k.shower({ sounds: sand, many: (t) => 20 + 1200 * wind(t) ** 2, way: near });
    },

    // An attic at night with the skylight open: crickets outside, and hardly any air.
    night(k) {
      const room = k.way(0, [k.filter("lowpass", 300), k.filter("highpass", 80)]);
      k.noise(room);
      k.wander([2, 5], {}, [room.loud, (v) => 0.12 + 0.08 * v]);
      const leaves = k.filter("bandpass", 900, 0.5);
      const outside = k.way(0, [leaves]);
      k.noise(outside);
      k.wander([1, 3], { calm: 1.8 },
        [outside.loud, (v) => 0.02 + 0.09 * v], [leaves.frequency, (v) => 700 + 800 * v]);

      CRICKETS.forEach((cricket, i) => {
        const way = k.way(0, [k.filter("lowpass", 4500)], 1);
        const chirps = several(3, () => chirp(cricket));
        const side = 0.5 - i;
        let until = 0; // when this song ends
        k.each(1 + 5 * i, (t) => {
          if (t >= until) {
            until = t + pick([9, 26]);
            way.loud.setTargetAtTime(pick([0.06, 0.09]) * (1 - 0.35 * i), t, 1);
            way.loud.setTargetAtTime(0, until - 4, 1);
          }
          k.once(any(chirps), way, t, pick([0.85, 1]), side);
          const next = cricket.every * pick([0.97, 1.03 + 0.1 * i]);
          return t + next < until ? next : pick([5, 12]);
        });
      });
      // The rest of the field, too far away to tell apart.
      const field = several(14, (i) => {
        const pitch = [2900, 3450, 4150][i % 3] * pick([0.96, 1.04]);
        return chirp({ ...CRICKETS[0], pitch, groups: [6], step: 0.03 });
      });
      k.shower({ sounds: field, many: () => 13, way: k.way(0.006, [], 2.5), far: 1 });
    },

    // Nearly nothing: a very low breath, in and out.
    space(k) {
      const [dull, half] = [k.filter("lowpass", 130), k.filter("bandpass", 230, 0.6)];
      const low = k.way(0.1, [dull, k.filter("highpass", 50)]);
      k.noise(low);
      const air = k.way(0.03, [half]);
      k.noise(air);
      k.each(0.5, (t) => {
        const long = pick([8, 13]);
        const much = pick([0.6, 1]);
        k.swell(low.loud, t, 0.15, 0.8 * much, long);
        k.swell(dull.frequency, t, 130, 230, long);
        k.swell(air.loud, t, 0.03, 0.22 * much, long);
        k.swell(half.frequency, t, 210, 340, long);
        return long * pick([1, 1.25]);
      });
    },
  };

  // ---- three that take a little more -------------------------------------------
  // The whale: a voice so low that its beats are nearly single, sliding, and never clean.
  // Made with an eighth of the numbers, which is plenty for something that low.
  function call() {
    const cycle = new Float32Array(1024); // one beat, with its overtones
    [1, 0.6, 0.45, 0.25, 0.16, 0.1].forEach((loud, i) => {
      const from = Math.random() * TAU;
      for (let j = 0; j < 1024; j++) cycle[j] += loud * Math.sin((TAU * j * (i + 1)) / 1024 + from);
    });
    const high = pick([80, 120]);
    // It rises a little, and then slides down for long. Sometimes the other way round.
    const slide = [0.75, 1, 0.92, 0.7, 0.5].map((v) => high * v * pick([0.92, 1.08]));
    if (Math.random() < 0.3) slide.reverse();
    let [turn, shake, rough] = [0, 0, 0];
    return shaped(pick([3.5, 6]), (t, part) => {
      const at = part * 3.999;
      const i = Math.floor(at);
      shake += either(0.011) - shake * 0.012;
      rough += either(0.085) - rough * 0.032;
      turn += (lerp(slide[i], slide[i + 1], at - i) * (1 + shake) * 8) / rate;
      const swell = Math.sin(Math.PI * part ** 0.75) ** 1.5;
      return cycle[Math.floor(turn * 1024) & 1023] * swell * (1 + clamp(rough, -0.7, 0.7));
    }, rate / 8);
  }

  // Ice: a few cracks right after each other, and what comes of them through the whole sheet,
  // where high sounds travel faster than low ones. So it arrives sliding down.
  function crack() {
    const cracks = several(pick([2, 6]), (i) => [
      i && pick([0.02, 0.4]), i ? pick([0.1, 0.5]) : 1,
      speck(pick([0.02, 0.06]), pitched([700, 1800]), 1.2),
    ]);
    let [turn, wobble] = [0, 0];
    const slide = shaped(pick([0.35, 0.6]), (t, part) => {
      wobble += either(0.12) - wobble * 0.01;
      turn += (TAU * (130 + 1500 / (1 + 9 * part) ** 1.5) * (1 + wobble)) / rate;
      return Math.sin(turn) * (1 - part) ** 2 * Math.min(1, part * 30);
    });
    return together([...cracks, [0.01, 0.35, slide], [0, 0.6, speck(0.3, 150, 1.3, 0.03)]]);
  }

  // The bell of a sheep is bent sheet metal. It has no clear pitch, and is over at once.
  const METAL = [
    [760, 0.09, 1], [1130, 0.075, 1], [1610, 0.05, 1], [2070, 0.04, 1], [2930, 0.025, 1],
  ];
  const uneven = (tones, much = 0.3) =>
    tones.map(([pitch, long, loud]) => [pitch, long, loud * pick([much, 1])]);
  const clonk = () => body(touches(0.3, [[0, 1]]), uneven(METAL));

  // ---- single sounds, on top of the place that plays -----------------------------
  // Each says how many seconds it lasts, without the echo.
  const WOOD = [
    [240, 0.012, 0.3], [410, 0.01, 0.5], [760, 0.007, 1],
    [1350, 0.004, 1.2], [2300, 0.0025, 1.4], [3900, 0.0015, 1.4],
  ];
  // Note n of a scale in which everything goes together, struck on something between glass and wood.
  const SCALE = [0, 2, 4, 7, 9];
  const tuned = (n) => 392 * 2 ** ((SCALE[((n % 5) + 5) % 5] + 12 * Math.floor(n / 5)) / 12);
  const struck = (pitch, long = 0.5) =>
    shaped(long * 2.6, (t, part) => {
      const ring = Math.exp(-t / long) * Math.sin(Math.PI * 2 * pitch * t);
      const edge = 0.35 * Math.exp(-t / (long * 0.22)) * Math.sin(Math.PI * 2 * pitch * 2.76 * t);
      const knock = 0.12 * Math.exp(-t / 0.006) * either(1);
      return (ring + edge + knock) * Math.min(1, t / 0.002) * Math.min(1, (1 - part) * 8) * 0.6;
    });
  const ONES = {
    // A glass marble rolls a few millimetres over wood.
    peek(k) {
      const long = pick([0.28, 0.42]);
      const pushes = new Float32Array(Math.ceil((long + 0.06) * rate));
      let push = 0;
      for (let i = 0; i < long * rate; i++) {
        const speed = Math.sin(Math.PI * (i / (long * rate)) ** 0.6) ** 1.5;
        // The grain of the wood goes by, faster and slower.
        if (Math.random() < (900 * speed + 60) / rate) push = either(speed);
        pushes[i] = push;
        push *= 0.9;
      }
      const settles = Math.floor(long * 0.97 * rate);
      for (let i = 0; i < 20; i++) pushes[settles + i] += 0.6 * Math.sin((Math.PI * i) / 20);
      const way = k.way(1, [k.filter("highpass", 180)], 0.1);
      k.once(body(pushes, uneven(WOOD, 0.6)), way, k.start, 1, either(0.3));
      return long;
    },

    // Air rushing past, for falling into a mote.
    fall: (k) => rush(k, 1.7, 0.78, 280, 2600),
    // And for coming back out: quickly there, and then it closes behind you.
    rise: (k) => rush(k, 1.2, 0.18, 260, 2200),

    // Two glass marbles touch, and touch again.
    found(k) {
      const gap = pick([0.085, 0.11]);
      const hits = [[0, 1], [gap, 0.45], [gap * 1.55, 0.2], [gap * 1.85, 0.09]];
      // Mostly the clack itself, and under it a ring that is not in tune with anything: every
      // time the glass is a little different.
      const clack = [[3100, 0.0009, 2.5], [5200, 0.0012, 3], [8300, 0.0008, 3]];
      const ring = [[2870, 0.045, 0.1], [4310, 0.08, 0.16], [5630, 0.05, 0.2], [7240, 0.025, 0.25]];
      const glass = [...clack, ...ring];
      for (const tone of glass) tone[0] *= pick([0.93, 1.07]);
      const way = k.way(1, [k.filter("lowpass", 8000)], 0.35);
      k.once(body(touches(0.6, hits, 0.00015), glass), way, k.start);
      return 0.5;
    },

    // A cat asleep: out for a little longer, in for a little shorter.
    purr(k) {
      const [low, high] = [[150, 230], [210, 320]].map((pitches) =>
        several(8, () => speck(pick([0.03, 0.045]), pick(pitches), 1.1, 0.25))
      );
      const parts = [];
      let at = 0.05;
      for (const [seconds, sounds, every, loud] of [
        [1.1, low, 0.041, 0.8], [0.75, high, 0.037, 1],
        [1.15, low, 0.042, 0.75], [0.7, high, 0.038, 0.8],
      ]) {
        for (let t = 0; t < seconds; t += every * pick([0.95, 1.05])) {
          const swell = Math.sin(Math.PI * clamp(t / seconds) ** 0.8) ** 0.7;
          parts.push([at + t, loud * swell * pick([0.75, 1]), any(sounds)]);
        }
        at += seconds + pick([0.05, 0.1]);
      }
      k.once(together(parts), k.way(1, [k.filter("lowpass", 900)], 0.05), k.start);
      return 4.5;
    },

    // An old floorboard: it sticks and slips, sticks and slips, quicker while it gives way.
    creak(k) {
      const long = pick([0.6, 0.95]);
      const [slow, quick] = [pick([18, 30]), pick([70, 120])];
      const hits = [];
      for (let t = 0; t < long; ) {
        const part = t / long;
        const hard = Math.sin(Math.PI * part ** 0.7) ** 0.8;
        hits.push([t, hard * pick([0.4, 1])]);
        t += pick([0.8, 1.2]) / lerp(slow, quick, Math.sin(Math.PI * part ** 1.3) ** 2);
      }
      hits.push([long + 0.05, 0.5]);
      const high = pick([0.85, 1.15]);
      const wood = [
        [290 * high, 0.012, 0.7], [520 * high, 0.014, 1], [870 * high, 0.01, 0.9],
        [1420 * high, 0.007, 0.6], [2250 * high, 0.004, 0.35],
      ];
      const board = body(touches(long + 0.2, hits, 0.0007), uneven(wood, 0.5));
      k.once(board, k.way(1, [k.filter("lowpass", 3200)], 0.5), k.start, 1, either(0.5));
      return long + 0.2;
    },

    // ---- for the puzzles
    // A round is solved: three notes up.
    round(k) {
      const notes = [0, 2, 4].map((n, i) => [i * 0.11, 0.7 + i * 0.15, struck(tuned(n + 3))]);
      k.once(together(notes), k.way(1, [k.filter("lowpass", 5000)], 0.5), k.start);
      return 0.9;
    },
    // One thing is right.
    good(k) {
      k.once(struck(tuned(5)), k.way(1, [k.filter("lowpass", 5000)], 0.4), k.start);
      return 0.12;
    },
    // This does not go: two soft low knocks. Nobody is told off.
    bad(k) {
      const knock = struck(tuned(-6), 0.12);
      k.once(together([[0, 1, knock], [0.11, 0.7, knock]]), k.way(1, [k.filter("lowpass", 700)], 0.15), k.start);
      return 0.25;
    },

    // The toy train: two little pipes at once, blown twice.
    whistle(k) {
      const high = pick([0.97, 1.03]);
      const blow = (long) =>
        shaped(long, (t, part) => {
          const breath = Math.min(1, part * 14) * Math.min(1, (1 - part) * 7);
          const pitch = high * (0.97 + 0.03 * Math.min(1, part * 9));
          const pipes = [880, 1108].map((f) => Math.sin(Math.PI * 2 * f * pitch * t) + 0.12 * Math.sin(Math.PI * 6 * f * pitch * t));
          return breath * (0.4 * (pipes[0] + pipes[1]) + either(0.12));
        });
      k.once(together([[0, 1, blow(0.16)], [0.24, 1, blow(0.42)]]), k.way(1, [k.filter("lowpass", 3000)], 0.35), k.start);
      return 0.7;
    },

    // A page is turned: it is lifted, slides over the others, and falls flat.
    paper(k) {
      const parts = [];
      const crinkles = several(24, () =>
        speck(pick([0.003, 0.014]), pitched([1600, 6000]), pick([0.7, 1.6]), 0.2)
      );
      for (let i = 0; i < 260; i++) {
        const at = Math.random();
        const much = Math.sin(Math.PI * at ** 0.8) ** 1.5 * (0.6 + 0.4 * Math.sin(at * 9));
        parts.push([at * 0.5, much * Math.random() ** 3, any(crinkles)]);
      }
      parts.push([0.52, 0.35, speck(0.07, 260, 0.9, 0.1)]);
      parts.push([0.52, 0.25, speck(0.05, 1500, 0.7, 0.1)]);
      k.once(together(parts), k.way(1, [k.filter("lowpass", 6500)], 0.15), k.start, 1, either(0.2));
      return 0.7;
    },

    // One cricket, for a few chirps.
    night(k) {
      const way = k.way(0, [k.filter("lowpass", 4500)], 1);
      const chirps = several(3, () => chirp(CRICKETS[0]));
      k.swell(way.loud, k.start, 0, 1, 6);
      several(9, (i) => k.once(any(chirps), way, k.start + 0.1 + i * 0.62, pick([0.85, 1]), -0.3));
      return 6;
    },
  };

  // Air that rushes past for `long` seconds. It is loudest after `top` of that, and opens from
  // `low` to `high` until then.
  function rush(k, long, top, low, high) {
    const [t, peak] = [k.start, k.start + long * top];
    const wind = k.filter("bandpass", low, 0.6);
    const air = k.way(0, [wind]);
    const wake = k.way(0, [k.filter("lowpass", 350), k.filter("highpass", 70)]);
    k.noise(air, t, t + long + 0.35);
    k.noise(wake, t, t + long + 0.35);
    for (const [{ loud }, much] of [[air, 1], [wake, 0.6]]) {
      loud.setValueAtTime(0, t);
      loud.linearRampToValueAtTime(0.02, t + 0.05);
      loud.exponentialRampToValueAtTime(much, peak);
      loud.setTargetAtTime(0, peak, (long * (1 - top)) / 4.2);
    }
    wind.frequency.setValueAtTime(low, t);
    wind.frequency.exponentialRampToValueAtTime(high, peak);
    wind.frequency.setTargetAtTime(low, peak, (long * (1 - top)) / 2);
    return long;
  }

  // ---- on, off, and from place to place ------------------------------------------
  let volume = 0;
  let wanted = null; // the id of where the visitor is
  let playing = null; // the id of what is heard
  let here = null; // the place that plays
  let leaving = []; // the ones before, while they fade
  let ones = []; // [name, sound]: the single sounds that are not over yet
  let clock = 0;
  let sleep = 0;

  function start() {
    ctx = new AudioContext({ latencyHint: "balanced" });
    rate = ctx.sampleRate;
    master = ctx.createGain();
    master.gain.value = 0;
    // Nobody hears what is below this, but speakers work hard for it.
    const floor = ctx.createBiquadFilter();
    floor.type = "highpass";
    floor.frequency.value = 40;
    master.connect(floor).connect(ctx.destination);
  }

  // From the place that plays to the wanted one. When yet another one is still fading, that
  // one has to hurry, so that there are never more than two.
  function change() {
    if (!volume || playing === wanted) return;
    for (const place of leaving) place.go(0.05);
    if (here) {
      here.go();
      leaving.push(here);
    }
    playing = wanted;
    here = wanted && open(PLACES[wanted], PLACE_LOUD[wanted]);
  }

  function tick() {
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    leaving = leaving.filter((place) => now < place.over || place.end());
    ones = ones.filter(([, sound]) => now < sound.over || sound.end());
    for (const place of leaving) place.plan(now);
    here?.plan(now);
  }

  function rest() {
    for (const place of [here, ...leaving, ...ones.map(([, sound]) => sound)]) place?.end();
    here = playing = null;
    leaving = [];
    ones = [];
    clearInterval(clock);
    ctx.suspend();
  }

  // Quiet while the page is in the background.
  document.addEventListener("visibilitychange", () => {
    if (!volume) return;
    if (document.hidden) ctx.suspend();
    else ctx.resume();
  });

  MOTES.sounds = {
    // To the place `id`, or to silence for null.
    play(id) {
      wanted = Object.hasOwn(PLACES, id) ? id : null;
      change();
    },
    // A single small sound. While the same one still sounds, nothing.
    one(name) {
      if (!volume || !Object.hasOwn(ONES, name)) return;
      if (ones.some(([same, sound]) => same === name && ctx.currentTime < sound.quiet)) return;
      ones.push([name, open(ONES[name], ONE_LOUD[name])]);
    },
    // Note n of the scale the puzzles sing in. 0 is a low one, 5 is the same one higher.
    sing(n) {
      if (!volume) return;
      ones.push(["sing", open((k) => (k.once(struck(tuned(n)), k.way(1, [k.filter("lowpass", 5000)], 0.45), k.start), 0.05), 0.24)]);
    },
    // From 0 to 1. At 0 everything stops, and the next time it begins afresh.
    volume(v) {
      if (!window.AudioContext) return;
      const was = volume;
      volume = clamp(v);
      if (!volume && !was) return;
      if (!ctx) start();
      const loud = LOUDEST * volume ** 2;
      master.gain.setTargetAtTime(loud, ctx.currentTime, volume && was ? 0.03 : 0.1);
      if (!volume) {
        sleep = setTimeout(rest, 600);
      } else if (!was) {
        clearTimeout(sleep);
        clearInterval(clock);
        clock = setInterval(tick, 300);
        ctx.resume();
        change();
      }
    },
  };
})();
