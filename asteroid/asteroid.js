/* Uforiya asteroid page (uforiya.com/asteroid), mission control view
   One canvas: twinkling stars, a wireframe planet and an orbiting asteroid belt.
   Click or hold on the belt to lock on and send rocks into the planet. F toggles fullscreen.
   Left alone for 20s it fires on its own, for studio screens.
   Self-contained: nothing here is shared with the other pages. */
(() => {
  const canvas = document.getElementById('space');
  const ctx = canvas.getContext('2d');
  const TAU = Math.PI * 2;
  const TILT = -0.14, CT = Math.cos(TILT), ST = Math.sin(TILT);
  const IDLE_AUTO_MS = 20000;
  const IDLE_UI_MS = 3000;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ORBIT = reduceMotion ? 0.03 : 0.075;

  let W = 0, H = 0, D = 1, cx = 0, cy = 0, R = 0, rx = 0, ry = 0, sc = 1, ui = 1;
  let stars = [], rocks = [], shots = [], fx = [], craters = [], respawn = [], locks = [];
  let shake = 0, hits = 0, T = 0, last = performance.now();
  let lastInput = performance.now(), nextAuto = 0, hold = null, pointer = null, isIdle = false;
  let gridPath = null;

  const rnd = (a, b) => a + Math.random() * (b - a);
  const wrapAngle = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

  // ---- Geometry

  // Point on the belt at angle a, f = distance across the belt (1 = middle)
  function beltPoint(a, f, yj) {
    const lx = Math.cos(a) * rx * f, ly = Math.sin(a) * ry * f + (yj || 0);
    return [cx + lx * CT - ly * ST, cy + lx * ST + ly * CT];
  }
  const rockPos = k => beltPoint(k.a, k.f, k.yj);

  // Angle on the belt under a screen point, or null if the point isn't on the belt
  function beltHit(px, py) {
    const dx = px - cx, dy = py - cy;
    const lx = dx * CT + dy * ST, ly = -dx * ST + dy * CT;
    const u = lx / rx, v = ly / ry, d = Math.hypot(u, v);
    if (d < 0.7 || d > 1.32) return null;
    const a = Math.atan2(v, u);
    if (Math.sin(a) < 0 && Math.hypot(dx, dy) < R) return null;   // that part is behind the planet
    return a;
  }

  function makeRock(a, fadeIn) {
    const pts = [];
    for (let i = 0; i < 7; i++) pts.push(rnd(0.62, 1.12));
    const f = rnd(0.82, 1.18);
    return {
      a, f, pts,
      yj: rnd(-1, 1) * ry * 0.09,
      s: Math.max(0.9, rnd(1.1, 3.3) * sc * (Math.random() < 0.08 ? 1.7 : 1)),
      rot: rnd(0, TAU), spin: rnd(-1.6, 1.6),
      al: fadeIn ? 0 : 1,
      w: ORBIT / Math.pow(f, 1.5)   // inner rocks orbit faster
    };
  }

  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    D = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * D); canvas.height = Math.round(H * D);
    cx = W / 2; cy = H * 0.43;
    rx = Math.min(W * 0.41, H * 0.74);
    ry = rx * 0.26;
    R = ry * 0.8;
    sc = rx / 272;
    ui = Math.min(1.6, Math.max(0.8, sc));
    build();
  }

  function build() {
    stars = [];
    const n = Math.min(1400, Math.round(W * H / 1300));
    for (let i = 0; i < n; i++) {
      stars.push({
        x: Math.random() * W, y: Math.random() * H,
        r: rnd(0.3, 0.95) * (Math.random() < 0.06 ? 1.7 : 1),
        a: rnd(0.25, 0.85), tw: rnd(0.6, 2.6), ph: rnd(0, TAU),
        k: Math.random() < 0.35 ? 0.5 : 0.12   // about a third twinkle strongly
      });
    }
    rocks = [];
    const count = Math.round(340 * Math.min(1.8, Math.max(0.7, sc)));
    for (let i = 0; i < count; i++) rocks.push(makeRock(rnd(0, TAU)));
    shots = []; fx = []; craters = []; respawn = []; locks = [];
    buildGrid();
  }

  // Faint grid behind everything
  function buildGrid() {
    gridPath = new Path2D();
    const gs = 48 * ui;
    for (let x = (W / 2) % gs; x < W; x += gs) { gridPath.moveTo(x + 0.5, 0); gridPath.lineTo(x + 0.5, H); }
    for (let y = (H / 2) % gs; y < H; y += gs) { gridPath.moveTo(0, y + 0.5); gridPath.lineTo(W, y + 0.5); }
  }

  // ---- Firing

  // Send the rocks nearest angle a into the planet
  function fire(a, max) {
    const cand = [];
    for (const k of rocks) {
      if (k.al < 0.5) continue;   // still fading back in
      const da = Math.abs(wrapAngle(k.a - a));
      if (da > 0.42) continue;
      const [x, y] = rockPos(k);
      if (Math.sin(k.a) < 0 && Math.hypot(x - cx, y - cy) < R * 1.02) continue;   // hidden behind the planet
      cand.push([da, k, x, y]);
    }
    cand.sort((p, q) => p[0] - q[0]);
    const pick = cand.slice(0, max);
    if (!pick.length) return;
    const lock = beltPoint(a, 1);
    locks.push({ x: lock[0], y: lock[1], t: 0 });   // lock-on brackets
    pick.forEach(([, k, x, y], i) => {
      rocks.splice(rocks.indexOf(k), 1);
      respawn.push({ a: k.a, w: k.w, born: T, at: T + rnd(2.5, 5.5) });   // the gap fills back in
      // Keep some orbital speed so they curve in instead of flying straight
      const tx0 = -Math.sin(k.a) * rx, ty0 = Math.cos(k.a) * ry;
      const tvx = tx0 * CT - ty0 * ST, tvy = tx0 * ST + ty0 * CT, tl = Math.hypot(tvx, tvy) || 1;
      let nx = x - cx, ny = y - cy;
      const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      // Front rocks hit the face of the planet, back rocks hit near the top edge
      const depth = Math.sin(k.a) >= 0 ? rnd(0.25, 0.78) : rnd(0.8, 0.94);
      const sp = rnd(40, 80) * sc;
      shots.push({
        x, y, k, t: 0, trail: [],
        vx: tvx / tl * sp - nx * 20 * sc, vy: tvy / tl * sp - ny * 20 * sc,
        tx: cx + nx * R * depth, ty: cy + ny * R * depth,
        delay: 0.42 + i * 0.045   // lock on first
      });
    });
  }

  function addFx(o) { o.max = o.life; fx.push(o); }

  // Impact: shockwave rings, line debris and a readout
  function boom(s) {
    hits++;
    const x = s.tx, y = s.ty, z = s.k.s / sc;
    let nx = x - cx, ny = y - cy;
    const nl = Math.hypot(nx, ny);
    if (nl < R * 0.15) { const r = rnd(0, TAU); nx = Math.cos(r); ny = Math.sin(r); } else { nx /= nl; ny /= nl; }
    const out = Math.atan2(ny, nx);
    if (!reduceMotion) shake = Math.min(3, shake + 0.5 * z);
    craters.push({ x, y, r: z * sc * 2.4, life: 3, max: 3 });
    addFx({ t: 'ring', x, y, r: z * sc, v: 90 * sc, life: 0.9, c: '155,127,247' });
    addFx({ t: 'ring', x, y, r: z * sc, v: 50 * sc, life: 1.1, c: '233,230,255' });
    addFx({ t: 'flash', x, y, r: z * sc * 5, life: 0.18 });
    for (let i = 0; i < 9; i++) {
      const a = out + rnd(-1.4, 1.4), v = rnd(50, 150) * sc;
      addFx({ t: 'seg', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, len: rnd(2, 6) * sc, ang: rnd(0, TAU), spin: rnd(-8, 8), life: rnd(0.5, 1) });
    }
    addFx({
      t: 'lbl', ox: x, oy: y, x: x + 14 * ui, y: y - 12 * ui, life: 2.6,
      s: `IMPACT ${String(hits).padStart(2, '0')} · ${(3 + Math.random() * 4).toFixed(1)} KM/S`
    });
  }

  // ---- Drawing

  const hudFont = () => Math.round(Math.min(18, Math.max(11, H * 0.014)));

  function polyPath(k, s) {
    const n = k.pts.length;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, r = k.pts[i] * s;
      if (i) ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); else ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
  }

  function drawRock(x, y, k, al, back) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(k.rot);
    polyPath(k, k.s);
    ctx.strokeStyle = `rgba(233,230,255,${(back ? 0.32 : 0.8) * al})`;
    ctx.lineWidth = 0.8; ctx.stroke();
    ctx.restore();
  }

  function drawBackground() {
    ctx.fillStyle = '#05060a';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(155,127,247,.05)'; ctx.lineWidth = 1; ctx.stroke(gridPath);
  }

  function drawStars() {
    ctx.fillStyle = '#ffffff';
    for (const s of stars) {
      const tw = 1 - s.k + s.k * Math.sin(T * s.tw + s.ph);
      ctx.globalAlpha = s.a * Math.max(0, tw);
      if (s.r < 0.8) ctx.fillRect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
      else { ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
  }

  // Mission control: dashed belt edges and degree ticks
  function drawGuides(a0, a1, al) {
    ctx.save();
    ctx.strokeStyle = `rgba(155,127,247,${al})`; ctx.lineWidth = 1;
    ctx.setLineDash([2 * ui, 5 * ui]);
    for (const f of [0.76, 1.24]) { ctx.beginPath(); ctx.ellipse(cx, cy, rx * f, ry * f, TILT, a0, a1); ctx.stroke(); }
    ctx.setLineDash([]);
    ctx.beginPath();
    for (let a = a0; a < a1 - 0.01; a += Math.PI / 18) {
      const [x1, y1] = beltPoint(a, 1.28), [x2, y2] = beltPoint(a, 1.33);
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Mission control: wireframe planet, meridians turning slowly
  function drawWirePlanet() {
    const va = 0.38, ca = Math.cos(va), sa = Math.sin(va);
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(TILT);
    ctx.fillStyle = '#06060c'; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
    const front = new Path2D(), back = new Path2D();
    const line = fn => {
      let px = 0, py = 0;
      for (let i = 0; i <= 48; i++) {
        const [x, y, z] = fn(i / 48), Y = y * ca - z * sa, Z = y * sa + z * ca;
        if (i) { const p = Z > 0 ? front : back; p.moveTo(px, py); p.lineTo(x, Y); }
        px = x; py = Y;
      }
    };
    for (let j = -2; j <= 2; j++) {
      const la = j * Math.PI / 6;
      line(u => { const q = u * TAU; return [R * Math.cos(la) * Math.sin(q), R * Math.sin(la), R * Math.cos(la) * Math.cos(q)]; });
    }
    for (let j = 0; j < 12; j++) {
      const lo = j * Math.PI / 6 + T * 0.12;
      line(u => { const l = (u - 0.5) * Math.PI; return [R * Math.cos(l) * Math.sin(lo), R * Math.sin(l), R * Math.cos(l) * Math.cos(lo)]; });
    }
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = 'rgba(155,127,247,.1)'; ctx.stroke(back);
    ctx.strokeStyle = 'rgba(155,127,247,.42)'; ctx.stroke(front);
    ctx.strokeStyle = 'rgba(155,127,247,.9)'; ctx.lineWidth = 1.2 * ui;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  function drawCraters() {
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();
    ctx.lineWidth = 1;
    for (const c of craters) {
      const q = c.life / c.max, r = c.r * (1 + (1 - q) * 0.5);
      ctx.strokeStyle = `rgba(233,230,255,${q * 0.8})`;
      ctx.beginPath(); ctx.arc(c.x, c.y, r * 0.6, 0, TAU);
      ctx.moveTo(c.x - r * 1.6, c.y); ctx.lineTo(c.x - r, c.y);
      ctx.moveTo(c.x + r, c.y); ctx.lineTo(c.x + r * 1.6, c.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawShots() {
    ctx.lineWidth = 1;
    for (const s of shots) {
      const tr = s.trail;
      for (let i = 2; i < tr.length; i += 2) {
        ctx.strokeStyle = `rgba(155,127,247,${i / tr.length * 0.7})`;
        ctx.beginPath(); ctx.moveTo(tr[i - 2], tr[i - 1]); ctx.lineTo(tr[i], tr[i + 1]); ctx.stroke();
      }
      drawRock(s.x, s.y, s.k, 1, false);
    }
  }

  function drawFx() {
    const font = `500 ${hudFont()}px "JetBrains Mono", monospace`;
    ctx.lineWidth = 1;
    for (const f of fx) {
      const q = Math.max(0, f.life / f.max);
      if (f.t === 'flash') {
        ctx.fillStyle = `rgba(233,230,255,${q * 0.5})`;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill();
      } else if (f.t === 'ring') {
        ctx.strokeStyle = `rgba(${f.c},${q})`;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.stroke();
      } else if (f.t === 'seg') {
        const dx = Math.cos(f.ang) * f.len, dy = Math.sin(f.ang) * f.len;
        ctx.strokeStyle = `rgba(233,230,255,${q})`;
        ctx.beginPath(); ctx.moveTo(f.x - dx, f.y - dy); ctx.lineTo(f.x + dx, f.y + dy); ctx.stroke();
      } else if (f.t === 'lbl') {
        const al = Math.min(1, (f.max - f.life) / 0.15) * Math.min(1, f.life / 0.6);
        ctx.strokeStyle = `rgba(155,127,247,${al * 0.7})`;
        ctx.beginPath(); ctx.moveTo(f.ox, f.oy); ctx.lineTo(f.x - 3, f.y + 4); ctx.stroke();
        ctx.font = font; ctx.fillStyle = `rgba(233,230,255,${al})`;
        ctx.textBaseline = 'bottom'; ctx.textAlign = 'left';
        ctx.fillText(f.s, f.x, f.y);
      }
    }
  }

  // Mission control: lock-on brackets, predicted paths, hover reticle
  function drawTargeting() {
    ctx.lineWidth = 1.2;
    for (const L of locks) {
      const q = Math.min(1, L.t / 0.28), sz = (30 - 16 * q) * ui, c = sz * 0.4;
      const al = L.t < 0.5 ? 1 : Math.max(0, 1 - (L.t - 0.5) / 0.15);
      ctx.strokeStyle = `rgba(155,127,247,${al})`;
      ctx.beginPath();
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const x = L.x + a * sz, y = L.y + b * sz;
        ctx.moveTo(x, y - b * c); ctx.lineTo(x, y); ctx.lineTo(x - a * c, y);
      }
      ctx.stroke();
    }
    ctx.lineWidth = 1;
    ctx.setLineDash([3 * ui, 4 * ui]);
    ctx.strokeStyle = 'rgba(155,127,247,.55)';
    for (const s of shots) {
      if (s.delay <= 0) continue;
      ctx.beginPath(); ctx.moveTo(s.x, s.y);
      ctx.quadraticCurveTo(s.x + s.vx * 0.6, s.y + s.vy * 0.6, s.tx, s.ty); ctx.stroke();
    }
    ctx.setLineDash([]);
    if (pointer && pointer.type === 'mouse' && !hold && !isIdle) {
      const a = beltHit(pointer.x, pointer.y);
      if (a !== null) {
        const [x, y] = beltPoint(a, 1), r = 7 * ui;
        ctx.strokeStyle = 'rgba(233,230,255,.8)';
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
        ctx.moveTo(x - r * 1.8, y); ctx.lineTo(x - r * 1.1, y);
        ctx.moveTo(x + r * 1.1, y); ctx.lineTo(x + r * 1.8, y);
        ctx.moveTo(x, y - r * 1.8); ctx.lineTo(x, y - r * 1.1);
        ctx.moveTo(x, y + r * 1.1); ctx.lineTo(x, y + r * 1.8);
        ctx.stroke();
        ctx.font = `400 ${hudFont()}px "JetBrains Mono", monospace`;
        ctx.fillStyle = 'rgba(233,230,255,.75)'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        ctx.fillText(`SECTOR ${Math.round((a * 180 / Math.PI + 360) % 360)}°`, x + r * 2.4, y);
      }
    }
  }

  function drawHud() {
    const f = hudFont(), pad = Math.min(32, Math.max(14, H * 0.025)), inset = pad + 8, lh = f * 1.6;
    ctx.font = `400 ${f}px "JetBrains Mono", monospace`;
    ctx.fillStyle = 'rgba(233,230,255,.55)';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(`OBJECTS  ${rocks.length + shots.length}`, inset, inset);
    ctx.fillText(`IMPACTS  ${String(hits).padStart(4, '0')}`, inset, inset + lh);
    ctx.textAlign = 'right';
    ctx.fillText(new Date().toTimeString().slice(0, 8), W - inset, inset);
    ctx.fillText(performance.now() - lastInput > IDLE_AUTO_MS ? 'TARGETING  AUTO' : 'TARGETING  MANUAL', W - inset, inset + lh);
    ctx.textAlign = 'left';
    ctx.strokeStyle = 'rgba(155,127,247,.5)'; ctx.lineWidth = 1;
    const L = 16 * ui;
    ctx.beginPath();
    for (const [x, y, a, b] of [[pad, pad, 1, 1], [W - pad, pad, -1, 1], [pad, H - pad, 1, -1], [W - pad, H - pad, -1, -1]]) {
      ctx.moveTo(x, y + L * b); ctx.lineTo(x, y); ctx.lineTo(x + L * a, y);
    }
    ctx.stroke();
  }

  // ---- Loop

  function update(dt, now) {
    const idle = now - lastInput > IDLE_UI_MS;
    if (idle !== isIdle) { isIdle = idle; document.body.classList.toggle('idle', idle); }

    if (now - lastInput > IDLE_AUTO_MS && T > nextAuto) {
      fire(Math.random() < 0.75 ? rnd(0.2, 2.94) : rnd(0, TAU), Math.floor(rnd(4, 9)));   // mostly the front of the belt
      nextAuto = T + rnd(1.6, 4);
    }
    if (hold && T > hold.next) {
      const a = beltHit(hold.x, hold.y);
      if (a !== null) fire(a, 5);
      hold.next = T + 0.24;
    }

    for (const k of rocks) {
      k.a += k.w * dt; if (k.a > TAU) k.a -= TAU;
      k.rot += k.spin * dt;
      if (k.al < 1) k.al = Math.min(1, k.al + dt * 0.7);
    }
    for (let i = respawn.length - 1; i >= 0; i--) {
      const r = respawn[i];
      if (T >= r.at) { rocks.push(makeRock(r.a + r.w * (T - r.born) + rnd(-0.04, 0.04), true)); respawn.splice(i, 1); }
    }
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      if (s.delay > 0) { s.delay -= dt; continue; }
      s.t += dt;
      const dx = s.tx - s.x, dy = s.ty - s.y, d = Math.hypot(dx, dy) || 1;
      const sp = (70 + 560 * s.t * s.t) * sc, steer = Math.min(1, (1.6 + 5 * s.t) * dt);
      s.vx += (dx / d * sp - s.vx) * steer; s.vy += (dy / d * sp - s.vy) * steer;
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.k.rot += s.k.spin * dt * 3;
      s.trail.push(s.x, s.y); if (s.trail.length > 28) s.trail.splice(0, 2);
      if (d < Math.max(4 * sc, Math.hypot(s.vx, s.vy) * dt * 1.4)) { boom(s); shots.splice(i, 1); }
    }
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.life -= dt;
      if (f.life <= 0) { fx.splice(i, 1); continue; }
      if (f.vx !== undefined) {
        const drag = Math.exp(-1.4 * dt);
        f.vx *= drag; f.vy *= drag; f.x += f.vx * dt; f.y += f.vy * dt;
      }
      if (f.t === 'ring') f.r += f.v * dt * (f.life / f.max + 0.2);
      else if (f.t === 'seg') f.ang += f.spin * dt;
      else if (f.t === 'lbl') f.y -= 4 * ui * dt;
    }
    for (let i = craters.length - 1; i >= 0; i--) { craters[i].life -= dt; if (craters[i].life <= 0) craters.splice(i, 1); }
    for (let i = locks.length - 1; i >= 0; i--) { locks[i].t += dt; if (locks[i].t > 0.65) locks.splice(i, 1); }
    shake *= Math.pow(0.02, dt);
  }

  function draw() {
    ctx.setTransform(D, 0, 0, D, 0, 0);
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    drawBackground();
    drawStars();
    ctx.save();
    if (shake > 0.05) ctx.translate(rnd(-1, 1) * shake, rnd(-1, 1) * shake);
    // Back half of the belt, then the planet, then the front half
    drawGuides(Math.PI, TAU, 0.12);
    for (const k of rocks) if (Math.sin(k.a) < 0) { const [x, y] = rockPos(k); drawRock(x, y, k, k.al, true); }
    drawWirePlanet();
    drawCraters();
    drawGuides(0, Math.PI, 0.22);
    for (const k of rocks) if (Math.sin(k.a) >= 0) { const [x, y] = rockPos(k); drawRock(x, y, k, k.al, false); }
    drawShots();
    drawFx();
    drawTargeting();
    ctx.restore();
    drawHud();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden || !W) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now; T += dt;
    update(dt, now);
    draw();
  }

  // ---- Input

  const wake = () => { lastInput = performance.now(); };
  const pointFrom = e => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, type: e.pointerType };
  };

  canvas.addEventListener('pointerdown', e => {
    const p = pointFrom(e); pointer = p;
    const a = beltHit(p.x, p.y);
    if (a === null) return;
    fire(a, 9);
    hold = { x: p.x, y: p.y, next: T + 0.32 };   // keep holding to keep firing
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  });
  canvas.addEventListener('pointermove', e => {
    const p = pointFrom(e); pointer = p;
    if (hold) { hold.x = p.x; hold.y = p.y; }
    canvas.style.cursor = beltHit(p.x, p.y) !== null ? 'pointer' : 'default';
  });
  ['pointerup', 'pointercancel'].forEach(t => canvas.addEventListener(t, () => { hold = null; }));
  canvas.addEventListener('pointerleave', () => { pointer = null; hold = null; });
  window.addEventListener('pointermove', wake);
  window.addEventListener('pointerdown', wake);

  const fsButton = document.getElementById('fullscreen');
  const canFullscreen = !!(document.documentElement.requestFullscreen && document.fullscreenEnabled);
  if (!canFullscreen) fsButton.hidden = true;
  function toggleFullscreen() {
    if (!canFullscreen) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  }
  fsButton.addEventListener('click', toggleFullscreen);

  window.addEventListener('keydown', e => {
    wake();
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.key.toLowerCase() === 'f') toggleFullscreen();
  });

  let resizeTimer = 0;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 150); });
  document.addEventListener('visibilitychange', () => { last = performance.now(); });

  resize();
  requestAnimationFrame(frame);
})();
