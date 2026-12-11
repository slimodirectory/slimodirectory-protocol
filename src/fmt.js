// Number formatting. Missing values become "-" (never 0).
const nf = (o) => new Intl.NumberFormat('en-US', o);
const compact = nf({ notation: 'compact', maximumFractionDigits: 2 });
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const toNum = (v) => { const n = typeof v === 'string' ? parseFloat(v) : v; return isNum(n) ? n : null; };
export function fmtPrice(p) {
  if (!isNum(p)) return '-';
  if (p >= 1000) return '$' + nf({ maximumFractionDigits: 0 }).format(p);
  if (p >= 1) return '$' + nf({ minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(p);
  if (p === 0) return '$0.00';
  const zeros = Math.max(0, -Math.floor(Math.log10(p)) - 1);
  return '$' + p.toFixed(Math.min(12, zeros + 4));
}
export const fmtMoney = (v) => (isNum(v) ? '$' + compact.format(v) : '-');
export const fmtChange = (v) => (isNum(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + nf({ minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(v)) + '%' : '-');
export const shortAddr = (a) => (a && a.length > 10 ? a.slice(0, 4) + '…' + a.slice(-4) : a || '');
