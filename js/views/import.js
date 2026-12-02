// AI が作ったメニューの取り込み（テキスト貼り付け）
import { state, save, findExerciseByName, createExercise } from '../store.js';
import { esc, uid } from '../util.js';
import { IMPORT_PROMPT, parseMenu, repsUnit, TYPES } from '../logic.js';
import { rerender, go, toast } from '../ui.js';

let text = '';
let parsed = null;
let error = '';

export function render() {
  let preview = '';
  if (parsed) {
    preview = `<h2>3. 内容を確認</h2>
      ${parsed.map((d) => `<div class="card">
        <h3>${esc(d.name)}</h3>
        ${d.exercises.map((e) => {
          const exists = findExerciseByName(e.name);
          return `<div class="list-item">
            <span class="grow">${esc(e.name)} ${exists ? '' : '<span class="tag">新規</span>'}</span>
            <span class="small muted">${e.sets ?? '-'}×${esc(e.reps || '-')}${repsUnit(e.type)}${e.weight ? ` ${e.weight}kg` : ''}</span>
          </div>`;
        }).join('') || '<p class="muted small">種目なし</p>'}
      </div>`).join('')}
      <p class="small muted">現在のメニュー（${state.routines.map((r) => esc(r.name)).join('、')}）は、この内容で置き換わります。過去の記録・調整位置はそのまま残ります。</p>
      <button class="btn primary big" data-act="apply">この内容で登録する</button>`;
  }

  return `<div class="wk-head">
      <button class="btn icon ghost" data-act="back" aria-label="戻る">‹</button>
      <div class="grow title">メニューを取り込む</div>
    </div>
    <h2>1. AI にこの文章を送る</h2>
    <div class="card">
      <p class="small muted">ChatGPT や Claude など、メニューを考えてもらった会話にそのまま送ってください。スクショしかない場合は、スクショを添付してこの文章を送ればOKです。</p>
      <pre class="prompt">${esc(IMPORT_PROMPT)}</pre>
      <button class="btn block" data-act="copy">📋 文章をコピー</button>
    </div>
    <h2>2. AI の返答を貼り付ける</h2>
    <textarea data-f="text" rows="8" placeholder='{"days": [ ... ] }'>${esc(text)}</textarea>
    ${error ? `<p style="color:var(--danger)" class="small">${esc(error)}</p>` : ''}
    <div class="row" style="margin-top:8px">
      <button class="btn grow" data-act="paste">貼り付け</button>
      <button class="btn primary grow" data-act="parse">読み込む</button>
    </div>
    ${preview}`;
}

export const actions = {
  back() {
    if (history.length > 1) history.back();
    else go('#/menu');
  },
  async copy() {
    try {
      await navigator.clipboard.writeText(IMPORT_PROMPT);
      toast('コピーしました');
    } catch {
      toast('コピーできませんでした。長押しで選択してください');
    }
  },
  async paste() {
    try {
      text = await navigator.clipboard.readText();
      actions.parse();
    } catch {
      toast('貼り付けできませんでした。入力欄を長押しして「ペースト」してください');
    }
  },
  parse() {
    error = '';
    parsed = null;
    try {
      parsed = parseMenu(text);
    } catch (e) {
      error = e.message;
    }
    rerender();
  },
  apply() {
    if (!parsed) return;
    const old = state.routines;
    state.routines = parsed.map((d) => {
      const prev = old.find((r) => r.name === d.name);
      return {
        id: prev?.id || uid(), // 同名 Day の ID を引き継ぎ、「次の Day」の判定を保つ
        name: d.name,
        items: d.exercises.map((e) => {
          let ex = findExerciseByName(e.name);
          if (!ex) {
            ex = createExercise({ name: e.name, part: e.part, type: e.type in TYPES ? e.type : 'weight', rest: e.rest, note: e.note });
          } else {
            if (e.rest != null) ex.rest = e.rest;
            if (e.note && !ex.note) ex.note = e.note;
            if (e.part && !ex.part) ex.part = e.part;
          }
          return { id: uid(), exerciseId: ex.id, sets: e.sets, reps: e.reps, weight: e.weight };
        }),
      };
    });
    save();
    text = '';
    parsed = null;
    toast('メニューを登録しました');
    go('#/menu');
  },
};

export function input(el) {
  if (el.dataset.f === 'text') text = el.value;
}
