// Live market. Follows the market-source register record only: the contract-address state has no effect here
// except that, when a CA is stated, the "own" row is fetched in addition.
import { register, caState } from '@register';
import { toNum } from './fmt.js';

const BASE = register.market.url.replace(/\/$/, '');
const PUMP = register.pump.url.replace(/\/$/, '');
const REFRESH_MS = 60000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url, { timeout = 10000 } = {}) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try { const r = await fetch(url, { signal: ctl.signal, headers: { accept: 'application/json' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
/** Exponential backoff: 0.8 s, 1.6 s, 3.2 s (+ jitter) between four tries. */
export async function backoff(fn, { tries = 4, base = 800 } = {}) {
  let err;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) { err = e; if (i < tries - 1) await sleep(base * 2 ** i + Math.random() * 250); }
  }
  throw err;
}
const safeUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)dexscreener\.com$/.test(x.hostname) ? x.href : ''; } catch { return ''; } };
const safeImg = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };

function pairToItem(address, pair, fallbackIcon) {
  const base = pair?.baseToken || {};
  return {
    address,
    symbol: base.symbol || null,
    name: base.name || null,
    price: toNum(pair?.priceUsd),
    change: toNum(pair?.priceChange?.h24),
    volume: toNum(pair?.volume?.h24),
    liquidity: toNum(pair?.liquidity?.usd), // absent for many launchpad pairs: stays null, shown as "-"
    image: safeImg(pair?.info?.imageUrl || '') || safeImg(fallbackIcon || ''),
    url: safeUrl(pair?.url || ''),
  };
}
const bestPair = (pairs, address) => {
  const list = (Array.isArray(pairs) ? pairs : []).filter((p) => p && p.chainId === 'solana' && (!address || p.baseToken?.address === address));
  return list.sort((a, b) => (toNum(b.volume?.h24) ?? -1) - (toNum(a.volume?.h24) ?? -1))[0] || null;
};

async function fetchTrending(prev) {
  const boosts = await backoff(() => getJson(`${BASE}/token-boosts/top/v1`));
  const best = new Map();
  for (const b of Array.isArray(boosts) ? boosts : []) {
    if (b?.chainId !== 'solana' || !b.tokenAddress) continue;
    const amt = toNum(b.totalAmount) ?? 0;
    if (!best.has(b.tokenAddress) || amt > best.get(b.tokenAddress).amt) best.set(b.tokenAddress, { amt, icon: b.icon });
  }
  const top = [...best.entries()].sort((a, b) => b[1].amt - a[1].amt).slice(0, 10);
  if (!top.length) throw new Error('no solana tokens in the boost list');
  const results = await Promise.allSettled(top.map(([addr]) => backoff(() => getJson(`${BASE}/tokens/v1/solana/${addr}`), { tries: 2, base: 600 })));
  return top.map(([addr, meta], i) => {
    const r = results[i];
    if (r.status === 'fulfilled') { const p = bestPair(r.value, addr) || bestPair(r.value); if (p) return pairToItem(addr, p, meta.icon); }
    return prev?.get(addr) || { address: addr, symbol: null, name: null, price: null, change: null, volume: null, liquidity: null, image: safeImg(meta.icon || ''), url: '' };
  });
}

async function fetchOwn(ca) {
  const j = await backoff(() => getJson(register.ownApi.url), { tries: 3, base: 700 });
  const pair = j?.pairs?.[0];
  return pair ? pairToItem(ca, pair, '') : null;
}
/** Optional enhancement: never awaited by anything that renders, never throws, never shows an error. */
function fetchPumpImage(ca) {
  return getJson(`${PUMP}/coins/${ca}`, { timeout: 4000 }).then((j) => safeImg(j?.image_uri || '')).catch(() => '');
}

export function createMarket({ onData, onStatus }) {
  const st = { trending: [], own: null, ownImage: '', timer: null, busy: false, started: false, everOk: false, prev: new Map() };
  const caOn = caState() === 'stated';
  const ca = caOn ? register.ca.value : '';

  async function refresh() {
    if (st.busy) return; st.busy = true;
    onStatus('loading', st.everOk);
    const jobs = [fetchTrending(st.prev).then((t) => ({ t }), (e) => ({ e }))];
    if (caOn) jobs.push(fetchOwn(ca).then((o) => ({ o }), () => ({ o: null }))); // no pair or failed request: row 1 shows "-"
    const [tr, ow] = await Promise.all(jobs);
    if (tr.t) { st.trending = tr.t; st.prev = new Map(tr.t.map((x) => [x.address, x])); st.everOk = true; }
    if (ow && ow.o !== undefined) { st.own = ow.o; }
    if (caOn && !st.pumpAsked) { st.pumpAsked = true; fetchPumpImage(ca).then((img) => { if (img) { st.ownImage = img; onData(snapshot(), { logoOnly: true }); } }); }
    st.busy = false;
    if (tr.t) onStatus('live', true); else onStatus('error', st.everOk);
    onData(snapshot(), {});
    schedule();
  }
  const snapshot = () => ({ trending: st.trending, own: st.own, ownImage: st.ownImage, caOn, ca, everOk: st.everOk });
  function schedule() { clearTimeout(st.timer); if (document.hidden) return; st.timer = setTimeout(refresh, REFRESH_MS); }
  function start() {
    if (st.started) return; st.started = true;
    document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(st.timer); else refresh(); }); // pause hidden, fetch at once on return
    if (document.hidden) return; refresh();
  }
  return { start, refresh, snapshot };
}
