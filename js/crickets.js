// The crickets, made on the spot, so there are no recordings. js/sound.js turns them on
// and off, and says how loud they are.
//
// A cricket sings by drawing one wing over the other. Every beat of the wings is a very
// short whistle that gets a little lower, and a few of them quickly in a row are a chirp.
// Three crickets sing near you, each at its own pace, with rests in between. Below them is
// the faint shimmer of a whole field of crickets, too far away to tell apart.
(function () {
  // ---- things worth tuning -----------------------------------------------
  // pitch    how high it sings. F#, B and D, to fit the music, and far enough apart that
  //          two of them at once do not sound rough
  // chirps   the chirps it knows: how many beats of the wings, in groups
  // beat     seconds a beat lasts, and step until the next one
  // fall     how much lower it gets during a beat
  // first    how loud the first beat of a chirp is. The last one is 1
  // every    seconds from chirp to chirp, uneven how much that differs, and waits how often
  //          it takes a little longer
  // song     seconds it sings for, somewhere in between, and rest is quiet for
  // loud     how loud, side from -1 (left) to 1 (right), echo how much echo comes with it:
  //          the more, the further away it seems
  const CRICKETS = [
    // A snowy tree cricket, up in a bush: low, soft, and as steady as a clock. They chirp
    // faster when it is warmer. This is a mild night.
    {
      pitch: 2960, chirps: [[2, 3, 3], [2, 3, 3], [2, 3, 3]],
      beat: 0.018, step: 0.023, fall: 0.015, first: 0.5,
      every: 0.62, uneven: 0.012, waits: 0, song: [16, 32], rest: [5, 12],
      loud: 0.066, side: -0.5, echo: 0.7,
    },
    // Two field crickets, on the ground: higher, livelier and less even.
    {
      pitch: 3951, chirps: [[3], [4], [4]],
      beat: 0.019, step: 0.037, fall: 0.05, first: 0.35,
      every: 0.43, uneven: 0.09, waits: 0.06, song: [8, 20], rest: [6, 15],
      loud: 0.05, side: 0.6, echo: 1,
    },
    {
      pitch: 4699, chirps: [[3], [3], [4]],
      beat: 0.021, step: 0.04, fall: 0.05, first: 0.45,
      every: 0.52, uneven: 0.09, waits: 0.06, song: [8, 18], rest: [7, 18],
      loud: 0.018, side: -0.1, echo: 1.8,
    },
  ];
  const COME = 3; // seconds a cricket takes to get as loud as it will be
  const GO = 4; // and to get quiet again at the end of its song

  const FIELD = {
    crickets: 12,
    pitches: [2900, 3450, 4150], // roughly, there are three kinds
    every: [0.45, 0.9], // seconds from chirp to chirp, different for each of them
    loud: 0.0055,
    echo: 2,
    long: 11, // seconds that are made. They are played from another moment every time
    stay: [9, 16], // seconds until the next stretch of it takes over
    fade: 4, // seconds that takes
  };

  const pick = ([least, most]) => Sky.lerp(least, most, Math.random());

  // ---- one chirp ------------------------------------------------------------
  function chirp(rate, { pitch, beat, step, fall, first }, groups) {
    const starts = [];
    let at = 0;
    for (const beats of groups) {
      for (let i = 0; i < beats; i++, at += step) starts.push(at);
      at += step * 0.6;
    }
    const last = starts.length - 1;
    const long = Math.floor(beat * rate);
    const data = new Float32Array(Math.ceil(starts[last] * rate) + long);
    starts.forEach((start, k) => {
      const from = Math.floor(start * rate);
      const loud = Sky.lerp(first, 1, Math.min(1, (1.4 * k) / last)) * pick([0.88, 1]);
      const speed = (2 * Math.PI * pitch * pick([0.995, 1.005])) / rate;
      let turn = 0;
      for (let i = 0; i < long; i++) {
        const part = i / long;
        // It comes quickly and goes slowly, and is silent at both ends, so nothing clicks.
        const swell = Math.sin(Math.PI * part ** 0.7) ** 2;
        // The teeth on a wing are never perfectly even, or it would sound like a machine.
        const teeth = pick([0.96, 1.04]);
        turn += speed * (1 + fall * (0.5 - part)) * teeth;
        data[from + i] = loud * swell * (Math.sin(turn) + 0.04 * Math.sin(2 * turn));
      }
    });
    return data;
  }

  // How loud something is on the left and on the right, for a side from -1 to 1.
  const ears = (side) => [Math.cos, Math.sin].map((f) => f(((side + 1) * Math.PI) / 4));

  // `to` is { ctx, dry, wet }: straight to the speakers, and by way of the echo.
  function out({ ctx, dry, wet }, loud, echo) {
    const [g, send] = [ctx.createGain(), ctx.createGain()];
    g.gain.value = loud;
    send.gain.value = echo;
    g.connect(dry);
    g.connect(send).connect(wet);
    return g;
  }

  // ---- the ones near you ----------------------------------------------------
  function near(to, cricket, start) {
    const { ctx } = to;
    const g = out(to, 0, cricket.echo);
    const chirps = cricket.chirps.map((groups) => {
      const data = chirp(ctx.sampleRate, cricket, groups);
      const buffer = ctx.createBuffer(2, data.length, ctx.sampleRate);
      ears(cricket.side).forEach((much, ear) => {
        buffer.copyToChannel(data.map((v) => v * much), ear);
      });
      return buffer;
    });

    let next = start; // when the next chirp is
    let until = start; // when this song ends
    return (now, end) => {
      while (next < end) {
        if (next >= until) {
          until = next + pick(cricket.song);
          g.gain.setTargetAtTime(cricket.loud * pick([0.65, 1]), next, COME / 3);
          g.gain.setTargetAtTime(0, until - GO, GO / 4);
        }
        // After a long pause of the computer, skip what should have been sung already.
        if (next >= now) {
          const source = ctx.createBufferSource();
          source.buffer = chirps[Math.floor(Math.random() * chirps.length)];
          source.connect(g);
          source.start(next);
        }
        next += cricket.every * (1 + cricket.uneven * pick([-1, 1]));
        if (Math.random() < cricket.waits) next += cricket.every * 0.7;
        if (next >= until) next += pick(cricket.rest);
      }
    };
  }

  // ---- the ones far away ----------------------------------------------------
  // All of them together. The end runs into the beginning, so it can go round and round.
  function field(ctx) {
    const rate = ctx.sampleRate;
    const buffer = ctx.createBuffer(2, FIELD.long * rate, rate);
    const sound = [buffer.getChannelData(0), buffer.getChannelData(1)];
    for (let k = 0; k < FIELD.crickets; k++) {
      const pitch = FIELD.pitches[k % FIELD.pitches.length] * pick([0.96, 1.04]);
      const one = { pitch, beat: 0.022, step: 0.03, fall: 0.03, first: 0.6 };
      const data = chirp(rate, one, [Math.round(pick([4, 8]))]);
      const loud = pick([0.4, 1]);
      const much = ears(pick([-1, 1])).map((ear) => ear * loud);
      const count = Math.round(FIELD.long / pick(FIELD.every)); // a whole number fits
      const shift = Math.random();
      for (let n = 0; n < count; n++) {
        const from = Math.floor(((n + shift + pick([0, 0.1])) / count) * buffer.length);
        for (let i = 0; i < data.length; i++) {
          const at = (from + i) % buffer.length;
          sound[0][at] += much[0] * data[i];
          sound[1][at] += much[1] * data[i];
        }
      }
    }
    return buffer;
  }

  function far(to, start) {
    const { ctx } = to;
    const all = out(to, FIELD.loud, FIELD.echo);
    const buffer = field(ctx);
    let next = start; // when the next stretch begins
    return (now, end) => {
      while (next < end) {
        const over = next + pick(FIELD.stay);
        const loud = pick([0.6, 1]);
        if (over > now) {
          const g = ctx.createGain();
          g.gain.setValueAtTime(0, next);
          g.gain.linearRampToValueAtTime(loud, next + FIELD.fade);
          g.gain.setValueAtTime(loud, over);
          g.gain.linearRampToValueAtTime(0, over + FIELD.fade);
          g.connect(all);
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          source.connect(g);
          source.start(Math.max(now, next), Math.random() * FIELD.long);
          source.stop(over + FIELD.fade);
        }
        next = over;
      }
    };
  }

  // Call what this returns often, with the time on the clock of `ctx`. It plans `ahead`
  // seconds, and they sing on forever.
  Sky.cricketPlayer = (to) => {
    const start = to.ctx.currentTime + 0.1;
    const players = CRICKETS.map((cricket, i) => near(to, cricket, start + 1 + 5 * i));
    players.push(far(to, start));
    return (now, ahead = 1.5) => players.forEach((plan) => plan(now, now + ahead));
  };
})();
