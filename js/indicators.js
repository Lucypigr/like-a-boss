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
