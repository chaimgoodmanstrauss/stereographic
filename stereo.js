/* Stereographic projection demo — single source.
   Renders into <div id="cgs-stereo"></div>. Vanilla JS + canvas 2D, no dependencies.
   A unit sphere rests on the plane z=0 (south pole at the origin); the north pole N=(0,0,2)
   is the centre of projection. A polyhedron is projected radially onto the sphere (edges become
   great-circle arcs) and then stereographically onto the plane (arcs become circular arcs).
   The sphere, plane and viewpoint are fixed; dragging the sphere rotates the polyhedron;
   dragging the plane rotates it so the grabbed point of the projected image stays under the pointer. */
(function () {
  "use strict";
  const BASE = (document.currentScript && document.currentScript.src) || location.href;
  const host = document.getElementById("cgs-stereo");
  if (!host || host.dataset.ready) return;
  host.dataset.ready = "1";

  const COL = {
    bg: "#f2f9d9",
    curve: "#3b1b5e",
    ray: "#2a8c8f",
  };

  // eyedropper: icon and cursor (white halo, hot spot at the tip)
  const PICK_PATH = `<path d="M2 22l1-1h3l9-9M3 21v-3l9-9M15 6l3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4z"/>`;
  const HAND_PATH = `<path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>`;
  const PICK_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<g stroke="#fff" stroke-width="4">${PICK_PATH}</g><g stroke="#000" stroke-width="1.8">${PICK_PATH}</g></svg>`)}") 2 26, crosshair`;

  /* ---------- styles (scoped) ---------- */
  // site font (Plus Jakarta Sans, user 2026-12-08) comes with the kit stylesheet; load it if the page hasn't
  if (!document.querySelector('link[href*="cgs-ui.css"]'))
    document.head.appendChild(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "https://chaimgoodmanstrauss.com/cgs-ui.css?v=2026120811" }));
  const style = document.createElement("style");
  style.textContent = `
#cgs-stereo{position:relative;background:${COL.bg};border-radius:10px;overflow:hidden;font:14px/1.3 var(--cgs-font);color:${COL.curve};max-width:100%}
#cgs-stereo .stage{position:relative}
#cgs-stereo canvas{display:block;width:100%;touch-action:none;cursor:grab;position:relative}
#cgs-stereo canvas.gl{position:absolute;left:0;top:0;pointer-events:none}
#cgs-stereo canvas.drag{cursor:grabbing}
#cgs-stereo[data-standalone]{position:fixed;inset:0;border-radius:0}
#cgs-stereo .bar{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);display:grid;grid-template-columns:repeat(var(--cols,3),auto);gap:6px;padding:6px;border-radius:14px;background:rgba(242,249,217,.78);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);box-shadow:0 1px 6px rgba(59,27,94,.18)}
#cgs-stereo .pal{position:absolute;z-index:1;display:flex;gap:6px;padding:6px;border-radius:14px;background:${COL.bg};box-shadow:0 1px 8px rgba(59,27,94,.4)}
#cgs-stereo .pal[hidden]{display:none}
#cgs-stereo button svg,#cgs-stereo button img{display:block;width:34px;height:34px;max-width:none;margin:0;border:0;border-radius:0;box-shadow:none}
#cgs-stereo button{font:inherit;font-size:13px;padding:4px 6px;border-radius:10px;border:1.5px solid ${COL.curve};background:rgba(242,249,217,.6);color:${COL.curve};cursor:pointer;margin:0;line-height:1.3;text-transform:none;letter-spacing:0;box-shadow:none}
#cgs-stereo button[hidden],#cgs-stereo canvas[hidden]{display:none}
#cgs-stereo .pick{position:absolute;top:calc(12px + env(safe-area-inset-top));right:calc(12px + env(safe-area-inset-right));background:rgba(242,249,217,.85)}
#cgs-stereo .hex{position:absolute;z-index:2;pointer-events:none;padding:5px 9px;border:1px solid #d1d5db;border-radius:5px;background:rgba(255,255,255,.96);color:#6b7280;font-size:14.5px;line-height:1.35;box-shadow:0 1px 4px rgba(0,0,0,.12);opacity:0;transition:opacity .5s}
#cgs-stereo .hex.on{opacity:1;transition:opacity .12s}
#cgs-stereo canvas.picking{cursor:${PICK_CURSOR}}
#cgs-stereo button:hover{background:#e6eecb}
#cgs-stereo button[aria-pressed=true]{background:${COL.curve};color:${COL.bg}}
#cgs-stereo button:focus-visible{outline:2px solid ${COL.ray};outline-offset:2px}`;
  document.head.appendChild(style);

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-label", "Stereographic projection of a polyhedron from a sphere onto a plane");
  const glCanvas = document.createElement("canvas");
  glCanvas.className = "gl";
  glCanvas.hidden = true;
  const stage = document.createElement("div");
  stage.className = "stage";
  stage.append(glCanvas, canvas);
  const bar = document.createElement("div");
  bar.className = "bar";
  host.append(stage, bar);
  const standalone = host.hasAttribute("data-standalone");
  const ctx = canvas.getContext("2d");

  /* ---------- vector helpers ---------- */
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm = (a) => mul(a, 1 / len(a));
  const matVec = (m, v) => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
  const matTVec = (m, v) => [0, 1, 2].map((j) => m[0][j] * v[0] + m[1][j] * v[1] + m[2][j] * v[2]);
  const matMul = (a, b) => a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
  function axisAngle(k, t) {
    const [x, y, z] = norm(k), c = Math.cos(t), s = Math.sin(t), C = 1 - c;
    return [
      [c + x * x * C, x * y * C - z * s, x * z * C + y * s],
      [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
      [z * x * C - y * s, z * y * C + x * s, c + z * z * C],
    ];
  }
  function orthonormalize(m) {
    const a = norm(m[0]), b = norm(sub(m[1], mul(a, dot(a, m[1]))));
    return [a, b, cross(a, b)];
  }

  /* ---------- polyhedra ---------- */
  const PHI = (1 + Math.sqrt(5)) / 2;
  function signs(p) {
    let out = [[]];
    for (const c of p) out = out.flatMap((q) => (c === 0 ? [[...q, 0]] : [[...q, c], [...q, -c]]));
    return out;
  }
  const cyc = ([x, y, z]) => [[x, y, z], [z, x, y], [y, z, x]];
  const allPerms = ([x, y, z]) => [[x, y, z], [x, z, y], [y, x, z], [y, z, x], [z, x, y], [z, y, x]];
  function uniq(pts) {
    const seen = new Map();
    for (const p of pts) seen.set(p.map((c) => c.toFixed(6)).join(","), p);
    return [...seen.values()];
  }
  const fromCyc = (...bases) => uniq(bases.flatMap((b) => cyc(b).flatMap(signs)));
  const POLYS = [
    ["Tetrahedron", () => [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]]],
    ["Cube", () => signs([1, 1, 1])],
    ["Octahedron", () => fromCyc([1, 0, 0])],
    ["Dodecahedron", () => uniq([...signs([1, 1, 1]), ...fromCyc([0, 1 / PHI, PHI])])],
    ["Icosahedron", () => fromCyc([0, 1, PHI])],
    ["Cuboctahedron", () => uniq(allPerms([1, 1, 0]).flatMap(signs))],
    ["Icosidodecahedron", () => fromCyc([0, 0, PHI], [0.5, PHI / 2, (PHI * PHI) / 2])],
    ["Truncated icosahedron", () => fromCyc([0, 1, 3 * PHI], [1, 2 + PHI, 2 * PHI], [PHI, 2, PHI ** 3])],
  ];
  function build(gen) {
    const raw = gen();
    let d0 = Infinity;
    for (let i = 0; i < raw.length; i++)
      for (let j = i + 1; j < raw.length; j++) d0 = Math.min(d0, dot(sub(raw[i], raw[j]), sub(raw[i], raw[j])));
    const edges = [];
    for (let i = 0; i < raw.length; i++)
      for (let j = i + 1; j < raw.length; j++)
        if (Math.abs(dot(sub(raw[i], raw[j]), sub(raw[i], raw[j])) - d0) < 1e-4 * d0) edges.push([i, j]);
    return { verts: raw.map(norm), edges };
  }

  /* ---------- state ---------- */
  const C = [0, 0, 1]; // sphere centre (radius 1, resting on z=0)
  const N = [0, 0, 2]; // projection pole
  const LIM = 150; // plane points farther than this are dropped (well past the canvas edge)
  let poly = build(POLYS[4][1]);
  let current = 4;
  let R = matMul(axisAngle([1, 0.3, 0], 0.5), axisAngle([0, 0, 1], 0.3)); // generic start: no vertex at N
  // fixed viewpoint (matches the reference drawing)
  const cam = { yaw: -1.25, pitch: 0.42, dist: 11, target: [0, 0.3, 0.55] };
  let spinning = true;
  let earthPt = null; // Earth mode: the ray's point on the globe, in globe coordinates
  const handles = { S: null, P: null }; // their screen positions when visible
  let W = 0, H = 0, F = 1, CY = 0, eye, fwd, rgt, up; // CY: screen y of the view centre

  /* ---------- buttons ---------- */
  // simple line drawing of a polyhedron for its button (back edges faint)
  function polyIcon(gen) {
    const { verts, edges } = build(gen);
    const M = matMul(axisAngle([1, 0, 0], -0.45), axisAngle([0, 0, 1], 0.55));
    const P = verts.map((v) => matVec(M, v));
    const xy = (v) => `${(17 + 14.5 * v[0]).toFixed(2)} ${(17 - 14.5 * v[1]).toFixed(2)}`;
    // faces = supporting planes through three vertices; an edge is drawn bold if it lies on a face toward the viewer (+z)
    const faces = [];
    for (let i = 0; i < P.length; i++)
      for (let j = i + 1; j < P.length; j++)
        for (let k = j + 1; k < P.length; k++) {
          let n = cross(sub(P[j], P[i]), sub(P[k], P[i]));
          if (len(n) < 1e-9) continue;
          n = norm(n);
          let d = dot(n, P[i]);
          if (d < 0) { n = mul(n, -1); d = -d; }
          if (P.some((v) => dot(n, v) > d + 1e-6) || faces.some((f) => dot(f.n, n) > 1 - 1e-6)) continue;
          faces.push({ n, d });
        }
    const on = (f, v) => Math.abs(dot(f.n, v) - f.d) < 1e-6;
    let front = "", back = "";
    for (const [a, b] of edges) {
      const seg = `M${xy(P[a])}L${xy(P[b])}`;
      if (faces.some((f) => f.n[2] > 1e-6 && on(f, P[a]) && on(f, P[b]))) front += seg; else back += seg;
    }
    return `<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
      `<path d="${back}" stroke-width="1" opacity=".3"/><path d="${front}" stroke-width="1.6"/></svg>`;
  }
  // coastlines seen from over the mid-Atlantic (Natural Earth 110m, orthographic)
  const EARTH_ICON = `<svg viewBox="0 0 34 34" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><circle cx="17" cy="17" r="14.5" stroke-width="1.6"/><path d="M29.9 23.6L30.4 22.4L30.9 21.0M21.0 7.2L22.0 8.1L20.8 7.4M12.8 5.0L11.7 5.8L10.5 6.6L10.6 8.0L11.7 7.3L12.5 6.3L13.5 7.4L13.9 8.7L12.5 8.9L11.2 9.4L12.5 9.9L11.2 10.1L10.0 10.9L9.1 11.9L8.0 12.6L7.7 14.0L7.5 12.6L6.2 12.2L5.3 13.2L5.0 14.6L6.4 14.5L5.8 15.7L6.4 16.9L7.2 18.0L8.5 17.5L9.7 18.4L10.9 18.9L12.1 19.7L13.1 20.9L14.5 21.8L16.1 22.4L17.0 23.6L16.0 24.6L15.6 26.1L14.4 26.6L13.6 27.8L12.4 28.2L11.8 29.4L10.4 29.1L9.8 27.9L9.5 26.6L9.1 25.1L8.0 23.9L7.3 22.7L6.6 21.6L6.7 20.2L7.2 18.9L6.3 18.0L5.8 16.7L5.1 15.6L4.3 14.5L4.3 13.1L4.5 11.7L4.9 10.4L4.4 11.7L4.8 10.3L5.3 9.1L6.1 8.0L7.1 7.0L8.0 6.0L9.0 5.2L10.1 4.4M13.7 4.6L14.3 5.9L13.0 6.1L13.4 4.6M21.8 3.9L20.4 3.5L21.8 3.9M27.8 8.2L27.0 7.1L27.8 8.2M30.0 10.7L30.6 11.9L30.9 13.3L30.9 14.6L30.3 13.4L29.4 12.3L30.0 13.6L30.8 14.8L31.3 16.2L31.2 17.6L31.0 18.9L30.8 20.2L30.6 21.6L30.0 22.8L29.5 24.0L28.7 25.2L27.9 26.2L26.8 27.0L27.0 25.7L27.1 24.4L27.5 23.1L27.7 21.7L27.0 20.5L27.0 19.2L25.6 19.1L24.4 19.6L23.1 19.7L22.1 18.8L21.3 17.7L21.4 16.4L21.5 15.0L22.3 13.9L22.7 12.5L23.8 11.8L25.1 11.2L26.1 12.0L27.3 11.6L28.6 11.2L28.0 10.0L26.8 9.6L27.5 8.5L26.5 7.7L26.4 9.0L26.8 10.3L25.6 9.7L24.2 9.7L23.4 10.8L22.8 12.0L21.9 11.0L22.8 10.1L22.1 8.9L22.8 7.8L23.5 6.6L22.5 5.8L23.2 6.9L21.7 6.8L21.2 5.3L22.4 4.7L21.4 3.6L20.2 3.1L18.9 2.7M16.0 3.8L14.7 4.3L16.0 3.7M17.2 3.8L18.1 4.9L17.2 5.9L16.1 6.8L15.6 5.5L15.2 4.3L16.5 3.9" stroke-width="1"/></svg>`;
  // the WordPress embed shows only the five Platonic solids
  const wpHidden = (i) => !standalone && i >= 5;
  const select = (i) => {
    current = i;
    if (i < POLYS.length) poly = build(POLYS[i][1]);
    else {
      if (!initEarth()) return;
      setPaletteChoice(i);
    }
    buttons.forEach((x, j) => x.setAttribute("aria-pressed", j === Math.min(i, EARTH)));
    pickBtn.hidden = i !== COLORS;
    if (i !== COLORS) setPicking(false);
    draw();
  };
  const buttons = POLYS.map(([name, gen], i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML = polyIcon(gen);
    b.title = name;
    b.setAttribute("aria-label", name);
    b.setAttribute("aria-pressed", i === current);
    b.onclick = () => select(i);
    if (wpHidden(i)) b.hidden = true;
    bar.appendChild(b);
    return b;
  });
  // Globes: one button in the bar that opens into a palette (Earth, the default, and the colour sphere).
  // The button shows, and selects, the palette's current choice.
  const EARTH = POLYS.length, COLORS = EARTH + 1;
  /* Colour sphere: the surface of the RGB cube wrapped on the sphere, black and white at opposite poles.
     The mean of R, G, B goes evenly from 0 to 1 between the poles, so there are three bands:
     black to R, G, B (a third of the way), on to C, M, Y (two thirds), on to white.
     FADE: "radial" = evenly by angle from the pole; "height" = evenly by height along the axis. */
  const FADE = "radial";
  function colorAt(n) {
    const a = norm([1, 1, 1]), h = Math.max(-1, Math.min(1, dot(n, a)));
    const g = FADE === "radial" ? 1 - Math.acos(h) / Math.PI : (1 + h) / 2;
    const q = sub(n, mul(a, h));
    const k = Math.min((1 - g) / Math.max(...q, 1e-6), g / Math.max(-Math.min(...q), 1e-6));
    return q.map((c) => Math.max(0, Math.min(1, g + k * c)));
  }
  // the colour sphere seen side-on, white pole up and black pole down
  function colorIcon() {
    const n = 102, ss = 3, cv = document.createElement("canvas"), c = cv.getContext("2d");
    cv.width = cv.height = n;
    const img = c.createImageData(n, n), r = (14.5 / 34) * n;
    const pole = norm([1, 1, 1]), view = norm([1, 1, -2]), right = cross(pole, view);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const sum = [0, 0, 0];
        let hit = 0;
        for (let a = 0; a < ss * ss; a++) {
          const x = (i + ((a % ss) + 0.5) / ss - n / 2) / r, y = (n / 2 - j - (Math.floor(a / ss) + 0.5) / ss) / r;
          if (x * x + y * y > 1) continue;
          const v = add(add(mul(right, x), mul(pole, y)), mul(view, Math.sqrt(1 - x * x - y * y)));
          hit++;
          colorAt(v).forEach((t, k) => { sum[k] += 255 * t; });
        }
        if (hit) img.data.set([...sum.map((t) => t / hit), (255 * hit) / (ss * ss)], 4 * (j * n + i));
      }
    c.putImageData(img, 0, 0);
    c.beginPath();
    c.arc(n / 2, n / 2, r, 0, 2 * Math.PI);
    c.strokeStyle = "#8a8a90";
    c.lineWidth = 3;
    c.stroke();
    return `<img alt="" src="${cv.toDataURL()}">`;
  }
  const globes = []; // palette entries: { id, name, icon, b }
  const pal = document.createElement("div");
  let palBtn = null, palChoice = EARTH;
  pal.className = "pal";
  pal.hidden = true;
  function setPaletteChoice(id) {
    palChoice = id;
    for (const g of globes) {
      g.b.setAttribute("aria-pressed", g.id === id);
      if (g.id !== id) continue;
      palBtn.innerHTML = g.icon;
      palBtn.title = g.name;
      palBtn.setAttribute("aria-label", g.name);
    }
  }
  function closePalette() {
    if (!palBtn || pal.hidden) return;
    pal.hidden = true;
    palBtn.setAttribute("aria-expanded", false);
  }
  // open in place of the button, kept inside the canvas
  function openPalette() {
    pal.hidden = false;
    palBtn.setAttribute("aria-expanded", true);
    const h = host.getBoundingClientRect(), r = palBtn.getBoundingClientRect();
    const x = r.left - h.left + (r.width - pal.offsetWidth) / 2, y = r.top - h.top + (r.height - pal.offsetHeight) / 2;
    pal.style.left = Math.max(4, Math.min(h.width - pal.offsetWidth - 4, x)) + "px";
    pal.style.top = Math.max(4, Math.min(h.height - pal.offsetHeight - 4, y)) + "px";
  }
  if (window.WebGL2RenderingContext) {
    palBtn = document.createElement("button");
    palBtn.type = "button";
    palBtn.setAttribute("aria-pressed", false);
    palBtn.setAttribute("aria-haspopup", true);
    palBtn.setAttribute("aria-expanded", false);
    palBtn.onclick = () => { select(palChoice); openPalette(); };
    // standalone: centre cell of the 3×3 grid; WordPress: last
    if (standalone) bar.insertBefore(palBtn, buttons[4]); else bar.append(palBtn);
    buttons.push(palBtn);
    for (const [id, name, icon] of [[EARTH, "Earth", EARTH_ICON], [COLORS, "Colors", colorIcon()]]) {
      const b = document.createElement("button");
      b.type = "button";
      b.innerHTML = icon;
      b.title = name;
      b.setAttribute("aria-label", name);
      b.onclick = () => { select(id); closePalette(); };
      pal.append(b);
      globes.push({ id, name, icon, b });
    }
    host.append(pal);
    setPaletteChoice(EARTH);
    document.addEventListener("pointerdown", (e) => { if (!pal.contains(e.target)) closePalette(); }, true);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePalette(); });
  }

  // Eyedropper (colour sphere only): while it is the tool, a click copies the colour under the pointer.
  // The button shows the other tool, the one it switches to: eyedropper or hand.
  let picking = false, hexAt = null; // hexAt: where (clientX, clientY) the colour in the pop-up was picked
  const pickBtn = document.createElement("button");
  pickBtn.type = "button";
  pickBtn.className = "pick";
  pickBtn.hidden = true;
  const hexTip = document.createElement("div");
  hexTip.className = "hex";
  function fadeHex() {
    hexAt = null;
    hexTip.classList.remove("on");
  }
  function setPicking(on) {
    picking = on;
    const name = on ? "Hand" : "Eyedropper";
    pickBtn.innerHTML = `<svg viewBox="-3 -3 30 30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${on ? HAND_PATH : PICK_PATH}</svg>`;
    pickBtn.title = name;
    pickBtn.setAttribute("aria-label", name);
    canvas.classList.toggle("picking", on);
    canvas.style.cursor = "";
    fadeHex();
  }
  setPicking(false);
  pickBtn.onclick = () => setPicking(!picking);
  host.append(pickBtn, hexTip);
  function copyColorAt(e) {
    if (gl.isContextLost()) return; // nothing to read
    const x = e.offsetX, y = e.offsetY, at = [e.clientX, e.clientY];
    draw(); // the WebGL picture can only be read back right after it is drawn
    const px = new Uint8Array(4), k = glCanvas.width / W;
    gl.readPixels(Math.floor(x * k), glCanvas.height - 1 - Math.floor(y * k), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const rgb = [...px.slice(0, 3)], text = `rgb(${rgb.join(", ")})`;
    if (!navigator.clipboard) return console.error("Could not copy (the clipboard needs https)", text);
    navigator.clipboard.writeText(text).then(() => {
      if (!picking) return;
      hexTip.textContent = "#" + rgb.map((c) => c.toString(16).padStart(2, "0")).join("").toUpperCase();
      // up and to the left of the point, clear of the cursor, and kept inside the canvas
      hexTip.style.left = Math.max(4, x - hexTip.offsetWidth - 8) + "px";
      hexTip.style.top = Math.max(4, y - hexTip.offsetHeight - 8) + "px";
      hexTip.classList.add("on");
      hexAt = at;
    }).catch((err) => console.error("Could not copy", text, err));
  }
  // moving the mouse fades the pop-up (a couple of pixels of jitter from the click itself doesn't count)
  document.addEventListener("pointermove", (e) => {
    if (hexAt && Math.hypot(e.clientX - hexAt[0], e.clientY - hexAt[1]) > 2) fadeHex();
  });

  // button grid layout
  function layoutBar() {
    const n = buttons.filter((b) => !b.hidden).length;
    // WordPress: one row when the canvas is wide enough for it (~52px per button + margins);
    // otherwise (and standalone) the fewest columns (3–5) that divide the buttons evenly
    const oneRow = !standalone && W >= n * 52 + 60;
    const cols = oneRow ? n : [3, 4, 5].find((c) => n % c === 0) || (n < 3 ? n : 3);
    bar.style.setProperty("--cols", cols);
  }
  layoutBar();

  /* ---------- Earth: WebGL ray-traced bitmap sphere + its stereographic image on the plane ---------- */
  let gl = null, glProg = null, glU = {}, earthReady = false;
  const VS = `#version 300 es
in vec2 pos; void main(){ gl_Position = vec4(pos, 0.0, 1.0); }`;
  const FS = `#version 300 es
precision highp float;
uniform vec3 eye, fwd, rgt, up, light;
uniform float F, W, H, CY, dpr;
uniform mat3 Rt;
uniform sampler2D tex;
uniform bool colors;
out vec4 outc;
const vec3 C = vec3(0.0, 0.0, 1.0);
vec3 texel(vec3 n) {
  n = Rt * n;
  if (colors) { // same as colorAt() in the script
    float h = dot(n, vec3(0.57735027));
    float g = ${FADE === "radial" ? "1.0 - acos(clamp(h, -1.0, 1.0)) / 3.1415927" : "clamp(0.5 + 0.5 * h, 0.0, 1.0)"};
    vec3 q = n - h * vec3(0.57735027);
    float hi = max(q.x, max(q.y, q.z)), lo = -min(q.x, min(q.y, q.z));
    return clamp(g + q * min((1.0 - g) / max(hi, 1e-6), g / max(lo, 1e-6)), 0.0, 1.0);
  }
  float u1 = atan(n.y, n.x) / 6.2831853 + 0.5, u2 = fract(u1 + 0.5);
  float v = 0.5 - asin(clamp(n.z, -1.0, 1.0)) / 3.1415927;
  vec2 dx = vec2(dFdx(u1), dFdx(v)), dy = vec2(dFdy(u1), dFdy(v));
  float a = dFdx(u2), b = dFdy(u2);
  if (abs(a) < abs(dx.x)) dx.x = a;   // no seam at the date line
  if (abs(b) < abs(dy.x)) dy.x = b;
  return textureGrad(tex, vec2(u1, v), dx, dy).rgb;
}
void main() {
  vec2 p = gl_FragCoord.xy / dpr - vec2(W * 0.5, H - CY);
  vec3 d = normalize(fwd * F + rgt * p.x + up * p.y);
  // sphere
  vec3 oc = eye - C;
  float b = dot(oc, d), c = dot(oc, oc) - 1.0, disc = b * b - c;
  float t = -b - sqrt(max(disc, 0.0));
  vec3 n = normalize(eye + t * d - C);
  float h = sqrt(max(dot(oc, oc) - b * b, 0.0)), pw = -b / (F * dpr);
  float cov = clamp((1.0 - h) / pw + 0.5, 0.0, 1.0);
  vec3 hv = normalize(light - d);
  vec3 sc = texel(n);
  // the colour sphere has ambient light only: its colours are shown exactly
  if (!colors) sc = sc * (0.55 + 0.7 * max(dot(n, light), 0.0)) + 0.25 * pow(max(dot(n, hv), 0.0), 40.0);
  // plane z = 0, pulled back to the sphere by inverse stereographic projection from N
  float tp = d.z < -1e-4 ? -eye.z / d.z : 1e6;
  vec2 P = (eye + tp * d).xy;
  float r2 = dot(P, P), s = 4.0 / (r2 + 4.0);
  vec3 pc = texel(vec3(s * P, 1.0 - 2.0 * s));
  outc = vec4(mix(pc, sc, cov), 1.0); // exact colours, out to the horizon (which is the image of N)
}`;
  function initEarth() {
    if (gl) return true;
    gl = glCanvas.getContext("webgl2");
    if (!gl) return false;
    const sh = (type, src) => {
      const o = gl.createShader(type);
      gl.shaderSource(o, src);
      gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o));
      return o;
    };
    glProg = gl.createProgram();
    gl.attachShader(glProg, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(glProg, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(glProg);
    gl.useProgram(glProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(glProg, "pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const k of ["eye", "fwd", "rgt", "up", "light", "F", "W", "H", "CY", "dpr", "Rt", "tex", "colors"]) glU[k] = gl.getUniformLocation(glProg, k);
    const img = new Image();
    img.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const an = gl.getExtension("EXT_texture_filter_anisotropic");
      if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      earthReady = true;
      draw();
    };
    // if the picture can't be used (e.g. embedded on another site without CORS), drop the Earth option
    img.onerror = () => {
      globes[0].b.hidden = true;
      setPaletteChoice(COLORS);
      closePalette();
      if (current === EARTH) select(4);
    };
    img.crossOrigin = "anonymous";
    img.src = new URL("earth.jpg", BASE).href;
    return true;
  }
  function drawEarth(light) {
    glCanvas.width = canvas.width;
    glCanvas.height = canvas.height;
    glCanvas.style.height = H + "px";
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    gl.uniform3fv(glU.eye, eye); gl.uniform3fv(glU.fwd, fwd); gl.uniform3fv(glU.rgt, rgt); gl.uniform3fv(glU.up, up);
    gl.uniform3fv(glU.light, light);
    gl.uniform1f(glU.F, F); gl.uniform1f(glU.W, W); gl.uniform1f(glU.H, H); gl.uniform1f(glU.CY, CY);
    gl.uniform1f(glU.dpr, window.devicePixelRatio || 1);
    gl.uniformMatrix3fv(glU.Rt, false, R.flat()); // column-major upload of R's rows = R transpose
    gl.uniform1i(glU.tex, 0);
    gl.uniform1i(glU.colors, current === COLORS ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /* ---------- camera ---------- */
  function setupCamera() {
    setupCameraAxes();
    // WordPress: put the sphere in the middle of the part of the canvas above the floating buttons
    CY = H / 2;
    if (!standalone) CY += (H - bar.offsetHeight - 20) / 2 - project(C)[1];
  }
  function setupCameraAxes() {
    const cp = Math.cos(cam.pitch);
    eye = add(cam.target, mul([cp * Math.cos(cam.yaw), cp * Math.sin(cam.yaw), Math.sin(cam.pitch)], cam.dist));
    fwd = norm(sub(cam.target, eye));
    rgt = norm(cross(fwd, [0, 0, 1]));
    up = cross(rgt, fwd);
  }
  function project(p) {
    const v = sub(p, eye), z = dot(v, fwd);
    if (z < 0.05) return null;
    return [W / 2 + (F * dot(v, rgt)) / z, CY - (F * dot(v, up)) / z];
  }
  // true if the sphere hides p from the eye
  function hidden(p) {
    const d = sub(p, eye), o = sub(eye, C);
    const a = dot(d, d), b = 2 * dot(o, d), c = dot(o, o) - 1;
    const disc = b * b - 4 * a * c;
    if (disc <= 0) return false;
    const s = (-b - Math.sqrt(disc)) / (2 * a);
    return s > 0 && s < 0.999;
  }
  const stereo = (s) => {
    const k = 2 / (2 - s[2]);
    return [s[0] * k, s[1] * k, 0];
  };

  /* ---------- strokes: polylines split into hidden / visible runs ---------- */
  // runs of visible (h=false) / hidden (h=true) samples; with inside=true, samples inside the sphere get h="in"
  function runs(pts, inside) {
    const out = [];
    let cur = null;
    for (const p of pts) {
      const q = p && project(p);
      if (!q) { cur = null; continue; }
      const h = inside && dot(sub(p, C), sub(p, C)) < 1 - 1e-9 ? "in" : hidden(p);
      if (!cur || cur.h !== h) {
        const prev = cur && cur.pts[cur.pts.length - 1];
        cur = { h, pts: prev ? [prev] : [] };
        out.push(cur);
      }
      cur.pts.push(q);
    }
    return out;
  }
  function slerpArc(a, b, n) {
    const om = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))), so = Math.sin(om), out = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      out.push(add(mul(a, Math.sin((1 - t) * om) / so), mul(b, Math.sin(t * om) / so)));
    }
    return out;
  }

  function strokeRuns(list, hiddenPass, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    for (const r of list) {
      if (r.h !== hiddenPass || r.pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(r.pts[0][0], r.pts[0][1]);
      for (let i = 1; i < r.pts.length; i++) ctx.lineTo(r.pts[i][0], r.pts[i][1]);
      ctx.stroke();
    }
  }
  /* Small balls (pole, vertex nubs) are ray-traced per pixel so the grey sphere hides
     exactly the part of each ball that lies inside or behind it. Returns two images:
     the visible part, and the part the grey sphere hides (shown faintly through it). */
  const POLE_RGB = [214, 172, 48], NUB_RGB = [92, 52, 140];
  const scratch = document.createElement("canvas"), sctx = scratch.getContext("2d");
  function traceBall(b, light, toEye) {
    const dpr = window.devicePixelRatio || 1, q = b.q, rpx = b.r;
    const rho = (rpx * b.z) / F; // world radius giving that on-screen radius
    const x0 = Math.floor((q[0] - rpx - 1) * dpr), y0 = Math.floor((q[1] - rpx - 1) * dpr);
    const w = Math.ceil((2 * rpx + 2) * dpr) + 1, h = w;
    const vis = new ImageData(w, h), hid = new ImageData(w, h);
    const ox = eye[0] - b.p[0], oy = eye[1] - b.p[1], oz = eye[2] - b.p[2];
    const Ox = eye[0] - C[0], Oy = eye[1] - C[1], Oz = eye[2] - C[2];
    const cS = ox * ox + oy * oy + oz * oz - rho * rho, cB = Ox * Ox + Oy * Oy + Oz * Oz - 1;
    const hv = norm(add(light, toEye));
    let anyVis = false, anyHid = false;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        let nv = 0, nh = 0, rv = 0, gv = 0, bv = 0, rh = 0, gh = 0, bh = 0;
        for (let a = 0; a < 3; a++)
          for (let c = 0; c < 3; c++) {
            const sx = (x0 + i + (a + 0.5) / 3) / dpr - W / 2, sy = CY - (y0 + j + (c + 0.5) / 3) / dpr;
            const dx = fwd[0] * F + rgt[0] * sx + up[0] * sy;
            const dy = fwd[1] * F + rgt[1] * sx + up[1] * sy;
            const dz = fwd[2] * F + rgt[2] * sx + up[2] * sy;
            const dd = dx * dx + dy * dy + dz * dz;
            const bS = ox * dx + oy * dy + oz * dz, discS = bS * bS - dd * cS;
            if (discS < 0) continue;
            const t = (-bS - Math.sqrt(discS)) / dd;
            if (t <= 0) continue;
            const bB = Ox * dx + Oy * dy + Oz * dz, discB = bB * bB - dd * cB;
            const covered = discB > 0 && (-bB - Math.sqrt(discB)) / dd < t;
            const nx = (ox + t * dx) / rho, ny = (oy + t * dy) / rho, nz = (oz + t * dz) / rho;
            const lam = Math.max(0, nx * light[0] + ny * light[1] + nz * light[2]);
            const spec = Math.pow(Math.max(0, nx * hv[0] + ny * hv[1] + nz * hv[2]), 40) * 200;
            const k = 0.35 + 0.75 * lam;
            const r = b.rgb[0] * k + spec, g = b.rgb[1] * k + spec, bl = b.rgb[2] * k + spec;
            if (covered) { nh++; rh += r; gh += g; bh += bl; } else { nv++; rv += r; gv += g; bv += bl; }
          }
        const o = 4 * (j * w + i);
        if (nv) { vis.data[o] = rv / nv; vis.data[o + 1] = gv / nv; vis.data[o + 2] = bv / nv; vis.data[o + 3] = (255 * nv) / 9; anyVis = true; }
        if (nh) { hid.data[o] = rh / nh; hid.data[o + 1] = gh / nh; hid.data[o + 2] = bh / nh; hid.data[o + 3] = (255 * nh) / 9; anyHid = true; }
      }
    return { x: x0 / dpr, y: y0 / dpr, w, h, cw: w / dpr, vis: anyVis && vis, hid: anyHid && hid };
  }
  function blit(t, img) {
    if (!img) return;
    scratch.width = t.w;
    scratch.height = t.h;
    sctx.putImageData(img, 0, 0);
    ctx.drawImage(scratch, t.x, t.y, t.cw, t.cw);
  }

  // screen centre and radius of the sphere's silhouette; traces its outline as the current path
  function sphereOutline() {
    const toEye = sub(eye, C), d = len(toEye), c = mul(toEye, 1 / d);
    const cc = add(C, mul(c, 1 / d)), rr = Math.sqrt(1 - 1 / (d * d));
    const e1 = norm(cross(c, Math.abs(c[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), e2 = cross(c, e1);
    const ctr = project(C);
    let rad = 0;
    ctx.beginPath();
    for (let k = 0; k <= 96; k++) {
      const t = (k / 96) * 2 * Math.PI;
      const q = project(add(cc, add(mul(e1, rr * Math.cos(t)), mul(e2, rr * Math.sin(t)))));
      if (!q) continue;
      rad = Math.max(rad, Math.hypot(q[0] - ctr[0], q[1] - ctr[1]));
      k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]);
    }
    ctx.closePath();
    return { x: ctr[0], y: ctr[1], r: rad };
  }
  function drawSphere() {
    const c = norm(sub(eye, C));
    sphereScreen = sphereOutline();
    const ctr = [sphereScreen.x, sphereScreen.y], rad = sphereScreen.r;
    // light from upper left, toward the viewer
    const L = norm(add(add(mul(c, 1.2), mul(up, 0.9)), mul(rgt, -0.7)));
    const hl = project(add(C, L)) || ctr;
    const g = ctx.createRadialGradient(hl[0], hl[1], rad * 0.04, ctr[0], ctr[1], rad * 1.02);
    g.addColorStop(0, "rgba(250,250,250,0.9)");
    g.addColorStop(0.22, "rgba(205,205,207,0.88)");
    g.addColorStop(0.75, "rgba(150,150,154,0.9)");
    g.addColorStop(1, "rgba(98,98,104,0.92)");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = "rgba(70,70,76,0.6)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  let sphereScreen = { x: 0, y: 0, r: 0 };

  /* ---------- render ---------- */
  function draw() {
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    setupCamera();
    ctx.lineCap = ctx.lineJoin = "round";
    const lw = Math.max(1.6, Math.min(3.2, W / 260));
    const earth = current >= EARTH; // Earth or the colour sphere
    glCanvas.hidden = !earth;
    if (earth) {
      ctx.clearRect(0, 0, W, H);
      const toEyeC = norm(sub(eye, C));
      const light = norm(add(add(mul(toEyeC, 1.2), mul(up, 0.9)), mul(rgt, -0.7)));
      sphereScreen = sphereOutline();
      if (current === EARTH && !earthReady) return;
      drawEarth(light);
      handles.S = handles.P = null;
      if (current === COLORS) return; // just the colours: no outline, ray or points
      // faint outline of the globe
      sphereOutline();
      ctx.strokeStyle = "rgba(90,90,96,0.45)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // one ray from N through a point S on the Earth (fixed to the globe) to its image P on the plane
      if (!earthPt) earthPt = matTVec(R, norm(add(add(mul(toEyeC, 0.8), mul(rgt, 0.3)), [0, 0, -0.45])));
      const S = add(C, matVec(R, earthPt)), P = stereo(S);
      const showP = Math.hypot(P[0], P[1]) <= LIM;
      if (showP) {
        const pts = [];
        for (let k = 0; k <= 80; k++) pts.push(add(N, mul(sub(P, N), k / 80)));
        strokeRuns(runs(pts, true), false, COL.ray, lw * 0.75);
      }
      const balls = [{ p: N, r: 1.68 * lw, rgb: POLE_RGB }, { p: S, r: 1.6 * lw, rgb: NUB_RGB }];
      if (showP) balls.push({ p: P, r: 1.6 * lw, rgb: NUB_RGB });
      for (const b of balls) { b.q = project(b.p); b.z = dot(sub(b.p, eye), fwd); }
      balls.filter((b) => b.q && b.z > 0.1).sort((a, b) => b.z - a.z).forEach((b) => { const t = traceBall(b, light, toEyeC); blit(t, t.vis); });
      handles.S = !hidden(S) && project(S);
      handles.P = showP && !hidden(P) && project(P);
      // light halo so the draggable points read against the map
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = 1.5;
      for (const q of [handles.S, handles.P]) if (q) { ctx.beginPath(); ctx.arc(q[0], q[1], 1.6 * lw + 1.5, 0, 2 * Math.PI); ctx.stroke(); }
      return;
    }
    ctx.fillStyle = COL.bg;
    ctx.fillRect(0, 0, W, H);

    const V = poly.verts.map((v) => matVec(R, v));
    const arcs = [], planes = [], rays = [];
    const nArc = poly.edges.length > 60 ? 70 : 140;
    for (const [i, j] of poly.edges) {
      const unit = slerpArc(V[i], V[j], nArc);
      arcs.push(...runs(unit.map((u) => add(C, u))));
      planes.push(...runs(unit.map((u) => {
        const p = stereo(add(C, u));
        return Math.hypot(p[0], p[1]) > LIM ? null : p;
      })));
    }
    for (const v of V) {
      const s = add(C, v), p = stereo(s);
      if (Math.hypot(p[0], p[1]) > LIM || 2 - s[2] < 1e-3) continue;
      const pts = [];
      for (let k = 0; k <= 60; k++) pts.push(add(N, mul(sub(p, N), k / 60)));
      const rs = runs(pts, true);
      if (rs.length) rays.push(rs);
    }
    const many = V.length > 24, rayW = lw * (many ? 0.45 : 0.6);
    // little balls: north pole, and vertex nubs on the sphere and on the plane (nub diameter ≈ 1.3 × line width)
    const nubR = 1.3 * lw, balls = [{ p: N, r: 1.68 * lw, rgb: POLE_RGB }];
    for (const v of V) {
      const s = add(C, v), p = stereo(s);
      balls.push({ p: s, r: nubR, rgb: NUB_RGB });
      if (Math.hypot(p[0], p[1]) <= LIM) balls.push({ p, r: nubR, rgb: NUB_RGB });
    }
    const toEyeC = norm(sub(eye, C));
    const light = norm(add(add(mul(toEyeC, 1.2), mul(up, 0.9)), mul(rgt, -0.7)));
    for (const b of balls) { b.q = project(b.p); b.z = dot(sub(b.p, eye), fwd); }
    const traced = balls.filter((b) => b.q && b.z > 0.1).sort((a, b) => b.z - a.z).map((b) => traceBall(b, light, toEyeC));

    // pass 1: what the sphere hides, faintly
    ctx.globalAlpha = 0.28;
    strokeRuns(planes, true, COL.curve, lw);
    for (const rs of rays) strokeRuns(rs, true, COL.ray, rayW);
    strokeRuns(arcs, true, COL.curve, lw);
    for (const t of traced) blit(t, t.hid);
    ctx.globalAlpha = 1;

    drawSphere();

    // rays inside the sphere, seen through the glass
    ctx.globalAlpha = 0.4;
    for (const rs of rays) strokeRuns(rs, "in", COL.ray, rayW);
    ctx.globalAlpha = 1;

    // pass 2: visible
    strokeRuns(planes, false, COL.curve, lw);
    strokeRuns(arcs, false, COL.curve, lw);
    if (many) ctx.globalAlpha = 0.6;
    for (const rs of rays) strokeRuns(rs, false, COL.ray, rayW);
    ctx.globalAlpha = 1;
    for (const t of traced) blit(t, t.vis);
  }

  /* ---------- sizing ---------- */
  // Canvas size follows the host's actual width and the current pixel ratio. Shape changes
  // smoothly with width (no breakpoint jump), so a scrollbar appearing can't make it flip back and forth.
  let DPR = 0;
  function resize() {
    const rect = host.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width) || 600);
    const k = Math.min(1, Math.max(0, (w - 400) / 300)); // 0 on phones … 1 on wide screens
    // standalone: the canvas is the whole window; embedded: its height follows the width
    const h = standalone ? Math.max(200, Math.round(rect.height) || 600) : Math.round(Math.min(640, Math.max(300, w * (0.95 - 0.35 * k))));
    const dpr = window.devicePixelRatio || 1;
    if (w === W && h === H && dpr === DPR) return;
    W = w; H = h; DPR = dpr;
    closePalette();
    layoutBar();
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = H + "px";
    // fit about ±(4.2…6.2) × ±(4.2…3.6) scene units at distance 11
    F = Math.min(W / 2 / (4.2 + 2 * k), H / 2 / (4.2 - 0.6 * k)) * 11;
    // look down a little more on tall windows so the plane's horizon stays above the top edge
    cam.pitch = Math.min(1.2, Math.max(0.42, Math.atan((H / 2 + 12) / F)));
    draw();
  }
  let resizeQueued = false;
  const queueResize = () => {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => { resizeQueued = false; resize(); });
  };
  // pixel-ratio changes (browser zoom, moving to another monitor) don't resize the host
  (function watchDpr() {
    const mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    const on = () => { mq.removeEventListener("change", on); queueResize(); watchDpr(); };
    mq.addEventListener("change", on);
  })();
  window.addEventListener("resize", queueResize);
  // the WordPress embed opens on the octahedron
  if (!standalone) {
    current = 2;
    poly = build(POLYS[2][1]);
    buttons.forEach((x, j) => x.setAttribute("aria-pressed", j === 2));
  }
  new ResizeObserver(queueResize).observe(host);
  resize();

  /* ---------- interaction: the view is fixed. Dragging rotates the polyhedron / globe;
     in Earth mode the ray's two points can be dragged on the globe and on the plane. ---------- */
  let dragId = null, lastPt = null, dragWhat = null, lastPlane = null;
  /* inertia: recent drag steps as sphere rotations (world-frame rotation vectors, axis * angle).
     Plane drags are measured the same way -- as the rotation of the sphere they cause -- so the coast
     continues that rotation, not a flat slide of the plane. */
  let samples = [], omega = null, coastT = 0;
  const FRICTION = 2.2; // 1/s: angular speed decays like exp(-FRICTION t)
  function rotate(k, t) {
    R = orthonormalize(matMul(axisAngle(k, t), R));
    const now = performance.now(), u = norm(k);
    samples.push({ t: now, v: mul(u, t) });
    while (samples.length && now - samples[0].t > 120) samples.shift();
  }
  function coast(t) {
    if (!omega) return;
    const dt = Math.min(0.05, (t - coastT) / 1000);
    coastT = t;
    const w = len(omega);
    if (w < 0.02) { omega = null; return; }
    R = orthonormalize(matMul(axisAngle(omega, w * dt), R));
    omega = mul(omega, Math.exp(-FRICTION * dt));
    draw();
    requestAnimationFrame(coast);
  }
  const screenRay = (x, y) => norm(add(add(mul(fwd, F), mul(rgt, x - W / 2)), mul(up, CY - y)));
  function handleAt(x, y) {
    if (current < EARTH) return null;
    const near = (q) => q && Math.hypot(q[0] - x, q[1] - y) < 14;
    return near(handles.S) ? "S" : near(handles.P) ? "P" : null;
  }
  // point of the plane z=0 under the pointer (within the drawn region), or null
  function planeAt(x, y) {
    const d = screenRay(x, y);
    if (d[2] > -1e-4) return null;
    const P = add(eye, mul(d, -eye[2] / d[2]));
    return Math.hypot(P[0], P[1]) <= LIM ? P : null;
  }
  // inverse stereographic projection: plane point -> unit vector from the sphere's center
  function invStereo(P) {
    const s = 4 / (P[0] * P[0] + P[1] * P[1] + 4);
    return [s * P[0], s * P[1], 1 - 2 * s];
  }
  function onSphere(x, y) {
    const d = screenRay(x, y), oc = sub(eye, C), b = dot(oc, d);
    return b * b - dot(oc, oc) + 1 >= 0;
  }
  function dragPoint(x, y) {
    const d = screenRay(x, y);
    let n;
    if (dragWhat === "S") {
      // front surface of the globe under the pointer, or the nearest point on its rim
      const oc = sub(eye, C), b = dot(oc, d), disc = b * b - dot(oc, oc) + 1;
      n = disc >= 0 ? norm(sub(add(eye, mul(d, -b - Math.sqrt(disc))), C)) : norm(sub(add(eye, mul(d, -b)), C));
    } else {
      if (d[2] > -1e-4) return;
      let P = add(eye, mul(d, -eye[2] / d[2]));
      const r = Math.hypot(P[0], P[1]), cap = LIM * 0.9;
      if (r > cap) P = mul(P, cap / r);
      n = invStereo(P);
    }
    earthPt = matTVec(R, n);
    draw();
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (dragId !== null) return;
    spinning = false;
    omega = null;
    samples = [];
    if (picking) return; // the eyedropper's click is handled below
    dragId = e.pointerId;
    lastPt = [e.offsetX, e.offsetY];
    dragWhat = handleAt(e.offsetX, e.offsetY);
    if (!dragWhat) {
      // grabbing the plane (not the sphere): keep the grabbed point of the projected image under the pointer
      const P = !onSphere(e.offsetX, e.offsetY) && planeAt(e.offsetX, e.offsetY);
      dragWhat = P ? "plane" : "rotate";
      if (P) lastPlane = invStereo(P);
    }
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("drag");
  });
  canvas.addEventListener("click", (e) => { if (picking) copyColorAt(e); });
  canvas.addEventListener("pointermove", (e) => {
    if (dragId === null) {
      if (picking) return;
      canvas.style.cursor = handleAt(e.offsetX, e.offsetY) ? "move" : "";
      return;
    }
    if (e.pointerId !== dragId) return;
    if (dragWhat === "plane") {
      // rotate the sphere so the grabbed sphere point moves to the preimage of the pointer's plane point;
      // its stereographic image then stays exactly under the pointer
      const P = planeAt(e.offsetX, e.offsetY);
      if (!P) return;
      const a = lastPlane, b = invStereo(P), k = cross(a, b), sn = len(k);
      lastPlane = b;
      if (sn < 1e-12) return;
      rotate(k, Math.atan2(sn, dot(a, b)));
      draw();
      return;
    }
    if (dragWhat !== "rotate") return dragPoint(e.offsetX, e.offsetY);
    const dx = e.offsetX - lastPt[0], dy = e.offsetY - lastPt[1];
    lastPt = [e.offsetX, e.offsetY];
    const drag = add(mul(rgt, dx), mul(up, -dy)), m = len(drag);
    if (m === 0) return;
    const toEye = norm(sub(eye, C));
    rotate(cross(toEye, drag), m / sphereScreen.r);
    draw();
  });
  const end = (e) => {
    if (e.pointerId !== dragId) return;
    dragId = null;
    canvas.classList.remove("drag");
    // release: coast at the drag's recent angular velocity, unless the pointer had come to rest
    const now = performance.now();
    if ((dragWhat === "plane" || dragWhat === "rotate") && e.type === "pointerup" && samples.length > 1 &&
        now - samples[samples.length - 1].t < 60) {
      let v = [0, 0, 0];
      for (let i = 1; i < samples.length; i++) v = add(v, samples[i].v);
      const span = (samples[samples.length - 1].t - samples[0].t) / 1000;
      if (span > 0.008) {
        omega = mul(v, 1 / span);
        const w = len(omega), cap = 12; // rad/s
        if (w > cap) omega = mul(omega, cap / w);
        coastT = now;
        requestAnimationFrame(coast);
      }
    }
    samples = [];
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);

  /* ---------- gentle spin until first touch ---------- */
  const spinAxis = [0.25, 0.4, 1];
  let last = performance.now();
  function tick(t) {
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    if (spinning) {
      R = orthonormalize(matMul(axisAngle(spinAxis, dt * 0.25), R));
      draw();
      requestAnimationFrame(tick);
    }
  }
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) requestAnimationFrame(tick);
})();
