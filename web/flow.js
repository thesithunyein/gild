// Gild "money flow" diagram: four stages with rotating wireframe shapes,
// connectors between them, and a gold pulse that follows the money.
(() => {
  const root = document.getElementById("flow");
  if (!root) return;
  const svg = root.querySelector(".flines");
  const cards = [...root.querySelectorAll(".fcard")];
  const ins = [...root.querySelectorAll(".fin .fpill")];
  const outs = [...root.querySelectorAll(".fout .fpill")];
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const NS = "http://www.w3.org/2000/svg";
  const STEP = 2400;

  // ---- shapes: vertices + faces (convex, drawn back to front) ----
  const cube = {
    v: [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]],
    f: [[0,1,2,3],[4,5,6,7],[0,1,5,4],[2,3,7,6],[1,2,6,5],[0,3,7,4]],
  };
  const pyramid = {
    v: [[-1,-0.8,-1],[1,-0.8,-1],[1,-0.8,1],[-1,-0.8,1],[0,1.15,0]],
    f: [[0,1,2,3],[0,1,4],[1,2,4],[2,3,4],[3,0,4]],
  };
  const octa = {
    v: [[1,0,0],[-1,0,0],[0,1.25,0],[0,-1.25,0],[0,0,1],[0,0,-1]],
    f: [[0,2,4],[4,2,1],[1,2,5],[5,2,0],[0,3,4],[4,3,1],[1,3,5],[5,3,0]],
  };
  const coin = (() => {
    const n = 14, v = [], f = [], front = [], back = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      v.push([Math.cos(a) * 1.15, Math.sin(a) * 1.15, 0.26]);
      v.push([Math.cos(a) * 1.15, Math.sin(a) * 1.15, -0.26]);
      front.push(i * 2); back.push(i * 2 + 1);
      const j = (i + 1) % n;
      f.push([i * 2, j * 2, j * 2 + 1, i * 2 + 1]);
    }
    f.push(front, back);
    return { v, f };
  })();
  const shapes = [cube, pyramid, octa, coin];
  const tilt = [0.55, 0.32, 0.4, 0.3];

  const edgesOf = (s) => {
    const seen = new Set(), e = [];
    for (const face of s.f)
      for (let i = 0; i < face.length; i++) {
        const a = face[i], b = face[(i + 1) % face.length];
        const k = a < b ? a + "," + b : b + "," + a;
        if (!seen.has(k)) { seen.add(k); e.push([a, b]); }
      }
    return e;
  };
  shapes.forEach((s) => (s.e = edgesOf(s)));

  const project = (s, ry, rx, w, h, scale) => {
    const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
    return s.v.map(([x, y, z]) => {
      let X = x * cy + z * sy, Z = -x * sy + z * cy;
      let Y = y * cx - Z * sx; Z = y * sx + Z * cx;
      const p = 4 / (4 + Z);
      return [w / 2 + X * scale * p, h / 2 - Y * scale * p, Z];
    });
  };

  // ---- canvases ----
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const LW = 44, LH = 33; // low-res buffer for the active, pixel-art look
  const low = document.createElement("canvas");
  low.width = LW; low.height = LH;
  const lctx = low.getContext("2d");
  const views = cards.map((card) => {
    const cv = card.querySelector(".fcv");
    cv.width = 160 * dpr; cv.height = 120 * dpr;
    return { cv, ctx: cv.getContext("2d"), s: shapes[+cv.dataset.shape], i: +cv.dataset.shape };
  });

  const drawWire = (v, t) => {
    const { ctx, cv, s, i } = v;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    const p = project(s, t * 0.55 + i, tilt[i], 160, 120, 36);
    ctx.strokeStyle = "#BDBDB7"; ctx.lineWidth = 1; ctx.lineJoin = "round";
    ctx.beginPath();
    for (const [a, b] of s.e) { ctx.moveTo(p[a][0], p[a][1]); ctx.lineTo(p[b][0], p[b][1]); }
    ctx.stroke();
  };

  const drawPixel = (v, t) => {
    const { ctx, cv, s, i } = v;
    lctx.clearRect(0, 0, LW, LH);
    const p = project(s, t * 0.55 + i, tilt[i], LW, LH, 10.5);
    const faces = s.f
      .map((f) => ({ f, z: f.reduce((m, k) => m + p[k][2], 0) / f.length }))
      .sort((a, b) => b.z - a.z);
    for (const { f } of faces) {
      const [a, b, c] = f.map((k) => p[k]);
      const nz = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
      const area = Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - a[0], c[1] - a[1]));
      const lit = Math.min(1, nz / area);
      const tones = ["#94701F", "#B8913A", "#D1A64F", "#E9CB7E"];
      lctx.fillStyle = tones[Math.min(3, Math.floor(lit * 4))];
      lctx.beginPath();
      f.forEach((k, n) => (n ? lctx.lineTo(p[k][0], p[k][1]) : lctx.moveTo(p[k][0], p[k][1])));
      lctx.closePath(); lctx.fill();
      lctx.strokeStyle = "#7A5B17"; lctx.lineWidth = 0.6; lctx.stroke();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.imageSmoothingEnabled = false;
    // keep pixels square: scale the 44x33 buffer to fit 160x120
    const k = Math.floor(Math.min(cv.width / LW, cv.height / LH));
    ctx.drawImage(low, (cv.width - LW * k) / 2, (cv.height - LH * k) / 2, LW * k, LH * k);
  };

  // ---- connectors ----
  let groups = [];
  const rel = (el) => {
    const r = el.getBoundingClientRect(), o = root.getBoundingClientRect();
    return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top, cx: (r.left + r.right) / 2 - o.left, cy: (r.top + r.bottom) / 2 - o.top };
  };
  const curve = (x1, y1, x2, y2) => {
    const d = (x2 - x1) * 0.5;
    return `M${x1},${y1} C${x1 + d},${y1} ${x2 - d},${y2} ${x2},${y2}`;
  };
  const mk = (d) => {
    const base = document.createElementNS(NS, "path");
    base.setAttribute("d", d); base.setAttribute("fill", "none");
    base.setAttribute("stroke", "#DADAD5"); base.setAttribute("stroke-width", "1.2");
    const glow = document.createElementNS(NS, "path");
    glow.setAttribute("d", d); glow.setAttribute("fill", "none");
    glow.setAttribute("stroke", "#C49A45"); glow.setAttribute("stroke-width", "2.4");
    glow.setAttribute("stroke-linecap", "round");
    svg.append(base, glow);
    const len = glow.getTotalLength();
    glow.style.strokeDasharray = `0 ${len + 40}`;
    return { glow, len };
  };
  const layout = () => {
    svg.textContent = "";
    if (getComputedStyle(svg).display === "none") { groups = []; return; }
    const c = cards.map(rel);
    groups = [
      ins.map(rel).map((p) => mk(curve(p.r, p.cy, c[0].l, c[0].cy))),
      [mk(`M${c[0].cx},${c[0].b} L${c[1].cx},${c[1].t}`)],
      [mk(curve(c[1].r, c[1].cy, c[2].l, c[2].cy))],
      [mk(`M${c[2].cx},${c[2].b} L${c[3].cx},${c[3].t}`)],
      outs.map(rel).map((p) => mk(curve(c[3].r, c[3].cy, p.l, p.cy))),
    ];
  };

  const pulse = (seg, p) => {
    const L = 36, head = p * (seg.len + L);
    seg.glow.style.strokeDasharray = `${L} ${seg.len + L}`;
    seg.glow.style.strokeDashoffset = `${L - head}`;
  };
  const clear = (seg) => (seg.glow.style.strokeDasharray = `0 ${seg.len + 40}`);

  // ---- loop ----
  let t0 = performance.now(), running = !still, raf = 0;
  const frame = (now) => {
    const el = now - t0, step = Math.floor(el / STEP) % 4, p = (el % STEP) / STEP, t = now / 1000;
    cards.forEach((c, i) => c.classList.toggle("on", i === step));
    ins.forEach((x) => x.classList.toggle("on", step === 0 && p < 0.6));
    outs.forEach((x) => x.classList.toggle("on", step === 3 && p > 0.55));
    views.forEach((v, i) => (i === step ? drawPixel(v, t) : drawWire(v, t)));
    // segment that carries the money in this step
    const live = step === 0 ? [[0, p]] : step === 3 ? (p < 0.5 ? [[3, p * 2]] : [[4, (p - 0.5) * 2]]) : [[step, p]];
    groups.forEach((g, gi) => g.forEach((seg) => {
      const hit = live.find(([k]) => k === gi);
      hit ? pulse(seg, hit[1]) : clear(seg);
    }));
    if (running) raf = requestAnimationFrame(frame);
  };

  const start = () => { if (!running && !still) { running = true; raf = requestAnimationFrame(frame); } };
  const stop = () => { running = false; cancelAnimationFrame(raf); };

  layout();
  addEventListener("resize", () => { layout(); if (still) frame(t0); });
  if (document.fonts) document.fonts.ready.then(layout);
  if (still) { frame(t0); return; }
  new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop())).observe(root);
  raf = requestAnimationFrame(frame);
})();
