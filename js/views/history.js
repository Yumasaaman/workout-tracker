// 履歴一覧
import { finished, exById } from '../store.js';
import { esc, fmtDate, fmtInt } from '../util.js';
import { entryVolume } from '../logic.js';

export function render() {
  const ws = finished();
  if (!ws.length) return `<h1>履歴</h1><p class="muted center pad">まだ記録がありません</p>`;

  const groups = new Map();
  for (const w of ws) {
    const k = w.date.slice(0, 7);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(w);
  }

  let html = `<h1>履歴</h1>
    <a class="btn block" href="#/trainer">👤 トレーナーに見せる（1週間分）</a>`;
  for (const [k, list] of groups) {
    const [y, m] = k.split('-');
    html += `<h2>${y}年${+m}月 <span class="small muted">${list.length}回</span></h2><div class="card">`;
    for (const w of list) {
      let vol = 0;
      const names = [];
      for (const en of w.entries) {
        const ex = exById(en.exerciseId);
        if (!ex) continue;
        vol += entryVolume(ex.type, en);
        names.push(ex.name);
      }
      html += `<a class="list-item" href="#/workout/${w.id}">
        <div class="grow">
          <div><b>${fmtDate(w.date)}</b> <span class="tag">${esc(w.routineName)}</span></div>
          <div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(names.join(' / '))}</div>
        </div>
        <div class="small muted tabnum">${vol ? fmtInt(vol) + 'kg' : ''}</div>
      </a>`;
    }
    html += '</div>';
  }
  return html;
}
