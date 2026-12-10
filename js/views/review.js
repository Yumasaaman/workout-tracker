// 振り返り：週ごと・月ごとの総評（部位別・良かった点・改善点）と、AI に詳しく見てもらうための文章
import { state } from '../store.js';
import { esc, fmtNum, fmtInt, todayStr } from '../util.js';
import { buildReview, reviewPrompt, periodLabel } from '../review.js';
import { rerender, go, toast } from '../ui.js';

let kind = 'week';
let offset = null; // null = 自動（今の期間に記録がなければ1つ前を表示）

const goal = () => state.settings.weeklyGoal || 3;

function current() {
  const today = todayStr();
  if (offset == null) {
    const rv = buildReview(state, { kind, offset: 0, today, weeklyGoal: goal() });
    offset = rv.totals.sessions ? 0 : -1;
  }
  return buildReview(state, { kind, offset, today, weeklyGoal: goal() });
}

function diffText(a, b, suffix = '') {
  if (!b) return '';
  const d = a - b;
  if (!d) return `<span class="muted">±0</span>`;
  return `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${suffix === 'kg' ? fmtInt(d) : fmtNum(d, 1)}</span>`;
}

function exLine(x, prSet, unit) {
  let tag;
  if (prSet.has(x.ex.id)) tag = '<span class="tag gold">PR</span>';
  if (!x.base) tag = (tag || '') + '<span class="small muted">初記録</span>';
  else if (x.ex.type === 'weight') {
    const d = Math.round(x.delta * 10) / 10;
    tag = (tag || '') + (d
      ? `<span class="small ${d > 0 ? 'up' : 'down'}">1RM ${d > 0 ? '+' : ''}${fmtNum(d, 1)}kg</span>`
      : '<span class="small muted">前と同じ</span>');
  } else {
    tag = (tag || '') + `<span class="small muted">前の${unit} ${esc(x.base.text)}</span>`;
  }
  return `<div class="rv-ex"><span class="grow">${esc(x.ex.name)}
      <span class="small muted">${x.sets}セット・ベスト ${esc(x.best.text)}</span></span>${tag}</div>`;
}

export function render() {
  const rv = current();
  const t = rv.totals, tp = rv.prevTotals, u = rv.unit;
  const prSet = new Set(rv.prs.map((p) => p.id));
  const status = rv.ongoing ? `<span class="tag">途中経過</span>` : '';

  const stat = (label, value, diff) => `<div><div class="small muted">${label}</div><div class="num-big">${value}</div><div class="small">${diff || '&nbsp;'}</div></div>`;
  const summary = `<div class="card">
      <div class="rv-stats ${rv.ongoing ? 'ongoing' : ''}">
        ${stat('トレーニング', `${t.sessions}<span class="small">回</span>`, tp.sessions || t.sessions ? `前の${u} ${tp.sessions}回` : '')}
        ${stat('セット数', `${t.sets}`, tp.sets ? `${diffText(t.sets, tp.sets)} <span class="muted">vs 前${u}</span>` : '')}
        ${stat('ボリューム', `${fmtInt(t.volume)}<span class="small">kg</span>`, rv.volumePct != null ? `<span class="${rv.volumePct >= 0 ? 'up' : 'down'}">${rv.volumePct >= 0 ? '+' : ''}${rv.volumePct}%</span>` : '')}
      </div>
      <p class="small muted" style="margin:8px 0 0">内訳：自主トレ ${t.self}回 ・ パーソナル ${t.personal}回</p>
    </div>`;

  const parts = rv.parts.filter((x) => x.sets || x.prevSets || ['胸', '背中', '脚', '肩', '腕'].includes(x.part)).map((x) => {
    const w = Math.min(100, (x.perWeek / 10) * 100);
    return `<div class="rv-part">
      <div class="row between"><b>${esc(x.part)}</b>
        <span>${x.sets ? `${x.sets}セット` : '<span class="muted">なし</span>'}
          <span class="small muted">（前${u} ${x.prevSets}）</span></span></div>
      <div class="rv-bar" title="週10セットを目安"><div style="width:${w}%" class="${x.perWeek < 4 ? 'low' : ''}"></div></div>
      ${x.exercises.map((e) => exLine(e, prSet, u)).join('')}
    </div>`;
  }).join('');

  const list = (xs, icon) => xs.length
    ? `<ul class="rv-list">${xs.map((s) => `<li><span>${icon}</span><span>${esc(s)}</span></li>`).join('')}</ul>`
    : '<p class="small muted">—</p>';

  const prs = rv.prs.length ? `<div class="small" style="margin-top:6px">${rv.prs.map((p) =>
    `<div class="rv-ex"><span class="grow">🏆 ${esc(p.name)}</span><span class="small">${esc(p.text)} <span class="muted">${esc(p.label)}</span></span></div>`).join('')}</div>` : '';

  const body = rv.future ? '<p class="muted">まだ始まっていない期間です</p>' : `
    ${summary}
    <h2>部位別</h2>
    <div class="card">${parts}<p class="small muted" style="margin:8px 0 0">バーは週10セット（筋肥大の目安）に対する量${rv.unit === '月' ? '・週平均' : ''}</p></div>
    <h2>良かった点</h2>
    <div class="card">${list(rv.good, '✅')}${prs}</div>
    <h2>改善点・次への提案</h2>
    <div class="card">${list(rv.improve, '💡')}</div>
    <h2>AI にくわしく総評してもらう</h2>
    <div class="card">
      <p class="small muted">この${u}と前の${u}の記録・メニュー・InBody をまとめた文章をコピーします。ChatGPT や Claude に貼り付けると、部位ごとの評価や次の${u}の具体的な提案をもらえます。</p>
      <button class="btn primary block" data-act="copy">📋 記録をまとめてコピー</button>
    </div>`;

  return `<div class="wk-head">
      <button class="btn icon ghost" data-act="back" aria-label="戻る">‹</button>
      <div class="grow title">振り返り</div>
    </div>
    <div class="seg">${[['week', '週ごと'], ['month', '月ごと']].map(([k, l]) =>
      `<button class="${kind === k ? 'on' : ''}" data-act="kind" data-k="${k}">${l}</button>`).join('')}</div>
    <div class="row between rv-nav">
      <button class="btn icon" data-act="move" data-d="-1" aria-label="前へ">‹</button>
      <div class="center"><b>${periodLabel(rv.period)}</b> ${status}</div>
      <button class="btn icon" data-act="move" data-d="1" aria-label="次へ" ${offset >= 0 ? 'disabled' : ''}>›</button>
    </div>
    ${body}`;
}

export const actions = {
  back() {
    if (history.length > 1) history.back();
    else go('#/stats');
  },
  kind(el) {
    kind = el.dataset.k;
    offset = null;
    rerender();
  },
  move(el) {
    offset = Math.min(0, (offset || 0) + +el.dataset.d);
    rerender();
    window.scrollTo(0, 0);
  },
  async copy() {
    const rv = current();
    const text = reviewPrompt(rv, state, goal());
    try {
      await navigator.clipboard.writeText(text);
      toast('コピーしました。AI に貼り付けてください');
    } catch {
      toast('コピーできませんでした');
    }
  },
};
