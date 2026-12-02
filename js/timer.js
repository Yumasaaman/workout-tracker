// セット間インターバルタイマー（画面下に固定表示）
import { esc, fmtSec } from './util.js';

const LS_KEY = 'rest-timer';
let endAt = 0;
let total = 0;
let label = '';
let finishedUntil = 0;
let iv = null;
let mode = '';

// ===== 音 =====
let ctx = null;

/** iOS はユーザー操作の中で AudioContext を起こす必要がある */
export function unlockAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch { /* 音が出せない環境 */ }
}

export function beep() {
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume();
  const t0 = ctx.currentTime + 0.05;
  [0, 0.28, 0.56].forEach((d, i) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = i === 2 ? 1320 : 880;
    g.gain.setValueAtTime(0.0001, t0 + d);
    g.gain.exponentialRampToValueAtTime(0.7, t0 + d + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.22);
    o.connect(g).connect(ctx.destination);
    o.start(t0 + d);
    o.stop(t0 + d + 0.25);
  });
  navigator.vibrate?.([200, 100, 200]);
}

// ===== タイマー =====
function persist() {
  if (endAt) localStorage.setItem(LS_KEY, JSON.stringify({ endAt, total, label }));
  else localStorage.removeItem(LS_KEY);
}

export function restore() {
  try {
    const v = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (v && v.endAt > Date.now()) {
      ({ endAt, total, label } = v);
      ensure();
    } else localStorage.removeItem(LS_KEY);
  } catch { /* noop */ }
}

export function start(sec, lbl = '') {
  if (!sec || sec <= 0) return;
  total = sec;
  endAt = Date.now() + sec * 1000;
  label = lbl;
  finishedUntil = 0;
  persist();
  ensure();
}

export function adjust(deltaSec) {
  if (!endAt) return;
  endAt = Math.max(Date.now() + 1000, endAt + deltaSec * 1000);
  total = Math.max(1, total + deltaSec);
  persist();
  tick();
}

export function stop() {
  endAt = 0;
  finishedUntil = 0;
  persist();
  tick();
}

export const isRunning = () => !!endAt;

function ensure() {
  if (!iv) iv = setInterval(tick, 250);
  tick();
}

function tick() {
  const el = document.getElementById('timer');
  if (!el) return;
  const now = Date.now();
  if (endAt && endAt <= now) {
    endAt = 0;
    persist();
    beep();
    finishedUntil = now + 6000;
  }

  let next = '';
  if (endAt) next = 'run';
  else if (now < finishedUntil) next = 'done';

  if (next !== mode) {
    mode = next;
    el.hidden = !mode;
    el.classList.toggle('finished', mode === 'done');
    document.body.classList.toggle('has-timer', !!mode);
    if (mode === 'run') {
      el.innerHTML = `<div class="t-inner">
        <div class="grow">
          <div class="row"><span class="t-time" id="t-time"></span><span class="t-label">休憩 · ${esc(label)}</span></div>
          <div class="t-bar"><div id="t-bar"></div></div>
        </div>
        <button data-act="timer-adj" data-d="-15">−15</button>
        <button data-act="timer-adj" data-d="15">+15</button>
        <button data-act="timer-stop">スキップ</button>
      </div>`;
    } else if (mode === 'done') {
      el.innerHTML = `<div class="t-inner">
        <div class="grow"><div class="row"><span class="t-time">GO!</span><span class="t-label">休憩終了 · 次のセットへ</span></div></div>
        <button data-act="timer-stop">閉じる</button>
      </div>`;
    } else {
      el.innerHTML = '';
      clearInterval(iv);
      iv = null;
    }
  }
  if (mode === 'run') {
    const left = (endAt - now) / 1000;
    document.getElementById('t-time').textContent = fmtSec(Math.ceil(left));
    document.getElementById('t-bar').style.width = `${Math.max(0, Math.min(100, (left / total) * 100))}%`;
  }
}

// アプリに戻ってきた時にすぐ残り時間を反映
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && (endAt || finishedUntil)) ensure();
});
