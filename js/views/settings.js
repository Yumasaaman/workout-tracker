// 設定・バックアップ
import { state, save, replaceState, defaultState, finished } from '../store.js';
import { num, todayStr } from '../util.js';
import { rerender, toast } from '../ui.js';
import { beep, unlockAudio } from '../timer.js';

export function render() {
  const last = state.lastBackupAt ? new Date(state.lastBackupAt).toLocaleString('ja-JP') : 'まだしていません';
  return `<h1>設定</h1>
    <h2>インターバル</h2>
    <div class="card">
      <label class="field"><span>標準の休憩時間（秒）・種目ごとの設定が優先されます</span>
        <input inputmode="numeric" data-f="rest" value="${state.settings.defaultRest}"></label>
      <label class="field"><span>週の目標回数（振り返りで使います）</span>
        <input inputmode="numeric" data-f="goal" value="${state.settings.weeklyGoal || 3}"></label>
      <button class="btn block" data-act="testSound">🔔 終了音を試す</button>
      <p class="small muted">iPhone の消音モード（横のスイッチ）がオンだと音が鳴らないことがあります。トレーニング中は画面が消えないようにしています。</p>
    </div>

    <h2>バックアップ</h2>
    <div class="card">
      <p class="small muted">データはこの端末の中にだけ保存されています。機種変更やもしもの時のために、ときどき書き出して iCloud Drive などに保存してください。</p>
      <p class="small">最終バックアップ：${last}</p>
      <button class="btn primary block" data-act="export">書き出す（保存・共有）</button>
      <label class="btn block" style="margin-top:8px">バックアップから復元
        <input type="file" accept="application/json,.json" data-f="restore" hidden></label>
    </div>

    <h2>データ</h2>
    <div class="card small">
      <div class="row between"><span class="muted">記録</span><span>${finished().length} 回</span></div>
      <div class="row between"><span class="muted">種目</span><span>${state.exercises.length} 種目</span></div>
      <div class="row between"><span class="muted">体重</span><span>${state.bodyWeights.length} 件</span></div>
      <div class="row between"><span class="muted">InBody</span><span>${state.inbody.length} 件</span></div>
    </div>
    <div class="center"><button class="link-btn danger" data-act="wipe">すべてのデータを削除</button></div>
    <p class="center small muted">ホーム画面に追加すると、アプリのように使えてオフラインでも動きます（Safari の共有ボタン →「ホーム画面に追加」）。</p>`;
}

export const actions = {
  testSound() {
    unlockAudio();
    setTimeout(beep, 50);
  },
  async export() {
    const json = JSON.stringify({ app: 'workout-tracker', exportedAt: new Date().toISOString(), state });
    const name = `workout-backup-${todayStr()}.json`;
    const file = new File([json], name, { type: 'application/json' });
    let ok = false;
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        ok = true;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    if (!ok) {
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
    state.lastBackupAt = Date.now();
    save();
    toast('書き出しました');
    rerender();
  },
  wipe() {
    if (!confirm('すべてのデータ（記録・メニュー・種目・体重）を削除します。元に戻せません。よろしいですか？')) return;
    if (!confirm('本当に削除しますか？')) return;
    replaceState(defaultState());
    toast('削除しました');
    rerender();
  },
};

export async function change(el) {
  if (el.dataset.f === 'rest') {
    const v = num(el.value);
    if (v && v > 0) state.settings.defaultRest = Math.round(v);
    save();
    rerender();
  } else if (el.dataset.f === 'goal') {
    const v = num(el.value);
    if (v && v >= 1 && v <= 14) state.settings.weeklyGoal = Math.round(v);
    save();
    rerender();
  } else if (el.dataset.f === 'restore') {
    const f = el.files?.[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const s = data.state || data;
      if (!Array.isArray(s.exercises) || !Array.isArray(s.workouts) || !Array.isArray(s.routines)) throw new Error('形式が違います');
      if (!confirm(`このバックアップで現在のデータを上書きします（記録 ${s.workouts.length} 件）。よろしいですか？`)) return;
      replaceState(s);
      toast('復元しました');
      rerender();
    } catch (e) {
      alert('読み込めませんでした: ' + e.message);
    } finally {
      el.value = '';
    }
  }
}
