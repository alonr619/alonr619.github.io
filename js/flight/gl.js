// The toolbox of the flight (see js/flight/flight.js): drawing in 3D with WebGL, on a canvas
// as small as the sky's own, so that it comes out in the same big pixels.
//
//   F.begin()              clear the picture and start drawing
//   F.end(g)               finish it (glow, colour steps, dots) and lay it over the sky
//   F.program(vert, frag)  a shader. p.use({ uName: value, ... }) switches to it. Numbers,
//                          arrays of 2, 3, 4 or 9, and F.texture()s all work as a value
//   F.mesh({ aName: { data, size } }, index)  numbers for the vertex shader. m.draw(mode)
//   F.texture(w, h, data, options)            a picture, from an array or an image
//   F.screen(program)      run a shader for every pixel of the screen
//   F.over() / F.glow()    how the next things mix with what is there: cover it, or add light
//   F.depth(on)            hide things behind nearer ones, or not
//
// COLOURS are as you would write them in CSS, from 0 to 1, times their alpha. Light may add up
// to more than 1: it then goes softly to white, and glows a little.
//
// THE LENS is the one the rest of the sky uses (stereographic, see js/core.js), so both always
// line up. Every shader starts with LENS below. Positions and directions given to it have the
// camera at 0 and lie along the same axes as the stars (equatorial), in any unit.
(function () {
  const F = (Sky.flight = { parts: {} });
  const { view } = Sky;

  // ---- things worth tuning -----------------------------------------------
  const STEPS = 22; // how many shades there are between black and white
  const DITHER = 0.8; // how much of each step is dithered. 0 = flat bands, 1 = dots everywhere
  const GLOW = 0.35; // how much light spills around bright things

  const LENS = `#version 300 es
    precision highp float;
    precision highp sampler2D;
    uniform mat3 uTurn;  // turns the sky to the camera: x is right, y is up, z is ahead
    uniform vec3 uLens;  // art pixels per radian, and the middle of the view
    uniform vec2 uSize;  // of the screen, in art pixels

    // Where something is on the screen, for gl_Position. Things straight behind are left out.
    vec4 place(vec3 p) {
      vec3 c = uTurn * p;
      float far = max(length(c), 1e-30);
      c /= far;
      if (c.z < -0.9) return vec4(9.0, 9.0, 9.0, 1.0);
      vec2 at = uLens.yz + vec2(c.x, -c.y) * uLens.x * 2.0 / (1.0 + c.z);
      float depth = log2(far) / 64.0; // works from 1e-19 to 1e19
      return vec4(at.x / uSize.x * 2.0 - 1.0, 1.0 - at.y / uSize.y * 2.0, depth, 1.0);
    }

    // The direction behind a pixel, along the axes of the stars.
    vec3 beyond(vec2 pixel) {
      vec2 a = vec2(pixel.x - uLens.y, uLens.z - pixel.y) / (2.0 * uLens.x);
      float d = dot(a, a);
      return normalize(vec3(a, (1.0 - d) / 2.0)) * uTurn;
    }
  `;
  const RAY = `
    // The same for the pixel a fragment shader is working on.
    vec3 ray() { return beyond(vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y)); }
  `;

  // ---- the canvas --------------------------------------------------------
  const canvas = document.createElement("canvas");
  // Do not ask for "high-performance" here: the browser may take such graphics away again.
  const gl = (F.gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false }));
  if (!gl) return; // js/stargaze.js then goes without the flight
  // Browsers do this now and then, and always when the graphics card has crashed. Everything
  // made so far is gone then, so the flight ends and the next one is fetched anew.
  canvas.addEventListener("webglcontextlost", () => {
    if (Sky.flight === F) forgetFlight(); // js/load.js
    F.skip?.("lost");
  });
  // Without these there is no room for light above 1, which only looks a little flatter.
  const deep = gl.getExtension("EXT_color_buffer_float") ||
    gl.getExtension("EXT_color_buffer_half_float");
  gl.getExtension("OES_texture_float_linear");

  // ---- shaders -----------------------------------------------------------
  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader); // "ERROR: 0:12: ..." is about line 12
      const lines = source.split("\n");
      const about = [...new Set([...log.matchAll(/0:(\d+)/g)].map((m) => +m[1]))];
      throw new Error(log + about.map((n) => `${n}: ${lines[n - 1]}`).join("\n"));
    }
    return shader;
  }

  F.program = (vert, frag) => {
    const id = gl.createProgram();
    gl.attachShader(id, compile(gl.VERTEX_SHADER, LENS + vert));
    gl.attachShader(id, compile(gl.FRAGMENT_SHADER, LENS + RAY + frag));
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(id));

    const uniforms = {};
    for (let i = 0; i < gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS); i++) {
      const { name, type, size } = gl.getActiveUniform(id, i);
      uniforms[name.replace("[0]", "")] = { at: gl.getUniformLocation(id, name), type, size };
    }
    function set(name, value, unit) {
      const u = uniforms[name];
      if (!u) return unit; // the compiler drops the ones that are not used
      if (u.type === gl.SAMPLER_2D) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, value.id);
        gl.uniform1i(u.at, unit);
        return unit + 1;
      }
      if (u.type === gl.INT || u.type === gl.BOOL) gl.uniform1i(u.at, value);
      // Rows, as in core.js.
      else if (u.type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(u.at, true, value);
      else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.at, value);
      else if (u.type === gl.FLOAT_VEC3) gl.uniform3fv(u.at, value);
      else if (u.type === gl.FLOAT_VEC4) gl.uniform4fv(u.at, value);
      else if (u.size > 1) gl.uniform1fv(u.at, value);
      else gl.uniform1f(u.at, value);
      return unit;
    }
    return {
      id,
      use(values) {
        gl.useProgram(id);
        set("uTurn", view.R);
        set("uLens", [view.scale, view.cx, view.cy]);
        set("uSize", [canvas.width, canvas.height]);
        let unit = 0;
        for (const name in values) unit = set(name, values[name], unit);
      },
    };
  };

  // ---- numbers for the shaders -------------------------------------------
  // Attributes keep the same slot everywhere, so any mesh works with any program that has
  // its names: call F.mesh after F.program, with that program.
  F.mesh = (program, parts, index) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    let count = 0;
    const buffers = {};
    for (const [name, { data, size }] of Object.entries(parts)) {
      const at = gl.getAttribLocation(program.id, name);
      count = data.length / size;
      if (at < 0) continue;
      buffers[name] = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(at);
      const type = data instanceof Uint8Array ? gl.UNSIGNED_BYTE : gl.FLOAT;
      gl.vertexAttribPointer(at, size, type, type !== gl.FLOAT, 0, 0); // bytes become 0 to 1
    }
    if (index) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(null);
    return {
      count: index ? index.length : count,
      buffers,
      // mode is gl.POINTS, gl.LINES, gl.TRIANGLES... `some` draws only the first so many.
      draw(mode, some = this.count) {
        gl.bindVertexArray(vao);
        if (index) {
          const wide = index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
          gl.drawElements(mode, some, wide, 0);
        } else gl.drawArrays(mode, 0, some);
        gl.bindVertexArray(null);
      },
    };
  };

  // data is an image or canvas, a Uint8Array (1 or 4 numbers a pixel), a Float32Array (4), or
  // null. options: { smooth: false } keeps its pixels hard, { repeat: true } tiles it sideways
  // and { mips: true } keeps small ones calm.
  F.texture = (w, h, data, { smooth = true, repeat = false, mips = false } = {}) => {
    const id = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, id);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (data && !ArrayBuffer.isView(data)) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, data);
    } else if (data instanceof Float32Array) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, data);
    } else if (data && data.length === w * h) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    }
    const set = (what, value) => gl.texParameteri(gl.TEXTURE_2D, what, value);
    const plain = smooth ? gl.LINEAR : gl.NEAREST;
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    set(gl.TEXTURE_MAG_FILTER, plain);
    set(gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : plain);
    set(gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { id, w, h };
  };

  // For F.program: covers the whole screen. Draw it with F.screen().
  F.EVERYWHERE = `
    void main() {
      vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0;
      gl_Position = vec4(p, 0.0, 1.0);
    }`;
  const nothing = gl.createVertexArray();
  F.screen = () => {
    gl.bindVertexArray(nothing);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  };

  F.over = () => {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  };
  F.glow = () => {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
  };
  F.depth = (on) => (on ? gl.enable(gl.DEPTH_TEST) : gl.disable(gl.DEPTH_TEST));

  // ---- pictures to draw into ---------------------------------------------
  // A picture of any size to draw into, with room for light above 1. Use t.id as a texture.
  F.target = (w, h, depth) => {
    const t = { w, h, id: gl.createTexture(), frame: gl.createFramebuffer() };
    gl.bindTexture(gl.TEXTURE_2D, t.id);
    if (deep) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) {
      gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.id, 0);
    if (depth) {
      t.depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, t.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.depth);
    }
    return t;
  };
  F.drawInto = (t) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.frame : null);
    gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height);
  };
  const forget = (t) => {
    if (!t) return;
    gl.deleteTexture(t.id);
    gl.deleteFramebuffer(t.frame);
    if (t.depth) gl.deleteRenderbuffer(t.depth);
  };

  // ---- the picture and its finish ----------------------------------------
  const blur = F.program(F.EVERYWHERE, `
    uniform sampler2D uFrom;
    uniform vec2 uStep;
    uniform float uOver; // only light above this
    out vec4 color;
    void main() {
      vec2 at = gl_FragCoord.xy / uSize;
      vec3 sum = vec3(0.0);
      float all = 0.0;
      for (int i = -4; i <= 4; i++) {
        float w = exp(-float(i * i) / 7.0);
        vec3 c = texture(uFrom, at + uStep * float(i)).rgb;
        sum += min(max(c - uOver, 0.0), 4.0) * w;
        all += w;
      }
      color = vec4(sum / all, 1.0);
    }`);

  const finish = F.program(F.EVERYWHERE, `
    uniform sampler2D uPicture, uGlow;
    uniform float uAmount;
    out vec4 color;
    const float BAYER[16] = float[16](
      0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy);
      vec4 c = texelFetch(uPicture, p, 0);
      c.rgb += texture(uGlow, gl_FragCoord.xy / uSize).rgb * uAmount;
      // Bright light goes softly to white.
      c.rgb = mix(c.rgb, 0.6 + 0.4 * (1.0 - exp((0.6 - c.rgb) / 0.4)), step(0.6, c.rgb));
      // A few shades only, closer together where it is dark, with dots in between.
      float order = (BAYER[(p.y & 3) * 4 + (p.x & 3)] + 0.5) / 16.0;
      float up = 0.5 + (order - 0.5) * ${DITHER.toFixed(2)};
      vec3 s = floor(sqrt(max(c.rgb, 0.0)) * ${STEPS}.0 + up) / ${STEPS}.0;
      c.rgb = s * s;
      c.a = floor(clamp(c.a, 0.0, 1.0) * 16.0 + up) / 16.0;
      color = vec4(c.rgb, max(c.a, max(c.r, max(c.g, c.b))));
    }`);

  let picture = null;
  let small = [];
  F.begin = () => {
    if (!picture || picture.w !== view.w || picture.h !== view.h) {
      [canvas.width, canvas.height] = [view.w, view.h];
      [picture, ...small].forEach(forget);
      picture = F.target(view.w, view.h, true);
      const [w, h] = [Math.ceil(view.w / 4), Math.ceil(view.h / 4)];
      small = [F.target(w, h), F.target(w, h)];
    }
    F.picture = picture; // to come back to with F.drawInto, after drawing somewhere else
    F.drawInto(picture);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.depthFunc(gl.LEQUAL);
    F.depth(false);
    F.over();
  };

  F.end = (g) => {
    F.depth(false);
    gl.disable(gl.BLEND);
    const [a, b] = small;
    F.drawInto(a);
    blur.use({ uFrom: picture, uStep: [1 / a.w, 0], uOver: 0.55, uSize: [a.w, a.h] });
    F.screen();
    F.drawInto(b);
    blur.use({ uFrom: a, uStep: [0, 1 / a.h], uOver: 0, uSize: [a.w, a.h] });
    F.screen();
    F.drawInto(null);
    finish.use({ uPicture: picture, uGlow: b, uAmount: GLOW });
    F.screen();
    g.drawImage(canvas, 0, 0);
  };
})();
