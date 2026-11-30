#!/usr/bin/env node
// 抓取真實市場 K 線資料並存成 data/*.json，供 GitHub Pages 靜態網站使用。
// 用法：node scripts/fetch-data.mjs
// 資料來源：Binance、OKX、Coinbase、Kraken（加密貨幣）、Yahoo Finance（美股、台股）
import { writeFile, readFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = join(ROOT, 'data');
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; kline-game-data/1.0)' };

export const ASSETS = [
  // ---- 加密貨幣 ----
  { id: 'BTCUSDT', name: '比特幣', ticker: 'BTC/USDT', market: 'crypto', exchange: 'Binance', icon: '₿', src: { type: 'binance', symbol: 'BTCUSDT' } },
  { id: 'ETHUSDT', name: '以太坊', ticker: 'ETH/USDT', market: 'crypto', exchange: 'Binance', icon: 'Ξ', src: { type: 'binance', symbol: 'ETHUSDT' } },
  { id: 'BNBUSDT', name: '幣安幣', ticker: 'BNB/USDT', market: 'crypto', exchange: 'Binance', icon: '🔶', src: { type: 'binance', symbol: 'BNBUSDT' } },
  { id: 'SOLUSDT', name: 'Solana', ticker: 'SOL/USDT', market: 'crypto', exchange: 'Binance', icon: '◎', src: { type: 'binance', symbol: 'SOLUSDT' } },
  { id: 'DOGEUSDT', name: '狗狗幣', ticker: 'DOGE/USDT', market: 'crypto', exchange: 'Binance', icon: '🐕', src: { type: 'binance', symbol: 'DOGEUSDT' } },
  { id: 'XRP-USDT', name: '瑞波幣', ticker: 'XRP/USDT', market: 'crypto', exchange: 'OKX', icon: '✕', src: { type: 'okx', symbol: 'XRP-USDT' } },
  { id: 'OKB-USDT', name: 'OKB', ticker: 'OKB/USDT', market: 'crypto', exchange: 'OKX', icon: '⭕', src: { type: 'okx', symbol: 'OKB-USDT' } },
  { id: 'LTC-USD', name: '萊特幣', ticker: 'LTC/USD', market: 'crypto', exchange: 'Coinbase', icon: 'Ł', src: { type: 'coinbase', symbol: 'LTC-USD' } },
  { id: 'AVAX-USD', name: 'Avalanche', ticker: 'AVAX/USD', market: 'crypto', exchange: 'Coinbase', icon: '🔺', src: { type: 'coinbase', symbol: 'AVAX-USD' } },
  { id: 'ADAUSD', name: '艾達幣', ticker: 'ADA/USD', market: 'crypto', exchange: 'Kraken', icon: '₳', src: { type: 'kraken', symbol: 'ADAUSD' } },
  { id: 'DOTUSD', name: '波卡', ticker: 'DOT/USD', market: 'crypto', exchange: 'Kraken', icon: '●', src: { type: 'kraken', symbol: 'DOTUSD' } },
  // ---- 美股 ----
  { id: 'AAPL', name: '蘋果', ticker: 'AAPL', market: 'us', exchange: 'NASDAQ', icon: '🍎', src: { type: 'yahoo', symbol: 'AAPL' } },
  { id: 'NVDA', name: '輝達', ticker: 'NVDA', market: 'us', exchange: 'NASDAQ', icon: '🟩', src: { type: 'yahoo', symbol: 'NVDA' } },
  { id: 'TSLA', name: '特斯拉', ticker: 'TSLA', market: 'us', exchange: 'NASDAQ', icon: '🚗', src: { type: 'yahoo', symbol: 'TSLA' } },
  { id: 'MSFT', name: '微軟', ticker: 'MSFT', market: 'us', exchange: 'NASDAQ', icon: '🪟', src: { type: 'yahoo', symbol: 'MSFT' } },
  { id: 'AMZN', name: '亞馬遜', ticker: 'AMZN', market: 'us', exchange: 'NASDAQ', icon: '📦', src: { type: 'yahoo', symbol: 'AMZN' } },
  { id: 'GOOGL', name: 'Alphabet', ticker: 'GOOGL', market: 'us', exchange: 'NASDAQ', icon: '🔍', src: { type: 'yahoo', symbol: 'GOOGL' } },
  { id: 'META', name: 'Meta', ticker: 'META', market: 'us', exchange: 'NASDAQ', icon: '♾️', src: { type: 'yahoo', symbol: 'META' } },
  { id: 'AMD', name: '超微', ticker: 'AMD', market: 'us', exchange: 'NASDAQ', icon: '🔴', src: { type: 'yahoo', symbol: 'AMD' } },
  { id: 'NFLX', name: '網飛', ticker: 'NFLX', market: 'us', exchange: 'NASDAQ', icon: '🎬', src: { type: 'yahoo', symbol: 'NFLX' } },
  { id: 'SPY', name: '標普500 ETF', ticker: 'SPY', market: 'us', exchange: 'NYSE Arca', icon: '🇺🇸', src: { type: 'yahoo', symbol: 'SPY' } },
  { id: 'QQQ', name: '那斯達克100 ETF', ticker: 'QQQ', market: 'us', exchange: 'NASDAQ', icon: '💻', src: { type: 'yahoo', symbol: 'QQQ' } },
  // ---- 台股 ----
  { id: '2330.TW', name: '台積電', ticker: '2330', market: 'tw', exchange: 'TWSE', icon: '🔷', src: { type: 'yahoo', symbol: '2330.TW' } },
  { id: '2317.TW', name: '鴻海', ticker: '2317', market: 'tw', exchange: 'TWSE', icon: '🏭', src: { type: 'yahoo', symbol: '2317.TW' } },
  { id: '2454.TW', name: '聯發科', ticker: '2454', market: 'tw', exchange: 'TWSE', icon: '📱', src: { type: 'yahoo', symbol: '2454.TW' } },
  { id: '2308.TW', name: '台達電', ticker: '2308', market: 'tw', exchange: 'TWSE', icon: '⚡', src: { type: 'yahoo', symbol: '2308.TW' } },
  { id: '2303.TW', name: '聯電', ticker: '2303', market: 'tw', exchange: 'TWSE', icon: '🔹', src: { type: 'yahoo', symbol: '2303.TW' } },
  { id: '2603.TW', name: '長榮', ticker: '2603', market: 'tw', exchange: 'TWSE', icon: '🚢', src: { type: 'yahoo', symbol: '2603.TW' } },
  { id: '2881.TW', name: '富邦金', ticker: '2881', market: 'tw', exchange: 'TWSE', icon: '🏦', src: { type: 'yahoo', symbol: '2881.TW' } },
  { id: '2412.TW', name: '中華電', ticker: '2412', market: 'tw', exchange: 'TWSE', icon: '📞', src: { type: 'yahoo', symbol: '2412.TW' } },
  { id: '3008.TW', name: '大立光', ticker: '3008', market: 'tw', exchange: 'TWSE', icon: '🔭', src: { type: 'yahoo', symbol: '3008.TW' } },
  { id: '0050.TW', name: '元大台灣50', ticker: '0050', market: 'tw', exchange: 'TWSE', icon: '🇹🇼', src: { type: 'yahoo', symbol: '0050.TW' } },
  { id: '^TWII', name: '加權指數', ticker: 'TAIEX', market: 'tw', exchange: 'TWSE', icon: '📈', src: { type: 'yahoo', symbol: '^TWII' } },
];

// 時間週期：日 K 全部都有；加密貨幣另有 4 小時 K
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJSON(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: UA });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      return await res.json();
    } catch (e) {
      lastErr = e;
      await sleep(1000 * (i + 1));
    }
  }
  throw lastErr;
}

// 統一格式：[timeSec, open, high, low, close, volume]
const num = (x) => Number(x);

const fetchers = {
  async binance(symbol, tf) {
    const interval = tf === '4h' ? '4h' : '1d';
    const rows = await getJSON(`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=1000`);
    return rows.map((k) => [Math.floor(k[0] / 1000), num(k[1]), num(k[2]), num(k[3]), num(k[4]), num(k[5])]);
  },
  async okx(symbol, tf) {
    const bar = tf === '4h' ? '4H' : '1Dutc';
    let out = [];
    let after = '';
    for (let page = 0; page < 10 && out.length < 1000; page++) {
      const url = `https://www.okx.com/api/v5/market/history-candles?instId=${symbol}&bar=${bar}&limit=100${after ? `&after=${after}` : ''}`;
      const j = await getJSON(url);
      const d = j.data || [];
      if (!d.length) break;
      out = out.concat(d);
      after = d[d.length - 1][0];
      await sleep(150);
    }
    return out.map((k) => [Math.floor(num(k[0]) / 1000), num(k[1]), num(k[2]), num(k[3]), num(k[4]), num(k[5])]).reverse();
  },
  async coinbase(symbol, tf) {
    const gran = tf === '4h' ? 21600 : 86400; // Coinbase 沒有 4h，用 6h 代替
    let out = [];
    let end = Math.floor(Date.now() / 1000);
    for (let page = 0; page < 4; page++) {
      const start = end - gran * 300;
      const url = `https://api.exchange.coinbase.com/products/${symbol}/candles?granularity=${gran}&start=${new Date(start * 1000).toISOString()}&end=${new Date(end * 1000).toISOString()}`;
      const d = await getJSON(url);
      if (!Array.isArray(d) || !d.length) break;
      out = out.concat(d);
      end = start;
      await sleep(250);
    }
    // Coinbase 格式：[time, low, high, open, close, volume]
    const m = new Map();
    for (const k of out) m.set(k[0], [k[0], k[3], k[2], k[1], k[4], k[5]]);
    return [...m.values()].sort((a, b) => a[0] - b[0]);
  },
  async kraken(symbol, tf) {
    const interval = tf === '4h' ? 240 : 1440;
    const j = await getJSON(`https://api.kraken.com/0/public/OHLC?pair=${symbol}&interval=${interval}`);
    const key = Object.keys(j.result).find((k) => k !== 'last');
    return j.result[key].map((k) => [k[0], num(k[1]), num(k[2]), num(k[3]), num(k[4]), num(k[6])]);
  },
  async yahoo(symbol) {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d`;
    const j = await getJSON(url);
    const r = j.chart.result[0];
    const q = r.indicators.quote[0];
    const out = [];
    for (let i = 0; i < r.timestamp.length; i++) {
      if ([q.open[i], q.high[i], q.low[i], q.close[i]].some((v) => v == null)) continue;
      out.push([r.timestamp[i], q.open[i], q.high[i], q.low[i], q.close[i], q.volume[i] || 0]);
    }
    return out;
  },
};

function sig(v) {
  // 保留有效位數以縮小檔案
  if (v === 0) return 0;
  const a = Math.abs(v);
  const d = a >= 1000 ? 2 : a >= 1 ? 4 : a >= 0.01 ? 6 : 8;
  return Number(v.toFixed(d));
}

function clean(rows) {
  const seen = new Set();
  return rows
    .filter((r) => r.every((v) => Number.isFinite(v)) && r[2] > 0 && !seen.has(r[0]) && seen.add(r[0]))
    .sort((a, b) => a[0] - b[0])
    .map((r) => [r[0], sig(r[1]), sig(r[2]), sig(r[3]), sig(r[4]), Math.round(r[5])]);
}

async function main() {
  await mkdir(DATA_DIR, { recursive: true });
  let oldManifest = { assets: [] };
  try { oldManifest = JSON.parse(await readFile(join(DATA_DIR, 'manifest.json'), 'utf8')); } catch {}
  const manifest = { updated: new Date().toISOString(), assets: [] };
  let ok = 0, fail = 0;

  for (const a of ASSETS) {
    const tfs = a.market === 'crypto' ? ['1d', '4h'] : ['1d'];
    const entry = { id: a.id, name: a.name, ticker: a.ticker, market: a.market, exchange: a.exchange, icon: a.icon, src: a.src, timeframes: {} };
    for (const tf of tfs) {
      const file = `${a.id.replace(/[^A-Za-z0-9.-]/g, '_')}_${tf}.json`;
      try {
        const rows = clean(await fetchers[a.src.type](a.src.symbol, tf));
        if (rows.length < 200) throw new Error(`資料太少 (${rows.length})`);
        await writeFile(join(DATA_DIR, file), JSON.stringify(rows));
        entry.timeframes[tf] = { file, label: tf === '1d' ? '日K' : a.src.type === 'coinbase' ? '6小時K' : '4小時K', count: rows.length, from: rows[0][0], to: rows[rows.length - 1][0] };
        console.log(`✔ ${a.id} ${tf}: ${rows.length} 根 K 線`);
        ok++;
      } catch (e) {
        fail++;
        console.warn(`✘ ${a.id} ${tf}: ${e.message}`);
        const prev = oldManifest.assets.find((x) => x.id === a.id);
        if (prev?.timeframes?.[tf]) entry.timeframes[tf] = prev.timeframes[tf]; // 保留舊資料
      }
      await sleep(200);
    }
    if (Object.keys(entry.timeframes).length) manifest.assets.push(entry);
  }
  await writeFile(join(DATA_DIR, 'manifest.json'), JSON.stringify(manifest, null, 1));
  console.log(`完成：成功 ${ok}，失敗 ${fail}，共 ${manifest.assets.length} 檔標的`);
  if (!manifest.assets.length) process.exit(1);
}

main();
