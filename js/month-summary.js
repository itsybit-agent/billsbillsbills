// One month's spending compared with the month before and the average month of its year.
// Pure: takes the trend data ({ months, series: [{ category, values }] }), so it can be tested on its own.

const BUSINESS = 'Itsybit'; // business costs on the shared card: not family spending
const TOP = 5;

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Summary of `month` ("2026-12"); null when it isn't in the data. */
export function monthSummary(data, month, { today, only } = {}) {
  const i = data.months.indexOf(month);
  if (i < 0) return null;
  // `only`: the categories picked in the trend chart, in their order; otherwise everything but business costs
  const family = only?.length
    ? only.map(c => data.series.find(s => s.category === c) || { category: c, values: data.months.map(() => 0) })
    : data.series.filter(s => s.category !== BUSINESS);
  const totalAt = (k) => family.reduce((s, x) => s + x.values[k], 0);

  // The average month: the other months of the same year, or every other month when the year has none
  const year = month.slice(0, 4);
  let others = data.months.map((m, k) => k).filter(k => k !== i && data.months[k].startsWith(year));
  let avgLabel = `${year} average`;
  if (!others.length) { others = data.months.map((m, k) => k).filter(k => k !== i); avgLabel = 'average month'; }

  const categories = family
    .map(s => ({ category: s.category, value: s.values[i], prev: i > 0 ? s.values[i - 1] : null, avg: avg(others.map(k => s.values[k])) }))
    .filter(c => only?.length || c.value > 0 || (c.avg || 0) > 0);
  if (!only?.length) categories.sort((a, b) => b.value - a.value || (b.avg || 0) - (a.avg || 0));
  const top = categories.slice(0, TOP);
  const rest = categories.slice(TOP);
  if (rest.length) {
    const sum = (f) => rest.reduce((s, c) => s + (c[f] || 0), 0);
    top.push({ category: 'Everything else', value: sum('value'), prev: i > 0 ? sum('prev') : null, avg: others.length ? sum('avg') : null });
  }

  // A month still going: compare, but say so
  const ongoing = !!today && today.slice(0, 7) === month;
  return {
    month,
    picked: !!only?.length,
    total: totalAt(i),
    prevMonth: i > 0 ? data.months[i - 1] : null,
    prev: i > 0 ? totalAt(i - 1) : null,
    avg: avg(others.map(totalAt)),
    avgLabel,
    categories: top,
    ongoing,
    throughDay: ongoing ? Number(today.slice(8, 10)) : null,
  };
}

/** "+1 200 kr (+5%)" parts: difference and percentage, or null when there's nothing to compare with. */
export function change(now, then) {
  if (then == null || !(then > 0)) return null;
  const diff = now - then;
  return { diff, pct: Math.round((diff / then) * 100) };
}
