/* Stereographic projection demo — single source.
   Renders into <div id="cgs-stereo"></div>. Vanilla JS + canvas 2D, no dependencies.
   A unit sphere rests on the plane z=0 (south pole at the origin); the north pole N=(0,0,2)
   is the centre of projection. A polyhedron is projected radially onto the sphere (edges become
   great-circle arcs) and then stereographically onto the plane (arcs become circular arcs).
   The sphere, plane and viewpoint are fixed; dragging anywhere rotates the polyhedron. */
(function () {
  "use strict";
  const host = document.getElementById("cgs-stereo");
  if (!host || host.dataset.ready) return;
  host.dataset.ready = "1";

  const COL = {
    bg: "#f2f9d9",
    curve: "#3b1b5e",
    ray: "#2a8c8f",
  };

  /* ---------- styles (scoped) ---------- */
  const style = document.createElement("style");
  style.textContent = `
#cgs-stereo{background:${COL.bg};border-radius:10px;overflow:hidden;font:14px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;color:${COL.curve};max-width:100%}
#cgs-stereo canvas{display:block;width:100%;touch-action:none;cursor:grab}
#cgs-stereo canvas.drag{cursor:grabbing}
#cgs-stereo .bar{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;padding:8px 12px 12px}
#cgs-stereo button{font:inherit;font-size:13px;padding:5px 11px;border-radius:999px;border:1.5px solid ${COL.curve};background:transparent;color:${COL.curve};cursor:pointer;margin:0;line-height:1.3;text-transform:none;letter-spacing:0;box-shadow:none}
#cgs-stereo button[hidden]{display:none}
#cgs-stereo button:hover{background:rgba(59,27,94,.08)}
#cgs-stereo button[aria-pressed=true]{background:${COL.curve};color:${COL.bg}}
#cgs-stereo button:focus-visible{outline:2px solid ${COL.ray};outline-offset:2px}`;
  document.head.appendChild(style);

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-label", "Stereographic projection of a polyhedron from a sphere onto a plane");
  const bar = document.createElement("div");
  bar.className = "bar";
  host.append(canvas, bar);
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
  const LIM = 40; // plane points farther than this are dropped
  let poly = build(POLYS[4][1]);
  let current = 4;
  let R = matMul(axisAngle([1, 0.3, 0], 0.5), axisAngle([0, 0, 1], 0.3)); // generic start: no vertex at N
  // fixed viewpoint (matches the reference drawing)
  const cam = { yaw: -1.25, pitch: 0.42, dist: 11, target: [0, 0.3, 0.55] };
  let spinning = true;
  let W = 0, H = 0, F = 1, eye, fwd, rgt, up;

  /* ---------- buttons ---------- */
  const buttons = POLYS.map(([name], i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = name;
    b.setAttribute("aria-pressed", i === current);
    b.onclick = () => {
      current = i;
      poly = build(POLYS[i][1]);
      buttons.forEach((x, j) => x.setAttribute("aria-pressed", j === i));
      draw();
    };
    // embedded (WordPress block): the last two polyhedra are only on the standalone page
    if (!host.hasAttribute("data-standalone") && i >= POLYS.length - 2) b.hidden = true;
    bar.appendChild(b);
    return b;
  });

  /* ---------- camera ---------- */
  function setupCamera() {
    const cp = Math.cos(cam.pitch);
    eye = add(cam.target, mul([cp * Math.cos(cam.yaw), cp * Math.sin(cam.yaw), Math.sin(cam.pitch)], cam.dist));
    fwd = norm(sub(cam.target, eye));
    rgt = norm(cross(fwd, [0, 0, 1]));
    up = cross(rgt, fwd);
  }
  function project(p) {
    const v = sub(p, eye), z = dot(v, fwd);
    if (z < 0.05) return null;
    return [W / 2 + (F * dot(v, rgt)) / z, H / 2 - (F * dot(v, up)) / z];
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
  function runs(pts) {
    const out = [];
    let cur = null;
    for (const p of pts) {
      const q = p && project(p);
      if (!q) { cur = null; continue; }
      const h = hidden(p);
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
            const sx = (x0 + i + (a + 0.5) / 3) / dpr - W / 2, sy = H / 2 - (y0 + j + (c + 0.5) / 3) / dpr;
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

  function drawSphere() {
    const toEye = sub(eye, C), d = len(toEye), c = mul(toEye, 1 / d);
    // silhouette circle on the sphere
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
    sphereScreen = { x: ctr[0], y: ctr[1], r: rad };
  }
  let sphereScreen = { x: 0, y: 0, r: 0 };

  /* ---------- render ---------- */
  function draw() {
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = COL.bg;
    ctx.fillRect(0, 0, W, H);
    setupCamera();
    ctx.lineCap = ctx.lineJoin = "round";
    const lw = Math.max(1.6, Math.min(3.2, W / 260));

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
      const rs = runs(pts);
      if (rs.length) rays.push(rs);
    }
    const many = V.length > 24, rayW = lw * (many ? 0.45 : 0.6);
    // little balls: north pole, and vertex nubs on the sphere and on the plane (nub diameter ≈ 1.3 × line width)
    const nubR = 0.65 * lw, balls = [{ p: N, r: 1.68 * lw, rgb: POLE_RGB }];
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

    // pass 2: visible
    strokeRuns(planes, false, COL.curve, lw);
    strokeRuns(arcs, false, COL.curve, lw);
    if (many) ctx.globalAlpha = 0.6;
    for (const rs of rays) strokeRuns(rs, false, COL.ray, rayW);
    ctx.globalAlpha = 1;
    for (const t of traced) blit(t, t.vis);
  }

  /* ---------- sizing ---------- */
  function resize() {
    const w = host.clientWidth || 600;
    const narrow = w < 600;
    const h = Math.round(narrow ? Math.min(w * 0.95, 520) : Math.max(300, Math.min(w * 0.6, 640)));
    if (w === W && h === H) return;
    W = w; H = h;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.height = H + "px";
    F = Math.min((W / 2) / (narrow ? 4.2 : 6.2), (H / 2) / (narrow ? 4.2 : 3.6)) * 11; // fits roughly ±6.2 × ±3.6 units (±4.2 square on phones) at distance 11
    draw();
  }
  new ResizeObserver(resize).observe(host);
  resize();

  /* ---------- interaction: the view is fixed; dragging only rotates the polyhedron ---------- */
  let dragId = null, lastPt = null;
  canvas.addEventListener("pointerdown", (e) => {
    if (dragId !== null) return;
    spinning = false;
    dragId = e.pointerId;
    lastPt = [e.offsetX, e.offsetY];
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("drag");
  });
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerId !== dragId) return;
    const dx = e.offsetX - lastPt[0], dy = e.offsetY - lastPt[1];
    lastPt = [e.offsetX, e.offsetY];
    const drag = add(mul(rgt, dx), mul(up, -dy)), m = len(drag);
    if (m === 0) return;
    const toEye = norm(sub(eye, C));
    R = orthonormalize(matMul(axisAngle(cross(toEye, drag), m / sphereScreen.r), R));
    draw();
  });
  const end = (e) => {
    if (e.pointerId !== dragId) return;
    dragId = null;
    canvas.classList.remove("drag");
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
