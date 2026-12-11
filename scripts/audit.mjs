// Feature, animation and repo audit. Run after `npm run build` (it rebuilds dist/ and a stated variant itself).
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { chromium } from 'playwright-core'; import { serve } from './serve.mjs';
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL', m); } };
const sec = (t) => console.log('\n# ' + t);
execFileSync('node', ['scripts/build.mjs'], { stdio: 'ignore' });
execFileSync('node', ['scripts/build.mjs', '--register', '.internal/register.stated.js', '--out', '.internal/variant'], { stdio: 'ignore' });
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

sec('keyframes audit');
const css = fs.readFileSync('src/styles.css', 'utf8');
const kfs = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]).filter((r) => !r.startsWith("/v1"));
for (const k of kfs) { const used = new RegExp('animation(-name)?\\s*:[^;}]*\\b' + k + '\\b').test(css); ok(used, `@keyframes ${k} is referenced by an animation declaration`); console.log(`    ${k}: ${used ? 'applied' : 'UNUSED'}`); }
ok(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important[\s\S]*transition: none !important/.test(css), 'reduced-motion block disables every animation and transition');
ok(!/translate3d\([^)]*\)\s*;\s*}\s*\n.*(width|height|top|left)\s*:/.test(css), 'keyframes animate transform/opacity only');
const kfBodies = [...css.matchAll(/@keyframes\s+[\w-]+\s*\{([\s\S]*?)\}\s*(?=\n|\.|@|$)/g)].map((m) => m[1]).filter((r) => !r.startsWith("/v1"));
ok(!kfBodies.some((b) => /\b(width|height|top|left|margin|padding)\s*:/.test(b)), 'no layout properties inside keyframes');
ok(/mark-settle 1400ms/.test(css) && /toast-in var\(--base\) var\(--ease\)/.test(css), 'mark 1400 ms and toast 200 ms ease match the reference timings');

const sA = await serve(path.resolve('dist')); const sB = await serve(path.resolve('.internal/variant'));
const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
async function open(url, { w = 1440, h = 900, reduced = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: reduced ? 'reduce' : 'no-preference' }); const page = await ctx.newPage();
  await page.addInitScript(() => { window.__copied = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied.push(t); } }, configurable: true }); });
  await page.goto(url, { waitUntil: 'domcontentloaded' }); return { page, ctx };
}
const board = (p) => p.waitForFunction(() => document.querySelectorAll('#board-rows .mrow').length >= 9, null, { timeout: 40000 });

sec('animations really run');
{
  const { page, ctx } = await open(`http://127.0.0.1:${sB.port}/`); await page.waitForTimeout(300);
  const early = await page.evaluate(() => [...new Set(document.getAnimations().map((a) => a.animationName).filter(Boolean))]);
  await board(page); await page.waitForTimeout(700);
  const live = await page.evaluate(() => [...new Set(document.getAnimations().map((a) => a.animationName).filter(Boolean))]);
  await page.click('#ca-copy'); await page.waitForTimeout(200);
  const afterCopy = await page.evaluate(() => [...new Set(document.getAnimations().map((a) => a.animationName).filter(Boolean))]);
  const all = new Set([...early, ...live, ...afterCopy]);
  for (const k of ['mark-settle', 'sk-pulse', 'drift', 'marquee', 'ping', 'own-pulse', 'row-in', 'toast-in']) ok(all.has(k), `${k} observed running in the browser`);
  // flash: needs a changed value
  await page.evaluate(() => { const n = document.querySelector('.m-px:not(.ph *)'); n.classList.add('flash-up'); }); await page.waitForTimeout(100);
  ok(await page.evaluate(() => document.getAnimations().some((a) => a.animationName === 'flash')), 'flash runs when a value changes');
  await ctx.close();
}

sec('reference interaction patterns');
{
  const { page, ctx } = await open(`http://127.0.0.1:${sA.port}/?theme=light`); await board(page); await page.waitForTimeout(1500);
  ok(await page.evaluate(() => document.documentElement.dataset.theme === 'light'), '?theme=light forces the theme before paint');
  await page.click('#theme'); ok(await page.evaluate(() => document.documentElement.dataset.theme === 'dark' && localStorage.getItem('theme') === 'dark' && document.querySelector('#theme').getAttribute('aria-pressed') === 'true'), 'theme toggle flips, persists and sets aria-pressed');
  await page.click('#theme'); const lightOk = await page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, sw: document.documentElement.scrollWidth, iw: innerWidth, mark: document.querySelector('.mark').getBoundingClientRect().width })); ok(lightOk.bg !== 'rgb(17, 17, 17)' && lightOk.sw <= lightOk.iw && lightOk.mark > 0, 'light theme renders, no overflow');
  await page.click('#theme');
  await page.keyboard.press('/'); ok(await page.evaluate(() => document.activeElement.id === 'q'), '"/" focuses the filter');
  await page.keyboard.type('retail'); await page.waitForTimeout(150);
  const s = await page.evaluate(() => ({ searching: document.body.hasAttribute('data-searching'), how: getComputedStyle(document.querySelector('#how')).display, hint: document.querySelector('#search-hint').textContent, rows: [...document.querySelectorAll('#board-rows li')].filter((l) => !l.classList.contains('is-hidden')).length }));
  ok(s.searching && s.how === 'none' && /Enter visits/.test(s.hint), 'filtering hides explainer sections and shows an Enter hint: ' + JSON.stringify(s));
  await page.keyboard.press('Escape'); ok(await page.evaluate(() => document.querySelector('#q').value === '' && !document.body.hasAttribute('data-searching')), 'Escape clears the filter');
  await page.fill('#q', 'zzzz'); await page.click('.nav-jump[href="#how"]'); ok(await page.evaluate(() => document.querySelector('#q').value === ''), 'nav jump clears the filter');
  await page.click('#cmd-btn'); await page.waitForTimeout(200); const c = await page.evaluate(() => ({ cp: window.__copied.at(-1), t: document.querySelector('#toast').textContent })); ok(/^curl -s https?:\/\/[^ ]+\/v1\/tokens$/.test(c.cp) && /copied/i.test(c.t), 'command box copies the request and toasts');
  ok(await page.evaluate(() => document.body.dataset.phase === 'ready'), 'data-phase is ready after data');
  await ctx.close();
  const f = await browser.newContext(); const p2 = await f.newPage(); await p2.route('**/api.dexscreener.com/**', (r) => r.abort()); await p2.clock.install(); await p2.goto(`http://127.0.0.1:${sA.port}/`, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 25; i++) { await p2.clock.runFor(2000); await p2.waitForTimeout(120); }
  ok(await p2.evaluate(() => document.body.dataset.phase === 'down' && !document.querySelector('#retry').hidden && document.querySelector('#retry').getBoundingClientRect().height >= 40), 'down state shows a Retry now button'); await f.close();
}

sec('social + logo + CA at every width');
for (const w of [360, 390, 430, 1366, 1440]) {
  const { page, ctx } = await open(`http://127.0.0.1:${sA.port}/`, { w, h: 800 }); await board(page); await page.waitForTimeout(1500);
  const r = await page.evaluate(() => { const s = [...document.querySelectorAll('.social')]; return { n: s.length, inert: s.every((e) => !e.hasAttribute('href') && e.dataset.state === 'absent'), paths: s.map((e) => e.querySelector('path').getAttribute('d').slice(0, 24)), kinds: s.map((e) => e.dataset.social), logo: [...document.querySelectorAll('img.mark, .mrow.own .tile img')].every((i) => i.complete && i.naturalWidth > 0), ca: (() => { const b = document.querySelector('#ca').getBoundingClientRect(); return b.top === 0 && b.height > 0 && b.bottom <= innerHeight; })(), sw: document.documentElement.scrollWidth <= innerWidth, theme: (() => { const b = document.querySelector('#theme').getBoundingClientRect(); return b.width >= 44 && b.height >= 44; })() }; });
  ok(r.n === 2 && r.inert && r.kinds.join() === 'x,github', `${w}: both icons present and inert`); ok(r.paths[0].startsWith('M14.234 10.162') && r.paths[1].startsWith('M10.226 17.284'), `${w}: X mark and Octicon mark-github paths`);
  ok(r.logo && r.ca && r.sw && r.theme, `${w}: logo renders, CA visible, no overflow, theme toggle 44px`); await ctx.close();
}

sec('every referenced file returns its own content type');
for (const [label, srv, root] of [['dist', sA, 'dist']]) {
  const html = fs.readFileSync(root + '/index.html', 'utf8'); const refs = [...html.matchAll(/(?:src|href)="([^"#:]+?)"/g)].map((m) => m[1]).filter((r) => !r.startsWith("/v1"));
  const cssF = refs.find((r) => r.endsWith('.css')); const cs = fs.readFileSync(path.join(root, cssF), 'utf8');
  const urls = [...new Set([...refs, ...[...cs.matchAll(/url\(["']?([^)"']+)["']?\)/g)].map((m) => path.posix.join(path.posix.dirname(cssF), m[1]))])];
  const want = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
  for (const u of urls) { const r = await fetch(`http://127.0.0.1:${srv.port}/${u}`); const ct = r.headers.get('content-type'); const body = Buffer.from(await r.arrayBuffer()); const ext = path.extname(u); const real = fs.statSync(path.join(root, u)).size;
    ok(r.status === 200 && ct === want[ext] && body.length === real && !/^<!doctype html/i.test(body.slice(0, 20).toString()), `${u} -> ${r.status} ${ct} ${body.length}B`); }
  console.log(`    ${urls.length} referenced files checked`);
}

sec('copy claims + hygiene');
const text = fs.readFileSync('dist/index.html', 'utf8').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '') + fs.readFileSync('src/main.js', 'utf8') + fs.readFileSync('src/gates.js', 'utf8') + fs.readFileSync('README.md', 'utf8') + fs.readFileSync('docs/whitepaper.md', 'utf8');
const claim = /\b(ai agents?|audit(ed|s)?|post-quantum|formal(ly)?[- ]verif\w*|deploy your own|kernel|theorem|proof)\b/i.exec(text); ok(!claim, 'no copy claims AI agents, audits, post-quantum, formal verification or coin deployment' + (claim ? ': ' + claim[0] : ''));
const disabled = await (async () => { const { page, ctx } = await open(`http://127.0.0.1:${sA.port}/`); const r = await page.evaluate(() => [...document.querySelectorAll('.row.rec .btn')].map((b) => b.disabled && b.getAttribute('aria-disabled') === 'true')); await ctx.close(); return r; })(); ok(disabled.length === 3 && disabled.every(Boolean), 'Pin, Connect and Set alert controls are disabled');
const reg = fs.readFileSync('src/register.js', 'utf8'); const regM = await import('../src/register.js');
console.log('    register: ca', JSON.stringify(regM.register.ca), '| x', JSON.stringify(regM.register.x), '| github', JSON.stringify(regM.register.github));
ok(['ca', 'x', 'github'].every((k) => regM.register[k].state === 'absent' && !(regM.register[k].value || regM.register[k].url)), 'CA, X and GitHub records are absent and empty');
const repo = walk('.').map((f) => f.split(path.sep).join('/')).filter((f) => !/node_modules|\.internal|(^|\/)(dist|brand|reference)\/|package-lock/.test(f)); // what git would track
const attr = repo.filter((f) => !/scripts\/(audit|test)\.mjs$/.test(f)).filter((f) => /\.(md|js|mjs|json|html|css|svg|txt)$|LICENSE|\.gitignore/.test(f) && /\b(claude|anthropic|co-authored-by|generated with)\b/i.test(fs.readFileSync(f, 'utf8')));
ok(attr.length === 0, 'no AI attribution in repo files ' + attr.join(','));
ok(!fs.existsSync('CLAUDE.md') && !fs.existsSync('.claude') && !repo.some((f) => /(^|[\\/])\.env/.test(f)) && !repo.some((f) => /CLAUDE\.md|[\\/]\.claude[\\/]/.test(f)), 'no CLAUDE.md, .claude/ or .env files');
const gi = fs.readFileSync('.gitignore', 'utf8').split(/\r?\n/); ok(['brand/', 'reference/', 'dist/', 'node_modules/', '.env', '.env.*', '.internal/'].every((l) => gi.includes(l)), '.gitignore lists brand/, reference/, dist/, node_modules/, .env, .env.*, .internal/');
const imgs = repo.filter((f) => /\.(png|jpe?g|gif|webp|svg|ico)$/i.test(f)); console.log('    tracked images:', imgs.map((f) => f.replace(/\\/g, '/')).join(', '));
for (const f of imgs) { const b = fs.readFileSync(f); const s = b.toString('latin1'); ok(!/Exif|xmpmeta|Canva|<x:xmp|iTXt|tEXt|zTXt|eXIf/.test(s), `${f}: no EXIF/XMP/Canva/text metadata`); }
await browser.close(); sA.srv.close(); sB.srv.close();
console.log(`\nAUDIT: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
