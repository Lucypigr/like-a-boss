#!/usr/bin/env node
// 抓取真實市場 K 線資料並存成 data/*.json，供 GitHub Pages 靜態網站使用。
// 用法：node scripts/fetch-data.mjs
// 資料來源：加密貨幣以幣安為主（幣安未上架的才用 OKX、Kraken）、Yahoo Finance（美股、台股）
import { writeFile, readFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = join(ROOT, 'data');
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; kline-game-data/1.0)' };

// 標的清單：[代號, 中文名稱, 圖示, 分類]
const BINANCE = [
  ['BTC', '比特幣', '₿', '主流幣'], ['ETH', '以太坊', 'Ξ', '主流幣'], ['BNB', '幣安幣', '🔶', '平台幣'], ['SOL', 'Solana', '◎', '公鏈'],
  ['TRX', '波場', '🔺', '公鏈'], ['SUI', 'Sui', '💧', '公鏈'], ['APT', 'Aptos', '🅰️', '公鏈'], ['NEAR', 'NEAR', '🌐', '公鏈'],
  ['SEI', 'Sei', '🌊', '公鏈'], ['ICP', '網際網路電腦', '♾️', '公鏈'], ['ALGO', 'Algorand', '🔷', '公鏈'], ['VET', '唯鏈', '✔️', '公鏈'],
  ['EGLD', 'MultiversX', '❎', '公鏈'], ['S', 'Sonic', '🦔', '公鏈'], ['TIA', 'Celestia', '🪐', '公鏈'], ['KAVA', 'Kava', '🟥', '公鏈'],
  ['NEO', '小蟻', '🟩', '公鏈'], ['QTUM', '量子鏈', '⚛', '公鏈'], ['IOTA', 'IOTA', '🔘', '公鏈'], ['ZIL', 'Zilliqa', '🔹', '公鏈'],
  ['ONE', 'Harmony', '1️⃣', '公鏈'], ['ROSE', 'Oasis', '🌹', '公鏈'], ['CFX', 'Conflux 樹圖', '🌲', '公鏈'], ['KSM', 'Kusama', '🐦', '公鏈'],
  ['ARB', 'Arbitrum', '🔵', 'Layer2'], ['STRK', 'Starknet', '🌌', 'Layer2'], ['IMX', 'Immutable', '🎮', 'Layer2'], ['ZK', 'ZKsync', '🔐', 'Layer2'],
  ['STX', 'Stacks', '🧱', 'Layer2'],
  ['DOGE', '狗狗幣', '🐕', '迷因幣'], ['SHIB', '柴犬幣', '🐶', '迷因幣'], ['PEPE', '佩佩蛙', '🐸', '迷因幣'], ['WIF', 'dogwifhat', '🧢', '迷因幣'],
  ['BONK', 'Bonk', '🦴', '迷因幣'], ['FLOKI', 'Floki', '⛵', '迷因幣'], ['BOME', 'Book of Meme', '📖', '迷因幣'], ['PEOPLE', 'ConstitutionDAO', '📜', '迷因幣'],
  ['TRUMP', 'Official Trump', '🇺🇸', '迷因幣'], ['PENGU', 'Pudgy Penguins', '🐧', '迷因幣'], ['NOT', 'Notcoin', '🪙', '迷因幣'], ['LUNC', 'Terra Classic', '🌙', '迷因幣'],
  ['LINK', 'Chainlink', '🔗', 'DeFi'], ['INJ', 'Injective', '💉', 'DeFi'], ['PENDLE', 'Pendle', '⏳', 'DeFi'], ['LDO', 'Lido', '🌊', 'DeFi'],
  ['CRV', 'Curve', '➰', 'DeFi'], ['RUNE', 'THORChain', '⚡', 'DeFi'], ['JUP', 'Jupiter', '🪐', 'DeFi'], ['ENA', 'Ethena', '🟣', 'DeFi'],
  ['ONDO', 'Ondo', '🏛️', 'DeFi'], ['DYDX', 'dYdX', '📉', 'DeFi'], ['CAKE', 'PancakeSwap', '🥞', 'DeFi'], ['SNX', 'Synthetix', '🧪', 'DeFi'],
  ['COMP', 'Compound', '🏦', 'DeFi'], ['1INCH', '1inch', '🦄', 'DeFi'], ['SUSHI', 'SushiSwap', '🍣', 'DeFi'], ['YFI', 'yearn.finance', '💙', 'DeFi'],
  ['JTO', 'Jito', '🔥', 'DeFi'], ['PYTH', 'Pyth', '🔮', 'DeFi'], ['GRT', 'The Graph', '📊', 'DeFi'],
  ['FET', 'Fetch.ai', '🤖', 'AI 幣'], ['RENDER', 'Render', '🎨', 'AI 幣'], ['TAO', 'Bittensor', '🧠', 'AI 幣'], ['WLD', 'Worldcoin', '👁️', 'AI 幣'],
  ['VIRTUAL', 'Virtuals', '🕹️', 'AI 幣'], ['JASMY', 'JasmyCoin', '📱', 'AI 幣'],
  ['AXS', 'Axie Infinity', '🐲', '遊戲幣'], ['MANA', 'Decentraland', '🏙️', '遊戲幣'], ['GALA', 'Gala', '🎪', '遊戲幣'], ['APE', 'ApeCoin', '🦍', '遊戲幣'],
  ['CHZ', 'Chiliz', '⚽', '遊戲幣'], ['ENS', 'ENS 域名', '🔤', '其他'], ['THETA', 'Theta', '📺', '其他'], ['ZEC', '大零幣', '🛡️', '隱私幣'],
  ['DASH', '達世幣', '💨', '隱私幣'], ['ORDI', 'ORDI 銘文', '🔶', '其他'], ['ZRO', 'LayerZero', '0️⃣', '其他'], ['ID', 'SPACE ID', '🆔', '其他'],
  // 原本取自其他交易所、幣安也有上架的幣，統一改用幣安資料
  ['XRP', '瑞波幣', '✕', '主流幣'],
  ['ETC', '以太經典', '🟢', '公鏈'],
  ['OP', 'Optimism', '🔴', 'Layer2'],
  ['ATOM', 'Cosmos', '⚛️', '公鏈'],
  ['HBAR', 'Hedera', 'ℏ', '公鏈'],
  ['SAND', 'The Sandbox', '🏖️', '遊戲幣'],
  ['POL', 'Polygon', '🟪', 'Layer2'],
  ['HYPE', 'Hyperliquid', '💚', 'DeFi'],
  ['LTC', '萊特幣', 'Ł', '主流幣'],
  ['AVAX', 'Avalanche', '🏔️', '公鏈'],
  ['UNI', 'Uniswap', '🦄', 'DeFi'],
  ['AAVE', 'Aave', '👻', 'DeFi'],
  ['BCH', '比特幣現金', '💵', '主流幣'],
  ['FIL', 'Filecoin', '📁', '儲存'],
  ['XTZ', 'Tezos', 'ꜩ', '公鏈'],
  ['ADA', '艾達幣', '₳', '公鏈'],
  ['DOT', '波卡', '●', '公鏈'],
  ['XLM', '恆星幣', '✨', '支付'],
];
const OKX = [
  ['OKB', 'OKB', '⭕', '平台幣'],
  ['CRO', 'Cronos', '🦁', '平台幣'],
];
const COINBASE = [
];
const KRAKEN = [
  ['XMR', '門羅幣', '🕶️', '隱私幣'],
  ['KAS', 'Kaspa', '🐾', '公鏈'],
  ['TON', 'Toncoin', '💎', '公鏈'],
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
// 台股不必標上市或上櫃，腳本會自動先試 .TW 再試 .TWO
const TW = [
  // 半導體
  ['2330', '台積電', '🔷', '半導體'], ['2454', '聯發科', '📱', '半導體'], ['2303', '聯電', '🔹', '半導體'], ['3711', '日月光投控', '🧩', '半導體'],
  ['2379', '瑞昱', '🔊', '半導體'], ['3034', '聯詠', '🖼️', '半導體'], ['2408', '南亞科', '💾', '半導體'], ['3661', '世芯-KY', '🧠', '半導體'],
  ['3443', '創意', '💡', '半導體'], ['5347', '世界', '🌏', '半導體'], ['6488', '環球晶', '🟣', '半導體'], ['2344', '華邦電', '🧮', '半導體'],
  ['2337', '旺宏', '📀', '半導體'], ['6770', '力積電', '🔋', '半導體'], ['3529', '力旺', '🔑', '半導體'], ['5274', '信驊', '🖧', '半導體'],
  ['8299', '群聯', '💽', '半導體'], ['2449', '京元電子', '🧪', '半導體'], ['6239', '力成', '📦', '半導體'], ['3105', '穩懋', '📶', '半導體'],
  ['6415', '矽力*-KY', '🔆', '半導體'], ['4966', '譜瑞-KY', '🎼', '半導體'], ['3035', '智原', '🧭', '半導體'], ['6147', '頎邦', '🔲', '半導體'],
  ['3374', '精材', '🔍', '半導體'], ['6515', '穎崴', '📍', '半導體'], ['3131', '弘塑', '🛠️', '半導體'], ['3583', '辛耘', '🧽', '半導體'],
  ['6223', '旺矽', '📌', '半導體'], ['5483', '中美晶', '💠', '半導體'], ['2441', '超豐', '🔳', '半導體'], ['3016', '嘉晶', '🔸', '半導體'],
  // 電子 / AI 伺服器
  ['2317', '鴻海', '🏭', '電子AI'], ['2382', '廣達', '🖥️', '電子AI'], ['3231', '緯創', '🔧', '電子AI'], ['6669', '緯穎', '🗄️', '電子AI'],
  ['2308', '台達電', '⚡', '電子AI'], ['2357', '華碩', '💻', '電子AI'], ['2353', '宏碁', '🖱️', '電子AI'], ['2376', '技嘉', '🎮', '電子AI'],
  ['2377', '微星', '🐉', '電子AI'], ['2356', '英業達', '🧰', '電子AI'], ['2324', '仁寶', '📒', '電子AI'], ['4938', '和碩', '🔩', '電子AI'],
  ['2345', '智邦', '🔌', '電子AI'], ['3017', '奇鋐', '🌀', '電子AI'], ['3324', '雙鴻', '❄️', '電子AI'], ['3653', '健策', '🧊', '電子AI'],
  ['2059', '川湖', '🛤️', '電子AI'], ['8210', '勤誠', '🗃️', '電子AI'], ['3665', '貿聯-KY', '🧵', '電子AI'], ['3533', '嘉澤', '🔗', '電子AI'],
  ['2383', '台光電', '🟫', '電子AI'], ['2368', '金像電', '🟨', '電子AI'], ['3037', '欣興', '🟩', '電子AI'], ['8046', '南電', '🟦', '電子AI'],
  ['3189', '景碩', '🟪', '電子AI'], ['6274', '台燿', '🟧', '電子AI'], ['3008', '大立光', '🔭', '電子AI'], ['3406', '玉晶光', '👓', '電子AI'],
  ['2327', '國巨', '🔋', '電子AI'], ['2492', '華新科', '🧲', '電子AI'], ['2395', '研華', '📟', '電子AI'], ['2301', '光寶科', '💡', '電子AI'],
  ['2385', '群光', '⌨️', '電子AI'], ['2360', '致茂', '📏', '電子AI'], ['2474', '可成', '🔨', '電子AI'], ['3481', '群創', '📺', '電子AI'],
  ['2409', '友達', '🖥', '電子AI'], ['6176', '瑞儀', '🔦', '電子AI'], ['8069', '元太', '📖', '電子AI'], ['2498', '宏達電', '🥽', '電子AI'],
  ['3045', '台灣大', '📞', '電子AI'], ['4904', '遠傳', '📲', '電子AI'], ['2412', '中華電', '☎️', '電子AI'],
  // 重電綠能
  ['1519', '華城', '🔌', '重電綠能'], ['1513', '中興電', '⚡', '重電綠能'], ['1503', '士電', '🏗️', '重電綠能'], ['1504', '東元', '⚙️', '重電綠能'],
  ['1605', '華新', '🧶', '重電綠能'], ['1514', '亞力', '🔋', '重電綠能'], ['3708', '上緯投控', '🌀', '重電綠能'],
  // 金融
  ['2881', '富邦金', '🏦', '金融'], ['2882', '國泰金', '🌳', '金融'], ['2891', '中信金', '💳', '金融'], ['2886', '兆豐金', '🏛️', '金融'],
  ['2884', '玉山金', '⛰️', '金融'], ['2892', '第一金', '1️⃣', '金融'], ['5880', '合庫金', '🤝', '金融'], ['2885', '元大金', '📈', '金融'],
  ['2880', '華南金', '🌸', '金融'], ['2883', '凱基金', '🔑', '金融'], ['2887', '台新新光金', '🌟', '金融'], ['2890', '永豐金', '🍀', '金融'],
  ['5876', '上海商銀', '🏢', '金融'], ['2801', '彰銀', '🏤', '金融'], ['2834', '臺企銀', '🏪', '金融'], ['6005', '群益證', '📊', '金融'],
  // 航運 / 航空
  ['2603', '長榮', '🚢', '航運'], ['2609', '陽明', '⛴️', '航運'], ['2615', '萬海', '🌊', '航運'], ['2618', '長榮航', '✈️', '航運'],
  ['2610', '華航', '🛫', '航運'], ['2606', '裕民', '⚓', '航運'], ['2637', '慧洋-KY', '🛳️', '航運'], ['2605', '新興', '🚤', '航運'],
  ['2634', '漢翔', '🛩️', '航運'], ['2645', '長榮航太', '🔧', '航運'], ['2646', '星宇航空', '⭐', '航運'],
  // 傳產
  ['1301', '台塑', '🧪', '傳產'], ['1303', '南亞', '🧵', '傳產'], ['1326', '台化', '⚗️', '傳產'], ['6505', '台塑化', '🛢️', '傳產'],
  ['2002', '中鋼', '🔩', '傳產'], ['2014', '中鴻', '🏗️', '傳產'], ['1101', '台泥', '🧱', '傳產'], ['1102', '亞泥', '⛏️', '傳產'],
  ['1216', '統一', '🍜', '傳產'], ['2912', '統一超', '🏪', '傳產'], ['2207', '和泰車', '🚙', '傳產'], ['2201', '裕隆', '🚘', '傳產'],
  ['2105', '正新', '🛞', '傳產'], ['9910', '豐泰', '👟', '傳產'], ['9904', '寶成', '🥾', '傳產'], ['9921', '巨大', '🚴', '傳產'],
  ['9914', '美利達', '🚲', '傳產'], ['1402', '遠東新', '👕', '傳產'], ['1476', '儒鴻', '🩳', '傳產'], ['1477', '聚陽', '👗', '傳產'],
  ['1590', '亞德客-KY', '🔧', '傳產'], ['2049', '上銀', '⚙', '傳產'], ['2915', '潤泰全', '🏬', '傳產'], ['2542', '興富發', '🏢', '傳產'],
  ['5522', '遠雄', '🏘️', '傳產'], ['8454', '富邦媒', '🛍️', '傳產'],
  // 生技
  ['6446', '藥華藥', '💊', '生技'], ['1795', '美時', '💉', '生技'], ['6472', '保瑞', '🧬', '生技'], ['4743', '合一', '🌿', '生技'],
  ['1707', '葡萄王', '🍇', '生技'], ['4105', '東洋', '🧫', '生技'], ['4174', '浩鼎', '🔬', '生技'], ['6547', '高端疫苗', '🩺', '生技'],
  // 遊戲
  ['3293', '鈊象', '🎰', '遊戲'], ['5478', '智冠', '🕹️', '遊戲'], ['6180', '橘子', '🍊', '遊戲'], ['3546', '宇峻', '⚔️', '遊戲'],
  // ETF
  ['0050', '元大台灣50', '🇹🇼', 'ETF'], ['006208', '富邦台50', '🎌', 'ETF'], ['0052', '富邦科技', '💻', 'ETF'], ['0056', '元大高股息', '💰', 'ETF'],
  ['00878', '國泰永續高股息', '🌱', 'ETF'], ['00919', '群益台灣精選高息', '🎯', 'ETF'], ['00929', '復華台灣科技優息', '📅', 'ETF'], ['00940', '元大台灣價值高息', '💎', 'ETF'],
  ['00713', '元大台灣高息低波', '🛡️', 'ETF'], ['00692', '富邦公司治理', '⚖️', 'ETF'], ['00881', '國泰台灣5G+', '📶', 'ETF'], ['00891', '中信關鍵半導體', '🔌', 'ETF'],
  ['00892', '富邦台灣半導體', '🔋', 'ETF'], ['00631L', '元大台灣50正2', '🚀', 'ETF'], ['00632R', '元大台灣50反1', '🐻', 'ETF'], ['00675L', '富邦臺灣加權正2', '⏫', 'ETF'],
  ['00757', '統一FANG+', '🦷', 'ETF'], ['00646', '元大S&P500', '🇺🇸', 'ETF'], ['00662', '富邦NASDAQ', '💹', 'ETF'], ['00679B', '元大美債20年', '📜', 'ETF'],
  ['00635U', '元大S&P黃金', '🥇', 'ETF'], ['00642U', '元大S&P石油', '🛢️', 'ETF'],
];

export const ASSETS = [
  ...BINANCE.map(([s, name, icon, cat]) => ({ id: `${s}USDT`, name, ticker: `${s}/USDT`, market: 'crypto', exchange: 'Binance', icon, cat, src: { type: 'binance', symbol: `${s}USDT` } })),
  ...OKX.map(([s, name, icon, cat]) => ({ id: `${s}-USDT`, name, ticker: `${s}/USDT`, market: 'crypto', exchange: 'OKX', icon, cat, src: { type: 'okx', symbol: `${s}-USDT` } })),
  ...COINBASE.map(([s, name, icon, cat]) => ({ id: `${s}-USD`, name, ticker: `${s}/USD`, market: 'crypto', exchange: 'Coinbase', icon, cat, src: { type: 'coinbase', symbol: `${s}-USD` } })),
  ...KRAKEN.map(([s, name, icon, cat]) => ({ id: `${s}USD`, name, ticker: `${s}/USD`, market: 'crypto', exchange: 'Kraken', icon, cat, src: { type: 'kraken', symbol: `${s}USD` } })),
  ...US.map(([s, name, icon, cat]) => ({ id: s, name, ticker: s, market: 'us', exchange: cat === 'ETF' ? 'NYSE Arca / NASDAQ' : 'NYSE / NASDAQ', icon, cat, src: { type: 'yahoo', symbol: s } })),
  { id: '^TWII', name: '加權指數', ticker: 'TAIEX', market: 'tw', exchange: '指數', icon: '📈', cat: '指數', src: { type: 'yahoo', symbol: '^TWII' } },
  ...TW.map(([s, name, icon, cat]) => ({ id: `${s}.TW`, name, ticker: s, market: 'tw', exchange: '上市', icon, cat, src: { type: 'yahootw', symbol: s } })),
];

// 時間週期：日 K 全部都有；加密貨幣另有 4 小時 K
const twSuffix = new Map();
const ONLY = process.env.ONLY_TF ? process.env.ONLY_TF.split(',') : null;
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
    let out = [];
    let end = '';
    for (let page = 0; page < 2; page++) {
      const rows = await getJSON(`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=1000${end ? `&endTime=${end}` : ''}`);
      if (!rows.length) break;
      out = rows.concat(out);
      end = rows[0][0] - 1;
      if (rows.length < 1000) break;
      await sleep(100);
    }
    return out.map((k) => [Math.floor(k[0] / 1000), num(k[1]), num(k[2]), num(k[3]), num(k[4]), num(k[5])]);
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
  // 台股：先試上市 (.TW)，失敗再試上櫃 (.TWO)
  // 台股：先試上市 (.TW)，失敗再試上櫃 (.TWO)，判斷結果記下來給其他週期用
  async yahootw(code, tf) {
    const known = twSuffix.get(code);
    if (!known) {
      try {
        const rows = await fetchers.yahoo(`${code}.TW`, tf);
        if (rows.length) { twSuffix.set(code, '.TW'); rows.exchange = '上市'; return rows; }
      } catch {}
    }
    const suf = known || '.TWO';
    const rows = await fetchers.yahoo(`${code}${suf}`, tf);
    twSuffix.set(code, suf);
    rows.exchange = suf === '.TW' ? '上市' : '上櫃';
    return rows;
  },
  // 週 K 抓上市以來全部；日 K 抓 10 年；1 小時 K 抓 730 天；5 分 K 抓 60 天（Yahoo 提供的上限）
  async yahoo(symbol, tf = '1d') {
    // 週 K 用 period1=0 才會拿到真正的週線（range=max 會被 Yahoo 降成月線）
    const qs = { '1w': `period1=0&period2=${Math.floor(Date.now() / 1000)}&interval=1wk`, '1d': 'range=10y&interval=1d', '1h': 'range=730d&interval=60m', '5m': 'range=60d&interval=5m' }[tf];
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${qs}`;
    const j = await getJSON(url);
    const r = j.chart.result[0];
    const q = r.indicators.quote[0];
    const out = [];
    for (let i = 0; i < r.timestamp.length; i++) {
      const t = r.timestamp[i];
      if ([q.open[i], q.high[i], q.low[i], q.close[i]].some((v) => v == null)) continue;
      if (tf === '1h' || tf === '5m') {
        if (t % 300 !== 0) continue; // 盤中即時跳動的未完成 K 棒
        if (!q.volume[i] && q.high[i] === q.low[i]) continue; // 沒有成交的空 K 棒
      }
      out.push([t, q.open[i], q.high[i], q.low[i], q.close[i], q.volume[i] || 0]);
    }
    if (tf === '1h' || tf === '5m') out.pop(); // 最後一根可能還沒收完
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
  await mkdir(join(DATA_DIR, 'intraday'), { recursive: true });
  let oldManifest = { assets: [] };
  try { oldManifest = JSON.parse(await readFile(join(DATA_DIR, 'manifest.json'), 'utf8')); } catch {}
  const manifest = { updated: new Date().toISOString(), assets: [] };
  let ok = 0, fail = 0;

  for (const a of ASSETS) {
    // 幣安在瀏覽器即時抓任何週期，這裡只存日 K 當備援；其他交易所存日 K 與 4 小時 K；股票存日 K、1 小時、5 分
    const tfs = a.src.type === 'binance' ? ['1d'] : a.market === 'crypto' ? ['1d', '4h'] : ['1d', '1w', '1h', '5m'];
    const entry = { id: a.id, name: a.name, ticker: a.ticker, market: a.market, exchange: a.exchange, icon: a.icon, cat: a.cat, src: a.src, timeframes: {} };
    for (const tf of tfs) {
      // ONLY_TF=1w 之類：只更新指定週期，其他沿用既有資料
      if (ONLY && !ONLY.includes(tf)) {
        const prev = oldManifest.assets.find((x) => x.id === a.id);
        if (prev?.timeframes?.[tf]) { entry.timeframes[tf] = prev.timeframes[tf]; entry.exchange = prev.exchange; }
        continue;
      }
      const file = `${tf === '1d' || tf === '1w' || a.market === 'crypto' ? '' : 'intraday/'}${a.id.replace(/[^A-Za-z0-9.-]/g, '_')}_${tf}.json`;
      try {
        const raw = await fetchers[a.src.type](a.src.symbol, tf);
        if (raw.exchange) entry.exchange = raw.exchange;
        const rows = clean(raw);
        if (rows.length < (tf === '1d' ? 200 : 100)) throw new Error(`資料太少 (${rows.length})`);
        await writeFile(join(DATA_DIR, file), JSON.stringify(rows));
        entry.timeframes[tf] = { file, label: { '1w': '週K', '1d': '日K', '4h': '4小時K', '1h': '1小時K', '5m': '5分K' }[tf], count: rows.length, from: rows[0][0], to: rows[rows.length - 1][0] };
        console.log(`✔ ${a.id} ${tf}: ${rows.length} 根 K 線`);
        ok++;
      } catch (e) {
        fail++;
        console.warn(`✘ ${a.id} ${tf}: ${e.message}`);
        const prev = oldManifest.assets.find((x) => x.id === a.id);
        if (prev?.timeframes?.[tf]) { entry.timeframes[tf] = prev.timeframes[tf]; entry.exchange = prev.exchange; } // 保留舊資料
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
