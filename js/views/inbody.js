// InBody の記録：取り込み（スクショ→AI→貼り付け）・手入力・編集
import { state, save, upsertInBody, syncInBodyWeight } from '../store.js';
import { esc, num, fmtDate, fmtNum, todayStr } from '../util.js';
import { INBODY_FIELDS, INBODY_SEGS, INBODY_PROMPT, parseInBody } from '../logic.js';
import { rerender, go, toast } from '../ui.js';

let text = '';
let parsed = null;
let error = '';
let editing = null; // 編集中の測定日
let showImport = false;

const val = (r, k) => (k.startsWith('seg.') ? r.seg?.[k.slice(4)] : r[k]);
const summary = (r) => INBODY_FIELDS.filter((f) => r[f.k] != null)
  .map((f) => `${f.label} ${fmtNum(r[f.k], 1)}${f.unit}`).join(' ・ ');

function editForm(r) {
  const input = (k, label, unit) => `<label><span>${label}${unit ? `（${unit}）` : ''}</span>
    <input inputmode="decimal" data-f="ib" data-k="${k}" value="${val(r, k) ?? ''}"></label>`;
  return `<label class="field" style="margin-top:8px"><span>測定日</span>
      <input type="date" data-f="ibdate" value="${r.date}" max="${todayStr()}"></label>
    <div class="ib-form">
      ${INBODY_FIELDS.map((f) => input(f.k, f.label, f.unit)).join('')}
    </div>
    <div class="small muted" style="margin-top:8px">部位別筋肉量（kg）</div>
    <div class="ib-form">
      ${INBODY_SEGS.map((s) => input('seg.' + s.k, s.label, '')).join('')}
    </div>
    <div class="row" style="margin-top:10px">
      <button class="btn sm danger" data-act="del">削除</button>
      <span class="grow"></span>
      <button class="btn sm primary" data-act="close">完了</button>
    </div>`;
}

export function render() {
  const list = [...state.inbody].sort((a, b) => b.date.localeCompare(a.date));

  let preview = '';
  if (parsed) {
    preview = `<h3 style="margin-top:14px">${parsed.length}件を読み取りました</h3>
      ${parsed.map((r) => `<div class="list-item"><div class="grow"><b>${fmtDate(r.date, true)}</b>
        ${state.inbody.some((x) => x.date === r.date) ? '<span class="tag">上書き</span>' : ''}
        <div class="small muted">${esc(summary(r)) || '数値なし'}</div></div></div>`).join('')}
      <button class="btn primary block" data-act="apply">この内容で保存する</button>`;
  }

  const importBox = showImport ? `<div class="card">
      <h3>1. スクショと一緒に、この文章を AI に送る</h3>
      <p class="small muted">InBody アプリの結果画面（体成分・部位別筋肉量が写っている画面）をスクショして、ChatGPT や Claude に添付してください。</p>
      <pre class="prompt">${esc(INBODY_PROMPT)}</pre>
      <button class="btn block" data-act="copy">📋 文章をコピー</button>
      <h3 style="margin-top:16px">2. AI の返答を貼り付ける</h3>
      <textarea data-f="text" rows="6" placeholder='{"inbody": [ ... ] }'>${esc(text)}</textarea>
      ${error ? `<p style="color:var(--danger)" class="small">${esc(error)}</p>` : ''}
      <div class="row" style="margin-top:8px">
        <button class="btn grow" data-act="paste">貼り付け</button>
        <button class="btn primary grow" data-act="parse">読み込む</button>
      </div>
      ${preview}
    </div>`
    : `<div class="row">
        <button class="btn primary grow" data-act="openImport">📷 スクショから取り込む</button>
        <button class="btn" data-act="manual">✏️ 手入力</button>
      </div>`;

  const items = list.map((r) => r.date === editing
    ? `<div class="card accent"><div class="row between"><b>${fmtDate(r.date, true)}</b></div>${editForm(r)}</div>`
    : `<button class="card link block-btn" data-act="edit" data-date="${r.date}">
        <div class="row between"><b>${fmtDate(r.date, true)}</b><span class="small muted">編集 ›</span></div>
        <div class="small muted">${esc(summary(r)) || '数値なし'}</div>
      </button>`).join('');

  return `<div class="wk-head">
      <button class="btn icon ghost" data-act="back" aria-label="戻る">‹</button>
      <div class="grow title">InBody の記録</div>
    </div>
    ${importBox}
    <h2>記録 <span class="small muted">${list.length}件</span></h2>
    ${items || '<p class="muted small">まだ記録がありません</p>'}`;
}

export const actions = {
  back() {
    if (history.length > 1) history.back();
    else go('#/stats');
  },
  openImport() {
    showImport = true;
    rerender();
  },
  manual() {
    const date = todayStr();
    if (!state.inbody.some((r) => r.date === date)) upsertInBody([{ date, seg: {} }]);
    editing = date;
    rerender();
  },
  edit(el) {
    editing = el.dataset.date;
    rerender();
  },
  close() {
    const r = state.inbody.find((x) => x.date === editing);
    if (r) syncInBodyWeight(r);
    editing = null;
    save();
    rerender();
  },
  del() {
    if (!confirm(`${fmtDate(editing, true)} の InBody 記録を削除しますか？`)) return;
    state.inbody = state.inbody.filter((x) => x.date !== editing);
    editing = null;
    save();
    rerender();
  },
  async copy() {
    try {
      await navigator.clipboard.writeText(INBODY_PROMPT);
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
      parsed = parseInBody(text);
    } catch (e) {
      error = e.message;
    }
    rerender();
  },
  apply() {
    if (!parsed) return;
    upsertInBody(parsed);
    toast(`${parsed.length}件を保存しました`);
    text = '';
    parsed = null;
    showImport = false;
    rerender();
  },
};

export function change(el) {
  if (el.dataset.f !== 'ibdate' || !el.value || el.value === editing) return;
  if (state.inbody.some((x) => x.date === el.value)) {
    toast('その日の記録はすでにあります');
    el.value = editing;
    return;
  }
  const r = state.inbody.find((x) => x.date === editing);
  r.date = el.value;
  editing = el.value;
  state.inbody.sort((a, b) => a.date.localeCompare(b.date));
  save();
  rerender();
}

export function input(el) {
  const f = el.dataset.f;
  if (f === 'text') {
    text = el.value;
  } else if (f === 'ib') {
    const r = state.inbody.find((x) => x.date === editing);
    if (!r) return;
    const k = el.dataset.k;
    if (k.startsWith('seg.')) (r.seg ||= {})[k.slice(4)] = num(el.value);
    else r[k] = num(el.value);
    save();
  }
}
