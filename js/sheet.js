// 下から出るシート（アクション選択・種目選択）
import { esc, normName } from './util.js';
import { state, createExercise } from './store.js';
import { PARTS, TYPES } from './logic.js';

const root = () => document.getElementById('sheet-root');

export function closeSheet() {
  root().innerHTML = '';
}

function mount(html, onClick, onInput) {
  root().innerHTML = `<div class="sheet-bg" data-close="1"><div class="sheet">${html}</div></div>`;
  const bg = root().firstElementChild;
  bg.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target === bg) return closeSheet();
    const el = e.target.closest('[data-s]');
    if (el) onClick(el);
  });
  if (onInput) bg.addEventListener('input', (e) => { e.stopPropagation(); onInput(e.target); });
  return bg;
}

/** アクションシート: actions = [{label, fn, danger}] */
export function actionSheet(title, actions) {
  const html = `<h3>${esc(title)}</h3>` +
    actions.map((a, i) => `<button class="btn ${a.danger ? 'danger' : ''}" data-s="${i}">${esc(a.label)}</button>`).join('') +
    `<button class="btn ghost" data-s="cancel">キャンセル</button>`;
  mount(html, (el) => {
    const k = el.dataset.s;
    closeSheet();
    if (k !== 'cancel') actions[+k].fn();
  });
}

/** 種目を選ぶ。新規作成もできる。onPick(exercise) */
export function pickExercise(onPick, title = '種目を追加') {
  let q = '';
  let creating = false;

  const listHtml = () => {
    const n = normName(q);
    const exs = state.exercises
      .filter((e) => !n || normName(e.name).includes(n) || normName(e.part).includes(n))
      .sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    const groups = {};
    for (const e of exs) (groups[e.part || 'その他'] ||= []).push(e);
    const order = [...PARTS, ...Object.keys(groups).filter((p) => !PARTS.includes(p))];
    let h = '';
    for (const p of order) {
      if (!groups[p]) continue;
      h += `<div class="pick-group">${esc(p)}</div>` +
        groups[p].map((e) => `<button class="btn pick-item" data-s="pick" data-id="${e.id}"><span>${esc(e.name)}</span><span class="tag">${esc(TYPES[e.type].split('（')[0])}</span></button>`).join('');
    }
    if (!exs.length && !q) h = '<p class="muted small center">まだ種目がありません。下の欄に名前を入れて作成してください。</p>';
    if (q.trim() && !state.exercises.some((e) => normName(e.name) === n)) {
      h = `<button class="btn primary pick-item" data-s="new"><span>＋「${esc(q.trim())}」を新しく作る</span></button>` + h;
    }
    return h;
  };

  const createHtml = () => `
    <h3>新しい種目</h3>
    <label class="field"><span>種目名</span><input id="pk-name" value="${esc(q.trim())}"></label>
    <label class="field"><span>部位</span><select id="pk-part">${PARTS.map((p) => `<option>${p}</option>`).join('')}</select></label>
    <label class="field"><span>記録方法</span><select id="pk-type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    <button class="btn primary" data-s="create">作成して追加</button>
    <button class="btn ghost" data-s="back">戻る</button>`;

  const bg = mount(
    `<h3>${esc(title)}</h3><input id="pk-q" placeholder="種目名で検索 / 新規作成" autocomplete="off"><div class="pick-list" id="pk-list">${listHtml()}</div>`,
    (el) => {
      const k = el.dataset.s;
      if (k === 'pick') {
        const ex = state.exercises.find((e) => e.id === el.dataset.id);
        closeSheet();
        onPick(ex);
      } else if (k === 'new') {
        creating = true;
        bg.querySelector('.sheet').innerHTML = createHtml();
      } else if (k === 'back') {
        closeSheet();
        pickExercise(onPick, title);
      } else if (k === 'create') {
        const name = bg.querySelector('#pk-name').value.trim();
        if (!name) return;
        const ex = createExercise({
          name,
          part: bg.querySelector('#pk-part').value,
          type: bg.querySelector('#pk-type').value,
        });
        closeSheet();
        onPick(ex);
      }
    },
    (t) => {
      if (creating || t.id !== 'pk-q') return;
      q = t.value;
      bg.querySelector('#pk-list').innerHTML = listHtml();
    },
  );
}
