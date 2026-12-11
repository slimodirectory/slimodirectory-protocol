// Build-time HTML for every register-dependent block, so the shipped markup is correct without JS.
import { register, caState, xState, ghState, handleFrom } from './register.js';
import { svgFill, X_PATH, GITHUB_PATH, COPY_ICON } from './icons.js';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function caSlot(r = register) {
  const st = caState(r);
  if (st === 'stated') {
    const a = esc(r.ca.value);
    return `<div class="ca-bar" id="ca" data-state="stated"><span class="ca-label">CA</span><button type="button" class="ca-copy" id="ca-copy" data-copy="${a}" aria-label="Copy contract address ${a}"><code class="ca-addr">${a}</code><span class="ca-act">${COPY_ICON}<span class="ca-act-t">Copy</span></span></button><span class="ca-fb" id="ca-fb" role="status" aria-live="polite"></span></div>`;
  }
  const msg = st === 'unconfirmed' ? 'Address not confirmed yet' : 'Not stated yet';
  return `<div class="ca-bar" id="ca" data-state="${st}"><span class="ca-label">CA</span><button type="button" class="ca-copy" id="ca-copy" disabled aria-disabled="true" aria-label="Contract address: ${msg.toLowerCase()}"><code class="ca-addr ca-empty">${msg}</code><span class="ca-act">${COPY_ICON}<span class="ca-act-t">Copy</span></span></button><span class="ca-fb" id="ca-fb" role="status" aria-live="polite"></span></div>`;
}

function social(kind, label, path, st, url) {
  if (st === 'stated') {
    const h = handleFrom(url);
    return `<a class="social spot" data-social="${kind}" data-state="stated" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="${label}${h ? ' ' + esc(h) : ''}" title="${label}${h ? ' ' + esc(h) : ''}">${svgFill(path)}</a>`;
  }
  return `<span class="social inert" data-social="${kind}" data-state="${st}" role="img" aria-label="${label}: not stated yet" title="${label}: not stated yet">${svgFill(path)}</span>`;
}
export function socials(r = register) {
  return `<div class="socials">${social('x', 'Slimo on X', X_PATH, xState(r), r.x.url)}${social('github', 'Slimo on GitHub', GITHUB_PATH, ghState(r), r.github.url)}</div>`;
}

const pill = (st) => `<span class="pill" data-state="${st}">${st === 'stated' ? 'Stated' : st === 'unconfirmed' ? 'Unconfirmed' : 'Not stated'}</span>`;
export function records(r = register) {
  const row = (name, what, st, val, link) =>
    `<li><div class="row rec"><span class="c-name">${name}</span><span class="c-what">${what}</span><span class="c-state">${pill(st)}</span><span class="c-val mono" data-record="${name.toLowerCase()}" data-state="${st}">${st === 'stated' ? (link ? `<a href="${esc(val)}" target="_blank" rel="noopener noreferrer">${esc(handleFrom(val) || val)}</a>` : esc(val)) : '·····'}</span></div></li>`;
  return `<ul class="table">${row('Contract', 'The one address Slimo stands behind. It appears in the bar at the top only after it is written into the register.', caState(r), r.ca.value, false)}${row('X', 'Slimo’s account for updates. The icon in the header stays inert until the link is stated.', xState(r), r.x.url, true)}${row('GitHub', 'Slimo’s source repository. Same rule: no link until the record is filled in.', ghState(r), r.github.url, true)}</ul>`;
}
