// REGISTER: every external fact is one record {state, value|url}.
// state: "stated" | "absent" | "unconfirmed". Absent and unconfirmed render inert (no href, no copy).
// Wiring a fact later means editing these records only.
export const register = {
  chain: { state: 'stated', name: 'Solana mainnet', rpc: 'https://solana-rpc.publicnode.com' },
  market: { state: 'stated', url: 'https://api.dexscreener.com' },
  pump: { state: 'stated', url: 'https://frontend-api.pump.fun' },
  ca: { state: 'stated', value: 'HFhTLWBVFFk3JacoESFAcLmLNENxmFdoMCoYV7znASLM' },
  ownApi: { state: 'stated', url: 'https://api.dexscreener.com/latest/dex/tokens/HFhTLWBVFFk3JacoESFAcLmLNENxmFdoMCoYV7znASLM' },
  x: { state: 'stated', url: 'https://x.com/slimodirectory' },
  github: { state: 'stated', url: 'https://github.com/slimodirectory/slimodirectory-protocol' },
};

const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const isBase58Address = (v) => typeof v === 'string' && B58.test(v);

/** Effective state: a stated record with a malformed value is downgraded to "unconfirmed". */
export function effective(rec, kind) {
  if (!rec || rec.state === 'absent') return 'absent';
  if (rec.state !== 'stated') return 'unconfirmed';
  if (kind === 'address') return isBase58Address(rec.value) ? 'stated' : 'unconfirmed';
  if (kind === 'url') {
    try { const u = new URL(rec.url); return u.protocol === 'https:' ? 'stated' : 'unconfirmed'; } catch { return 'unconfirmed'; }
  }
  return 'stated';
}

/** LINK RULE: store the URL, derive the handle. */
export function handleFrom(url) {
  try { const p = new URL(url).pathname.split('/').filter(Boolean); return p[0] ? '@' + p[0] : ''; } catch { return ''; }
}
export const caState = (r = register) => effective(r.ca, 'address');
export const xState = (r = register) => effective(r.x, 'url');
export const ghState = (r = register) => effective(r.github, 'url');
