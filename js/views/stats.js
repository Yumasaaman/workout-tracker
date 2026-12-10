// グラフ：種目別の推移・週ごとの総ボリューム・体重
import { state, finishedAsc, exById } from '../store.js';
import { esc, e1rm, fmtNum, fmtInt, fmtDate, parseDate, weekStart, fmtShortDate, todayStr } from '../util.js';
import { isWork, entryVolume, setText } from '../logic.js';
import { ibTiles, sortedInBody } from './body.js';
import { lineChart, barChart } from '../chart.js';
import { rerender } from '../ui.js';

let exId = null;
let metric = null;

const METRICS = {
  weight: [['maxW', '最大重量'], ['e1rm', '推定1RM'], ['vol', 'ボリューム']],
  bodyweight: [['maxR', '最大回数'], ['sumR', '総回数'], ['maxW', '最大加重']],
  time: [['maxS', '最長時間'], ['sumS', '合計時間']],
  cardio: [['sumKm', '距離'], ['sumM', '時間']],
};

function seriesFor(ex, m) {
  // 同じ日に複数回やった場合は1日分にまとめる
  const byDate = new Map();
  for (const w of finishedAsc()) {
    const sets = w.entries.filter((en) => en.exerciseId === ex.id).flatMap((en) => en.sets).filter(isWork);
    if (sets.length) byDate.set(w.date, [...(byDate.get(w.date) || []), ...sets]);
  }
  const pts = [];
  for (const [date, sets] of byDate) {
    const x = parseDate(date).getTime();
    const d = fmtDate(date);
    let y = 0, tip = '';
    switch (m) {
      case 'maxW': {
        const top = sets.reduce((a, s) => ((s.w || 0) > (a.w || 0) || ((s.w || 0) === (a.w || 0) && (s.r || 0) > (a.r || 0)) ? s : a), sets[0]);
        y = top.w || 0;
        tip = `${d}：${setText(ex.type, top)}`;
        break;
      }
      case 'e1rm': {
        const top = sets.reduce((a, s) => (e1rm(s.w, s.r) > e1rm(a.w, a.r) ? s : a), sets[0]);
        y = e1rm(top.w, top.r);
        tip = `${d}：推定 ${fmtNum(y, 1)}kg（${setText(ex.type, top)}）`;
        break;
      }
      case 'vol':
        y = sets.reduce((a, s) => a + (s.w || 0) * (s.r || 0), 0);
        tip = `${d}：${fmtInt(y)}kg（${sets.length}セット）`;
        break;
      case 'maxR': y = Math.max(...sets.map((s) => s.r || 0)); tip = `${d}：${y}回`; break;
      case 'sumR': y = sets.reduce((a, s) => a + (s.r || 0), 0); tip = `${d}：合計${y}回`; break;
      case 'maxS': y = Math.max(...sets.map((s) => s.s || 0)); tip = `${d}：${y}秒`; break;
      case 'sumS': y = sets.reduce((a, s) => a + (s.s || 0), 0); tip = `${d}：合計${y}秒`; break;
      case 'sumKm': y = sets.reduce((a, s) => a + (s.km || 0), 0); tip = `${d}：${fmtNum(y)}km`; break;
      case 'sumM': y = sets.reduce((a, s) => a + (s.m || 0), 0); tip = `${d}：${fmtNum(y)}分`; break;
    }
    pts.push({ x, y, tip });
  }
  return pts;
}

function weeklyVolume() {
  const WEEKS = 12;
  const now = weekStart(todayStr());
  const bars = Array.from({ length: WEEKS }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (WEEKS - 1 - i) * 7);
    return { t: d.getTime(), y: 0, n: 0 };
  });
  for (const w of finishedAsc()) {
    const b = bars.find((x) => x.t === weekStart(w.date));
    if (!b) continue;
    b.n++;
    for (const en of w.entries) {
      const ex = exById(en.exerciseId);
      if (ex) b.y += entryVolume(ex.type, en);
    }
  }
  return bars.map((b) => ({
    label: fmtShortDate(b.t),
    y: b.y,
    tip: `${fmtShortDate(b.t)}〜の週：${fmtInt(b.y)}kg（${b.n}回）`,
  }));
}

export function render() {
  const used = new Set();
  for (const w of state.workouts) {
    if (!w.finishedAt) continue;
    for (const en of w.entries) if (en.sets.some(isWork)) used.add(en.exerciseId);
  }
  const exs = state.exercises.filter((e) => used.has(e.id)).sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  if (!exs.some((e) => e.id === exId)) exId = exs[0]?.id ?? null;
  const ex = exId ? exById(exId) : null;

  let exSection = '<p class="muted small">記録すると種目ごとのグラフが表示されます</p>';
  if (ex) {
    const ms = METRICS[ex.type];
    if (!ms.some(([k]) => k === metric)) metric = ms[0][0];
    const pts = seriesFor(ex, metric);
    const best = pts.length ? Math.max(...pts.map((p) => p.y)) : 0;
    const unit = { maxW: 'kg', e1rm: 'kg', vol: 'kg', maxR: '回', sumR: '回', maxS: '秒', sumS: '秒', sumKm: 'km', sumM: '分' }[metric];
    exSection = `
      <select data-f="ex">${exs.map((e) => `<option value="${e.id}" ${e.id === exId ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
      <div class="seg">${ms.map(([k, l]) => `<button class="${k === metric ? 'on' : ''}" data-act="metric" data-m="${k}">${l}</button>`).join('')}</div>
      <div class="row between small"><span class="muted">${pts.length}回分</span><span>ベスト <b>${fmtNum(best, 1)}${unit}</b></span></div>
      ${lineChart(pts)}`;
  }

  const bw = [...state.bodyWeights].sort((a, b) => a.date.localeCompare(b.date))
    .map((b) => ({ x: parseDate(b.date).getTime(), y: b.kg, tip: `${fmtDate(b.date)}：${fmtNum(b.kg)}kg` }));

  return `<h1>グラフ</h1>
    <a class="card link" href="#/review"><div class="row between"><b>📝 週・月の振り返り</b><span class="small muted">総評を見る ›</span></div>
      <div class="small muted">部位別の量・良かった点・改善点</div></a>
    <h2>種目別の推移</h2>
    <div class="card">${exSection}</div>
    <h2>週ごとの総ボリューム</h2>
    <div class="card">${barChart(weeklyVolume())}<p class="small muted">重量×回数の合計（ウォームアップ除く）</p></div>
    <h2>体組成（InBody）</h2>
    ${inbodySection()}
    <h2>体重</h2>
    <div class="card">${lineChart(bw)}<p class="small muted">ホーム画面から記録できます。InBody の体重も入ります</p></div>`;
}

function inbodySection() {
  const recs = sortedInBody();
  if (!recs.length) {
    return `<div class="card"><p class="muted small">InBody アプリのスクショから取り込めます</p>
      <a class="btn block sm" href="#/inbody" style="margin-top:10px">📷 InBody の結果を取り込む</a></div>`;
  }
  const base = recs.length > 1 ? recs[recs.length - 2] : null;
  return `<a class="card link" href="#/body">
      <div class="row between small"><span class="muted">最新 ${fmtDate(recs[recs.length - 1].date, true)}${base ? '・前回比' : ''}</span><span class="muted">くわしく ›</span></div>
      ${ibTiles(recs, base)}
      <div class="btn primary block sm" style="margin-top:10px">📊 体組成をまとめて見る</div>
    </a>`;
}

export const actions = {
  metric(el) {
    metric = el.dataset.m;
    rerender();
  },
};

export function change(el) {
  if (el.dataset.f === 'ex') {
    exId = el.value;
    metric = null;
    rerender();
  }
}
