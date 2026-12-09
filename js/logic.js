// トレーニング記録まわりの純粋なロジック（保存データや DOM に依存しない）
import { e1rm, fmtNum, firstInt } from './util.js';

export const TYPES = {
  weight: '重量×回数（フリーウェイト・マシン）',
  bodyweight: '自重（回数・加重）',
  time: '時間（プランクなど）',
  cardio: '有酸素（時間・距離）',
};

export const PARTS = ['胸', '背中', '脚', '肩', '腕', '腹', '全身', '有酸素', 'その他'];

/** 種目タイプごとの入力欄 */
export const FIELDS = {
  weight: [{ k: 'w', label: 'kg' }, { k: 'r', label: '回' }],
  bodyweight: [{ k: 'w', label: '加重kg' }, { k: 'r', label: '回' }],
  time: [{ k: 's', label: '秒' }],
  cardio: [{ k: 'm', label: '分' }, { k: 'km', label: 'km' }],
};

export const repsUnit = (type) => (type === 'time' ? '秒' : type === 'cardio' ? '分' : '回');

export const isWork = (s) => s.done && !s.wu;

export function setText(type, s) {
  switch (type) {
    case 'weight': return `${fmtNum(s.w) || 0}kg×${s.r ?? 0}`;
    case 'bodyweight': return s.w ? `+${fmtNum(s.w)}kg×${s.r ?? 0}` : `${s.r ?? 0}回`;
    case 'time': return `${s.s ?? 0}秒`;
    case 'cardio': return [s.m != null ? `${fmtNum(s.m)}分` : '', s.km != null ? `${fmtNum(s.km)}km` : ''].filter(Boolean).join(' ') || '-';
    default: return '';
  }
}

export const setVolume = (s) => (s.w || 0) * (s.r || 0);

export function entryVolume(type, en) {
  if (type !== 'weight') return 0;
  return en.sets.filter(isWork).reduce((a, s) => a + setVolume(s), 0);
}

export function emptyBests() {
  return { has: false, w: 0, e: 0, r: 0, s: 0, km: 0 };
}

/** セット群からベスト値を更新 */
export function accumulateBests(b, sets) {
  for (const s of sets) {
    if (!isWork(s)) continue;
    b.has = true;
    if (s.r) b.w = Math.max(b.w, s.w || 0);
    b.e = Math.max(b.e, e1rm(s.w || 0, s.r || 0));
    b.r = Math.max(b.r, s.r || 0);
    b.s = Math.max(b.s, s.s || 0);
    b.km = Math.max(b.km, s.km || 0);
  }
  return b;
}

/**
 * 各セットの自己ベスト判定。過去のベスト（best）を上回ったセットにラベルを返す。
 * 過去記録がない種目は判定しない（初回は全部 PR になってしまうため）。
 */
export function prMarks(type, sets, best) {
  if (!best.has) return sets.map(() => null);
  const cur = { ...best };
  return sets.map((s) => {
    if (!isWork(s)) return null;
    let label = null;
    const w = s.w || 0, r = s.r || 0;
    switch (type) {
      case 'weight': {
        if (!r) break;
        const e = e1rm(w, r);
        if (w > cur.w) label = '重量PR';
        else if (e > cur.e + 1e-9) label = '推定1RM PR';
        cur.w = Math.max(cur.w, w);
        cur.e = Math.max(cur.e, e);
        break;
      }
      case 'bodyweight':
        if (w > cur.w && r) label = '加重PR';
        else if (r > cur.r) label = '回数PR';
        if (r) cur.w = Math.max(cur.w, w);
        cur.r = Math.max(cur.r, r);
        break;
      case 'time':
        if ((s.s || 0) > cur.s) label = '時間PR';
        cur.s = Math.max(cur.s, s.s || 0);
        break;
      case 'cardio':
        if ((s.km || 0) > cur.km) label = '距離PR';
        cur.km = Math.max(cur.km, s.km || 0);
        break;
    }
    return label;
  });
}

const copySet = (s) => ({ w: s.w ?? null, r: s.r ?? null, s: s.s ?? null, m: s.m ?? null, km: s.km ?? null, wu: !!s.wu, done: false });

export function targetText(type, it) {
  if (!it) return '';
  const parts = [];
  if (it.sets) parts.push(`${it.sets}セット`);
  if (it.reps) parts.push(`${it.reps}${repsUnit(type)}`);
  let t = parts.join(' × ');
  if (it.weight) t += ` @${fmtNum(it.weight)}kg`;
  return t;
}

/**
 * 新しいワークアウトの1種目分を作る。
 * 前回記録があれば重量・回数をそのまま引き継ぎ、セット数はメニューに合わせる。
 */
export function buildEntry(ex, item, lastSets) {
  const tmpl = { w: item?.weight ?? null, r: null, s: null, m: null, km: null, wu: false, done: false };
  const target = firstInt(item?.reps);
  if (ex.type === 'time') tmpl.s = target;
  else if (ex.type === 'cardio') tmpl.m = target;
  else tmpl.r = target;

  let sets;
  const done = (lastSets || []).filter((s) => s.done);
  if (done.length) {
    const wu = done.filter((s) => s.wu);
    const work = done.filter((s) => !s.wu);
    const n = item?.sets || work.length || 1;
    sets = [
      ...wu.map(copySet),
      ...Array.from({ length: n }, (_, i) => (work.length ? copySet(work[Math.min(i, work.length - 1)]) : { ...tmpl })),
    ];
  } else {
    const n = item?.sets || (ex.type === 'cardio' ? 1 : 3);
    sets = Array.from({ length: n }, () => ({ ...tmpl }));
  }
  return { exerciseId: ex.id, target: targetText(ex.type, item), reps: item?.reps || '', sets };
}

/**
 * 重量アップの目安：前回、全セットで目標回数の上限（"8-12" なら 12）に届いていれば上限値を返す。
 * それ以外は null。
 */
export function readyToIncrease(type, reps, lastSets) {
  if (type !== 'weight' || !reps || !lastSets) return null;
  const nums = String(reps).normalize('NFKC').match(/\d+/g);
  if (!nums) return null;
  const upper = Math.max(...nums.map(Number));
  const work = lastSets.filter(isWork);
  return work.length && work.every((s) => (s.r || 0) >= upper) ? upper : null;
}

// ===== AI メニュー取り込み =====

export const IMPORT_PROMPT = `これまでに提案してもらったトレーニングメニューを、筋トレ記録アプリに取り込みたいです。
次の JSON 形式「だけ」で出力してください（前後の説明文は不要です）。

{
  "days": [
    {
      "name": "自主A",
      "exercises": [
        { "name": "ベンチプレス", "part": "胸", "type": "weight", "sets": 3, "reps": "8-10", "weight": 60, "rest": 120, "note": "肩甲骨を寄せる" }
      ]
    }
  ]
}

ルール:
- type は次のどれか
  - "weight": バーベル・ダンベル・マシンなど（重量×回数）
  - "bodyweight": 自重種目（加重する場合は weight に加重kg）
  - "time": プランクなど秒数で行う種目（reps に秒数）
  - "cardio": 有酸素運動（reps に分数）
- part は 胸 / 背中 / 脚 / 肩 / 腕 / 腹 / 全身 / 有酸素 のどれか
- reps は "8" や "8-12" のような文字列
- rest はセット間の休憩秒数
- weight（kg）と note は分からなければ省略してOK
- 種目名は日本語の一般的な名称にし、同じ種目は全 Day で同じ名前にする`;

const TYPE_ALIASES = {
  weight: 'weight', weights: 'weight', machine: 'weight', freeweight: 'weight', '重量': 'weight', 'マシン': 'weight',
  bodyweight: 'bodyweight', '自重': 'bodyweight',
  time: 'time', '時間': 'time',
  cardio: 'cardio', '有酸素': 'cardio',
};

/** AI の出力テキストからメニューを読み取る。失敗時は Error を投げる */
export function parseMenu(text) {
  const src = String(text || '')
    .normalize('NFKC')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
  const start = src.search(/[[{]/);
  const end = Math.max(src.lastIndexOf('}'), src.lastIndexOf(']'));
  if (start < 0 || end < start) throw new Error('JSON が見つかりませんでした。AI の返答をそのまま貼り付けてください。');
  let data;
  try {
    data = JSON.parse(src.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1'));
  } catch (e) {
    throw new Error('JSON の形式が正しくありません（' + e.message + '）');
  }
  const days = Array.isArray(data) ? data : data.days || data.routines || data.menu;
  if (!Array.isArray(days) || !days.length) throw new Error('"days" が見つかりませんでした。');

  return days.map((d, i) => {
    const exs = d.exercises || d.items || d.menu || [];
    if (!Array.isArray(exs)) throw new Error(`${i + 1}日目の exercises が配列ではありません。`);
    return {
      name: String(d.name || d.day || `Day${i + 1}`).trim(),
      exercises: exs
        .filter((e) => e && (e.name || e.exercise))
        .map((e) => {
          const t = TYPE_ALIASES[String(e.type || '').toLowerCase().replace(/[\s_-]/g, '')] || 'weight';
          const reps = e.reps ?? e.rep ?? e.duration ?? '';
          return {
            name: String(e.name || e.exercise).trim(),
            part: e.part ? String(e.part).trim() : '',
            type: t,
            sets: firstInt(e.sets) || null,
            reps: reps === '' || reps == null ? '' : String(reps).trim(),
            weight: e.weight != null && e.weight !== '' ? firstInt(e.weight) : null,
            rest: e.rest != null && e.rest !== '' ? firstInt(e.rest) : null,
            note: e.note ? String(e.note).trim() : '',
          };
        }),
    };
  });
}

// ===== InBody 取り込み =====

/** InBody の項目（グラフ・編集画面で共通） */
export const INBODY_FIELDS = [
  { k: 'weight', label: '体重', unit: 'kg' },
  { k: 'smm', label: '骨格筋量', unit: 'kg' },
  { k: 'bfm', label: '体脂肪量', unit: 'kg' },
  { k: 'pbf', label: '体脂肪率', unit: '%' },
  { k: 'bmi', label: 'BMI', unit: '' },
];
export const INBODY_SEGS = [
  { k: 'rightArm', label: '右腕' },
  { k: 'leftArm', label: '左腕' },
  { k: 'trunk', label: '体幹' },
  { k: 'rightLeg', label: '右脚' },
  { k: 'leftLeg', label: '左脚' },
];

export const INBODY_PROMPT = `InBody の結果のスクリーンショットから数値を読み取り、次の JSON 形式「だけ」で出力してください（前後の説明文は不要です）。

{
  "inbody": [
    {
      "date": "2026-12-01",
      "weight": 70.2,
      "smm": 32.1,
      "bfm": 12.3,
      "pbf": 17.5,
      "bmi": 22.4,
      "seg": { "rightArm": 3.2, "leftArm": 3.1, "trunk": 25.0, "rightLeg": 9.1, "leftLeg": 9.0 }
    }
  ]
}

ルール:
- date は測定日（YYYY-MM-DD）
- weight = 体重(kg)、smm = 骨格筋量(kg)、bfm = 体脂肪量(kg)、pbf = 体脂肪率(%)、bmi = BMI
- seg は「部位別筋肉量」(kg)：rightArm = 右腕、leftArm = 左腕、trunk = 体幹、rightLeg = 右脚、leftLeg = 左脚
- 読み取れない項目は省略
- 複数回分の結果が写っていれば、すべて配列に入れる`;

const numOrNull = (v) => {
  if (v == null || v === '') return null;
  const n = parseFloat(String(v).normalize('NFKC').replace(',', '.').replace(/[^\d.\-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** AI の出力から InBody の記録を読み取る。失敗時は Error を投げる */
export function parseInBody(text) {
  const src = String(text || '').normalize('NFKC').replace(/[“”]/g, '"');
  const start = src.search(/[[{]/);
  const end = Math.max(src.lastIndexOf('}'), src.lastIndexOf(']'));
  if (start < 0 || end < start) throw new Error('JSON が見つかりませんでした。AI の返答をそのまま貼り付けてください。');
  let data;
  try {
    data = JSON.parse(src.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1'));
  } catch (e) {
    throw new Error('JSON の形式が正しくありません（' + e.message + '）');
  }
  const list = Array.isArray(data) ? data : data.inbody || data.records || (data.date ? [data] : null);
  if (!Array.isArray(list) || !list.length) throw new Error('"inbody" が見つかりませんでした。');
  return list.map((r, i) => {
    const date = String(r.date || '').replace(/[/.]/g, '-').replace(/-(\d)(?!\d)/g, '-0$1');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`${i + 1}件目の date（測定日）が読めません: ${r.date ?? '(なし)'}`);
    const rec = { date, seg: {} };
    for (const f of INBODY_FIELDS) rec[f.k] = numOrNull(r[f.k]);
    for (const s of INBODY_SEGS) rec.seg[s.k] = numOrNull(r.seg?.[s.k]);
    return rec;
  });
}
