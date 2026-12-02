// 依存ライブラリなしの簡易 SVG チャート
import { esc, fmtNum, fmtShortDate } from './util.js';

const W = 340, H = 190, L = 42, R = 12, T = 14, B = 26;

function niceTicks(min, max, count = 4) {
  const span = max - min || 1;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) || step0;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return { lo, hi, ticks };
}

const tipHtml = (initial) => `<div class="chart-tip muted">${esc(initial)}</div>`;

/** 折れ線グラフ。pts = [{x: ms, y: number, tip: string}] */
export function lineChart(pts, { hint = '点をタップすると値を表示' } = {}) {
  if (!pts.length) return '<p class="muted small">まだデータがありません</p>';
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  if (x0 === x1) { x0 -= 86400000 * 3; x1 += 86400000 * 3; }
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const padY = (y1 - y0) * 0.15 || Math.max(1, Math.abs(y1) * 0.1);
  const { lo, hi, ticks } = niceTicks(Math.max(0, y0 - padY), y1 + padY);
  const sx = (x) => L + ((x - x0) / (x1 - x0)) * (W - L - R);
  const sy = (y) => T + (1 - (y - lo) / (hi - lo || 1)) * (H - T - B);

  const grid = ticks.map((t) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${sy(t)}" y2="${sy(t)}"/>
    <text class="axis" x="${L - 6}" y="${sy(t) + 3}" text-anchor="end">${fmtNum(t, 1)}</text>`).join('');
  const xl = [x0, (x0 + x1) / 2, x1].map((x, i) =>
    `<text class="axis" x="${sx(x)}" y="${H - 6}" text-anchor="${['start', 'middle', 'end'][i]}">${fmtShortDate(x)}</text>`).join('');
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
  const dots = pts.map((p) => `<circle class="dot" cx="${sx(p.x)}" cy="${sy(p.y)}" r="3.5"/>
    <circle class="hit" cx="${sx(p.x)}" cy="${sy(p.y)}" r="14" data-act="tip" data-tip="${esc(p.tip)}"/>`).join('');

  return `<div class="chart">${tipHtml(hint)}<svg viewBox="0 0 ${W} ${H}">${grid}${xl}<path class="line" d="${d}"/>${dots}</svg></div>`;
}

/** 棒グラフ。bars = [{label, y, tip}] */
export function barChart(bars, { hint = '棒をタップすると値を表示' } = {}) {
  if (!bars.some((b) => b.y > 0)) return '<p class="muted small">まだデータがありません</p>';
  const { lo, hi, ticks } = niceTicks(0, Math.max(...bars.map((b) => b.y)));
  const sy = (y) => T + (1 - (y - lo) / (hi - lo || 1)) * (H - T - B);
  const bw = (W - L - R) / bars.length;
  const grid = ticks.map((t) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${sy(t)}" y2="${sy(t)}"/>
    <text class="axis" x="${L - 6}" y="${sy(t) + 3}" text-anchor="end">${t >= 10000 ? fmtNum(t / 1000, 0) + 'k' : fmtNum(t, 0)}</text>`).join('');
  const rects = bars.map((b, i) => {
    const x = L + i * bw + bw * 0.18;
    const y = sy(b.y);
    const label = i % 2 === bars.length % 2 ? '' :
      `<text class="axis" x="${x + bw * 0.32}" y="${H - 6}" text-anchor="middle">${esc(b.label)}</text>`;
    return `<rect class="bar" x="${x}" y="${y}" width="${bw * 0.64}" height="${Math.max(0, sy(0) - y)}" rx="2"/>
      <rect class="hit" x="${L + i * bw}" y="${T}" width="${bw}" height="${H - T - B}" data-act="tip" data-tip="${esc(b.tip)}"/>${label}`;
  }).join('');
  return `<div class="chart">${tipHtml(hint)}<svg viewBox="0 0 ${W} ${H}">${grid}${rects}</svg></div>`;
}
