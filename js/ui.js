// 画面共通の小物（再描画・遷移・トースト）

let renderFn = () => {};
export const setRenderer = (fn) => { renderFn = fn; };
export const rerender = () => renderFn();

/** ハッシュ遷移。同じハッシュなら再描画だけ行う */
export function go(hash) {
  if (location.hash === hash) rerender();
  else location.hash = hash;
}

let toastTimer = null;
export function toast(msg, kind = '') {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, Math.max(2400, msg.length * 90));
}

// ===== 画面を点けたままにする（Screen Wake Lock） =====
let lock = null;
export async function keepAwake(on) {
  try {
    if (on && !lock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } else if (!on && lock) {
      await lock.release();
      lock = null;
    }
  } catch {
    lock = null;
  }
}
