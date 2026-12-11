import { register, caState } from '@register';
import { createMarket } from './market.js';
import { judge } from './gates.js';
import { fmtPrice, fmtMoney, fmtChange, shortAddr } from './fmt.js';
import { initProgress, initHeadline, initReveal, initParallax, initSpotlight, setNumber, reduced } from './motion.js';

const $ = (s, r = document) => r.querySelector(s);
const BRAND = 'img/slimo-mark-64.png';
const SLOTS = 10; // row 1 own/placeholder + rows 2-10 trending
const market = createMarket({ onData: (s, o) => (o.logoOnly ? render(s, true) : render(s)), onStatus: setStatus });
const state = { snap: null, status: 'loading', everOk: false, query: '' };
window.__slimo = { register, caState };
document.documentElement.dataset.ca = caState();

/* ---------------- toast + copy ---------------- */
let toastT;
function toast(msg, mono) {
  const t = $('#toast'); t.textContent = msg; if (mono) { t.append(' '); const c = document.createElement('span'); c.className = 'mono'; c.textContent = mono; t.append(c); } t.hidden = false; t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
const ca = $('#ca-copy');
if (ca && !ca.disabled) {
  ca.addEventListener('click', async () => {
    const ok = await copyText(ca.dataset.copy);
    const fb = $('#ca-fb');
    if (ok) { ca.dataset.done = '1'; fb.textContent = 'Copied'; toast('Copied', shortAddr(ca.dataset.copy)); }
    else { const r = document.createRange(); r.selectNodeContents($('.ca-addr', ca)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); fb.textContent = 'Press Ctrl+C to copy'; }
    setTimeout(() => { delete ca.dataset.done; fb.textContent = ''; }, 1800);
  });
}
const API_PATH = '/v1/tokens';
const CURL = `curl -s ${location.origin}${API_PATH}`;
$('#cmd-text').textContent = CURL;
const copyCurl = async () => { const ok = await copyText(CURL); toast(ok ? 'Request line copied' : 'Could not copy. Select the text and copy it by hand.'); };
$('#ex-copy').addEventListener('click', copyCurl); $('#cmd-btn').addEventListener('click', copyCurl);

/* ---------------- theme: the head script chose before first paint; this is the toggle ---------------- */
const root = document.documentElement;
const setTheme = (t) => { root.dataset.theme = t; const b = $('#theme'); b.setAttribute('aria-pressed', String(t === 'dark')); b.setAttribute('aria-label', t === 'dark' ? 'Dark theme' : 'Light theme'); };
setTheme(root.dataset.theme || 'dark');
$('#theme').addEventListener('click', () => { setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'); try { localStorage.setItem('theme', root.dataset.theme); } catch { /* private mode: lasts for this page */ } });

/* ---------------- status ---------------- */
function setStatus(kind, everOk) {
  if (kind === 'loading' && everOk) return; // quiet refreshes keep the current state
  state.status = kind; state.everOk = everOk || state.everOk;
  const text = kind === 'live' ? 'Live market feed' : kind === 'error' ? (everOk ? 'Feed stumbled, previous figures kept' : 'Feed unreachable, retrying') : 'Connecting to the feed';
  const pill = $('#status-pill'); pill.dataset.state = kind; $('#status-text').textContent = text;
  const line = $('#status-line'); line.dataset.state = kind; $('#status-foot').textContent = 'Feed: ' + (kind === 'live' ? 'live' : kind === 'error' ? 'unreachable' : 'connecting');
  document.body.dataset.phase = kind === 'error' && !(everOk || state.everOk) ? 'down' : kind === 'loading' ? 'loading' : 'ready';
  const note = $('#board-note'); const retry = $('#retry'); retry.hidden = kind !== 'error'; retry.disabled = false; retry.textContent = 'Retry now';
  if (kind === 'error') { note.hidden = false; note.innerHTML = everOk ? '<b>The feed stopped answering.</b> Previous good figures stay on screen while Slimo retries.' : '<b>The feed is out of reach.</b> Figures show “-” until it responds, and Slimo keeps retrying.'; }
  else note.hidden = true;
}

/* ---------------- tiles (logo with fallback chain) ---------------- */
function setTile(tile, cands, letter) {
  const key = cands.join('|') + '#' + letter;
  if (tile._key === key) return; tile._key = key;
  tile.querySelector('img')?.remove(); tile.classList.remove('brand'); tile.firstChild?.nodeType === 3 && tile.firstChild.remove();
  const list = cands.slice();
  const letterEl = () => { tile.textContent = (letter || '?').slice(0, 1).toUpperCase(); };
  const next = () => {
    const src = list.shift();
    tile.querySelector('img')?.remove();
    if (!src) { letterEl(); return; }
    const img = new Image(); img.alt = ''; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
    tile.classList.toggle('brand', src === BRAND);
    img.onerror = next;
    img.onload = () => { if (!img.naturalWidth) next(); };
    img.src = src; tile.textContent = ''; tile.appendChild(img);
  };
  next();
}

/* ---------------- board rows ---------------- */
const rows = new Map();
function makeRow(key) {
  const li = document.createElement('li');
  return { key, li, node: null, tag: '', cells: null };
}
function buildNode(r, href) {
  const tag = href ? 'a' : 'div';
  if (r.node && r.tag === tag) { if (href) r.node.href = href; return; }
  const el = document.createElement(tag); el.className = 'mrow';
  if (href) { el.href = href; el.target = '_blank'; el.rel = 'noopener noreferrer'; }
  el.innerHTML = '<span class="m-rank"></span><span class="m-token"><span class="tile"></span><span class="m-names"><span class="m-sym"></span><span class="m-name"></span></span></span><span class="m-num m-px"></span><span class="m-num m-ch" data-label="24h"></span><span class="m-num m-vol" data-label="Vol"></span><span class="m-num m-liq" data-label="Liq"></span>';
  r.cells = { rank: $('.m-rank', el), tile: $('.tile', el), sym: $('.m-sym', el), name: $('.m-name', el), px: $('.m-px', el), ch: $('.m-ch', el), vol: $('.m-vol', el), liq: $('.m-liq', el) };
  if (r.node) { r.node.replaceWith(el); } else r.li.appendChild(el);
  r.node = el; r.tag = tag;
}
function updateRow(r, rank, it, { own = false, placeholder = false, ownImage = '' } = {}) {
  buildNode(r, placeholder ? '' : it.url);
  const n = r.node, c = r.cells;
  n.classList.toggle('own', own); n.classList.toggle('ph', placeholder);
  c.rank.textContent = String(rank);
  n.dataset.address = it.address || ''; n.dataset.symbol = (it.symbol || (own ? 'slimo' : '')).toLowerCase(); n.dataset.name = (it.name || (own ? 'slimo' : '')).toLowerCase();
  if (placeholder) {
    c.sym.textContent = 'Slimo'; c.name.textContent = 'Token row, held for the contract';
    setTile(c.tile, [BRAND], 'S');
    for (const k of ['px', 'ch', 'vol', 'liq']) { c[k].textContent = '· · · · ·'; c[k].className = c[k].className.replace(/\b(up|down)\b/g, '').trim(); c[k]._v = undefined; }
    n.setAttribute('aria-label', 'Slimo token row, placeholder until a contract address is stated');
    return;
  }
  n.removeAttribute('aria-label');
  const sym = it.symbol || (own ? 'Slimo' : shortAddr(it.address));
  c.sym.textContent = sym; c.name.textContent = it.name || (own ? 'Slimo' : shortAddr(it.address));
  const cands = own ? [ownImage, it.image, BRAND] : [it.image];
  setTile(c.tile, cands.filter(Boolean), sym);
  setNumber(c.px, it.price, fmtPrice);
  setNumber(c.ch, it.change, fmtChange);
  c.ch.classList.toggle('up', typeof it.change === 'number' && it.change > 0);
  c.ch.classList.toggle('down', typeof it.change === 'number' && it.change < 0);
  setNumber(c.vol, it.volume, fmtMoney);
  setNumber(c.liq, it.liquidity, fmtMoney);
}
const blank = (a) => ({ address: a, symbol: null, name: null, price: null, change: null, volume: null, liquidity: null, image: '', url: '' });

let firstPaint = true;
function render(snap, logoOnly) {
  state.snap = snap;
  const list = $('#board-rows');
  const ownOn = snap.caOn;
  const trend = snap.trending.filter((t) => !(ownOn && t.address === snap.ca)).slice(0, SLOTS - 1); // dedup: own token leaves rows 2-10
  const failedNoData = !snap.everOk && state.status === 'error';
  const entries = [{ key: 'own', rank: 1, it: ownOn ? snap.own || { ...blank(snap.ca), symbol: 'Slimo', name: 'Slimo' } : blank(''), own: true, placeholder: !ownOn }];
  if (failedNoData) for (let i = 0; i < SLOTS - 1; i++) entries.push({ key: 'e' + i, rank: i + 2, it: { ...blank('e' + i), symbol: '-', name: '-' }, err: true });
  else trend.forEach((t, i) => entries.push({ key: t.address, rank: i + 2, it: t }));
  if (!snap.everOk && state.status !== 'error') return; // still on skeletons until first answer
  if (firstPaint) { list.querySelectorAll('.mrow-sk').forEach((e) => e.remove()); }
  const wanted = new Set(entries.map((e) => e.key));
  for (const [k, r] of rows) if (!wanted.has(k)) { r.li.remove(); rows.delete(k); }
  entries.forEach((e, i) => {
    let r = rows.get(e.key); const created = !r;
    if (!r) { r = makeRow(e.key); rows.set(e.key, r); }
    updateRow(r, e.rank, e.it, { own: !!e.own, placeholder: !!e.placeholder, ownImage: snap.ownImage });
    if (e.err) for (const k of ['px', 'ch', 'vol', 'liq']) r.cells[k].textContent = '-';
    if (created && firstPaint) { r.node.classList.add('in'); r.node.style.setProperty('--i', String(i)); }
    list.appendChild(r.li);
  });
  firstPaint = false;
  const q = $('#q'); q.disabled = false;
  applyFilter();
  if (!logoOnly) { renderTicker(trend, ownOn ? snap.own : null); renderExample(snap, ownOn && snap.own ? snap.own : trend[0]); renderPin(snap.trending.length); }
}

/* ---------------- ticker ---------------- */
let tickSig = '';
function tickHtml(it, hide) {
  const ch = it.change; const cls = typeof ch === 'number' ? (ch > 0 ? 'up' : ch < 0 ? 'down' : '') : '';
  return `<${it.url ? 'a href="' + it.url + '" target="_blank" rel="noopener noreferrer"' : 'span'} class="tick" data-k="${it.address}"${hide ? ' aria-hidden="true" tabindex="-1"' : ''}><span class="tile" data-addr="${it.address}"></span><span class="tk-sym">${esc(it.symbol || shortAddr(it.address))}</span><span class="tk-px">${fmtPrice(it.price)}</span><span class="tk-ch ${cls === 'up' ? 'up-t' : cls === 'down' ? 'down-t' : ''}" style="color:${cls === 'up' ? 'var(--up)' : cls === 'down' ? 'var(--down)' : 'var(--text-subtle)'}">${fmtChange(ch)}</span></${it.url ? 'a' : 'span'}>`;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function renderTicker(trend, own) {
  const items = (own ? [own] : []).concat(trend);
  if (!items.length) return;
  const track = $('#ticker-track'); const sig = items.map((i) => i.address).join(',');
  const html = items.map((i) => tickHtml(i, false)).join('') + items.map((i) => tickHtml(i, true)).join('');
  if (sig !== tickSig || reduced()) { track.innerHTML = html; tickSig = sig; }
  else { // same tokens: patch the text only so the marquee does not jump
    const prices = track.querySelectorAll('.tick'); prices.forEach((el, idx) => { const it = items[idx % items.length]; el.querySelector('.tk-px').textContent = fmtPrice(it.price); const c = el.querySelector('.tk-ch'); c.textContent = fmtChange(it.change); c.style.color = it.change > 0 ? 'var(--up)' : it.change < 0 ? 'var(--down)' : 'var(--text-subtle)'; });
  }
  track.querySelectorAll('.tile[data-addr]').forEach((t, idx) => { const it = items[idx % items.length]; setTile(t, [it.image].filter(Boolean), it.symbol || '?'); });
}

/* ---------------- source panel ---------------- */
let apiDown = false;
const toApiItem = (it, own) => ({ address: it.address, symbol: it.symbol, name: it.name, priceUsd: it.price, change24h: it.change, volume24h: it.volume, liquidityUsd: it.liquidity, own });
async function renderExample(snap, first) {
  let doc = null, live = false;
  if (!apiDown) {
    try {
      const r = await fetch(API_PATH, { headers: { accept: 'application/json' } });
      if (!/json/.test(r.headers.get('content-type') || '')) throw new Error('not the API');
      const j = await r.json(); if (!j.ok) throw new Error('api error'); doc = j; live = true;
    } catch { apiDown = true; } // a static preview has no /v1: fall back once, quietly
  }
  if (!doc) { if (!first) return; doc = { ok: true, chain: 'solana', count: Math.min(snap.trending.length + (snap.caOn ? 1 : 0), 10), tokens: [toApiItem(first, !!snap.caOn && first.address === snap.ca)] }; }
  const shown = { ok: doc.ok, chain: doc.chain, count: doc.count, tokens: doc.tokens.slice(0, 1) };
  const body = $('#ex-body');
  body.innerHTML = esc(JSON.stringify(shown, null, 2)).replace(/(&quot;[^&]*?&quot;)(:)?|(true|false|null|-?d+(?:.d+)?(?:e-?d+)?)/g, (x, s, c, l) => (s ? (c ? s + ':' : '<span class="tk-s">' + s + '</span>') : '<span class="tk-n">' + l + '</span>'));
  $('#ex-note').textContent = (live ? 'Live response from this site’s /v1/tokens, trimmed to the first token.' : 'This preview has no API route, so these are the same fields taken from the live board.') + ' A missing liquidity value stays null.';
  $('#ex-copy').disabled = false;
}
function renderPin(n) { $('#cmd-pin').textContent = n ? `Returns up to ${Math.min(n, 10)} Solana tokens, the same ones on the board.` : ''; }

/* ---------------- search + gate ---------------- */
function applyFilter() {
  const q = state.query.trim().toLowerCase();
  let shown = 0;
  rows.forEach((r) => { const n = r.node; const hit = !q || (n.dataset.symbol || '').includes(q) || (n.dataset.name || '').includes(q) || (n.dataset.address || '').toLowerCase().includes(q); r.li.classList.toggle('is-hidden', !hit); if (hit) shown++; });
  const empty = $('#search-empty'); empty.hidden = !(q && shown === 0 && rows.size);
  $('#search-term').textContent = state.query.trim();
  $('#search-count').textContent = q ? shown + (shown === 1 ? ' row matches' : ' rows match') : '';
  document.body.toggleAttribute('data-searching', !!q);
  const first = q && firstLink(); const hint = $('#search-hint');
  hint.hidden = !!q && !first;
  hint.innerHTML = first ? 'Enter visits <span class="mono"></span>' : '<kbd>/</kbd>';
  if (first) hint.querySelector('.mono').textContent = first.dataset.symbol.toUpperCase();
  const g = $('#gate'); const verdict = judge(state.query, (state.snap?.trending || []).map((t) => t.address));
  if (verdict) { g.hidden = false; g.dataset.tone = verdict.tone; g.innerHTML = verdict.html; } else g.hidden = true;
}
$('#q').addEventListener('input', (e) => { state.query = e.target.value; applyFilter(); });
$('#q').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && state.query.trim()) { const a = firstLink(); if (a) { e.preventDefault(); a.click(); } }
  if (e.key === 'Escape' && state.query) { e.preventDefault(); clearFilter(); }
});
const firstLink = () => [...rows.values()].find((r) => !r.li.classList.contains('is-hidden') && r.tag === 'a')?.node;
const clearFilter = () => { const q = $('#q'); q.value = ''; state.query = ''; applyFilter(); };
for (const a of document.querySelectorAll('.nav-jump')) a.addEventListener('click', clearFilter); // a jump while filtering would land on a hidden section
$('#retry').addEventListener('click', () => { const r = $('#retry'); r.disabled = true; r.textContent = 'Retrying…'; market.refresh(); });
$('#search-clear').addEventListener('click', () => { clearFilter(); $('#q').focus(); });
document.addEventListener('keydown', (e) => { if (e.key === '/' && !/input|textarea/i.test(document.activeElement?.tagName) && !$('#q').disabled) { e.preventDefault(); $('#q').focus(); } });

/* ---------------- start ---------------- */
initProgress(); initHeadline($('#headline')); initReveal(); initParallax(); initSpotlight();
market.start();
