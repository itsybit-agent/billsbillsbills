/**
 * Month summary: one month's spending against the month before and the year's average month,
 * per category, and a square PNG of it (styled like the trend image) to share with the family.
 */
import { trendData } from './trends.js';
import { monthSummary, change } from '../month-summary.js';
import { esc, f0 } from './kit.js';

const longMonth = m => new Date(`${m}-01`).toLocaleString('en-GB', { month: 'long', year: 'numeric' });
const monthName = m => new Date(`${m}-01`).toLocaleString('en-GB', { month: 'long' });
const today = () => new Date().toISOString().slice(0, 10);

function current(ui) {
  const data = trendData();
  if (!data || !data.months.length) return null;
  const month = data.months.includes(ui.cardMonth) ? ui.cardMonth : data.months.at(-1);
  // Categories picked in the trend chart (chips below) narrow the card too, in their colour order
  const only = [...(ui.trendSel || new Map()).entries()].sort((a, b) => a[1] - b[1]).map(([c]) => c);
  return { data, s: monthSummary(data, month, { today: today(), only }) };
}

/** "1 200 kr less than November (−8%)" */
function vsText(now, then, label) {
  const c = change(now, then);
  if (!c) return null;
  if (Math.abs(c.pct) < 1) return `about the same as ${label}`;
  return `${f0(Math.abs(Math.round(c.diff)))} ${c.diff < 0 ? 'less' : 'more'} than ${label} (${c.diff < 0 ? '−' : '+'}${Math.abs(c.pct)}%)`;
}

export function monthCardSection(ui) {
  const cur = current(ui);
  if (!cur) return '';
  const { data, s } = cur;
  const lines = [
    vsText(s.total, s.prev, s.prevMonth ? monthName(s.prevMonth) : ''),
    vsText(s.total, s.avg, `the ${s.avgLabel}`),
  ].filter(Boolean);
  return `
    <section class="card monthcard">
      <div class="mc-head">
        <select class="select" id="cardMonth" aria-label="Month to summarise">
          ${[...data.months].reverse().map(m => `<option value="${m}" ${m === s.month ? 'selected' : ''}>${longMonth(m)}</option>`).join('')}
        </select>
        <button class="btn small" data-act="shareMonth">Share month</button>
      </div>
      <p class="mc-for sub">${s.picked ? `Only ${s.categories.map(c => esc(c.category)).join(', ')}: tap Total in the chart below for everything` : 'Everything except business costs: tap categories in the chart below to share only those'}</p>
      <p class="mc-total">${f0(Math.round(s.total))}${s.ongoing ? ` <span class="sub">so far (to the ${s.throughDay}${ordinal(s.throughDay)})</span>` : ''}</p>
      ${lines.map(l => `<p class="mc-vs ${l.includes(' less ') ? 'down' : l.includes(' more ') ? 'up' : ''}">${esc(l)}</p>`).join('')}
    </section>`;
}

const ordinal = n => (n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th';

/** The month card as a 1080×1080 PNG in the current look, styled like the trend chart's image. */
export async function monthCardImage(ui) {
  const { s } = current(ui);
  const css = getComputedStyle(document.documentElement);
  const v = name => css.getPropertyValue(name).trim();
  const col = { surface: v('--surface') || '#fff', ink: v('--ink') || '#111', muted: v('--muted') || '#666', line: v('--line') || '#ddd',
    ok: v('--ok') || '#2c7a4c', warn: v('--warn') || '#c3303b' };
  // Same categorical palette as the trend chart; "Everything else" stays neutral
  const fill = (k, i) => {
    if (k.category === 'Everything else') return col.muted;
    const slot = s.picked ? ui.trendSel.get(k.category) : i; // picked: the colour the chart gives it
    return v(`--s${(slot % 6) + 1}`) || '#2a78d6';
  };
  const body = v('--f-body') || 'system-ui, sans-serif';
  const display = v('--f-display') || body;
  await document.fonts?.ready;

  const S = 1080, L = 72, R = S - 72;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = col.surface; g.fillRect(0, 0, S, S);

  // Title and subtitle lines, as on the trend image
  const title = `${longMonth(s.month)}${s.ongoing ? ' so far' : ''}`;
  g.fillStyle = col.ink; g.font = `700 64px ${display}`;
  g.fillText(title, L, 140);
  if (s.picked) {
    // Which categories, like the trend image's title; shrinks to fit
    const what = s.categories.map(k => k.category).join(' + ');
    let size = 30; g.font = `600 ${size}px ${body}`;
    while (g.measureText(what).width > R - L && size > 20) g.font = `600 ${--size}px ${body}`;
    g.fillStyle = col.muted; g.fillText(what, L, 64);
  }
  g.fillStyle = col.muted; g.font = `400 34px ${body}`;
  g.fillText(`${f0(Math.round(s.total))} spent${s.ongoing ? ` to the ${s.throughDay}${ordinal(s.throughDay)}` : ''}${s.avg ? ` · ${s.avgLabel} ${f0(Math.round(s.avg))}` : ''}`, L, 196);

  // The two comparisons: coloured arrow and amount, grey for the rest
  let y = 262;
  const vs = (now, then, label) => {
    const ch = change(now, then);
    if (!ch) return;
    const down = ch.diff < 0, same = Math.abs(ch.pct) < 1;
    g.textAlign = 'left';
    g.fillStyle = same ? col.muted : down ? col.ok : col.warn;
    g.font = `700 34px ${body}`;
    const head = same ? '≈ about the same' : `${down ? '▼' : '▲'} ${f0(Math.abs(Math.round(ch.diff)))} ${down ? 'less' : 'more'}`;
    g.fillText(head, L, y);
    const w = g.measureText(head).width;
    g.fillStyle = col.muted; g.font = `400 34px ${body}`;
    g.fillText(same ? ` as ${label}` : ` than ${label} (${down ? '−' : '+'}${Math.abs(ch.pct)}%)`, L + w, y);
    y += 50;
  };
  vs(s.total, s.prev, s.prevMonth ? monthName(s.prevMonth) : '');
  vs(s.total, s.avg, `the ${s.avgLabel}`);

  // Categories: a coloured bar for this month and a grey tick for its average month
  y += 50;
  const n = Math.max(1, s.categories.length);
  const rowH = Math.min(110, (S - 110 - y) / n);
  const max = Math.max(1, ...s.categories.map(x => Math.max(x.value, x.avg || 0)));
  const barW = R - L, bh = 24;
  s.categories.forEach((k, i) => {
    g.textAlign = 'left'; g.fillStyle = col.ink; g.font = `400 32px ${body}`;
    g.fillText(k.category, L, y);
    const nameW = g.measureText(k.category).width;
    const ch = change(k.value, k.avg);
    if (ch && Math.abs(ch.pct) >= 10) {
      g.font = `400 26px ${body}`; g.fillStyle = ch.diff < 0 ? col.ok : col.warn;
      g.fillText(`${ch.diff < 0 ? '▼' : '▲'} ${Math.abs(ch.pct)}% vs avg`, L + nameW + 18, y);
    }
    g.textAlign = 'right'; g.fillStyle = col.ink; g.font = `700 32px ${body}`;
    g.fillText(f0(Math.round(k.value)), R, y);
    const by = y + 18;
    g.fillStyle = col.line;
    g.beginPath(); g.roundRect ? g.roundRect(L, by, barW, bh, 6) : g.rect(L, by, barW, bh); g.fill();
    if (k.value > 0) {
      g.fillStyle = fill(k, i);
      g.beginPath(); g.roundRect ? g.roundRect(L, by, Math.max(12, (k.value / max) * barW), bh, 6) : g.rect(L, by, (k.value / max) * barW, bh); g.fill();
    }
    if (k.avg) { g.fillStyle = col.muted; g.fillRect(L + (k.avg / max) * barW - 2, by - 8, 4, bh + 16); }
    y += rowH;
  });

  g.textAlign = 'left'; g.fillStyle = col.muted; g.font = `400 28px ${body}`;
  g.fillText('BillsBillsBills', L, S - 40);
  g.textAlign = 'right';
  g.fillText(`grey mark = ${s.avgLabel}${s.picked ? '' : ' · business costs left out'}`, R, S - 40);

  const blob = await new Promise(res => c.toBlob(res, 'image/png'));
  return new File([blob], `spending-${s.month}.png`, { type: 'image/png' });
}
