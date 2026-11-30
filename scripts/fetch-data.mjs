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

// 標的清單：[代號, 中文名稱, 圖示, 分類]
const BINANCE = [
  ['BTC', '比特幣', '₿', '主流幣'], ['ETH', '以太坊', 'Ξ', '主流幣'], ['BNB', '幣安幣', '🔶', '平台幣'], ['SOL', 'Solana', '◎', '公鏈'],
  ['DOGE', '狗狗幣', '🐕', '迷因幣'], ['SHIB', '柴犬幣', '🐶', '迷因幣'], ['PEPE', '佩佩蛙', '🐸', '迷因幣'], ['WIF', 'dogwifhat', '🧢', '迷因幣'],
  ['TRX', '波場', '🔺', '公鏈'], ['LINK', 'Chainlink', '🔗', 'DeFi'], ['SUI', 'Sui', '💧', '公鏈'], ['APT', 'Aptos', '🅰️', '公鏈'],
  ['ARB', 'Arbitrum', '🔵', 'Layer2'], ['NEAR', 'NEAR', '🌐', '公鏈'], ['INJ', 'Injective', '💉', 'DeFi'], ['FET', 'Fetch.ai', '🤖', 'AI 幣'],
  ['RENDER', 'Render', '🎨', 'AI 幣'], ['PENDLE', 'Pendle', '⏳', 'DeFi'],
];
const OKX = [
  ['OKB', 'OKB', '⭕', '平台幣'], ['XRP', '瑞波幣', '✕', '主流幣'], ['SAND', 'The Sandbox', '🏖️', '遊戲幣'], ['POL', 'Polygon', '🟪', 'Layer2'], ['ETC', '以太經典', '🟢', '公鏈'],
  ['OP', 'Optimism', '🔴', 'Layer2'], ['ATOM', 'Cosmos', '⚛️', '公鏈'], ['HBAR', 'Hedera', 'ℏ', '公鏈'],
];
const COINBASE = [
  ['LTC', '萊特幣', 'Ł', '主流幣'], ['AVAX', 'Avalanche', '🏔️', '公鏈'], ['UNI', 'Uniswap', '🦄', 'DeFi'], ['AAVE', 'Aave', '👻', 'DeFi'],
  ['BCH', '比特幣現金', '💵', '主流幣'], ['FIL', 'Filecoin', '📁', '儲存'],
];
const KRAKEN = [
  ['ADA', '艾達幣', '₳', '公鏈'], ['DOT', '波卡', '●', '公鏈'], ['XLM', '恆星幣', '✨', '支付'], ['XMR', '門羅幣', '🕶️', '隱私幣'],
];
const US = [
  ['AAPL', '蘋果', '🍎', '科技巨頭'], ['MSFT', '微軟', '🪟', '科技巨頭'], ['NVDA', '輝達', '🟩', '科技巨頭'], ['GOOGL', 'Alphabet', '🔍', '科技巨頭'],
  ['AMZN', '亞馬遜', '📦', '科技巨頭'], ['META', 'Meta', '♾️', '科技巨頭'], ['TSLA', '特斯拉', '🚗', '科技巨頭'],
  ['AVGO', '博通', '📡', '半導體'], ['AMD', '超微', '🔴', '半導體'], ['TSM', '台積電 ADR', '🔷', '半導體'], ['ASML', '艾司摩爾', '🔬', '半導體'],
  ['INTC', '英特爾', '💠', '半導體'], ['QCOM', '高通', '📶', '半導體'], ['MU', '美光', '💾', '半導體'], ['ARM', '安謀', '💪', '半導體'], ['SMCI', '美超微', '🖥️', '半導體'],
  ['NFLX', '網飛', '🎬', '軟體網路'], ['ORCL', '甲骨文', '🗄️', '軟體網路'], ['CRM', 'Salesforce', '☁️', '軟體網路'], ['ADBE', 'Adobe', '🅰️', '軟體網路'],
  ['PLTR', 'Palantir', '👁️', '軟體網路'], ['UBER', 'Uber', '🚕', '軟體網路'], ['SHOP', 'Shopify', '🛍️', '軟體網路'], ['COIN', 'Coinbase', '🪙', '軟體網路'], ['MSTR', '微策略', '🧠', '軟體網路'],
  ['JPM', '摩根大通', '🏦', '金融'], ['BAC', '美國銀行', '🏛️', '金融'], ['GS', '高盛', '💼', '金融'], ['V', 'Visa', '💳', '金融'], ['MA', '萬事達卡', '🟠', '金融'], ['BRK-B', '波克夏', '👴', '金融'],
  ['KO', '可口可樂', '🥤', '消費'], ['PEP', '百事', '🧃', '消費'], ['MCD', '麥當勞', '🍔', '消費'], ['SBUX', '星巴克', '☕', '消費'], ['NKE', 'Nike', '👟', '消費'],
  ['DIS', '迪士尼', '🏰', '消費'], ['WMT', '沃爾瑪', '🛒', '消費'], ['COST', '好市多', '🏬', '消費'],
  ['LLY', '禮來', '💊', '醫療能源'], ['JNJ', '嬌生', '🩹', '醫療能源'], ['PFE', '輝瑞', '💉', '醫療能源'], ['XOM', '埃克森美孚', '🛢️', '醫療能源'], ['CVX', '雪佛龍', '⛽', '醫療能源'], ['BA', '波音', '✈️', '醫療能源'],
  ['SPY', '標普500 ETF', '🇺🇸', 'ETF'], ['QQQ', '那斯達克100 ETF', '💻', 'ETF'], ['DIA', '道瓊 ETF', '🏛️', 'ETF'], ['IWM', '羅素2000 ETF', '🏘️', 'ETF'],
  ['SOXX', '半導體 ETF', '🔌', 'ETF'], ['TQQQ', '三倍那斯達克 ETF', '🚀', 'ETF'], ['ARKK', '方舟創新 ETF', '🛸', 'ETF'], ['GLD', '黃金 ETF', '🥇', 'ETF'], ['TLT', '20年美債 ETF', '📜', 'ETF'],
];
const TW = [
  ['2330', '台積電', '🔷', '半導體'], ['2454', '聯發科', '📱', '半導體'], ['2303', '聯電', '🔹', '半導體'], ['3711', '日月光投控', '🧩', '半導體'],
  ['2379', '瑞昱', '🔊', '半導體'], ['3034', '聯詠', '🖼️', '半導體'], ['2408', '南亞科', '💾', '半導體'], ['3661', '世芯-KY', '🧠', '半導體'],
  ['3443', '創意', '💡', '半導體'], ['5347', '世界', '🌏', '半導體', 'TWO'], ['6488', '環球晶', '🟣', '半導體', 'TWO'],
  ['2317', '鴻海', '🏭', '電子AI'], ['2382', '廣達', '🖥️', '電子AI'], ['3231', '緯創', '🔧', '電子AI'], ['6669', '緯穎', '🗄️', '電子AI'],
  ['2308', '台達電', '⚡', '電子AI'], ['2357', '華碩', '💻', '電子AI'], ['2353', '宏碁', '🖱️', '電子AI'], ['2376', '技嘉', '🎮', '電子AI'],
  ['2345', '智邦', '🔌', '電子AI'], ['3017', '奇鋐', '🌀', '電子AI'], ['3008', '大立光', '🔭', '電子AI'], ['2327', '國巨', '🔋', '電子AI'], ['2395', '研華', '📟', '電子AI'],
  ['2881', '富邦金', '🏦', '金融'], ['2882', '國泰金', '🌳', '金融'], ['2891', '中信金', '💳', '金融'], ['2886', '兆豐金', '🏛️', '金融'],
  ['2884', '玉山金', '⛰️', '金融'], ['2892', '第一金', '1️⃣', '金融'], ['5880', '合庫金', '🤝', '金融'],
  ['2603', '長榮', '🚢', '航運'], ['2609', '陽明', '⛴️', '航運'], ['2615', '萬海', '🌊', '航運'], ['2618', '長榮航', '✈️', '航運'], ['2610', '華航', '🛫', '航運'],
  ['1301', '台塑', '🧪', '傳產'], ['1303', '南亞', '🧵', '傳產'], ['2002', '中鋼', '🔩', '傳產'], ['1216', '統一', '🍜', '傳產'],
  ['2912', '統一超', '🏪', '傳產'], ['2412', '中華電', '📞', '傳產'], ['2207', '和泰車', '🚙', '傳產'], ['9910', '豐泰', '👟', '傳產'],
  ['0050', '元大台灣50', '🇹🇼', 'ETF'], ['006208', '富邦台50', '🎌', 'ETF'], ['0056', '元大高股息', '💰', 'ETF'], ['00878', '國泰永續高股息', '🌱', 'ETF'],
  ['00919', '群益台灣精選高息', '🎯', 'ETF'], ['00631L', '元大台灣50正2', '🚀', 'ETF'],
];

export const ASSETS = [
  ...BINANCE.map(([s, name, icon, cat]) => ({ id: `${s}USDT`, name, ticker: `${s}/USDT`, market: 'crypto', exchange: 'Binance', icon, cat, src: { type: 'binance', symbol: `${s}USDT` } })),
  ...OKX.map(([s, name, icon, cat]) => ({ id: `${s}-USDT`, name, ticker: `${s}/USDT`, market: 'crypto', exchange: 'OKX', icon, cat, src: { type: 'okx', symbol: `${s}-USDT` } })),
  ...COINBASE.map(([s, name, icon, cat]) => ({ id: `${s}-USD`, name, ticker: `${s}/USD`, market: 'crypto', exchange: 'Coinbase', icon, cat, src: { type: 'coinbase', symbol: `${s}-USD` } })),
  ...KRAKEN.map(([s, name, icon, cat]) => ({ id: `${s}USD`, name, ticker: `${s}/USD`, market: 'crypto', exchange: 'Kraken', icon, cat, src: { type: 'kraken', symbol: `${s}USD` } })),
  ...US.map(([s, name, icon, cat]) => ({ id: s, name, ticker: s, market: 'us', exchange: cat === 'ETF' ? 'NYSE Arca / NASDAQ' : 'NYSE / NASDAQ', icon, cat, src: { type: 'yahoo', symbol: s } })),
  { id: '^TWII', name: '加權指數', ticker: 'TAIEX', market: 'tw', exchange: 'TWSE', icon: '📈', cat: 'ETF', src: { type: 'yahoo', symbol: '^TWII' } },
  ...TW.map(([s, name, icon, cat, ex = 'TW']) => ({ id: `${s}.${ex}`, name, ticker: s, market: 'tw', exchange: ex === 'TWO' ? '櫃買中心' : 'TWSE', icon, cat, src: { type: 'yahoo', symbol: `${s}.${ex}` } })),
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
  if (a < 0.01) return Number(v.toPrecision(6));
  const d = a >= 1000 ? 2 : a >= 1 ? 4 : 6;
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
    const entry = { id: a.id, name: a.name, ticker: a.ticker, market: a.market, exchange: a.exchange, icon: a.icon, cat: a.cat, src: a.src, timeframes: {} };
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
