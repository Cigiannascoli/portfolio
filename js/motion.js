// The moving parts that need a script: the opening (agents build the name, and can then be
// directed), the approach diagram, the disc that fills the contact band, and what is under the end of the page.
// Scrolling is the browser's own: nothing here smooths it, pins the page or holds text back.
// site.js loads it only when the visitor has not asked for reduced motion and the motion library has arrived.
const gsap = window.gsap;
const ScrollTrigger = window.ScrollTrigger;
const root = document.documentElement;
const ROOT = document.body.dataset.root || '';
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

// Each moving scene registers how to jump to its finished state. Printing uses this.
const finishers = [];
export function finishMotion() { finishers.forEach((f) => { try { f(); } catch { /* that scene stays as it is */ } }); }

export function initMotion({ isHome }) {
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });

  if (isHome) {
    opening();
    approach();
    contact();
    encore();
  }
  root.classList.add('motion-ready');
  addEventListener('load', () => ScrollTrigger.refresh());
}

/* ---------- The opening: the agents build the name ----------
   The name is drawn on a canvas. First a thin outline of it appears: the specification. Then one small square per
   letter (the agents, as in the approach diagram) lays that letter down block by block, all of them at once. A
   teal gate sweeps across to verify: as it passes, a letter's blocks fuse into solid lettering and its coral side
   pushes out, as on the banner. The agents then park in a row on the rule.
   After that the visitor directs them. Pointing at a letter sends an agent to repaint it in another of the
   banner's colours; pressing the disc has the whole name taken down and built again.
   The real heading stays in the page underneath for layout and for screen readers; its letters are made
   transparent while the canvas is drawing them. */
async function opening() {
  const hero = $('.hero');
  if (!hero) return;
  const letters = $$('.name-word', hero).flatMap((word) => {
    const text = word.textContent.trim();
    word.textContent = '';
    return [...text].map((c) => { const s = document.createElement('span'); s.className = 'ch'; s.textContent = c; word.append(s); return { el: s, ch: c.toUpperCase() }; });
  });
  const disc = $('.name-disc', hero);
  const ring = $('.name-ring', hero);
  gsap.set('.hero-curtain', { clipPath: 'polygon(0 0, 100% 0, 145% 100%, 0 100%)' });

  let outlines = null;
  try { outlines = await (await fetch(ROOT + 'assets/fonts/name-outlines.json')).json(); } catch { outlines = null; }
  const field = agentsField(hero, letters, outlines);

  // The words and buttons are readable well inside the first second. The name takes about 3 seconds to build,
  // as decoration: nothing waits on it.
  const intro = gsap.timeline({ delay: 0.05, defaults: { ease: 'expo.out' } })
    .add(() => field.start(), 0)
    .to('.hero-curtain', { clipPath: 'polygon(100% 0, 100% 0, 145% 100%, 145% 100%)', duration: 0.6, ease: 'expo.inOut' }, 0)
    .set('.hero-curtain', { display: 'none' }, 0.6)
    .from('.name-rule', { scaleX: 0, duration: 0.7, ease: 'expo.inOut' }, 0.25)
    .from('.shape', { autoAlpha: 0, y: 40, duration: 0.7, stagger: 0.06 }, 0.2)
    .from('.hero-copy > *', { autoAlpha: 0, y: 18, duration: 0.5, stagger: 0.06 }, 0.3)
    .from(disc, { scale: 0, duration: 0.7, ease: 'back.out(1.9)' }, 1.95)
    .from(ring, { scale: 0.4, autoAlpha: 0, duration: 0.7, ease: 'back.out(1.4)' }, 2.05);

  // And nobody has to sit through it: the first scroll, key press or tap finishes the opening at once.
  const finish = () => { intro.progress(1); field.finish(); };
  const impatient = ['wheel', 'keydown', 'touchstart', 'pointerdown'];
  const skip = () => { impatient.forEach((t) => removeEventListener(t, skip)); finish(); };
  impatient.forEach((t) => addEventListener(t, skip, { passive: true }));
  finishers.push(finish);

  gsap.to(ring, { rotation: 360, duration: 28, ease: 'none', repeat: -1 });
  disc.style.cursor = 'pointer';
  disc.addEventListener('click', () => {
    if (field.rebuild()) gsap.fromTo(disc, { scale: 0.86 }, { scale: 1, duration: 0.7, ease: 'elastic.out(1, 0.45)' });
  });
}

function agentsField(hero, letters, outlines) {
  const canvas = $('.namefield', hero);
  const ctx = canvas.getContext('2d');
  const rule = $('.name-rule', hero);
  const FACES = ['#F3EBDD', '#EAB71E', '#8DCAC2', '#FED8CD'];   // cream, then the banner's mustard, teal and pink
  const SIDE = '#FC7D50', AGENT = '#FC7D50', GATE = '#8DCAC2';
  // The build, in seconds from its start.
  const SPEC = 0.3, BUILD = 0.75, STAGGER = 0.022, LAY = 1.65, GATE0 = 2.8, GATE_DUR = 0.6, PARK = 3.5, WAVE = 4.6, END = 5.3, TEAR = 0.4;
  const RATE = 1.6;   // how fast those seconds pass: the whole build takes END / RATE, a little over 3 seconds
  // One clock for the whole build. Everything that is timed against it (laying, the gate, parking, the wave)
  // must read the time from here and nowhere else, or the parts drift apart.
  const buildTime = (nowMs) => ((nowMs - t0) / 1000) * RATE;
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const inOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const backOut = (t) => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
  const spring = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -9 * t) * Math.sin((t * 10 - 0.75) * 2.094) + 1);

  let w = 0, h = 0, dpr = 1, size = 100, cell = 10, t0 = 0, mode = 'wait', running = false, visible = true, teardown = false;
  let nameBox = { x0: 0, x1: 1, y0: 0, y1: 1 };
  const agents = letters.map(() => ({ x: 0, y: 0, a: 0, oy: 0, p: 0, job: null }));   // p: 0 while working, 1 when parked
  const hop = (g, k, t) => -Math.sin(Math.PI * clamp((t - k * 0.028) / 0.32)) * g.park * 1.6;   // one agent's part in a wave along the row

  // The font's outlines, as lists of points in em units (y up), one list per closed contour.
  const glyphs = {};
  if (outlines) {
    for (const [ch, g] of Object.entries(outlines.glyphs)) {
      const t = g.o.split(' '), res = outlines.resolution, contours = [];
      let cur = null, x = 0, y = 0;
      for (let i = 0; i < t.length;) {
        const cmd = t[i++];
        if (cmd === 'm') { cur = []; contours.push(cur); x = +t[i++] / res; y = +t[i++] / res; cur.push([x, y]); }
        else if (cmd === 'l') { x = +t[i++] / res; y = +t[i++] / res; cur.push([x, y]); }
        else if (cmd === 'b') {
          const ex = +t[i++] / res, ey = +t[i++] / res, ax = +t[i++] / res, ay = +t[i++] / res, bx = +t[i++] / res, by = +t[i++] / res;
          for (let k = 1; k <= 10; k++) { const u = k / 10, v = 1 - u; cur.push([v * v * v * x + 3 * v * v * u * ax + 3 * v * u * u * bx + u * u * u * ex, v * v * v * y + 3 * v * v * u * ay + 3 * v * u * u * by + u * u * u * ey]); }
          x = ex; y = ey;
        } else if (cmd === 'q') {
          const ex = +t[i++] / res, ey = +t[i++] / res, ax = +t[i++] / res, ay = +t[i++] / res;
          for (let k = 1; k <= 8; k++) { const u = k / 8, v = 1 - u; cur.push([v * v * x + 2 * v * u * ax + u * u * ex, v * v * y + 2 * v * u * ay + u * u * ey]); }
          x = ex; y = ey;
        }
      }
      glyphs[ch] = contours;
    }
  }
  const ready = !!outlines;
  if (!ready) root.classList.add('no-namefield');   // the outlines did not arrive: the heading's own letters show instead
  letters.forEach((l, i) => Object.assign(l, { i, face: 0, n: 0, fuse: 0, ext: 0, spec: 0, paint: null, defect: -1 }));

  function measure() {
    const b = hero.getBoundingClientRect();
    w = b.width; h = b.height;
    dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5e6 / Math.max(w * h, 1)));   // never more than about 5 million pixels, so a very large screen stays quick to redraw
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    size = parseFloat(getComputedStyle(letters[0].el).fontSize);
    cell = size / 13;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    nameBox = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const l of letters) {
      const r = l.el.getBoundingClientRect();
      l.x = r.left - b.left;
      l.base = r.top - b.top + size * 0.919;   // the baseline inside a line box of height 1em, from the font's own metrics
      l.w = r.width;
      l.top = l.base - size * 0.8;
      l.cx = l.x + r.width / 2;
      l.pts = (glyphs[l.ch] || []).map((c) => c.map(([gx, gy]) => [l.x + gx * size, l.base - gy * size]));
      l.path = new Path2D();
      for (const c of l.pts) { c.forEach((p, k) => (k ? l.path.lineTo(p[0], p[1]) : l.path.moveTo(p[0], p[1]))); l.path.closePath(); }
      // the letter as blocks: every grid square that touches the letter, in the order they are laid (bottom row first, back and forth).
      // They are drawn trimmed to the outline, so a letter's edges are clean from the first block to the last.
      l.cells = [];
      const cols = Math.ceil(r.width / cell) + 1, rows = Math.ceil((size * 0.82) / cell) + 1;
      for (let row = -1; row < rows; row++) {   // from one row below the baseline: round letters (C, G, O, S) dip a little under it
        const line = [];
        for (let col = -1; col < cols; col++) {
          const x = l.x + (col + 0.5) * cell, y = l.base - (row + 0.5) * cell;
          let touches = false;
          for (let sy = -1; sy <= 1 && !touches; sy++) for (let sx = -1; sx <= 1 && !touches; sx++) touches = ctx.isPointInPath(l.path, x + sx * cell * 0.46, y + sy * cell * 0.46, 'evenodd');
          if (touches) line.push([x, y]);
        }
        if (row % 2) line.reverse();
        l.cells.push(...line);
      }
      if (l.defect === -1) l.defect = [2, 7, 12].includes(l.i) ? Math.floor(l.cells.length * 0.6) : -2;   // three blocks are laid wrong on purpose, for the gate to catch
      nameBox.x0 = Math.min(nameBox.x0, l.x); nameBox.x1 = Math.max(nameBox.x1, l.x + r.width);
      nameBox.y0 = Math.min(nameBox.y0, l.top); nameBox.y1 = Math.max(nameBox.y1, l.base);
    }
    // where the agents park: in a row on the rule, nearest the disc first
    // (measured from the layout, not from what is on screen, because the rule is still drawing itself at this point)
    const nb = rule.offsetParent.getBoundingClientRect();
    const rLeft = nb.left - b.left + rule.offsetLeft, rTop = nb.top - b.top + rule.offsetTop, rW = rule.offsetWidth, rH = rule.offsetHeight;
    // The row always spans the rule from end to end, with equal gaps, whatever the screen. The squares are as tall as
    // the rule itself where there is room, and never so wide that they touch.
    const count = agents.length;
    const park = Math.max(3, Math.min(rH, rW / (count * 1.6)));
    const pitch = (rW - park) / Math.max(count - 1, 1);
    agents.forEach((g, k) => {
      g.hx = rLeft + rW - park / 2 - k * pitch;
      g.hy = rTop + rH / 2;
      g.size = Math.max(7, cell * 0.78) * 1.25;   // while working on a letter
      g.park = park;                               // while parked on the rule
      if (mode === 'idle' && !g.job) { g.x = g.hx; g.y = g.hy; g.a = 1; g.p = 1; }
    });
    if (mode === 'idle') for (const l of letters) { l.n = l.cells.length; l.fuse = 1; l.ext = 1; l.spec = 0; }
    draw(performance.now());
  }

  // ---- the build, as a function of time
  function buildFrame(T) {
    for (const l of letters) {
      const N = l.cells.length, g = agents[l.i];
      const bs = BUILD + l.i * STAGGER;
      const tg = GATE0 + GATE_DUR * ((l.cx - nameBox.x0) / Math.max(nameBox.x1 - nameBox.x0, 1));
      if (teardown && T < BUILD) {   // being taken down before a rebuild
        const k = clamp((T - (BUILD - TEAR)) / TEAR);
        l.n = Math.floor(N * (1 - k)); l.fuse = 0; l.ext = 0; l.spec = k; l.face = 0;
        const c0 = l.cells[0] || [l.cx, l.base];
        const e = inOut(k);
        g.x = g.hx + (c0[0] - g.hx) * e; g.y = g.hy + (c0[1] - g.hy) * e; g.a = 1; g.p = 1 - e;
        continue;
      }
      l.spec = clamp((T - SPEC) / 0.4);
      const p = clamp((T - bs) / LAY);
      l.n = Math.floor(p * N);
      l.laid = bs;
      l.fuse = clamp((T - tg) / 0.3);
      l.ext = spring(clamp((T - tg) / 1.0));
      l.gate = tg;
      // its agent: laying, then waiting, then going to park
      if (N) {
        if (p < 1) {
          const f = p * N, k = Math.min(Math.floor(f), N - 1), k2 = Math.min(k + 1, N - 1), u = f - k;
          g.x = l.cells[k][0] + (l.cells[k2][0] - l.cells[k][0]) * u;
          g.y = l.cells[k][1] + (l.cells[k2][1] - l.cells[k][1]) * u;
          g.a = clamp((T - bs + 0.15) / 0.15); g.p = 0;
        } else {
          const last = l.cells[N - 1];
          const e = inOut(clamp((T - (PARK + l.i * 0.03)) / 0.55));
          g.x = last[0] + (g.hx - last[0]) * e; g.y = last[1] + (g.hy - last[1]) * e; g.a = 1; g.p = e;
        }
      }
    }
    agents.forEach((g, k) => { g.oy = teardown && T < BUILD ? 0 : hop(g, k, T - WAVE); });   // parked: a wave runs along the row to finish
  }

  // ---- directing an agent: it leaves its place, repaints the letter block by block and goes back
  function repaint(l, to, polish = false) {
    if (mode !== 'idle' || l.paint) return;
    const free = agents.filter((g) => !g.job);
    if (!free.length || !l.cells.length) return;
    const first = l.cells[0], last = l.cells[l.cells.length - 1];
    free.sort((p, q) => Math.hypot(p.x - first[0], p.y - first[1]) - Math.hypot(q.x - first[0], q.y - first[1]));
    const g = free[0], speed = size * 9, now = performance.now() / 1000;
    const d1 = Math.max(Math.hypot(g.x - first[0], g.y - first[1]) / speed, 0.12), d3 = Math.max(Math.hypot(g.hx - last[0], g.hy - last[1]) / speed, 0.12);
    // The job keeps hold of its own repaint. Two agents can end up on the same letter when it is tapped twice
    // quickly; each must only ever finish its own work.
    const paint = { to: to ?? (l.face + 1) % FACES.length, p: 0, polish };
    g.job = { l, paint, from: [g.x, g.y], start: now, d1, sweep: 0.62, d3 };
    l.paint = paint;
    wake();
  }
  // The letter takes its new colour, once, and only from the job that painted it.
  function finish(j) {
    if (j.done) return;
    j.done = true;
    j.l.face = j.paint.to;
    if (j.l.paint === j.paint) j.l.paint = null;
  }
  function jobsFrame(now) {
    let busy = false;
    for (const g of agents) {
      const j = g.job;
      if (!j) continue;
      busy = true;
      const t = now - j.start, l = j.l, N = l.cells.length;
      if (t < j.d1) { const e = inOut(t / j.d1); g.x = j.from[0] + (l.cells[0][0] - j.from[0]) * e; g.y = j.from[1] + (l.cells[0][1] - j.from[1]) * e; g.p = 1 - e; }
      else if (t < j.d1 + j.sweep) {
        const p = (t - j.d1) / j.sweep, f = p * N, k = Math.min(Math.floor(f), N - 1), k2 = Math.min(k + 1, N - 1), u = f - k;
        g.x = l.cells[k][0] + (l.cells[k2][0] - l.cells[k][0]) * u; g.y = l.cells[k][1] + (l.cells[k2][1] - l.cells[k][1]) * u;
        j.paint.p = p; g.p = 0;
      } else if (t < j.d1 + j.sweep + j.d3) {
        finish(j);
        const e = inOut((t - j.d1 - j.sweep) / j.d3), last = l.cells[N - 1];
        g.x = last[0] + (g.hx - last[0]) * e; g.y = last[1] + (g.hy - last[1]) * e; g.p = e;
      } else { finish(j); g.x = g.hx; g.y = g.hy; g.p = 1; g.job = null; }
    }
    return busy;
  }

  // ---- drawing
  function block(x, y, s) { ctx.fillRect(x - s / 2, y - s / 2, s, s); }
  function draw(nowMs) {
    if (!ready) return;
    const T = buildTime(nowMs);   // the same clock the letters and agents run on, so the gate crosses a letter exactly as it fuses
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const ex = size * 0.062, ey = size * 0.06;   // the coral side, down and to the right as on the banner
    // coral sides, which push out from behind a letter once the gate has passed it
    for (const l of letters) {
      if (l.fuse <= 0) continue;
      ctx.globalAlpha = l.fuse;
      ctx.fillStyle = SIDE;
      ctx.beginPath();
      const vx = ex * l.ext, vy = ey * l.ext;
      for (const c of l.pts) {
        for (let i = 0, n = c.length; i < n; i++) {
          const a = c[i], b = c[(i + 1) % n];
          if ((b[0] - a[0]) * vy - (b[1] - a[1]) * vx > 0) { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(b[0] + vx, b[1] + vy); ctx.lineTo(a[0] + vx, a[1] + vy); }
          else { ctx.moveTo(a[0], a[1]); ctx.lineTo(a[0] + vx, a[1] + vy); ctx.lineTo(b[0] + vx, b[1] + vy); ctx.lineTo(b[0], b[1]); }
          ctx.closePath();
        }
      }
      ctx.fill('nonzero');
      ctx.save(); ctx.translate(vx, vy); ctx.fill(l.path, 'evenodd'); ctx.restore();
    }
    for (const l of letters) {
      // the specification: a thin outline
      if (l.spec > 0 && l.fuse < 1) {
        ctx.globalAlpha = 0.5 * l.spec * (1 - l.fuse);
        ctx.strokeStyle = FACES[0]; ctx.lineWidth = 1.25; ctx.setLineDash([5, 5]);
        ctx.stroke(l.path);
        ctx.setLineDash([]);
      }
      // blocks laid so far, trimmed to the letter's outline. As the gate passes, they grow until the gaps between them close.
      if (l.n > 0 && l.fuse < 1) {
        const N = l.cells.length, grow = 0.9 + 0.22 * l.fuse;
        let wrong = null;
        ctx.save(); ctx.clip(l.path, 'evenodd');
        ctx.globalAlpha = 1;
        ctx.fillStyle = FACES[0];
        for (let k = 0; k < l.n; k++) {
          if (k === l.defect && T < l.gate - 0.1) { wrong = l.cells[k]; continue; }
          const age = mode === 'build' && !teardown ? clamp((T - (l.laid + (k / N) * LAY)) / 0.14) : 1;
          block(l.cells[k][0], l.cells[k][1], cell * grow * backOut(age));
        }
        ctx.restore();
        if (wrong) { ctx.fillStyle = SIDE; block(wrong[0] + cell * 0.5, wrong[1] - cell * 0.6, cell * 0.9); }   // laid out of place, for the gate to catch
      }
    }
    // solid faces
    for (const l of letters) {
      if (l.fuse <= 0) continue;
      ctx.globalAlpha = l.fuse;
      ctx.fillStyle = FACES[l.face];
      ctx.fill(l.path, 'evenodd');
      if (l.paint) {   // being repainted: the new colour arrives block by block, kept inside the letter's outline
        ctx.save(); ctx.clip(l.path, 'evenodd');
        const upto = Math.floor(l.paint.p * l.cells.length);
        if (l.paint.polish) {   // being checked over: a short mustard trail follows the agent and fades
          ctx.fillStyle = FACES[1];
          for (let k = Math.max(0, upto - 18); k < upto; k++) { ctx.globalAlpha = l.fuse * (1 - (upto - k) / 18) * 0.85; block(l.cells[k][0], l.cells[k][1], cell * 1.08); }
          ctx.globalAlpha = l.fuse;
        } else {
          ctx.fillStyle = FACES[l.paint.to];
          for (let k = 0; k < upto; k++) block(l.cells[k][0], l.cells[k][1], cell * 1.08);
        }
        ctx.restore();
      }
    }
    // the gate
    if (mode === 'build' && T > GATE0 - 0.15 && T < GATE0 + GATE_DUR + 0.25) {
      const x = nameBox.x0 - 14 + (nameBox.x1 - nameBox.x0 + 28) * clamp((T - GATE0) / GATE_DUR);
      ctx.globalAlpha = Math.min(clamp((T - GATE0 + 0.15) / 0.15), clamp((GATE0 + GATE_DUR + 0.25 - T) / 0.25));
      ctx.fillStyle = GATE;
      const gw = Math.max(3, size * 0.022);
      ctx.fillRect(x - gw * 1.6, nameBox.y0 - size * 0.12, gw, nameBox.y1 - nameBox.y0 + size * 0.3);
      ctx.fillRect(x + gw * 0.6, nameBox.y0 - size * 0.12, gw, nameBox.y1 - nameBox.y0 + size * 0.3);
    }
    // the agents
    ctx.fillStyle = AGENT;
    for (const g of agents) { if (g.a > 0) { ctx.globalAlpha = g.a; block(g.x, g.y + g.oy * g.p, g.size + (g.park - g.size) * g.p); } }
    ctx.globalAlpha = 1;
  }

  function loop(nowMs) {
    let busy = false;
    try { busy = step(nowMs); } catch (err) {
      // put everything back to its resting state so the next tap starts cleanly
      console.warn('Opening animation recovered from an error.', err);
      mode = 'idle'; teardown = false; waveAt = 0;
      for (const l of letters) { l.paint = null; l.n = l.cells.length; l.fuse = 1; l.ext = 1; l.spec = 0; }
      agents.forEach((g) => { g.job = null; g.x = g.hx; g.y = g.hy; g.oy = 0; g.a = 1; g.p = 1; });
      try { draw(nowMs); } catch { /* nothing more to do */ }
    }
    if (busy && visible) requestAnimationFrame(loop); else running = false;
  }
  function step(nowMs) {
    let busy = false;
    if (mode === 'build') {
      const T = buildTime(nowMs);
      buildFrame(T);
      busy = true;
      if (T >= END) { mode = 'idle'; teardown = false; for (const l of letters) { l.n = l.cells.length; l.fuse = 1; l.ext = 1; l.spec = 0; } agents.forEach((g) => { g.x = g.hx; g.y = g.hy; g.oy = 0; g.a = 1; g.p = 1; }); scheduleIdle(); }
    }
    if (mode === 'idle') {
      busy = jobsFrame(nowMs / 1000) || busy;
      if (waveAt) {
        const t = (nowMs - waveAt) / 1000;
        agents.forEach((g, k) => { g.oy = g.job ? 0 : hop(g, k, t); });
        if (t < agents.length * 0.028 + 0.34) busy = true; else { waveAt = 0; agents.forEach((g) => { g.oy = 0; }); }
      }
    }
    draw(nowMs);
    return busy;
  }
  const wake = () => { if (!running && ready) { running = true; requestAnimationFrame(loop); } };

  // While nobody is directing them, the agents keep the name in order: every few seconds one goes over a letter,
  // a wave runs along the row, or a letter a visitor repainted a while ago is put back to cream.
  let idleTimer = null, lastTouch = 0, turn = 0, waveAt = 0, lastScroll = 0;
  addEventListener('scroll', () => { lastScroll = performance.now(); }, { passive: true });   // the agents wait while the page is being scrolled
  function scheduleIdle() { clearTimeout(idleTimer); idleTimer = setTimeout(idleTick, 2400 + Math.random() * 2200); }
  function idleTick() {
    const quiet = performance.now() - lastTouch;
    if (mode === 'idle' && visible && !document.hidden && !agents.some((g) => g.job) && quiet > 2500 && performance.now() - lastScroll > 1500) {
      const changed = letters.filter((l) => l.face !== 0 && !l.paint);
      if (changed.length && quiet > 8000) repaint(changed[0], 0);
      else if (turn++ % 3 === 2) { waveAt = performance.now(); wake(); }
      else { const l = letters[Math.floor(Math.random() * letters.length)]; repaint(l, l.face, true); }
    }
    if (mode === 'idle') scheduleIdle();
  }

  const letterAt = (e) => {
    const b = hero.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    return letters.find((l) => x >= l.x - 2 && x <= l.x + l.w + 2 && y >= l.top && y <= l.base + 4);
  };
  let over = null;
  hero.addEventListener('pointermove', (e) => { const l = letterAt(e); if (l && l !== over) { lastTouch = performance.now(); repaint(l); } over = l || null; });
  hero.addEventListener('pointerdown', (e) => { const l = letterAt(e); if (l) { lastTouch = performance.now(); repaint(l); } });
  // Measure again whenever the layout around the name moves: the screen resizing, the text below it reflowing,
  // or the fonts arriving. Otherwise the drawing would sit a few pixels off the rule and disc it belongs to.
  const watch = new ResizeObserver(measure);
  [hero, $('.name', hero), $('.hero-copy', hero)].forEach((el) => el && watch.observe(el));
  document.fonts?.ready.then(measure);
  addEventListener('load', measure);
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible && (mode === 'build' || agents.some((g) => g.job))) wake(); }).observe(hero);
  measure();

  return {
    start() { t0 = performance.now(); mode = 'build'; teardown = false; wake(); },
    finish() { if (mode === 'build') { t0 = performance.now() - (END * 1000) / RATE - 50; wake(); } },   // straight to the finished name
    rebuild() {
      if (mode !== 'idle' || agents.some((g) => g.job)) return false;
      teardown = true; mode = 'build'; waveAt = 0; clearTimeout(idleTimer);
      t0 = performance.now() - ((BUILD - TEAR) * 1000) / RATE;
      wake();
      return true;
    },
  };
}

/* ---------- Approach: the diagram plays once when it arrives. Each stage's heading replays its part. ----------
   Every square stays on its line from start to finish. Three sessions leave the specification and travel their
   lanes together. At the gate two pass straight through and run on to the result, which grows as each arrives.
   The third is stopped, turns coral, goes back round the loop below, rejoins its lane, and passes on its second
   attempt. A ring then closes around the result: the review. */
function approach() {
  const sec = $('.approach');
  if (!sec) return;
  const flow = $('.flow', sec);
  const bars = $$('.step-bar', sec);
  const buttons = $$('.step-btn', sec);
  flow.classList.remove('reveal');
  const q = (s) => $$(s, flow);
  const agents = q('.f-agent');
  const lanes = q('.f-lane');
  const outs = q('.f-out');
  const labels = q('.f-label');
  const gates = q('.f-gate');
  const HALF = 11, GATE_IN = 604, GATE_OUT = 640, STOP = 590, REJOIN = 300, LOOP_Y = 244;
  const CREAM = '#EFE7DA', CORAL = '#FC7D50', TEAL = '#8DCAC2';

  const at = (path, t) => path.getPointAtLength(path.getTotalLength() * Math.min(Math.max(t, 0), 1));
  const put = (i, p) => { agents[i].setAttribute('x', (p.x - HALF).toFixed(2)); agents[i].setAttribute('y', (p.y - HALF).toFixed(2)); };
  // how far along a lane (0 to 1) a given x is
  const whereX = (path, x) => { let lo = 0, hi = 1; for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (at(path, mid).x < x) lo = mid; else hi = mid; } return (lo + hi) / 2; };
  // through the gate and along the line out to the result: 0 is the lane's end, 1 is the result
  const beyond = (i, t) => { const y = at(lanes[i], 1).y; return t < 0.1 ? { x: GATE_IN + (GATE_OUT - GATE_IN) * (t / 0.1), y } : at(outs[i], (t - 0.1) / 0.9); };
  const stopAt = whereX(lanes[2], STOP), rejoinAt = whereX(lanes[2], REJOIN);
  // the way back: down from the lane, along under it, and up again
  const loop = (t) => {
    const y0 = at(lanes[2], 1).y, legs = [LOOP_Y - y0, STOP - REJOIN, LOOP_Y - y0], total = legs[0] + legs[1] + legs[2];
    let d = t * total;
    if (d <= legs[0]) return { x: STOP, y: y0 + d };
    d -= legs[0];
    if (d <= legs[1]) return { x: STOP - d, y: LOOP_Y };
    return { x: REJOIN, y: LOOP_Y - (d - legs[1]) };
  };

  // One number per square says where it is on its whole journey.
  //   squares 1 and 2:  0-1 along the lane, 1-2 through the gate and out
  //   square 3:         0-1 along the lane to the gate, 1-2 round the loop, 2-3 along the lane again, 3-4 through and out
  const trip = [{ u: 0 }, { u: 0 }, { u: 0 }];
  const place = (i) => {
    const u = trip[i].u;
    if (i < 2) return put(i, u <= 1 ? at(lanes[i], u) : beyond(i, u - 1));
    if (u <= 1) return put(2, at(lanes[2], u * stopAt));
    if (u <= 2) return put(2, loop(u - 1));
    if (u <= 3) return put(2, at(lanes[2], rejoinAt + (1 - rejoinAt) * (u - 2)));
    return put(2, beyond(2, u - 3));
  };

  const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
  tl.timeScale(1.6);   // the times below are the diagram's own seconds; on screen it plays in a little over 6
  finishers.push(() => tl.progress(1));
  const go = (i, from, to, when, dur, ease = 'power1.inOut') => tl.fromTo(trip[i], { u: from }, { u: to, duration: dur, ease, immediateRender: false, onUpdate: () => place(i) }, when);
  const stage = (i, when, length) => tl.addLabel('s' + i, when).fromTo(bars[i], { scaleX: 0 }, { scaleX: 1, duration: length, ease: 'none' }, when);
  const say = (i, when) => tl.to(labels[i], { opacity: 1, y: 0, duration: 0.6, ease: 'power2.out' }, when);
  const show = (i, when) => tl.to(agents[i], { opacity: 1, duration: 0.3, ease: 'none' }, when);
  const hide = (i, when) => tl.to(agents[i], { opacity: 0, duration: 0.25, ease: 'none' }, when);
  const check = (when, colour) => tl.to(gates, { stroke: colour, duration: 0.14, ease: 'none' }, when).to(gates, { stroke: TEAL, duration: 0.5, ease: 'power1.out' }, when + 0.14);

  gsap.set(q('.f-spec'), { opacity: 0, scale: 0.85, transformOrigin: '50% 50%' });
  gsap.set(q('.f-specline, .f-lane, .f-gate, .f-fail, .f-out, .f-ring'), { strokeDasharray: 1, strokeDashoffset: 1 });
  gsap.set(agents, { opacity: 0 });
  gsap.set(q('.f-failhead'), { opacity: 0 });
  gsap.set(q('.f-disc'), { scale: 0, transformOrigin: '50% 50%' });
  gsap.set(labels, { opacity: 0, y: 6 });
  [0, 1, 2].forEach(place);

  // 1. Specify: the specification is written.
  stage(0, 0, 1.6);
  tl.to(q('.f-spec'), { opacity: 1, scale: 1, duration: 0.7, ease: 'power3.out' }, 0)
    .to(q('.f-specline'), { strokeDashoffset: 0, duration: 0.45, stagger: 0.2 }, 0.4);
  say(0, 0.5);

  // 2. Divide: three sessions leave the specification and work side by side.
  stage(1, 1.6, 2.6);
  tl.to(lanes, { strokeDashoffset: 0, duration: 1.2, stagger: 0.1 }, 1.6);
  say(1, 2.0);
  [0, 1, 2].forEach((i) => { show(i, 1.9 + i * 0.14); go(i, 0, 1, 1.9 + i * 0.14, 2.1); });
  tl.to(gates, { strokeDashoffset: 0, duration: 0.5, stagger: 0.1 }, 3.4);
  say(2, 3.5);

  // 3. Verify: two pass straight through; the third is stopped and sent back.
  stage(2, 4.2, 3.9);
  check(4.2, CREAM);
  tl.to(outs[0], { strokeDashoffset: 0, duration: 0.95, ease: 'power1.inOut' }, 4.15); go(0, 1, 2, 4.2, 1.4); hide(0, 5.4);
  check(4.5, CREAM);
  tl.to(outs[1], { strokeDashoffset: 0, duration: 0.8, ease: 'power1.inOut' }, 4.45); go(1, 1, 2, 4.5, 1.2); hide(1, 5.5);
  tl.to(q('.f-disc'), { scale: 0.62, duration: 0.5, ease: 'back.out(2)' }, 5.45)
    .to(q('.f-disc'), { scale: 0.82, duration: 0.4, ease: 'back.out(2)' }, 5.6);
  check(4.8, CORAL);
  tl.to(agents[2], { fill: CORAL, duration: 0.2, ease: 'none' }, 4.8)
    .to(q('.f-fail'), { strokeDashoffset: 0, duration: 1.0, ease: 'power1.inOut' }, 4.9)
    .to(q('.f-failhead'), { opacity: 1, duration: 0.2 }, 5.85);
  say(3, 5.1);
  go(2, 1, 2, 5.05, 1.5);
  tl.to(agents[2], { fill: CREAM, duration: 0.35, ease: 'none' }, 6.45);
  go(2, 2, 3, 6.6, 1.2);
  check(7.8, CREAM);

  // 4. Review: the last one passes, the work is whole, and a ring closes around it.
  stage(3, 8.1, 1.9);
  tl.to(outs[2], { strokeDashoffset: 0, duration: 0.8, ease: 'power1.inOut' }, 7.75); go(2, 3, 4, 7.8, 1.2); hide(2, 8.8);
  tl.to(q('.f-disc'), { scale: 1, duration: 0.5, ease: 'back.out(2.2)' }, 8.85)
    .to(q('.f-ring'), { strokeDashoffset: 0, duration: 0.8, ease: 'power2.inOut' }, 9.0);
  say(4, 9.1);
  tl.addLabel('end', 10.0);

  ScrollTrigger.create({ trigger: flow, start: 'top 70%', once: true, onEnter: () => tl.play(0) });
  buttons.forEach((b, i) => b.addEventListener('click', () => { tl.pause(); tl.tweenFromTo('s' + i, i < 3 ? 's' + (i + 1) : 'end', { ease: 'none' }); }));
}

/* ---------- Contact: the coral disc rises with the scroll until it fills the band ---------- */
function contact() {
  const band = $('.band-accent');
  const disc = $('.contact-disc');
  if (band && disc) {
    // moved with a transform, which the browser can do without laying the page out again
    gsap.fromTo(disc, { y: 0 }, { y: () => -(band.offsetHeight + Math.max(innerWidth, innerHeight) * 0.18), ease: 'none', scrollTrigger: { trigger: band, start: 'top bottom', end: 'top 30%', scrub: true, invalidateOnRefresh: true } });
  }
}

/* ---------- Under the end of the page ----------
   Scrolling on after the page has ended lifts it, a little further for every bit of scrolling, and the page keeps
   sinking back, so it has to be scrolled continuously to be held up. Underneath, Mallow runs on his wheel as fast
   as the visitor scrolls, and a counter adds up the distance. */
function encore() {
  const layer = $('#encore');
  if (!layer) return;
  const wheel = $('.encore-wheel', layer);
  const mallow = $('.encore-mallow', layer);
  const count = $('#encore-m', layer);
  const s = { pull: 0, speed: 0, turn: 0, metres: 0, t: 0 };
  let running = false, last = 0;
  const max = () => layer.offsetHeight;
  const atEnd = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
  // Only these three things move, and only while the page is lifted; at rest they carry no transform at all.
  const moved = [$('main'), $('.site-footer'), layer];
  const lift = (px) => { const v = px > 0.4 ? `0 ${-px.toFixed(1)}px` : ''; for (const el of moved) el.style.translate = v; };

  function frame(now) {
    const dt = Math.min((now - last) / 1000 || 0.016, 0.05);
    last = now;
    s.pull += (-s.pull * 1.9) * dt;                 // the page is always sinking back
    s.speed += (-s.speed * 3.2) * dt;               // and Mallow slows when the scrolling stops
    s.turn += s.speed * dt;
    s.metres += Math.abs(s.speed) * dt * 0.0052;    // one turn of the wheel is about 1.9 m
    s.t += dt * (2 + Math.min(Math.abs(s.speed) / 60, 14));
    lift(Math.max(s.pull, 0));
    wheel.style.rotate = s.turn.toFixed(1) + 'deg';
    mallow.style.translate = `0 ${(Math.sin(s.t * 2.2) * Math.min(Math.abs(s.speed) / 90, 7)).toFixed(1)}px`;
    mallow.style.rotate = (Math.sin(s.t * 1.1) * Math.min(Math.abs(s.speed) / 200, 4)).toFixed(2) + 'deg';
    count.textContent = s.metres.toFixed(1);
    if (s.pull > 0.4 || Math.abs(s.speed) > 2) requestAnimationFrame(frame);
    else { running = false; s.pull = 0; lift(0); }
  }
  // The page only lifts for a deliberate extra scroll: it has to have been resting at its end for a moment first.
  // A scroll or swipe that simply arrives at the bottom, still carrying momentum, does nothing.
  let endSince = 0;
  const watchEnd = () => { if (atEnd()) { if (!endSince) endSince = performance.now(); } else endSince = 0; };
  addEventListener('scroll', watchEnd, { passive: true });
  addEventListener('resize', watchEnd);
  const rested = () => endSince && performance.now() - endSince > 300;

  function tug(amount) {
    if (amount <= 0 || !atEnd()) { if (amount < 0) s.pull *= 0.5; return; }
    const room = 1 - s.pull / max();                 // it gets harder to lift the higher it is
    s.pull = Math.min(s.pull + amount * 0.85 * Math.max(room, 0.08), max());
    s.speed = Math.min(s.speed + amount * 4.2, 1500);
    if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  }
  // Wheel and trackpad: the same idea. Wheel events that follow one another closely are one gesture, and only a
  // gesture that begins with the page already resting at its end can lift it. The glide at the end of a long
  // scroll is still part of the scroll that brought the page there, so it does nothing.
  let lastWheel = 0, wheelArmed = false;
  addEventListener('wheel', (e) => {
    const now = performance.now();
    if (now - lastWheel > 200) wheelArmed = s.pull > 0.4 || (atEnd() && rested());
    lastWheel = now;
    if (wheelArmed || s.pull > 0.4) tug(e.deltaY);
  }, { passive: true });
  // Touch: only a swipe that starts with the page already resting at its end can lift it, and the first few
  // pixels of that swipe are ignored.
  let touchY = null, armed = false, slack = 0;
  addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; armed = s.pull > 0.4 || (atEnd() && rested()); slack = 0; }, { passive: true });
  addEventListener('touchmove', (e) => {
    const y = e.touches[0].clientY;
    if (touchY !== null && armed) {
      const d = touchY - y;
      if (slack < 14 && s.pull <= 0.4) slack += Math.max(d, 0); else tug(d * 1.5);
    }
    touchY = y;
  }, { passive: true });
  addEventListener('touchend', () => { touchY = null; armed = false; }, { passive: true });
  addEventListener('keydown', (e) => { if ((e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') && atEnd() && rested()) tug(e.key === 'ArrowDown' ? 60 : 160); });
  watchEnd();
}
