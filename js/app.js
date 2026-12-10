// エントリポイント：ルーティングとイベントの振り分け
import { state, load, pruneEmpty } from './store.js';
import { setRenderer, keepAwake } from './ui.js';
import { fmtSec } from './util.js';
import * as timer from './timer.js';
import * as home from './views/home.js';
import * as workout from './views/workout.js';
import * as history from './views/history.js';
import * as stats from './views/stats.js';
import * as menu from './views/menu.js';
import * as exercise from './views/exercise.js';
import * as importer from './views/import.js';
import * as settings from './views/settings.js';
import * as inbody from './views/inbody.js';
import * as review from './views/review.js';
import * as trainer from './views/trainer.js';
import * as body from './views/body.js';

const routes = { home, workout, history, stats, menu, exercise, import: importer, settings, inbody, review, trainer, body };
// 下のタブのどれを点灯させるか
const navOf = { workout: 'home', exercise: 'menu', import: 'menu', inbody: 'stats', review: 'stats', trainer: 'history', body: 'stats' };

let view = home;

function parseHash() {
  const [name, id] = location.hash.replace(/^#\/?/, '').split('/');
  return { name: routes[name] ? name : 'home', id: id ? decodeURIComponent(id) : null };
}

function render() {
  const { name, id } = parseHash();
  view = routes[name];
  // 種目を入れずに離れたパーソナル記録などは消す
  pruneEmpty(name === 'workout' ? id : null);
  const main = document.getElementById('main');
  main.innerHTML = view.render({ id });
  const tab = navOf[name] || name;
  for (const a of document.querySelectorAll('#nav a')) {
    a.classList.toggle('on', a.dataset.nav === tab);
  }
  // トレーナー用の画面は下のタブを隠して1画面に収める
  document.body.classList.toggle('no-nav', name === 'trainer');
  view.mounted?.({ id });
  keepAwake(!!state.activeWorkoutId);
  updateElapsed();
}

const globalActions = {
  'timer-adj': (el) => timer.adjust(+el.dataset.d),
  'timer-stop': () => timer.stop(),
  tip: (el) => {
    const tip = el.closest('.chart')?.querySelector('.chart-tip');
    if (tip) {
      tip.textContent = el.dataset.tip;
      tip.classList.remove('muted');
    }
  },
};

function updateElapsed() {
  const el = document.getElementById('elapsed');
  if (el) el.textContent = fmtSec((Date.now() - +el.dataset.start) / 1000);
}

async function main() {
  await load();
  setRenderer(render);

  document.addEventListener('click', (e) => {
    timer.unlockAudio();
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const fn = view.actions?.[el.dataset.act] || globalActions[el.dataset.act];
    if (fn) {
      e.preventDefault();
      fn(el, e);
    }
  });
  document.addEventListener('input', (e) => {
    const el = e.target.closest('[data-f]');
    if (el) view.input?.(el, e);
  });
  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-f]');
    if (el) view.change?.(el, e);
  });
  // 入力欄をタップしたら中身を全選択（数字の打ち直しを楽に）
  document.addEventListener('focusin', (e) => {
    if (e.target.matches?.('.set-row input')) setTimeout(() => e.target.select(), 0);
  });
  window.addEventListener('hashchange', () => {
    render();
    window.scrollTo(0, 0);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') keepAwake(!!state.activeWorkoutId);
  });
  setInterval(updateElapsed, 1000);

  timer.restore();
  render();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW 登録失敗', e));
  }
}

main().catch((e) => {
  console.error(e);
  document.getElementById('main').innerHTML = `<p style="color:#f87171">起動に失敗しました: ${String(e.message || e)}</p>`;
});
