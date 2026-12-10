// 体組成（InBody）のまとめ：主要項目のタイル・からだの中身・部位別筋肉量の人型図・推移グラフを1画面で
import { state } from '../store.js';
import { esc, fmtNum, fmtDate, parseDate } from '../util.js';

const f1 = (v) => (v == null ? '—' : Number(v).toFixed(1));
import { INBODY_FIELDS, INBODY_SEGS } from '../logic.js';
import { lineChart } from '../chart.js';
import { rerender, go } from '../ui.js';

let cmp = 'prev'; // 'prev'（前回と比べる） | 'first'（初回と比べる）
let metric = 'smm';

// 増えると良い項目は +1、減ると良い項目は -1、どちらでもないものは 0
export const IB_GOOD = { smm: 1, bfm: -1, pbf: -1, weight: 0, bmi: 0, rightArm: 1, leftArm: 1, trunk: 1, rightLeg: 1, leftLeg: 1 };
const IB_ALL = [
  ...INBODY_FIELDS.map((f) => ({ ...f, get: (r) => r[f.k] })),
  ...INBODY_SEGS.map((s) => ({ k: s.k, label: `筋肉量・${s.label}`, unit: 'kg', get: (r) => r.seg?.[s.k] })),
];

export const sortedInBody = () => [...state.inbody].sort((a, b) => a.date.localeCompare(b.date));

/** 変化量 → { d, cls: 'good'|'bad'|'flat', arrow } */
function delta(k, cur, base) {
  if (cur == null || base == null) return null;
  const d = Math.round((cur - base) * 10) / 10;
  const g = (IB_GOOD[k] ?? 0) * Math.sign(d);
  return { d, cls: g > 0 ? 'good' : g < 0 ? 'bad' : 'flat', arrow: d > 0 ? '▲' : d < 0 ? '▼' : '→' };
}
const diffHtml = (c, unit = '') => (c
  ? `<span class="ib-diff ${c.cls}"><i>${c.arrow}</i>${c.d > 0 ? '+' : ''}${fmtNum(c.d, 1)}${unit}</span>`
  : '<span class="ib-diff flat">—</span>');

/** 小さな折れ線（タイル用）。1系列なので凡例なし、最新点だけ強調 */
function spark(vals) {
  const v = vals.filter((x) => x != null);
  if (v.length < 2) return '<svg class="spark" viewBox="0 0 100 28"></svg>';
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = v.map((y, i) => [2 + (i / (v.length - 1)) * 96, 24 - ((y - lo) / span) * 20]);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const [lx, ly] = pts[pts.length - 1];
  return `<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none"><path d="${d}"/><circle cx="${lx}" cy="${ly}" r="2.6"/></svg>`;
}

/** 主要4項目のタイル（グラフ画面でも使う） */
export function ibTiles(recs, base) {
  const last = recs[recs.length - 1];
  const keys = ['weight', 'smm', 'bfm', 'pbf'];
  return `<div class="ib-tiles">${keys.map((k) => {
    const f = INBODY_FIELDS.find((x) => x.k === k);
    const v = last[k];
    return `<div class="ib-tile">
      <div class="small muted">${f.label}</div>
      <div class="ib-val">${f1(v)}<span>${f.unit}</span></div>
      ${diffHtml(delta(k, v, base?.[k]), f.unit === '%' ? 'pt' : '')}
      ${spark(recs.map((r) => r[k]))}
    </div>`;
  }).join('')}</div>`;
}

/** からだの中身（体重 = 骨格筋 + 体脂肪 + その他） */
function compBar(r, label) {
  if (!r.weight || r.smm == null || r.bfm == null) return '';
  const other = Math.max(0, r.weight - r.smm - r.bfm);
  const seg = (cls, v) => `<div class="${cls}" style="flex:${v}"><span>${f1(v)}</span></div>`;
  return `<div class="ib-comp-row">
      <div class="small"><b>${label}</b> <span class="muted">${fmtNum(r.weight, 1)}kg</span></div>
      <div class="ib-comp">${seg('c-smm', r.smm)}${seg('c-bfm', r.bfm)}${seg('c-oth', other)}</div>
    </div>`;
}

/** 部位別筋肉量の人型図。InBody の結果用紙と同じく、向かい合って見た向き（本人の右が左側） */
function bodyFigure(last, base) {
  const seg = last.seg || {};
  if (!INBODY_SEGS.some((s) => seg[s.k] != null)) return '<p class="muted small">部位別の筋肉量はまだ記録がありません</p>';
  const c = (k) => delta(k, seg[k], base?.seg?.[k]);
  const fill = (k) => (seg[k] == null ? 'none' : c(k)?.cls || 'flat');
  const lab = (k, x, y, anchor) => {
    const s = INBODY_SEGS.find((z) => z.k === k);
    const ch = c(k);
    return `<text x="${x}" y="${y}" text-anchor="${anchor}" class="fig-name">${s.label}</text>
      <text x="${x}" y="${y + 17}" text-anchor="${anchor}" class="fig-val">${seg[k] != null ? f1(seg[k]) + 'kg' : '—'}</text>
      ${ch ? `<text x="${x}" y="${y + 33}" text-anchor="${anchor}" class="fig-diff ${ch.cls}">${ch.arrow} ${ch.d > 0 ? '+' : ''}${fmtNum(ch.d, 1)}</text>` : ''}`;
  };
  const tip = (k) => {
    const s = INBODY_SEGS.find((z) => z.k === k);
    const ch = c(k);
    return `data-act="tip" data-tip="${esc(`${s.label}：${seg[k] != null ? fmtNum(seg[k], 1) + 'kg' : '記録なし'}${ch ? `（${ch.d > 0 ? '+' : ''}${fmtNum(ch.d, 1)}kg）` : ''}`)}"`;
  };
  const svg = `<svg viewBox="0 0 320 270" class="ib-fig" role="img" aria-label="部位別筋肉量">
    <circle cx="160" cy="26" r="18" class="fig-head"/>
    <rect x="127" y="50" width="66" height="100" rx="16" class="part ${fill('trunk')}" ${tip('trunk')}/>
    <rect x="101" y="54" width="22" height="92" rx="11" class="part ${fill('rightArm')}" ${tip('rightArm')}/>
    <rect x="197" y="54" width="22" height="92" rx="11" class="part ${fill('leftArm')}" ${tip('leftArm')}/>
    <rect x="130" y="154" width="28" height="108" rx="13" class="part ${fill('rightLeg')}" ${tip('rightLeg')}/>
    <rect x="162" y="154" width="28" height="108" rx="13" class="part ${fill('leftLeg')}" ${tip('leftLeg')}/>
    <text x="160" y="92" text-anchor="middle" class="fig-name in ${fill('trunk')}">体幹</text>
    <text x="160" y="110" text-anchor="middle" class="fig-val in ${fill('trunk')}">${f1(seg.trunk)}kg</text>
    ${c('trunk') ? `<text x="160" y="127" text-anchor="middle" class="fig-diff in ${fill('trunk')}">${c('trunk').arrow} ${c('trunk').d > 0 ? '+' : ''}${fmtNum(c('trunk').d, 1)}</text>` : ''}
    ${lab('rightArm', 88, 76, 'end')}
    ${lab('leftArm', 232, 76, 'start')}
    ${lab('rightLeg', 120, 190, 'end')}
    ${lab('leftLeg', 200, 190, 'start')}
  </svg>`;
  const gap = (a, b, name) => (seg[a] != null && seg[b] != null ? `${name} ${f1(Math.abs(seg[a] - seg[b]))}kg` : null);
  const gaps = [gap('rightArm', 'leftArm', '腕'), gap('rightLeg', 'leftLeg', '脚')].filter(Boolean);
  return `<div class="chart">${svg}<div class="chart-tip muted">部位をタップすると値を表示</div></div>
    <div class="ib-legend small">
      ${base ? `<span><i class="sw good"></i>増えた</span><span><i class="sw bad"></i>減った</span><span><i class="sw flat"></i>変化なし</span>` : '<span class="muted">2回以上測ると増減が色で分かります</span>'}
    </div>
    ${gaps.length ? `<p class="small muted center" style="margin:4px 0 0">左右差：${gaps.join(' ・ ')}</p>` : ''}`;
}

export function render() {
  const recs = sortedInBody();
  const head = `<div class="wk-head">
      <button class="btn icon ghost" data-act="back" aria-label="戻る">‹</button>
      <div class="grow"><div class="title">体組成（InBody）</div>
        ${recs.length ? `<div class="small muted">最新 ${fmtDate(recs[recs.length - 1].date)}・${recs.length}回</div>` : ''}</div>
      <a class="btn sm" href="#/inbody">取り込む・編集</a>
    </div>`;
  if (!recs.length) {
    return `${head}<div class="card"><p class="muted">まだ InBody の記録がありません。</p>
      <a class="btn primary block" href="#/inbody">📷 InBody の結果を取り込む</a></div>`;
  }

  if (recs.length < 3 && cmp === 'first') cmp = 'prev';
  const last = recs[recs.length - 1];
  const base = recs.length < 2 ? null : cmp === 'first' ? recs[0] : recs[recs.length - 2];

  const seg = recs.length >= 3 ? `<div class="seg">${[['prev', '前回と比べる'], ['first', '初回と比べる']].map(([k, l]) =>
    `<button class="${cmp === k ? 'on' : ''}" data-act="cmp" data-k="${k}">${l}</button>`).join('')}</div>` : '';
  const vs = base ? `<p class="small muted" style="margin:0 0 6px">${fmtDate(base.date, true)} → ${fmtDate(last.date, true)} の変化</p>` : '';

  const comp = base ? compBar(base, fmtDate(base.date)) + compBar(last, fmtDate(last.date)) : compBar(last, fmtDate(last.date));

  if (!IB_ALL.some((m) => m.k === metric)) metric = 'smm';
  const m = IB_ALL.find((x) => x.k === metric);
  const pts = recs.filter((r) => m.get(r) != null)
    .map((r) => ({ x: parseDate(r.date).getTime(), y: m.get(r), tip: `${fmtDate(r.date)}：${fmtNum(m.get(r), 1)}${m.unit}` }));

  return `${head}${seg}${vs}
    ${ibTiles(recs, base)}
    <h2>部位別の筋肉量</h2>
    <div class="card">${bodyFigure(last, base)}</div>
    ${comp ? `<h2>からだの中身</h2>
    <div class="card">
      <div class="ib-legend small"><span><i class="sw c-smm"></i>骨格筋</span><span><i class="sw c-bfm"></i>体脂肪</span><span><i class="sw c-oth"></i>その他（水分・骨など）</span></div>
      ${comp}
    </div>` : ''}
    <h2>推移</h2>
    <div class="card">
      <select data-f="ibm">${IB_ALL.map((x) => `<option value="${x.k}" ${x.k === metric ? 'selected' : ''}>${x.label}</option>`).join('')}</select>
      ${lineChart(pts)}
    </div>`;
}

export const actions = {
  back() {
    if (history.length > 1) history.back();
    else go('#/stats');
  },
  cmp(el) {
    cmp = el.dataset.k;
    rerender();
  },
};

export function change(el) {
  if (el.dataset.f === 'ibm') {
    metric = el.value;
    rerender();
  }
}
