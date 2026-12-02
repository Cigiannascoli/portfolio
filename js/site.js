// Shared behaviour for every page: copy summary, the quick menu, the image viewer and small motion hooks.
// The pages read fine without it. The 3D scenes are loaded separately, only where and when they are needed.
const root = document.documentElement;
const body = document.body;
const ROOT = body.dataset.root || '';
const EMAIL = body.dataset.email;
const GITHUB = body.dataset.github;
const GITHUB_HOBBY = body.dataset.githubHobby;
const LINKEDIN = body.dataset.linkedin;
const DATA = JSON.parse(document.getElementById('site-data')?.textContent || '{"projects":[]}');
const isHome = !!document.getElementById('top');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
// The finished, unmoving page: for visitors who ask for reduced motion, and for browsers driven by a program.
const staticPage = calm.matches || root.classList.contains('still');
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

// Keyboard-initiated actions do not animate (see the matching rule in the stylesheet).
addEventListener('keydown', () => { root.dataset.input = 'keyboard'; });
addEventListener('pointerdown', () => { delete root.dataset.input; });

/* ---------- Toast ---------- */
const toast = $('#toast');
let toastTimer;
function say(message) {
  toast.textContent = message;
  toast.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-on'), 2600);
}

/* ---------- Copy ---------- */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

// The summary is written once, when the site is built, and travels with every page (see summary_text in build.py).
function summaryText() {
  return DATA.summary || ['Chris Giannascoli', new URL(ROOT || './', location.href).href, EMAIL].join('\n');
}

async function runCopy(kind, button) {
  const ok = await copyText(kind === 'email' ? EMAIL : summaryText());
  const done = kind === 'email' ? 'Email address copied' : 'Summary copied';
  say(ok ? done + '.' : 'The browser blocked copying. ' + (kind === 'email' ? EMAIL : 'Please select the text instead.'));
  if (ok && button) {
    const label = button.textContent;
    button.textContent = button.dataset.done || done;
    button.classList.add('is-done');
    setTimeout(() => { button.textContent = label; button.classList.remove('is-done'); }, 1800);
  }
}

/* ---------- Quick menu ---------- */
const jump = $('#jump');
const jumpInput = $('#jump-input');
const jumpList = $('#jump-list');

function goSection(id) {
  return () => {
    const el = isHome ? document.getElementById(id) : null;
    if (!el) { location.href = (ROOT || './') + '#' + id; return; }
    history.replaceState(null, '', '#' + id);
    el.scrollIntoView();
    el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  };
}
const goTo = (href) => () => { location.href = href; };
const download = (href) => () => {
  const a = document.createElement('a');
  a.href = href; a.download = '';
  document.body.append(a); a.click(); a.remove();
};

const commands = [
  { label: 'AI approach', kind: 'Section', words: 'process method agents', run: goSection('approach') },
  { label: 'Selected work', kind: 'Section', words: 'projects', run: goSection('work') },
  { label: 'Experience', kind: 'Section', words: 'vendidit job roles training communications', run: goSection('experience') },
  { label: 'Design', kind: 'Section', words: 'logos posters 3d models', run: goSection('design') },
  { label: 'About', kind: 'Section', run: goSection('about') },
  { label: 'Contact', kind: 'Section', run: goSection('contact') },
  ...DATA.projects.map((p) => ({ label: p.title, kind: 'Case study', words: p.kind, run: goTo(p.href) })),
  { label: 'Copy a summary', kind: 'Action', words: 'recruiter notes share', run: () => runCopy('summary') },
  { label: 'Copy email address', kind: 'Action', words: 'contact mail', run: () => runCopy('email') },
  { label: 'Download résumé, designed PDF', kind: 'Action', words: 'resume cv', run: download(ROOT + 'resume/Chris-Giannascoli-Resume.pdf') },
  { label: 'Download résumé, plain PDF', kind: 'Action', words: 'resume cv ats', run: download(ROOT + 'resume/Chris-Giannascoli-Resume-Plain.pdf') },
  { label: 'Download résumé, Word document', kind: 'Action', words: 'resume cv docx ats', run: download(ROOT + 'resume/Chris-Giannascoli-Resume-Plain.docx') },
  { label: 'Open LinkedIn', kind: 'Link', words: 'profile connect', run: () => window.open(LINKEDIN, '_blank', 'noopener') },
  { label: 'Open GitHub, professional', kind: 'Link', words: 'code repositories cigiannascoli', run: () => window.open(GITHUB, '_blank', 'noopener') },
  { label: 'Open GitHub, hobby projects', kind: 'Link', words: 'code repositories meekthesneak personal', run: () => window.open(GITHUB_HOBBY, '_blank', 'noopener') },
];

let shown = [];
let active = 0;

function renderJump() {
  const q = jumpInput.value.trim().toLowerCase();
  const rank = (c) => {
    if (!q) return 0;
    const label = c.label.toLowerCase();
    if (label.startsWith(q) || label.includes(' ' + q)) return 0;
    if (label.includes(q)) return 1;
    if ((c.kind + ' ' + (c.words || '')).toLowerCase().includes(q)) return 2;
    return -1;
  };
  shown = commands.map((c, i) => ({ c, i, r: rank(c) })).filter((x) => x.r >= 0).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.c);
  active = Math.min(active, Math.max(shown.length - 1, 0));
  jumpList.textContent = '';
  if (!shown.length) {
    const li = document.createElement('li');
    li.className = 'jump-empty';
    li.setAttribute('role', 'presentation');
    li.textContent = 'Nothing matches "' + jumpInput.value.trim() + '". Try "resume", "email" or a project name.';
    jumpList.append(li);
    jumpInput.removeAttribute('aria-activedescendant');
    return;
  }
  shown.forEach((c, i) => {
    const li = document.createElement('li');
    li.id = 'jump-opt-' + i;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(i === active));
    const name = document.createElement('span');
    name.textContent = c.label;
    const kind = document.createElement('small');
    kind.textContent = c.kind;
    li.append(name, kind);
    li.addEventListener('click', () => choose(i));
    li.addEventListener('pointermove', () => { if (active !== i) { active = i; markActive(); } });
    jumpList.append(li);
  });
  jumpInput.setAttribute('aria-activedescendant', 'jump-opt-' + active);
}
function markActive() {
  $$('[role="option"]', jumpList).forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
  const el = $('#jump-opt-' + active);
  if (el) { el.scrollIntoView({ block: 'nearest' }); jumpInput.setAttribute('aria-activedescendant', el.id); }
}
function choose(i) {
  const c = shown[i];
  if (!c) return;
  jump.close();
  c.run();
}
function openJump() {
  if (jump.open) return;
  jumpInput.value = '';
  active = 0;
  renderJump();
  jump.showModal();
  jumpInput.focus();
}
jumpInput.addEventListener('input', () => { active = 0; renderJump(); });
jumpInput.addEventListener('keydown', (e) => {
  const n = Math.max(shown.length, 1);
  if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % n; markActive(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); active = (active - 1 + n) % n; markActive(); }
  else if (e.key === 'Home') { e.preventDefault(); active = 0; markActive(); }
  else if (e.key === 'End') { e.preventDefault(); active = Math.max(shown.length - 1, 0); markActive(); }
  else if (e.key === 'Enter') { e.preventDefault(); choose(active); }
});
jump.addEventListener('click', (e) => { if (e.target === jump) jump.close(); });
addEventListener('keydown', (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openJump(); }
  else if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); openJump(); }
});
if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) {
  $$('.kbd').forEach((k) => { if (k.textContent.trim() === 'Ctrl K') k.textContent = '⌘ K'; });
}

/* ---------- Buttons with data-action ---------- */
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]');
  if (!b) return;
  if (b.dataset.action === 'copy-summary') runCopy('summary', b);
  else if (b.dataset.action === 'copy-email') runCopy('email', b);
  else if (b.dataset.action === 'open-jump') openJump();
});

/* ---------- Image viewer ---------- */
const viewer = $('#viewer');
const viewerBody = $('#viewer-body');
$$('.zoom').forEach((b) => b.addEventListener('click', () => {
  const thumb = $('img', b);
  const img = document.createElement('img');
  img.src = b.dataset.zoom;
  img.alt = thumb ? thumb.alt : '';
  viewerBody.textContent = '';
  viewerBody.append(img);
  viewer.showModal();
  viewer.scrollTop = 0;
}));
viewer.addEventListener('click', (e) => { if (e.target === viewer) viewer.close(); });

/* ---------- Scroll-in reveals, once each ---------- */
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.classList.add('is-in');
      io.unobserve(en.target);
      // Once a project card has arrived, its diagonal cut is taken off again: a cut-out shape over a playing video
      // is expensive for the browser to keep drawing while the page scrolls.
      if (en.target.classList.contains('work-card')) setTimeout(() => en.target.classList.remove('reveal'), 1400);
    });
  }, { threshold: 0, rootMargin: '0px 0px -10% 0px' });   // as soon as any part of it is a little way into the screen, however tall it is
  $$('.reveal').forEach((el) => io.observe(el));
} else {
  $$('.reveal').forEach((el) => el.classList.add('is-in'));
}

/* ---------- Header: solid once the page has scrolled, and the current section in the nav ---------- */
const header = $('.site-header');
const onScroll = () => header.classList.toggle('is-scrolled', scrollY > 8);
addEventListener('scroll', onScroll, { passive: true });
onScroll();
if (isHome) {
  // The link for the section under the middle of the screen is marked as current. Section positions are measured
  // when the layout changes, not while scrolling, and the check runs at most once a frame.
  const links = $$('.nav a');
  const spots = links.map((a) => ({ a, el: document.getElementById(a.getAttribute('href').split('#')[1]), top: 0 })).filter((x) => x.el);
  const measure = () => { for (const s of spots) s.top = s.el.getBoundingClientRect().top + scrollY; };
  let marked = null, queued = false;
  const mark = () => {
    queued = false;
    const mid = scrollY + innerHeight * 0.5;
    let now = null;
    for (const s of spots) if (s.top <= mid) now = s.a;
    if (now === marked) return;
    if (marked) marked.removeAttribute('aria-current');
    if (now) now.setAttribute('aria-current', 'true');
    marked = now;
  };
  const onMove = () => { if (!queued) { queued = true; requestAnimationFrame(mark); } };
  addEventListener('scroll', onMove, { passive: true });
  new ResizeObserver(() => { measure(); onMove(); }).observe(document.body);
  measure(); mark();
}

/* ---------- Arriving at a section from another page (for example "Design" clicked on a case study) ----------
   The browser starts gliding to the section while the page is still settling, and gets cut short. Once everything
   has loaded, go straight there, unless the visitor has already started scrolling. */
if (isHome && location.hash.length > 1) {
  let touched = false;
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((t) => addEventListener(t, () => { touched = true; }, { once: true, passive: true }));
  const land = () => {
    const el = !touched && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el) el.scrollIntoView({ behavior: 'instant', block: 'start' });
  };
  addEventListener('load', () => { setTimeout(land, 80); setTimeout(land, 500); });
}

/* ---------- The page ends with the contact band filling the screen: it needs to know how tall the footer is ---------- */
const foot = $('.site-footer');
if (foot && 'ResizeObserver' in window) new ResizeObserver(() => root.style.setProperty('--footer-h', foot.offsetHeight + 'px')).observe(foot);

/* ---------- Motion: smooth scrolling and the scroll-driven scenes (js/motion.js) ----------
   The small script in the page head has already decided, before the first paint, whether this visit will move
   (class "anim" on <html>: motion allowed). If the motion library did not arrive, the page stays still. */
let motion = null;
if (root.classList.contains('anim')) {
  const still = (err) => { root.classList.remove('anim'); if (err) console.warn('Motion unavailable, showing the still page.', err); };
  if (window.gsap && window.ScrollTrigger) import('./motion.js').then((m) => { motion = m; m.initMotion({ isHome }); }).catch(still);
  else still();
}

/* ---------- Printing, or saving as a PDF: everything is shown, finished, before the page is laid out ----------
   Parts of the page start hidden and arrive as they are scrolled to. Paper has no scrolling, so the class that
   allows those hidden starts is taken off, every animation is run to its end, and pictures further down the page
   are asked for now instead of when they would have come into view. */
const forPaper = () => {
  root.classList.remove('js', 'anim');
  root.classList.add('still');
  $$('.reveal').forEach((el) => el.classList.add('is-in'));
  $$('img[loading="lazy"]').forEach((img) => { img.loading = 'eager'; });
  try { motion?.finishMotion(); } catch { /* the still page is already complete */ }
};
addEventListener('beforeprint', forPaper);
// A browser driven by a program does not scroll the way a person does, so it is given every picture straight away.
// For everyone else, once the page has settled, the pictures further down are fetched quietly, a few at a time, so
// that printing or saving the page a moment later has them all. Visitors who have asked to save data are left alone.
if (root.classList.contains('still')) {
  $$('img[loading="lazy"]').forEach((img) => { img.loading = 'eager'; });
} else if (!(navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType || '')))) {
  addEventListener('load', () => setTimeout(() => {
    const rest = $$('img[loading="lazy"]');
    let at = 0;
    const some = () => {
      rest.slice(at, at + 4).forEach((img) => { img.loading = 'eager'; });
      at += 4;
      if (at < rest.length) setTimeout(some, 200);
    };
    some();
  }, 1200));
}
matchMedia('print').addEventListener?.('change', (e) => { if (e.matches) forPaper(); });

/* ---------- Slide decks: a thumbnail puts its slide in the large frame ----------
   The new slide is loaded first and only then swapped in, so the frame never repeats the slide it was already
   showing. The other slides of a deck are fetched quietly when the deck comes near the screen. */
$$('[data-deck]').forEach((deck) => {
  const main = $('.deck-main', deck);
  const img = $('img', main);
  const zoom = $('.zoom', main);
  const caption = $('figcaption', main);
  const thumbs = $$('.deck-thumb', deck);
  const loaded = new Map();
  const fetchSlide = (src) => {
    if (!loaded.has(src)) {
      const pre = new Image();
      pre.src = src;
      loaded.set(src, (pre.decode ? pre.decode() : new Promise((r) => { pre.onload = pre.onerror = r; })).catch(() => {}).then(() => pre));
    }
    return loaded.get(src);
  };
  if ('IntersectionObserver' in window) {
    const near = new IntersectionObserver((entries) => {
      if (!entries.some((en) => en.isIntersecting)) return;
      near.disconnect();
      thumbs.forEach((t) => fetchSlide(t.getAttribute('href')));
    }, { rootMargin: '600px 0px' });
    near.observe(deck);
  }
  let wanted = null;
  thumbs.forEach((t) => {
    t.setAttribute('role', 'button');
    t.addEventListener('click', (e) => {
      e.preventDefault();
      if (t.getAttribute('aria-current') === 'true') return;
      const src = t.getAttribute('href');
      thumbs.forEach((o) => o.removeAttribute('aria-current'));
      t.setAttribute('aria-current', 'true');   // the thumbnail answers at once
      wanted = src;
      fetchSlide(src).then(() => {
        if (wanted !== src) return;              // a later click has overtaken this one
        img.src = src;
        img.alt = t.dataset.alt;
        zoom.dataset.zoom = src;
        caption.textContent = t.dataset.caption;
        main.classList.remove('is-changing');
        void main.offsetWidth;   // restart the wipe
        main.classList.add('is-changing');
      });
    });
    t.addEventListener('keydown', (e) => { if (e.key === ' ') { e.preventDefault(); t.click(); } });
  });
});

/* ---------- The tab icon: the ring circles the disc, as it does in the opening ----------
   Browsers do not animate an icon file by themselves, so the icon is redrawn a few times a second while this tab
   is the one being looked at. With reduced motion, or in a browser that cannot do this, the still icon stays. */
if (!staticPage) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  let link = null, timer = null;
  const frame = () => {
    const turn = ((performance.now() / 9000) % 1) * Math.PI * 2 + Math.PI * 0.75;   // one turn every 9 seconds, starting where the still icon has it
    g.fillStyle = '#1E4630'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#EAB71E'; g.beginPath(); g.arc(32, 32, 16, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#F3EBDD'; g.lineWidth = 3.5;
    g.beginPath(); g.arc(32 + Math.cos(turn) * 8, 32 + Math.sin(turn) * 8, 16, 0, Math.PI * 2); g.stroke();
    try { link.href = c.toDataURL('image/png'); } catch { clearInterval(timer); }
  };
  const start = () => {
    if (timer || document.hidden) return;
    if (!link) {
      $$('link[rel="icon"]').forEach((l) => l.remove());
      link = document.createElement('link');
      link.rel = 'icon'; link.type = 'image/png';
      document.head.append(link);
    }
    frame();
    timer = setInterval(frame, 125);
  };
  const stop = () => { clearInterval(timer); timer = null; };
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  addEventListener('load', start);
}

/* ---------- Looping videos play only while they are on screen. With reduced motion they wait for the visitor. ---------- */
const loops = $$('video.loop');
if (loops.length) {
  if (staticPage || !('IntersectionObserver' in window)) {
    loops.forEach((v) => { v.controls = true; });
  } else {
    const vo = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) en.target.play().catch(() => { en.target.controls = true; }); else en.target.pause(); });
    }, { threshold: 0.25 });
    loops.forEach((v) => vo.observe(v));
  }
}

/* ---------- 3D models ----------
   Each tile shows its still render. The model itself, and the 3D library, are fetched only when a visitor points
   at a tile for a moment, taps it, or uses its button, so scrolling through the gallery never waits on them.
   With reduced motion, or without WebGL, the stills are all there is. */
if (!staticPage && root.classList.contains('webgl')) {
  const models = $$('.model[data-model]');
  let lib = null;
  const start = (fig) => {
    if (fig.dataset.state) return;
    fig.dataset.state = 'loading';
    fig.classList.add('is-loading');
    const go = $('.model-go', fig);
    if (go) go.textContent = 'Loading';
    lib = lib || import('./models3d.js');
    lib.then(({ mountModel }) => mountModel(fig))
      .then(() => { fig.dataset.state = 'live'; })
      .catch((err) => { delete fig.dataset.state; if (go) go.textContent = 'View in 3D'; console.warn('3D model unavailable, showing the still image.', err); })
      .finally(() => fig.classList.remove('is-loading'));
  };
  models.forEach((fig) => {
    const stage = $('.model-stage', fig);
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'model-go';
    go.textContent = 'View in 3D';
    go.setAttribute('aria-label', 'View in 3D: ' + ($('figcaption', fig)?.textContent.trim() || 'model'));
    stage.append(go);
    go.addEventListener('click', () => start(fig));
    let wait = null;
    stage.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') wait = setTimeout(() => start(fig), 180); });
    stage.addEventListener('pointerleave', () => clearTimeout(wait));
    stage.addEventListener('click', () => start(fig));
  });
  if (models.length) root.classList.add('has-3d');
}
