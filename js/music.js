// Plays the piece in content/music.js on a few soft instruments: chords that swell and
// fade, a bell for the melody, a flute, a harp, and faint stars. js/sound.js turns it on
// and off.
(function () {
  const MUSIC = window.MUSIC;
  if (!MUSIC) return;

  // ---- things worth tuning -----------------------------------------------
  // How loud each instrument is, and how much of it goes to the echo of the field.
  const CHORD = { loud: 0.022, echo: 0.5 };
  const BASS = { loud: 0.057, echo: 0.1 };
  const BELL = { loud: 0.1, echo: 0.7 };
  const FLUTE = { loud: 0.018, echo: 0.8 };
  const HARP = { loud: 0.043, echo: 0.7 };
  const STAR = { loud: 0.025, echo: 1 };
  const OFF = 0.0018; // how far a note is out of tune with itself, which makes it shimmer
  const SWELL = 2.6; // seconds a chord takes to come in
  const FADE = 4; // and to go, while the next one comes in
  const RING = 5; // seconds the bell rings
  const AGAIN = { beats: 1.5, loud: 0.3 }; // the bell comes back once more, and once more
  const STARS = 0.4; // how likely a star is in each bar
  const LOOSE = 0.025; // most seconds a note is late, as if somebody is playing it
  const AHEAD = 1.5; // seconds everything is planned ahead

  // What each instrument is made of: how loud the tone is, the one twice as high, three
  // times, and so on. Small speakers play no low notes, so the bass needs the higher ones.
  const TONES = {
    chord: [1, 0.3, 0.16, 0.05, 0.05],
    bass: [1, 0.5, 0.3, 0.14, 0.06],
    bell: [1, 0, 0.05],
    ping: [0, 1, 0, 0.3],
    flute: [1, 0.12, 0.1, 0, 0.03],
    harp: [1, 0.3, 0.12, 0.06, 0.03],
  };

  // ---- reading the notes --------------------------------------------------
  const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const wrong = (what) => {
    Sky.problems.push(`music: ${what}`);
    console.warn(`[sky] music: ${what}`);
  };
  function pitch(name) {
    const found = /^([A-G])([#b]?)(\d)$/.exec(name);
    if (!found) return wrong(`"${name}" is not a note`), null;
    const [, letter, sign, octave] = found;
    const half = STEPS[letter] + (sign === "#" ? 1 : sign === "b" ? -1 : 0) + 12 * (octave - 4);
    return 440 * 2 ** ((half - 9) / 12);
  }
  const words = (text = "") => text.split(/\s+/).filter(Boolean);

  const beat = 60 / MUSIC.beatsPerMinute; // seconds
  const bar = beat * MUSIC.beatsPerBar;
  const chords = Object.fromEntries(
    Object.entries(MUSIC.chords).map(([name, notes]) => [
      name,
      words(notes).map(pitch).filter(Boolean),
    ])
  );

  // The whole piece as a list of { at, play, notes, long }, in seconds from its start.
  const piece = [];
  let length = 0;

  function readChords(names, harp, stars) {
    let held = null;
    names.forEach((name, i) => {
      const notes = chords[name];
      if (!notes) return wrong(`no chord called "${name}"`);
      const at = length + i * bar;
      if (name === names[i - 1]) held.long += bar;
      else piece.push((held = { at, play: "chord", notes, long: bar }));

      const upper = notes.slice(1);
      const high = [...upper, ...upper.map((note) => 2 * note)];
      if (stars) piece.push({ at, play: "star", notes: upper.map((n) => 4 * n), long: bar });
      harp.forEach((token, k) => {
        const note = high[token - 1];
        const long = bar / harp.length;
        if (note) piece.push({ at: at + k * long, play: "harp", notes: [note], long });
      });
    });
  }

  function readMelody(bars, flute) {
    let held = [];
    bars.forEach((tokens, i) => {
      const long = bar / tokens.length;
      tokens.forEach((token, k) => {
        if (token === "-") return held.forEach((e) => (e.long += long));
        held = [];
        const note = token !== "." && pitch(token);
        if (!note) return;
        const at = length + i * bar + k * long;
        held = (flute ? ["bell", "flute"] : ["bell"]).map((play) => {
          return { at, play, notes: [note], long };
        });
        piece.push(...held);
      });
    });
  }

  for (const name of MUSIC.order) {
    const part = MUSIC.parts[name];
    if (!part) {
      wrong(`no part called "${name}"`);
      continue;
    }
    const names = words(part.chords);
    const bars = part.melody.split("|").map(words);
    if (bars.length !== names.length) {
      wrong(`"${name}" has ${names.length} chords, but ${bars.length} bars of melody`);
    }
    readChords(names, words(part.harp), part.stars);
    readMelody(bars, part.flute);
    length += names.length * bar;
  }
  piece.sort((a, b) => a.at - b.at);

  // ---- the instruments ----------------------------------------------------
  // `to` is where they play: { ctx, dry, wet, again, waves }. dry goes straight to the
  // speakers, wet by way of the echo of the field, and again is the bell coming back.
  const volume = MUSIC.volume || {};
  const loud = (name) => (volume[name] === undefined ? 1 : volume[name]);
  const between = (least, most) => least + (most - least) * Math.random();

  function out({ ctx, dry, wet }, amount, echo, side = 0) {
    const g = ctx.createGain();
    const pan = ctx.createStereoPanner();
    const send = ctx.createGain();
    g.gain.value = amount;
    pan.pan.value = side;
    send.gain.value = echo;
    g.connect(pan).connect(dry);
    pan.connect(send).connect(wet);
    return g;
  }

  // One tone, from `at` to `end`, that gets as loud as `loudness` says.
  function tone({ ctx, waves }, wave, frequency, at, end, loudness) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.setPeriodicWave(waves[wave]);
    o.frequency.value = frequency;
    g.gain.value = 0;
    loudness(g.gain);
    o.start(at);
    o.stop(end);
    return o.connect(g);
  }

  // It comes in slowly, and starts to go when it has lasted `long` seconds.
  const swell = (at, most, up, long, down) => (gain) => {
    gain.setTargetAtTime(most, at, up / 3);
    gain.setTargetAtTime(0, at + Math.max(up, long), down / 6);
  };
  // It is there at once, and dies down.
  const strike = (at, most, ring) => (gain) => {
    gain.setValueAtTime(0, at);
    gain.linearRampToValueAtTime(most, at + 0.015);
    gain.setTargetAtTime(0, at + 0.015, ring / 7);
  };

  const INSTRUMENTS = {
    // Every note is played twice, a tiny bit out of tune with itself: once on the left and
    // once on the right.
    chord(to, at, [low, ...notes], long) {
      const end = at + Math.max(SWELL, long) + FADE;
      const sides = to.ctx.createChannelMerger(2);
      const soft = to.ctx.createBiquadFilter();
      soft.type = "lowpass";
      soft.frequency.automationRate = "k-rate"; // often enough, and much less work
      soft.Q.value = 0.3;
      soft.frequency.setValueAtTime(500, at);
      soft.frequency.linearRampToValueAtTime(1400, at + long * 0.6);
      soft.frequency.linearRampToValueAtTime(500, end);
      sides.connect(soft).connect(out(to, loud("chords"), CHORD.echo));
      notes.forEach((note, i) => {
        const wait = i * 0.18; // from the lowest note to the highest
        const shape = swell(at + wait, CHORD.loud, SWELL, long - wait, FADE);
        const off = i % 2 ? OFF : -OFF;
        tone(to, "chord", note * (1 - off), at, end, shape).connect(sides, 0, 0);
        tone(to, "chord", note * (1 + off), at, end, shape).connect(sides, 0, 1);
      });
      const shape = swell(at, BASS.loud, SWELL * 0.6, long, FADE);
      tone(to, "bass", low, at, end, shape).connect(out(to, loud("chords"), BASS.echo));
    },

    bell(to, at, [note], long) {
      const target = out(to, loud("melody"), BELL.echo, (note - 700) / 2000);
      const ring = RING * Sky.clamp(long / 2, 0.6, 1.3);
      // Short notes lead up to a long one, so they are softer. So are high ones.
      const touch = Sky.clamp(long / 2, 0.7, 1) * Math.sqrt(600 / note);
      const most = BELL.loud * touch * between(0.9, 1.1);
      const ping = ring * 0.4;
      target.connect(to.again);
      tone(to, "bell", note, at, at + ring, strike(at, most, ring)).connect(target);
      tone(to, "ping", note, at, at + ping, strike(at, most * 0.2, ping)).connect(target);
    },

    flute(to, at, [note], long) {
      const target = out(to, loud("flute"), FLUTE.echo, 0.15);
      const shape = swell(at, FLUTE.loud, 0.4, long - 0.1, 1);
      for (const off of [-OFF, OFF]) {
        tone(to, "flute", note * (1 + off), at, at + long + 1, shape).connect(target);
      }
    },

    harp(to, at, [note]) {
      const target = out(to, loud("harp"), HARP.echo, between(-0.4, 0.4));
      const shape = strike(at, HARP.loud * between(0.6, 1.1), 2);
      tone(to, "harp", note, at, at + 2, shape).connect(target);
    },

    star(to, at, notes, long) {
      if (Math.random() > STARS) return;
      const note = notes[Math.floor(Math.random() * notes.length)];
      const from = at + long * Math.random();
      const target = out(to, loud("stars"), STAR.echo, between(-0.8, 0.8));
      const shape = strike(from, STAR.loud * between(0.5, 1), 3);
      tone(to, "bell", note, from, from + 3, shape).connect(target);
    },
  };

  // ---- playing it ----------------------------------------------------------
  // Everything that goes in here is heard again and again, more softly every time.
  function again({ ctx, dry, wet }) {
    const wait = ctx.createDelay(4);
    const dull = ctx.createBiquadFilter();
    const less = ctx.createGain();
    wait.delayTime.value = AGAIN.beats * beat;
    dull.type = "lowpass";
    dull.frequency.value = 1800;
    less.gain.value = AGAIN.loud;
    wait.connect(dull).connect(less).connect(wait);
    less.connect(dry);
    less.connect(wet);
    return wait;
  }

  // `room` is { ctx, dry, wet }. Call what it returns often, with the time on the clock of
  // `ctx`. It starts right away, and goes on forever.
  Sky.musicPlayer = (room) => {
    if (!piece.length) return () => {};
    const { ctx } = room;
    const waves = {};
    for (const [name, tones] of Object.entries(TONES)) {
      waves[name] = ctx.createPeriodicWave([0, ...tones.map(() => 0)], [0, ...tones]);
    }
    const to = { ...room, waves, again: again(room) };
    const start = ctx.currentTime + 0.1;
    let next = 0; // how many notes have been planned
    return (now, ahead = AHEAD) => {
      for (;;) {
        const { at, play, notes, long } = piece[next % piece.length];
        const when = start + Math.floor(next / piece.length) * length + at;
        if (when > now + ahead) return;
        next++;
        // After a long pause of the computer, skip what should have been played already.
        if (when < now - 1) continue;
        const late = play === "chord" ? 0 : Math.random() * LOOSE;
        INSTRUMENTS[play](to, Math.max(now, when + late), notes, long);
      }
    };
  };
  Sky.musicLength = length;
})();
