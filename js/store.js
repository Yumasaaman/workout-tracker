// データの保存（IndexedDB）と参照ヘルパー
import { uid, normName, todayStr } from './util.js';
import { accumulateBests, emptyBests, buildEntry, isWork } from './logic.js';
import { PLAN_AB, PLAN_MIGRATION_ID } from './plan.js';

const DB_NAME = 'workout-tracker';
const OS = 'kv';
const KEY = 'state';

/** アプリ全体のデータ。ESM のライブバインディングで常に最新が見える */
export let state = null;
let db = null;

export function defaultState() {
  return {
    version: 1,
    exercises: [],   // {id, name, part, type, rest, settings:[{k,v}], note}
    routines: [],    // {id, name, note, items:[{id, exerciseId, sets, reps, weight}]}
    workouts: [],    // {id, kind:'self'|'personal', date, routineId, routineName, note, startedAt, finishedAt, entries:[{exerciseId, target, reps, sets:[...]}]}
    bodyWeights: [], // {date, kg}
    inbody: [],      // {date, weight, smm, bfm, pbf, bmi, seg:{rightArm, leftArm, trunk, rightLeg, leftLeg}}
    activeWorkoutId: null,
    settings: { defaultRest: 90, weeklyGoal: 3 },
    lastBackupAt: null,
    migrations: [],
  };
}

/**
 * 自主トレのメニューを「自主A・自主B」に入れ替える（1回だけ実行）。
 * 過去の記録（workouts）には触れない。同じ名前の種目は既存のものを使い、履歴をつなげる。
 */
function migratePlanAB(s) {
  if (s.migrations.includes(PLAN_MIGRATION_ID)) return false;
  const find = (name) => s.exercises.find((e) => normName(e.name) === normName(name));
  s.routines = PLAN_AB.map((d) => ({
    id: uid(),
    name: d.name,
    note: d.note,
    items: d.items.map(([name, part, sets, reps, rest]) => {
      let ex = find(name);
      if (!ex) {
        ex = { id: uid(), name, part, type: 'weight', rest, settings: [], note: '' };
        s.exercises.push(ex);
      } else {
        if (ex.rest == null) ex.rest = rest;
        if (!ex.part) ex.part = part;
      }
      return { id: uid(), exerciseId: ex.id, sets, reps, weight: null };
    }),
  }));
  s.migrations.push(PLAN_MIGRATION_ID);
  return true;
}

function normalize(s) {
  const d = defaultState();
  for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
  s.settings = { ...d.settings, ...s.settings };
  if (!Array.isArray(s.migrations)) s.migrations = [];
  if (s.activeWorkoutId && !s.workouts.some((w) => w.id === s.activeWorkoutId && !w.finishedAt)) s.activeWorkoutId = null;
  return s;
}

function openDB() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(OS);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function load() {
  try {
    db = await openDB();
    const v = await new Promise((resolve, reject) => {
      const r = db.transaction(OS).objectStore(OS).get(KEY);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    state = normalize(v || defaultState());
  } catch (e) {
    console.error('IndexedDB が使えないため localStorage を使います', e);
    db = null;
    state = normalize(JSON.parse(localStorage.getItem(KEY) || 'null') || defaultState());
  }
  if (migratePlanAB(state)) flush();
  // ブラウザにデータを勝手に消さないよう依頼（対応環境のみ）
  navigator.storage?.persist?.().catch(() => {});
}

let timer = null;
export function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 250);
}

export function flush() {
  clearTimeout(timer);
  timer = null;
  if (!state) return;
  try {
    if (db) db.transaction(OS, 'readwrite').objectStore(OS).put(state, KEY);
    else localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.error(e);
    alert('保存に失敗しました: ' + e.message);
  }
}

export function replaceState(s) {
  state = normalize(s);
  migratePlanAB(state);
  flush();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flush();
});
window.addEventListener('pagehide', flush);

// ===== 参照ヘルパー =====

export const exById = (id) => state.exercises.find((e) => e.id === id);
export const routineById = (id) => state.routines.find((r) => r.id === id);
export const workoutById = (id) => state.workouts.find((w) => w.id === id);
export const restFor = (ex) => (ex?.rest ?? state.settings.defaultRest);

export const activeWorkout = () =>
  state.activeWorkoutId ? workoutById(state.activeWorkoutId) : null;

/** 終了済みワークアウトを新しい順に */
export function finished() {
  return state.workouts
    .filter((w) => w.finishedAt)
    .sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt);
}

/** 終了済みワークアウトを古い順に */
export const finishedAsc = () => finished().reverse();

/** 指定ワークアウトより前（同じワークアウトは除く）の記録か */
const isBefore = (w, ref) =>
  w.finishedAt && (!ref || (w.id !== ref.id && (w.date < ref.date || (w.date === ref.date && w.startedAt < ref.startedAt))));

/** その種目の直近の記録（ref より前） */
export function lastEntry(exId, ref = null) {
  let best = null;
  for (const w of state.workouts) {
    if (!isBefore(w, ref)) continue;
    const en = w.entries.find((e) => e.exerciseId === exId && e.sets.some((s) => s.done));
    if (!en) continue;
    if (!best || w.date > best.w.date || (w.date === best.w.date && w.startedAt > best.w.startedAt)) best = { w, en };
  }
  return best;
}

/** その種目の過去ベスト（ref より前） */
export function bestsFor(exId, ref = null) {
  const b = emptyBests();
  for (const w of state.workouts) {
    if (!isBefore(w, ref)) continue;
    for (const en of w.entries) if (en.exerciseId === exId) accumulateBests(b, en.sets);
  }
  return b;
}

export function findExerciseByName(name) {
  const n = normName(name);
  return state.exercises.find((e) => normName(e.name) === n);
}

export function createExercise(p) {
  const ex = {
    id: uid(),
    name: String(p.name).trim(),
    part: p.part || '',
    type: p.type || 'weight',
    rest: p.rest ?? null,
    settings: [],
    note: p.note || '',
  };
  state.exercises.push(ex);
  return ex;
}

export function makeEntry(ex, item = null) {
  return buildEntry(ex, item, lastEntry(ex.id)?.en.sets);
}

/** 前回やった自主トレの次のメニュー（パーソナルは数えない） */
export function nextRoutine() {
  const rs = state.routines;
  if (!rs.length) return null;
  for (const w of finished()) {
    const i = rs.findIndex((r) => r.id === w.routineId);
    if (i >= 0) return rs[(i + 1) % rs.length];
  }
  return rs[0];
}

export function startWorkout(routineId) {
  const r = routineById(routineId);
  const w = {
    id: uid(),
    kind: 'self',
    date: todayStr(),
    routineId: r?.id || null,
    routineName: r?.name || 'フリー',
    note: '',
    startedAt: Date.now(),
    finishedAt: null,
    entries: [],
  };
  if (r) {
    for (const it of r.items) {
      const ex = exById(it.exerciseId);
      if (ex) w.entries.push(makeEntry(ex, it));
    }
  }
  state.workouts.push(w);
  state.activeWorkoutId = w.id;
  save();
  return w;
}

/** InBody の記録を保存（同じ測定日は上書き）。体重は体重記録にも反映する */
export function upsertInBody(records) {
  for (const r of records) {
    state.inbody = state.inbody.filter((x) => x.date !== r.date);
    state.inbody.push(r);
    syncInBodyWeight(r);
  }
  state.inbody.sort((a, b) => a.date.localeCompare(b.date));
  save();
}

/** InBody の体重を、その日の体重記録としても入れる（手入力済みの日は上書きしない） */
export function syncInBodyWeight(r) {
  if (r.weight && !state.bodyWeights.some((b) => b.date === r.date)) {
    state.bodyWeights.push({ date: r.date, kg: r.weight });
  }
}

/** パーソナルの記録を作る。終わったあとに入力する前提なので、最初から「終了済み」 */
export function createPersonal(date) {
  const now = Date.now();
  const w = {
    id: uid(),
    kind: 'personal',
    date: date || todayStr(),
    routineId: null,
    routineName: 'パーソナル',
    note: '',
    startedAt: now,
    finishedAt: now,
    entries: [],
  };
  state.workouts.push(w);
  save();
  return w;
}

/** 種目が1つもない終了済みの記録（作っただけのパーソナルなど）を消す */
export function pruneEmpty(keepId = null) {
  const before = state.workouts.length;
  state.workouts = state.workouts.filter((w) => !w.finishedAt || w.entries.length || w.id === keepId);
  if (state.workouts.length !== before) save();
}

export function exerciseUsage(exId) {
  return state.workouts.filter((w) => w.entries.some((e) => e.exerciseId === exId)).length;
}

/**
 * 自主トレの終了時、その日の種目の変更をメニュー（自主A・自主B…）に反映する。
 * - 追加した種目 → メニューに追加
 * - 「この種目を外す」で外した種目 → メニューから削除
 * - チェックせずに終わった種目（今日はやらなかっただけ）→ メニューに残す
 * - 並び順はやった順に合わせる
 */
export function syncRoutine(w) {
  const r = w.kind !== 'personal' && w.routineId ? routineById(w.routineId) : null;
  if (!r) return null;
  const removed = new Set(w.removed || []);
  const old = r.items;
  const byEx = new Map(old.map((it) => [it.exerciseId, it]));
  const result = [];
  const seen = new Set();
  for (const en of w.entries) {
    if (seen.has(en.exerciseId) || !exById(en.exerciseId)) continue;
    seen.add(en.exerciseId);
    result.push(byEx.get(en.exerciseId) || {
      id: uid(),
      exerciseId: en.exerciseId,
      sets: en.sets.filter(isWork).length || null,
      reps: en.reps || '',
      weight: null,
    });
  }
  old.forEach((it, i) => {
    if (seen.has(it.exerciseId) || removed.has(it.exerciseId)) return;
    seen.add(it.exerciseId);
    result.splice(Math.min(i, result.length), 0, it);
  });
  const name = (it) => exById(it.exerciseId)?.name || '';
  const added = result.filter((it) => !byEx.has(it.exerciseId)).map(name);
  const dropped = old.filter((it) => !result.includes(it)).map(name);
  r.items = result;
  return { name: r.name, added, dropped };
}
