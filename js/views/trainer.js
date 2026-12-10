// トレーナーに見せる用：1週間分の「日付・種目・重量・回数・セット数」を1画面にまとめて表示
import { finished, exById } from '../store.js';
import { esc, fmtDate, fmtNum, todayStr } from '../util.js';
import { isWork } from '../logic.js';
import { periodRange, periodLabel } from '../review.js';
import { rerender, go } from '../ui.js';

let offset = null; // null = 自動（今週に記録がなければ先週）

const weekOf = (off) => {
  const p = periodRange('week', off, todayStr());
  const ws = finished()
    .filter((w) => w.date >= p.start && w.date <= p.end && w.entries.some((en) => en.sets.some(isWork)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startedAt - b.startedAt);
  return { p, ws };
};

/** 同じ内容が続くセットをまとめる → [{ wt, reps, n }] */
function groupSets(type, sets) {
  const cell = (s) => {
    switch (type) {
      case 'weight': return { wt: `${fmtNum(s.w) || 0}kg`, reps: `${s.r ?? 0}回` };
      case 'bodyweight': return { wt: s.w ? `+${fmtNum(s.w)}kg` : '自重', reps: `${s.r ?? 0}回` };
      case 'time': return { wt: '', reps: `${s.s ?? 0}秒` };
      case 'cardio': return { wt: '', reps: [s.m != null ? `${fmtNum(s.m)}分` : '', s.km != null ? `${fmtNum(s.km)}km` : ''].filter(Boolean).join(' ') || '-' };
      default: return { wt: '', reps: '' };
    }
  };
  const out = [];
  for (const s of sets.filter(isWork)) {
    const c = cell(s);
    const last = out[out.length - 1];
    if (last && last.wt === c.wt && last.reps === c.reps) last.n++;
    else out.push({ ...c, n: 1 });
  }
  return out;
}

export function render() {
  if (offset == null) offset = weekOf(0).ws.length ? 0 : -1;
  const { p, ws } = weekOf(offset);

  const rows = ws.map((w) => {
    const label = w.kind === 'personal' ? 'パーソナル' : w.routineName;
    let html = `<tr class="tr-day"><td colspan="4"><b>${fmtDate(w.date)}</b> <span class="tag">${esc(label)}</span></td></tr>`;
    for (const en of w.entries) {
      const ex = exById(en.exerciseId);
      if (!ex) continue;
      const gs = groupSets(ex.type, en.sets);
      if (!gs.length) continue;
      gs.forEach((g, i) => {
        html += `<tr class="${i === 0 ? 'tr-first' : ''}">
          ${i === 0 ? `<td rowspan="${gs.length}" class="tr-name">${esc(ex.name)}</td>` : ''}
          <td>${g.wt}</td><td>${g.reps}</td><td>${g.n}</td></tr>`;
      });
    }
    if (w.note) html += `<tr><td colspan="4" class="tr-note">📝 ${esc(w.note)}</td></tr>`;
    return html;
  }).join('');

  return `<div class="wk-head tr-head">
      <button class="btn icon ghost" data-act="back" aria-label="戻る">‹</button>
      <div class="grow"><div class="title">トレーニング記録</div><div class="small muted">${periodLabel(p)} ・ ${ws.length}回</div></div>
      <button class="btn icon sm" data-act="move" data-d="-1" aria-label="前の週">‹</button>
      <button class="btn icon sm" data-act="move" data-d="1" aria-label="次の週" ${offset >= 0 ? 'disabled' : ''}>›</button>
    </div>
    ${ws.length ? `<table class="tr-table">
      <tr><th>種目</th><th>重量</th><th>回数</th><th>セット</th></tr>
      ${rows}
    </table>` : '<p class="muted center pad">この週の記録はありません</p>'}`;
}

export const actions = {
  back() {
    if (history.length > 1) history.back();
    else go('#/history');
  },
  move(el) {
    offset = Math.min(0, (offset || 0) + +el.dataset.d);
    rerender();
  },
};
