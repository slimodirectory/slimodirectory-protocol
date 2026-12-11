// Verification harness. Builds a stated-register variant into .internal/variant, then drives dist/ (absent) and the variant (stated).
// Every anchor reads the current register record at runtime; nothing is hard-wired to one state.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
let pass = 0, fail = 0; const fails = [];
const ok = (c, m) => { if (c) pass++; else { fail++; fails.push(m); console.log('  FAIL', m); } };
const sec = (t) => console.log('\n# ' + t);

// ---------- static checks ----------
sec('dist integrity');
execFileSync('node', ['scripts/build.mjs'], { stdio: 'ignore' });
execFileSync('node', ['scripts/build.mjs', '--register', '.internal/register.stated.js', '--out', '.internal/variant'], { stdio: 'ignore' });
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const root of ['dist', '.internal/variant']) {
  const html = fs.readFileSync(root + '/index.html', 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="([^"#:]+?)"/g)].map((m) => m[1]).filter((r) => !/^https?:/.test(r) && !r.startsWith("/v1")); // /v1 is the API route served by functions/
  const cssF = refs.find((r) => r.endsWith('.css')); const css = fs.readFileSync(path.join(root, cssF), 'utf8');
  const urls = [...css.matchAll(/url\(["']?([^)"']+)["']?\)/g)].map((m) => path.posix.join(path.posix.dirname(cssF), m[1]));
  const all = [...new Set([...refs, ...urls])];
  const missing = all.filter((r) => !fs.existsSync(path.join(root, r)));
  ok(missing.length === 0, `${root}: every referenced file exists (${all.length} refs, missing: ${missing.join(',')})`);
  ok(refs.includes('img/slimo-mark-64.png') && refs.includes('img/slimo-logo-480.png'), `${root}: logo copies referenced by index.html`);
  const files = walk(root).map((f) => f.split(path.sep).join('/'));
  ok(!files.some((f) => /SLIMODIRECTORY|brand\/|reference\//i.test(f)), `${root}: no brand/ or reference/ files`);
  for (const f of files.filter((f) => f.endsWith('.png'))) { const b = fs.readFileSync(f); let p = 8; const ch = []; while (p < b.length) { const l = b.readUInt32BE(p); ch.push(b.slice(p + 4, p + 8).toString()); p += 12 + l; } ok(!ch.some((c) => ['tEXt', 'iTXt', 'zTXt', 'eXIf'].includes(c)), `${f}: no EXIF/XMP/text chunks`); ok(!b.includes('Canva') && !b.includes('xmpmeta'), `${f}: no Canva/XMP bytes`); }
}
ok(fs.existsSync('dist/favicon.svg') && /viewBox="0 0 32 32"/.test(fs.readFileSync('dist/favicon.svg', 'utf8')), 'favicon.svg is 32x32');
const srcFiles = walk('src').filter((f) => !f.endsWith('tokens.css'));
ok(!srcFiles.some((f) => /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![\w-])/.test(fs.readFileSync(f, 'utf8').replace(/&#\d+;/g, ''))), 'colour literals live only in tokens.css');
ok(!walk('src').some((f) => /\d\s?ch\b/.test(fs.readFileSync(f, 'utf8').replace(/\bch\b[^;]*;?/g, (m) => (m.startsWith('ch') ? '' : m)))) || !/\b\d+(\.\d+)?ch\b/.test(fs.readFileSync('src/styles.css', 'utf8')), 'no ch units in CSS');
ok(!fs.existsSync('CLAUDE.md') && !fs.existsSync('.claude') && !fs.existsSync('.env') && !walk('.').filter((f) => !f.includes('node_modules') && !f.includes('.internal')).some((f) => /\.env/.test(path.basename(f))), 'no CLAUDE.md, .claude/, .env');

// ---------- 2-gram check vs reference copy ----------
sec('copy vs reference');
if (fs.existsSync('.internal/ref.html')) {
  const norm = (t) => t.toLowerCase().replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  const refText = [fs.readFileSync('.internal/ref.html', 'utf8'), fs.readFileSync('.internal/ref-extra.txt', 'utf8'), fs.readFileSync('.internal/ref_app.js', 'utf8').match(/'[^']{12,}'|"[^"]{12,}"|`[^`]{12,}`/g)?.join(' ') || ''].join(' ');
  const rw = norm(refText); const bg = new Set(); for (let i = 0; i < rw.length - 1; i++) bg.add(rw[i] + ' ' + rw[i + 1]);
  const strs = [...(fs.readFileSync('src/main.js', 'utf8') + fs.readFileSync('src/gates.js', 'utf8') + fs.readFileSync('src/render.js', 'utf8')).matchAll(/(['"`])([A-Z<][A-Za-z<>/ ,.’“”-]{10,}?)/g)].map((m) => m[2]).join(' ');
  const mine = norm(fs.readFileSync('src/index.html', 'utf8') + ' ' + strs);
  const shared = []; for (let i = 0; i < mine.length - 1; i++) { const g = mine[i] + ' ' + mine[i + 1]; if (bg.has(g)) shared.push(g); }
  const STOP = new Set('a an the to of on in for and or with is are it its as at by be from this that your you slimo'.split(' ')); const TECH = new Set(["get v1"]); // the HTTP request line of the Slimo API is a technical token, not prose
  const real = [...new Set(shared)].filter((g) => !TECH.has(g) && g.split(' ').some((w) => !STOP.has(w))); ok(real.length === 0, 'no shared 2-grams with the reference (stopword-only pairs excluded): ' + real.join(' | ')); console.log('    stopword-only shared pairs ignored:', [...new Set(shared)].length - real.length);
} else console.log('  (reference notes absent, skipped)');

// ---------- browser ----------
const sA = await serve(path.resolve('dist')); const sB = await serve(path.resolve('.internal/variant'));
const browser = await chromium.launch({ executablePath: EDGE });
const DATES = /\b(19|20)\d{2}\b|\b\d{1,2}:\d{2}(:\d{2})?\s?(am|pm)?\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d|\bago\b|\bas of\b|\bchecked\b|\btoday\b|\byesterday\b/i;
async function open(url, { w = 1440, h = 900, reduced = false, init, route } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(() => { window.__copied = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied.push(t); } }, configurable: true }); }); // never touch the real clipboard
  if (init) await page.addInitScript(init);
  if (route) await page.route(...route);
  await page.goto(url, { waitUntil: 'domcontentloaded' }); return { page, ctx, errs };
}
const waitBoard = (p) => p.waitForFunction(() => document.querySelectorAll('#board-rows .mrow').length >= 9, null, { timeout: 40000 });

sec('ABSENT branch (shipped dist)');
{
  const { page, ctx, errs } = await open(`http://127.0.0.1:${sA.port}/`);
  await waitBoard(page); await page.waitForTimeout(1500);
  const st = await page.evaluate(() => ({ ca: window.__slimo.caState(), rec: window.__slimo.register.ca, reg: window.__slimo.register }));
  ok(st.ca === 'absent', 'register reports ca absent');
  const d = await page.evaluate(() => { const b = document.querySelector('#ca-copy'); return { dis: b.disabled, txt: b.textContent, soc: [...document.querySelectorAll('.social')].map((s) => ({ tag: s.tagName, href: s.getAttribute('href'), kind: s.dataset.social })), ph: !!document.querySelector('.mrow.own.ph'), phImg: document.querySelector('.mrow.own.ph .tile img')?.getAttribute('src'), phTag: document.querySelector('.mrow.own.ph')?.tagName, rows: document.querySelectorAll('#board-rows .mrow').length, own: document.querySelectorAll('.mrow.own').length }; });
  ok(d.dis, 'CA control inert (disabled) when absent'); ok(d.soc.length === 2 && d.soc.every((s) => s.href === null && s.tag === 'SPAN'), 'X and GitHub icons present and inert (no href)');
  ok(d.ph && d.phTag === 'DIV' && /slimo-mark-64\.png$/.test(d.phImg || ''), 'row 1 is a non-clickable placeholder with the brand logo'); ok(d.rows === 10, 'ten rows (1 placeholder + 9 trending)');
  const cells = await page.$$eval('.mrow.own.ph .m-num', (e) => e.map((x) => x.textContent)); ok(cells.every((c) => c === '· · · · ·'), 'placeholder data cells are dots');
  const ownAnim = await page.$eval('.mrow.own', (e) => getComputedStyle(e).animationName); ok(/own-pulse/.test(ownAnim), 'ownPulse animation runs on row 1');
  const liq = await page.$$eval('.mrow:not(.own) .m-liq', (e) => e.map((x) => x.textContent)); ok(liq.every((t) => t !== '$0' && t !== '0'), 'liquidity never shows 0 (' + liq.filter((t) => t === '-').length + ' dashes)');
  const fonts = await page.evaluate(() => document.fonts.check('16px Geist') && document.fonts.check('16px "Instrument Serif"')); ok(fonts, 'open fonts load');
  const logo = await page.evaluate(() => [...document.querySelectorAll('img.mark, img.hero-logo, .mrow.own.ph .tile img')].map((i) => i.complete && i.naturalWidth > 0)); ok(logo.length === 3 && logo.every(Boolean), 'logo images render (header, hero, placeholder row)');
  const txt = await page.evaluate(() => document.body.innerText); ok(!DATES.test(txt.replace(/\$[\d.,KMB]+|[+−-]\d+\.\d+%/g, '')), 'no dates, timestamps or clock strings in visible text: ' + (DATES.exec(txt.replace(/\$[\d.,KMB]+|[+−-]\d+\.\d+%/g, ''))?.[0] || ''));
  ok(errs.length === 0, 'no page errors ' + errs.join(';'));
  await ctx.close();
}

sec('STATED branch (variant build)');
{
  const { page, ctx, errs } = await open(`http://127.0.0.1:${sB.port}/`, { route: ['**://frontend-api.pump.fun/**', (r) => r.abort()] });
  await waitBoard(page); await page.waitForTimeout(2500);
  const rec = await page.evaluate(() => window.__slimo.register.ca.value);
  const d = await page.evaluate((ca) => { const b = document.querySelector('#ca-copy'); const own = document.querySelector('.mrow.own'); return { dis: b.disabled, addr: document.querySelector('.ca-addr').textContent, ownAddr: own?.dataset.address, ownTag: own?.tagName, ph: !!document.querySelector('.mrow.ph'), dupes: [...document.querySelectorAll('#board-rows .mrow')].filter((r) => r.dataset.address === ca).length, soc: [...document.querySelectorAll('.social')].map((s) => s.getAttribute('href')), rank1: document.querySelector('#board-rows li .m-rank')?.textContent, note: document.querySelector('#board-note').hidden, pill: document.querySelector('#status-pill').dataset.state, border: getComputedStyle(document.querySelector('.mrow.own')).borderLeftWidth }; }, rec);
  ok(!d.dis && d.addr === rec, 'CA shown in full and enabled (read from register at runtime)');
  ok(d.ownAddr === rec && !d.ph && d.rank1 === '1', 'row 1 is the own token'); ok(d.dupes === 1, 'own token appears exactly once (dedup)');
  ok(d.soc.every((h) => /^https:\/\//.test(h || '')), 'social links carry derived hrefs: ' + d.soc.join(' '));
  ok(d.note && d.pill === 'live', 'pump.fun blocked: no error note, status stays live'); ok(d.border === '2px', 'own row has 2px accent left border');
  await page.click('#ca-copy'); await page.waitForTimeout(300);
  const cp = await page.evaluate(() => ({ c: window.__copied, fb: document.querySelector('#ca-fb').textContent })); ok(cp.c[0] === rec && /Copied/.test(cp.fb), 'click-to-copy writes the CA (stubbed clipboard) and shows feedback');
  // gate scanner
  await page.fill('#q', rec); let g = await page.$eval('#gate', (e) => ({ h: e.hidden, t: e.dataset.tone })); ok(!g.h && g.t === 'ok', 'gate: stated CA recognised');
  await page.fill('#q', '0x52908400098527886E0F7030069857D2E4169EE7'); g = await page.$eval('#gate', (e) => ({ h: e.hidden, t: e.dataset.tone, x: e.textContent })); ok(!g.h && g.t === 'warn' && /0x5290/.test(g.x), 'gate: 0x hex is matched against the register, not blanket-rejected');
  await page.fill('#q', 'zzzzqqq'); ok(await page.$eval('#gate', (e) => e.hidden) && !(await page.$eval('#search-empty', (e) => e.hidden)), 'plain text: no gate, empty state shown');
  await ctx.close();
  const a = await open(`http://127.0.0.1:${sA.port}/`); await waitBoard(a.page);
  await a.page.fill('#q', 'So11111111111111111111111111111111111111112'); const g2 = await a.page.$eval('#gate', (e) => ({ h: e.hidden, x: e.textContent })); ok(!g2.h && /not stated a contract/i.test(g2.x), 'gate (absent CA): unverified message'); await a.ctx.close();
  ok(errs.length === 0, 'no page errors ' + errs.join(';'));
}

sec('REVEAL FAILSAFE (rAF and IntersectionObserver disabled)');
{
  const { page, ctx } = await open(`http://127.0.0.1:${sA.port}/`, { init: () => { window.requestAnimationFrame = () => 0; window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} }; } });
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => ({ rev: [...document.querySelectorAll('[data-reveal]')].every((e) => getComputedStyle(e).opacity === '1'), words: [...document.querySelectorAll('.headline .w')].every((e) => getComputedStyle(e).opacity === '1') }));
  ok(r.rev && r.words, 'all reveals and headline complete via the timer failsafe'); await ctx.close();
}

sec('REDUCED MOTION');
{
  const { page, ctx } = await open(`http://127.0.0.1:${sB.port}/`, { reduced: true }); await waitBoard(page); await page.waitForTimeout(800);
  const r = await page.evaluate(() => ({ anims: document.getAnimations().filter((a) => a.playState === 'running').length, vis: [...document.querySelectorAll('[data-reveal], .headline .w')].every((e) => getComputedStyle(e).opacity === '1'), own: getComputedStyle(document.querySelector('.mrow.own')).animationName }));
  ok(r.anims === 0 && r.vis && r.own === 'none', 'reduced motion: zero running animations, content visible (running=' + r.anims + ')'); await ctx.close();
}

sec('POLLING (virtual clock)');
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage(); let boosts = 0;
  page.on('request', (r) => { if (/token-boosts\/top\/v1/.test(r.url())) boosts++; });
  await page.clock.install(); await page.goto(`http://127.0.0.1:${sA.port}/`);
  await page.waitForFunction(() => document.querySelector('#status-pill').dataset.state === 'live', null, { timeout: 40000 }).catch(() => {});
  const b0 = boosts; ok(b0 >= 1, 'initial fetch'); await page.clock.runFor(61000); await page.waitForTimeout(1500); ok(boosts > b0, 'polls again after 60 s'); await page.waitForTimeout(3500); // let the in-flight refresh settle
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  const b1 = boosts; await page.clock.runFor(180000); await page.waitForTimeout(800); ok(boosts === b1, 'no polling while hidden');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(1500); ok(boosts > b1, 'fetches immediately when visible again'); await ctx.close();
}

const pump = async (page, n) => { for (let i = 0; i < n; i++) { await page.clock.runFor(2000); await page.waitForTimeout(120); } }; // real I/O between virtual-time steps
sec('SOURCE FAILURE (dash + error, last good kept)');
{
  let fail = false; const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage();
  await page.route('**/api.dexscreener.com/**', (r) => (fail ? r.abort() : r.continue()));
  await page.clock.install(); await page.goto(`http://127.0.0.1:${sA.port}/`); await page.waitForFunction(() => document.querySelectorAll('#board-rows .mrow').length >= 9, null, { timeout: 40000 });
  await page.waitForTimeout(1800); const before = await page.$$eval('.m-px', (e) => e.map((x) => x.textContent).join()); fail = true; await pump(page, 45); await page.waitForTimeout(500);
  const after = await page.evaluate(() => ({ px: [...document.querySelectorAll('.m-px')].map((x) => x.textContent).join(), st: document.querySelector('#status-pill').dataset.state, note: document.querySelector('#board-note').textContent }));
  ok(after.px === before && after.st === 'error' && /previous good/i.test(after.note), 'refresh failure keeps last good rows and shows an error ' + JSON.stringify({ same: after.px === before, st: after.st, note: after.note.slice(0, 40) })); await ctx.close();
  const c2 = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p2 = await c2.newPage(); await p2.route('**/api.dexscreener.com/**', (r) => r.abort()); await p2.clock.install(); await p2.goto(`http://127.0.0.1:${sA.port}/`); await pump(p2, 25); await p2.waitForTimeout(500);
  const e2 = await p2.evaluate(() => ({ dash: [...document.querySelectorAll('.mrow:not(.own) .m-px')].every((x) => x.textContent === '-'), n: document.querySelectorAll('.mrow:not(.own)').length, note: document.querySelector('#board-note').textContent })); ok(e2.dash && e2.n === 9 && /out of reach/.test(e2.note), 'cold failure: dashes + error note'); await c2.close();
}

sec('BREAKPOINTS 360 / 390 / 430 / 1366 / 1440');
for (const [base, label] of [[sA, 'absent'], [sB, 'stated']]) for (const w of [360, 390, 430, 1366, 1440]) {
  const { page, ctx } = await open(`http://127.0.0.1:${base.port}/`, { w, h: w < 700 ? 800 : 900 }); await waitBoard(page); await page.waitForTimeout(1800);
  const m = await page.evaluate(() => { const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const small = [...document.querySelectorAll('a, button, input, .social')].filter(vis).filter((e) => !e.closest('.ticker') && !e.closest('.mrow') && !(e.classList.contains('skip'))).map((e) => { const r = e.getBoundingClientRect(); return { t: (e.id || e.className || e.tagName) + ':' + (e.textContent || '').trim().slice(0, 12), w: Math.round(r.width), h: Math.round(r.height) }; }).filter((x) => x.h < 43.5 || x.w < 43.5);
    const nav = document.querySelector('.nav').getBoundingClientRect(); const soc = [...document.querySelectorAll('.social')].map((s) => s.getBoundingClientRect());
    return { sw: document.documentElement.scrollWidth, ovf: [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.ticker') && !e.closest('.mesh')).map((e) => e.tagName + '.' + e.className).slice(0, 5), iw: innerWidth, small, navR: nav.right, socR: Math.max(...soc.map((r) => r.right)), socN: soc.length, socTop: soc.every((r) => r.top >= nav.top && r.bottom <= nav.bottom), ca: document.querySelector('#ca').getBoundingClientRect().top, caH: Math.round(document.querySelector('#ca').getBoundingClientRect().height), rowH: Math.min(...[...document.querySelectorAll('.mrow')].map((r) => r.getBoundingClientRect().height)) }; });
  ok(m.sw <= m.iw, `${label} ${w}: no horizontal scroll (${m.sw}/${m.iw}) ${m.ovf}`); ok(m.socN === 2 && m.socTop && m.socR <= m.iw, `${label} ${w}: both social icons present, top-right, inside viewport`);
  ok(m.small.length === 0, `${label} ${w}: tap targets >= 44 (${JSON.stringify(m.small)})`); ok(m.ca === 0 && m.rowH >= 48 - 1, `${label} ${w}: CA slot sticky at top, rows >= 48`);
  console.log(`    ${label} ${w}: CA bar height ${m.caH}px, min row ${Math.round(m.rowH)}px`);
  if (label === 'stated' && w === 360) { const ov = await page.evaluate(() => { const a = document.querySelector('.ca-addr').getBoundingClientRect(); return a.right <= innerWidth + 1; }); ok(ov, 'stated 360: full address wraps inside the viewport'); }
  await ctx.close();
}
await browser.close(); sA.srv.close(); sB.srv.close();
console.log(`\nGATES: ${pass} passed, ${fail} failed`); if (fail) { console.log(fails.join('\n')); process.exit(1); }
