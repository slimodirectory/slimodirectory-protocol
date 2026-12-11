// Gate warning + address scanner. Address-shaped strings are matched against the register; nothing is
// rejected just for its shape (0x hex included). The CA slot itself is exempt from scanning.
import { register, caState } from '@register';
const B58 = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;
const EVM = /\b0x[a-fA-F0-9]{40}\b/g;
export const scanAddresses = (text) => [...new Set([...(String(text).match(EVM) || []), ...(String(text).match(B58) || [])])];

/** @returns {{tone:'ok'|'warn'|'info', html:string}|null} */
export function judge(text, boardAddresses = []) {
  const found = scanAddresses(text);
  if (!found.length) return null;
  const a = found[0];
  const st = caState();
  const mono = (x) => `<code>${x.replace(/[&<>"]/g, '')}</code>`;
  if (st === 'stated' && a === register.ca.value) return { tone: 'ok', html: `<b>Matches the stated contract.</b> ${mono(a)} is the address pinned at the top of the page.` };
  if (boardAddresses.includes(a)) return { tone: 'info', html: `${mono(a)} is on the board as a trending token. It is <b>not</b> ${st === 'stated' ? 'Slimo’s stated contract' : 'a Slimo contract'}.` };
  if (st === 'stated') return { tone: 'warn', html: `<b>Not the stated contract.</b> ${mono(a)} does not match the address in the bar at the top. Treat it as unverified.` };
  return { tone: 'warn', html: `<b>Slimo has not stated a contract yet.</b> No address can be confirmed as Slimo’s, so ${mono(a)} is unverified.` };
}
