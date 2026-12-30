// Draws the Moon, the planets and the Sun for the flight (js/flight/planets.js).
//
//   F.globes.make()          gets everything ready. Use it as `yield* F.globes.make()`
//   F.globes.draw(stop, eye, sun, spin)
//                            one globe. `eye` is where the camera is from its middle, in its
//                            radiuses. Returns how much of the Sun it leaves free, 0 to 1
//   F.globes.sun(...), F.globes.glare(...)
//                            the Sun itself, for behind the planets, and its rays in front
//
// Every globe is a real ball: for each pixel the shader works out where the line of sight
// meets it, looks that spot up on a map (data/planet-maps.js) and lights it from the Sun.
// The kinds of ground and cloud are in SURFACES.
(function () {
  const F = Sky.flight;
  if (!F.gl) return;
  const { gl } = F;
  const { RAD, view, dot, unit, cross, clamp } = Sky;

  // ---- things worth tuning -----------------------------------------------
  // Saturn's rings: [where one starts, how much it hides (0 to 1), how bright, how uneven].
  // Distances are from Saturn's middle, in its radiuses, from Cassini's measurements.
  const RINGS = [
    [1.11, 0.02, 0.3, 0.3], [1.239, 0.14, 0.42, 0.5], [1.29, 0.0, 0, 0], [1.296, 0.2, 0.46, 0.5],
    [1.42, 0.26, 0.5, 0.4], [1.449, 0.03, 0.4, 0], [1.456, 0.27, 0.52, 0.4],
    [1.527, 0.8, 0.8, 0.16], [1.6, 0.9, 0.86, 0.18], [1.66, 0.96, 0.95, 0.14],
    [1.76, 0.98, 1.02, 0.1], [1.9, 0.96, 0.96, 0.12], [1.951, 0.0, 0, 0],
    [1.96, 0.1, 0.42, 0.6], [2.018, 0.24, 0.5, 0.4], [2.027, 0.82, 0.8, 0.08],
    [2.07, 0.66, 0.72, 0.08], [2.12, 0.62, 0.72, 0.05], [2.2115, 0.0, 0, 0],
    [2.2225, 0.66, 0.74, 0.05], [2.269, 0.0, 0, 0], [2.322, 0.07, 0.6, 0.4], [2.331, 0, 0, 0],
  ];
  const [INNER, OUTER] = [1, 2.6]; // what the picture of them covers
  const DETAIL = 2048; // pixels in it
  // Those of Uranus are only threads. [where, how bright].
  const THREADS = [
    [1.64, 0.16], [1.75, 0.24], [1.786, 0.22], [1.863, 0.2], [1.9, 0.24], [2.004, 0.62],
  ];

  // How each one looks. `ground` is GLSL that gives the colour in full light at p, a spot on
  // the ball. `air` is the colour of its edge and `thick` how far that reaches, in radiuses.
  // `soft` is how gradually day turns to night, `edge` how much darker the rim of the disc is.
  const PLAIN = "vec3 ground(vec3 p, float size) { return map(p, size).rgb; }";
  const SURFACES = {
    moon: {
      ground: `vec3 ground(vec3 p, float size) {
        return mix(vec3(0.24, 0.25, 0.32), vec3(0.93, 0.93, 0.97), map(p, size).r);
      }`,
      rough: 1.1, soft: 0.2, edge: 0, night: [0.03, 0.036, 0.06],
    },
    io: { ground: PLAIN, rough: 0.4, soft: 0.25, edge: 0.1, map: "io" },
    mars: {
      ground: "vec3 ground(vec3 p, float size) { return map(p, size).rgb * 1.2; }",
      rough: 0.5, soft: 0.28, edge: 0.15, map: "mars",
      air: [0.62, 0.42, 0.34], thick: 0.012,
    },
    jupiter: {
      ground: PLAIN, soft: 0.5, edge: 0.32, map: "jupiter", flat: 0.935,
      air: [0.5, 0.38, 0.27], thick: 0.008, dusk: [1, 0.62, 0.38],
    },
    saturn: {
      ground: PLAIN, soft: 0.5, edge: 0.32, map: "saturn", flat: 0.902, reach: 2.34,
      air: [0.55, 0.45, 0.3], thick: 0.01, dusk: [1, 0.66, 0.42], rings: "saturn",
    },
    pluto: {
      ground: "vec3 ground(vec3 p, float size) { return map(p, size).rgb * 0.84; }",
      rough: 0.35, soft: 0.25, edge: 0.08, map: "pluto",
      air: [0.24, 0.4, 0.85], thick: 0.014,
    },
    uranus: {
      ground: PLAIN, soft: 0.6, edge: 0.4, map: "uranus", flat: 0.977, reach: 2.03,
      air: [0.42, 0.72, 0.78], thick: 0.012, dusk: [0.5, 0.8, 1], rings: "uranus",
    },
    neptune: {
      ground: PLAIN, soft: 0.55, edge: 0.35, map: "neptune", flat: 0.983,
      air: [0.3, 0.52, 1], thick: 0.014, dusk: [0.55, 0.65, 1],
    },
  };
  // What each looks like from so far away that it is a dot.
  const DOTS = {
    moon: [0.8, 0.82, 0.9], mars: [1, 0.55, 0.32], jupiter: [1, 0.86, 0.68], io: [1, 0.85, 0.5],
    saturn: [1, 0.85, 0.6], uranus: [0.6, 0.92, 0.95], neptune: [0.45, 0.62, 1],
    pluto: [0.95, 0.85, 0.75],
  };

  // ---- the shader ----------------------------------------------------------
  const vec = (v) => `vec3(${v.map((n) => n.toFixed(4)).join()})`;
  const num = (n) => n.toFixed(4);

  // For js/flight/earth.js too.
  F.BALL = `
    uniform vec3 uEye;    // the camera from the middle of the ball, in its radiuses
    uniform vec3 uSun;    // the way to the Sun
    uniform mat3 uGlobe;  // turns the sky's axes to the ball's: longitude 0, 90 and north
    uniform float uFlat;  // how much shorter it is from pole to pole
    uniform sampler2D uMap;
    out vec4 color;
    const float PI = 3.14159265;

    // How wide a pixel is, as an angle.
    float grain(vec3 d) { return (1.0 + (uTurn * d).z) / (2.0 * uLens.x); }

    // Where a spot on the ball is on a flat map.
    vec2 onMap(vec3 p) {
      return vec2(atan(p.y, p.x) / (2.0 * PI) + 0.5, acos(clamp(p.z, -1.0, 1.0)) / PI);
    }
    // "size" is how big a pixel is there, in radiuses, to pick a map with the right detail.
    vec4 look(sampler2D from, vec3 p, float size) {
      float detail = size * float(textureSize(from, 0).x) / (2.0 * PI);
      return textureLod(from, onMap(p), log2(max(detail, 1e-3)) - 0.35);
    }
    vec4 map(vec3 p, float size) { return look(uMap, p, size); }
  `;

  const saturnRings = `
    uniform sampler2D uRings;
    vec4 ringAt(float r, float wide) {
      float detail = wide * ${num(DETAIL / (OUTER - INNER))};
      return textureLod(uRings, vec2((r - ${num(INNER)}) / ${num(OUTER - INNER)}, 0.5),
        max(log2(max(detail, 1e-3)), 0.0));
    }
    // They let less through the more you look along them.
    float cover(float a, float slant) {
      return 1.0 - pow(1.0 - min(a, 0.995), clamp(0.5 / abs(slant), 1.0, 7.0));
    }
    float shadeOf(vec3 p, vec3 s, float size) {
      float t = -p.z / s.z;
      if (t <= 0.0) return 1.0;
      return 1.0 - 0.94 * cover(ringAt(length(p.xy + s.xy * t), size).a, s.z);
    }
    vec4 ring(float r, float wide, vec3 o, vec3 v, vec3 s) {
      vec4 c = ringAt(r, wide);
      if (c.a < 0.002) return vec4(0.0);
      float a = cover(c.a, v.z);
      vec3 full = c.rgb / c.a * a;
      float into = pow(max(dot(v, s), 0.0), 5.0); // looking towards the Sun
      if (o.z * s.z > 0.0) return vec4(full * (0.92 + 0.5 * into), a);
      // From the dark side only the thin ones glow.
      return vec4(full * (0.06 + (1.0 - c.a) * (1.0 + 3.2 * into)), a);
    }`;
  const uranusRings = `
    const vec2 THREADS[${THREADS.length}] = vec2[](
      ${THREADS.map((t) => `vec2(${t.map(num)})`).join()});
    float shadeOf(vec3 p, vec3 s, float size) { return 1.0; }
    vec4 ring(float r, float wide, vec3 o, vec3 v, vec3 s) {
      float light = 0.0;
      for (int i = 0; i < THREADS.length(); i++) {
        light += THREADS[i].y * clamp(1.15 - abs(r - THREADS[i].x) / wide, 0.0, 1.0);
      }
      light = min(light, 0.6) * (o.z * s.z > 0.0 ? 1.0 : 0.6);
      return vec4(vec3(0.62, 0.78, 0.88) * light, light * 0.6);
    }`;

  function shader(look) {
    const { rings, rough = 0, soft, edge, air, thick, dusk = [1, 1, 1] } = look;
    const night = look.night || [0.01, 0.0125, 0.026];
    return `${F.BALL}
      uniform vec4 uMoon; // where a moon is that throws its shadow here, and its size
      ${rings === "saturn" ? saturnRings : rings === "uranus" ? uranusRings : ""}
      ${look.ground}

      void main() {
        vec3 d = ray();
        float pixel = grain(d);
        vec3 o = uGlobe * uEye, v = uGlobe * d, s = uGlobe * uSun;
        // Stretched from pole to pole until it is perfectly round.
        vec3 k = vec3(1.0, 1.0, 1.0 / uFlat);
        vec3 O = o * k, V = v * k;
        float a = dot(V, V);
        float mid = -dot(O, V) / a;
        vec3 m = O + V * mid;
        float past = dot(m, m);

        vec4 c = vec4(0.0);
        float hit = 1e9;
        if (past < 1.0 && mid > 0.0) {
          hit = mid - sqrt((1.0 - past) / a);
          vec3 p = O + V * hit;
          vec3 n = normalize(p * k);
          float facing = max(dot(n, -v), 0.0);
          float size = hit * pixel / max(facing, 0.25);
          float high = dot(n, s); // how high the Sun is
          vec3 ground = ground(p, size);
          ${rough ? `
          // Slopes that face the Sun are brighter, which shows most where it is low.
          vec3 on = normalize(p + (s - p * dot(s, p)) * max(size, 0.004) * 1.5);
          float slope = map(p, size).g - map(on, size).g;
          high += slope * ${num(rough)};` : ""}
          float day = smoothstep(-0.02, ${num(soft)}, high) * (0.62 + 0.38 * max(high, 0.0));
          ${rings ? "day *= shadeOf(vec3(p.xy, p.z * uFlat), s, size);" : ""}
          if (uMoon.w > 0.0) {
            vec3 to = uMoon.xyz - (uEye + d * hit);
            float along = dot(to, uSun);
            float off = length(to - uSun * along);
            if (along > 0.0) day *= smoothstep(uMoon.w * 0.8, uMoon.w * 1.05, off);
          }
          vec3 warm = mix(${vec(dusk)}, vec3(1.0), smoothstep(0.0, ${num(soft)}, high));
          c = vec4(ground * warm * day * mix(1.0, pow(facing, 0.6), ${num(edge * 2)}), 1.0);
          c.rgb += ${vec(night)} * (0.35 + ground);
          ${air ? `
          float into = pow(max(dot(v, s), 0.0), 6.0);
          float haze = pow(1.0 - facing, 5.0) * smoothstep(-0.2 - 0.2 * into, 0.3, high);
          haze *= 0.6 + 3.0 * into;
          c.rgb += ${vec(air)} * haze;` : ""}
        }
        ${air ? `
        else if (mid > 0.0) {
          float thick = max(${num(thick)}, mid * pixel * 0.55);
          float into = pow(max(dot(v, s), 0.0), 6.0); // brightest with the Sun behind it
          float lit = smoothstep(-0.3 - 0.3 * into, 0.25, dot(m, s) / sqrt(past));
          c.rgb = ${vec(air)} * exp((1.0 - sqrt(past)) / thick) * lit * (0.55 + 4.5 * into);
        }` : ""}
        ${rings ? `
        float far = -o.z / v.z;
        if (far > 0.0 && far < 60.0) {
          vec2 at = gl_FragCoord.xy;
          vec3 v1 = uGlobe * beyond(vec2(at.x + 1.0, uSize.y - at.y));
          vec3 v2 = uGlobe * beyond(vec2(at.x, uSize.y - at.y + 1.0));
          vec2 q = o.xy + v.xy * far;
          float r = length(q);
          float r1 = o.z * v1.z < 0.0 ? length(o.xy - v1.xy * o.z / v1.z) : r + 2.0;
          float r2 = o.z * v2.z < 0.0 ? length(o.xy - v2.xy * o.z / v2.z) : r + 2.0;
          float wide = max(max(abs(r1 - r), abs(r2 - r)), 1e-4);
          vec4 disc = r - wide > ${num(look.reach)} ? vec4(0.0) : ring(r, wide, o, v, s);
          // The planet's shadow on them.
          vec3 S = s * k;
          float t = -dot(vec3(q, 0.0), S) / dot(S, S);
          if (t > 0.0) {
            float off = length(vec3(q, 0.0) + S * t);
            disc.rgb *= mix(0.03, 1.0, smoothstep(1.0 - far * pixel, 1.0 + far * pixel, off));
          }
          if (far < hit) c = disc + c * (1.0 - disc.a);
        }` : ""}
        color = c;
      }`;
  }

  // ---- maps ------------------------------------------------------------------
  // Turns "data:image/webp;base64,..." into a texture, without holding up the page.
  F.openMap = function* (source, options) {
    const bytes = atob(source.slice(source.indexOf(",") + 1));
    const data = Uint8Array.from(bytes, (c) => c.charCodeAt(0));
    let image = null;
    let failed = null;
    createImageBitmap(new Blob([data], { type: source.slice(5, source.indexOf(";")) }))
      .then((i) => (image = i), (e) => (failed = e));
    while (!image && !failed) yield "wait";
    if (failed) throw failed;
    const texture = F.texture(image.width, image.height, image, options);
    image.close();
    return texture;
  };

  // The map of the Moon is six sides of a box (js/moon.js). This lays it out flat.
  function* moonMap() {
    const box = yield* F.openMap(window.MOON_MAP, {});
    const flat = F.program(F.EVERYWHERE, `
      uniform sampler2D uBox;
      out vec4 color;
      void main() {
        vec2 a = (gl_FragCoord.xy / uSize - 0.5) * 3.14159265 * vec2(2.0, -1.0);
        vec3 p = vec3(cos(a.y) * sin(a.x), sin(a.y), cos(a.y) * cos(a.x)), q = abs(p);
        float side;
        vec2 at;
        if (q.x >= q.y && q.x >= q.z) { side = p.x < 0.0 ? 1.0 : 0.0; at = p.yz / q.x; }
        else if (q.y >= q.z) { side = p.y < 0.0 ? 3.0 : 2.0; at = p.xz / q.y; }
        else { side = p.z < 0.0 ? 5.0 : 4.0; at = p.xy / q.z; }
        vec2 half_ = 1.5 / vec2(textureSize(uBox, 0));
        vec2 cell = vec2(mod(side, 3.0), floor(side / 3.0));
        vec2 in_ = clamp((at * 0.5 + 0.5) / vec2(3.0, 2.0), half_, vec2(1.0 / 3.0, 0.5) - half_);
        color = vec4(texture(uBox, cell / vec2(3.0, 2.0) + in_).rrr, 1.0);
      }`);
    const map = F.target(1024, 512);
    F.drawInto(map);
    gl.disable(gl.BLEND);
    flat.use({ uBox: box, uSize: [map.w, map.h] });
    F.screen();
    F.drawInto(null);
    gl.bindTexture(gl.TEXTURE_2D, map.id);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.deleteTexture(box.id);
    return map;
  }

  // Saturn's rings from the inside out: colour times how much they hide, and that.
  function ringPicture() {
    const random = Sky.random(23);
    const data = new Uint8Array(DETAIL * 4);
    let [slow, fast] = [0, 0];
    for (let i = 0; i < DETAIL; i++) {
      const r = INNER + ((i + 0.5) / DETAIL) * (OUTER - INNER);
      const [, hides, bright, uneven] = RINGS.findLast((ring) => ring[0] <= r) || [0, 0, 0, 0];
      // Ringlets of all sizes.
      slow = slow * 0.93 + (random() - 0.5) * 0.75;
      fast = fast * 0.55 + (random() - 0.5) * 1.1;
      const wave = clamp(slow * 0.7 + fast * 0.6, -1, 1);
      const a = clamp(hides * (1 + uneven * wave), 0, 1);
      const light = clamp(bright * (1 + uneven * wave * 1.1), 0, 1) * a * 0.9;
      const warm = clamp((r - 1.45) * 2.4, 0, 1); // the inner ones are greyer
      data.set([light, light * (0.9 - 0.02 * warm), light * (0.82 - 0.12 * warm), a]
        .map((n) => Math.round(n * 255)), i * 4);
    }
    return F.texture(DETAIL, 1, data, { mips: true });
  }

  // ---- getting ready -----------------------------------------------------------
  const kinds = {}; // name -> { program, map, look }
  let rings, sunShader, dotShader;

  function* make() {
    for (const [name, look] of Object.entries(SURFACES)) {
      const program = F.program(F.EVERYWHERE, shader(look));
      yield;
      const map = look.map
        ? yield* F.openMap(window.PLANET_MAPS[look.map], { repeat: true, mips: true })
        : yield* moonMap();
      kinds[name] = { program, map, look };
      yield;
    }
    rings = ringPicture();
    yield;

    // Everything of the Sun is made of whole pixels.
    sunShader = F.program(F.EVERYWHERE, `
      uniform vec2 uAt;
      uniform float uRays, uCore, uLight;
      out vec4 color;
      float beam(float along, float across, float reach) {
        return across > 0.5 ? 0.0 : pow(max(1.0 - along / (reach + 1.0), 0.0), 1.25);
      }
      void main() {
        vec2 p = abs(floor(vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y)) - uAt);
        float r = length(p);
        if (uCore > 0.0) { color = r <= uCore ? vec4(3.0, 3.0, 2.8, 1.0) : vec4(0.0); return; }
        float light = beam(p.x, p.y, uRays) + beam(p.y, p.x, uRays);
        if (uRays > 6.0) {
          light += 0.55 * beam(p.x, abs(p.y - 1.0), uRays * 0.42);
          light += 0.55 * beam(p.y, abs(p.x - 1.0), uRays * 0.42);
          light += 0.8 * beam(p.x, abs(p.x - p.y), uRays * 0.34);
          light += 0.34 * pow(max(1.0 - r / (uRays * 0.8), 0.0), 2.0);
          light += 1.6 * exp(-r * r / (uRays * uRays * 0.016));
        }
        vec3 c = mix(vec3(1.0, 0.66, 0.34), vec3(1.0, 0.95, 0.8), min(light * 1.5, 1.0));
        color = vec4((c * min(light, 1.0) + max(light - 0.7, 0.0)) * uLight, 0.0);
      }`);
    dotShader = F.program(F.EVERYWHERE, `
      uniform vec2 uAt;
      uniform vec3 uColor;
      uniform float uWide;
      out vec4 color;
      void main() {
        vec2 p = abs(floor(vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y)) - uAt);
        float far = p.x + p.y;
        color = vec4(uColor * (far < 0.5 ? 1.0 : far < 1.5 ? uWide : 0.0), 0.0);
      }`);
  }

  // ---- where things are on the screen --------------------------------------------
  const out = { x: 0, y: 0 };
  // Only draw in this box, in art pixels. Returns false if none of it is on the screen.
  function only(x0, y0, x1, y1) {
    const { w, h } = view;
    [x0, y0] = [Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0))];
    [x1, y1] = [Math.min(w, Math.ceil(x1)), Math.min(h, Math.ceil(y1))];
    if (x1 <= x0 || y1 <= y0) return false;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x0, h - y1, x1 - x0, y1 - y0);
    return true;
  }
  const everywhere = () => gl.disable(gl.SCISSOR_TEST);

  // A ball stays a circle through this lens. Limits drawing to that circle. `eye` is as in
  // draw(), and `reach` the size of the ball. Gives its size in pixels, or 0 if out of view.
  function onlyBall(eye, reach) {
    const far = Math.hypot(...eye);
    if (far <= reach * 1.001) return view.w; // inside it: everywhere
    const half = Math.asin(reach / far);
    const c = [0, 3, 6].map((i) => -dot(view.R.slice(i, i + 3), eye) / far);
    const off = Math.acos(clamp(c[2], -1, 1));
    if (off + half > 3) return view.w;
    const [near, away] = [Math.tan((off - half) / 2), Math.tan((off + half) / 2)];
    const size = (away - near) * view.scale;
    const flat = Math.hypot(c[0], c[1]) || 1;
    const middle = (away + near) * view.scale;
    const [x, y] = [view.cx + (c[0] / flat) * middle, view.cy - (c[1] / flat) * middle];
    return only(x - size - 2, y - size - 2, x + size + 2, y + size + 2) ? size : 0;
  }
  F.onlyBall = onlyBall;
  F.everywhere = everywhere;

  function drawDot(eye, color, light, wide) {
    if (!view.project(unit(eye.map((n) => -n)), out)) return;
    const [x, y] = [Math.round(out.x), Math.round(out.y)];
    if (!only(x - 1, y - 1, x + 2, y + 2)) return;
    F.glow();
    dotShader.use({ uAt: [x, y], uColor: color.map((n) => n * light), uWide: wide });
    F.screen();
    F.over();
    everywhere();
  }

  // The axes of a globe with its north pole at `pole`, and longitude `face` under `over`.
  F.axes = (pole, over, face) => {
    const flat = unit(over.map((n, i) => n - pole[i] * dot(pole, over)));
    const east = cross(pole, flat);
    const [c, s] = [Math.cos(face * RAD), Math.sin(face * RAD)];
    return [
      ...flat.map((n, i) => n * c - east[i] * s),
      ...flat.map((n, i) => n * s + east[i] * c),
      ...pole,
    ];
  };

  // ---- drawing one ----------------------------------------------------------------
  // How much of the Sun is free, with this globe in front of it.
  function sunFree(eye, sun, globe, flat, pixel) {
    const turn = (v) => [0, 3, 6].map((i) => dot(globe.slice(i, i + 3), v));
    const [o, v] = [turn(eye), turn(sun)];
    [o[2], v[2]] = [o[2] / flat, v[2] / flat];
    const ahead = -dot(o, v) / dot(v, v);
    if (ahead <= 0) return 1;
    const past = Math.hypot(...o.map((n, i) => n + v[i] * ahead));
    return clamp((past - 1) / (ahead * pixel * 3) + 0.5, 0, 1);
  }

  function draw(stop, eye, sun, spin, moon = null) {
    const { program, map, look } = kinds[stop.name];
    const far = Math.hypot(...eye);
    const size = view.scale / far;
    if (size < 1.1) {
      // Too small for a ball. It still shines a little when it is much too small.
      const full = (1 + dot(sun, unit(eye))) / 2; // how much of it is lit
      const light = Math.max(0.3, Math.min(1, size * 1.4)) * (0.35 + 0.65 * full);
      if (size > 0.04) drawDot(eye, DOTS[stop.name], light, clamp((size - 0.35) * 0.8, 0, 0.6));
      return 1;
    }
    const globe = F.axes(stop.north, stop.over, stop.face - spin);
    const flat = look.flat || 1;
    if (onlyBall(eye, look.reach || (look.air ? 1.08 : 1))) {
      program.use({
        uEye: eye, uSun: sun, uGlobe: globe, uFlat: flat, uMap: map, uRings: rings,
        uMoon: moon || [0, 0, 0, 0],
      });
      F.screen();
    }
    everywhere();
    return sunFree(eye, sun, globe, flat, 1 / view.scale);
  }

  // ---- the Sun ----------------------------------------------------------------------
  function sunAt(sun, reach) {
    if (!view.project(sun, out)) return null;
    const at = [Math.round(out.x), Math.round(out.y)];
    return only(at[0] - reach, at[1] - reach, at[0] + reach + 1, at[1] + reach + 1) ? at : null;
  }
  function sunBall(sun, rays) {
    const core = rays < 6 ? 0.4 : rays / 11;
    const at = sunAt(sun, Math.ceil(core));
    if (at) {
      sunShader.use({ uAt: at, uRays: rays, uCore: core, uLight: 1 });
      F.screen();
    }
    everywhere();
  }
  function glare(sun, rays, light) {
    if (light <= 0) return;
    const at = sunAt(sun, Math.ceil(rays));
    if (at) {
      F.glow();
      sunShader.use({ uAt: at, uRays: rays, uCore: 0, uLight: light });
      F.screen();
      F.over();
    }
    everywhere();
  }

  F.globes = { make, draw, dot: drawDot, sun: sunBall, glare };
})();
