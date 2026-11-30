// 技術指標計算。輸入 candles: [{time, open, high, low, close, volume}]
// 每個函式回傳與 candles 等長的陣列，資料不足的位置為 null。

export function sma(values, n) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= n) sum -= values[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

export function ema(values, n) {
  const out = new Array(values.length).fill(null);
  const k = 2 / (n + 1);
  let prev = null;
  let start = values.findIndex((v) => v != null);
  if (start < 0) return out;
  for (let i = start; i < values.length; i++) {
    const v = values[i];
    if (i < start + n - 1) continue;
    if (prev == null) {
      let s = 0;
      for (let j = i - n + 1; j <= i; j++) s += values[j];
      prev = s / n;
    } else prev = v * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function stdev(values, n, means) {
  const out = new Array(values.length).fill(null);
  for (let i = n - 1; i < values.length; i++) {
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += (values[j] - means[i]) ** 2;
    out[i] = Math.sqrt(s / n);
  }
  return out;
}

export function bollinger(closes, n = 20, k = 2) {
  const mid = sma(closes, n);
  const sd = stdev(closes, n, mid);
  return {
    mid,
    upper: mid.map((m, i) => (m == null ? null : m + k * sd[i])),
    lower: mid.map((m, i) => (m == null ? null : m - k * sd[i])),
  };
}

// Wilder RSI
export function rsi(closes, n = 14) {
  const out = new Array(closes.length).fill(null);
  let gain = 0, loss = 0;
  for (let i = 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    const g = Math.max(d, 0), l = Math.max(-d, 0);
    if (i <= n) {
      gain += g; loss += l;
      if (i === n) { gain /= n; loss /= n; out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss); }
    } else {
      gain = (gain * (n - 1) + g) / n;
      loss = (loss * (n - 1) + l) / n;
      out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    }
  }
  return out;
}

export function macd(closes, fast = 12, slow = 26, signal = 9) {
  const ef = ema(closes, fast), es = ema(closes, slow);
  const dif = closes.map((_, i) => (ef[i] == null || es[i] == null ? null : ef[i] - es[i]));
  const firstIdx = dif.findIndex((v) => v != null);
  const dea = new Array(closes.length).fill(null);
  if (firstIdx >= 0) {
    const sub = ema(dif.slice(firstIdx), signal);
    sub.forEach((v, j) => (dea[firstIdx + j] = v));
  }
  const hist = dif.map((v, i) => (v == null || dea[i] == null ? null : v - dea[i]));
  return { dif, dea, hist };
}

// 台灣常用的 KD（隨機指標）9,3,3
export function kd(candles, n = 9) {
  const K = new Array(candles.length).fill(null);
  const D = new Array(candles.length).fill(null);
  let k = 50, d = 50;
  for (let i = 0; i < candles.length; i++) {
    if (i < n - 1) continue;
    let hh = -Infinity, ll = Infinity;
    for (let j = i - n + 1; j <= i; j++) { hh = Math.max(hh, candles[j].high); ll = Math.min(ll, candles[j].low); }
    const rsv = hh === ll ? 50 : ((candles[i].close - ll) / (hh - ll)) * 100;
    k = (2 / 3) * k + (1 / 3) * rsv;
    d = (2 / 3) * d + (1 / 3) * k;
    K[i] = k; D[i] = d;
  }
  return { K, D };
}

export function atr(candles, n = 14) {
  const tr = candles.map((c, i) => (i === 0 ? c.high - c.low : Math.max(c.high - c.low, Math.abs(c.high - candles[i - 1].close), Math.abs(c.low - candles[i - 1].close))));
  const out = new Array(candles.length).fill(null);
  let prev = null;
  for (let i = n - 1; i < candles.length; i++) {
    if (prev == null) { let s = 0; for (let j = 0; j < n; j++) s += tr[i - j]; prev = s / n; }
    else prev = (prev * (n - 1) + tr[i]) / n;
    out[i] = prev;
  }
  return out;
}

// 唐奇安通道（海龜交易法）
export function donchian(candles, n = 20) {
  const upper = new Array(candles.length).fill(null);
  const lower = new Array(candles.length).fill(null);
  for (let i = n - 1; i < candles.length; i++) {
    let hh = -Infinity, ll = Infinity;
    for (let j = i - n + 1; j <= i; j++) { hh = Math.max(hh, candles[j].high); ll = Math.min(ll, candles[j].low); }
    upper[i] = hh; lower[i] = ll;
  }
  return { upper, lower };
}

export function computeAll(candles) {
  const closes = candles.map((c) => c.close);
  const vols = candles.map((c) => c.volume);
  return {
    ma5: sma(closes, 5),
    ma10: sma(closes, 10),
    ma20: sma(closes, 20),
    ma60: sma(closes, 60),
    ema12: ema(closes, 12),
    ema26: ema(closes, 26),
    boll: bollinger(closes, 20, 2),
    rsi: rsi(closes, 14),
    macd: macd(closes),
    kd: kd(candles, 9),
    atr: atr(candles, 14),
    don20: donchian(candles, 20),
    don10: donchian(candles, 10),
    volMa20: sma(vols, 20),
  };
}

// 根據指標產生「白話」解讀，讓玩家學習
export function readSignals(ind, candles, i) {
  const out = [];
  const c = candles[i].close;
  const p = (v) => v != null;
  const crossUp = (a, b) => p(a[i]) && p(b[i]) && p(a[i - 1]) && p(b[i - 1]) && a[i - 1] <= b[i - 1] && a[i] > b[i];
  const crossDn = (a, b) => p(a[i]) && p(b[i]) && p(a[i - 1]) && p(b[i - 1]) && a[i - 1] >= b[i - 1] && a[i] < b[i];

  // 均線
  if (crossUp(ind.ma5, ind.ma20)) out.push({ key: 'ma', tone: 'bull', text: 'MA5 向上穿越 MA20：黃金交叉！短線轉強' });
  else if (crossDn(ind.ma5, ind.ma20)) out.push({ key: 'ma', tone: 'bear', text: 'MA5 向下跌破 MA20：死亡交叉，短線轉弱' });
  else if (p(ind.ma5[i]) && p(ind.ma20[i]) && p(ind.ma60[i])) {
    if (ind.ma5[i] > ind.ma20[i] && ind.ma20[i] > ind.ma60[i]) out.push({ key: 'ma', tone: 'bull', text: '均線多頭排列（MA5 > MA20 > MA60），趨勢向上' });
    else if (ind.ma5[i] < ind.ma20[i] && ind.ma20[i] < ind.ma60[i]) out.push({ key: 'ma', tone: 'bear', text: '均線空頭排列（MA5 < MA20 < MA60），趨勢向下' });
    else out.push({ key: 'ma', tone: 'neutral', text: '均線糾結，方向不明，盤整機率高' });
  }

  // RSI
  const r = ind.rsi[i];
  if (p(r)) {
    if (r >= 70) out.push({ key: 'rsi', tone: 'bear', text: `RSI ${r.toFixed(0)}：超買區，小心拉回` });
    else if (r <= 30) out.push({ key: 'rsi', tone: 'bull', text: `RSI ${r.toFixed(0)}：超賣區，可能反彈` });
    else out.push({ key: 'rsi', tone: r >= 50 ? 'bull-weak' : 'bear-weak', text: `RSI ${r.toFixed(0)}：${r >= 50 ? '多方略占優勢' : '空方略占優勢'}` });
  }

  // MACD
  const m = ind.macd;
  if (crossUp(m.dif, m.dea)) out.push({ key: 'macd', tone: 'bull', text: 'MACD 快線上穿慢線（黃金交叉），動能轉多' });
  else if (crossDn(m.dif, m.dea)) out.push({ key: 'macd', tone: 'bear', text: 'MACD 快線下穿慢線（死亡交叉），動能轉空' });
  else if (p(m.hist[i]) && p(m.hist[i - 1])) {
    const h = m.hist[i], h0 = m.hist[i - 1];
    if (h > 0) out.push({ key: 'macd', tone: h > h0 ? 'bull' : 'bull-weak', text: h > h0 ? 'MACD 柱狀體紅柱放大，多頭動能增強' : 'MACD 紅柱縮小，多頭動能減弱' });
    else out.push({ key: 'macd', tone: h < h0 ? 'bear' : 'bear-weak', text: h < h0 ? 'MACD 綠柱放大，空頭動能增強' : 'MACD 綠柱縮小，空頭動能減弱' });
  }

  // KD
  const K = ind.kd.K, D = ind.kd.D;
  if (crossUp(K, D)) out.push({ key: 'kd', tone: 'bull', text: `KD 黃金交叉（K=${K[i].toFixed(0)}）${K[i] < 30 ? '，且在低檔，訊號更強' : ''}` });
  else if (crossDn(K, D)) out.push({ key: 'kd', tone: 'bear', text: `KD 死亡交叉（K=${K[i].toFixed(0)}）${K[i] > 70 ? '，且在高檔，訊號更強' : ''}` });
  else if (p(K[i])) {
    if (K[i] > 80) out.push({ key: 'kd', tone: 'bear-weak', text: `K 值 ${K[i].toFixed(0)} 在 80 以上，高檔鈍化或過熱` });
    else if (K[i] < 20) out.push({ key: 'kd', tone: 'bull-weak', text: `K 值 ${K[i].toFixed(0)} 在 20 以下，低檔超賣` });
  }

  // 布林
  const b = ind.boll;
  if (p(b.upper[i])) {
    if (c > b.upper[i]) out.push({ key: 'boll', tone: 'bull-weak', text: '收盤突破布林上軌：強勢，但也可能過熱' });
    else if (c < b.lower[i]) out.push({ key: 'boll', tone: 'bear-weak', text: '收盤跌破布林下軌：弱勢，但也可能超跌' });
    const width = (b.upper[i] - b.lower[i]) / b.mid[i];
    const w0 = p(b.upper[i - 20]) ? (b.upper[i - 20] - b.lower[i - 20]) / b.mid[i - 20] : null;
    if (w0 && width < w0 * 0.6) out.push({ key: 'boll', tone: 'neutral', text: '布林通道收窄（壓縮），可能即將出現大行情' });
  }

  // 成交量
  if (p(ind.volMa20[i]) && candles[i].volume > ind.volMa20[i] * 2) {
    const up = candles[i].close >= candles[i].open;
    out.push({ key: 'vol', tone: up ? 'bull' : 'bear', text: `爆量（均量 ${(candles[i].volume / ind.volMa20[i]).toFixed(1)} 倍）${up ? '收紅，買盤積極' : '收黑，賣壓沉重'}` });
  }

  // 唐奇安突破
  const dn = ind.don20;
  if (p(dn.upper[i - 1]) && c > dn.upper[i - 1]) out.push({ key: 'don', tone: 'bull', text: '創 20 根 K 線新高：突破訊號' });
  else if (p(dn.lower[i - 1]) && c < dn.lower[i - 1]) out.push({ key: 'don', tone: 'bear', text: '創 20 根 K 線新低：破底訊號' });

  return out;
}

// ================= 看盤軟體同款參數 =================
// 各家預設：幣安 App 原生圖表、台灣券商看盤軟體、TradingView
export const PRESETS = {
  binance: {
    label: '幣安', ma: [7, 25, 99], boll: { n: 20, k: 2 }, macd: { f: 12, s: 26, sig: 9 },
    ema: [7, 25, 99], rsi: [6, 12, 24], kd: { mode: 'kdj', n: 9, m1: 3, m2: 3, j: true }, kdName: 'KDJ', macdNames: ['DIF', 'DEA', 'MACD'],
  },
  tw: {
    label: '台股券商', ma: [5, 10, 20, 60], boll: { n: 20, k: 2 }, macd: { f: 12, s: 26, sig: 9 },
    ema: [12, 26], rsi: [5, 10], kd: { mode: 'kdj', n: 9, m1: 3, m2: 3, j: false }, kdName: 'KD', macdNames: ['DIF', 'MACD', 'OSC'],
  },
  tv: {
    label: 'TradingView', ma: [20, 50, 200], boll: { n: 20, k: 2 }, macd: { f: 12, s: 26, sig: 9 },
    ema: [9, 21], rsi: [14], kd: { mode: 'stoch', n: 14, m1: 1, m2: 3, j: false }, kdName: 'Stoch', macdNames: ['MACD', 'Signal', 'Histogram'],
  },
};
export const DEFAULT_PRESET_BY_MARKET = { crypto: 'binance', tw: 'tw', us: 'tv' };

// 台式 KD / 幣安 KDJ：K = (m1-1)/m1 × 前K + 1/m1 × RSV，D 同理，起始值 50，J = 3K − 2D
export function kdj(candles, n = 9, m1 = 3, m2 = 3) {
  const K = new Array(candles.length).fill(null), D = K.slice(), J = K.slice();
  let k = 50, d = 50;
  for (let i = n - 1; i < candles.length; i++) {
    let hh = -Infinity, ll = Infinity;
    for (let j = i - n + 1; j <= i; j++) { hh = Math.max(hh, candles[j].high); ll = Math.min(ll, candles[j].low); }
    const rsv = hh === ll ? 50 : ((candles[i].close - ll) / (hh - ll)) * 100;
    k = ((m1 - 1) * k + rsv) / m1;
    d = ((m2 - 1) * d + k) / m2;
    K[i] = k; D[i] = d; J[i] = 3 * k - 2 * d;
  }
  return { K, D, J };
}

// TradingView Stoch：%K = SMA(原始隨機值, smoothK)，%D = SMA(%K, smoothD)
export function stochTV(candles, n = 14, smoothK = 1, smoothD = 3) {
  const raw = new Array(candles.length).fill(null);
  for (let i = n - 1; i < candles.length; i++) {
    let hh = -Infinity, ll = Infinity;
    for (let j = i - n + 1; j <= i; j++) { hh = Math.max(hh, candles[j].high); ll = Math.min(ll, candles[j].low); }
    raw[i] = hh === ll ? 0 : ((candles[i].close - ll) / (hh - ll)) * 100;
  }
  const smaN = (arr, m) => {
    const out = new Array(arr.length).fill(null);
    for (let i = 0; i < arr.length; i++) {
      if (i < m - 1) continue;
      let s = 0, ok = true;
      for (let j = i - m + 1; j <= i; j++) { if (arr[j] == null) { ok = false; break; } s += arr[j]; }
      if (ok) out[i] = s / m;
    }
    return out;
  };
  const K = smaN(raw, smoothK), D = smaN(K, smoothD);
  return { K, D, J: new Array(candles.length).fill(null) };
}

export const MA_COLORS = ['#ffd43b', '#ff6bcb', '#4dabf7', '#51cf66', '#ff922b'];
export const RSI_COLORS = ['#e056fd', '#ffd43b', '#4dabf7'];

export function normalizeParams(p) {
  const ints = (arr, lo, hi) => [...new Set((arr || []).map((x) => Math.round(+x)).filter((x) => x >= lo && x <= hi))].slice(0, 5);
  const ma = ints(p.ma, 2, 400); const rsiN = ints(p.rsi, 2, 100).slice(0, 3); const emaN = ints(p.ema, 2, 400).slice(0, 4);
  const num = (v, d, lo, hi) => { v = +v; return Number.isFinite(v) && v >= lo && v <= hi ? v : d; };
  return {
    label: p.label || '自訂',
    ma: ma.length ? ma : [5, 20, 60],
    ema: emaN.length ? emaN : [12, 26],
    rsi: rsiN.length ? rsiN : [14],
    boll: { n: Math.round(num(p.boll?.n, 20, 2, 200)), k: num(p.boll?.k, 2, 0.5, 5) },
    macd: { f: Math.round(num(p.macd?.f, 12, 2, 100)), s: Math.round(num(p.macd?.s, 26, 3, 200)), sig: Math.round(num(p.macd?.sig, 9, 2, 100)) },
    kd: { mode: p.kd?.mode === 'stoch' ? 'stoch' : 'kdj', n: Math.round(num(p.kd?.n, 9, 2, 100)), m1: Math.round(num(p.kd?.m1, 3, 1, 50)), m2: Math.round(num(p.kd?.m2, 3, 1, 50)), j: !!p.kd?.j },
    kdName: p.kdName || (p.kd?.mode === 'stoch' ? 'Stoch' : p.kd?.j ? 'KDJ' : 'KD'),
    macdNames: p.macdNames || ['DIF', 'DEA', 'MACD'],
  };
}

// 畫在圖上、給玩家看的指標（參數與看盤軟體一致）
// ---------- 更多指標（與 TradingView 預設算法相同） ----------
export function obv(candles) {
  const out = new Array(candles.length).fill(null); let v = 0;
  candles.forEach((c, i) => { if (i > 0) v += c.close > candles[i - 1].close ? c.volume : c.close < candles[i - 1].close ? -c.volume : 0; out[i] = v; });
  return out;
}
export function cci(candles, n = 20) {
  const tp = candles.map((c) => (c.high + c.low + c.close) / 3); const m = sma(tp, n);
  return tp.map((v, i) => { if (m[i] == null) return null; let md = 0; for (let j = i - n + 1; j <= i; j++) md += Math.abs(tp[j] - m[i]); md /= n; return md === 0 ? 0 : (v - m[i]) / (0.015 * md); });
}
export function williamsR(candles, n = 14) {
  return candles.map((c, i) => { if (i < n - 1) return null; let hh = -Infinity, ll = Infinity; for (let j = i - n + 1; j <= i; j++) { hh = Math.max(hh, candles[j].high); ll = Math.min(ll, candles[j].low); } return hh === ll ? -50 : ((hh - c.close) / (hh - ll)) * -100; });
}
const rma = (vals, n) => { const out = new Array(vals.length).fill(null); let prev = null, cnt = 0, sum = 0; vals.forEach((v, i) => { if (v == null) return; if (prev == null) { sum += v; cnt++; if (cnt === n) { prev = sum / n; out[i] = prev; } } else { prev = (prev * (n - 1) + v) / n; out[i] = prev; } }); return out; };
// DMI：+DI、-DI、ADX（Wilder 平滑）
export function dmi(candles, n = 14) {
  const L = candles.length; const pdm = new Array(L).fill(null), mdm = pdm.slice(), tr = pdm.slice();
  for (let i = 1; i < L; i++) {
    const c = candles[i], p = candles[i - 1]; const up = c.high - p.high, dn = p.low - c.low;
    pdm[i] = up > dn && up > 0 ? up : 0; mdm[i] = dn > up && dn > 0 ? dn : 0;
    tr[i] = Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close));
  }
  const atrS = rma(tr, n), pS = rma(pdm, n), mS = rma(mdm, n);
  const plus = atrS.map((a, i) => (a ? (100 * pS[i]) / a : null)), minus = atrS.map((a, i) => (a ? (100 * mS[i]) / a : null));
  const dx = plus.map((v, i) => (v == null ? null : v + minus[i] === 0 ? 0 : (100 * Math.abs(v - minus[i])) / (v + minus[i])));
  return { plus, minus, adx: rma(dx, n) };
}
// 拋物線 SAR（起始 0.02、每次加 0.02、最大 0.2）
export function sar(candles, start = 0.02, inc = 0.02, max = 0.2) {
  const L = candles.length; const out = new Array(L).fill(null); if (L < 3) return out;
  let up = candles[1].close >= candles[0].close; let af = start;
  let ep = up ? Math.max(candles[0].high, candles[1].high) : Math.min(candles[0].low, candles[1].low);
  let s = up ? Math.min(candles[0].low, candles[1].low) : Math.max(candles[0].high, candles[1].high);
  for (let i = 2; i < L; i++) {
    const c = candles[i];
    s = s + af * (ep - s);
    if (up) {
      s = Math.min(s, candles[i - 1].low, candles[i - 2].low);
      if (c.low < s) { up = false; s = ep; ep = c.low; af = start; }
      else if (c.high > ep) { ep = c.high; af = Math.min(max, af + inc); }
    } else {
      s = Math.max(s, candles[i - 1].high, candles[i - 2].high);
      if (c.high > s) { up = true; s = ep; ep = c.high; af = start; }
      else if (c.low < ep) { ep = c.low; af = Math.min(max, af + inc); }
    }
    out[i] = s;
  }
  return out;
}
// VWAP：每個交易日重新累計（dayOf 給出該 K 棒屬於哪一天）
export function vwap(candles, dayOf) {
  const out = new Array(candles.length).fill(null); if (!dayOf) return out;
  let day = null, pv = 0, vol = 0;
  candles.forEach((c, i) => { const d = dayOf(c.time); if (d !== day) { day = d; pv = 0; vol = 0; } const tp = (c.high + c.low + c.close) / 3; pv += tp * c.volume; vol += c.volume; out[i] = vol ? pv / vol : tp; });
  return out;
}

export const EMA_COLORS = ['#38d9a9', '#f783ac', '#74c0fc', '#ffa94d'];
// 畫在圖上、給玩家看的指標（參數與看盤軟體一致）
// opts.dayOf：小時線以下才傳入，用來算 VWAP
export function computeDisplay(candles, params, opts = {}) {
  const p = normalizeParams(params);
  const closes = candles.map((c) => c.close);
  const k = p.kd.mode === 'stoch' ? stochTV(candles, p.kd.n, p.kd.m1, p.kd.m2) : kdj(candles, p.kd.n, p.kd.m1, p.kd.m2);
  const obvV = obv(candles);
  return {
    p,
    ma: p.ma.map((n, i) => ({ n, color: MA_COLORS[i % MA_COLORS.length], v: sma(closes, n) })),
    ema: p.ema.map((n, i) => ({ n, color: EMA_COLORS[i % EMA_COLORS.length], v: ema(closes, n) })),
    boll: bollinger(closes, p.boll.n, p.boll.k),
    macd: macd(closes, p.macd.f, p.macd.s, p.macd.sig),
    rsi: p.rsi.map((n, i) => ({ n, color: RSI_COLORS[i % RSI_COLORS.length], v: rsi(closes, n) })),
    kd: k,
    obv: obvV, obvMa: sma(obvV.map((v) => v ?? 0), 20),
    atr: atr(candles, 14),
    cci: cci(candles, 20),
    wr: williamsR(candles, 14),
    dmi: dmi(candles, 14),
    sar: sar(candles),
    vwap: vwap(candles, opts.dayOf),
    warm: Math.max(...p.ma, ...p.ema, p.boll.n, p.macd.s + p.macd.sig, ...p.rsi, p.kd.n),
  };
}

// 小幫手：依照玩家目前看到的指標參數解讀
export function readDisplaySignals(disp, ind, candles, i) {
  const out = [];
  const c = candles[i].close;
  const p = (v) => v != null;
  const crossUp = (a, b) => p(a[i]) && p(b[i]) && p(a[i - 1]) && p(b[i - 1]) && a[i - 1] <= b[i - 1] && a[i] > b[i];
  const crossDn = (a, b) => p(a[i]) && p(b[i]) && p(a[i - 1]) && p(b[i - 1]) && a[i - 1] >= b[i - 1] && a[i] < b[i];
  const f0 = (v) => v.toFixed(0);

  // 均線：最短 vs 次短 交叉；全部排列
  const ma = disp.ma;
  if (ma.length >= 2) {
    const [s, m] = ma;
    if (crossUp(s.v, m.v)) out.push({ tone: 'bull', text: `MA${s.n} 向上穿越 MA${m.n}：黃金交叉！短線轉強` });
    else if (crossDn(s.v, m.v)) out.push({ tone: 'bear', text: `MA${s.n} 向下跌破 MA${m.n}：死亡交叉，短線轉弱` });
    else if (ma.every((x) => p(x.v[i]))) {
      const vals = ma.map((x) => x.v[i]);
      const names = ma.map((x) => `MA${x.n}`);
      if (vals.every((v, j) => j === 0 || vals[j - 1] > v)) out.push({ tone: 'bull', text: `均線多頭排列（${names.join(' > ')}），趨勢向上` });
      else if (vals.every((v, j) => j === 0 || vals[j - 1] < v)) out.push({ tone: 'bear', text: `均線空頭排列（${names.join(' < ')}），趨勢向下` });
      else out.push({ tone: 'neutral', text: '均線糾結，方向不明，盤整機率高' });
    }
  }

  // RSI（取第一條）
  const r0 = disp.rsi[0]; const r = r0 && r0.v[i];
  if (p(r)) {
    const hi = r0.n <= 9 ? 80 : 70, lo = r0.n <= 9 ? 20 : 30;
    if (r >= hi) out.push({ tone: 'bear', text: `RSI${r0.n} = ${f0(r)}：超買區（>${hi}），小心拉回` });
    else if (r <= lo) out.push({ tone: 'bull', text: `RSI${r0.n} = ${f0(r)}：超賣區（<${lo}），可能反彈` });
    else out.push({ tone: r >= 50 ? 'bull-weak' : 'bear-weak', text: `RSI${r0.n} = ${f0(r)}：${r >= 50 ? '多方略占優勢' : '空方略占優勢'}` });
  }

  // MACD
  const m = disp.macd;
  if (crossUp(m.dif, m.dea)) out.push({ tone: 'bull', text: 'MACD 快線（DIF）上穿慢線（DEA），黃金交叉' });
  else if (crossDn(m.dif, m.dea)) out.push({ tone: 'bear', text: 'MACD 快線（DIF）下穿慢線（DEA），死亡交叉' });
  else if (p(m.hist[i]) && p(m.hist[i - 1])) {
    const h = m.hist[i], h0 = m.hist[i - 1];
    if (h > 0) out.push({ tone: h > h0 ? 'bull' : 'bull-weak', text: h > h0 ? 'MACD 柱狀體正值放大，多頭動能增強' : 'MACD 正值柱縮小，多頭動能減弱' });
    else out.push({ tone: h < h0 ? 'bear' : 'bear-weak', text: h < h0 ? 'MACD 柱狀體負值放大，空頭動能增強' : 'MACD 負值柱縮小，空頭動能減弱' });
  }

  // KD
  const { K, D } = disp.kd; const kn = disp.p.kdName;
  if (crossUp(K, D)) out.push({ tone: 'bull', text: `${kn} 黃金交叉（K=${f0(K[i])}）${K[i] < 30 ? '，且在低檔，訊號更強' : ''}` });
  else if (crossDn(K, D)) out.push({ tone: 'bear', text: `${kn} 死亡交叉（K=${f0(K[i])}）${K[i] > 70 ? '，且在高檔，訊號更強' : ''}` });
  else if (p(K[i])) {
    if (K[i] > 80) out.push({ tone: 'bear-weak', text: `K 值 ${f0(K[i])} 在 80 以上，高檔鈍化或過熱` });
    else if (K[i] < 20) out.push({ tone: 'bull-weak', text: `K 值 ${f0(K[i])} 在 20 以下，低檔超賣` });
  }

  // 布林
  const b = disp.boll;
  if (p(b.upper[i])) {
    if (c > b.upper[i]) out.push({ tone: 'bull-weak', text: '收盤突破布林上軌：強勢，但也可能過熱' });
    else if (c < b.lower[i]) out.push({ tone: 'bear-weak', text: '收盤跌破布林下軌：弱勢，但也可能超跌' });
    const width = (b.upper[i] - b.lower[i]) / b.mid[i];
    const w0 = p(b.upper[i - 20]) ? (b.upper[i - 20] - b.lower[i - 20]) / b.mid[i - 20] : null;
    if (w0 && width < w0 * 0.6) out.push({ tone: 'neutral', text: '布林通道收窄（壓縮），可能即將出現大行情' });
  }

  // 成交量、通道突破（固定參數）
  if (p(ind.volMa20[i]) && candles[i].volume > ind.volMa20[i] * 2) {
    const up = candles[i].close >= candles[i].open;
    out.push({ tone: up ? 'bull' : 'bear', text: `爆量（20 日均量 ${(candles[i].volume / ind.volMa20[i]).toFixed(1)} 倍）${up ? '收紅，買盤積極' : '收黑，賣壓沉重'}` });
  }
  const dn = ind.don20;
  if (p(dn.upper[i - 1]) && c > dn.upper[i - 1]) out.push({ tone: 'bull', text: '創 20 根 K 線新高：突破訊號' });
  else if (p(dn.lower[i - 1]) && c < dn.lower[i - 1]) out.push({ tone: 'bear', text: '創 20 根 K 線新低：破底訊號' });
  return out;
}
