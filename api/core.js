// Slimo public JSON API: pure handlers, no Cloudflare-specific globals beyond the standard Request/Response.
// `deps` = { register, fetch } so tests can inject a register and a stubbed fetch.
import { effective, handleFrom } from '../src/register.js';

const HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': '*',
};
export function json(body, status = 200, { cache = status < 500 } = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...HEADERS, 'cache-control': cache ? 'public, max-age=60' : 'no-store' } });
}
export const fail = (status, error) => json({ ok: false, error }, status, { cache: status < 500 });

/** Wraps a handler with CORS preflight, method guard and an error boundary. */
export function route(handler) {
  return async (request, deps) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...HEADERS, 'cache-control': 'public, max-age=60' } });
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      const r = fail(405, 'method not allowed, use GET'); r.headers.set('allow', 'GET, HEAD, OPTIONS'); return r;
    }
    try { return await handler(request, deps); }
    catch (e) { return e instanceof Upstream ? fail(502, 'market source unavailable') : fail(500, 'internal error'); }
  };
}
class Upstream extends Error {}

const num = (v) => { const n = typeof v === 'string' ? parseFloat(v) : v; return typeof n === 'number' && Number.isFinite(n) ? n : null; };

async function getJson(deps, url) {
  let r;
  try { r = await deps.fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) }); } catch { throw new Upstream(); }
  if (!r.ok) throw new Upstream();
  try { return await r.json(); } catch { throw new Upstream(); }
}
const bestPair = (pairs, address) => (Array.isArray(pairs) ? pairs : [])
  .filter((p) => p && p.chainId === 'solana' && (!address || p.baseToken?.address === address))
  .sort((a, b) => (num(b.volume?.h24) ?? -1) - (num(a.volume?.h24) ?? -1))[0] || null;
const item = (address, pair, own) => ({
  address,
  symbol: pair?.baseToken?.symbol ?? null,
  name: pair?.baseToken?.name ?? null,
  priceUsd: num(pair?.priceUsd),
  change24h: num(pair?.priceChange?.h24),
  volume24h: num(pair?.volume?.h24),
  liquidityUsd: num(pair?.liquidity?.usd), // missing stays null, never 0
  own,
});

export async function board(deps) {
  const base = deps.register.market.url.replace(/\/$/, '');
  const ca = effective(deps.register.ca, 'address') === 'stated' ? deps.register.ca.value : '';
  const boosts = await getJson(deps, `${base}/token-boosts/top/v1`);
  const best = new Map();
  for (const b of Array.isArray(boosts) ? boosts : []) {
    if (b?.chainId !== 'solana' || !b.tokenAddress) continue;
    const amt = num(b.totalAmount) ?? 0;
    if (!best.has(b.tokenAddress) || amt > best.get(b.tokenAddress)) best.set(b.tokenAddress, amt);
  }
  const top = [...best.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([a]) => a);
  const [own, ...rest] = await Promise.all([
    ca ? getJson(deps, `${base}/latest/dex/tokens/${ca}`).then((j) => item(ca, bestPair(j?.pairs, ca) || bestPair(j?.pairs), true), () => item(ca, null, true)) : null,
    ...top.map((a) => getJson(deps, `${base}/tokens/v1/solana/${a}`).then((j) => item(a, bestPair(j, a) || bestPair(j), false), () => item(a, null, false))),
  ]);
  const tokens = [...(own ? [own] : []), ...rest.filter((t) => t.address !== ca)].slice(0, 10);
  return tokens;
}

const publicRecord = (rec, kind) => {
  const st = effective(rec, kind) === 'stated' ? 'stated' : 'absent'; // unconfirmed is reported as absent
  if (st === 'absent') return { state: 'absent' };
  return kind === 'address' ? { state: 'stated', value: rec.value } : { state: 'stated', url: rec.url, handle: handleFrom(rec.url) };
};

export const index = route(async (request, deps) => {
  const origin = new URL(request.url).origin;
  const r = deps.register;
  return json({
    ok: true,
    name: 'Slimo',
    origin,
    tagline: 'A live board for the busiest Solana tokens.',
    endpoints: [
      { path: '/v1', description: 'This index and the register state.' },
      { path: '/v1/tokens', description: 'The live board: top boosted Solana tokens, with the Slimo token first once its contract is stated.' },
      { path: '/v1/contract', description: 'The contract address record.' },
    ],
    register: { ca: publicRecord(r.ca, 'address'), x: publicRecord(r.x, 'url'), github: publicRecord(r.github, 'url') },
  });
});

export const tokens = route(async (_request, deps) => {
  const list = await board(deps);
  return json({ ok: true, chain: 'solana', count: list.length, tokens: list });
});

export const contract = route(async (_request, deps) => json({ ok: true, chain: 'solana', ca: publicRecord(deps.register.ca, 'address') }));

export const notFound = route(async () => fail(404, 'no such endpoint, see /v1'));
