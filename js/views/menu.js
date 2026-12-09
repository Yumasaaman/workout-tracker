// メニュー（Day1〜）と種目一覧の編集
import { state, save, exById } from '../store.js';
import { esc, uid, firstInt, num, fmtNum } from '../util.js';
import { repsUnit, TYPES } from '../logic.js';
import { rerender, go } from '../ui.js';
import { actionSheet, pickExercise } from '../sheet.js';

export function render() {
  const days = state.routines.map((r, ri) => {
    const items = r.items.map((it, ii) => {
      const ex = exById(it.exerciseId);
      if (!ex) return '';
      return `<div class="routine-item">
        <div class="row">
          <a class="grow" href="#/exercise/${ex.id}" style="color:var(--text);font-weight:600">${esc(ex.name)}</a>
          ${ex.part ? `<span class="tag">${esc(ex.part)}</span>` : ''}
          <button class="btn icon ghost sm" data-act="itemMenu" data-ri="${ri}" data-ii="${ii}" aria-label="操作">⋯</button>
        </div>
        <div class="fields">
          <label><span>セット</span><input inputmode="numeric" data-f="item" data-k="sets" data-ri="${ri}" data-ii="${ii}" value="${it.sets ?? ''}"></label>
          <label><span>${repsUnit(ex.type)}</span><input data-f="item" data-k="reps" data-ri="${ri}" data-ii="${ii}" value="${esc(it.reps ?? '')}" placeholder="8-10"></label>
          ${ex.type === 'time' || ex.type === 'cardio' ? '<span></span>' : `<label><span>${ex.type === 'bodyweight' ? '加重kg' : 'kg'}</span><input inputmode="decimal" data-f="item" data-k="weight" data-ri="${ri}" data-ii="${ii}" value="${it.weight != null ? fmtNum(it.weight) : ''}"></label>`}
        </div>
      </div>`;
    }).join('');
    return `<div class="card">
      <div class="row">
        <input class="grow" data-f="rname" data-ri="${ri}" value="${esc(r.name)}" style="font-weight:700;font-size:18px">
        <button class="btn icon ghost" data-act="dayMenu" data-ri="${ri}" aria-label="Dayの操作">⋯</button>
      </div>
      ${items || '<p class="muted small">種目がありません</p>'}
      <button class="btn block sm" style="margin-top:10px" data-act="addItem" data-ri="${ri}">＋ 種目を追加</button>
    </div>`;
  }).join('');

  const exs = [...state.exercises].sort((a, b) => (a.part || '').localeCompare(b.part || '', 'ja') || a.name.localeCompare(b.name, 'ja'));
  const exList = exs.map((e) => `<a class="list-item" href="#/exercise/${e.id}">
      <span class="grow">${esc(e.name)}</span>
      ${e.settings.length ? '<span class="small muted">⚙</span>' : ''}
      <span class="tag">${esc(e.part || TYPES[e.type].split('（')[0])}</span></a>`).join('');

  return `<h1>メニュー</h1>
    <a class="btn primary block" href="#/import">🤖 AI が作ったメニューを取り込む</a>
    <h2>自主トレのメニュー</h2>
    <p class="small muted">トレーニング開始時に、前回の重量・回数が自動で入ります。ここで入れる重量は初回用の目安です。</p>
    ${days}
    <button class="btn block" data-act="addDay">＋ メニューを追加</button>
    <h2>種目一覧 <span class="small muted">${exs.length}</span></h2>
    <div class="card">${exList || '<p class="muted small">まだありません</p>'}
      <button class="btn block sm" style="margin-top:10px" data-act="newEx">＋ 新しい種目</button></div>`;
}

export const actions = {
  addDay() {
    state.routines.push({ id: uid(), name: `自主${'ABCDEFGHIJ'[state.routines.length] || state.routines.length + 1}`, items: [] });
    save();
    rerender();
  },
  dayMenu(el) {
    const ri = +el.dataset.ri;
    const r = state.routines[ri];
    const move = (d) => {
      const j = ri + d;
      if (j < 0 || j >= state.routines.length) return;
      [state.routines[ri], state.routines[j]] = [state.routines[j], state.routines[ri]];
      save();
      rerender();
    };
    actionSheet(r.name, [
      { label: '上へ移動', fn: () => move(-1) },
      { label: '下へ移動', fn: () => move(1) },
      { label: 'このメニューを削除', danger: true, fn: () => {
        if (!confirm(`「${r.name}」を削除しますか？（過去の記録は残ります）`)) return;
        state.routines.splice(ri, 1);
        save();
        rerender();
      } },
    ]);
  },
  addItem(el) {
    const r = state.routines[+el.dataset.ri];
    pickExercise((ex) => {
      r.items.push({ id: uid(), exerciseId: ex.id, sets: ex.type === 'cardio' ? 1 : 3, reps: '', weight: null });
      save();
      rerender();
    });
  },
  itemMenu(el) {
    const r = state.routines[+el.dataset.ri];
    const ii = +el.dataset.ii;
    const ex = exById(r.items[ii].exerciseId);
    const move = (d) => {
      const j = ii + d;
      if (j < 0 || j >= r.items.length) return;
      [r.items[ii], r.items[j]] = [r.items[j], r.items[ii]];
      save();
      rerender();
    };
    actionSheet(ex?.name || '', [
      { label: '上へ移動', fn: () => move(-1) },
      { label: '下へ移動', fn: () => move(1) },
      { label: '種目の設定を開く', fn: () => go(`#/exercise/${ex.id}`) },
      { label: `${r.name} から外す`, danger: true, fn: () => { r.items.splice(ii, 1); save(); rerender(); } },
    ]);
  },
  newEx() {
    pickExercise((ex) => go(`#/exercise/${ex.id}`), '新しい種目');
  },
};

export function input(el) {
  const f = el.dataset.f;
  if (f === 'rname') {
    state.routines[+el.dataset.ri].name = el.value;
    save();
  } else if (f === 'item') {
    const it = state.routines[+el.dataset.ri].items[+el.dataset.ii];
    const k = el.dataset.k;
    if (k === 'sets') it.sets = firstInt(el.value);
    else if (k === 'reps') it.reps = el.value.trim();
    else if (k === 'weight') it.weight = num(el.value);
    save();
  }
}

export function change(el) {
  if (el.dataset.f === 'rname' && !el.value.trim()) {
    state.routines[+el.dataset.ri].name = `自主${+el.dataset.ri + 1}`;
    save();
    rerender();
  }
}

