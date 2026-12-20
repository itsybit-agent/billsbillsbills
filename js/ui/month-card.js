/**
 * Month summary: one month's spending against the month before and the year's average month,
 * per category, and a 1080×1350 PNG of it to share with the family.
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
  return { data, s: monthSummary(data, month, { today: today() }) };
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
      <p class="mc-total">${f0(Math.round(s.total))}${s.ongoing ? ` <span class="sub">so far (to the ${s.throughDay}${ordinal(s.throughDay)})</span>` : ''}</p>
      ${lines.map(l => `<p class="mc-vs ${l.includes(' less ') ? 'down' : l.includes(' more ') ? 'up' : ''}">${esc(l)}</p>`).join('')}
    </section>`;
}

const ordinal = n => (n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th';

/** The month card as a PNG, in the current look's colours. */
export async function monthCardImage(ui) {
  const { s } = current(ui);
  const css = getComputedStyle(document.documentElement);
  const v = name => css.getPropertyValue(name).trim();
  const col = { surface: v('--surface') || '#fff', ink: v('--ink') || '#111', muted: v('--muted') || '#666', line: v('--line') || '#ddd',
    accent: v('--accent') || '#2448c8', ok: v('--ok') || '#2c7a4c', warn: v('--warn') || '#c3303b' };
  const body = v('--f-body') || 'system-ui, sans-serif';
  const display = v('--f-display') || body;
  await document.fonts?.ready;

  const W = 1080, H = 1350, L = 72, R = W - 72;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = col.surface; g.fillRect(0, 0, W, H);

  g.fillStyle = col.muted; g.font = `400 36px ${body}`;
  g.fillText(s.ongoing ? `${longMonth(s.month)} · so far, to the ${s.throughDay}${ordinal(s.throughDay)}` : longMonth(s.month), L, 130);
  g.fillStyle = col.ink; g.font = `700 112px ${display}`;
  g.fillText(f0(Math.round(s.total)), L, 250);
  g.fillStyle = col.muted; g.font = `400 34px ${body}`;
  g.fillText('spent this month', L, 302);

  // The two comparisons, as arrows that say which way it went
  let y = 390;
  const vs = (now, then, label) => {
    const ch = change(now, then);
    if (!ch) return;
    const down = ch.diff < 0, same = Math.abs(ch.pct) < 1;
    g.fillStyle = same ? col.muted : down ? col.ok : col.warn;
    g.font = `700 40px ${body}`;
    const head = same ? '≈ the same' : `${down ? '▼' : '▲'} ${f0(Math.abs(Math.round(ch.diff)))} ${down ? 'less' : 'more'}`;
    g.fillText(head, L, y);
    const w = g.measureText(head).width;
    g.fillStyle = col.muted; g.font = `400 34px ${body}`;
    g.fillText(` than ${label}${same ? '' : ` (${down ? '−' : '+'}${Math.abs(ch.pct)}%)`}`, L + w, y);
    y += 64;
  };
  vs(s.total, s.prev, s.prevMonth ? monthName(s.prevMonth) : '');
  vs(s.total, s.avg, `the ${s.avgLabel}`);

  // Categories: a bar for this month, a tick for the average month
  y += 10;
  g.strokeStyle = col.line; g.lineWidth = 2;
  g.beginPath(); g.moveTo(L, y); g.lineTo(R, y); g.stroke();
  y += 70;
  const max = Math.max(1, ...s.categories.map(x => Math.max(x.value, x.avg || 0)));
  const barW = R - L;
  // Rows share the space down to the footer
  // The last bar ends 44px below its row line and must stay clear of the footer (at H - 110)
  const rowH = Math.min(120, (H - 110 - 44 - y) / Math.max(1, s.categories.length - 1));
  for (const k of s.categories) {
    g.fillStyle = col.ink; g.font = `600 36px ${body}`;
    g.textAlign = 'left'; g.fillText(k.category, L, y);
    g.textAlign = 'right'; g.fillText(f0(Math.round(k.value)), R, y);
    const ch = change(k.value, k.avg);
    if (ch && Math.abs(ch.pct) >= 10) {
      g.font = `400 28px ${body}`; g.fillStyle = ch.diff < 0 ? col.ok : col.warn;
      const nameW = (g.font = `600 36px ${body}`, g.measureText(k.category).width);
      g.font = `400 28px ${body}`; g.textAlign = 'left';
      g.fillText(`${ch.diff < 0 ? '▼' : '▲'} ${Math.abs(ch.pct)}% vs avg`, L + nameW + 20, y);
    }
    g.textAlign = 'left';
    const by = y + 22, bh = 22;
    g.fillStyle = col.line;
    g.beginPath(); g.roundRect ? g.roundRect(L, by, barW, bh, 11) : g.rect(L, by, barW, bh); g.fill();
    g.fillStyle = col.accent;
    const w = Math.max(bh, (k.value / max) * barW);
    if (k.value > 0) { g.beginPath(); g.roundRect ? g.roundRect(L, by, w, bh, 11) : g.rect(L, by, w, bh); g.fill(); }
    if (k.avg) {
      const ax = L + (k.avg / max) * barW;
      g.fillStyle = col.ink; g.fillRect(ax - 3, by - 8, 6, bh + 16);
    }
    y += rowH;
  }

  g.fillStyle = col.muted; g.font = `400 28px ${body}`; g.textAlign = 'left';
  g.fillRect(L, H - 72, 6, 30);
  g.fillText(`= ${s.avgLabel} · business costs left out`, L + 20, H - 48);
  g.textAlign = 'right'; g.fillText('BillsBillsBills', R, H - 48);

  const blob = await new Promise(res => c.toBlob(res, 'image/png'));
  return new File([blob], `spending-${s.month}.png`, { type: 'image/png' });
}
