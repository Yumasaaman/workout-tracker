// トレーニング記録画面（進行中・過去の記録の両方）
import { state, save, exById, workoutById, makeEntry, lastEntry, bestsFor, restFor, syncRoutine } from '../store.js';
import { esc, num, fmtDate, fmtNum, fmtInt, fmtDuration } from '../util.js';
import { FIELDS, setText, prMarks, entryVolume, isWork, readyToIncrease } from '../logic.js';
import { rerender, go, toast, keepAwake } from '../ui.js';
import { actionSheet, pickExercise } from '../sheet.js';
import * as timer from '../timer.js';

let wid = null;
const cur = () => workoutById(wid);

export function render({ id }) {
  wid = id;
  const w = cur();
  if (!w) return `<h1>見つかりません</h1><a href="#/home">ホームへ</a>`;
  const active = !w.finishedAt;

  const head = `<div class="wk-head">
    ${active ? '' : '<button class="btn icon ghost" data-act="back" aria-label="戻る">‹</button>'}
    <div class="grow">
      <div class="title">${esc(w.routineName)}</div>
      <div class="small muted">${fmtDate(w.date, true)}${active ? ` · <span id="elapsed" data-start="${w.startedAt}"></span>` : ''}</div>
    </div>
    ${active ? '<button class="btn primary" data-act="finish">終了</button>' : ''}
  </div>`;

  const summary = active ? '' : summaryHtml(w);
  const entries = w.entries.map((en, ei) => entryHtml(w, en, ei, active)).join('');
  const empty = w.entries.length ? '' : w.kind === 'personal'
    ? '<p class="muted center pad">パーソナルでやった種目を「＋ 種目を追加」から入力してください。<br>前回の重量・回数が入るので、違うところだけ直せばOKです。</p>'
    : '<p class="muted center pad">種目がありません。下のボタンから追加してください。</p>';

  return `${head}${summary}${entries}${empty}
    <button class="btn block" data-act="addEx">＋ 種目を追加</button>
    <h2>今日のメモ</h2>
    <textarea data-f="wnote" placeholder="体調・気づいたことなど">${esc(w.note)}</textarea>
    ${active
      ? `<div class="center"><button class="link-btn danger" data-act="discard">このトレーニングを破棄</button></div>`
      : `<label class="field" style="margin-top:16px"><span>日付</span><input type="date" data-f="wdate" value="${w.date}"></label>
         <div class="center"><button class="link-btn danger" data-act="delete">この記録を削除</button></div>`}`;
}

function summaryHtml(w) {
  let vol = 0, sets = 0, prs = 0;
  for (const en of w.entries) {
    const ex = exById(en.exerciseId);
    if (!ex) continue;
    vol += entryVolume(ex.type, en);
    sets += en.sets.filter(isWork).length;
    prs += prMarks(ex.type, en.sets, bestsFor(ex.id, w)).filter(Boolean).length;
  }
  return `<div class="card summary">
    ${w.kind === 'personal'
      ? `<div><div class="k">種目数</div><div class="v">${w.entries.length}</div></div>`
      : `<div><div class="k">時間</div><div class="v">${fmtDuration(w.finishedAt - w.startedAt)}</div></div>`}
    <div><div class="k">総ボリューム</div><div class="v">${fmtInt(vol)}<span class="small muted"> kg</span></div></div>
    <div><div class="k">セット数</div><div class="v">${sets}</div></div>
    <div><div class="k">自己ベスト</div><div class="v">${prs ? `🏆 ${prs}` : '-'}</div></div>
  </div>`;
}

function entryHtml(w, en, ei, active) {
  const ex = exById(en.exerciseId);
  if (!ex) return '';
  const fields = FIELDS[ex.type];
  const last = lastEntry(ex.id, w);
  const marks = prMarks(ex.type, en.sets, bestsFor(ex.id, w));

  const settings = `<div class="settings-line">
    ${ex.settings.filter((s) => s.k || s.v).map((s) => `<span class="chip"><b>${esc(s.k)}</b>${esc(s.v)}</span>`).join('')}
    <a class="add-setting" href="#/exercise/${ex.id}">${ex.settings.some((s) => s.k || s.v) ? '編集' : '＋ 調整位置'}</a>
  </div>`;

  const prev = last
    ? `<div class="prev">前回 ${fmtDate(last.w.date)}：${last.en.sets.filter(isWork).map((s) => setText(ex.type, s)).join(', ') || '-'}</div>`
    : '';
  const upper = last && active ? readyToIncrease(ex.type, en.reps, last.en.sets) : null;
  const upHint = upper
    ? `<div class="prev" style="color:var(--accent)">⬆ 前回は全セットで上限の${upper}回に到達。今回は少し重くしてみましょう</div>`
    : '';

  let n = 0;
  const rows = en.sets.map((s, si) => {
    const no = s.wu ? 'W' : ++n;
    const inputs = fields.map((f) =>
      `<input inputmode="decimal" autocomplete="off" data-f="set" data-ei="${ei}" data-si="${si}" data-k="${f.k}" value="${s[f.k] ?? ''}" aria-label="${f.label}">`).join('');
    return `<div class="set-row ${s.done ? 'done' : ''} ${s.wu ? 'wu' : ''}">
      <button class="set-no" data-act="toggleWu" data-ei="${ei}" data-si="${si}" aria-label="ウォームアップ切替">${no}</button>
      ${inputs}
      <button class="check" data-act="toggleDone" data-ei="${ei}" data-si="${si}" aria-label="完了">✓</button>
      ${marks[si] ? `<div class="set-pr"><span class="badge-pr">🏆 ${marks[si]}</span></div>` : ''}
    </div>`;
  }).join('');

  return `<section class="card" data-ex="${ex.id}">
    <div class="entry-head">
      <a class="ex-name grow" href="#/exercise/${ex.id}">${esc(ex.name)}</a>
      ${ex.part ? `<span class="tag">${esc(ex.part)}</span>` : ''}
      <button class="btn icon ghost sm" data-act="entryMenu" data-ei="${ei}" aria-label="メニュー">⋯</button>
    </div>
    ${en.target ? `<div class="small muted">目標 ${esc(en.target)}</div>` : ''}
    ${settings}
    ${ex.note ? `<div class="ex-note">📝 ${esc(ex.note)}</div>` : ''}
    ${prev}${upHint}
    <div class="sets ${fields.length === 1 ? 'one' : ''}">
      <div class="set-head"><span>セット</span>${fields.map((f) => `<span>${f.label}</span>`).join('')}<span></span></div>
      ${rows}
    </div>
    <div class="set-actions">
      <button class="btn sm" data-act="delSet" data-ei="${ei}">− セット</button>
      <button class="btn sm" data-act="addSet" data-ei="${ei}">＋ セット</button>
    </div>
  </section>`;
}

export function mounted() {
  keepAwake(!!state.activeWorkoutId);
}

/**
 * チェックを入れた順に種目を上から並べる（チェック済みの種目 → まだの種目）。
 * 並べ替えで画面が飛ばないよう、さわった種目が同じ位置に見えるようにスクロールを合わせる。
 */
function reorderByDone(w, en, el) {
  if (en.sets.some((x) => x.done)) en.doneAt ??= Date.now();
  else delete en.doneAt;
  const before = w.entries.map((e) => e.exerciseId).join();
  const done = w.entries.filter((e) => e.doneAt != null).sort((a, b) => a.doneAt - b.doneAt);
  w.entries = [...done, ...w.entries.filter((e) => e.doneAt == null)];
  if (w.entries.map((e) => e.exerciseId).join() === before) return;
  const top = el.closest('section')?.getBoundingClientRect().top;
  requestAnimationFrame(() => {
    const sec = document.querySelector(`section[data-ex="${en.exerciseId}"]`);
    if (sec && top != null) window.scrollBy(0, sec.getBoundingClientRect().top - top);
  });
}

const setOf = (el) => cur().entries[+el.dataset.ei].sets[+el.dataset.si];

export const actions = {
  back() {
    if (history.length > 1) history.back();
    else go('#/history');
  },

  toggleDone(el) {
    const w = cur();
    const en = w.entries[+el.dataset.ei];
    const si = +el.dataset.si;
    const s = en.sets[si];
    const ex = exById(en.exerciseId);
    s.done = !s.done;
    if (!w.finishedAt) reorderByDone(w, en, el);
    save();
    if (s.done) {
      const mark = prMarks(ex.type, en.sets, bestsFor(ex.id, w))[si];
      if (mark) toast(`🏆 ${ex.name} ${mark}！`, 'gold');
      if (!w.finishedAt) timer.start(restFor(ex), ex.name);
    }
    rerender();
  },

  toggleWu(el) {
    const s = setOf(el);
    s.wu = !s.wu;
    save();
    rerender();
  },

  addSet(el) {
    const w = cur();
    const en = w.entries[+el.dataset.ei];
    const last = en.sets[en.sets.length - 1];
    // 終わったあとに入力している記録（パーソナル・過去の記録）は最初から完了扱い
    const done = !!w.finishedAt;
    en.sets.push(last ? { ...last, wu: false, done } : { w: null, r: null, s: null, m: null, km: null, wu: false, done });
    save();
    rerender();
  },

  delSet(el) {
    const en = cur().entries[+el.dataset.ei];
    if (!en.sets.length) return;
    en.sets.pop();
    save();
    rerender();
  },

  entryMenu(el) {
    const w = cur();
    const ei = +el.dataset.ei;
    const ex = exById(w.entries[ei].exerciseId);
    const move = (d) => {
      const j = ei + d;
      if (j < 0 || j >= w.entries.length) return;
      [w.entries[ei], w.entries[j]] = [w.entries[j], w.entries[ei]];
      save();
      rerender();
    };
    actionSheet(ex.name, [
      { label: '調整位置・メモ・休憩時間を編集', fn: () => go(`#/exercise/${ex.id}`) },
      { label: '上へ移動', fn: () => move(-1) },
      { label: '下へ移動', fn: () => move(1) },
      { label: 'この種目を外す', danger: true, fn: () => {
        const fromMenu = !w.finishedAt && w.routineId;
        if (!confirm(`「${ex.name}」を今回の記録から外しますか？${fromMenu ? `\n（次回の「${w.routineName}」からも外れます）` : ''}`)) return;
        w.entries.splice(ei, 1);
        if (fromMenu && !w.entries.some((e) => e.exerciseId === ex.id)) (w.removed ||= []).push(ex.id);
        save();
        rerender();
      } },
    ]);
  },

  addEx() {
    pickExercise((ex) => {
      const w = cur();
      const en = makeEntry(ex);
      if (w.finishedAt) for (const s of en.sets) s.done = true;
      if (w.removed) w.removed = w.removed.filter((id) => id !== ex.id);
      w.entries.push(en);
      save();
      rerender();
      requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight));
    });
  },

  finish() {
    const w = cur();
    const undone = w.entries.reduce((a, en) => a + en.sets.filter((s) => !s.done).length, 0);
    const msg = undone
      ? `チェックしていないセットが ${undone} 件あります。\nそれらは記録から除いて終了しますか？`
      : 'トレーニングを終了しますか？';
    if (!confirm(msg)) return;
    for (const en of w.entries) en.sets = en.sets.filter((s) => s.done);
    w.entries = w.entries.filter((en) => en.sets.length);
    timer.stop();
    state.activeWorkoutId = null;
    keepAwake(false);
    if (!w.entries.length) {
      state.workouts = state.workouts.filter((x) => x.id !== w.id);
      save();
      toast('記録がなかったので保存しませんでした');
      go('#/home');
      return;
    }
    w.finishedAt = Date.now();
    const sync = syncRoutine(w);
    delete w.removed;
    save();
    const changes = sync ? [...sync.added.map((n) => '＋' + n), ...sync.dropped.map((n) => '−' + n)] : [];
    toast(changes.length ? `お疲れさまでした！ 次回の「${sync.name}」に反映：${changes.join(' ')}` : 'お疲れさまでした！💪');
    rerender();
    window.scrollTo(0, 0);
  },

  discard() {
    if (!confirm('このトレーニングを破棄しますか？（記録は消えます）')) return;
    state.workouts = state.workouts.filter((x) => x.id !== wid);
    state.activeWorkoutId = null;
    timer.stop();
    keepAwake(false);
    save();
    go('#/home');
  },

  delete() {
    if (!confirm('この記録を削除しますか？元に戻せません。')) return;
    state.workouts = state.workouts.filter((x) => x.id !== wid);
    save();
    go('#/history');
  },
};

export function input(el) {
  const w = cur();
  const f = el.dataset.f;
  if (f === 'set') {
    setOf(el)[el.dataset.k] = num(el.value);
    save();
  } else if (f === 'wnote') {
    w.note = el.value;
    save();
  }
}

export function change(el) {
  if (el.dataset.f === 'wdate' && el.value) {
    cur().date = el.value;
    save();
    rerender();
  }
}
