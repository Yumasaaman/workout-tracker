// トレーニング記録まわりの純粋なロジック（保存データや DOM に依存しない）
import { e1rm, fmtNum, firstInt, todayStr } from './util.js';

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
  // JSON でなければ（スクショの文字認識結果や、ふつうの文章のメニュー）文章として読む
  if (!/"\s*:/.test(src)) return parseMenuText(src);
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
  if (!/"\s*:/.test(src)) return [parseInBodyText(src)];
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

// ===== 文章（スクショの文字認識結果・ふつうの文章）からの読み取り =====

/** 日本語の文字のあいだの余計な空白を消す（文字認識は「体 重」のように区切ることがある） */
const squeezeJa = (s) => s.replace(/([^\x00-\x7F])[ \t　]+(?=[^\x00-\x7F])/g, '$1');

const normText = (text) => squeezeJa(String(text || '').normalize('NFKC'))
  .replace(/(\d)\s*[,・]\s*(\d)/g, '$1.$2') // 小数点が「,」「・」に化けたもの
  .replace(/(\d) *\. *(\d)/g, '$1.$2') // 「70 . 2」→「70.2」
  .replace(/[〜～]/g, '~');

function findDate(s) {
  const m = s.match(/(20\d{2})\s*[.\/年-]\s*(\d{1,2})\s*[.\/月-]\s*(\d{1,2})/);
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return null;
  return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
}

/** ラベルのあとに続く数字のうち、ありえる範囲のものを返す（小数点の読み落としも補正） */
function pickAfter(s, re, [lo, hi], from = 0, to = s.length) {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  g.lastIndex = from;
  let m;
  while ((m = g.exec(s)) && m.index < to) {
    const start = m.index + m[0].length;
    const after = s.slice(start, Math.min(start + 50, to));
    for (const x of [...after.matchAll(/\d+(?:\.\d+)?/g)].slice(0, 3)) {
      const n = +x[0];
      if (n >= lo && n <= hi) return n;
      if (n > hi && Number.isInteger(n) && n / 10 >= lo && n / 10 <= hi) return n / 10;
    }
  }
  return null;
}

const IB_TEXT = [
  ['weight', /体重/, [25, 250]],
  ['smm', /骨格筋量?/, [8, 80]],
  ['bfm', /体脂肪量/, [1, 120]],
  ['pbf', /体脂肪率/, [2, 70]],
  ['bmi', /BMI/i, [10, 70]],
];
const IB_SEG_TEXT = [
  ['rightArm', /右腕/, [0.3, 12]],
  ['leftArm', /左腕/, [0.3, 12]],
  ['trunk', /体[幹規軒乾肝韓]|胴/, [5, 60]], // 「幹」は読み間違えられやすい
  ['rightLeg', /右[脚足]/, [2, 30]],
  ['leftLeg', /左[脚足]/, [2, 30]],
];

/** InBody の結果画面の文字（文字認識の結果）から数値を拾う */
export function parseInBodyText(text) {
  const s = normText(text);
  const rec = { date: findDate(s) || todayStr(), seg: {} };
  for (const [k, re, range] of IB_TEXT) rec[k] = pickAfter(s, re, range);
  // 部位別は「部位別筋肉量」の欄から（「部位別体脂肪」の欄と取り違えないように）
  const mStart = s.search(/部位別筋肉量?|筋肉量\s*[(（]?部位|Segmental\s*Lean/i);
  const fat = s.search(/部位別体脂肪|体脂肪\s*[(（]?部位|Segmental\s*Fat/i);
  const from = Math.max(0, mStart);
  const to = fat > from ? fat : s.length;
  for (const [k, re, range] of IB_SEG_TEXT) rec.seg[k] = pickAfter(s, re, range, from, to);
  const found = [...IB_TEXT.map(([k]) => rec[k]), ...Object.values(rec.seg)].filter((v) => v != null).length;
  if (!found) throw new Error('数字を読み取れませんでした。InBody の結果画面（体重・骨格筋量などが写っている画面）のスクショか確認してください。');
  return rec;
}

const PART_RULES = [
  ['有酸素', /ウォーキング|ランニング|ジョギング|バイク|トレッドミル|エアロ|有酸素|クロストレーナー|ステッパー/],
  ['腹', /腹|クランチ|プランク|アブ(?!ダクション)|レッグレイズ|シットアップ|ツイスト/],
  ['脚', /レッグ|スクワット|ランジ|カーフ|ヒップ|アダクション|アブダクション|ルーマニアン|ブルガリアン|脚|お尻|臀/],
  ['肩', /ショルダー|レイズ|肩|リアデルト|フェイスプル|アップライト/],
  ['背中', /ロー(?!プ)|プルダウン|懸垂|チンニング|プルアップ|デッドリフト|背|ラット|シュラッグ|プルオーバー/],
  ['腕', /カール|プレスダウン|トライセプス|三頭|二頭|キックバック|フレンチ|スカルクラッシャー|腕|ハンマー/],
  ['胸', /ベンチ|チェスト|フライ|ペック|ディップス|腕立て|プッシュアップ|胸/],
];
export const guessPart = (name) => PART_RULES.find(([, re]) => re.test(name))?.[0] || '';
const guessType = (name, part) => (/プランク|ホールド/.test(name) ? 'time'
  : part === '有酸素' ? 'cardio'
    : /腕立て|プッシュアップ|懸垂|チンニング|ディップス|自重/.test(name) ? 'bodyweight' : 'weight');

const DAY_HEAD = /^[【\[(（]?\s*((?:自主(?:トレ)?|Day|DAY|day|メニュー|プラン|トレーニング)\s*[A-Za-z0-9]{1,2}|[A-Z]\s*(?:日|メニュー|プラン|day))\s*[】\])）]?\s*[:：]?\s*(.*)$/;
const RANGE = '(\\d+(?:\\s*~\\s*\\d+)?)';

/** 文章（AI の返答のスクショ・メモなど）からメニューを読み取る */
export function parseMenuText(text) {
  const days = [];
  let cur = null;
  const lines = normText(text).replace(/(\d)\s*[-–ー]\s*(\d)/g, '$1~$2').split(/\r?\n/);
  for (const raw of lines) {
    let line = raw.replace(/^\s*(?:[-•・*●○◦■□▶►>#]+|\d{1,2}[.)、])\s*/, '').trim();
    if (!line) continue;

    const h = line.match(DAY_HEAD);
    if (h && !/\d+\s*(?:回|セット|sets?|reps?|秒)|[x×]\s*\d/i.test(h[2])) {
      cur = { name: h[1].replace(/\s+/g, ''), note: h[2].replace(/^[(（]|[)）]$/g, '').trim(), exercises: [] };
      days.push(cur);
      continue;
    }

    let rest = null;
    const rm = line.match(/(?:休憩|インターバル|レスト)\s*[:：]?\s*(\d+)\s*(秒|分)/);
    if (rm) {
      rest = +rm[1] * (rm[2] === '分' ? 60 : 1);
      line = line.replace(rm[0], ' ');
    }
    let sets = line.match(/(\d+)\s*(?:セット|sets?\b)/i)?.[1] ?? null;
    let reps = line.match(new RegExp(RANGE + '\\s*(?:回|reps?\\b|秒|分)', 'i'))?.[1] ?? null;
    const ax = line.match(new RegExp(RANGE + '\\s*(?:回|reps?|秒|分)?\\s*[x×✕*]\\s*' + RANGE, 'i'));
    if (ax && (sets == null || reps == null)) {
      const [a, b] = [ax[1], ax[2]];
      const aR = a.includes('~'), bR = b.includes('~');
      let r, st;
      if (aR && !bR) [r, st] = [a, b];
      else if (bR && !aR) [st, r] = [a, b];
      else if (+a <= 6 && +b > 6) [st, r] = [a, b];
      else [r, st] = [a, b];
      reps ??= r;
      sets ??= st;
    }
    if (sets == null && reps == null) continue;

    const name = line.split(/[:：]|\s*\d/)[0].replace(/[\s(（【\-–~]+$/, '').trim();
    if (name.length < 2 || !/[^\x00-\x40]/.test(name)) continue;
    const part = guessPart(name);
    const weight = line.match(/(\d+(?:\.\d+)?)\s*kg/i)?.[1];
    if (!cur) {
      cur = { name: 'メニュー', note: '', exercises: [] };
      days.push(cur);
    }
    cur.exercises.push({
      name,
      part,
      type: guessType(name, part),
      sets: sets != null ? +sets : null,
      reps: reps ? reps.replace(/\s+/g, '').replace('~', '-') : '',
      weight: weight ? +weight : null,
      rest,
      note: '',
    });
  }
  const out = days.filter((d) => d.exercises.length);
  if (!out.length) throw new Error('種目を読み取れませんでした。「種目名 8-12回×3セット」のように、種目と回数・セット数が写っている画像か確認してください。');
  return out;
}

// ===== 種目名の読み間違いの補正 =====

/** 濁点・半濁点・小さい字・長音・空白の違いを無視した比較用のキー（ベ/ペ の読み間違いなど） */
export const looseKey = (s) => String(s || '').normalize('NFKC').normalize('NFKD')
  .replace(/[\u3099\u309a\u309b\u309c゛゜ー\-\s・]/g, '')
  .replace(/[ァィゥェォャュョッ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 1))
  .toLowerCase();

/** よくある種目名（新しい種目の名前を整えるのに使う） */
export const COMMON_EXERCISES = [
  'ベンチプレス', 'スミスベンチプレス', 'インクラインベンチプレス', 'ダンベルプレス', 'インクラインダンベルプレス', 'チェストプレス', 'ペックフライ', 'ダンベルフライ', 'ケーブルクロスオーバー', 'ディップス', '腕立て伏せ',
  'ラットプルダウン', 'シーテッドロー', 'ケーブルロー', 'ベントオーバーロー', 'ワンハンドロー', 'デッドリフト', '懸垂', 'チンニング', 'バックエクステンション',
  'スクワット', 'スミススクワット', 'レッグプレス', 'レッグエクステンション', 'レッグカール', 'ブルガリアンスクワット', 'ランジ', 'ルーマニアンデッドリフト', 'ヒップスラスト', 'カーフレイズ', 'アダクション', 'アブダクション',
  'ショルダープレス', 'ダンベルショルダープレス', 'サイドレイズ', 'リアレイズ', 'フロントレイズ', 'リアデルトフライ', 'フェイスプル', 'アップライトロー',
  'ダンベルカール', 'バーベルカール', 'ハンマーカール', 'ケーブルカール', 'ケーブルプレスダウン', 'トライセプスエクステンション', 'フレンチプレス', 'キックバック',
  '腹筋マシン', 'クランチ', 'アブローラー', 'レッグレイズ', 'プランク',
];

/** 読み取った種目名を、既存の種目名やよくある種目名に寄せる（ゆるく一致したときだけ） */
export function fixExerciseName(name, known = []) {
  const k = looseKey(name);
  return [...known, ...COMMON_EXERCISES].find((n) => looseKey(n) === k) || name;
}
