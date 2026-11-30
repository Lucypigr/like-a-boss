// 載入 K 線資料：靜態 JSON（由 GitHub Actions 每日更新）+ 加密貨幣在瀏覽器端即時補最新資料
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

let manifestCache = null;
export async function loadManifest() {
  if (manifestCache) return manifestCache;
  const res = await fetch('data/manifest.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('無法載入資料清單');
  manifestCache = await res.json();
  return manifestCache;
}

const live = {
  // 幣安官方公開行情 API（與幣安 App 同一份資料）
  async binance(symbol, tf) {
    const res = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${tf === '4h' ? '4h' : '1d'}&limit=1000`);
    if (!res.ok) throw new Error(res.status);
    return (await res.json()).map((k) => [Math.floor(k[0] / 1000), +k[1], +k[2], +k[3], +k[4], +k[5]]);
  },
  async okx(symbol, tf) {
    const res = await fetch(`https://www.okx.com/api/v5/market/candles?instId=${symbol}&bar=${tf === '4h' ? '4H' : '1Dutc'}&limit=300`);
    if (!res.ok) throw new Error(res.status);
    return (await res.json()).data.map((k) => [Math.floor(+k[0] / 1000), +k[1], +k[2], +k[3], +k[4], +k[5]]).reverse();
  },
  async coinbase(symbol, tf) {
    const res = await fetch(`https://api.exchange.coinbase.com/products/${symbol}/candles?granularity=${tf === '4h' ? 21600 : 86400}`);
    if (!res.ok) throw new Error(res.status);
    return (await res.json()).map((k) => [k[0], k[3], k[2], k[1], k[4], k[5]]).reverse();
  },
};

// 回傳 { candles, source }
export async function loadCandles(asset, tf) {
  const meta = asset.timeframes[tf];
  let rows = [];
  try {
    const res = await fetch(`data/${meta.file}`);
    if (res.ok) rows = await res.json();
  } catch {}
  let source = `${asset.exchange} 歷史資料`;

  const fn = live[asset.src?.type];
  if (fn) {
    try {
      const fresh = await withTimeout(fn(asset.src.symbol, tf), 6000);
      if (fresh.length) {
        const map = new Map(rows.map((r) => [r[0], r]));
        for (const r of fresh) map.set(r[0], r);
        rows = [...map.values()].sort((a, b) => a[0] - b[0]);
        source = `${asset.exchange} 即時 API`;
      }
    } catch {}
  }
  if (rows.length < 150) throw new Error('資料不足');

  // 小時線：把時間換成玩家所在時區顯示（和幣安 App 一樣，台灣看到的 4 小時 K 是 08:00、12:00…）
  const shift = tf === '1d' ? 0 : -new Date().getTimezoneOffset() * 60;
  // 台股：成交量由「股」換算成看盤軟體慣用的「張」（1 張 = 1000 股）
  const volDiv = asset.market === 'tw' && !asset.id.startsWith('^') ? 1000 : 1;
  const candles = rows.map((r) => ({ time: r[0] + shift, open: r[1], high: r[2], low: r[3], close: r[4], volume: r[5] / volDiv }));
  return { candles, source };
}
