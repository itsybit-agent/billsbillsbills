// "All transactions": which rows a filter keeps. Pure, so it can be tested without the page.
export const STATUSES = ['all', 'unpaid', 'paid', 'unsorted', 'excluded'];

export function statusOf(t) {
  if (t.excluded) return 'excluded';
  // The app files rows no rule matched under 'Other' with no source: those are still unsorted
  if (!t.source || !t.category) return 'unsorted';
  return t.paid ? 'paid' : 'unpaid';
}

/** Months that have transactions, newest first ("2026-12"). */
export function monthsOf(txs) {
  return [...new Set(txs.map(t => String(t.date).slice(0, 7)).filter(m => /^\d{4}-\d{2}$/.test(m)))].sort().reverse();
}

/** Rows matching search text, month ("" = all), status ("all" or one of STATUSES) and category ("" = all), newest first.
 *  Unpaid and paid count only sorted expenses; an unsorted row (no source yet) is neither until it is sorted. */
export function filterTransactions(txs, { q = '', month = '', status = 'all', category = '' } = {}) {
  const needle = q.trim().toLowerCase();
  return txs
    .filter(t => !needle || `${t.description} ${t.location || ''} ${t.category || ''} ${t.date}`.toLowerCase().includes(needle))
    .filter(t => !month || String(t.date).startsWith(month))
    .filter(t => status === 'all' || statusOf(t) === status)
    .filter(t => !category || (t.source && t.category === category))
    .sort((a, b) => b.date.localeCompare(a.date));
}
