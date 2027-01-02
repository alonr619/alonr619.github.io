// What all the worlds share: a place to sign up, and small helpers for drawing with big
// square pixels. A world is one file in worlds/ that calls MOTES.add({ id, title, glow, open }).
//
//   open(canvas, { w, h, reduced, done, from, safe, sing, tell, found })
//
// w and h are the size of the picture in big pixels. `reduced` is true for visitors who asked
// for less motion. `done` is true when its light has been found before, and `from` is how many
// rounds of its puzzle are solved already. `safe` has { top, bottom }: so much of the picture lies
// behind words and buttons. sing(n) plays note n, tell("good") and tell("bad") a small sound.
// The world calls found(x, y) once, when the light is free, and says where it is.
//
// open gives back these. Only frame is a must:
//
//   frame(t, dt, pointer)   draws the picture. t is the time in seconds since the world opened,
//                           dt the time since the last picture. pointer is { x, y, dx, dy, down },
//                           or null when there is none. dx and dy: how far it came since then
//   press(x, y)             a click or a tap
//   goal()                  how far the puzzle is: { round, of, part }, with part from 0 to 1
//   help(level)             what to do: 0 the goal, 1 how to think about it, 2 the next step
//   demo(level)             the same for the little hand: a list of [x, y, is it pressing]
//   again()                 starts the round over
//   caption()               another line of text
//   close()                 the visitor has left
window.MOTES = {
  worlds: {}, // id -> what the file of that world handed to MOTES.add
  add(world) {
    MOTES.worlds[world.id] = world;
  },
};

MOTES.tools = (() => {
  const TAU = Math.PI * 2;
  const clamp = (v, low = 0, high = 1) => Math.min(high, Math.max(low, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  };

  // Random numbers from 0 to 1 that are the same every time for the same seed.
  function random(seed = 1) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---- noise -------------------------------------------------------------
  // Smooth hills and valleys from -1 to 1, in up to three directions. fbm adds smaller
  // and smaller ones on top, like clouds.
  const TABLE = new Uint8Array(512);
  {
    const r = random(7);
    const order = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let i = 0; i < 512; i++) TABLE[i] = order[i & 255];
  }
  const lean = (h, x, y, z) => {
    const u = (h & 15) < 8 ? x : y;
    const v = (h & 15) < 4 ? y : (h & 13) === 12 ? x : z;
    return (h & 1 ? -u : u) + (h & 2 ? -v : v);
  };
  const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  function noise(x, y = 0, z = 0) {
    const [fx, fy, fz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [i, j, k] = [fx & 255, fy & 255, fz & 255];
    x -= fx;
    y -= fy;
    z -= fz;
    const [u, v, w] = [ease(x), ease(y), ease(z)];
    const a = TABLE[i] + j;
    const b = TABLE[i + 1] + j;
    const [aa, ab, ba, bb] = [TABLE[a] + k, TABLE[a + 1] + k, TABLE[b] + k, TABLE[b + 1] + k];
    return lerp(
      lerp(
        lerp(lean(TABLE[aa], x, y, z), lean(TABLE[ba], x - 1, y, z), u),
        lerp(lean(TABLE[ab], x, y - 1, z), lean(TABLE[bb], x - 1, y - 1, z), u),
        v
      ),
      lerp(
        lerp(lean(TABLE[aa + 1], x, y, z - 1), lean(TABLE[ba + 1], x - 1, y, z - 1), u),
        lerp(lean(TABLE[ab + 1], x, y - 1, z - 1), lean(TABLE[bb + 1], x - 1, y - 1, z - 1), u),
        v
      ),
      w
    );
  }
  function fbm(x, y = 0, z = 0, layers = 4) {
    let [sum, size, all] = [0, 1, 0];
    for (let i = 0; i < layers; i++) {
      sum += noise(x, y, z) * size;
      all += size;
      size /= 2;
      x *= 2.03;
      y *= 2.03;
      z *= 2.03;
    }
    return sum / all;
  }

  // ---- colours -----------------------------------------------------------
  // A colour is [r, g, b] from 0 to 255. pack turns it into the number a screen wants.
  const hex = (text) => [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16));
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const pack = ([r, g, b]) => (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;

  // The 8 by 8 pattern that mixes two colours without a third: thresholds from 0 to 1.
  const BAYER = new Float32Array(64);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      let v = 0;
      for (let bit = 0; bit < 3; bit++) {
        const [bx, by] = [(x >> bit) & 1, (y >> bit) & 1];
        v += ((bx ^ by) * 2 + by) << (2 * (2 - bit));
      }
      BAYER[y * 8 + x] = (v + 0.5) / 64;
    }
  }
  const bayer = (x, y) => BAYER[(y & 7) * 8 + (x & 7)];

  // A row of colours from dark to light, such as ramp(["#0b1030", "#f2a65a"]). Calling it with
  // how light a pixel is, from 0 to 1, and where it is gives one of exactly these colours,
  // dithered in between.
  function ramp(colours) {
    const packed = Uint32Array.from(colours, (c) => pack(typeof c === "string" ? hex(c) : c));
    const last = packed.length - 1;
    return (v, x, y) => {
      const at = clamp(v) * last;
      const low = Math.floor(at);
      return packed[at - low > BAYER[(y & 7) * 8 + (x & 7)] ? low + 1 : low];
    };
  }

  // ---- drawing pixel by pixel --------------------------------------------
  // A canvas as one long list of packed colours: data[y * w + x]. Call show() at the end.
  function screen(canvas) {
    const ctx = canvas.getContext("2d");
    const { width: w, height: h } = canvas;
    const image = ctx.createImageData(w, h);
    const data = new Uint32Array(image.data.buffer);
    return {
      w, h, data, ctx,
      set(x, y, colour) {
        x |= 0;
        y |= 0;
        if (x >= 0 && y >= 0 && x < w && y < h) data[y * w + x] = colour;
      },
      show: () => ctx.putImageData(image, 0, 0),
    };
  }

  // ---- drawing with the graphics card -------------------------------------
  // `source` is GLSL with a function `vec3 scene(vec2 at)` that gives the colour, from 0 to
  // 1, of the pixel `at`, counted from the top left corner. It can use everything in HELP.
  // draw({ name: value }) sets the uniforms, which the source declares itself, and paints.
  const HELP = `#version 300 es
    precision highp float;
    precision highp int;
    uniform vec2 size;    // of the canvas, in art pixels
    uniform float time;   // in seconds
    uniform vec3 pointer; // x, y in art pixels, and 1 while there is one
    out vec4 painted;
    float bayer(vec2 at) { // the same thresholds as tools.bayer
      ivec2 p = ivec2(at) & 7;
      int v = 0;
      for (int bit = 0; bit < 3; bit++) {
        ivec2 b = (p >> bit) & 1;
        v += ((b.x ^ b.y) * 2 + b.y) << (2 * (2 - bit));
      }
      return (float(v) + 0.5) / 64.0;
    }
    float hash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * 0.1031);
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    float hash(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.zyx + 31.32);
      return fract((p.x + p.y) * p.z);
    }
    float noise(vec2 p) { // 0 to 1
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                 mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    float noise(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      vec2 o = vec2(0, 1);
      return mix(mix(mix(hash(i + o.xxx), hash(i + o.yxx), f.x),
                     mix(hash(i + o.xyx), hash(i + o.yyx), f.x), f.y),
                 mix(mix(hash(i + o.xxy), hash(i + o.yxy), f.x),
                     mix(hash(i + o.xyy), hash(i + o.yyy), f.x), f.y), f.z);
    }
    float fbm(vec2 p) {
      float sum = 0.0, much = 0.5;
      for (int i = 0; i < 5; i++) { sum += noise(p) * much; p = p * 2.03 + 17.1; much *= 0.5; }
      return sum;
    }
    float fbm(vec3 p) {
      float sum = 0.0, much = 0.5;
      for (int i = 0; i < 5; i++) { sum += noise(p) * much; p = p * 2.03 + 17.1; much *= 0.5; }
      return sum;
    }
    #line 1
  `;
  function shader(canvas, source) {
    const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
    if (!gl) throw new Error("no WebGL2");
    const compile = (type, text) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, text);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(gl.getShaderInfoLog(s));
      }
      return s;
    };
    const program = gl.createProgram();
    const corners = `#version 300 es
      void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0, 1); }`;
    const main = `
      void main() {
        painted = vec4(scene(floor(vec2(gl_FragCoord.x, size.y - gl_FragCoord.y))), 1);
      }`;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, corners));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, HELP + source + main));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getProgramInfoLog(program));
    }
    gl.useProgram(program);
    gl.bindVertexArray(gl.createVertexArray());
    const places = {};
    const textures = [];
    const set = (name, value) => {
      if (!(name in places)) places[name] = gl.getUniformLocation(program, name);
      const at = places[name];
      if (at === null) return;
      if (typeof value === "number") gl.uniform1f(at, value);
      else gl[`uniform${value.length}fv`](at, value);
    };
    return {
      gl,
      program,
      // A picture the source can look things up in: `uniform sampler2D name;`. Give numbers
      // from 0 to 255, four for each pixel, or floats, or a canvas. Call it again to replace it.
      texture(name, pixels, w, h) {
        let i = textures.findIndex((t) => t.name === name);
        if (i < 0) {
          i = textures.push({ name, texture: gl.createTexture() }) - 1;
          gl.uniform1i(gl.getUniformLocation(program, name), i);
        }
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, textures[i].texture);
        if (pixels instanceof Float32Array) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, pixels);
        } else if (ArrayBuffer.isView(pixels)) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        } else {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        }
        for (const side of ["MIN", "MAG"]) {
          gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${side}_FILTER`], gl.NEAREST);
        }
        for (const way of ["S", "T"]) {
          gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_WRAP_${way}`], gl.CLAMP_TO_EDGE);
        }
      },
      draw(values = {}) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        set("size", [canvas.width, canvas.height]);
        for (const name in values) set(name, values[name]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }

  return {
    TAU, clamp, lerp, smooth, random, noise, fbm, hex, mix, pack, bayer, BAYER, ramp, screen, shader,
  };
})();
