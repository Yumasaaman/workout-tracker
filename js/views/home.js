// ホーム：自主トレ／パーソナルの選択、トレーニング開始、体重記録
import { state, save, activeWorkout, nextRoutine, finished, startWorkout, createPersonal, exById } from '../store.js';
import { esc, num, fmtDate, fmtNum, todayStr, weekStart } from '../util.js';
import { go, toast, rerender } from '../ui.js';

let selected = null;
let mode = 'self'; // 'self'（自主トレ） | 'personal'（パーソナル）

export function render() {
  const aw = activeWorkout();
  const rs = state.routines;
  const next = nextRoutine();
  if (!rs.some((r) => r.id === selected)) selected = next?.id ?? null;
  const sel = rs.find((r) => r.id === selected);
  const hasMenu = rs.some((r) => r.items.length);
  const today = todayStr();

  let top;
  if (aw) {
    top = `<a class="card link accent" href="#/workout/${aw.id}">
      <div class="small muted">トレーニング中</div>
      <div class="row between"><div class="num-big">${esc(aw.routineName)}</div><span class="btn primary">続ける ›</span></div>
    </a>`;
  } else {
    const seg = `<div class="seg">${[['self', '自主トレ'], ['personal', 'パーソナル']].map(([k, l]) =>
      `<button class="${mode === k ? 'on' : ''}" data-act="mode" data-m="${k}">${l}</button>`).join('')}</div>`;
    let body;
    if (mode === 'self') {
      const items = sel ? sel.items.map((it) => exById(it.exerciseId)?.name).filter(Boolean) : [];
      body = `
        ${rs.length > 1 ? `<div class="chips" style="margin:10px 0">${rs.map((r) =>
          `<button class="chip ${r.id === selected ? 'on' : ''}" data-act="pick" data-id="${r.id}">${esc(r.name)}${r.id === next?.id ? ' ・おすすめ' : ''}</button>`).join('')}</div>` : ''}
        <div class="num-big">${sel ? esc(sel.name) : 'フリー'}</div>
        ${sel?.note ? `<p class="small">${esc(sel.note)}</p>` : ''}
        <p class="small muted">${items.length ? esc(items.join(' / ')) : 'メニューが登録されていません'}</p>
        <button class="btn primary big" data-act="start">トレーニング開始</button>
        <div class="center"><button class="link-btn" data-act="startFree">メニューなしで始める</button></div>`;
    } else {
      body = `
        <p class="small muted">パーソナルでやった種目を、終わったあとに入力します。</p>
        <label class="field"><span>日付</span><input type="date" id="pdate" value="${today}" max="${today}"></label>
        <button class="btn primary big" data-act="personal">パーソナルの記録を入力</button>`;
    }
    top = `<div class="card accent"><div class="small muted">今日のトレーニング</div>${seg}${body}</div>`;
  }

  const setupHint = hasMenu ? '' : `<a class="card link" href="#/import">
    <h3>まずはメニューを登録しましょう</h3>
    <p class="small muted">AI に考えてもらったメニューを貼り付けて取り込めます ›</p></a>`;

  const doneCount = finished().length;
  const backupDue = doneCount >= 3 && (!state.lastBackupAt || Date.now() - state.lastBackupAt > 14 * 86400000);
  const backupHint = backupDue ? `<a class="card link" href="#/settings">
    <h3>⚠️ バックアップをおすすめします</h3>
    <p class="small muted">データはこの iPhone の中にだけ保存されています。2週間以上バックアップしていません ›</p></a>` : '';

  const bwToday = state.bodyWeights.find((b) => b.date === today);
  const bwLast = [...state.bodyWeights].sort((a, b) => b.date.localeCompare(a.date))[0];

  const recent = finished().slice(0, 3).map((w) => `<a class="list-item" href="#/workout/${w.id}">
    <span class="grow"><b>${esc(w.routineName)}</b> <span class="small muted">${w.entries.length}種目</span></span>
    <span class="small muted">${fmtDate(w.date)}</span></a>`).join('');

  const ws = weekStart(today);
  const thisWeek = finished().filter((w) => weekStart(w.date) === ws && w.entries.length).length;
  const wGoal = state.settings.weeklyGoal || 3;
  const reviewLink = doneCount ? `<a class="card link" href="#/review">
    <div class="row between"><b>📝 今週の振り返り</b><span class="small muted">${thisWeek} / ${wGoal}回 ›</span></div>
    <div class="rv-bar"><div style="width:${Math.min(100, (thisWeek / wGoal) * 100)}%"></div></div></a>` : '';

  return `<h1>筋トレ記録</h1>
    ${top}${setupHint}${backupHint}${reviewLink}
    <h2>体重</h2>
    <div class="card">
      <div class="row">
        <input id="bw" inputmode="decimal" placeholder="${bwLast ? fmtNum(bwLast.kg) : '例: 65.0'}" value="${bwToday ? fmtNum(bwToday.kg) : ''}" class="grow">
        <span class="muted">kg</span>
        <button class="btn" data-act="bw">${bwToday ? '更新' : '記録'}</button>
      </div>
      ${bwLast ? `<p class="small muted">最新 ${fmtNum(bwLast.kg)}kg（${fmtDate(bwLast.date)}）</p>` : ''}
    </div>
    ${recent ? `<h2>最近の記録</h2><div class="card">${recent}</div>` : ''}`;
}

export const actions = {
  mode(el) {
    mode = el.dataset.m;
    rerender();
  },
  pick(el) {
    selected = el.dataset.id;
    rerender();
  },
  personal() {
    const date = document.getElementById('pdate').value || todayStr();
    const w = createPersonal(date);
    mode = 'self';
    go(`#/workout/${w.id}`);
  },
  start() {
    const w = startWorkout(selected);
    selected = null; // 終了後は次の Day の提案に戻す
    go(`#/workout/${w.id}`);
  },
  startFree() {
    const w = startWorkout(null);
    selected = null;
    go(`#/workout/${w.id}`);
  },
  bw() {
    const kg = num(document.getElementById('bw').value);
    if (!kg || kg < 20 || kg > 300) return toast('体重を正しく入力してください');
    const today = todayStr();
    state.bodyWeights = state.bodyWeights.filter((b) => b.date !== today);
    state.bodyWeights.push({ date: today, kg });
    save();
    toast('体重を記録しました');
    rerender();
  },
};
