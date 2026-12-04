const canvas = document.getElementById("starfield");
const ctx = canvas.getContext("2d");

let stars = [];
let shootingStars = [];
let mouse = { x: -9999, y: -9999 };
let clicks = [];
let scrollY = 0;

/* The final CTA section anchors the ringed planet and the warp trigger.
   Positions are recalculated every frame from its bounding box, so they
   scroll with the page while the canvas stays fixed. */
let ctaAnchor = null;

const STAR_COUNT = 340;

/* Phones get a thinner, smaller, dimmer field. A phone screen is about a
   quarter of a laptop's area, so 340 stars crowd the copy there.
   Desktop values are unchanged. 680px matches the breakpoint in style.css. */
const STAR_COUNT_NARROW = 170;
const BRIGHT_CHANCE = 0.18;
const BRIGHT_CHANCE_NARROW = 0.07;
const NARROW_SIZE_MUL = 0.7;
const NARROW_OPACITY_MUL = 0.8;
const INTERACTION_RADIUS = 180;   // cursor field of influence
const LINK_RADIUS = 110;          // max distance for a constellation line
const SCATTER_RADIUS = 110;       // click scatter radius
const SCATTER_FORCE = 15;         // click impulse strength

/* Musical notes: a fixed slice of the field renders as glyphs instead of
   dots. Kept as a plain constant, no UI control. */
const NOTE_CHANCE = 0.04;
const NOTE_CHANCE_NARROW = 0.015;
const NOTE_GLYPHS = ["\u266A", "\u266B"]; // ♪ eighth note, ♫ beamed eighth notes

/* A phone has no negative space for the glyphs to sit in — at 390px wide a
   note lands on the body copy rather than beside it. The dots still carry
   the field, so the notes thin out rather than disappear.
   680px matches the page's own breakpoint in style.css. */
function noteChance() {
  return canvas.width <= 680 ? NOTE_CHANCE_NARROW : NOTE_CHANCE;
}

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ── Input ── */

window.addEventListener("mousemove", (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
});

window.addEventListener("mouseleave", () => {
  mouse.x = -9999;
  mouse.y = -9999;
});

/* Touch drag moves the interaction point on mobile */
window.addEventListener("touchmove", (e) => {
  if (!e.touches.length) return;
  mouse.x = e.touches[0].clientX;
  mouse.y = e.touches[0].clientY;
}, { passive: true });

window.addEventListener("touchend", () => {
  mouse.x = -9999;
  mouse.y = -9999;
});

window.addEventListener("scroll", () => {
  scrollY = window.scrollY;
}, { passive: true });

/* A click scatters nearby stars and throws a shooting star */
function registerPulse(x, y) {
  clicks.push({ x, y, age: 0 });
  shootingStars.push(makeShootingStar(x, y));
}

window.addEventListener("click", (e) => registerPulse(e.clientX, e.clientY));

window.addEventListener("touchstart", (e) => {
  if (!e.touches.length) return;
  registerPulse(e.touches[0].clientX, e.touches[0].clientY);
}, { passive: true });

/* ── Setup ── */

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  createStars();
  createNebulae();
}

function getStarColor() {
  const colors = [
    "255,255,255",
    "255,255,255",
    "255,255,255",
    "180,150,255",
    "0,240,255",
    "123,95,245",
  ];
  return colors[Math.floor(Math.random() * colors.length)];
}

function createStars() {
  stars = [];
  // Read once per rebuild rather than per star — createStars runs on every
  // resize, so a rotation re-rolls the field at the new width anyway.
  const chance = noteChance();
  const narrow = canvas.width <= 680;
  const count = narrow ? STAR_COUNT_NARROW : STAR_COUNT;
  const brightChance = narrow ? BRIGHT_CHANCE_NARROW : BRIGHT_CHANCE;
  const sizeMul = narrow ? NARROW_SIZE_MUL : 1;
  const opacityMul = narrow ? NARROW_OPACITY_MUL : 1;

  for (let i = 0; i < count; i++) {
    const isBright = Math.random() < brightChance;
    const isNote = Math.random() < chance;
    const depth = Math.random() * 0.85 + 0.15;

    // Depth contrast is exaggerated versus a flat scatter: near stars (high
    // depth) run bigger and move more on scroll, far stars stay small and
    // nearly static, so the field reads with real perspective.
    const depthRadiusMul = 0.55 + depth * 1.1;
    const depthParallaxMul = 0.04 + depth * 0.32;

    const star = {
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      baseX: 0,
      baseY: 0,
      vx: 0,
      vy: 0,
      depth,
      parallaxFactor: depthParallaxMul,
      radius: (isBright
        ? Math.random() * 2.2 + 1.2
        : Math.random() * 1.4 + 0.4) * depthRadiusMul * sizeMul,
      opacity: (isBright
        ? Math.random() * 0.4 + 0.6
        : Math.random() * 0.5 + 0.25) * opacityMul,
      speed: Math.random() * 0.04 + 0.008,
      phase: Math.random() * Math.PI * 2,
      color: isNote ? "242,242,247" : getStarColor(),
      isBright,
      pulseAmp: Math.random() * 0.5 + 0.5,
      isNote,
      glyph: isNote ? NOTE_GLYPHS[Math.floor(Math.random() * NOTE_GLYPHS.length)] : null,
      fontSize: isNote ? (Math.random() * 6 + 10) * depthRadiusMul : 0,
      rotation: isNote ? (Math.random() - 0.5) * 0.35 : 0,
    };
    star.baseX = star.x;
    star.baseY = star.y;
    stars.push(star);
  }
}

function makeShootingStar(x, y) {
  // Most shooting stars stay white; a minority pick up a brand tint so the
  // effect ties back to the palette instead of always reading as generic.
  const tintRoll = Math.random();
  const color = tintRoll < 0.22 ? "155,127,247" : tintRoll < 0.34 ? "0,240,255" : "255,255,255";

  return {
    x: x !== undefined ? x : Math.random() * canvas.width * 0.7,
    y: y !== undefined ? y : Math.random() * canvas.height * 0.4,
    len: Math.random() * 100 + 60,
    speed: Math.random() * 8 + 7,
    opacity: 1,
    angle: Math.PI / 5 + (Math.random() - 0.5) * 0.5,
    color,
  };
}

function spawnShootingStar() {
  shootingStars.push(makeShootingStar());
}

if (!reducedMotion) {
  setInterval(() => {
    if (Math.random() < 0.4) spawnShootingStar();
  }, 3000);
}

/* Wrap a value into the 0..max range so parallax loops seamlessly */
function wrap(value, max) {
  return ((value % max) + max) % max;
}

/* ═══════════════════════════════════════════
   NEBULA CLOUDS
   Large, blurred, slow-drifting color blobs behind the stars. Positions are
   stored as fractions of the viewport so they hold their layout on resize,
   then a small sine drift is added per frame for a slow, living feel.
═══════════════════════════════════════════ */

let nebulae = [];

function createNebulae() {
  nebulae = [
    { fx: 0.18, fy: 0.22, r: 0.55, color: "123,95,245", baseAlpha: 0.10, phase: 0,    speed: 0.00018 },
    { fx: 0.82, fy: 0.14, r: 0.42, color: "0,240,255",  baseAlpha: 0.06, phase: 2.1,  speed: 0.00014 },
    { fx: 0.30, fy: 0.85, r: 0.50, color: "0,240,255",  baseAlpha: 0.05, phase: 4.2,  speed: 0.00021 },
    { fx: 0.88, fy: 0.78, r: 0.60, color: "123,95,245", baseAlpha: 0.09, phase: 1.3,  speed: 0.00016 },
  ];
}

function drawNebulae(time) {
  for (const n of nebulae) {
    n.phase += n.speed * 16.6; // roughly frame-rate independent drift

    const driftX = Math.sin(n.phase) * canvas.width * 0.03;
    const driftY = Math.cos(n.phase * 0.8) * canvas.height * 0.025;

    const cx = n.fx * canvas.width + driftX;
    const cy = n.fy * canvas.height + driftY;
    const radius = n.r * Math.max(canvas.width, canvas.height);

    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grad.addColorStop(0, `rgba(${n.color},${n.baseAlpha})`);
    grad.addColorStop(0.6, `rgba(${n.color},${n.baseAlpha * 0.35})`);
    grad.addColorStop(1, `rgba(${n.color},0)`);

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
  }
}

/* ═══════════════════════════════════════════
   RINGED PLANET
   A static planet in the upper right of the viewport. Purely decorative —
   no rotation, no drift, no scroll-tie, no interaction. Same screen
   position and shading every single frame.
═══════════════════════════════════════════ */

const PLANET = {
  visible: false,
  x: 0,
  y: 0,
  fx: 0.14,
  fy: 0.20,
  tilt: -0.36,
};

function updatePlanetPosition() {
  if (!ctaAnchor) {
    PLANET.visible = false;
    return;
  }

  const rect = ctaAnchor.getBoundingClientRect();
  const r = Math.max(24, Math.min(canvas.width, canvas.height) * 0.036);

  PLANET.x = rect.left + rect.width * PLANET.fx;
  PLANET.y = rect.top + rect.height * PLANET.fy;

  const pad = r * 3.5;
  PLANET.visible =
    rect.bottom > -pad &&
    rect.top < canvas.height + pad;
}

function drawPlanet() {
  if (!PLANET.visible) return;

  const r = Math.max(24, Math.min(canvas.width, canvas.height) * 0.036);
  const cx = PLANET.x;
  const cy = PLANET.y;
  const rx = r * 2.15;
  const ry = r * 0.62;

  // Soft halo
  const halo = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * 3.2);
  halo.addColorStop(0, "rgba(155,127,247,0.14)");
  halo.addColorStop(1, "rgba(155,127,247,0)");
  ctx.beginPath();
  ctx.arc(cx, cy, r * 3.2, 0, Math.PI * 2);
  ctx.fillStyle = halo;
  ctx.fill();

  // Ring — back half, drawn before the body so it reads as passing behind it
  drawPlanetRing(cx, cy, rx, ry, Math.PI, Math.PI * 2);

  // Planet body
  const bodyGrad = ctx.createRadialGradient(
    cx - r * 0.35, cy - r * 0.35, r * 0.1,
    cx, cy, r
  );
  bodyGrad.addColorStop(0, "rgba(210,196,245,0.95)");
  bodyGrad.addColorStop(0.45, "rgba(160,140,225,0.9)");
  bodyGrad.addColorStop(1, "rgba(90,75,150,0.9)");

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Faint atmospheric bands, clipped to the disc
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = "rgba(70,55,120,0.25)";
  ctx.lineWidth = r * 0.16;
  [-0.5, 0.05, 0.55].forEach((offset) => {
    ctx.beginPath();
    ctx.moveTo(cx - r, cy + offset * r);
    ctx.lineTo(cx + r, cy + offset * r * 0.85);
    ctx.stroke();
  });
  ctx.restore();

  // Ring — front half, drawn after so it passes in front of the body
  drawPlanetRing(cx, cy, rx, ry, 0, Math.PI);
}

function drawPlanetRing(cx, cy, rx, ry, startAngle, endAngle) {
  const bands = [
    { scale: 1.0,  color: "200,190,240", alpha: 0.5 },
    { scale: 0.82, color: "170,155,230", alpha: 0.4 },
    { scale: 0.64, color: "140,120,215", alpha: 0.3 },
  ];

  bands.forEach((band) => {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * band.scale, ry * band.scale, PLANET.tilt, startAngle, endAngle);
    ctx.strokeStyle = `rgba(${band.color},${band.alpha})`;
    ctx.lineWidth = ry * 0.22;
    ctx.stroke();
  });
}

/* ═══════════════════════════════════════════
   WARP STREAK
   A brief hyperspace-style stretch triggered once when the page crosses
   into the pricing section or the final CTA. warpIntensity decays every
   frame; while it is above zero, stars draw a short trailing streak
   radiating from the screen centre in addition to their normal dot/glyph.
═══════════════════════════════════════════ */

let warpIntensity = 0;

function triggerWarp() {
  warpIntensity = 1;
}

function initWarpTriggers() {
  const targets = [
    document.getElementById("pricing"),
    document.querySelector("[data-cta-anchor]"),
  ].filter(Boolean);

  if (!targets.length || reducedMotion) return;

  const seen = new WeakSet();

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting && !seen.has(entry.target)) {
        seen.add(entry.target);
        triggerWarp();
      }
    });
  }, { threshold: 0.35 });

  targets.forEach((t) => observer.observe(t));
}

/* ── Main loop ── */

function animate() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  drawNebulae();
  updatePlanetPosition();
  drawPlanet();  

  // Age out click pulses
  for (let i = clicks.length - 1; i >= 0; i--) {
    clicks[i].age++;
    if (clicks[i].age > 40) clicks.splice(i, 1);
  }

  // Stars close to the cursor, collected for constellation lines
  const nearCursor = [];

  const cx = canvas.width / 2;
  const cy = canvas.height / 2;



  for (const star of stars) {
    star.phase += star.speed;
    const twinkle = 0.5 + Math.sin(star.phase) * 0.5;

    // Parallax: displayed position shifts with scroll depth, then wraps.
    // parallaxFactor exaggerates the near/far contrast versus a flat rate.
    const px = star.x;
    const py = wrap(star.y - scrollY * star.parallaxFactor, canvas.height);

    /* Cursor proximity: stars drift away and brighten */
    const mdx = mouse.x - px;
    const mdy = mouse.y - py;
    const mdist = Math.hypot(mdx, mdy);
    let proximityBoost = 0;

    if (mdist < INTERACTION_RADIUS && mdist > 0) {
      const force = (1 - mdist / INTERACTION_RADIUS) * 7;
      star.vx += (-mdx / mdist) * force * 0.12;
      star.vy += (-mdy / mdist) * force * 0.12;
      proximityBoost = (1 - mdist / INTERACTION_RADIUS) * 0.55;
      nearCursor.push({ x: px, y: py, boost: proximityBoost });
    }

    /* Click scatter */
    for (const click of clicks) {
      if (click.age > 15) continue;
      const cdx = px - click.x;
      const cdy = py - click.y;
      const cdist = Math.hypot(cdx, cdy);
      if (cdist < SCATTER_RADIUS && cdist > 0) {
        const impulse = (1 - cdist / SCATTER_RADIUS) * SCATTER_FORCE;
        star.vx += (cdx / cdist) * impulse;
        star.vy += (cdy / cdist) * impulse;
      }
    }

    /* Physics: friction, then spring back toward the rest position */
    star.vx *= 0.9;
    star.vy *= 0.9;
    star.x += star.vx;
    star.y += star.vy;

    star.x += (star.baseX - star.x) * 0.04;
    star.y += (star.baseY - star.y) * 0.04;

    /* Warp streak: a short trail radiating from screen centre, layered
       underneath the normal draw so the star itself still reads on top */
    if (warpIntensity > 0.02) {
      const wdx = px - cx;
      const wdy = py - cy;
      const wdist = Math.hypot(wdx, wdy) || 1;
      const stretch = warpIntensity * (20 + star.depth * 70);
      const tx = px - (wdx / wdist) * stretch;
      const ty = py - (wdy / wdist) * stretch;

      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(px, py);
      ctx.strokeStyle = `rgba(${star.color},${warpIntensity * star.opacity * 0.5})`;
      ctx.lineWidth = star.isNote ? 1 : Math.max(0.6, star.radius * 0.6);
      ctx.stroke();
    }

    /* Draw */
    const alpha = Math.min(
      1,
      star.opacity * (0.3 + twinkle * star.pulseAmp * 0.7) + proximityBoost
    );

    if (star.isNote) {
      const noteAlpha = alpha * 0.8;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(star.rotation);
      ctx.font = `${star.fontSize + proximityBoost * 4}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = `rgba(${star.color},${noteAlpha})`;
      if (star.isBright || proximityBoost > 0.1) {
        ctx.shadowBlur = 8 * twinkle + proximityBoost * 10;
        ctx.shadowColor = `rgba(${star.color},${noteAlpha * 0.9})`;
      } else {
        ctx.shadowBlur = 0;
      }
      ctx.fillText(star.glyph, 0, 0);
      ctx.restore();
      continue;
    }

    const drawRadius = star.radius + proximityBoost * 1.3;

    ctx.beginPath();
    ctx.arc(px, py, drawRadius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${star.color}, ${alpha})`;

    if (star.isBright || proximityBoost > 0.1) {
      ctx.shadowBlur = drawRadius * 7 * twinkle + proximityBoost * 14;
      ctx.shadowColor = `rgba(${star.color}, ${alpha * 0.9})`;
    } else {
      ctx.shadowBlur = star.radius * 3;
      ctx.shadowColor = `rgba(${star.color}, ${alpha * 0.5})`;
    }

    ctx.fill();
    ctx.shadowBlur = 0;
  }

  warpIntensity *= 0.9;
  if (warpIntensity < 0.02) warpIntensity = 0;

  /* Constellation lines between stars caught in the cursor field */
  for (let i = 0; i < nearCursor.length; i++) {
    for (let j = i + 1; j < nearCursor.length; j++) {
      const a = nearCursor[i];
      const b = nearCursor[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > LINK_RADIUS) continue;

      const strength = (1 - d / LINK_RADIUS) * Math.min(a.boost, b.boost);
      if (strength < 0.03) continue;

      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = `rgba(155,127,247,${strength * 0.85})`;
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
  }

  /* Shooting stars */
  for (let i = shootingStars.length - 1; i >= 0; i--) {
    const s = shootingStars[i];
    s.x += Math.cos(s.angle) * s.speed;
    s.y += Math.sin(s.angle) * s.speed;
    s.opacity -= 0.018;

    if (s.opacity <= 0) {
      shootingStars.splice(i, 1);
      continue;
    }

    const tailX = s.x - Math.cos(s.angle) * s.len;
    const tailY = s.y - Math.sin(s.angle) * s.len;

    const grad = ctx.createLinearGradient(tailX, tailY, s.x, s.y);
    grad.addColorStop(0, `rgba(${s.color},0)`);
    grad.addColorStop(1, `rgba(${s.color},${s.opacity})`);

    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(s.x, s.y);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  requestAnimationFrame(animate);
}

/* ── Boot ── */

function init() {
  ctaAnchor = document.querySelector("[data-cta-anchor]");
  scrollY = window.scrollY;
  resizeCanvas();
  initWarpTriggers();

  if (reducedMotion) {
    // Draw a single static frame and stop
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawNebulae();
    drawPlanet();
    for (const star of stars) {
      if (star.isNote) {
        ctx.save();
        ctx.translate(star.x, star.y);
        ctx.rotate(star.rotation);
        ctx.font = `${star.fontSize}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = `rgba(${star.color},${star.opacity * 0.8})`;
        ctx.fillText(star.glyph, 0, 0);
        ctx.restore();
        continue;
      }
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${star.color}, ${star.opacity})`;
      ctx.fill();
    }
    return;
  }

  animate();
}

window.addEventListener("resize", resizeCanvas);

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}