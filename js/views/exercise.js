// 種目の詳細：名前・部位・記録方法・休憩時間・マシンの調整位置・メモ
import { state, save, exById, exerciseUsage, bestsFor, findExerciseByName } from '../store.js';
import { esc, num, fmtNum } from '../util.js';
import { TYPES, PARTS } from '../logic.js';
import { rerender, go, toast } from '../ui.js';

let eid = null;
const cur = () => exById(eid);

export function render({ id }) {
  eid = id;
  const ex = cur();
  if (!ex) return `<h1>見つかりません</h1><a href="#/menu">メニューへ</a>`;
  const b = bestsFor(ex.id);
  const bestLine = !b.has ? '' : {
    weight: `最大 ${fmtNum(b.w)}kg ・ 推定1RM ${fmtNum(b.e, 1)}kg`,
    bodyweight: `最大 ${b.r}回${b.w ? ` ・ 最大加重 ${fmtNum(b.w)}kg` : ''}`,
    time: `最長 ${b.s}秒`,
    cardio: `最長距離 ${fmtNum(b.km)}km`,
  }[ex.type];

  const partOpts = [...new Set([...PARTS, ex.part].filter(Boolean))];

  return `<div class="wk-head">
      <button class="btn icon ghost" data-act="back" aria-label="戻る">‹</button>
      <div class="grow title">${esc(ex.name)}</div>
    </div>
    ${bestLine ? `<div class="card"><div class="small muted">自己ベスト</div><div><b>${bestLine}</b></div></div>` : ''}

    <h2>マシンの調整位置</h2>
    <div class="card">
      <p class="small muted">例：「座面」→「4」、「背もたれ」→「2」。記録画面の種目名の下に表示されます。</p>
      ${ex.settings.map((s, i) => `<div class="setting-row">
        <input data-f="sk" data-i="${i}" value="${esc(s.k)}" placeholder="項目（座面など）">
        <input data-f="sv" data-i="${i}" value="${esc(s.v)}" placeholder="値（4 など）">
        <button class="btn icon ghost danger" data-act="delSetting" data-i="${i}" aria-label="削除">✕</button>
      </div>`).join('')}
      <button class="btn block sm" data-act="addSetting">＋ 項目を追加</button>
    </div>

    <h2>種目メモ</h2>
    <textarea data-f="note" placeholder="フォームの注意点など（記録画面に表示されます）">${esc(ex.note)}</textarea>

    <h2>基本設定</h2>
    <div class="card">
      <label class="field"><span>種目名</span><input data-f="name" value="${esc(ex.name)}"></label>
      <label class="field"><span>部位</span><select data-f="part">
        <option value="">未設定</option>
        ${partOpts.map((p) => `<option ${p === ex.part ? 'selected' : ''}>${esc(p)}</option>`).join('')}
      </select></label>
      <label class="field"><span>記録方法</span><select data-f="type">
        ${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${k === ex.type ? 'selected' : ''}>${v}</option>`).join('')}
      </select></label>
      <label class="field"><span>セット間の休憩（秒）・空欄なら標準の ${state.settings.defaultRest} 秒</span>
        <input inputmode="numeric" data-f="rest" value="${ex.rest ?? ''}" placeholder="${state.settings.defaultRest}"></label>
    </div>
    <div class="center"><button class="link-btn danger" data-act="delete">この種目を削除</button></div>`;
}

export const actions = {
  back() {
    if (history.length > 1) history.back();
    else go('#/menu');
  },
  addSetting() {
    cur().settings.push({ k: '', v: '' });
    save();
    rerender();
    const inputs = document.querySelectorAll('[data-f="sk"]');
    inputs[inputs.length - 1]?.focus();
  },
  delSetting(el) {
    cur().settings.splice(+el.dataset.i, 1);
    save();
    rerender();
  },
  delete() {
    const ex = cur();
    const used = exerciseUsage(ex.id);
    const msg = used
      ? `「${ex.name}」は ${used} 回分の記録で使われています。\n削除すると、過去の記録からもこの種目が消えます。本当に削除しますか？`
      : `「${ex.name}」を削除しますか？`;
    if (!confirm(msg)) return;
    state.exercises = state.exercises.filter((e) => e.id !== ex.id);
    for (const r of state.routines) r.items = r.items.filter((it) => it.exerciseId !== ex.id);
    for (const w of state.workouts) w.entries = w.entries.filter((en) => en.exerciseId !== ex.id);
    save();
    go('#/menu');
  },
};

export function input(el) {
  const ex = cur();
  const f = el.dataset.f;
  if (f === 'sk') ex.settings[+el.dataset.i].k = el.value;
  else if (f === 'sv') ex.settings[+el.dataset.i].v = el.value;
  else if (f === 'note') ex.note = el.value;
  else if (f === 'rest') ex.rest = el.value.trim() === '' ? null : num(el.value);
  else return;
  save();
}

export function change(el) {
  const ex = cur();
  const f = el.dataset.f;
  if (f === 'name') {
    const v = el.value.trim();
    const dup = findExerciseByName(v);
    if (!v) { el.value = ex.name; return; }
    if (dup && dup.id !== ex.id) { toast('同じ名前の種目がすでにあります'); el.value = ex.name; return; }
    ex.name = v;
  } else if (f === 'part') ex.part = el.value;
  else if (f === 'type') ex.type = el.value;
  else return;
  save();
  rerender();
}
