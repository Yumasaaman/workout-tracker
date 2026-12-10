// メニューの取り込み：スクショの文字認識（無料・端末内）または AI の返答の貼り付け
import { state, save, findExerciseByName, createExercise } from '../store.js';
import { esc, uid } from '../util.js';
import { IMPORT_PROMPT, parseMenu, repsUnit, TYPES, fixExerciseName } from '../logic.js';
import { recognize } from '../ocr.js';
import { rerender, go, toast } from '../ui.js';

let text = '';
let parsed = null;
let targets = []; // 読み取った各日 → 置き換える既存メニューの id（'new' は新しく追加）
let dropOthers = false;
let error = '';
let busy = false;

function setParsed(days) {
  const known = state.exercises.map((e) => e.name);
  for (const d of days) for (const e of d.exercises) e.name = fixExerciseName(e.name, known);
  parsed = days;
  targets = days.map((d) => state.routines.find((r) => r.name === d.name)?.id || 'new');
  dropOthers = false;
}

export function render() {
  let preview = '';
  if (parsed) {
    const kept = state.routines.filter((r) => !targets.includes(r.id));
    preview = `<h2>内容を確認</h2>
      ${parsed.map((d, i) => `<div class="card">
        <div class="row between"><h3 style="margin:0">${esc(d.name)}</h3>
          <select data-f="target" data-i="${i}" style="width:auto">
            <option value="new" ${targets[i] === 'new' ? 'selected' : ''}>新しいメニューとして追加</option>
            ${state.routines.map((r) => `<option value="${r.id}" ${targets[i] === r.id ? 'selected' : ''}>「${esc(r.name)}」を置き換える</option>`).join('')}
          </select></div>
        ${d.exercises.map((e) => {
          const exists = findExerciseByName(e.name);
          return `<div class="list-item">
            <span class="grow">${esc(e.name)} ${exists ? '' : '<span class="tag">新規</span>'} ${e.part ? `<span class="small muted">${esc(e.part)}</span>` : ''}</span>
            <span class="small muted">${e.sets ?? '-'}×${esc(e.reps || '-')}${repsUnit(e.type)}${e.weight ? ` ${e.weight}kg` : ''}</span>
          </div>`;
        }).join('')}
      </div>`).join('')}
      ${kept.length ? `<label class="row small" style="margin:6px 0 10px"><input type="checkbox" data-f="drop" ${dropOthers ? 'checked' : ''} style="width:auto">
        ほかのメニュー（${kept.map((r) => esc(r.name)).join('、')}）は削除する</label>` : ''}
      <p class="small muted">過去の記録・調整位置はそのまま残ります。種目名の読み間違いは、登録後に「メニュー」画面で直せます。</p>
      <button class="btn primary big" data-act="apply">この内容で登録する</button>`;
  }

  const ocrBox = busy
    ? `<div class="card center"><div id="ocr-msg" class="small muted">準備中…</div>
        <div class="rv-bar"><div id="ocr-bar" style="width:0%"></div></div></div>`
    : `<label class="btn primary big" style="margin-top:0">📷 スクショを選んで読み取る
        <input type="file" accept="image/*" data-f="img" hidden></label>
      <p class="small muted">「種目名 8-12回×3セット」のように書かれたメニューのスクショ（AI との会話など）から、iPhone の中で文字を読み取ります。無料・画像はどこにも送られません。</p>`;

  return `<div class="wk-head">
      <button class="btn icon ghost" data-act="back" aria-label="戻る">‹</button>
      <div class="grow title">メニューを取り込む</div>
    </div>
    ${ocrBox}
    <h2>読み取った文字</h2>
    <p class="small muted" style="margin-top:-4px">間違っているところは直してから「読み込む」を押してください。文章をここに貼り付けてもOKです。</p>
    <textarea data-f="text" rows="8" placeholder="自主A&#10;スミスベンチプレス 8-12回×3セット&#10;シーテッドロー 8-12回×3セット">${esc(text)}</textarea>
    ${error ? `<p style="color:var(--danger)" class="small">${esc(error)}</p>` : ''}
    <div class="row" style="margin-top:8px">
      <button class="btn grow" data-act="paste">貼り付け</button>
      <button class="btn primary grow" data-act="parse">読み込む</button>
    </div>
    ${preview}
    <details class="card" style="margin-top:16px">
      <summary class="small">うまく読み取れないときは：AI に JSON で書き出してもらう</summary>
      <p class="small muted">ChatGPT や Claude との会話にこの文章を送り、返ってきた内容を上の欄に貼り付けてください。</p>
      <pre class="prompt">${esc(IMPORT_PROMPT)}</pre>
      <button class="btn block" data-act="copy">📋 文章をコピー</button>
    </details>`;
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
      setParsed(parseMenu(text));
    } catch (e) {
      error = e.message;
    }
    rerender();
  },
  apply() {
    if (!parsed) return;
    const items = (d) => d.exercises.map((e) => {
      let ex = findExerciseByName(e.name);
      if (!ex) {
        ex = createExercise({ name: e.name, part: e.part, type: e.type in TYPES ? e.type : 'weight', rest: e.rest, note: e.note });
      } else {
        if (e.rest != null) ex.rest = e.rest;
        if (e.note && !ex.note) ex.note = e.note;
        if (e.part && !ex.part) ex.part = e.part;
      }
      return { id: uid(), exerciseId: ex.id, sets: e.sets, reps: e.reps, weight: e.weight };
    });
    const used = new Set(targets.filter((t) => t !== 'new'));
    const next = dropOthers ? [] : state.routines.filter((r) => !used.has(r.id));
    const taken = new Set();
    parsed.forEach((d, i) => {
      // 同じメニューが2回選ばれたら、2回目は新しく追加する
      const old = !taken.has(targets[i]) && state.routines.find((r) => r.id === targets[i]);
      taken.add(targets[i]);
      // 置き換える場合は ID と名前を引き継ぎ、「次のメニュー」の判定を保つ
      const r = old
        ? { ...old, items: items(d), note: d.note || old.note || '' }
        : { id: uid(), name: d.name, note: d.note || '', items: items(d) };
      const at = state.routines.findIndex((x) => x.id === r.id);
      if (at >= 0 && !dropOthers) next.splice(Math.min(at, next.length), 0, r);
      else next.push(r);
    });
    state.routines = next;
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

export async function change(el) {
  const f = el.dataset.f;
  if (f === 'target') {
    targets[+el.dataset.i] = el.value;
    rerender();
  } else if (f === 'drop') {
    dropOthers = el.checked;
  } else if (f === 'img') {
    const file = el.files?.[0];
    if (!file) return;
    busy = true;
    error = '';
    parsed = null;
    rerender();
    try {
      text = (await recognize(file, (p, msg) => {
        const m = document.getElementById('ocr-msg'), b = document.getElementById('ocr-bar');
        if (m) m.textContent = p ? `${msg} ${Math.round(p * 100)}%` : msg;
        if (b) b.style.width = `${Math.round(p * 100)}%`;
      })).trim();
      busy = false;
      actions.parse();
    } catch (e) {
      busy = false;
      error = e.message;
      rerender();
    }
  }
}
