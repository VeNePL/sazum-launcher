// Saturn z cząsteczek w czystym WebGL. Wygląd inspirowany „Particle Saturn” z originkit.dev, kod własny.
(() => {
  const canvas = document.getElementById('saturn');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl) return canvas.remove();

  const VERTEX = `
    precision highp float;
    attribute vec4 a;            // kula: xyz, 0 | pierścień: promień, kąt, wysokość, 1
    attribute float seed;
    uniform float time, scale, dpr;
    uniform vec2 view, center, drag;
    varying float light;
    varying float ring;
    mat2 rot(float r) { float c = cos(r), s = sin(r); return mat2(c, -s, s, c); }
    void main() {
      vec3 p;
      ring = a.w;
      if (a.w > .5) {
        // Prawo Keplera: bliższe pasma okrążają planetę szybciej.
        float angle = a.y + time * .55 * pow(a.x, -1.5) + drag.x;
        p = vec3(cos(angle) * a.x, a.z, sin(angle) * a.x);
        float lane = .5 + .5 * sin(a.x * 46.) * sin(a.x * 17. + 1.);
        light = .35 + .65 * lane;
      } else {
        p = a.xyz;
        p.xz = rot(-time * .16 - drag.x) * p.xz;
        light = 0.;
      }
      p.yz = rot(-.2 + drag.y) * p.yz;
      p.xy = rot(-.2) * p.xy;
      if (a.w < .5) {
        float sun = max(dot(p, normalize(vec3(-.55, .5, .65))), 0.);
        float limb = pow(1. - max(p.z, 0.), 2.5);
        light = .16 + .95 * sun + .5 * limb;
      }
      // Tył kuli i część pierścienia za planetą usuwamy poza obszar rysowania.
      bool hidden = a.w < .5 ? p.z < 0. : (p.z < 0. && length(p.xy) < .985);
      float depth = 6. / (6. - p.z);
      vec2 at = center + p.xy * depth * scale / view * 2.;
      gl_Position = hidden ? vec4(2., 2., 2., 1.) : vec4(at, 0., 1.);
      light *= .7 + .6 * seed;
      gl_PointSize = dpr * depth * (a.w > .5 ? 1.25 : 1.15) * (.8 + .5 * seed) * clamp(scale / dpr / 210., .8, 1.35);
    }`;
  const FRAGMENT = `
    precision mediump float;
    varying float light;
    varying float ring;
    uniform vec3 body, band;
    void main() {
      float d = length(gl_PointCoord - .5);
      float alpha = smoothstep(.5, .2, d) * light;
      gl_FragColor = vec4(mix(body, band, ring) * alpha, alpha * .35);
    }`;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return canvas.remove();
  gl.useProgram(program);

  const small = matchMedia('(max-width: 760px)').matches;
  const BODY = small ? 9000 : 17000;
  const RING = small ? 26000 : 62000;
  const points = new Float32Array((BODY + RING) * 5);
  let n = 0;
  const put = (...values) => { points.set(values, n); n += 5; };
  for (let i = 0; i < BODY; i++) { // spirala Fibonacciego rozkłada punkty równo, bez zagęszczeń na biegunach
    const y = 1 - (2 * i + 1) / BODY;
    const r = Math.sqrt(1 - y * y);
    const angle = i * 2.399963229728653;
    put(Math.cos(angle) * r, y, Math.sin(angle) * r, 0, Math.random());
  }
  // Przerwy między pasmami powstają same: żadna cząsteczka nie dostaje promienia z przerwy.
  const BANDS = [[1.3, 1.5, 0.12], [1.55, 1.98, 0.43], [2.09, 2.42, 0.4], [2.47, 2.52, 0.05]];
  for (const [from, to, share] of BANDS) {
    for (let i = 0; i < RING * share; i++) {
      if (n >= points.length) break;
      put(Math.sqrt(from * from + Math.random() * (to * to - from * from)), Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.012, 1, Math.random());
    }
  }
  const count = n / 5;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  for (const [name, size, offset] of [['a', 4, 0], ['seed', 1, 16]]) {
    const at = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, 20, offset);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const uniform = Object.fromEntries(['time', 'scale', 'dpr', 'view', 'center', 'drag', 'body', 'band'].map((k) => [k, gl.getUniformLocation(program, k)]));
  gl.uniform3f(uniform.body, 0.36, 0.72, 0.86);
  gl.uniform3f(uniform.band, 0.42, 0.93, 1);

  let width = 0;
  let height = 0;
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const box = canvas.getBoundingClientRect();
    width = canvas.width = Math.max(1, Math.round(box.width * dpr));
    height = canvas.height = Math.max(1, Math.round(box.height * dpr));
    gl.viewport(0, 0, width, height);
    const wide = box.width > 900;
    gl.uniform2f(uniform.view, width, height);
    gl.uniform1f(uniform.dpr, dpr);
    // Na szerokim ekranie planeta stoi po prawej, na wąskim pod tekstem.
    gl.uniform2f(uniform.center, wide ? 0.5 : 0.08, wide ? 0.04 : -0.46);
    gl.uniform1f(uniform.scale, (wide ? Math.min(box.width * 0.138, box.height * 0.34) : Math.min(box.width * 0.23, box.height * 0.18)) * dpr);
  }

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const drag = { x: 0, y: 0, vx: 0, vy: 0, from: null };
  let time = 4;
  let last = 0;
  let frame = 0;
  let visible = true;
  function draw(now) {
    frame = 0;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!still.matches) time += dt;
    if (!drag.from) {
      drag.x += drag.vx * dt;
      drag.y += drag.vy * dt;
      const slow = Math.exp(-2.2 * dt);
      drag.vx *= slow;
      drag.vy *= slow;
      drag.y *= Math.exp(-0.5 * dt); // nachylenie powoli wraca do wyjściowego
    }
    drag.y = Math.max(-0.9, Math.min(0.55, drag.y));
    gl.uniform1f(uniform.time, time);
    gl.uniform2f(uniform.drag, drag.x, drag.y);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, count);
    if (!still.matches || drag.from || Math.abs(drag.vx) + Math.abs(drag.vy) + Math.abs(drag.y) > 0.01) schedule();
  }
  function schedule() {
    if (!frame && visible) frame = requestAnimationFrame(draw);
  }

  canvas.addEventListener('pointerdown', (e) => {
    drag.from = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    drag.vx = drag.vy = 0;
    canvas.setPointerCapture(e.pointerId);
    schedule();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag.from) return;
    const dt = Math.max((e.timeStamp - drag.from.t) / 1000, 0.004);
    const dx = (e.clientX - drag.from.x) * -0.006;
    const dy = (e.clientY - drag.from.y) * -0.004;
    drag.x += dx;
    drag.y += dy;
    drag.vx = drag.vx * 0.6 + (dx / dt) * 0.4;
    drag.vy = drag.vy * 0.6 + (dy / dt) * 0.4;
    drag.from = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  });
  for (const name of ['pointerup', 'pointercancel']) canvas.addEventListener(name, () => { drag.from = null; });
  canvas.addEventListener('webglcontextlost', () => { visible = false; canvas.hidden = true; });
  new ResizeObserver(() => { resize(); schedule(); }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = performance.now();
    schedule();
  }).observe(canvas);
})();
