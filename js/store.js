// データの保存（IndexedDB）と参照ヘルパー
import { uid, normName, todayStr } from './util.js';
import { accumulateBests, emptyBests, buildEntry } from './logic.js';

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
    routines: ['Day1', 'Day2', 'Day3'].map((name) => ({ id: uid(), name, items: [] })),
                     // items: {id, exerciseId, sets, reps, weight}
    workouts: [],    // {id, date, routineId, routineName, note, startedAt, finishedAt, entries:[{exerciseId, target, sets:[...]}]}
    bodyWeights: [], // {date, kg}
    activeWorkoutId: null,
    settings: { defaultRest: 90 },
    lastBackupAt: null,
  };
}

function normalize(s) {
  const d = defaultState();
  for (const k of Object.keys(d)) if (s[k] === undefined) s[k] = d[k];
  s.settings = { ...d.settings, ...s.settings };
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

/** 前回やった Day の次の Day */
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

export function exerciseUsage(exId) {
  return state.workouts.filter((w) => w.entries.some((e) => e.exerciseId === exId)).length;
}
