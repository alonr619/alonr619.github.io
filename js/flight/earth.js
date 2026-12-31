// The Earth, as you come back to it at the end of the flight (js/flight/flight.js): first a
// pale blue dot, then its night side with the lights of the cities. It turns from Europe to the
// USA while you get closer, and you fall past California to the Bay, right above Berkeley.
// From there js/flight/telescope.js lands, and F.earth.over() lays this over the hills at first.
//
// You always come from the same side, away from the Sun, so all you see of the day is a thin
// crescent. The maps are in data/planet-maps.js, the closer ones in data/closer-maps.js, and
// F.BALL is in js/flight/globes.js.
(function () {
  const F = Sky.flight;
  if (!F.gl) return;
  const { RAD, unit, cross } = Sky;

  // ---- things worth tuning -----------------------------------------------
  // How far the Earth has yet to turn until you are above Berkeley, in degrees, for how high you
  // are: [log10 of that in radiuses of the Earth, degrees]. 0 is 6400 km up and -1 is 640 km.
  const SPIN = [
    [-0.55, 0], [-0.3, 3], [-0.1, 9], [0.1, 24], [0.3, 52], [0.45, 86], [0.6, 122], [0.8, 146],
    [1.6, 165],
  ];
  const ROLL = [-0.6, -1.8]; // between these heights west goes to the top, as in the landing
  const LAMPS = [0.12, 0.03]; // this many radiuses up, towns turn from a glow into lamps
  const DOT = [-6.5, -6.8]; // it lights up as a dot between these zooms
  // The Moon, in radiuses of the Earth from its middle: away from it towards you, to the
  // right and up. You just miss it.
  const MOON = [44, -8.5, 3];
  const MOON_SIZE = 0.2727;

  // ---- where everything is -----------------------------------------------
  // North is up on the screen, and below you the spot where the landing begins.
  const north = Sky.eclipticNorth;
  const right = unit(cross(F.WAY_OUT, north)).map((n) => -n);
  const up = cross(F.WAY_OUT, right);
  const HERE = [-122.239, 37.868]; // longitude and latitude of where you land
  const RADIUS = 6371000; // metres
  const SEA = 890; // how far below you the sea is there, by js/flight/hills.js
  const moonAt = F.WAY_OUT.map((n, i) => n * MOON[0] + right[i] * MOON[1] + up[i] * MOON[2]);
  const toSun = unit(F.EARTH_AT.map((n) => -n));
  const spinAt = F.curve(SPIN);

  // Longitude and latitude of so many metres to the east and north of there.
  const placeOf = (east, metres) => [
    HERE[0] + east / (111320 * Math.cos(HERE[1] * RAD)), HERE[1] + metres / 110990,
  ];
  const vec = ([lon, lat]) => [
    Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD),
    Math.sin(lat * RAD),
  ];

  // ---- the shader ----------------------------------------------------------
  let ball;
  const maps = {};
  const closer = window.CLOSER_MAPS;
  const NAMES = Object.keys(closer); // from wide to close

  F.prepare(function* () {
    ball = F.program(F.EVERYWHERE, `${F.BALL}
      uniform sampler2D uLand, uLights, uClouds, ${NAMES.join(", ")};
      uniform vec3 uHome; // where Berkeley is on the ball
      uniform float uMuch; // how much of it there is

      // Lights, hills and water, in that order. Lies the closer map over what there is so far?
      // Lights add up: more of them share a pixel from far away.
      void closer(inout vec3 seen, sampler2D map, vec4 box, vec2 place, float size, float more) {
        vec2 at = (place - box.xy) / box.zw;
        vec2 inside = min(at, 1.0 - at);
        float fine = smoothstep(0.0, 0.08, min(inside.x, inside.y));
        float detail = size * float(textureSize(map, 0).x) / (box.z * PI / 180.0);
        fine *= smoothstep(6.0, 2.5, detail);
        if (fine <= 0.0) return;
        float level = log2(max(detail, 1e-3));
        vec3 c = textureLod(map, vec2(at.x, 1.0 - at.y), level - 0.5).rgb;
        c.r *= 1.0 + more * max(level, 0.0);
        seen = mix(seen, c, fine);
      }

      // Up close a town is not a glow but single lamps. They sit in cells on the ground about
      // as big as a pixel, and as we get closer smaller cells take over from bigger ones.
      float hash(vec2 p) {
        p = fract(p * vec2(0.1031, 0.1030));
        p += dot(p, p.yx + 33.33);
        return fract((p.x + p.y) * p.x * 43.0);
      }
      vec3 lampsAt(vec2 place, float size, float light) {
        float level = log2(size * 180.0 / PI * 1.5);
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 2; i++) {
          float cell = exp2(floor(level) + float(i));
          vec2 at = floor((place - vec2(-123.0, 37.0)) * vec2(0.79, 1.0) / cell);
          float luck = hash(at + 7.0), kind = hash(at.yx + 91.0);
          vec3 ink = kind < 0.45 ? vec3(1.0, 0.66, 0.33) : kind < 0.8 ? vec3(1.0, 0.8, 0.52)
            : kind < 0.95 ? vec3(1.0, 0.93, 0.78) : vec3(0.8, 0.88, 1.0);
          float on = smoothstep(luck, luck + 0.25, light * 0.95 - 0.12);
          float much = i == 0 ? 1.0 - fract(level) : fract(level);
          sum += ink * on * (0.35 + 0.75 * hash(at + 55.0)) * much;
        }
        return sum;
      }

      void main() {
        vec3 d = ray();
        float pixel = grain(d);
        vec3 o = uGlobe * uEye, v = uGlobe * d, s = uGlobe * uSun;
        float mid = -dot(o, v);
        vec3 m = o + v * mid;
        float past = dot(m, m);
        vec3 air = vec3(0.32, 0.56, 1.0);
        float into = pow(max(dot(v, s), 0.0), 6.0);

        if (past < 1.0 && mid > 0.0) {
          float hit = mid - sqrt(1.0 - past);
          vec3 p = o + v * hit;
          float facing = max(dot(p, -v), 0.0);
          float size = hit * pixel / max(facing, 0.3);
          float high = dot(p, s);
          float day = smoothstep(-0.06, 0.3, high);
          float dark = smoothstep(0.06, -0.14, high);
          vec3 land = look(uLand, p, size).rgb;
          vec2 place = (onMap(p) - 0.5) * vec2(360.0, -180.0);
          float wide = log2(max(size * 326.0, 1.0));
          vec3 seen = vec3(look(uLights, p, size).r * (1.0 + 0.55 * wide), 0.5,
            smoothstep(0.02, 0.1, land.b - land.r));
          ${NAMES.map((name, i) => `
          closer(seen, ${name}, vec4(${closer[name].box.map((n) => n.toFixed(3))}), place, size,
            ${i ? "0.4" : "0.5"});`).join("")}
          float cloud = smoothstep(0.08, 0.95, look(uClouds, p, max(size * 1.5, 0.008)).r);
          cloud *= smoothstep(0.97, 0.88, dot(p, uHome)); // a clear night in California
          // By day.
          vec3 c = mix(land * 0.9, vec3(0.95), cloud * 0.9) * day;
          c *= mix(vec3(1.0, 0.6, 0.4), vec3(1.0), smoothstep(-0.02, 0.35, high));
          // At night, under a full Moon.
          float ground = dot(land, vec3(0.4, 0.45, 0.15));
          vec3 night = vec3(0.105, 0.125, 0.19) * (0.4 + 1.5 * ground) * (0.35 + 1.3 * seen.g);
          night = mix(night, vec3(0.012, 0.028, 0.075), seen.b);
          night = mix(night, vec3(0.2, 0.25, 0.39), cloud * 0.6);
          night *= 0.45 + 0.55 * facing;
          float light = seen.r;
          vec3 lamp = mix(vec3(1.0, 0.6, 0.22), vec3(1.0, 0.92, 0.7), smoothstep(0.25, 0.9, light));
          vec3 towns = lamp * smoothstep(0.06, 0.75, light) * 1.15;
          float near = smoothstep(${LAMPS[0]}, ${LAMPS[1]}, hit);
          if (near > 0.0) towns = mix(towns, lampsAt(place, size, light) + towns * 0.16, near);
          night += towns * (1.0 - 0.7 * cloud) * facing;
          c += night * dark;
          // The air, blue along the edge.
          float haze = pow(1.0 - facing, 3.0);
          c += air * haze * (0.1 + smoothstep(-0.35, 0.3, high) * (0.5 + 1.6 * into));
          color = vec4(c, 1.0) * uMuch;
          return;
        }
        color = vec4(0.0);
        if (mid < 0.0) return;
        float thick = max(0.013, mid * pixel * 0.6);
        float lit = smoothstep(-0.55, 0.25, dot(m, s) / sqrt(past));
        color.rgb = air * exp((1.0 - sqrt(past)) / thick) * (0.12 + lit * (0.6 + 2.6 * into)) * uMuch;
      }`);
    yield;
    for (const name of ["land", "lights", "clouds"]) {
      maps[name] = yield* F.openMap(window.PLANET_MAPS[name], { repeat: true, mips: true });
      yield;
    }
    for (const name of NAMES) {
      maps[name] = yield* F.openMap(closer[name].image, { mips: true });
      yield;
    }
  });

  // ---- drawing it ------------------------------------------------------------
  // `place` is what you are above, `high` how high in radiuses, and `over` and `toNorth` are the
  // ways up and north there, along the axes of the stars.
  function draw(place, high, over, toNorth, sun, much = 1) {
    const [s, c] = [Math.sin(place[1] * RAD), Math.cos(place[1] * RAD)];
    const pole = over.map((n, i) => n * s + toNorth[i] * c);
    ball.use({
      uEye: over.map((n) => n * (1 + high)), uSun: sun, uHome: vec(HERE), uMuch: much,
      uGlobe: F.axes(pole, over, place[0]),
      uLand: maps.land, uLights: maps.lights, uClouds: maps.clouds,
      ...Object.fromEntries(NAMES.map((name) => [name, maps[name]])),
    });
    F.screen();
  }

  F.earth = {
    // For the landing: the same Earth from [east, north, up] metres from where you will sit.
    over(eye, much) {
      if (much <= 0) return;
      const { R } = F.home(); // north, east and up, there
      const above = R.slice(6);
      F.over();
      draw(placeOf(eye[0], eye[1]), (eye[2] + SEA) / RADIUS, above, R.slice(0, 3),
        above.map((n) => -n), much);
    },
  };

  F.parts.earth = {
    draw(p) {
      if (!p.homing || p.zoom > DOT[0]) return;
      const high = p.far / F.EARTH;
      const eye = F.WAY_OUT.map((n) => n * (1 + high));

      const past = eye.map((n, i) => (n - moonAt[i]) / MOON_SIZE);
      const moon = { name: "moon", north, over: F.WAY_OUT, face: 180 };
      if (high < 400) F.globes.draw(moon, past, toSun, 0);

      if (Sky.view.scale / high < 1.1) {
        F.globes.dot(eye, [0.5, 0.72, 1], F.part(p.zoom, DOT[0], DOT[1]), 0.35);
        return;
      }
      if (F.onlyBall(eye, 1.09)) {
        const { east, north: metres, heading } = F.landing();
        const how = Math.log10(high);
        const [lon, lat] = placeOf(east, metres);
        const west = ((heading + 180) % 360) - 180; // the short way round
        const roll = west * RAD * F.part(-how, -ROLL[0], -ROLL[1]);
        const toNorth = up.map((n, i) => n * Math.cos(roll) - right[i] * Math.sin(roll));
        draw([lon + spinAt(how), lat], high, F.WAY_OUT, toNorth, toSun);
      }
      F.everywhere();
    },
  };
})();
