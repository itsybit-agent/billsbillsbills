import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthSummary, change } from '../js/month-summary.js';

const data = {
  months: ['2026-09', '2026-10', '2026-11', '2026-12'],
  series: [
    { category: 'Mat', values: [5000, 6000, 7000, 5500] },
    { category: 'Alkohol', values: [200, 300, 400, 1100] },
    { category: 'Itsybit', values: [900, 900, 900, 900] },
  ],
};

test('total leaves out business costs', () => assert.equal(monthSummary(data, '2026-12').total, 6600));
test('compares with the month before', () => {
  const s = monthSummary(data, '2026-12');
  assert.equal(s.prevMonth, '2026-11'); assert.equal(s.prev, 7400);
});
test('average of the other months of the year', () => {
  const s = monthSummary(data, '2026-12');
  assert.equal(s.avg, (5200 + 6300 + 7400) / 3); assert.equal(s.avgLabel, '2026 average');
});
test('categories biggest first, each with month before and average', () => {
  const [mat, alk] = monthSummary(data, '2026-12').categories;
  assert.deepEqual(mat, { category: 'Mat', value: 5500, prev: 7000, avg: 6000 });
  assert.equal(alk.category, 'Alkohol'); assert.equal(alk.avg, 300);
});
test('first month has nothing before it', () => assert.equal(monthSummary(data, '2026-09').prev, null));
test('January compares with every other month', () => {
  const d = { months: ['2025-12', '2026-01'], series: [{ category: 'Mat', values: [100, 200] }] };
  const s = monthSummary(d, '2026-01');
  assert.equal(s.avgLabel, 'average month'); assert.equal(s.avg, 100);
});
test('a month still going says how far it is', () => {
  const s = monthSummary(data, '2026-12', { today: '2026-12-20' });
  assert.equal(s.ongoing, true); assert.equal(s.throughDay, 20);
});
test('more than five categories: the rest are summed', () => {
  const d = { months: ['2026-01', '2026-02'], series: 'abcdefg'.split('').map((c, k) => ({ category: c, values: [10, 70 - k * 10] })) };
  const cats = monthSummary(d, '2026-02').categories;
  assert.equal(cats.length, 6); assert.deepEqual(cats.at(-1), { category: 'Everything else', value: 30, prev: 20, avg: 20 });
});
test('change: difference and percent', () => assert.deepEqual(change(110, 100), { diff: 10, pct: 10 }));
test('change: nothing to compare with', () => assert.equal(change(110, null), null));
test('picked categories only, in the order picked (business costs too if picked)', () => {
  const s = monthSummary(data, '2026-12', { only: ['Alkohol', 'Itsybit'] });
  assert.deepEqual(s.categories.map(c => c.category), ['Alkohol', 'Itsybit']);
  assert.equal(s.total, 2000); assert.equal(s.prev, 1300); assert.equal(s.picked, true);
});
