// 週・月の振り返り（総評）を作る純粋なロジック（保存データや DOM に依存しない）
import { e1rm, fmtNum, fmtInt, parseDate, todayStr } from './util.js';
import { isWork, setText, entryVolume, emptyBests, accumulateBests, prMarks, readyToIncrease, INBODY_FIELDS, INBODY_SEGS } from './logic.js';

export const MAJOR_PARTS = ['胸', '背中', '脚', '肩', '腕'];
const PART_ORDER = ['胸', '背中', '脚', '肩', '腕', '腹', '全身', '有酸素', 'その他'];
/** 1部位あたりの週セット数がこれ未満なら「少なめ」 */
const LOW_SETS = 4;

const addDays = (s, n) => {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return todayStr(d);
};
const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);
const md = (s) => {
  const d = parseDate(s);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};
const pct = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
const joinNames = (xs, max = 3) => xs.slice(0, max).join('・') + (xs.length > max ? ` ほか${xs.length - max}種目` : '');

/** 期間。offset 0 = 今週（今月）、-1 = 先週（先月）… 週は月曜始まり */
export function periodRange(kind, offset, today) {
  if (kind === 'week') {
    const d = parseDate(today);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + offset * 7);
    const start = todayStr(d);
    return { kind, start, end: addDays(start, 6) };
  }
  const t = parseDate(today);
  const s = new Date(t.getFullYear(), t.getMonth() + offset, 1);
  const e = new Date(s.getFullYear(), s.getMonth() + 1, 0);
  return { kind, start: todayStr(s), end: todayStr(e) };
}

export function periodLabel(p) {
  if (p.kind === 'week') return `${md(p.start)}〜${md(p.end)}`;
  const d = parseDate(p.start);
  return `${d.getFullYear()}年${d.getMonth() + 1}月`;
}

/** 種目タイプごとの「その日のベスト」。score は比較用、text は表示用 */
function topOf(type, sets) {
  const work = sets.filter(isWork);
  if (!work.length) return null;
  let best = null;
  for (const s of work) {
    let score;
    switch (type) {
      case 'weight': score = e1rm(s.w || 0, s.r || 0); break;
      case 'bodyweight': score = (s.w || 0) * 1000 + (s.r || 0); break;
      case 'time': score = s.s || 0; break;
      case 'cardio': score = s.km || s.m || 0; break;
      default: score = 0;
    }
    if (!best || score > best.score) best = { score, text: setText(type, s) };
  }
  return best;
}

function tally(ws, exMap) {
  const parts = new Map();
  let sets = 0, volume = 0, self = 0, personal = 0;
  for (const w of ws) {
    if (w.kind === 'personal') personal++;
    else self++;
    for (const en of w.entries) {
      const ex = exMap.get(en.exerciseId);
      if (!ex) continue;
      const n = en.sets.filter(isWork).length;
      if (!n) continue;
      const v = entryVolume(ex.type, en);
      const part = PART_ORDER.includes(ex.part) ? ex.part : 'その他';
      const p = parts.get(part) || { sets: 0, volume: 0 };
      p.sets += n;
      p.volume += v;
      parts.set(part, p);
      sets += n;
      volume += v;
    }
  }
  return { sessions: ws.length, self, personal, sets, volume, parts };
}

/** 種目ごとに期間内のベストをまとめる */
function perExercise(ws, exMap) {
  const m = new Map();
  for (const w of ws) {
    for (const en of w.entries) {
      const ex = exMap.get(en.exerciseId);
      if (!ex) continue;
      const top = topOf(ex.type, en.sets);
      if (!top) continue;
      const x = m.get(ex.id) || { ex, sessions: 0, sets: 0, best: null, last: null, lastDate: '' };
      x.sessions++;
      x.sets += en.sets.filter(isWork).length;
      if (!x.best || top.score > x.best.score) x.best = top;
      if (w.date >= x.lastDate) { x.last = en; x.lastDate = w.date; }
      m.set(ex.id, x);
    }
  }
  return m;
}

/**
 * 振り返りを作る。
 * data: { workouts, exercises, routines, inbody }、opts: { kind: 'week'|'month', offset, today, weeklyGoal }
 */
export function buildReview(data, { kind = 'week', offset = 0, today = todayStr(), weeklyGoal = 3 } = {}) {
  const p = periodRange(kind, offset, today);
  const prevP = periodRange(kind, offset - 1, today);
  const unit = kind === 'week' ? '週' : '月';
  const exMap = new Map(data.exercises.map((e) => [e.id, e]));
  const fin = data.workouts
    .filter((w) => w.finishedAt && w.entries.some((en) => en.sets.some(isWork)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startedAt - b.startedAt);
  const inRange = (r) => (w) => w.date >= r.start && w.date <= r.end;
  const cur = fin.filter(inRange(p));
  const prev = fin.filter(inRange(prevP));

  const ongoing = today >= p.start && today <= p.end;
  const future = today < p.start;
  const totalDays = daysBetween(p.start, p.end) + 1;
  const elapsed = future ? 0 : ongoing ? daysBetween(p.start, today) + 1 : totalDays;
  // 週は実際のセット数、月は週平均（月初の数日で極端な値にならないよう最低1週間で割る）
  const weeks = kind === 'week' ? 1 : Math.max(elapsed, 7) / 7;

  const t = tally(cur, exMap);
  const tp = tally(prev, exMap);

  // --- 種目ごとの比較（前の期間のベスト。なければそれより前の直近の記録） ---
  const exCur = perExercise(cur, exMap);
  const exPrev = perExercise(prev, exMap);
  const before = fin.filter((w) => w.date < p.start);
  for (const x of exCur.values()) {
    let base = exPrev.get(x.ex.id)?.best || null;
    if (!base) {
      for (let i = before.length - 1; i >= 0 && !base; i--) {
        const en = before[i].entries.find((e) => e.exerciseId === x.ex.id);
        if (en) base = topOf(x.ex.type, en.sets);
      }
    }
    x.base = base;
    x.delta = base ? x.best.score - base.score : null;
    x.deltaPct = base && base.score > 0 ? (x.best.score - base.score) / base.score : null;
  }

  // --- 自己ベスト（期間内のワークアウトごとに、それ以前のベストと比べる） ---
  const bests = new Map();
  const prMap = new Map();
  for (const w of fin) {
    if (w.date > p.end) break;
    for (const en of w.entries) {
      const ex = exMap.get(en.exerciseId);
      if (!ex) continue;
      const b = bests.get(ex.id) || emptyBests();
      if (w.date >= p.start) {
        prMarks(ex.type, en.sets, b).forEach((label, i) => {
          if (label) prMap.set(ex.id, { id: ex.id, name: ex.name, label, text: setText(ex.type, en.sets[i]), date: w.date });
        });
      }
      bests.set(ex.id, accumulateBests(b, en.sets));
    }
  }
  const prs = [...prMap.values()];

  // --- 部位別 ---
  const shownParts = PART_ORDER.filter((pt) => t.parts.has(pt) || tp.parts.has(pt) || MAJOR_PARTS.includes(pt));
  const parts = shownParts.map((pt) => {
    const c = t.parts.get(pt) || { sets: 0, volume: 0 };
    const pr = tp.parts.get(pt) || { sets: 0, volume: 0 };
    const exs = [...exCur.values()].filter((x) => (PART_ORDER.includes(x.ex.part) ? x.ex.part : 'その他') === pt)
      .sort((a, b) => b.sets - a.sets);
    return { part: pt, sets: c.sets, volume: c.volume, prevSets: pr.sets, prevVolume: pr.volume, perWeek: c.sets / weeks, exercises: exs };
  });

  // --- InBody：期間内の最新と、それより前の最新を比べる ---
  const ib = [...(data.inbody || [])].sort((a, b) => a.date.localeCompare(b.date));
  const ibIn = ib.filter((r) => r.date >= p.start && r.date <= p.end);
  const ibCur = ibIn[ibIn.length - 1] || null;
  const ibBase = ibCur ? ib.filter((r) => r.date < p.start).pop() || (ibIn.length > 1 ? ibIn[0] : null) : null;
  const ibDiff = (k) => (ibCur?.[k] != null && ibBase?.[k] != null ? Math.round((ibCur[k] - ibBase[k]) * 10) / 10 : null);

  const good = [];
  const improve = [];

  // ===== 良かった点 =====
  const goalN = Math.round(weeklyGoal * (kind === 'week' ? 1 : totalDays / 7));
  if (t.sessions) {
    if (kind === 'week' && t.sessions >= weeklyGoal) good.push(`週${weeklyGoal}回の目標を達成しました（${t.sessions}回）`);
    if (kind === 'month' && !ongoing && t.sessions / weeks >= weeklyGoal - 0.25) good.push(`週平均${fmtNum(t.sessions / weeks, 1)}回のペースで続けられました（計${t.sessions}回）`);
    if (kind === 'month' && ongoing && t.sessions / weeks >= weeklyGoal - 0.25) good.push(`今月は週平均${fmtNum(t.sessions / weeks, 1)}回の良いペースです`);
  }
  if (prs.length) good.push(`自己ベストを${prs.length}種目で更新：${joinNames(prs.map((x) => x.name))}`);
  const grown = [...exCur.values()].filter((x) => x.deltaPct != null && x.deltaPct > 0.001 && !prMap.has(x.ex.id))
    .sort((a, b) => b.deltaPct - a.deltaPct);
  if (grown.length) good.push(`前の${unit}より伸びた種目：${joinNames(grown.map((x) => x.ex.name))}`);
  const vp = pct(t.volume, tp.volume);
  if (!ongoing && vp != null && vp >= 5) good.push(`総ボリュームが前の${unit}より +${vp}%（${fmtInt(tp.volume)} → ${fmtInt(t.volume)}kg）`);
  const missing = MAJOR_PARTS.filter((pt) => !(t.parts.get(pt)?.sets));
  if (t.sessions && !missing.length) good.push('主要5部位（胸・背中・脚・肩・腕）をすべて鍛えられています');
  if (ibCur && ibBase) {
    const smm = ibDiff('smm'), bfm = ibDiff('bfm');
    if (smm > 0) good.push(`骨格筋量が +${fmtNum(smm, 1)}kg 増えました（InBody ${md(ibBase.date)} → ${md(ibCur.date)}）`);
    if (bfm < 0) good.push(`体脂肪量が ${fmtNum(-bfm, 1)}kg 減りました（InBody ${md(ibBase.date)} → ${md(ibCur.date)}）`);
  }
  if (t.sessions && !good.length) good.push('記録を続けられています。続けることが一番大事です');

  // ===== 改善点・次への提案 =====
  if (!t.sessions) {
    if (!future) improve.push(ongoing ? `この${unit}はまだトレーニングの記録がありません` : `この${unit}はトレーニングの記録がありませんでした`);
  } else {
    // 回数
    if (kind === 'week') {
      const rest = weeklyGoal - t.sessions;
      if (rest > 0) {
        const left = daysBetween(today, p.end) + 1;
        if (ongoing && left > 0) improve.push(`週${weeklyGoal}回まであと${rest}回（残り${left}日）`);
        else if (!ongoing) improve.push(`週${weeklyGoal}回の目標に対して${t.sessions}回でした。予定を先に決めておくと続けやすいです`);
      }
    } else if (!ongoing && t.sessions < goalN - 1) {
      improve.push(`目標（週${weeklyGoal}回 ≒ 月${goalN}回）に対して${t.sessions}回でした`);
    }

    // やっていない部位・少ない部位
    const whereIs = (pt) => (data.routines || [])
      .filter((r) => r.items.some((it) => exMap.get(it.exerciseId)?.part === pt)).map((r) => `「${r.name}」`);
    if (missing.length) {
      const hints = missing.map((pt) => {
        const w = whereIs(pt);
        return w.length ? `${pt}は${w.join('か')}` : null;
      }).filter(Boolean);
      improve.push(`${missing.join('・')}を${ongoing ? 'まだやっていません' : 'やっていませんでした'}${hints.length ? `（${hints.join('、')}に入っています）` : ''}`);
    }
    if (!ongoing || kind === 'month') {
      const low = parts.filter((x) => MAJOR_PARTS.includes(x.part) && x.sets > 0 && x.perWeek < LOW_SETS);
      if (low.length) {
        improve.push(`${low.map((x) => `${x.part}（週${fmtNum(x.perWeek, 1)}セット）`).join('・')}が少なめです。1部位あたり週10セット前後が筋肥大の目安なので、セット数を1〜2セット足すか種目を追加してみましょう`);
      }
    }

    // 押す・引くのバランス
    const chest = t.parts.get('胸')?.sets || 0, back = t.parts.get('背中')?.sets || 0;
    if (chest >= 6 && back > 0 && chest > back * 1.5) {
      improve.push(`胸（${chest}セット）に比べて背中（${back}セット）が少なめです。姿勢や肩のケガ予防のため、引く種目を同じくらい入れるのがおすすめです`);
    }

    // 重量アップの候補
    const ready = [...exCur.values()]
      .map((x) => ({ x, up: readyToIncrease(x.ex.type, x.last?.reps, x.last?.sets) }))
      .filter((o) => o.up);
    if (ready.length) {
      improve.push(`次回は重量アップのチャンス：${ready.map((o) => `${o.x.ex.name}（全セット${o.up}回に到達）`).join('、')}。2.5kg 前後上げてみましょう`);
    }

    // 落ちた種目
    const down = [...exCur.values()].filter((x) => x.ex.type === 'weight' && x.deltaPct != null && x.deltaPct < -0.05);
    if (down.length) {
      improve.push(`前の${unit}より記録が落ちた種目：${joinNames(down.map((x) => x.ex.name))}。疲れ・睡眠・食事が足りているか確認し、無理に重量を追わず回数で調整しましょう`);
    }

    // 伸び悩み（直近3回で推定1RMが更新されていない）
    const readyIds = new Set(ready.map((o) => o.x.ex.id));
    const stalled = [];
    for (const x of exCur.values()) {
      if (x.ex.type !== 'weight' || readyIds.has(x.ex.id) || x.deltaPct > 0.001) continue;
      const hist = fin.filter((w) => w.date <= p.end && w.date >= addDays(p.end, -42))
        .map((w) => w.entries.find((e) => e.exerciseId === x.ex.id)).filter(Boolean)
        .map((en) => topOf(x.ex.type, en.sets)?.score || 0);
      const last3 = hist.slice(-3);
      if (last3.length === 3 && Math.max(last3[1], last3[2]) <= last3[0] + 1e-9) stalled.push(x.ex.name);
    }
    if (stalled.length) {
      improve.push(`最近3回伸び悩んでいる種目：${joinNames(stalled)}。同じ重量で1回ずつ回数を増やす、休憩を少し長めにとる、フォームを見直すなどを試してみましょう`);
    }

    // ボリュームの急な減少
    if (!ongoing && vp != null && vp <= -20) improve.push(`総ボリュームが前の${unit}より ${vp}% でした。忙しかった週は、メイン種目だけでもやると流れを切らさずに済みます`);
  }

  // InBody
  if (ibCur && ibBase) {
    const smm = ibDiff('smm'), bfm = ibDiff('bfm');
    if (smm != null && smm < 0) improve.push(`骨格筋量が ${fmtNum(-smm, 1)}kg 減っています。タンパク質（体重×1.6〜2g/日が目安）と総カロリーが足りているか見直しましょう`);
    if (bfm != null && bfm > 0.5) improve.push(`体脂肪量が +${fmtNum(bfm, 1)}kg 増えています。間食や夜の食事量を少し見直すと良さそうです`);
  }
  if (kind === 'month') {
    const latest = ib.filter((r) => r.date <= p.end).pop();
    const ra = latest?.seg?.rightArm, la = latest?.seg?.leftArm;
    if (ra && la && Math.abs(ra - la) >= 0.2 && Math.abs(ra - la) / Math.max(ra, la) >= 0.07) {
      improve.push(`InBody で${ra > la ? '左腕' : '右腕'}の筋肉量が少なめです（右 ${fmtNum(ra, 1)} / 左 ${fmtNum(la, 1)}kg）。ダンベル種目で左右均等に鍛えましょう`);
    }
  }

  if (t.sessions && !improve.length) improve.push('特に気になる点はありません。この調子で続けましょう');

  return {
    period: p, prevPeriod: prevP, unit, ongoing, future,
    totals: t, prevTotals: tp, volumePct: vp,
    parts, prs, good, improve,
    inbody: ibCur ? { cur: ibCur, base: ibBase } : null,
    workouts: cur, prevWorkouts: prev,
  };
}

/** AI に詳しい総評を頼むための文章（記録データ付き） */
export function reviewPrompt(rv, data, weeklyGoal = 3) {
  const exMap = new Map(data.exercises.map((e) => [e.id, e]));
  const unit = rv.unit;
  const lines = [];
  lines.push(`私の筋トレ記録（${periodLabel(rv.period)}${rv.ongoing ? '・途中経過' : ''}）を見て、パーソナルトレーナーの視点で${unit}の総評をしてください。`);
  lines.push('');
  lines.push('次の順で、日本語で簡潔にお願いします。');
  lines.push('1. 全体の評価（ひとことで）');
  lines.push('2. 部位ごとの評価（胸・背中・脚・肩・腕・腹）');
  lines.push('3. 良くなった点');
  lines.push(`4. 改善点と、次の${unit}の具体的な提案（種目・重量・回数・セット数レベルで）`);
  lines.push('');
  lines.push('## 前提');
  lines.push(`- 目標：週${weeklyGoal}回（自主トレとパーソナルを組み合わせる）`);
  lines.push('- 単位は kg。「W」はウォームアップのセット');
  if (data.routines?.length) {
    lines.push('- 自主トレのメニュー：');
    for (const r of data.routines) {
      const items = r.items.map((it) => {
        const ex = exMap.get(it.exerciseId);
        return ex ? `${ex.name}${it.sets ? ` ${it.sets}×${it.reps || '?'}` : ''}` : null;
      }).filter(Boolean);
      lines.push(`  - ${r.name}：${items.join(' / ')}`);
    }
  }
  lines.push('');
  lines.push(`## この${unit}の記録（${rv.totals.sessions}回）`);
  const wlines = (ws) => {
    for (const w of ws) {
      lines.push(`### ${w.date}（${w.kind === 'personal' ? 'パーソナル' : `自主トレ・${w.routineName}`}）`);
      for (const en of w.entries) {
        const ex = exMap.get(en.exerciseId);
        const sets = en.sets.filter((s) => s.done);
        if (!ex || !sets.length) continue;
        lines.push(`- ${ex.name}（${ex.part || 'その他'}）：${sets.map((s) => (s.wu ? 'W ' : '') + setText(ex.type, s)).join(', ')}`);
      }
      if (w.note) lines.push(`- メモ：${w.note.replace(/\s+/g, ' ')}`);
    }
  };
  if (rv.workouts.length) wlines(rv.workouts);
  else lines.push('（記録なし）');
  lines.push('');
  lines.push(`## 部位別のセット数（ウォームアップ除く）：この${unit} / 前の${unit}`);
  for (const x of rv.parts) lines.push(`- ${x.part}：${x.sets} / ${x.prevSets}`);
  lines.push(`- 総ボリューム：${fmtInt(rv.totals.volume)}kg / ${fmtInt(rv.prevTotals.volume)}kg`);
  lines.push('');
  lines.push(`## 前の${unit}（${periodLabel(rv.prevPeriod)}）の記録`);
  if (rv.prevWorkouts.length) wlines(rv.prevWorkouts);
  else lines.push('（記録なし）');

  const ib = [...(data.inbody || [])].sort((a, b) => a.date.localeCompare(b.date)).filter((r) => r.date <= rv.period.end).slice(-3);
  if (ib.length) {
    lines.push('');
    lines.push('## InBody（直近）');
    for (const r of ib) {
      const f = INBODY_FIELDS.filter((x) => r[x.k] != null).map((x) => `${x.label} ${fmtNum(r[x.k], 1)}${x.unit}`);
      const s = INBODY_SEGS.filter((x) => r.seg?.[x.k] != null).map((x) => `${x.label} ${fmtNum(r.seg[x.k], 1)}`);
      lines.push(`- ${r.date}：${f.join('、')}${s.length ? `／部位別筋肉量(kg) ${s.join('、')}` : ''}`);
    }
  }
  return lines.join('\n');
}
