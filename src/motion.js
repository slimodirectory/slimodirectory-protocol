// Motion: spring reveals, count-up, parallax, progress, spotlight. All of it has an instant path
// for prefers-reduced-motion and a timer failsafe so content never stays hidden.
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const FAILSAFE_MS = 2200;

/* ---- damped spring solver (semi-implicit Euler, fixed 1/120 s substeps) ---- */
const springs = new Set();
let ticking = false, last = 0;
const K = 190, C = 21; // stiffness, damping: slightly under critical, one soft overshoot
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t;
  for (const s of [...springs]) {
    if (t < s.start) continue;
    let n = Math.ceil(dt * 120);
    const h = dt / n;
    while (n--) { s.v += (-K * (s.x - 1) - C * s.v) * h; s.x += s.v * h; }
    s.apply(s.x);
    if (Math.abs(s.x - 1) < 0.002 && Math.abs(s.v) < 0.02) finish(s);
  }
  if (springs.size) requestAnimationFrame(frame); else ticking = false;
}
function finish(s) { if (!springs.delete(s)) return; clearTimeout(s.timer); s.apply(1, true); s.done?.(); }
export function spring(apply, { delay = 0, done } = {}) {
  if (reduced()) { apply(1, true); done?.(); return; }
  apply(0);
  const s = { x: 0, v: 0, apply, done, start: performance.now() + delay };
  s.timer = setTimeout(() => finish(s), FAILSAFE_MS + delay); // failsafe if rAF is throttled
  springs.add(s);
  if (!ticking) { ticking = true; last = performance.now(); requestAnimationFrame(frame); }
}
const lift = (el, dist = 26) => (p, final) => {
  if (final) { el.style.opacity = '1'; el.style.transform = ''; el.style.willChange = ''; return; }
  el.style.opacity = String(Math.max(0, Math.min(1, p * 1.4)));
  el.style.transform = `translate3d(0, ${(1 - p) * dist}px, 0)`;
};

/* ---- scroll reveal with stagger ---- */
export function initReveal() {
  const items = [...document.querySelectorAll('[data-reveal]')];
  const show = (el, delay = 0) => {
    if (el.dataset.shown) return;
    el.dataset.shown = '1';
    spring(lift(el), { delay });
  };
  const timers = [];
  if (!('IntersectionObserver' in window)) items.forEach((el) => show(el));
  else {
    const io = new IntersectionObserver((es) => {
      const vis = es.filter((e) => e.isIntersecting);
      vis.forEach((e, i) => { io.unobserve(e.target); show(e.target, i * 70); });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
    items.forEach((el) => io.observe(el));
  }
  // failsafe: whatever is still hidden after the window becomes visible
  timers.push(setTimeout(() => items.forEach((el) => { if (!el.dataset.shown) { el.dataset.shown = '1'; el.style.opacity = ''; el.style.transform = ''; } }), FAILSAFE_MS));
}

/* ---- headline: word by word spring ---- */
export function initHeadline(el) {
  if (!el) return;
  const words = el.textContent.trim().split(/\s+/);
  el.setAttribute('aria-label', el.textContent.trim());
  el.textContent = '';
  const spans = words.map((w, i) => {
    const s = document.createElement('span'); s.className = 'w'; s.setAttribute('aria-hidden', 'true'); s.textContent = w;
    el.appendChild(s); if (i < words.length - 1) el.appendChild(document.createTextNode(' '));
    return s;
  });
  el.dataset.split = '1';
  spans.forEach((s, i) => spring(lift(s, 34), { delay: 120 + i * 70 }));
  setTimeout(() => spans.forEach((s) => { s.style.opacity = '1'; s.style.transform = ''; }), FAILSAFE_MS); // failsafe
}

/* ---- progress bar ---- */
export function initProgress() {
  const bar = document.querySelector('#progress i'); if (!bar) return;
  let q = false;
  const upd = () => { q = false; const h = document.documentElement.scrollHeight - innerHeight; bar.style.transform = `scaleX(${h > 0 ? Math.min(1, scrollY / h) : 0})`; };
  const req = () => { if (!q) { q = true; requestAnimationFrame(upd); } };
  addEventListener('scroll', req, { passive: true }); addEventListener('resize', req); upd();
}

/* ---- hero parallax: pointer + scroll, loop runs only while it is moving ---- */
export function initParallax() {
  const hero = document.querySelector('.band'); if (!hero || reduced()) return;
  const layers = [...hero.querySelectorAll('[data-depth]')].map((el) => ({ el, d: parseFloat(el.dataset.depth), x: 0, y: 0 }));
  let tx = 0, ty = 0, on = true, run = false;
  const loop = () => {
    let moving = false;
    const sy = Math.min(scrollY, 900);
    for (const l of layers) {
      const gx = tx * l.d * 900, gy = ty * l.d * 900 + sy * l.d * 2.2;
      l.x += (gx - l.x) * 0.08; l.y += (gy - l.y) * 0.08;
      if (Math.abs(gx - l.x) > 0.05 || Math.abs(gy - l.y) > 0.05) moving = true;
      l.el.style.transform = `translate3d(${l.x.toFixed(2)}px, ${l.y.toFixed(2)}px, 0)`;
    }
    if (moving && on) requestAnimationFrame(loop); else run = false;
  };
  const kick = () => { if (!run && on) { run = true; requestAnimationFrame(loop); } };
  hero.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const r = hero.getBoundingClientRect(); tx = (e.clientX - r.left) / r.width - 0.5; ty = (e.clientY - r.top) / r.height - 0.5; kick(); }, { passive: true });
  addEventListener('scroll', kick, { passive: true });
  if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on) kick(); }).observe(hero);
}

/* ---- spotlight: pointer position written to CSS vars of the hovered .spot/.mrow/... ---- */
export function initSpotlight() {
  let q = null, queued = false;
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || reduced()) return;
    const el = e.target.closest?.('.mrow, .ca-copy, .code, .row.rec, a.social');
    if (!el) return;
    q = [el, e.clientX, e.clientY];
    if (queued) return; queued = true;
    requestAnimationFrame(() => { queued = false; if (!q) return; const [t, x, y] = q; const r = t.getBoundingClientRect(); t.style.setProperty('--mx', x - r.left + 'px'); t.style.setProperty('--my', y - r.top + 'px'); q = null; });
  }, { passive: true });
}

/* ---- count-up with flash ---- */
const ease = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
export function setNumber(node, to, fmt, { flash = true } = {}) {
  const from = node._v;
  const same = from === to || (from == null && to == null);
  node._v = to;
  const text = fmt(to);
  if (same && node.textContent) return;
  clearTimeout(node._ft);
  const direct = () => { node.textContent = text; };
  if (to == null || reduced()) { direct(); }
  else {
    const start = from == null ? 0 : from, t0 = performance.now(), dur = from == null ? 900 : 600;
    const step = (t) => {
      const p = ease((t - t0) / dur);
      if (node._v !== to) return; // superseded
      node.textContent = p >= 1 ? text : fmt(start + (to - start) * p);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    node._ft = setTimeout(direct, dur + 250); // failsafe: final value even if rAF is throttled
  }
  if (flash && from != null && to != null && !reduced()) {
    const cls = to > from ? 'flash-up' : 'flash-down';
    node.classList.remove('flash-up', 'flash-down'); void node.offsetWidth; node.classList.add(cls);
    setTimeout(() => node.classList.remove(cls), 1000);
  }
}
