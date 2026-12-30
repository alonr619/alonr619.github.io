// The Earth, as you come back to it at the end of the flight (js/flight/flight.js): first a
// pale blue dot, then its night side with the lights of the cities, and at last California,
// with Berkeley right below you.
//
// You always come from the same side, away from the Sun, so all you see of the day is a thin
// crescent. The maps are in data/planet-maps.js, and F.BALL is in js/flight/globes.js.
(function () {
  const F = Sky.flight;
  if (!F.gl) return;
  const { RAD, unit, cross, dot, lerp } = Sky;

  // ---- things worth tuning -----------------------------------------------
  const HOME = [-122.24, 37.87]; // longitude and latitude of Berkeley
  const SPIN = 34; // how many degrees it turns under you while you come closer
  const LANDED = [-9.3, 0.12]; // at this zoom you are this high up, in radiuses of the Earth
  const DOT = [-4.4, -5.6]; // it lights up as a dot between these zooms
  // The Moon, in radiuses of the Earth from its middle: away from it towards you, to the
  // right and up. You just miss it.
  const MOON = [44, -8.5, 3];
  const MOON_SIZE = 0.2727;

  // ---- where everything is -----------------------------------------------
  // North is up on the screen, and Berkeley under the way you come from.
  const north = Sky.eclipticNorth;
  const right = unit(cross(F.WAY_OUT, north)).map((n) => -n);
  const up = cross(F.WAY_OUT, right);
  const [c, s] = [Math.cos(HOME[1] * RAD), Math.sin(HOME[1] * RAD)];
  const home = [Math.cos(HOME[0] * RAD) * c, Math.sin(HOME[0] * RAD) * c, s];
  const pole = F.WAY_OUT.map((n, i) => n * s + up[i] * c);
  const moonAt = F.WAY_OUT.map((n, i) => n * MOON[0] + right[i] * MOON[1] + up[i] * MOON[2]);
  const toSun = unit(F.EARTH_AT.map((n) => -n));

  // How high above the ground you are, in radiuses. Far away that is just the distance, and
  // at the end you go down faster than the zoom says.
  function height(far) {
    const zoom = Math.log10(far);
    const [low, high] = LANDED;
    const k = lerp((high * F.EARTH) / 10 ** low, 1, F.part(zoom, low, low + 1.5));
    return (far / F.EARTH) * k;
  }

  // ---- the shader ----------------------------------------------------------
  let ball;
  const maps = {};
  const BOX = [-126, 31, 13, 12]; // the map of California: west, south, wide and high

  F.prepare(function* () {
    ball = F.program(F.EVERYWHERE, `${F.BALL}
      uniform sampler2D uLand, uLights, uClose, uClouds;
      uniform vec3 uHome; // where Berkeley is on the ball

      // The lights of cities. Close to California there is a finer map.
      float lightsAt(vec3 p, float size) {
        float wide = log2(max(size * 326.0, 1.0)); // more of them share a pixel far away
        float light = look(uLights, p, size).r * (1.0 + 0.55 * wide);
        vec2 place = (onMap(p) - 0.5) * vec2(360.0, -180.0);
        vec2 box = (place - vec2(${BOX[0]}, ${BOX[1]})) / vec2(${BOX[2]}, ${BOX[3]});
        vec2 inside = min(box, 1.0 - box);
        float fine = smoothstep(0.0, 0.06, min(inside.x, inside.y));
        if (fine > 0.0) {
          float detail = size * ${(650 / (13 * RAD)).toFixed(1)};
          float level = log2(max(detail, 1e-3));
          float close = textureLod(uClose, vec2(box.x, 1.0 - box.y), level - 0.5).r;
          light = mix(light, close * (1.0 + 0.4 * max(level, 0.0)), fine);
        }
        return light;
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
          float cloud = smoothstep(0.08, 0.95, look(uClouds, p, max(size * 1.5, 0.008)).r);
          cloud *= smoothstep(0.97, 0.88, dot(p, uHome)); // a clear night in California
          // By day.
          vec3 c = mix(land * 0.9, vec3(0.95), cloud * 0.9) * day;
          c *= mix(vec3(1.0, 0.6, 0.4), vec3(1.0), smoothstep(-0.02, 0.35, high));
          // At night, under a full Moon.
          float ground = dot(land, vec3(0.4, 0.45, 0.15));
          float sea = smoothstep(0.02, 0.1, land.b - land.r);
          vec3 night = vec3(0.105, 0.125, 0.19) * (0.4 + 1.5 * ground);
          night = mix(night, vec3(0.012, 0.028, 0.075), sea);
          night = mix(night, vec3(0.2, 0.25, 0.39), cloud * 0.6);
          night *= 0.45 + 0.55 * facing;
          float light = lightsAt(p, size);
          vec3 lamp = mix(vec3(1.0, 0.6, 0.22), vec3(1.0, 0.92, 0.7), smoothstep(0.25, 0.9, light));
          night += lamp * smoothstep(0.06, 0.75, light) * 1.15 * (1.0 - 0.7 * cloud) * facing;
          c += night * dark;
          // The air, blue along the edge.
          float haze = pow(1.0 - facing, 3.0);
          c += air * haze * (0.1 + smoothstep(-0.35, 0.3, high) * (0.5 + 1.6 * into));
          color = vec4(c, 1.0);
          return;
        }
        color = vec4(0.0);
        if (mid < 0.0) return;
        float thick = max(0.013, mid * pixel * 0.6);
        float lit = smoothstep(-0.55, 0.25, dot(m, s) / sqrt(past));
        color.rgb = air * exp((1.0 - sqrt(past)) / thick) * (0.12 + lit * (0.6 + 2.6 * into));
      }`);
    yield;
    for (const name of ["land", "lights", "clouds"]) {
      maps[name] = yield* F.openMap(window.PLANET_MAPS[name], { repeat: true, mips: true });
      yield;
    }
    maps.california = yield* F.openMap(window.PLANET_MAPS.california, { mips: true });
  });

  // ---- drawing it ------------------------------------------------------------
  F.parts.earth = {
    draw(p) {
      if (!p.homing || p.zoom > DOT[0]) return;
      const high = height(p.far);
      const eye = F.WAY_OUT.map((n) => n * (1 + high));

      const past = eye.map((n, i) => (n - moonAt[i]) / MOON_SIZE);
      const moon = { name: "moon", north, over: F.WAY_OUT, face: 180 };
      if (high < 400) F.globes.draw(moon, past, toSun, 0);

      if (Sky.view.scale / high < 1.1) {
        F.globes.dot(eye, [0.5, 0.72, 1], F.part(p.zoom, DOT[0], DOT[1]), 0.35);
        return;
      }
      if (F.onlyBall(eye, 1.09)) {
        const spin = SPIN * F.part(Math.log10(high), Math.log10(LANDED[1]), 2.2);
        ball.use({
          uEye: eye, uSun: toSun, uHome: home, uGlobe: F.axes(pole, F.WAY_OUT, HOME[0] + spin),
          uLand: maps.land, uLights: maps.lights, uClouds: maps.clouds, uClose: maps.california,
        });
        F.screen();
      }
      F.everywhere();
    },
  };
})();
