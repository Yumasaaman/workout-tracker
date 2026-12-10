// スクショの文字認識（iPhone の中で処理。画像はどこにも送らない）
// Tesseract.js を初回だけ CDN から読み込む（日本語データ込みで数MB。2回目以降はキャッシュされる）
const LIB = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';

let loading = null;
function loadLib() {
  if (window.Tesseract) return Promise.resolve();
  loading ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = LIB;
    s.onload = resolve;
    s.onerror = () => {
      loading = null;
      reject(new Error('文字認識の準備ができませんでした。初回はインターネット接続が必要です。'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** 読み取りやすいように、白黒・高コントラスト・適度な大きさにする（暗い画面は白黒反転） */
async function prepare(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(2, Math.max(1, 1800 / bmp.width));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    d[i] = g;
    sum += g;
  }
  const invert = sum / (d.length / 4) < 110;
  for (let i = 0; i < d.length; i += 4) {
    let g = invert ? 255 - d[i] : d[i];
    g = Math.max(0, Math.min(255, (g - 128) * 1.5 + 128));
    d[i] = d[i + 1] = d[i + 2] = g;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** 画像ファイル → 文字。onProgress(0〜1, メッセージ) */
export async function recognize(file, onProgress = () => {}) {
  onProgress(0, '準備中…');
  await loadLib();
  const canvas = await prepare(file);
  const worker = await window.Tesseract.createWorker('jpn', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') onProgress(m.progress, '読み取り中…');
      else if (/load|initializ/i.test(m.status)) onProgress(0, '文字認識を準備中…（初回は少し時間がかかります）');
    },
  });
  try {
    const { data } = await worker.recognize(canvas);
    return data.text || '';
  } finally {
    await worker.terminate();
  }
}
