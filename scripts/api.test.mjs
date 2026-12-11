// Calls every API handler directly in Node with a stubbed fetch. No network.
import { index, tokens, contract, notFound } from '../api/core.js';
import { register as shipped } from '../src/register.js';
import * as fIndex from '../functions/v1/index.js'; import * as fTokens from '../functions/v1/tokens.js'; import * as fContract from '../functions/v1/contract.js';
import * as fCatch from '../functions/v1/[[path]].js';
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL', m); } };
const CA = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const A = 'A'.repeat(43) + '1', B = 'B'.repeat(43) + '2', C = 'C'.repeat(43) + '3', D = 'D'.repeat(43) + '4';
const pair = (addr, sym, o = {}) => ({ chainId: 'solana', baseToken: { address: addr, symbol: sym, name: sym + ' coin' }, priceUsd: o.px ?? '0.5', priceChange: { h24: o.ch ?? 1.5 }, volume: { h24: o.vol ?? 100 }, ...(o.noLiq ? {} : { liquidity: { usd: o.liq ?? 50 } }) });
function stub({ boostsStatus = 200, throwAll = false, tokenStatus = 200 } = {}) {
  const calls = [];
  const f = async (url) => {
    calls.push(String(url)); if (throwAll) throw new Error('network down');
    const u = new URL(url); const p = u.pathname; const res = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
    if (p === '/token-boosts/top/v1') return boostsStatus !== 200 ? res({}, boostsStatus) : res([
      { chainId: 'solana', tokenAddress: A, totalAmount: 10 }, { chainId: 'ethereum', tokenAddress: '0x' + '1'.repeat(40), totalAmount: 999 },
      { chainId: 'solana', tokenAddress: B, totalAmount: 50 }, { chainId: 'solana', tokenAddress: A, totalAmount: 20 },
      { chainId: 'solana', tokenAddress: CA, totalAmount: 5 }, { chainId: 'solana', tokenAddress: C, totalAmount: 1 }]);
    if (p === `/tokens/v1/solana/${A}`) return tokenStatus !== 200 ? res({}, tokenStatus) : res([pair(A, 'AAA', { vol: 10 }), pair(A, 'AAA', { vol: 900, px: '2' })]);
    if (p === `/tokens/v1/solana/${B}`) return res([pair(B, 'BBB', { noLiq: true })]);
    if (p === `/tokens/v1/solana/${C}`) return res([pair(C, 'CCC', { liq: 0 })]);
    if (p === `/tokens/v1/solana/${CA}`) return res([pair(CA, 'USDC')]);
    if (p === `/latest/dex/tokens/${CA}`) return res({ pairs: [pair(CA, 'USDC', { vol: 7 }), pair(CA, 'USDC', { vol: 70, px: '1' })] });
    return res({}, 404);
  };
  return { f, calls };
}
const reg = (over = {}) => ({ chain: { state: 'stated' }, market: { state: 'stated', url: 'https://api.dexscreener.com' }, pump: { state: 'stated', url: 'https://frontend-api.pump.fun' }, ca: { state: 'absent', value: '' }, x: { state: 'absent', url: '' }, github: { state: 'absent', url: '' }, ...over });
const stated = reg({ ca: { state: 'stated', value: CA }, x: { state: 'stated', url: 'https://x.com/slimohq' }, github: { state: 'stated', url: 'https://github.com/slimohq/slimo' } });
const req = (p, method = 'GET') => new Request('https://slimo.directory' + p, { method });
const DATES = /\b(19|20)\d{2}\b|\d{1,2}:\d{2}|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d|\bago\b|\bas of\b|T\d\d:\d\d/i;
async function check(res, status, label) {
  const text = await res.text(); let body = null; try { body = JSON.parse(text); } catch { /* checked below */ }
  ok(res.status === status, `${label}: status ${status} (got ${res.status})`);
  ok(/^application\/json/.test(res.headers.get('content-type') || ''), `${label}: content-type json`);
  ok(res.headers.get('access-control-allow-origin') === '*', `${label}: CORS *`);
  ok(body !== null, `${label}: body parses`); ok(!DATES.test(text), `${label}: no dates or timestamps`);
  return body;
}

// ---- /v1 ----
{
  const d = { register: reg(), fetch: stub().f }; const r = await index(req('/v1'), d); const b = await check(r, 200, 'index (absent)');
  ok(r.headers.get('cache-control') === 'public, max-age=60', 'index: cache 60 s');
  ok(b.ok === true && b.name === 'Slimo' && b.origin === 'https://slimo.directory' && typeof b.tagline === 'string', 'index: ok, name, origin, tagline');
  ok(['/v1', '/v1/tokens', '/v1/contract'].every((p) => b.endpoints.some((e) => e.path === p && typeof e.description === 'string')), 'index: lists all endpoint paths');
  ok(['ca', 'x', 'github'].every((k) => JSON.stringify(b.register[k]) === '{"state":"absent"}'), 'index: ca, x, github absent with no value or url');
  const s = await check(await index(req('/v1'), { register: stated, fetch: stub().f }), 200, 'index (stated)');
  ok(s.register.ca.state === 'stated' && s.register.ca.value === CA && s.register.x.url === 'https://x.com/slimohq' && s.register.github.state === 'stated', 'index: stated records carry value or url');
  const u = await index(req('/v1'), { register: reg({ ca: { state: 'unconfirmed', value: CA }, x: { state: 'stated', url: 'http://x.com/a' } }), fetch: stub().f }); const ub = await u.json();
  ok(ub.register.ca.state === 'absent' && ub.register.x.state === 'absent', 'index: unconfirmed or malformed reports as absent');
}
// ---- /v1/tokens ----
{
  const s = stub(); const r = await tokens(req('/v1/tokens'), { register: reg(), fetch: s.f }); const b = await check(r, 200, 'tokens (absent)');
  ok(r.headers.get('cache-control') === 'public, max-age=60', 'tokens: cache 60 s');
  ok(b.ok && b.chain === 'solana' && b.count === b.tokens.length && b.count === 4, 'tokens: ok, chain, count (solana only, deduped)');
  ok(b.tokens.map((t) => t.address).join() === [B, A, CA, C].join(), 'tokens: ranked by boost total, ethereum dropped, duplicate keeps highest amount');
  const t0 = b.tokens.find((t) => t.address === A);
  ok(t0.priceUsd === 2 && t0.volume24h === 900 && t0.symbol === 'AAA' && t0.name === 'AAA coin' && t0.change24h === 1.5 && t0.liquidityUsd === 50 && t0.own === false, 'tokens: busiest pair wins, fields typed as numbers');
  ok(b.tokens.find((t) => t.address === B).liquidityUsd === null, 'tokens: missing liquidity is null, not 0');
  ok(b.tokens.find((t) => t.address === C).liquidityUsd === 0, 'tokens: a reported 0 stays what the source said');
  ok(b.tokens.every((t) => ['address', 'symbol', 'name', 'priceUsd', 'change24h', 'volume24h', 'liquidityUsd'].every((k) => k in t)), 'tokens: every item has the full shape');
  ok(!b.tokens.some((t) => t.own) && !s.calls.some((c) => c.includes('/latest/dex/tokens/')), 'tokens: no own token and no own lookup while the CA is absent');
  const st = await check(await tokens(req('/v1/tokens'), { register: stated, fetch: stub().f }), 200, 'tokens (stated)');
  ok(st.tokens[0].own === true && st.tokens[0].address === CA && st.tokens[0].priceUsd === 1 && st.tokens[0].volume24h === 70, 'tokens: own token first, busiest pair');
  ok(st.tokens.filter((t) => t.address === CA).length === 1 && st.count === 4 && st.tokens.slice(1).every((t) => !t.own), 'tokens: own token appears once (dedup)');
  const nof = stub({ throwAll: false }); const partial = async (url) => (String(url).includes('/latest/dex/tokens/') ? new Response('{}', { status: 500 }) : nof.f(url));
  const p = await check(await tokens(req('/v1/tokens'), { register: stated, fetch: partial }), 200, 'tokens (stated, own lookup fails)');
  ok(p.tokens[0].own && p.tokens[0].address === CA && p.tokens[0].priceUsd === null, 'tokens: own lookup failure gives nulls, not an error');
}
// ---- /v1/contract ----
{
  const a = await check(await contract(req('/v1/contract'), { register: reg(), fetch: stub().f }), 200, 'contract (absent)'); ok(a.ok && a.ca.state === 'absent' && !('value' in a.ca), 'contract: absent has no value');
  const s = await check(await contract(req('/v1/contract'), { register: stated, fetch: stub().f }), 200, 'contract (stated)'); ok(s.ca.state === 'stated' && s.ca.value === CA, 'contract: stated carries the address');
}
// ---- error paths ----
{
  const e1 = await tokens(req('/v1/tokens'), { register: reg(), fetch: stub({ boostsStatus: 500 }).f }); const b1 = await check(e1, 502, 'tokens (source 500)');
  ok(b1.ok === false && typeof b1.error === 'string' && e1.headers.get('cache-control') === 'no-store', 'error: {"ok":false,"error"} and not cached');
  const e2 = await check(await tokens(req('/v1/tokens'), { register: reg(), fetch: stub({ throwAll: true }).f }), 502, 'tokens (network down)'); ok(e2.ok === false && !/network down/.test(JSON.stringify(e2)), 'error: upstream message is not leaked');
  const e3 = await tokens(req('/v1/tokens', 'POST'), { register: reg(), fetch: stub().f }); const b3 = await check(e3, 405, 'tokens (POST)'); ok(b3.ok === false && /GET/.test(e3.headers.get('allow')), 'error: 405 with Allow');
  const e4 = await index(req('/v1', 'DELETE'), { register: reg(), fetch: stub().f }); await check(e4, 405, 'index (DELETE)');
  const o = await tokens(req('/v1/tokens', 'OPTIONS'), { register: reg(), fetch: stub().f }); ok(o.status === 204 && o.headers.get('access-control-allow-origin') === '*', 'preflight: 204 with CORS');
  const n = await check(await notFound(req('/v1/nope'), { register: reg(), fetch: stub().f }), 404, 'unknown path'); ok(n.ok === false && /\/v1/.test(n.error), 'error: 404 points to /v1');
  const bad = await check(await tokens(req('/v1/tokens'), { register: reg(), fetch: async () => new Response('<html>', { status: 200 }) }), 502, 'tokens (non-JSON upstream)'); ok(bad.ok === false, 'error: non-JSON upstream is a 502');
}
// ---- the real Pages Functions files (shipped register: everything absent) ----
{
  globalThis.fetch = stub().f; const ctx = (p, m) => ({ request: req(p, m), env: {} });
  const i = await check(await fIndex.onRequest(ctx('/v1')), 200, 'functions/v1/index.js'); ok(['ca', 'x', 'github'].every((k) => i.register[k].state === 'absent'), 'functions: shipped register is all absent');
  const t = await check(await fTokens.onRequest(ctx('/v1/tokens')), 200, 'functions/v1/tokens.js'); ok(t.count === 4 && !t.tokens.some((x) => x.own), 'functions: tokens work with CA absent');
  const c = await check(await fContract.onRequest(ctx('/v1/contract')), 200, 'functions/v1/contract.js'); ok(c.ca.state === shipped.ca.state, 'functions: contract matches the register');
  await check(await fCatch.onRequest(ctx('/v1/other')), 404, 'functions/v1/[[path]].js');
}
console.log(`\nAPI GATES: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
