// 資料層：載入各週期 K 線、時間軸換算、合成較大週期與「尚未收完」的 K 棒
// 時間一律用 UTC 秒；畫圖時才依市場時區換算顯示。

export const TF = {
  '1m': { step: '1 分鐘', sec: 60, label: '1分', long: '1 分K', binance: '1m' },
  '5m': { step: '5 分鐘', sec: 300, label: '5分', long: '5 分K', binance: '5m' },
  '15m': { step: '15 分鐘', sec: 900, label: '15分', long: '15 分K', binance: '15m' },
  '1h': { step: '1 小時', sec: 3600, label: '1時', long: '1 小時K', binance: '1h' },
  '4h': { step: '4 小時', sec: 14400, label: '4時', long: '4 小時K', binance: '4h' },
  '1d': { step: '1 天', sec: 86400, label: '日', long: '日K', binance: '1d' },
  '1w': { step: '1 週', sec: 604800, label: '週', long: '週K', binance: '1w' },
};
export const TF_ORDER = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'];

// 對戰時長：base = 每按一次「下一步」推進的時間；view = 開局預設看的 K 線週期
export const DURATIONS = {
  day: { label: '1 天', sub: '當沖', days: 1, base: { crypto: '15m', stock: '5m' }, view: { crypto: '15m', stock: '5m' } },
  half: { label: '半個月', sub: '短線', days: 15, base: { crypto: '4h', stock: '1h' }, view: { crypto: '4h', stock: '1h' } },
  month: { label: '1 個月', sub: '波段', days: 30, base: { crypto: '4h', stock: '1h' }, view: { crypto: '4h', stock: '1h' } },
  q: { label: '3 個月', sub: '中期', days: 91, base: { crypto: '1d', stock: '1d' }, view: { crypto: '1d', stock: '1d' } },
  half_y: { label: '半年', sub: '長期', days: 182, base: { crypto: '1d', stock: '1d' }, view: { crypto: '1d', stock: '1d' } },
};
const kindOf = (asset) => (asset.market === 'crypto' ? 'crypto' : 'stock');
export const baseTf = (asset, dur) => DURATIONS[dur].base[kindOf(asset)];

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

let manifestCache = null;
export async function loadManifest() {
  if (manifestCache) return manifestCache;
  const res = await fetch('data/manifest.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('無法載入資料清單');
  manifestCache = await res.json();
  return manifestCache;
}

// ---------- 時區 ----------
const nyCache = new Map();
function nyOffset(t) {
  const day = Math.floor(t / 86400);
  if (nyCache.has(day)) return nyCache.get(day);
  const d = new Date(t * 1000);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(d).map((x) => [x.type, x.value]));
  const local = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute) / 1000;
  const off = Math.round((local - t) / 60) * 60;
  nyCache.set(day, off);
  return off;
}
// 回傳 (utc 秒) => 顯示用偏移秒數。加密貨幣用玩家所在時區（同幣安 App），股票用交易所時區（同看盤軟體）
export function tzOffsetFn(asset) {
  if (asset.market === 'tw') return () => 8 * 3600;
  if (asset.market === 'us') return nyOffset;
  return (t) => -new Date(t * 1000).getTimezoneOffset() * 60;
}

// ---------- 合成 ----------
function aggregate(rows, keyFn) {
  const out = []; let cur = null, curKey = null;
  for (const r of rows) {
    const k = keyFn(r[0]);
    if (k !== curKey) { if (cur) out.push(cur); cur = [r[0], r[1], r[2], r[3], r[4], r[5]]; curKey = k; }
    else { cur[2] = Math.max(cur[2], r[2]); cur[3] = Math.min(cur[3], r[3]); cur[4] = r[4]; cur[5] += r[5]; }
  }
  if (cur) out.push(cur);
  return out;
}
const weekKey = (off) => (t) => { const d = Math.floor((t + off(t)) / 86400); return d - ((d + 3) % 7); };

// ---------- 來源 ----------
const fileCache = new Map();
async function loadFile(path) {
  if (!fileCache.has(path)) {
    fileCache.set(path, (async () => {
      const res = await fetch(`data/${path}`);
      if (!res.ok) throw new Error(`找不到資料 ${path}`);
      return res.json();
    })());
  }
  try { return await fileCache.get(path); } catch (e) { fileCache.delete(path); throw e; }
}

async function binanceRange(symbol, tf, from, to) {
  let out = []; let start = from * 1000;
  for (let page = 0; page < 8; page++) {
    const url = `https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${TF[tf].binance}&limit=1000&startTime=${start}&endTime=${to * 1000}`;
    const res = await withTimeout(fetch(url), 10000);
    if (!res.ok) throw new Error('幣安 API ' + res.status);
    const rows = await res.json();
    if (!rows.length) break;
    out = out.concat(rows.map((k) => [Math.floor(k[0] / 1000), +k[1], +k[2], +k[3], +k[4], +k[5]]));
    if (rows.length < 1000) break;
    start = rows[rows.length - 1][0] + 1;
  }
  return out;
}

// 這檔標的「有存檔」的週期與範圍
function storedTfs(asset) { return asset.timeframes || {}; }

// 每個週期的資料從哪裡來
function plan(asset, tf) {
  if (asset.src?.type === 'binance') return { kind: 'live' };
  const st = storedTfs(asset);
  if (st[tf]) return { kind: 'file', tf };
  if (tf === '15m' && st['5m']) return { kind: 'agg', from: '5m' };
  if (tf === '1w' && st['1d']) return { kind: 'agg', from: '1d' };
  return null;
}

// 判斷某個週期在這個時間窗是否拿得到資料
export function tfAvailable(asset, tf, ws, we) {
  const p = plan(asset, tf);
  if (!p) return false;
  const sec = TF[tf].sec;
  if (p.kind === 'live') return tf === '1d' || tf === '1w' || (we - ws) / sec + 600 <= 7000;
  const st = storedTfs(asset)[p.kind === 'file' ? p.tf : p.from];
  return st.from <= ws && st.to >= we - TF[p.kind === 'file' ? p.tf : p.from].sec * 2;
}

// 取得某週期在 [from, to] 之間的 K 線（rows：[t,o,h,l,c,v]）
const rangeCache = new Map();
export async function getRows(asset, tf, from, to) {
  const key = `${asset.id}|${tf}|${from}|${to}`;
  if (rangeCache.has(key)) return rangeCache.get(key);
  const p = plan(asset, tf);
  if (!p) throw new Error(`${asset.name} 沒有 ${TF[tf].long} 資料`);
  let rows;
  if (p.kind === 'live') {
    try {
      // 日K、週K 從上市第一天抓起，指標與看盤軟體完全一致
      const f = tf === '1d' || tf === '1w' ? 0 : from;
      rows = await binanceRange(asset.src.symbol, tf, f, to);
    } catch (e) {
      const st = storedTfs(asset);
      if (tf === '1d' && st['1d']) rows = await loadFile(st['1d'].file);
      else if (tf === '1w' && st['1d']) rows = aggregate(await loadFile(st['1d'].file), weekKey(() => 0));
      else throw new Error('連不上幣安 API，請稍後再試或改玩「3 個月／半年」');
    }
  } else if (p.kind === 'file') {
    rows = await loadFile(storedTfs(asset)[tf].file);
  } else {
    const src = await loadFile(storedTfs(asset)[p.from].file);
    rows = p.from === '5m' ? aggregate(src, (t) => Math.floor(t / 900)) : aggregate(src, weekKey(asset.market === 'crypto' ? () => 0 : tzOffsetFn(asset)));
  }
  // 台股成交量：股 → 張
  if (asset.market === 'tw' && !asset.id.startsWith('^')) rows = rows.map((r) => [r[0], r[1], r[2], r[3], r[4], r[5] / 1000]);
  rows = rows.filter((r) => r[0] <= to);
  rangeCache.set(key, rows);
  return rows;
}
export function clearRangeCache() { rangeCache.clear(); }

// 可以選的時間範圍（UTC 秒）
export function coverage(asset, tf) {
  const now = Math.floor(Date.now() / 1000);
  const st = storedTfs(asset);
  if (asset.src?.type === 'binance') return { from: st['1d']?.from ?? now - 86400 * 1500, to: now };
  const p = plan(asset, tf);
  if (!p) return null;
  const s = st[p.kind === 'file' ? p.tf : p.from];
  return s ? { from: s.from, to: s.to } : null;
}

export const toCandles = (rows) => rows.map((r) => ({ time: r[0], open: r[1], high: r[2], low: r[3], close: r[4], volume: r[5] }));
