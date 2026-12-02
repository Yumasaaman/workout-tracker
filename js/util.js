// 汎用ユーティリティ（DOM や保存データに依存しない）

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const pad = (n) => String(n).padStart(2, '0');

export const todayStr = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const parseDate = (s) => {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const fmtDate = (s, withYear = false) => {
  const d = parseDate(s);
  const w = '日月火水木金土'[d.getDay()];
  return `${withYear ? d.getFullYear() + '/' : ''}${d.getMonth() + 1}/${d.getDate()}(${w})`;
};

export const fmtShortDate = (ms) => {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

/** 入力文字列を数値に。空や不正なら null */
export const num = (v) => {
  if (v === '' || v == null) return null;
  const n = parseFloat(String(v).normalize('NFKC').replace(',', '.').replace(/[^\d.\-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** 文字列中の最初の整数（"8-10" → 8） */
export const firstInt = (s) => {
  const m = String(s ?? '').normalize('NFKC').match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};

/** 推定1RM（Epley式） */
export const e1rm = (w, r) => {
  if (!w || !r) return 0;
  return r === 1 ? w : w * (1 + r / 30);
};

export const fmtNum = (n, digits = 2) => {
  if (n == null || !Number.isFinite(n)) return '';
  const f = 10 ** digits;
  return String(Math.round(n * f) / f);
};

export const fmtInt = (n) => Math.round(n || 0).toLocaleString('ja-JP');

export const fmtSec = (s) => {
  s = Math.max(0, Math.round(s));
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
};

export const fmtDuration = (ms) => {
  const m = Math.round(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)}時間${m % 60}分` : `${m}分`;
};

export const normName = (s) =>
  String(s ?? '').normalize('NFKC').trim().toLowerCase().replace(/[\s・･]/g, '');

/** 月曜始まりの週の開始日（ローカル 0 時）の ms */
export const weekStart = (dateStr) => {
  const d = parseDate(dateStr);
  const diff = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - diff);
  return d.getTime();
};
