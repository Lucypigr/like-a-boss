import { loadManifest, getRows, toCandles, coverage, tfAvailable, tzOffsetFn, clearRangeCache, TF, TF_ORDER, DURATIONS, baseTf } from './data.js';
import { computeAll, computeDisplay, readDisplaySignals, PRESETS, DEFAULT_PRESET_BY_MARKET, normalizeParams } from './indicators.js';
import { Account, AI_TRADERS, AI_LEVELS, readChart, rng, feeModel, MMR } from './traders.js';
import { GameChart, priceFmt, volFmt, fmtLocal, COLORS } from './chart.js';
import { TOOLS, TOOL_GROUPS } from './drawings.js';
import { LESSONS, lessonHTML } from './lessons.js';
import { sfx, setSound } from './sound.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (v, d = 2) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(d)}%`;
const money = (v) => Math.round(v).toLocaleString('en-US');
const AI_MAP = Object.fromEntries(AI_TRADERS.map((a) => [a.id, a]));
const MARKET_NAME = { crypto: '加密貨幣', us: '美股', tw: '台股' };

// ---------------- 儲存 ----------------
const store = {
  get(k, def) { try { const v = localStorage.getItem('kboss:' + k); return v == null ? def : JSON.parse(v); } catch { return def; } },
  set(k, v) { try { localStorage.setItem('kboss:' + k, JSON.stringify(v)); } catch {} },
};
const settings = Object.assign({ colors: 'tw', sound: true, speed: 500, helper: true, magnet: true, preset: 'auto', custom: PRESETS.binance }, store.get('settings', {}));
const profile = Object.assign({ xp: 0, games: 0, wins: 0, best: null, ach: {}, history: [], markets: {}, tutorial: false, daily: {} }, store.get('profile', {}));
const saveSettings = () => store.set('settings', settings);
const saveProfile = () => store.set('profile', profile);

function applySettings() {
  document.body.classList.toggle('us-colors', settings.colors === 'us');
  setSound(settings.sound);
}
const cssVar = (n) => getComputedStyle(document.body).getPropertyValue(n).trim();

// ---------------- 指標參數 ----------------
function presetKey(market) { return settings.preset === 'auto' ? DEFAULT_PRESET_BY_MARKET[market] : settings.preset; }
function currentParams(market) {
  const k = presetKey(market);
  return k === 'custom' ? normalizeParams({ ...settings.custom, label: '自訂' }) : normalizeParams(PRESETS[k]);
}

// ---------------- 等級 ----------------
const TITLES = [[1, '🌱', '韭菜新手'], [3, '🐣', '小散戶'], [5, '⚡', '當沖客'], [8, '🏹', '波段獵人'], [12, '🎯', '操盤手'], [16, '💼', '基金經理'], [20, '🐺', '華爾街之狼'], [25, '👑', '股神']];
function levelInfo(xp) {
  let lv = 1, need = 100, rest = xp;
  while (rest >= need) { rest -= need; lv++; need = 100 + (lv - 1) * 40; }
  const t = [...TITLES].reverse().find((x) => lv >= x[0]);
  return { lv, rest, need, icon: t[1], title: t[2] };
}

const ACHIEVEMENTS = [
  ['first_game', '🎮', '初次上陣', '完成第一場對戰'],
  ['first_win', '🥇', '冠軍滋味', '拿下第一名'],
  ['beat_monkey', '🐒', '比猴子強', '報酬贏過射飛鏢猴子'],
  ['beat_grandma', '👵', '打敗阿嬤', '報酬贏過存股阿嬤'],
  ['beat_quant', '🤖', '擊敗魔王', '報酬贏過量化機器人 Q'],
  ['ret20', '💰', '小賺一筆', '單局報酬超過 20%'],
  ['ret50', '🚀', '飆股獵人', '單局報酬超過 50%'],
  ['short_win', '🐻', '空軍司令', '用放空賺到錢'],
  ['low_dd', '🗿', '穩如泰山', '最大回撤 < 5% 且獲利'],
  ['all_markets', '🌏', '環遊市場', '加密貨幣、美股、台股都玩過'],
  ['blind_win', '🙈', '盲測高手', '盲測模式拿下第一'],
  ['five_win', '⚔️', '以一敵五', '對上 5 位 AI 並奪冠'],
  ['daily', '📅', '每日打卡', '完成一次每日挑戰'],
  ['zen', '🧘', '佛系玩家', '整局一筆交易都沒做'],
];

// ---------------- 畫面切換 ----------------
let manifest = null;
function show(id) {
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + id));
  window.scrollTo(0, 0);
  if (id === 'home') renderHome();
  if (id === 'setup') { $('#setup-step1').hidden = false; $('#setup-step2').hidden = true; $('#step2').classList.remove('on'); if (manifest) renderAssets(); }
  if (id === 'school') renderSchool();
  if (id === 'records') renderRecords();
  if (id !== 'game') stopAuto();
}
document.addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]');
  if (go) { sfx('click'); if (go.dataset.go === 'home' && game && !game.over) { saveGame(false); game = null; } show(go.dataset.go); }
});

function modal(html, onClose) {
  $('#modal-body').innerHTML = html;
  $('#modal').hidden = false;
  modal.onClose = onClose;
}
function closeModal() { $('#modal').hidden = true; const f = modal.onClose; modal.onClose = null; f && f(); }
$('#modal-x').onclick = closeModal;
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

function loading(on, text) { $('#loading').hidden = !on; if (text) $('#loading-text').textContent = text; }

// ---------------- 主選單 ----------------
function todayKey() { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; }
function renderHome() {
  const L = levelInfo(profile.xp);
  $('#profile-bar').innerHTML = `
    <div class="avatar">${L.icon}</div>
    <div class="pinfo"><div class="ptitle">${L.title} <span class="plv">Lv.${L.lv}</span></div>
      <div class="xpbar"><i style="width:${(L.rest / L.need) * 100}%"></i></div></div>
    <div class="coins">🏆 ${profile.wins} 勝 / ${profile.games} 場</div>`;
  const saves = loadSaves(); $('#btn-continue').hidden = !saves.length; $('#continue-tag').textContent = saves.length ? saves[0].label : '';
  const d = profile.daily[todayKey()];
  $('#daily-tag').textContent = d != null ? `今日最佳 ${pct(d, 1)}` : '今天還沒挑戰！';
}

// ---------------- 設定頁 ----------------
const setup = { market: 'crypto', cat: '全部', q: '', multi: false, free: false, asset: 'random', assets: [], dur: 'month', mode: 'open', short: true, ais: ['ma', 'rsi', 'macd', 'quant', 'hold'], aiLevel: 'normal', account: 'margin', capital: 0, capMarket: '' };

function segBind(el, cb) {
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $$('button', el).forEach((x) => x.classList.toggle('on', x === b));
    sfx('click'); cb(b.dataset.v);
  });
}
const durOk = (a, dur) => !!coverage(a, baseTf(a, dur));
function renderAssets() {
  $$('.market-card').forEach((c) => c.classList.toggle('on', c.dataset.market === setup.market));
  const all = manifest.assets.filter((a) => a.market === setup.market);
  const cats = [...new Set(all.map((a) => a.cat).filter(Boolean))];
  if (setup.cat !== '全部' && !cats.includes(setup.cat)) setup.cat = '全部';
  $('#cat-chips').innerHTML = ['全部', ...cats].map((c) => `<button class="chip ${c === setup.cat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  const q = setup.q.trim().toLowerCase();
  const list = all.filter((a) => (setup.cat === '全部' || a.cat === setup.cat) &&
    (!q || [a.name, a.ticker, a.id, a.exchange].some((x) => String(x).toLowerCase().includes(q))));
  setup.assets = setup.assets.filter((id) => all.find((a) => a.id === id));
  if (setup.asset !== 'random' && !all.find((a) => a.id === setup.asset)) setup.asset = 'random';
  const on = (id) => (setup.multi ? (id === 'random' ? setup.assets.length === 0 : setup.assets.includes(id)) : setup.asset === id);
  $('#asset-count').textContent = setup.multi
    ? `（已選 ${setup.assets.length} / 5 檔${setup.assets.length ? '' : '，不選就隨機 3 檔'}）`
    : setup.free ? `（開局先看哪一檔？遊戲中可隨時從全部 ${all.length} 檔加入買賣）`
    : `（共 ${all.length} 檔${list.length !== all.length ? `，顯示 ${list.length} 檔` : ''}）`;
  $('#asset-grid').innerHTML = `<button class="asset random ${on('random') ? 'on' : ''}" data-id="random"><span class="ai">🎲</span><div><b>${setup.multi ? '隨機 3 檔' : '隨機抽一檔'}</b><small>${setup.cat === '全部' ? '考驗臨場判斷' : `從「${esc(setup.cat)}」抽`}</small></div></button>` +
    list.map((a) => {
      const ok = durOk(a, setup.dur);
      return `<button class="asset ${on(a.id) ? 'on' : ''} ${ok ? '' : 'na'}" data-id="${esc(a.id)}" ${ok ? '' : `title="這檔沒有${DURATIONS[setup.dur].label}所需的資料"`}><span class="ai">${a.icon}</span><div><b>${esc(a.name)}</b><small>${esc(a.ticker)} · ${esc(a.exchange)}</small></div>${setup.multi ? '<span class="tick"></span>' : ''}</button>`;
    }).join('') +
    (list.length ? '' : '<div class="empty" style="grid-column:1/-1">找不到符合的標的</div>');
  renderDur();
}
$('#cat-chips').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (!c) return; sfx('click'); setup.cat = c.dataset.cat; renderAssets(); });
$('#asset-search').addEventListener('input', (e) => { setup.q = e.target.value; renderAssets(); });
// 帳戶類型：現貨／現股（不能放空、不開槓桿）或 合約／信用（可放空，遊戲中可隨時調整槓桿）
const ACCOUNTS = {
  crypto: { spot: ['現貨', '不放空、不開槓桿'], margin: ['U 本位合約', '可放空，槓桿 1～125x'] },
  us: { spot: ['現金帳戶', '不放空、不開槓桿'], margin: ['保證金帳戶', '可放空，槓桿最高 4x'] },
  tw: { spot: ['現股', '不放空、不開槓桿'], margin: ['信用交易', '融資融券，最高 2.5x'] },
};
const MAX_LEV = { crypto: 125, us: 4, tw: 2.5 };
const LEV_STEPS = { crypto: [1, 2, 3, 5, 10, 20, 25, 50, 75, 100, 125], us: [1, 2, 3, 4], tw: [1, 1.5, 2, 2.5] };
const CAPITALS = { crypto: [1000, 10000, 100000, 1000000], us: [1000, 10000, 100000, 1000000], tw: [100000, 1000000, 10000000, 100000000] };
const capLabel = (m, v) => (m === 'tw' ? `NT$${v >= 1e8 ? v / 1e8 + ' 億' : v >= 1e4 ? v / 1e4 + ' 萬' : v}` : `$${v >= 1e6 ? v / 1e6 + 'M' : v >= 1e3 ? v / 1e3 + 'K' : v}`);
function renderAccount() {
  const acc = ACCOUNTS[setup.market];
  $('#opt-account').innerHTML = ['spot', 'margin'].map((k) => `<button data-v="${k}" class="${setup.account === k ? 'on' : ''}">${acc[k][0]}<small>${acc[k][1]}</small></button>`).join('');
  const caps = CAPITALS[setup.market];
  if (!setup.capital || setup.capMarket !== setup.market) { setup.capital = setup.market === 'tw' ? 1000000 : 100000; setup.capMarket = setup.market; }
  const custom = !caps.includes(setup.capital);
  $('#opt-capital').innerHTML = caps.map((v) => `<button data-v="${v}" class="${v === setup.capital ? 'on' : ''}">${capLabel(setup.market, v)}</button>`).join('') + `<button data-v="custom" class="${custom ? 'on' : ''}">自訂</button>`;
  $('#cap-custom').hidden = !custom;
  if (custom) $('#cap-input').value = setup.capital;
  $('#cap-cur').textContent = setup.market === 'tw' ? 'NT$' : '$';
}
function renderDur() {
  renderAccount();
  const kind = setup.market === 'crypto' ? 'crypto' : 'stock';
  $('#opt-dur').innerHTML = Object.entries(DURATIONS).map(([k, d]) => `<button data-v="${k}" class="${k === setup.dur ? 'on' : ''}">${d.label}<small>${d.sub}・每步 ${TF[d.base[kind]].step}</small></button>`).join('');
}
$('#market-tabs').addEventListener('click', (e) => { const c = e.target.closest('.market-card'); if (!c) return; sfx('click'); setup.market = c.dataset.market; setup.asset = 'random'; setup.assets = []; setup.cat = '全部'; setup.q = ''; $('#asset-search').value = ''; renderAssets(); });
$('#asset-grid').addEventListener('click', (e) => {
  const b = e.target.closest('.asset'); if (!b) return;
  if (b.classList.contains('na')) { toast2(`這檔沒有「${DURATIONS[setup.dur].label}」需要的資料，換個時長試試`); sfx('error'); return; }
  sfx('click');
  const id = b.dataset.id;
  if (!setup.multi) setup.asset = id;
  else if (id === 'random') setup.assets = [];
  else {
    const i = setup.assets.indexOf(id);
    if (i >= 0) setup.assets.splice(i, 1);
    else { if (setup.assets.length >= 5) setup.assets.shift(); setup.assets.push(id); }
  }
  renderAssets();
});
segBind($('#opt-dur'), (v) => { setup.dur = v; renderAssets(); });
segBind($('#opt-account'), (v) => { setup.account = v; renderAccount(); });
segBind($('#opt-capital'), (v) => { if (v === 'custom') { $('#cap-custom').hidden = false; $('#cap-input').focus(); } else { setup.capital = +v; renderAccount(); } });
$('#cap-input').addEventListener('input', (e) => { const v = Math.round(+e.target.value); if (v >= 100) setup.capital = v; });
segBind($('#opt-multi'), (v) => { setup.multi = v === '1'; setup.free = v === '2'; if (setup.free) toast2('🌐 全市場模式：開局先看一檔，遊戲中按「＋ 加入標的」就能買市場上任何一檔'); renderAssets(); });
segBind($('#opt-mode'), (v) => (setup.mode = v));
// 設定頁用的小提示（不在遊戲畫面）
function toast2(text) {
  const t = document.createElement('div'); t.className = 'toast toast-fixed'; t.textContent = text;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2700);
}

function renderAIs() {
  $('#ai-grid').innerHTML = AI_TRADERS.map((a) => `
    <button class="ai-card ${setup.ais.includes(a.id) ? 'on' : ''}" data-id="${a.id}" style="--c:${a.color}">
      <span class="check"></span>
      <div class="ai-top"><div class="ai-ava">${a.avatar}</div>
        <div><b>${a.name}</b><span class="lv">${a.level}</span><div class="ai-ind">📐 ${a.indicator}</div></div></div>
      <div class="ai-style">${a.style}</div>
      <div class="ai-habit">${a.smart ? '🧠 跟你看一樣的 K 線與指標・' : '📏 '}⚠️ ${a.habit}</div>
      ${a.smart ? `<div class="ai-stats"><span>判斷力</span><div class="sbar"><i style="width:${Math.round((1 - a.err / 0.22) * 100)}%"></i></div><span>積極度</span><div class="sbar"><i style="width:${Math.round(Math.min(1, (a.maxLev || 1) / 5) * 100)}%"></i></div><span>多空</span><div class="sbar"><i style="width:${a.short ? 100 : 50}%"></i></div></div>` : ''}
      <p>${a.intro}</p>
    </button>`).join('');
}
$('#ai-grid').addEventListener('click', (e) => {
  const c = e.target.closest('.ai-card'); if (!c) return;
  const id = c.dataset.id; const i = setup.ais.indexOf(id);
  if (i >= 0) { if (setup.ais.length > 1) setup.ais.splice(i, 1); }
  else { if (setup.ais.length >= 5) setup.ais.shift(); setup.ais.push(id); }
  sfx('click'); renderAIs();
});
segBind($('#opt-ailv'), (v) => (setup.aiLevel = v));
$('#btn-random-ai').onclick = () => { const ids = AI_TRADERS.map((a) => a.id).sort(() => Math.random() - 0.5); setup.ais = ids.slice(0, 4); sfx('click'); renderAIs(); };
$('#btn-to-step2').onclick = () => { sfx('click'); $('#setup-step1').hidden = true; $('#setup-step2').hidden = false; $('#step2').classList.add('on'); renderAIs(); window.scrollTo(0, 0); };
$('#btn-back-step1').onclick = () => { sfx('click'); $('#setup-step1').hidden = false; $('#setup-step2').hidden = true; $('#step2').classList.remove('on'); };
$('#btn-start').onclick = () => {
  const pool = manifest.assets.filter((a) => a.market === setup.market && durOk(a, setup.dur) && (setup.cat === '全部' || a.cat === setup.cat));
  const shuffle = (arr) => arr.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  let assets;
  if (setup.multi) assets = setup.assets.length ? setup.assets.map((id) => manifest.assets.find((a) => a.id === id)) : shuffle(pool).slice(0, 3);
  else assets = [setup.asset === 'random' ? shuffle(pool)[0] : manifest.assets.find((a) => a.id === setup.asset)];
  if (!assets.length || assets.some((a) => !a)) { toast2('這個分類沒有符合的標的'); return; }
  if (setup.free) {
    // 全市場模式：開局先載入你選的那檔＋幾檔市場龍頭（AI 對手會從這些裡面挑自己的組合）
    const lead = FREE_LEADERS[setup.market].map((id) => manifest.assets.find((a) => a.id === id)).filter((a) => a && durOk(a, setup.dur) && a.id !== assets[0].id);
    assets = [assets[0], ...lead.slice(0, 4)];
  }
  const capital = Math.max(100, Math.round(setup.capital) || 100000);
  startGame({ assets, free: setup.free, dur: setup.dur, blind: setup.mode === 'blind' && !setup.free, account: setup.account, capital, ais: [...setup.ais], aiLevel: setup.aiLevel, seed: Math.floor(Math.random() * 1e9) });
};
$('#btn-continue').onclick = () => { sfx('click'); showSaves(); };
$('#btn-daily').onclick = () => {
  sfx('click');
  const key = todayKey(); const r = rng(+key * 7 + 13);
  const list = manifest.assets.filter((a) => durOk(a, 'month'));
  const asset = list[Math.floor(r() * list.length)];
  startGame({ assets: [asset], dur: 'month', blind: true, account: 'margin', capital: asset.market === 'tw' ? 1000000 : 100000, ais: ['ma', 'rsi', 'macd', 'turtle', 'quant'], aiLevel: 'normal', seed: +key, daily: key });
};

// 全市場模式開局先載入的龍頭股（AI 對手從這些挑組合；玩家可以再加入任何一檔）
const FREE_LEADERS = {
  crypto: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT'],
  us: ['SPY', 'QQQ', 'NVDA', 'AAPL', 'MSFT'],
  tw: ['2330.TW', '0050.TW', '2317.TW', '2454.TW', '2881.TW'],
};

// ---------------- 遊戲核心 ----------------
// 遊戲時鐘以「真實時間」推進：每按一次下一步，時間往前走一根基準 K 棒（例如當沖 15 分鐘）。
// 玩家可以隨時切換要看的 K 線週期；較大週期最後一根 K 棒會像實際盯盤一樣，隨時間即時變動。
let game = null;
let chart = null;
let autoTimer = null; // 時間流動的計時器

const lowerBound = (arr, t) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].time < t) lo = m + 1; else hi = m; } return lo; };
const lastLE = (arr, t) => lowerBound(arr, t + 1) - 1;
// 最後一根 time ≤ T 的 K 棒（T 可以是小數）
const idxLE = (arr, T) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].time <= T) lo = m + 1; else hi = m; } return lo - 1; };
const assetLabel = (g, a) => (g.cfg.blind ? `標的 ${'ABCDE'[a]}` : g.A[a].asset.name);
const assetIcon = (g, a) => (g.cfg.blind ? '❓' : g.A[a].asset.icon);

async function startGame(cfg, restore = null) {
  const kind = cfg.assets[0].market === 'crypto' ? 'crypto' : 'stock';
  const dur = DURATIONS[cfg.dur];
  const btf = dur.base[kind]; const bsec = TF[btf].sec;
  const r = rng(cfg.seed);
  loading(true, `載入 ${cfg.blind ? '神秘標的' : cfg.assets.map((a) => a.name).join('、')} 的 K 線…`);
  try {
    clearRangeCache();
    // 1) 決定比賽時間窗
    const covs = cfg.assets.map((a) => coverage(a, btf));
    if (covs.some((c) => !c)) throw new Error(`有標的沒有「${dur.label}」需要的 ${TF[btf].long} 資料`);
    // 開賽前要有多少歷史：日K 450 天；股票 1 小時 120 天、5 分 9 天；加密貨幣 620 根
    const warmSec = btf === '1d' ? 450 * 86400 : kind === 'stock' ? (btf === '1h' ? 120 : 9) * 86400 : Math.max(8 * 86400, 620 * bsec);
    const durSec = dur.days * 86400;
    const earliest = Math.max(...covs.map((c) => c.from)) + warmSec;
    const latest = Math.min(...covs.map((c) => c.to)) - durSec - bsec;
    if (latest <= earliest && !restore) throw new Error(`歷史資料不夠長，沒辦法玩「${dur.label}」`);
    let pick = restore ? restore.ws : earliest + Math.floor(r() * (latest - earliest));
    let ws = restore?.ws, we = restore?.we;
    if (kind === 'crypto' && !restore) {
      const off = tzOffsetFn(cfg.assets[0]);
      ws = cfg.dur === 'day' ? Math.floor((pick + off(pick)) / 86400) * 86400 - off(pick) : Math.floor(pick / 86400) * 86400;
      we = ws + durSec;
    }
    // 2) 載入每檔標的的基準 K 線（含開賽前的歷史，給 AI 算指標用）
    const A = [];
    for (const asset of cfg.assets) {
      const from = (ws ?? pick) - warmSec;
      const to = (we ?? pick + durSec + 3 * 86400) + bsec;
      const rows = await getRows(asset, btf, from, to);
      A.push({ asset, base: toCandles(rows), off: tzOffsetFn(asset), views: {} });
    }
    if (kind === 'stock' && !restore) {
      // 股票：從選中的那天開盤開始；當沖只玩那一個交易日
      const b0 = A[0].base; const off = A[0].off;
      let i0 = lowerBound(b0, pick); if (i0 >= b0.length) throw new Error('找不到交易日');
      const dayOf = (t) => Math.floor((t + off(t)) / 86400);
      while (i0 > 0 && dayOf(b0[i0 - 1].time) === dayOf(b0[i0].time)) i0--; // 從那天開盤開始
      ws = b0[i0].time;
      if (cfg.dur === 'day') {
        const day = dayOf(ws);
        let j = i0; while (j + 1 < b0.length && dayOf(b0[j + 1].time) === day) j++;
        we = b0[j].time + bsec;
      } else we = ws + durSec;
    }
    // 3) 時間軸：所有標的的基準 K 棒時間（聯集）
    const set = new Set();
    for (const x of A) for (const c of x.base) if (c.time >= ws && c.time < we) set.add(c.time);
    const timeline = [...set].sort((p, q) => p - q);
    if (timeline.length < 4) throw new Error('這段時間的資料太少');
    for (const x of A) {
      x.ind = computeAll(x.base);
      x.idx = timeline.map((t) => lastLE(x.base, t));
      if (x.idx[0] < 30) throw new Error('開賽前的歷史資料不足');
    }

    // 4) 盤中報價：用拿得到的最細 K 線（加密貨幣當沖 1 分K、股票近 60 天 5 分K…），K 棒內依「開→高→低→收」模擬走勢
    for (const x of A) {
      const ftf = kind === 'crypto'
        ? (cfg.dur === 'day' ? '1m' : btf === '1d' ? '1h' : '15m')
        : ['5m', '1h', '1d'].find((tf) => tfAvailable(x.asset, tf, ws, we)) || btf;
      loading(true, `載入 ${cfg.blind ? '神秘標的' : x.asset.name} 的盤中走勢…`);
      x.fine = toCandles(await getRows(x.asset, ftf, ws, we + TF[ftf].sec)).filter((c) => c.time >= ws && c.time < we);
      if (!x.fine.length) x.fine = x.base.filter((c) => c.time >= ws && c.time < we);
      x.ftf = ftf; x.fsec = TF[ftf].sec;
      const pi = lowerBound(x.base, ws) - 1;
      x.prevClose = pi >= 0 ? x.base[pi].close : x.fine[0].open;
      x.p0 = x.prevClose;
    }

    const market = cfg.assets[0].market;
    const isTW = market === 'tw';
    const cash = cfg.capital || (isTW ? 1_000_000 : 100_000);
    const n = A.length;
    const margin = (cfg.account || 'margin') === 'margin';
    cfg.allowShort = margin;
    const maxLev = margin ? MAX_LEV[market] : 1;
    const lev = 1;
    const fees = A.map((x) => feeModel(x.asset, { leverage: margin ? 2 : 1, allowShort: margin, dayTrade: cfg.dur === 'day' }));
    game = {
      cfg, A, n, kind, btf, bsec, ws, we, timeline, warmSec, k: 0, market, T: ws, lev, maxLev, margin, fees, mmr: MMR[market],
      speed: 5, playing: false, drawings: A.map(() => []), tool: null, selDraw: -1, orders: [], orderType: 'market', oid: 1, sizePct: 0.5, sizeMode: 'pct',
      cur: isTW ? 'NT$' : '$', cash, over: false,
      me: new Account('me', cash, n, fees),
      ais: cfg.ais.map((id) => ({ def: AI_MAP[id], acc: new Account(id, cash, n, fees), lev: margin ? Math.min(maxLev, AI_MAP[id].maxLev || 1) : 1, rand: rng(cfg.seed + id.length * 97), last: Array(n).fill(-99), held: Array(n).fill(false), mistakes: {}, mistakeLog: [] })),
      errMul: AI_LEVELS[cfg.aiLevel || 'normal'].mul,
      step: 0.5, focus: null, lastRank: null, sel: 0, tf: dur.view[kind],
      params: currentParams(market),
    };
    game.id = restore?.id || Date.now();
    // 每個 AI 操作的標的：一般模式＝全部；全市場模式＝各自從開局的龍頭裡挑 3 檔
    for (const x of game.ais) {
      const all = A.map((_, a) => a);
      x.basket = cfg.free ? all.map((a) => [x.rand(), a]).sort((p, q) => p[0] - q[0]).slice(0, Math.min(3, n)).map((p) => p[1]).sort((p, q) => p - q) : all;
    }
    if (restore) { game.sel = Math.min(restore.sel || 0, n - 1); game.tf = restore.tf || game.tf; if (!tfList(game.sel).includes(game.tf)) game.tf = dur.view[kind]; }
    await ensureView(game.sel, game.tf);
    // AI 跟玩家一樣看圖：進場週期（＝每步的時間）＋ 較大的趨勢週期
    game.aiTf = A.map((x, a) => {
      const higher = TF_ORDER.filter((tf) => TF[tf].sec >= bsec * 4 && tfList(a).includes(tf));
      return { entry: btf, trend: higher[0] || null };
    });
    for (let a = 0; a < n; a++) { loading(true, `AI 正在看 ${A[a].asset.name} 的圖…`); await ensureView(a, btf); if (game.aiTf[a].trend) await ensureView(a, game.aiTf[a].trend); }
  } catch (e) {
    loading(false); game = null;
    modal(`<h2>😵 沒辦法開始</h2><p>${esc(e.message)}</p><p>可以換一檔標的或換一個對戰時長試試。</p>`);
    return;
  }
  loading(false);
  const g = game;

  // HUD
  renderHudName();
  $('#hud-meta').innerHTML = `${MARKET_NAME[g.market]} · ${DURATIONS[g.cfg.dur].label} · ${ACCOUNTS[g.market][g.margin ? 'margin' : 'spot'][0]} · <button class="linkbtn" id="btn-fee">手續費 ${esc(g.fees[0].name)}</button>${g.cfg.blind ? ' · 盲測' : ''}${g.cfg.daily ? ' · 每日挑戰' : ''}`;
  $('#btn-fee').onclick = showFees;
  $('#sell-label').textContent = g.cfg.allowShort ? '賣出/空' : '賣出';
  $('#feed').innerHTML = '';
  g.active = g.A[0].fine.length * g.A[0].fsec;
  g.speed = defaultSpeed(g.active);
  if (restore) applyRestore(g, restore);
  setOrderType(g.orderType || 'market');
  renderSpeed();
  updateParamChip();

  show('game');
  setGameTab('chart');
  renderAssetTabs();
  renderTfChips();
  rebuildChart();
  if (restore) {
    renderOrders(); renderAll();
    sysMsg(`💾 已讀取存檔（${new Date(restore.savedAt).toLocaleString('zh-TW')}），按 ▶ 繼續。`);
    $('#btn-play').classList.add('pulse');
    return;
  }

  if (g.cfg.free) sysMsg(`🌐 全市場自由配置：整個${MARKET_NAME[g.market]}市場都能買！按上方「＋ 加入標的」挑任何一檔，自己搭配投資組合。AI 對手也各自挑了組合：${g.ais.map((x) => `${x.def.avatar}${x.def.name}（${x.basket.map((a) => g.A[a].asset.name).join('、')}）`).join('、')}。`);
  sysMsg(`🔔 比賽開始！${DURATIONS[g.cfg.dur].label}、${ACCOUNTS[g.market][g.margin ? 'margin' : 'spot'][0]}${g.margin ? `（槓桿可隨時調整，最高 ${g.maxLev}x）` : ''}，起始資金 ${g.cur}${money(g.cash)}。按 ▶ 讓時間開始流動，預設速度「${SPEEDS.find(([v]) => v === g.speed)[1]}」，照這個速度大約 ${fmtDur(g.active / g.speed)} 玩完；隨時可以暫停想策略或切換倍速。手續費：${g.fees[0].note}。`);
  g.ais.forEach((x) => feedMsg(x.def, x.def.intro.replace(/[「」]/g, ''), null));
  aiTurn(g.ws, true);
  markAll();
  renderAll();
  $('#btn-play').classList.add('pulse');
  if (!profile.tutorial) showTutorial();
}

function renderHudName() {
  const g = game; const a0 = g.A[0].asset;
  $('#hud-icon').textContent = g.cfg.blind ? '❓' : g.cfg.free ? '🌐' : g.n > 1 ? '🧺' : a0.icon;
  $('#hud-name').textContent = g.cfg.blind ? (g.n > 1 ? `神秘組合（${g.n} 檔）` : '神秘標的 ???')
    : g.cfg.free ? `全市場自由配置（已開啟 ${g.n} 檔）`
    : g.n > 1 ? `組合：${g.A.map((x) => x.asset.name).join('、')}` : `${a0.name} ${a0.ticker}`;
}

// ---------------- 存檔 ----------------
const SAVE_MAX = 6;
const accSnap = (a) => ({ cash: a.cash, pos: a.pos, trades: a.trades, equityCurve: a.equityCurve, fees: a.fees, roundTrips: a.roundTrips, liquidated: a.liquidated });
function snapshot(g) {
  const pctDone = Math.round(((g.T - g.ws) / (g.we - g.ws)) * 100);
  return {
    v: 1, id: g.id, savedAt: Date.now(),
    label: `${g.cfg.blind ? '神秘標的' : g.cfg.free ? `🌐 全市場（${g.n} 檔）` : g.A.map((x) => x.asset.name).join('、')}・${DURATIONS[g.cfg.dur].label}・進度 ${pctDone}%`,
    ret: g.me.equity(prices()) / g.cash - 1, market: g.market,
    cfg: { assetIds: g.A.map((x) => x.asset.id), free: !!g.cfg.free, dur: g.cfg.dur, blind: g.cfg.blind, account: g.cfg.account, capital: g.cash, ais: g.cfg.ais, aiLevel: g.cfg.aiLevel, seed: g.cfg.seed, daily: g.cfg.daily || null },
    ws: g.ws, we: g.we, T: g.T, k: g.k, lev: g.lev, speed: g.speed, sel: g.sel, tf: g.tf,
    orderType: g.orderType, sizePct: g.sizePct, orders: g.orders, oid: g.oid, drawings: g.drawings, focus: g.focus,
    me: accSnap(g.me),
    ais: g.ais.map((x) => ({ id: x.def.id, acc: accSnap(x.acc), rand: x.rand.get(), last: x.last, held: x.held, basket: x.basket, mistakes: x.mistakes, mistakeLog: x.mistakeLog })),
    feed: $('#feed').innerHTML.slice(0, 40000),
  };
}
function applyRestore(g, r) {
  Object.assign(g, { T: r.T, k: r.k, lev: Math.min(r.lev || 1, g.maxLev), speed: r.speed ?? g.speed, orderType: r.orderType || 'market', sizePct: r.sizePct ?? 0.5, orders: r.orders || [], oid: r.oid || 1, drawings: r.drawings || g.drawings, focus: r.focus || null });
  Object.assign(g.me, r.me);
  for (const s2 of r.ais || []) {
    const x = g.ais.find((y) => y.def.id === s2.id); if (!x) continue;
    Object.assign(x.acc, s2.acc); x.rand.set(s2.rand); x.last = s2.last; x.held = s2.held; if (s2.basket) x.basket = s2.basket.filter((a) => a < g.n); x.mistakes = s2.mistakes || {}; x.mistakeLog = s2.mistakeLog || [];
  }
  $('#feed').innerHTML = r.feed || '';
}
function loadSaves() { return store.get('saves', []); }
function saveGame(manual) {
  const g = game; if (!g || g.over) return false;
  try {
    const list = loadSaves().filter((x) => x.id !== g.id);
    list.unshift(snapshot(g));
    store.set('saves', list.slice(0, SAVE_MAX));
    if (localStorage.getItem('kboss:saves') == null) throw new Error('storage');
    if (manual) { toast('💾 已存檔，下次可以從主選單「繼續遊戲」接著玩', ''); sfx('click'); }
    return true;
  } catch (e) { if (manual) toast('⚠️ 存檔失敗（瀏覽器儲存空間不足或被停用）', ''); return false; }
}
function deleteSave(id) { store.set('saves', loadSaves().filter((x) => x.id !== id)); }
// 自動存檔：每 20 秒、切到背景或關閉頁面時
setInterval(() => { if (game && !game.over && $('#screen-game').classList.contains('active')) saveGame(false); }, 20000);
document.addEventListener('visibilitychange', () => { if (document.hidden && game && !game.over) saveGame(false); });
window.addEventListener('pagehide', () => { if (game && !game.over) saveGame(false); });

function showSaves() {
  const list = loadSaves();
  if (!list.length) { modal('<h2>💾 存檔</h2><p>目前沒有存檔。遊戲中會每 20 秒自動存檔，也可以在 ☰ 選單手動存檔。</p>'); return; }
  modal(`<h2>💾 繼續遊戲</h2><div class="save-list">${list.map((x) => `<div class="save-row"><div><b>${esc(x.label)}</b><small>${MARKET_NAME[x.market] || ''}・${new Date(x.savedAt).toLocaleString('zh-TW')}・目前 <span class="${x.ret >= 0 ? 'pos-t' : 'neg-t'}">${pct(x.ret || 0)}</span></small></div><button class="btn btn-primary" data-load="${x.id}">繼續</button><button class="btn" data-del="${x.id}" aria-label="刪除">🗑</button></div>`).join('')}</div>`);
  $('#modal-body').onclick = (e) => {
    const d = e.target.closest('[data-del]'); if (d) { deleteSave(+d.dataset.del); sfx('click'); showSaves(); renderHome(); return; }
    const l = e.target.closest('[data-load]'); if (!l) return;
    const sv = loadSaves().find((x) => x.id === +l.dataset.load); if (!sv) return;
    const assets = sv.cfg.assetIds.map((id) => manifest.assets.find((a) => a.id === id));
    if (assets.some((a) => !a)) { toast('存檔裡的標的已不在資料中，無法讀取', ''); return; }
    closeModal(); $('#modal-body').onclick = null;
    startGame({ ...sv.cfg, assets }, sv);
  };
}

// 載入某檔標的某週期的 K 線（含足夠的歷史，讓指標與看盤軟體一致）
// 需要的歷史根數：MA 週期 + 300；EMA 會受很久以前的價格影響，載入週期的 7 倍（誤差 < 0.0001%）
function histBars() {
  const p = game.params;
  return Math.min(7000, Math.max(620, Math.max(...p.ma) + 300, Math.max(...p.ema) * 7 + 200, (p.macd.s + p.macd.sig) * 7, Math.max(...p.rsi) * 12));
}
async function ensureView(a, tf) {
  const g = game; const x = g.A[a]; const sec = TF[tf].sec;
  const from = g.ws - Math.max(histBars() * sec, 8 * 86400);
  const cur = x.views[tf];
  // 已載入的夠用就不重抓（存檔資料與幣安日K／週K 本來就從最早開始）
  if (cur && (cur.loadedFrom <= from || x.asset.src?.type !== 'binance' || tf === '1d' || tf === '1w')) return cur;
  const rows = await getRows(x.asset, tf, from, g.we + sec);
  x.views[tf] = toCandles(rows); x.views[tf].loadedFrom = from;
  return x.views[tf];
}
function tfList(a) {
  const g = game;
  return TF_ORDER.filter((tf) => tfAvailable(g.A[a].asset, tf, g.ws, g.we) || g.A[a].views[tf]);
}

const nowT = () => game.T;
// K 棒內的模擬走勢：收紅 開→低→高→收；收黑 開→高→低→收
const pathPts = (c) => (c.close >= c.open ? [c.open, c.low, c.high, c.close] : [c.open, c.high, c.low, c.close]);
function pathPrice(c, f) {
  const p = pathPts(c); const x = Math.max(0, Math.min(1, f)) * 3; const k = Math.min(2, Math.floor(x));
  return p[k] + (p[k + 1] - p[k]) * (x - k);
}
// K 棒內 [f0, f1] 這段走勢的最高與最低
function pathRangeIn(c, f0, f1) {
  let lo = Math.min(pathPrice(c, f0), pathPrice(c, f1)), hi = Math.max(pathPrice(c, f0), pathPrice(c, f1));
  const p = pathPts(c);
  for (const k of [1, 2]) if (k / 3 > f0 && k / 3 < f1) { lo = Math.min(lo, p[k]); hi = Math.max(hi, p[k]); }
  return { lo, hi };
}
function priceAt(x, T) {
  const i = idxLE(x.fine, T);
  if (i < 0) return x.prevClose;
  const c = x.fine[i];
  return T >= c.time + x.fsec ? c.close : pathPrice(c, (T - c.time) / x.fsec);
}
function prices(T = game.T) { return game.A.map((x) => priceAt(x, T)); }
// (t0, t1] 之間價格碰到的最高、最低
function rangeBetween(x, t0, t1) {
  let lo = Infinity, hi = -Infinity;
  const i0 = Math.max(0, idxLE(x.fine, t0)), i1 = idxLE(x.fine, t1);
  for (let i = i0; i <= i1; i++) {
    const c = x.fine[i]; const f0 = (Math.max(t0, c.time) - c.time) / x.fsec, f1 = (Math.min(t1, c.time + x.fsec) - c.time) / x.fsec;
    if (f1 <= f0 || f1 <= 0 || f0 >= 1) continue;
    const r = pathRangeIn(c, Math.max(0, f0), Math.min(1, f1)); lo = Math.min(lo, r.lo); hi = Math.max(hi, r.hi);
  }
  if (lo === Infinity) { const p = priceAt(x, t1); lo = hi = p; }
  return { lo, hi };
}

// 依時間 T 組出畫面上的 K 線：已收完的 K 棒 + 正在形成的最後一根（含盤中走勢）
function viewBars(a, tf, T = game.T) {
  const g = game; const x = g.A[a]; const rows = x.views[tf]; const sec = TF[tf].sec;
  const n = Math.max(0, lowerBound(rows, Math.floor(T - sec) + 1));
  let m = n; while (m > 0 && rows[m - 1].time + sec > T) m--;
  const bars = rows.slice(0, m);
  const nx = rows[m];
  if (nx && nx.time < T) {
    let f = null;
    const add = (o, h, l, c, v) => { if (!f) f = { time: nx.time, open: o, high: h, low: l, close: c, volume: v }; else { f.high = Math.max(f.high, h); f.low = Math.min(f.low, l); f.close = c; f.volume += v; } };
    // 開賽前那段用基準 K 線
    const b = x.base;
    for (let i = lowerBound(b, nx.time); i < b.length && b[i].time < g.ws && b[i].time + g.bsec <= T; i++) add(b[i].open, b[i].high, b[i].low, b[i].close, b[i].volume);
    // 開賽後用最細的 K 線，最後一根只算到 T
    const F = x.fine;
    for (let i = lowerBound(F, Math.max(nx.time, g.ws)); i < F.length && F[i].time < T; i++) {
      const c = F[i];
      if (c.time + x.fsec <= T) add(c.open, c.high, c.low, c.close, c.volume);
      else { const fr = (T - c.time) / x.fsec; const r = pathRangeIn(c, 0, fr); add(c.open, r.hi, r.lo, pathPrice(c, fr), c.volume * fr); }
    }
    if (f) bars.push(f);
  }
  return bars;
}
function vwapDay(a, tf) {
  if (TF[tf].sec >= 86400) return null;
  const x = game.A[a]; const off = x.asset.market === 'crypto' ? () => 0 : x.off;
  return (t) => Math.floor((t + off(t)) / 86400);
}
function computeView() {
  const g = game;
  const bars = viewBars(g.sel, g.tf);
  g.view = { bars, disp: computeDisplay(bars, g.params, { dayOf: vwapDay(g.sel, g.tf) }), ind: computeAll(bars) };
  return g.view;
}

function rebuildChart() {
  const g = game;
  if (chart) chart.remove();
  const x = g.A[g.sel];
  chart = new GameChart($('#chart'), { up: cssVar('--up'), down: cssVar('--down'), intraday: TF[g.tf].sec < 86400, offset: x.off, blind: g.cfg.blind, blindStart: g.ws, params: g.params });
  const v = computeView();
  chart.setAll(v.bars, v.disp, v.ind);
  $$('#overlay-chips .chip').forEach((c) => chart.setOverlay(c.dataset.ov, c.classList.contains('on')));
  chart.setSub($('#sub-chips .chip.on').dataset.sub);
  chart.onCrosshair(renderLegend);
  $('#sub-chips .chip[data-sub=kd]').textContent = g.params.kdName;
  chart.onClick(onChartClick);
  chart.onMove(onChartMove);
  chart.enableDrag({
    enabled: () => !game.tool,
    getList: () => game.drawings[game.sel],
    getSel: () => game.selDraw,
    magnet: () => settings.magnet,
    onUpdate: (idx, d) => { const list = game.drawings[game.sel]; list[idx] = d; game.selDraw = idx; chart.setDrawings(list, idx); },
    onEnd: (idx, moved, part) => { if (!moved) return; game.selDraw = idx; renderDrawCount(); toast(part === 'body' ? '✋ 已移動整條線' : '✋ 已移動端點', ''); },
  });
  chart.setMagnet(!!g.tool && settings.magnet);
  // 部位工具試算：以目前資產 × 槓桿
  chart.setPosInfo(() => ({ notional: Math.max(0, game.me.equity(prices())) * (game.margin ? game.lev : 1), money: (v) => game.cur + moneyF(v) }));
  g.selDraw = -1; chart.setDrawings(g.drawings[g.sel]); g.drawLen = v.bars.length; renderDrawCount();
  $('#draw-chips .chip[data-draw=magnet]').classList.toggle('on', settings.magnet);
  updateMarkers();
  renderOrders();
}

// ---------- 畫線 ----------
// 工具清單在 drawings.js（參考 TradingView：趨勢線、線段、延長線、水平線／射線、垂直線、平行通道、矩形、斐波那契、價格測量、多空部位）
const QUICK_TOOLS = ['trend', 'hline', 'long', 'short'];
function toolTip(t, k) { return `${TOOLS[t].icon} ${TOOLS[t].name}：${TOOLS[t].tip[k] || ''}`; }
function setTool(t) {
  const g = game; g.tool = t; g.drawPts = [];
  $$('#draw-chips .chip[data-draw]').forEach((c) => c.classList.toggle('on', c.dataset.draw === t || (c.dataset.draw === 'magnet' && settings.magnet)));
  const more = $('#draw-more'); const inQuick = QUICK_TOOLS.includes(t);
  more.classList.toggle('on', !!t && !inQuick);
  more.textContent = t && !inQuick ? `${TOOLS[t].icon} ${TOOLS[t].name} ▾` : '✏️ 更多工具 ▾';
  $('#draw-palette').hidden = true;
  $('.chart-box').classList.toggle('drawing', !!t);
  if (chart) { chart.setPreview(null); chart.setMagnet(!!t && settings.magnet); }
  let tip = $('#draw-tip');
  if (!t) { tip?.remove(); return; }
  if (!tip) { tip = document.createElement('div'); tip.id = 'draw-tip'; tip.className = 'draw-tip'; $('.chart-box').appendChild(tip); }
  tip.textContent = toolTip(t, 0) + (settings.magnet ? '（🧲 會吸到開高低收）' : '');
}
// 用目前點到的點＋游標位置組出一條（預覽中的）線
function buildDrawing(type, pts) {
  if (type === 'long' || type === 'short') return chart.makePosition(type, pts[0]);
  const d = { type, p1: pts[0] };
  if (TOOLS[type].pts >= 2) d.p2 = pts[1] || pts[0];
  if (TOOLS[type].pts >= 3) d.p3 = pts[2] || d.p2;
  return d;
}
function onChartClick(param) {
  const g = game; if (!g) return;
  if (!g.tool) {
    // 沒在畫線時：點到線就選取它
    const idx = param.paneIndex === 0 ? chart.hitDrawing(g.drawings[g.sel], param.point.x, param.point.y) : -1;
    if (idx !== g.selDraw) selectDrawing(idx);
    return;
  }
  const pt = chart.pointFromClick(param, settings.magnet); if (!pt) return;
  if (pt.wrongPane) { toast('請點在上方 K 線區域畫線', ''); return; }
  const T = TOOLS[g.tool]; const list = g.drawings[g.sel];
  const snapTxt = pt.snap ? `（吸到${pt.snap} ${priceFmt(pt.price)}）` : '';
  g.drawPts.push({ t: pt.t, price: pt.price });
  if (g.drawPts.length < T.pts) { $('#draw-tip').textContent = toolTip(g.tool, g.drawPts.length) + snapTxt; sfx('click'); return; }
  const d = buildDrawing(g.tool, g.drawPts);
  if (d.p2 && d.type !== 'channel' && d.p2.t === d.p1.t && d.p2.price === d.p1.price) { g.drawPts.pop(); toast('兩個點太近了，換個位置再點一次', ''); return; }
  list.push(d);
  const type = g.tool; setTool(null);
  sfx('click');
  // 部位工具畫好直接選取，方便馬上拖動調整目標／停損
  if (type === 'long' || type === 'short') { selectDrawing(list.length - 1, true); toast(`${TOOLS[type].icon} 已放好${TOOLS[type].name}：拖綠色上緣調目標、紅色下緣調停損、右邊調時間`, ''); }
  else { g.selDraw = -1; chart.setDrawings(list); renderDrawCount(); toast(`${TOOLS[type].icon} 已畫好${TOOLS[type].name}${snapTxt}`, ''); }
}
function onChartMove(param) {
  const g = game; if (!g) return;
  if (!g.tool) {
    const list = g.drawings[g.sel]; let cur = '';
    if (param.paneIndex === 0) {
      const h = chart.hitHandle(list, param.point.x, param.point.y, g.selDraw);
      if (h) cur = h.part === 'body' ? 'move' : 'grab';
      else if (chart.hitDrawing(list, param.point.x, param.point.y) >= 0) cur = 'pointer';
    }
    $('#chart').style.cursor = cur; return;
  }
  const pt = chart.pointFromClick(param, settings.magnet); if (!pt || pt.wrongPane) return;
  const T = TOOLS[g.tool];
  if (T.pts === 1 || g.drawPts.length) chart.setPreview(buildDrawing(g.tool, [...g.drawPts, { t: pt.t, price: pt.price }]));
}
const DRAW_NAME = Object.fromEntries(Object.entries(TOOLS).map(([k, v]) => [k, v.name]));
function drawLabel(d) {
  const f = priceFmt;
  if (d.type === 'long' || d.type === 'short') {
    const s = d.type === 'long' ? 1 : -1; const rw = s * (d.tp - d.p1.price), rk = s * (d.p1.price - d.p2.price);
    return `${DRAW_NAME[d.type]} ${f(d.p1.price)}・盈虧比 ${rw > 0 && rk > 0 ? (rw / rk).toFixed(2) : '—'}`;
  }
  if (d.type === 'vline') return DRAW_NAME[d.type];
  if (!d.p2) return `${DRAW_NAME[d.type]} ${f(d.p1.price)}`;
  if (d.type === 'range') { const p = (d.p2.price / d.p1.price - 1) * 100; return `${DRAW_NAME[d.type]} ${p >= 0 ? '+' : ''}${p.toFixed(2)}%`; }
  return `${DRAW_NAME[d.type] || d.type} ${f(d.p1.price)}→${f(d.p2.price)}`;
}
function renderDrawCount() {
  const g = game; const list = g.drawings[g.sel]; const n = list.length;
  $('#draw-undo').disabled = !n; $('#draw-clear').disabled = !n;
  const el = $('#draw-list'); el.hidden = !n;
  const allLocked = n && list.every((d) => d.locked);
  el.innerHTML = n ? `<span class="dl-title">我的畫線</span><button class="dl-lockall" id="draw-lockall">${allLocked ? '🔓 全部解鎖' : '🔒 全部鎖定'}</button>` + list.map((d, i) => `<span class="dl ${i === g.selDraw ? 'on' : ''} ${d.locked ? 'locked' : ''}" data-i="${i}">${i + 1}. ${drawLabel(d)}<button data-lock="${i}" aria-label="${d.locked ? '解鎖' : '鎖定'}" title="${d.locked ? '已鎖定，點一下解鎖' : '點一下鎖定（固定住不能拖）'}">${d.locked ? '🔒' : '🔓'}</button><button data-del="${i}" aria-label="刪除">✕</button></span>`).join('') : '';
  const sd = list[g.selDraw];
  $('#draw-sel').hidden = !sd;
  if (sd) $('#draw-lock').textContent = sd.locked ? '🔓 解鎖' : '🔒 鎖定';
}
const DRAG_TIP = {
  trend: '拖白點＝只動一端・拖線身＝整條移動', seg: '拖白點＝只動一端・拖線身＝整條移動', xline: '拖白點＝只動一端・拖線身＝整條移動',
  hline: '上下拖可以移動這條線', hray: '拖白點或線身移動', vline: '左右拖可以移動這條線',
  channel: '拖兩端白點改方向、中間白點改寬度・拖通道內整個移動', rect: '拖四個角改大小・拖中間整個移動',
  fib: '拖白點改起訖・拖線身整組移動', range: '拖白點改起訖・拖中間整個移動',
  long: '拖綠色上緣＝目標、紅色下緣＝停損、左邊＝進場、右邊＝時間', short: '拖綠色下緣＝目標、紅色上緣＝停損、左邊＝進場、右邊＝時間',
};
function selectDrawing(i, quiet) {
  const g = game; g.selDraw = i;
  chart.setDrawings(g.drawings[g.sel], i); renderDrawCount();
  if (i >= 0 && !quiet) {
    sfx('click'); const d = g.drawings[g.sel][i];
    toast(d.locked ? '🔒 已鎖定，要移動請先解鎖' : DRAG_TIP[d.type] || '拖動可以移動', '');
  }
}
function deleteDrawing(i) {
  const g = game; g.drawings[g.sel].splice(i, 1); g.selDraw = -1;
  chart.setDrawings(g.drawings[g.sel]); renderDrawCount(); sfx('click'); toast('🗑 已刪除這條線', '');
}
$('#draw-list').addEventListener('click', (e) => {
  const del = e.target.closest('button[data-del]'); if (del) { deleteDrawing(+del.dataset.del); return; }
  const lk = e.target.closest('button[data-lock]'); if (lk) { toggleLock(+lk.dataset.lock); return; }
  if (e.target.closest('#draw-lockall')) {
    const list = game.drawings[game.sel]; const lock = !list.every((d) => d.locked);
    list.forEach((_, i) => toggleLock(i, lock)); toast(lock ? '🔒 這檔的畫線全部鎖定' : '🔓 已全部解鎖', ''); return;
  }
  const c = e.target.closest('.dl'); if (c) selectDrawing(+c.dataset.i === game.selDraw ? -1 : +c.dataset.i);
});
$('#draw-del').addEventListener('click', () => { if (game.selDraw >= 0) deleteDrawing(game.selDraw); });
$('#draw-lock').addEventListener('click', () => { if (game.selDraw >= 0) toggleLock(game.selDraw); });
// 鎖定：固定住的線不能被拖動（還是可以選取、刪除）
function toggleLock(i, force) {
  const g = game; const d = g.drawings[g.sel][i]; if (!d) return;
  d.locked = force ?? !d.locked;
  chart.setDrawings(g.drawings[g.sel], g.selDraw); renderDrawCount(); sfx('click');
  if (force == null) toast(d.locked ? `🔒 已鎖定這條${DRAW_NAME[d.type]}，不會再被拖動` : `🔓 已解鎖，可以拖動了`, '');
}
// 工具面板（像 TradingView 左邊的畫線工具列）
function renderPalette() {
  $('#draw-palette').innerHTML = `<div class="dp-head"><b>✏️ 畫線工具</b><button class="mini" id="dp-close">✕</button></div>` +
    TOOL_GROUPS.map(([name, ids]) => `<div class="dp-group"><small>${name}</small><div class="dp-grid">${ids.map((t) => `<button class="dp-tool ${game?.tool === t ? 'on' : ''}" data-tool="${t}"><span>${TOOLS[t].icon}</span>${TOOLS[t].name}</button>`).join('')}</div></div>`).join('');
}
$('#draw-palette').addEventListener('click', (e) => {
  if (e.target.closest('#dp-close')) { $('#draw-palette').hidden = true; return; }
  const b = e.target.closest('.dp-tool'); if (!b || !game) return;
  sfx('click'); setTool(b.dataset.tool);
});
$('#draw-chips').addEventListener('click', (e) => {
  const c = e.target.closest('.chip'); if (!c || !game) return;
  const t = c.dataset.draw; sfx('click');
  if (t === 'more') { const p = $('#draw-palette'); if (p.hidden) renderPalette(); p.hidden = !p.hidden; return; }
  if (t === 'clear') { game.drawings[game.sel] = []; game.selDraw = -1; chart.setDrawings([]); setTool(null); renderDrawCount(); toast('🗑 已清除這檔的畫線', ''); return; }
  if (t === 'undo') { game.drawings[game.sel].pop(); game.selDraw = -1; chart.setDrawings(game.drawings[game.sel]); renderDrawCount(); toast('↶ 已刪除上一條線', ''); return; }
  if (t === 'magnet') { settings.magnet = !settings.magnet; saveSettings(); c.classList.toggle('on', settings.magnet); chart.setMagnet(!!game.tool && settings.magnet); toast(settings.magnet ? '🧲 磁鐵開啟：畫線會吸到 K 線的開高低收' : '磁鐵關閉：可以畫在任意位置', ''); return; }
  if (t === 'max') { setChartMax(!document.body.classList.contains('chart-max')); return; }
  setTool(game.tool === t ? null : t);
});
// 圖表放大（全螢幕看盤＋畫線）
function setChartMax(on) {
  document.body.classList.toggle('chart-max', on);
  $('#draw-chips .chip[data-draw=max]').textContent = on ? '🗗 縮小' : '⛶ 放大';
  $('#max-bar').hidden = !on;
  renderMaxBar();
  if (on) toast('⛶ 放大看盤：雙指或滾輪縮放 K 線，拖曳左右移動；按「🗗 縮小」或 Esc 回去', '');
}
function renderMaxBar() {
  const g = game; if (!g || $('#max-bar').hidden) return;
  $('#mx-play').textContent = g.speed === 'bar' ? '▶ 下一根' : g.playing ? '⏸ 暫停' : '▶ 開始';
  $('#mx-info').innerHTML = `${esc($('#hud-round').textContent)}・${esc($('#hud-total').textContent)}　<b>${esc($('#hud-equity').textContent)}</b> <span class="${$('#hud-ret').className}">${esc($('#hud-ret').textContent)}</span>`;
}
$('#mx-play').addEventListener('click', () => { togglePlay(); renderMaxBar(); });
$('#mx-skip').addEventListener('click', () => { skipNext(); renderMaxBar(); });
$('#mx-exit').addEventListener('click', () => setChartMax(false));
$('#btn-max').addEventListener('click', () => { sfx('click'); setChartMax(true); });

function renderTfChips() {
  const g = game; const list = tfList(g.sel);
  $('#tf-chips').innerHTML = list.map((tf) => `<button class="chip ${tf === g.tf ? 'on' : ''}" data-tf="${tf}">${TF[tf].label}</button>`).join('');
}
$('#tf-chips').addEventListener('click', async (e) => {
  const c = e.target.closest('.chip'); if (!c || !game) return;
  const tf = c.dataset.tf; if (tf === game.tf) return;
  sfx('click'); const was = game.playing; stopAuto();
  try { loading(true, `載入 ${TF[tf].long}…`); await ensureView(game.sel, tf); }
  catch (err) { loading(false); toast(`😵 ${err.message}`, ''); if (was) play(); return; }
  loading(false);
  game.tf = tf; renderTfChips(); rebuildChart(); renderAll(); if (was) play();
});

function renderAssetTabs() {
  const g = game; const el = $('#asset-tabs');
  el.hidden = g.n < 2 && !g.cfg.free;
  if (el.hidden) return;
  const p = prices();
  el.innerHTML = (g.cfg.free ? '<button class="atab atab-add" id="btn-add-asset">＋ 加入標的</button>' : '') + g.A.map((x, a) => {
    const chg = p[a] / x.p0 - 1;
    const ex = g.me.exposure(a, p);
    const pos = Math.abs(ex) < 0.005 ? '' : `<em class="${ex > 0 ? 'pos-t' : 'neg-t'}">${ex > 0 ? '多' : '空'}${Math.round(Math.abs(ex) * 100)}%</em>`;
    return `<button class="atab ${a === g.sel ? 'on' : ''}" data-a="${a}"><span>${assetIcon(g, a)}</span><b>${esc(assetLabel(g, a))}</b><small class="${chg >= 0 ? 'pos-t' : 'neg-t'}">${pct(chg, 1)}</small>${pos}</button>`;
  }).join('');
}
$('#asset-tabs').addEventListener('click', async (e) => {
  if (e.target.closest('#btn-add-asset')) { sfx('click'); openMarket(); return; }
  const b = e.target.closest('.atab'); if (!b || !game) return;
  const a = +b.dataset.a; if (a === game.sel) return;
  sfx('click');
  await selectAsset(a);
});
async function selectAsset(a) {
  try { loading(true, '載入 K 線…'); if (!tfList(a).includes(game.tf)) game.tf = DURATIONS[game.cfg.dur].view[game.kind]; await ensureView(a, game.tf); }
  catch (err) { loading(false); toast(`😵 ${err.message}`, ''); return; }
  loading(false);
  game.sel = a; game.tool = null; setTool(null); renderAssetTabs(); renderTfChips(); rebuildChart(); renderAll();
  $(`.atab[data-a="${a}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

// ---------- 全市場模式：市場清單＋遊戲中加入標的 ----------
const MARKET_CAT_ALL = '全部';
const freeState = { cat: MARKET_CAT_ALL, q: '', filter: 'all' };
// 這檔在比賽期間有沒有資料（開賽前也要有一段歷史）
function freeOk(asset) {
  const g = game; const c = coverage(asset, g.btf);
  return !!c && c.from <= g.ws - 40 * g.bsec && c.to >= g.we - 2 * g.bsec;
}
function openMarket() {
  const g = game; if (!g || g.over) return;
  const was = g.playing; stopAuto();
  modal(`<h2>🌐 ${MARKET_NAME[g.market]}市場</h2>
    <p class="note">點任何一檔就能打開它的 K 線來交易，自己搭配投資組合。比賽時間會暫停，選好再繼續。</p>
    <div class="mk-bar"><input type="search" id="mk-q" class="search" placeholder="🔍 搜尋名稱或代號" autocomplete="off" value="${esc(freeState.q)}">
      <div class="seg mk-filter" id="mk-filter"><button data-v="all">全部</button><button data-v="open">已開啟</button><button data-v="held">持倉</button></div></div>
    <div class="chips cat-chips" id="mk-cats"></div>
    <div class="mk-grid" id="mk-grid"></div>`, () => { if (was && game && !game.over) play(); });
  const render = () => {
    const p = prices();
    const all = manifest.assets.filter((a) => a.market === g.market);
    const cats = [...new Set(all.map((a) => a.cat).filter(Boolean))];
    $('#mk-cats').innerHTML = [MARKET_CAT_ALL, ...cats].map((c) => `<button class="chip ${c === freeState.cat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
    $$('#mk-filter button').forEach((b) => b.classList.toggle('on', b.dataset.v === freeState.filter));
    const q = freeState.q.trim().toLowerCase();
    const idxOf = (id) => g.A.findIndex((x) => x.asset.id === id);
    const list = all.filter((a) => {
      if (freeState.cat !== MARKET_CAT_ALL && a.cat !== freeState.cat) return false;
      if (q && ![a.name, a.ticker, a.id].some((s) => String(s).toLowerCase().includes(q))) return false;
      const i = idxOf(a.id);
      if (freeState.filter === 'open' && i < 0) return false;
      if (freeState.filter === 'held' && (i < 0 || !g.me.pos[i].units)) return false;
      return true;
    });
    // 已開啟的排前面
    list.sort((x, y) => (idxOf(y.id) >= 0) - (idxOf(x.id) >= 0));
    $('#mk-grid').innerHTML = list.map((a) => {
      const i = idxOf(a.id); const ok = i >= 0 || freeOk(a);
      let badge = '';
      if (i >= 0) {
        const chg = p[i] / g.A[i].p0 - 1; const ex = g.me.exposure(i, p);
        const ais = g.ais.filter((x) => x.acc.pos[i].units).length;
        badge = `<span class="mk-chg ${chg >= 0 ? 'pos-t' : 'neg-t'}">${pct(chg, 1)}</span>` +
          (Math.abs(ex) >= 0.005 ? `<em class="${ex > 0 ? 'pos-t' : 'neg-t'}">我${ex > 0 ? '多' : '空'}${Math.round(Math.abs(ex) * 100)}%</em>` : '') +
          (ais ? `<em>🤖×${ais}</em>` : '') + (i === g.sel ? '<em class="mk-now">看盤中</em>' : '');
      } else if (!ok) badge = '<em class="mk-na">這段期間沒資料</em>';
      return `<button class="mk-item ${i >= 0 ? 'open' : ''} ${ok ? '' : 'na'}" data-id="${esc(a.id)}"><span class="ai">${a.icon}</span><div><b>${esc(a.name)}</b><small>${esc(a.ticker)}${a.cat ? ` · ${esc(a.cat)}` : ''}</small></div><div class="mk-badges">${badge}</div></button>`;
    }).join('') || '<div class="empty" style="grid-column:1/-1">找不到符合的標的</div>';
  };
  render();
  $('#mk-q').addEventListener('input', (e) => { freeState.q = e.target.value; render(); });
  $('#mk-cats').onclick = (e) => { const c = e.target.closest('.chip'); if (!c) return; sfx('click'); freeState.cat = c.dataset.cat; render(); };
  $('#mk-filter').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; sfx('click'); freeState.filter = b.dataset.v; render(); };
  $('#mk-grid').onclick = async (e) => {
    const b = e.target.closest('.mk-item'); if (!b) return;
    if (b.classList.contains('na')) { sfx('error'); toast('這檔在這段比賽期間沒有足夠的歷史資料（可能還沒上市）', ''); return; }
    sfx('click');
    const asset = manifest.assets.find((a) => a.id === b.dataset.id);
    let a = g.A.findIndex((x) => x.asset.id === asset.id);
    if (a < 0) {
      try { a = await loadAsset(asset); }
      catch (err) { loading(false); toast(`😵 ${err.message}`, ''); return; }
      sysMsg(`➕ 加入 ${asset.icon} ${asset.name}（${asset.ticker}）到觀察清單，可以開始交易了。`);
    }
    closeModal();
    if (a !== g.sel) await selectAsset(a);
  };
}
// 比賽中途載入一檔新標的（和開局載入的方式一樣：基準 K 線＋盤中走勢）
async function loadAsset(asset) {
  const g = game;
  loading(true, `載入 ${asset.name} 的 K 線…`);
  const base = toCandles(await getRows(asset, g.btf, g.ws - g.warmSec, g.we + g.bsec));
  const x = { asset, base, off: tzOffsetFn(asset), views: {} };
  x.idx = g.timeline.map((t) => lastLE(base, t));
  if (!(x.idx[0] >= 30)) throw new Error(`${asset.name} 在比賽開始前的歷史資料不足（可能還沒上市）`);
  x.ind = computeAll(base);
  const ftf = g.kind === 'crypto'
    ? (g.cfg.dur === 'day' ? '1m' : g.btf === '1d' ? '1h' : '15m')
    : ['5m', '1h', '1d'].find((tf) => tfAvailable(asset, tf, g.ws, g.we)) || g.btf;
  loading(true, `載入 ${asset.name} 的盤中走勢…`);
  x.fine = toCandles(await getRows(asset, ftf, g.ws, g.we + TF[ftf].sec)).filter((c) => c.time >= g.ws && c.time < g.we);
  if (!x.fine.length) x.fine = base.filter((c) => c.time >= g.ws && c.time < g.we);
  if (!x.fine.length) throw new Error(`${asset.name} 在這段期間沒有交易資料`);
  x.ftf = ftf; x.fsec = TF[ftf].sec;
  const pi = lowerBound(base, g.ws) - 1;
  x.prevClose = pi >= 0 ? base[pi].close : x.fine[0].open;
  x.p0 = x.prevClose;
  // 加進遊戲：所有帳戶多一個部位欄位（手續費表和帳戶共用同一個陣列）
  const a = g.A.length;
  g.A.push(x); g.n = g.A.length;
  g.fees.push(feeModel(asset, { leverage: g.margin ? 2 : 1, allowShort: g.margin, dayTrade: g.cfg.dur === 'day' }));
  for (const acc of [g.me, ...g.ais.map((y) => y.acc)]) acc.pos.push({ units: 0, cost: 0 });
  for (const y of g.ais) { y.last.push(-99); y.held.push(false); }
  g.drawings.push([]);
  const higher = TF_ORDER.filter((tf) => TF[tf].sec >= g.bsec * 4 && tfList(a).includes(tf));
  g.aiTf.push({ entry: g.btf, trend: higher[0] || null });
  loading(true, `載入 ${asset.name} 的 K 線…`);
  try { await ensureView(a, tfList(a).includes(g.tf) ? g.tf : DURATIONS[g.cfg.dur].view[g.kind]); } catch (e) { /* 換到這檔時會再試一次 */ }
  loading(false);
  renderHudName(); renderAssetTabs();
  return a;
}

function updateParamChip() {
  const k = presetKey(game ? game.market : 'crypto');
  $('#btn-params').textContent = `⚙️ 參數：${k === 'custom' ? '自訂' : PRESETS[k].label}`;
}

// 遊戲中更換指標參數：重算指標並重畫圖
async function applyParamsInGame() {
  if (!game || game.over) return;
  game.params = currentParams(game.market);
  // 週期變長時補載更多歷史，讓長天期 EMA 也和看盤軟體一致
  try {
    loading(true, '載入更多歷史 K 線…');
    for (let a = 0; a < game.n; a++) for (const tf of Object.keys(game.A[a].views)) await ensureView(a, tf);
  } catch (e) { toast(`⚠️ ${e.message}`, ''); }
  loading(false);
  rebuildChart();
  updateParamChip();
  renderAll();
}

function markAll() {
  const p = prices();
  game.me.mark(p);
  game.ais.forEach((x) => x.acc.mark(p));
}

// AI：跟玩家看同樣的圖（同樣的參數、含未收盤 K 棒），各自用擅長的指標判斷，偶爾會判斷錯誤
function aiCharts(a, te) {
  const g = game; const out = {};
  for (const role of ['entry', 'trend']) {
    const tf = g.aiTf[a][role]; if (!tf) continue;
    const bars = viewBars(a, tf, te).slice(-700); // 700 根已足夠讓指標收斂
    out[role] = readChart({ bars, disp: computeDisplay(bars, g.params), ind: computeAll(bars) }, TF[tf].label + (TF[tf].sec >= 86400 ? 'K' : ''));
  }
  return out;
}
function aiTurn(te, first = false) {
  const g = game; const p = prices(te);
  const used = new Set(g.ais.flatMap((x) => x.basket));
  const charts = g.A.map((x, a) => {
    if (!used.has(a)) return null;
    const i = idxLE(x.base, te - 1);
    return first || (i >= 0 && x.base[i].time + g.bsec === te) ? aiCharts(a, te) : null;
  });
  for (const x of g.ais) {
    if (x.acc.equity(p) <= 0) continue; // 已經爆倉歸零
    const w = 1 / x.basket.length;
    for (const a of x.basket) {
      if (!charts[a]) continue; // 這檔這一步沒有新 K 棒
      const P = x.acc.pos[a];
      const pos = x.acc.exposure(a, p) / (w * x.lev);
      if (P.units === 0) x.held[a] = false;
      const unreal = P.units > 0 ? p[a] / P.cost - 1 : P.units < 0 ? P.cost / p[a] - 1 : 0;
      const ctx = {
        entry: charts[a].entry, trend: charts[a].trend, pos: Math.abs(pos) < 1e-6 ? 0 : pos, unreal: unreal * x.lev, first, rand: x.rand,
        errMul: g.errMul, allowShort: g.cfg.allowShort, since: g.k - x.last[a], held: x.held[a], markHeld: () => { x.held[a] = true; },
      };
      const d = x.def.decide(ctx);
      if (!d) continue;
      const tag = g.n > 1 ? `【${assetLabel(g, a)}】` : '';
      if (d.noTrade) { feedMsg(x.def, tag + d.say, null); if (d.mistake) noteMistake(x, d.mistake, a); continue; }
      let target = d.target;
      if (!g.cfg.allowShort) target = Math.max(0, target);
      const tr = x.acc.setExposure(a, target * w * x.lev, p, te, x.lev);
      if (tr) {
        x.last[a] = g.k;
        if (d.mistake) { tr.mistake = d.mistake; noteMistake(x, d.mistake, a); }
        feedMsg(x.def, tag + d.say + (x.lev > 1 ? `（${x.lev}x）` : ''), tr);
      }
    }
  }
  if (g.focus) updateMarkers();
}
function noteMistake(x, type, a) {
  x.mistakes[type] = (x.mistakes[type] || 0) + 1;
  x.mistakeLog.push({ type, k: game.k, a });
}

const SPEEDS = [['bar', '逐根'], [1, '1x'], [5, '5x'], [30, '30x'], [60, '1分/秒'], [300, '5分/秒'], [900, '15分/秒'], [3600, '1時/秒'], [14400, '4時/秒'], [86400, '1天/秒']];
// 預設速度：讓一局大約 6 分鐘玩完（以實際有交易的時間計算，股票休市不算）
function defaultSpeed(activeSec) {
  const ideal = activeSec / 360;
  return SPEEDS.filter(([v]) => v !== 'bar').reduce((best, [v]) => (Math.abs(Math.log(v / ideal)) < Math.abs(Math.log(best / ideal)) - 1e-9 ? v : best), 1);
}
const fmtDur = (sec) => (sec >= 3600 ? `${Math.floor(sec / 3600)} 小時 ${Math.round((sec % 3600) / 60)} 分` : sec >= 60 ? `${Math.round(sec / 60)} 分鐘` : `${Math.round(sec)} 秒`);
function renderSpeed() {
  $('#speed-seg').innerHTML = SPEEDS.map(([v, t]) => `<button data-v="${v}" class="${String(v) === String(game.speed) ? 'on' : ''}">${t}</button>`).join('');
  const bar = game.speed === 'bar';
  $('#btn-play').innerHTML = bar ? `<span>▶</span><small>下一根 ${TF[game.tf].label}</small>` : game.playing ? '<span>⏸</span><small>暫停</small>' : '<span>▶</span><small>開始</small>';
  $('#btn-play').classList.toggle('on', game.playing);
  renderSpeedEta(); renderMaxBar();
}
function play() {
  const g = game; if (!g || g.over || g.playing) return;
  if (g.speed === 'bar') { skipNext(); return; }
  g.playing = true; $('#btn-play').classList.remove('pulse');
  clearInterval(autoTimer); autoTimer = setInterval(() => advance(game.speed * 0.2), 200);
  renderSpeed();
}
function stopAuto() {
  clearInterval(autoTimer); autoTimer = null;
  if (game) { game.playing = false; if ($('#btn-play')) renderSpeed(); }
}
const togglePlay = () => (!game ? null : game.speed === 'bar' ? skipNext() : game.playing ? stopAuto() : play());

// 時間往前走 dt 秒：途中處理限價單成交、強制平倉、AI 判斷（每根基準 K 棒收盤時）
function advance(dt) {
  const g = game; if (!g || g.over) return;
  let target = Math.min(g.we, g.T + dt);
  // 股票休市時間直接跳到下一次開盤
  if (g.kind === 'stock') {
    const F = g.A[0].fine; const i = idxLE(F, g.T);
    if (i >= 0 && g.T >= F[i].time + g.A[0].fsec && F[i + 1] && target < F[i + 1].time) target = F[i + 1].time + Math.min(dt, g.A[0].fsec);
  }
  let guard = 0;
  while (!g.over && guard++ < 5000) {
    const ev = g.k < g.timeline.length ? g.timeline[g.k] + g.bsec : Infinity;
    const s2 = Math.min(target, ev);
    moveTo(s2);
    if (s2 === ev) { g.k++; markAll(); aiTurn(ev); }
    if (g.k >= g.timeline.length || g.T >= g.we) { refresh(); stopAuto(); setTimeout(finishGame, 600); return; }
    if (s2 >= target) break;
  }
  refresh();
}
function skipNext() {
  const g = game; if (!g || g.over) return;
  $('#btn-play').classList.remove('pulse');
  const rows = g.A[g.sel].views[g.tf]; const sec = TF[g.tf].sec;
  let i = idxLE(rows, g.T); // 目前這根（可能還沒收完）
  let close = i >= 0 ? rows[i].time + sec : g.ws + sec;
  if (close <= g.T + 1e-6) close = rows[i + 1] ? rows[i + 1].time + sec : g.we;
  advance(Math.max(1, Math.min(g.we, close) - g.T));
  sfx('tick');
}

// 把時間移到 t：限價單是否成交、有沒有人爆倉
function moveTo(t) {
  const g = game; const t0 = g.T; if (t <= t0) { g.T = Math.max(t0, t); return; }
  const rng2 = g.A.map((x) => rangeBetween(x, t0, t));
  g.T = t;
  // 掛單：限價單（掛單費率）、觸價單（觸發後以市價成交，吃單費率）
  for (const o of g.orders.slice()) {
    const r = rng2[o.a];
    const hit = o.type === 'stop' ? (o.side === 'buy' ? r.hi >= o.price : r.lo <= o.price) : (o.side === 'buy' ? r.lo <= o.price : r.hi >= o.price);
    if (!hit) continue;
    const p = prices(); p[o.a] = o.price;
    let units = o.units;
    if (!g.margin && o.side === 'sell') units = Math.min(units, g.me.pos[o.a].units);
    if (o.reduce) { const u = g.me.pos[o.a].units; units = o.side === 'sell' ? Math.min(units, Math.max(0, u)) : Math.min(units, Math.max(0, -u)); if (g.fees[o.a].lot) units = Math.floor(units); }
    const tr = units > 0 ? g.me.trade(o.a, o.side === 'buy' ? units : -units, o.price, p, t, { maxGross: g.margin ? g.lev : 1, maker: o.type !== 'stop' }) : null;
    if (tr) tr.kind = o.type;
    g.orders.splice(g.orders.indexOf(o), 1);
    const name = `${o.type === 'stop' ? '觸價' : '限價'}${o.side === 'buy' ? '買' : '賣'}單`;
    if (tr) { toast(`✅ ${name}成交 @ ${priceFmt(o.price)}`, o.side); sfx(o.side); feedMsg({ name: '你', avatar: '😎', color: cssVar('--accent') }, `${name}成交`, tr); updateMarkers(); }
    else toast(`⚠️ ${name}觸發時沒有部位或保證金不足，已取消`, '');
    renderOrders();
  }
  // 強制平倉：用這段時間對自己最不利的價格檢查
  const check = (acc, who) => {
    const worst = acc.pos.map((P, a) => (P.units > 0 ? rng2[a].lo : P.units < 0 ? rng2[a].hi : prices()[a]));
    const closed = acc.checkLiquidation(worst, g.mmr, t, g.market === 'crypto');
    if (closed) closed.forEach((c) => { if (c) c.kind = 'liq'; });
    if (closed) {
      if (who === 'me') {
        g.orders = []; renderOrders(); toast('💥 爆倉了！保證金不足被強制平倉', 'sell'); sfx('lose'); sysMsg('💥 你的部位被強制平倉（爆倉）。槓桿越大，越小的反向波動就會爆倉。'); updateMarkers();
        if (g.me.equity(prices()) <= g.me.startCash * 0.01) {
          stopAuto();
          setTimeout(() => {
            modal(`<h2>💥 爆倉了</h2><p>${g.lev}x 槓桿下，價格只要反向約 ${(100 / g.lev).toFixed(1)}% 就會賠光保證金。${g.market === 'crypto' ? '交易所強平時會收走剩下的維持保證金，' : ''}你的資金已經歸零，沒辦法再下單。</p><p>可以繼續觀戰，看看 AI 們最後誰贏；或直接看結算。</p>
              <div class="modal-actions"><button class="btn" id="liq-watch">👀 繼續觀戰</button><button class="btn btn-primary" id="liq-end">🏁 直接結算</button></div>`);
            $('#liq-watch').onclick = closeModal;
            $('#liq-end').onclick = () => { closeModal(); fastForwardToEnd(); };
          }, 300);
        }
      }
      else feedMsg(who.def, '💥 爆倉了……槓桿開太大', null);
    }
  };
  check(g.me, 'me');
  g.ais.forEach((x) => check(x.acc, x));
}

// 直接跑到結束（不重畫，速度快）
function fastForwardToEnd() {
  const g = game; if (!g || g.over) return;
  loading(true, '快轉到結束…');
  setTimeout(() => {
    let guard = 0;
    while (!g.over && g.k < g.timeline.length && guard++ < 100000) {
      const ev = g.timeline[g.k] + g.bsec; moveTo(Math.min(ev, g.we)); g.k++; markAll(); aiTurn(ev);
    }
    loading(false); refresh(); finishGame();
  }, 50);
}

function refresh() {
  const g = game; if (!chart) return;
  const v = computeView();
  chart.updateTail(v.bars, v.disp, v.ind);
  if (v.bars.length !== g.drawLen && g.drawings[g.sel].length) chart.setDrawings(g.drawings[g.sel], g.selDraw);
  g.drawLen = v.bars.length;
  renderAll();
}

function setOrderType(t) {
  const g = game; g.orderType = t;
  $$('#otype button').forEach((b) => b.classList.toggle('on', b.dataset.v === t));
  $('#price-row').hidden = t === 'market';
  $('#price-label').textContent = t === 'stop' ? '觸發價' : '限價';
  if (t !== 'market') $('#order-price').value = fmtInput(prices()[g.sel]);
  $('#stop-hint').hidden = t !== 'stop';
  updateOrderInfo();
}
const fmtInput = (v) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(5));
const fmtQty = (u, lot) => (lot ? Math.floor(u).toLocaleString('en-US') : u >= 100 ? u.toFixed(2) : u >= 1 ? u.toFixed(4) : u.toPrecision(4));

// 下單價格參考：市價單用現價，限價／觸價用輸入的價格
function orderPrice() {
  const g = game; const p = prices()[g.sel];
  if (g.orderType === 'market') return p;
  const v = parseFloat($('#order-price').value);
  return v > 0 ? v : p;
}
// 這個方向最多能下多少單位（含先平掉反向部位）
function maxUnits(side, price) {
  const g = game; const a = g.sel; const p = prices(); const eq = g.me.equity(p);
  const u = g.me.pos[a].units; if (eq <= 0) return 0;
  const others = g.me.notional(p) - Math.abs(u * p[a]);
  const fee = (g.fees[a].taker || 0) + 0.002;
  if (!g.margin) {
    if (side === 'sell') return Math.max(0, u);
    return Math.max(0, g.me.cash / (price * (1 + fee)));
  }
  const room = (L) => Math.max(0, (g.lev * eq - others - L) / (price * (1 + fee)));
  return side === 'buy' ? Math.max(0, -u) + room(Math.max(0, u) * price) : Math.max(0, u) + room(Math.max(0, -u) * price);
}
function orderUnits(side, price) {
  const g = game; const lot = g.fees[g.sel].lot;
  let u = g.sizeMode === 'qty' ? Math.min(parseFloat($('#order-qty').value) || 0, maxUnits(side, price)) : g.sizePct * maxUnits(side, price);
  if (lot) u = Math.floor(u);
  return u;
}
function updateOrderInfo() {
  const g = game; if (!g || !$('#order-qty')) return;
  const price = orderPrice(); const lot = g.fees[g.sel].lot;
  const mb = maxUnits('buy', price), ms = maxUnits('sell', price);
  if (g.sizeMode === 'pct' && document.activeElement !== $('#order-qty')) $('#order-qty').value = fmtQty(g.sizePct * mb, lot);
  $('#order-pct').value = Math.round(g.sizePct * 100);
  $('#pct-label').textContent = `${Math.round(g.sizePct * 100)}%`;
  const asset = g.A[g.sel].asset;
  $('#qty-unit').textContent = asset.market === 'crypto' ? asset.ticker.split('/')[0] : '股';
  const qty = g.sizeMode === 'qty' ? parseFloat($('#order-qty').value) || 0 : g.sizePct * mb;
  $('#order-info').innerHTML = `≈ ${g.cur}${money(qty * price)}${g.margin ? `・保證金 ${g.cur}${money((qty * price) / g.lev)}` : ''}<br><span class="sep">・</span>可買 ${fmtQty(mb, lot)}・可${g.margin ? '賣／空' : '賣'} ${fmtQty(ms, lot)}`;
  $('#btn-lev').textContent = `槓桿 ${g.lev}x`;
  const open = !$('#order-box').classList.contains('collapsed');
  $('#btn-order-toggle').textContent = `${g.sizeMode === 'qty' ? fmtQty(parseFloat($('#order-qty').value) || 0, lot) + ' ' + $('#qty-unit').textContent : Math.round(g.sizePct * 100) + '%'} ${open ? '▴' : '▾'}`;
  $('#btn-lev').hidden = !g.margin;
  $('#reduce-wrap').hidden = !g.margin;
}

function playerTrade(kind) {
  const g = game;
  if (!g || g.over) return;
  const p = prices(); const a = g.sel; const eq = g.me.equity(p);
  const me = { name: '你', avatar: '😎', color: cssVar('--accent') };
  const tag = g.n > 1 ? `【${assetLabel(g, a)}】` : '';
  if (kind === 'flat') {
    if (!g.me.pos[a].units) { toast('這檔目前沒有部位', ''); sfx('error'); return; }
    closePosition(a); return;
  }
  if (eq <= 0) { toast('資金已歸零', ''); sfx('error'); return; }
  const price = orderPrice();
  let units = orderUnits(kind, price);
  const reduce = g.margin && $('#reduce-only').checked;
  if (reduce) {
    const u = g.me.pos[a].units; const room = kind === 'sell' ? Math.max(0, u) : Math.max(0, -u);
    if (!room) { toast(`只減倉：目前沒有可以${kind === 'sell' ? '賣出的多單' : '回補的空單'}`, ''); sfx('error'); return; }
    units = Math.min(units, room); if (g.fees[a].lot) units = Math.floor(units);
  }
  if (!(units > 0)) { toast(kind === 'sell' && !g.margin ? '手上沒有部位可以賣' : '數量為 0 或保證金不足', ''); sfx('error'); return; }
  const side = kind === 'buy' ? '買' : '賣';
  if (g.orderType !== 'market') {
    const cur = p[a];
    if (g.orderType === 'limit') {
      const marketable = kind === 'buy' ? price >= cur : price <= cur;
      if (!marketable) {
        g.orders.push({ id: g.oid++, a, type: 'limit', side: kind, price, units, reduce });
        toast(`📌 掛限價${side}單 ${fmtQty(units, g.fees[a].lot)} @ ${priceFmt(price)}`, kind); sfx('click'); renderOrders(); return;
      }
    } else {
      // 觸價單：買單觸發價要高於現價（突破追價／空單停損），賣單要低於現價（多單停損）
      if ((kind === 'buy' && price <= cur) || (kind === 'sell' && price >= cur)) { toast(`觸價${side}單的觸發價要${kind === 'buy' ? '高' : '低'}於現價`, ''); sfx('error'); return; }
      g.orders.push({ id: g.oid++, a, type: 'stop', side: kind, price, units, reduce });
      toast(`🎯 設定觸價${side}單 ${fmtQty(units, g.fees[a].lot)}，價格${kind === 'buy' ? '漲到' : '跌到'} ${priceFmt(price)} 時市價成交`, kind); sfx('click'); renderOrders(); return;
    }
  }
  const t = g.me.trade(a, kind === 'buy' ? units : -units, p[a], p, g.T, { maxGross: g.margin ? g.lev : 1 });
  if (!t) { toast('保證金不足', ''); sfx('error'); return; }
  t.kind = 'market';
  sfx(t.side);
  const after = g.me.exposure(a, p);
  const label = Math.abs(after) < 0.005 ? '平倉空手' : after > 0 ? `做多 ${expLabel(after)}` : `放空 ${expLabel(-after)}`;
  toast(`${t.side === 'buy' ? '🟢 市價買進' : '🔴 市價賣出'} ${fmtQty(Math.abs(t.units), g.fees[a].lot)} @ ${priceFmt(p[a])} → ${label}（手續費 ${g.cur}${t.fee.toFixed(2)}）`, t.side);
  feedMsg(me, tag + label, t);
  updateMarkers();
  renderAll();
}

function openLeverage() {
  const g = game; if (!g.margin) return;
  const was = g.playing; stopAuto();
  const steps = LEV_STEPS[g.market];
  modal(`<h2>🎚 調整槓桿</h2><p>目前 <b>${g.lev}x</b>，最高 ${g.maxLev}x。槓桿越高，同樣的保證金能開越大的部位，但價格只要反向約 <b>${(100 / g.lev).toFixed(1)}%</b> 就會爆倉。</p>
    <div class="seg seg-wrap" id="lev-seg">${steps.map((v) => `<button data-v="${v}" class="${v === g.lev ? 'on' : ''}">${v}x</button>`).join('')}</div>
    <p class="note">已持有的部位如果超過新槓桿的上限，就不能調低，請先減倉。</p>
    <div class="modal-actions"><button class="btn btn-primary" id="lev-ok">確定</button></div>`, () => { if (was) play(); });
  let pick = g.lev;
  segBind($('#lev-seg'), (v) => (pick = +v));
  $('#lev-ok').onclick = () => {
    const gross = g.me.gross(prices());
    if (pick < gross - 1e-6) { toast(`目前部位已用到 ${gross.toFixed(2)}x，不能調到 ${pick}x`, ''); sfx('error'); return; }
    g.lev = pick; closeModal(); toast(`🎚 槓桿調整為 ${pick}x`, ''); renderAll();
  };
}
const expLabel = (e) => (e > 1.001 ? `${e.toFixed(e >= 10 ? 0 : 1)}x` : `${Math.round(e * 100)}%`);

function closePosition(a, silent) {
  const g = game; const u = g.me.pos[a].units;
  if (!u) return null;
  const p = prices();
  const t = g.me.trade(a, -u, p[a], p, g.T, { force: true }); t.kind = 'close';
  g.orders = g.orders.filter((o) => !(o.a === a && o.reduce)); // 只減倉的掛單已經沒意義
  const tag = g.n > 1 ? `【${assetLabel(g, a)}】` : '';
  if (!silent) { sfx('sell'); toast(`⬜ ${tag}市價平倉 @ ${priceFmt(p[a])}（手續費 ${g.cur}${t.fee.toFixed(2)}）`, t.side); }
  feedMsg({ name: '你', avatar: '😎', color: cssVar('--accent') }, tag + '平倉', t);
  updateMarkers(); renderOrders(); renderAll();
  return t;
}
let gameTab = 'chart';
function setGameTab(t) {
  gameTab = t;
  $$('#game-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  $('.game-main').classList.toggle('acct-mode', t === 'acct');
  $('#acct-page').hidden = t !== 'acct';
  // 排行與頻道：倉位頁放在倉位頁裡；看盤頁放回側邊
  const dest = t === 'acct' ? $('#acct-side') : $('.side-col');
  dest.append($('#rank-card'), $('#feed-card'));
  $('#screen-game').classList.toggle('acct-tab', t === 'acct');
  if (game) { renderPositions(); renderOrders(); }
  if (t === 'acct' && game) { renderWallet(); renderAcctPage(); }
  if (t === 'chart' && chart) setTimeout(() => chart.chart.timeScale().applyOptions({}), 0);
}
$('#game-tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || !game) return; sfx('click'); setGameTab(b.dataset.tab); });
const KIND_NAME = { market: '市價', limit: '限價', stop: '觸價', close: '平倉', liq: '強平' };
function renderAcctPage() {
  const g = game; if (!g || gameTab !== 'acct') return;
  const nm = (o) => `${o.type === 'stop' ? '觸價' : '限價'}${o.side === 'buy' ? '買' : '賣'}${o.reduce ? '（只減倉）' : ''}`;
  $('#acct-orders').innerHTML = g.orders.length ? g.orders.map((o) => `<div class="arow"><b>${esc(assetLabel(g, o.a))}</b><span class="${o.side === 'buy' ? 'pos-t' : 'neg-t'}">${nm(o)}</span><span>價格 ${priceFmt(o.price)}</span><span>數量 ${fmtQty(o.units, g.fees[o.a].lot)}</span><button class="wclose" data-cancel="${o.id}">取消</button></div>`).join('') : '<div class="wempty">沒有掛單</div>';
  const off = g.A[0].off;
  const tr = g.me.trades.slice(-80).reverse();
  $('#acct-trades').innerHTML = tr.length ? `<div class="trow th"><span>時間</span><span>標的</span><span>類型</span><span>方向</span><span>數量</span><span>價格</span><span>手續費</span></div>` + tr.map((t) => `<div class="trow"><span>${fmtLocal(t.t + off(t.t), true)}</span><span>${esc(assetLabel(g, t.a))}</span><span>${KIND_NAME[t.kind] || (t.maker ? '限價' : '市價')}</span><span class="${t.side === 'buy' ? 'pos-t' : 'neg-t'}">${t.side === 'buy' ? '買' : '賣'}</span><span>${fmtQty(Math.abs(t.units), g.fees[t.a].lot)}</span><span>${priceFmt(t.price)}</span><span>${g.cur}${moneyF(t.fee)}</span></div>`).join('') : '<div class="wempty">還沒有交易</div>';
}
$('#acct-orders').addEventListener('click', (e) => { const b = e.target.closest('[data-cancel]'); if (!b || !game) return; game.orders = game.orders.filter((o) => o.id !== +b.dataset.cancel); sfx('click'); renderOrders(); renderAcctPage(); });

function renderPositions() {
  const g = game; const p = prices(); const el = $('#positions');
  const list = g.me.pos.map((P, a) => ({ P, a })).filter((x) => x.P.units);
  el.hidden = !list.length || gameTab === 'acct';
  $('#tab-badge').textContent = list.length || g.orders.length ? `${list.length} 持倉${g.orders.length ? `・${g.orders.length} 掛單` : ''}` : '';
  el.innerHTML = list.map(({ P, a }) => {
    const asset = g.A[a].asset; const unit = asset.market === 'crypto' ? asset.ticker.split('/')[0] : '股';
    const pnl = P.units * (p[a] - P.cost); const base = Math.abs(P.units) * P.cost; const roe = base ? pnl / (g.margin ? base / g.lev : base) : 0;
    return `<span class="pchip ${a === g.sel ? 'sel' : ''}" data-a="${a}"><b>${assetIcon(g, a)} ${esc(assetLabel(g, a))}</b><em class="${P.units > 0 ? 'long' : 'short'}">${P.units > 0 ? '多' : '空'} ${fmtQty(Math.abs(P.units), g.fees[a].lot)} ${unit}</em><span>@${priceFmt(P.cost)}</span><span class="${pnl >= 0 ? 'pos-t' : 'neg-t'}">${pnl >= 0 ? '+' : '-'}${g.cur}${moneyF(Math.abs(pnl))}（${pct(roe, 1)}）</span><button data-close="${a}">平倉</button></span>`;
  }).join('') + (list.length > 1 ? '<button class="pclose-all" id="btn-close-all">全部平倉</button>' : '');
}
$('#positions').addEventListener('click', async (e) => {
  const g = game; if (!g || g.over) return;
  const c = e.target.closest('button[data-close]'); if (c) { closePosition(+c.dataset.close); return; }
  if (e.target.closest('#btn-close-all')) { g.me.pos.forEach((P, a) => { if (P.units) closePosition(a, true); }); sfx('sell'); toast('⬜ 已全部平倉', 'sell'); return; }
  const chip = e.target.closest('.pchip'); if (chip && +chip.dataset.a !== g.sel && g.n > 1) $(`.atab[data-a="${chip.dataset.a}"]`)?.click();
});
$('#wallet').addEventListener('click', (e) => { const c = e.target.closest('button[data-close]'); if (c && game && !game.over) closePosition(+c.dataset.close); });

function renderOrders() {
  const g = game; const el = $('#orders');
  el.hidden = !g.orders.length;
  const nm = (o) => `${o.type === 'stop' ? '觸價' : '限價'}${o.side === 'buy' ? '買' : '賣'}${o.reduce ? '(減倉)' : ''}`;
  el.innerHTML = g.orders.map((o) => `<span class="ord ${o.side}">${g.n > 1 ? esc(assetLabel(g, o.a)) + ' ' : ''}${nm(o)} ${priceFmt(o.price)} × ${fmtQty(o.units, g.fees[o.a].lot)}<button data-id="${o.id}" aria-label="取消">✕</button></span>`).join('');
  if (chart) chart.setOrderLines(g.orders.filter((o) => o.a === g.sel).map((o) => ({ price: o.price, color: o.type === 'stop' ? '#ff922b' : o.side === 'buy' ? cssVar('--up') : cssVar('--down'), title: nm(o) })));
}
$('#orders').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || !game) return;
  game.orders = game.orders.filter((o) => o.id !== +b.dataset.id); sfx('click'); renderOrders();
});

function showFees() {
  const g = game; const wasPlaying = g.playing; stopAuto();
  const rows = g.A.map((x, i) => `<li><b>${esc(assetLabel(g, i))}</b>：${esc(g.fees[i].note)}</li>`).join('');
  modal(`<h2>💸 手續費與槓桿</h2><ul>${rows}</ul>
    <p>市價單＝吃單（taker）費率；限價單掛著等成交＝掛單（maker）費率。槓桿 <b>${g.lev}x</b>，維持保證金 ${(g.mmr * 100).toFixed(1)}%：帳戶淨值跌破部位價值的 ${(g.mmr * 100).toFixed(1)}% 會被強制平倉。</p>
    <p class="note">依各交易所／券商一般用戶（無 VIP、無折扣）公開費率。未計入合約資金費率與融資利息。</p>`, () => { if (wasPlaying) play(); });
}

// ---------------- 畫面更新 ----------------
function clockText(t) {
  const g = game; const off = g.A[0].off;
  if (g.cfg.blind) {
    const day = Math.floor((t - g.ws) / 86400) + 1; const d = new Date((t + off(t)) * 1000);
    return `第 ${day} 天${g.bsec < 86400 ? ` ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}` : ''}`;
  }
  const txt = fmtLocal(t + off(t), true);
  if (g.speed <= 30) { const d = new Date((t + off(t)) * 1000); return `${txt}:${String(d.getUTCSeconds()).padStart(2, '0')}`; }
  return txt;
}
function renderAll() {
  const g = game; const p = prices();
  $('#hud-round').textContent = clockText(g.T);
  const left = Math.max(0, g.we - g.T);
  $('#hud-total').textContent = `剩 ${left >= 86400 ? `${Math.floor(left / 86400)} 天 ` : ''}${Math.floor((left % 86400) / 3600)} 時${left < 86400 ? ` ${Math.floor((left % 3600) / 60)} 分` : ''}`;
  $('#hud-bar').style.width = `${((g.T - g.ws) / (g.we - g.ws)) * 100}%`;
  const eq = g.me.equity(p); const ret = eq / g.cash - 1;
  $('#hud-equity').textContent = g.cur + money(eq);
  queueMicrotask(renderMaxBar);
  const rEl = $('#hud-ret'); rEl.textContent = pct(ret); rEl.className = 'ret ' + (ret >= 0 ? 'pos' : 'neg');

  // 目前標的的部位
  const a = g.sel; const ex = g.me.exposure(a, p);
  const fill = $('#pos-fill');
  const w = Math.min(50, (Math.abs(ex) / Math.max(1, g.lev)) * 50);
  fill.style.left = ex >= 0 ? '50%' : `${50 - w}%`;
  fill.style.width = `${w}%`;
  fill.style.background = ex >= 0 ? 'var(--up)' : 'var(--down)';
  const gross = g.me.gross(p);
  const unitName = g.A[a].asset.market === 'crypto' ? g.A[a].asset.ticker.split('/')[0] : '股';
  $('#pos-text').textContent = (g.n > 1 ? `${assetLabel(g, a)} ` : '') + (Math.abs(ex) < 0.005 ? '空手' : `${ex > 0 ? '做多' : '放空'} ${fmtQty(Math.abs(g.me.pos[a].units), g.fees[a].lot)} ${unitName}（${g.cur}${moneyF(Math.abs(g.me.pos[a].units * p[a]))}）`) + (g.n > 1 ? `・總曝險 ${expLabel(gross)}` : '');
  $('#pos-scale').innerHTML = `<span>空 ${g.lev}x</span><span>0</span><span>多 ${g.lev}x</span>`;
  const pnlEl = $('#pos-pnl'); const P = g.me.pos[a];
  if (P.units !== 0) {
    const unreal = P.units > 0 ? p[a] / P.cost - 1 : P.cost / p[a] - 1;
    const liq = g.margin ? g.me.liqPrice(a, p, g.mmr) : null;
    pnlEl.innerHTML = `成本 ${priceFmt(P.cost)} <span class="${unreal >= 0 ? 'pos-t' : 'neg-t'}">${pct(unreal)}</span>${liq ? `　<span class="liq">強平 ${priceFmt(liq)}</span>` : ''}`;
    chart.setCostLine(P.cost, P.units > 0 ? '多單成本' : '空單成本');
  } else { pnlEl.textContent = ''; chart.setCostLine(null); }
  $('#btn-sell').disabled = !g.margin && P.units <= 0;
  updateOrderInfo();
  $('#last-price').textContent = priceFmt(p[a]);

  if (g.n > 1 || g.cfg.free) renderAssetTabs();
  renderWallet();
  if (gameTab === 'acct') renderAcctPage();
  renderPositions();
  renderRanking();
  renderHelper();
  renderLegend(g.view.bars.length - 1);
}

const moneyF = (v) => (Math.abs(v) < 10000 ? v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : money(v));
const signed = (v) => `${v >= 0 ? '+' : '-'}${game.cur}${moneyF(Math.abs(v))}`;
function renderWallet() {
  const g = game; const p = prices(); const me = g.me;
  const eq = me.equity(p); const notional = me.notional(p);
  const used = g.margin ? notional / g.lev : notional;
  const avail = g.margin ? Math.max(0, eq - used) : Math.max(0, me.cash);
  const unreal = me.pos.reduce((s2, P, a) => s2 + P.units * (p[a] - P.cost), 0);
  const realized = eq - me.startCash - unreal;
  const usePct = eq > 0 ? Math.min(100, (used / eq) * 100) : 100;
  const cls = (v) => (v >= 0 ? 'pos-t' : 'neg-t');
  const rows = [
    ['總資產', `${g.cur}${moneyF(eq)}`, `<span class="${cls(eq - me.startCash)}">${pct(eq / me.startCash - 1)}</span>`],
    [g.margin ? '可用保證金' : '可用現金', `${g.cur}${moneyF(avail)}`, ''],
    [g.margin ? '已用保證金' : '持倉市值', `${g.cur}${moneyF(used)}`, g.margin ? `部位 ${g.cur}${moneyF(notional)}` : ''],
    ['未實現損益', `<span class="${cls(unreal)}">${signed(unreal)}</span>`, ''],
    ['已實現損益', `<span class="${cls(realized)}">${signed(realized)}</span>`, `含手續費 ${g.cur}${moneyF(me.fees)}`],
  ];
  const posRows = me.pos.map((P, a) => {
    if (!P.units) return '';
    const asset = g.A[a].asset; const lot = g.fees[a].lot;
    const unit = asset.market === 'crypto' ? asset.ticker.split('/')[0] : '股';
    const pnl = P.units * (p[a] - P.cost); const base = Math.abs(P.units) * P.cost;
    const roe = base ? pnl / (g.margin ? base / g.lev : base) : 0;
    const liq = g.margin ? me.liqPrice(a, p, g.mmr) : null;
    return `<div class="wpos"><div class="wpos-h"><b>${assetIcon(g, a)} ${esc(assetLabel(g, a))}</b><span class="tag ${P.units > 0 ? 'long' : 'short'}">${P.units > 0 ? '多' : '空'} ${fmtQty(Math.abs(P.units), lot)} ${unit}</span></div>
      <div class="wpos-b"><span>成本 ${priceFmt(P.cost)}</span><span>現價 ${priceFmt(p[a])}</span><span>市值 ${g.cur}${moneyF(Math.abs(P.units * p[a]))}</span>
      <span class="${cls(pnl)}">損益 ${signed(pnl)}（${pct(roe)}）</span>${liq ? `<span class="liq">強平 ${priceFmt(liq)}</span>` : ''}<button class="wclose" data-close="${a}">平倉</button></div></div>`;
  }).join('');
  $('#wallet').innerHTML = `<div class="wgrid">${rows.map(([k, v, sub]) => `<div class="witem"><small>${k}</small><b>${v}</b>${sub ? `<em>${sub}</em>` : ''}</div>`).join('')}
    <div class="witem"><small>資金使用率</small><div class="wbar"><i style="width:${usePct}%;background:${usePct > 80 ? 'var(--down)' : usePct > 50 ? 'var(--gold)' : 'var(--accent2)'}"></i></div><em>${usePct.toFixed(0)}%${g.margin ? `・槓桿上限 ${g.lev}x` : ''}</em></div></div>
    ${posRows ? `<div class="wpos-list">${posRows}</div>` : '<div class="wempty">目前沒有持倉，全部是可用資金</div>'}`;
  $('#pos-avail').textContent = eq <= me.startCash * 0.001 ? '💥 資金已歸零（爆倉），只能觀戰到結束' : `${g.margin ? '可用保證金' : '可用現金'} ${g.cur}${moneyF(avail)}・使用率 ${usePct.toFixed(0)}%`;
}

function standings() {
  const p = prices();
  const rows = [{ id: 'me', name: '你', avatar: '😎', color: cssVar('--accent'), acc: game.me }]
    .concat(game.ais.map((x) => ({ id: x.def.id, name: x.def.name, avatar: x.def.avatar, color: x.def.color, acc: x.acc })));
  rows.forEach((r) => { r.eq = r.acc.equity(p); r.ret = r.eq / game.cash - 1; r.ex = r.acc.exposure(game.sel, p); r.gross = r.acc.gross(p); });
  return rows.sort((a, b) => b.ret - a.ret);
}

function renderRanking() {
  const rows = standings();
  const myRank = rows.findIndex((r) => r.id === 'me') + 1;
  if (game.lastRank && myRank < game.lastRank && game.k > 0 && myRank <= 3 && game.k - (game.rankToastK ?? -99) >= 6) { game.rankToastK = game.k; toast(`⬆️ 排名上升到第 ${myRank} 名！`, 'buy'); sfx('rankup'); }
  game.lastRank = myRank;
  const hr = $('#hud-rank'); if (hr) { const prev = hr.dataset.r; hr.querySelector('b').textContent = `${myRank}/${rows.length}`; hr.classList.toggle('r1', myRank === 1); if (prev && +prev !== myRank) { hr.classList.remove('bump'); void hr.offsetWidth; hr.classList.add('bump'); } hr.dataset.r = myRank; }
  $('#ranking').innerHTML = rows.map((r, i) => {
    const pos = game.n > 1 ? `持股 ${Math.round(r.gross * 100)}%` : Math.abs(r.ex) < 0.005 ? '空手' : r.ex > 0 ? `多 ${Math.round(r.ex * 100)}%` : `空 ${Math.round(-r.ex * 100)}%`;
    return `<li class="rank ${r.id === 'me' ? 'me' : ''} ${game.focus === r.id ? 'focus' : ''}" data-id="${r.id}" style="--c:${r.color}">
      <span class="no">${['🥇', '🥈', '🥉'][i] || i + 1}</span><span class="ava">${r.avatar}</span>
      <div><div class="nm">${esc(r.name)}</div><div class="ps">${pos} · ${r.acc.trades.length} 筆</div></div>
      <span class="rv ${r.ret >= 0 ? 'pos-t' : 'neg-t'}">${pct(r.ret, 1)}</span></li>`;
  }).join('');
}
$('#ranking').addEventListener('click', (e) => {
  const li = e.target.closest('.rank'); if (!li || !game) return;
  const id = li.dataset.id;
  game.focus = id === 'me' || game.focus === id ? null : id;
  sfx('click'); updateMarkers(); renderRanking();
  if (game.focus) { const d = AI_MAP[game.focus]; toast(`👀 圖上顯示 ${d.avatar}${d.name} 的買賣點`, ''); }
});

function tradeMarkers(trades, a, mine, def) {
  const up = cssVar('--up'), down = cssVar('--down');
  return trades.filter((t) => t.a === a).map((t) => mine
    ? { t: t.t - 1, position: t.side === 'buy' ? 'belowBar' : 'aboveBar', shape: t.side === 'buy' ? 'arrowUp' : 'arrowDown', color: t.side === 'buy' ? up : down, text: t.side === 'buy' ? '我買' : '我賣', size: 1.4 }
    : { t: t.t - 1, position: t.side === 'buy' ? 'belowBar' : 'aboveBar', shape: 'circle', color: def.color, text: def.avatar + (t.side === 'buy' ? '買' : '賣'), size: 1 });
}
function updateMarkers() {
  const g = game; if (!chart) return;
  const list = tradeMarkers(g.me.trades, g.sel, true);
  if (g.focus) { const x = g.ais.find((y) => y.def.id === g.focus); list.push(...tradeMarkers(x.acc.trades, g.sel, false, x.def)); }
  chart.setMarkers(list);
}

function renderHelper() {
  const body = $('#helper-body');
  if (!settings.helper) { body.innerHTML = '<span class="sig neutral">小幫手休息中（點右上「顯示」打開）</span>'; $('#btn-helper-toggle').textContent = '顯示'; return; }
  $('#btn-helper-toggle').textContent = '隱藏';
  const v = game.view;
  const sigs = v.bars.length > 2 ? readDisplaySignals(v.disp, v.ind, v.bars, v.bars.length - 1) : [];
  body.innerHTML = `<span class="sig neutral">依 ${TF[game.tf].long} 判讀</span>` + (sigs.map((s) => `<span class="sig ${s.tone}">${esc(s.text)}</span>`).join('') || '<span class="sig neutral">目前沒有明顯訊號</span>');
}
$('#btn-helper-toggle').onclick = () => { settings.helper = !settings.helper; saveSettings(); renderHelper(); };

function renderLegend(i) {
  if (!game || !game.view) return;
  const { bars, disp: d, ind } = game.view; const c = bars[i]; if (!c) return;
  const chg = i > 0 ? c.close / bars[i - 1].close - 1 : 0;
  const f = (v) => (v == null ? '-' : priceFmt(v));
  const n = (v, k = 2) => (v == null ? '-' : v.toFixed(k));
  const asset = game.A[game.sel].asset;
  const volUnit = asset.market === 'tw' && !asset.id.startsWith('^') ? ' 張' : '';
  const forming = i === bars.length - 1 && c.time + TF[game.tf].sec > game.T ? '<span class="live">● 未收盤</span>' : '';
  let html = `<div class="ohlc"><b>${TF[game.tf].long}</b> 開 ${f(c.open)} 高 ${f(c.high)} 低 ${f(c.low)} 收 ${f(c.close)} <span class="${chg >= 0 ? 'pos-t' : 'neg-t'}">${pct(chg)}</span>　量 ${volFmt(c.volume)}${volUnit} ${forming}</div>`;
  if (chart.overlays.ma) html += d.ma.map((m) => `<span style="color:${m.color}">MA${m.n} ${f(m.v[i])}</span>`).join('');
  if (chart.overlays.ema) html += d.ema.map((m) => `<span style="color:${m.color}">EMA${m.n} ${f(m.v[i])}</span>`).join('');
  if (chart.overlays.vwap) html += `<span style="color:${COLORS.vwap}">VWAP ${d.vwap[i] == null ? '（小時線以下才有）' : f(d.vwap[i])}</span>`;
  if (chart.overlays.sar) html += `<span style="color:${COLORS.sar}">SAR ${f(d.sar[i])}</span>`;
  if (chart.overlays.boll) html += `<span style="color:${COLORS.boll}">BOLL(${d.p.boll.n},${d.p.boll.k}) 上 ${f(d.boll.upper[i])} 中 ${f(d.boll.mid[i])} 下 ${f(d.boll.lower[i])}</span>`;
  if (chart.overlays.don) html += `<span style="color:${COLORS.don}">通道(20) ${f(ind.don20.upper[i])} / ${f(ind.don20.lower[i])}</span>`;
  const m = d.p.macd;
  if (chart.sub === 'macd') { const [n1, n2, n3] = d.p.macdNames; html += `<span>MACD(${m.f},${m.s},${m.sig})</span><span style="color:${COLORS.dif}">${n1} ${f(d.macd.dif[i])}</span><span style="color:${COLORS.dea}">${n2} ${f(d.macd.dea[i])}</span><span>${n3} ${f(d.macd.hist[i])}</span>`; }
  if (chart.sub === 'obv') html += `<span style="color:${COLORS.obv}">OBV ${d.obv[i] == null ? '-' : volFmt(d.obv[i])}</span><span style="color:${COLORS.obvMa}">MA20 ${d.obvMa[i] == null ? '-' : volFmt(d.obvMa[i])}</span>`;
  if (chart.sub === 'atr') html += `<span style="color:${COLORS.atr}">ATR(14) ${f(d.atr[i])}</span>`;
  if (chart.sub === 'cci') html += `<span style="color:${COLORS.cci}">CCI(20) ${n(d.cci[i])}</span>`;
  if (chart.sub === 'wr') html += `<span style="color:${COLORS.wr}">%R(14) ${n(d.wr[i])}</span>`;
  if (chart.sub === 'dmi') html += `<span>DMI(14)</span><span style="color:${COLORS.pdi}">+DI ${n(d.dmi.plus[i])}</span><span style="color:${COLORS.mdi}">-DI ${n(d.dmi.minus[i])}</span><span style="color:${COLORS.adx}">ADX ${n(d.dmi.adx[i])}</span>`;
  if (chart.sub === 'rsi') html += d.rsi.map((r) => `<span style="color:${r.color}">RSI${r.n} ${n(r.v[i])}</span>`).join('');
  if (chart.sub === 'kd') {
    const k = d.p.kd;
    html += `<span>${d.p.kdName}(${k.n},${k.m1},${k.m2})</span><span style="color:${COLORS.k}">K ${n(d.kd.K[i])}</span><span style="color:${COLORS.d}">D ${n(d.kd.D[i])}</span>`;
    if (k.j) html += `<span style="color:${COLORS.j}">J ${n(d.kd.J[i])}</span>`;
  }
  $('#legend').innerHTML = html;
}

function feedMsg(who, text, trade) {
  const feed = $('#feed');
  const tag = trade ? `<span class="tg ${trade.side}">${trade.side === 'buy' ? '買' : '賣'} ${priceFmt(trade.price)}</span>` : '';
  const div = document.createElement('div');
  div.className = 'msg';
  div.style.setProperty('--c', who.color);
  div.innerHTML = `<span class="ava">${who.avatar}</span><div class="bub"><b>${esc(who.name)}${tag}</b>${esc(text)}</div>`;
  feed.prepend(div);
  while (feed.children.length > 60) feed.lastChild.remove();
}
function sysMsg(text) {
  const div = document.createElement('div'); div.className = 'msg sys';
  div.innerHTML = `<span class="ava">📢</span><div class="bub">${esc(text)}</div>`;
  $('#feed').prepend(div);
}
function toast(text, cls) {
  const t = document.createElement('div'); t.className = 'toast ' + (cls || ''); t.textContent = text;
  $('#toast-zone').appendChild(t); setTimeout(() => t.remove(), 2700);
}

// ---------------- 操作 ----------------
$('#btn-buy').onclick = () => playerTrade('buy');
$('#btn-sell').onclick = () => playerTrade('sell');
$('#btn-flat').onclick = () => playerTrade('flat');
$('#btn-play').onclick = () => { sfx('click'); togglePlay(); };
$('#btn-skip').onclick = () => skipNext();
$('#speed-seg').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || !game) return;
  const v = b.dataset.v === 'bar' ? 'bar' : +b.dataset.v;
  if (v === 'bar') stopAuto();
  game.speed = v; sfx('click'); renderSpeed();
});
setInterval(() => { if (game && game.playing && $('#speed-eta')) renderSpeedEta(); }, 2000);
function renderSpeedEta() { $('#speed-eta').textContent = game.speed === 'bar' ? '逐根模式：按一下前進一根 K 線' : `約 ${fmtDur(Math.max(0, game.active * (1 - (game.T - game.ws) / (game.we - game.ws))) / game.speed)} 結束`; }
$('#otype').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || !game) return; sfx('click'); setOrderType(b.dataset.v); });
$('#price-row').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-d]'); if (!b) return;
  const inp = $('#order-price'); const v = parseFloat(inp.value) || prices()[game.sel];
  inp.value = fmtInput(v * (1 + (+b.dataset.d) / 100)); updateOrderInfo();
});
$('#order-price').addEventListener('input', () => updateOrderInfo());
// 點輸入框時全選，方便直接打新數字
for (const id of ['#order-qty', '#order-price', '#cap-input']) {
  const el = $(id); let fresh = false;
  el.addEventListener('focus', () => { fresh = true; setTimeout(() => el.select(), 0); });
  el.addEventListener('pointerup', (e) => { if (fresh) { e.preventDefault(); el.select(); fresh = false; } });
  el.addEventListener('blur', () => { fresh = false; });
}
$('#order-pct').addEventListener('input', (e) => { game.sizeMode = 'pct'; game.sizePct = +e.target.value / 100; updateOrderInfo(); });
$('#pct-btns').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || !game) return; game.sizeMode = 'pct'; game.sizePct = +b.dataset.v; sfx('click'); updateOrderInfo(); });
$('#order-qty').addEventListener('input', () => {
  const g = game; g.sizeMode = 'qty';
  const mb = maxUnits('buy', orderPrice());
  g.sizePct = mb > 0 ? Math.min(1, (parseFloat($('#order-qty').value) || 0) / mb) : 0;
  $('#order-pct').value = Math.round(g.sizePct * 100); $('#pct-label').textContent = `${Math.round(g.sizePct * 100)}%`;
  const q = parseFloat($('#order-qty').value) || 0; const pr = orderPrice();
  $('#order-info').innerHTML = `≈ ${g.cur}${money(q * pr)}${g.margin ? `・保證金 ${g.cur}${money((q * pr) / g.lev)}` : ''}`;
});
$('#btn-lev').onclick = () => { sfx('click'); openLeverage(); };
$('#btn-order-toggle').onclick = () => { sfx('click'); $('#order-box').classList.toggle('collapsed'); updateOrderInfo(); };

$('#overlay-chips').addEventListener('click', (e) => {
  const c = e.target.closest('.chip'); if (!c || !chart) return;
  c.classList.toggle('on'); chart.setOverlay(c.dataset.ov, c.classList.contains('on')); renderLegend(game.view.bars.length - 1); sfx('click');
});
$('#sub-chips').addEventListener('click', (e) => {
  const c = e.target.closest('.chip'); if (!c || !chart) return;
  $$('#sub-chips .chip').forEach((x) => x.classList.toggle('on', x === c)); chart.setSub(c.dataset.sub); renderLegend(game.view.bars.length - 1); sfx('click');
});
$('#btn-params').onclick = openParams;
$('#btn-ind-help').onclick = () => {
  stopAuto();
  const ids = ['candle'];
  $$('#overlay-chips .chip.on').forEach((c) => ids.push(c.dataset.ov));
  ids.push($('#sub-chips .chip.on').dataset.sub);
  if (game && game.drawings[game.sel].length) ids.push('fib');
  modal(`<h2>📚 圖上的指標</h2>${ids.map((id) => LESSONS.find((l) => l.id === id)).filter(Boolean).map((l) => lessonHTML(l, AI_MAP)).join('<br>')}`);
};

$('#btn-pause').onclick = () => {
  const was = game.playing; stopAuto();
  modal(`<h2>⏸ 暫停</h2><p>${esc($('#hud-name').textContent)}・${DURATIONS[game.cfg.dur].label}・${esc($('#hud-total').textContent)}</p>
    <p>快捷鍵：<b>B</b> 買進、<b>S</b> 賣出、<b>C</b> 平倉、<b>空白鍵</b> 暫停／播放（逐根模式＝下一根）、<b>→</b> 跳到下一根 K 線</p>
    <div class="modal-actions"><button class="btn" id="pm-save">💾 存檔</button><button class="btn" id="pm-params">⚙️ 指標參數</button><button class="btn" id="pm-tut">📖 玩法說明</button><button class="btn" id="pm-quit">🏳️ 放棄回主選單</button><button class="btn btn-primary" id="pm-go">▶ 繼續</button></div>`);
  $('#pm-go').onclick = () => { closeModal(); if (was) play(); };
  $('#pm-tut').onclick = showTutorial;
  $('#pm-params').onclick = openParams;
  $('#pm-save').onclick = () => saveGame(true);
  $('#pm-quit').onclick = () => { saveGame(false); closeModal(); game = null; show('home'); toast2('💾 已自動存檔，可以從主選單「繼續遊戲」接著玩'); };
};

document.addEventListener('keydown', (e) => {
  if (!$('#screen-game').classList.contains('active') || !game || game.over || !$('#modal').hidden) return;
  if (e.target.matches('input, textarea')) return;
  const k = e.key.toLowerCase();
  if (k === 'escape' && game.tool) { setTool(null); return; }
  if (k === 'escape' && !$('#draw-palette').hidden) { $('#draw-palette').hidden = true; return; }
  if (k === 'escape' && document.body.classList.contains('chart-max')) { setChartMax(false); return; }
  if ((k === 'delete' || k === 'backspace') && game.selDraw >= 0) { e.preventDefault(); deleteDrawing(game.selDraw); return; }
  if (k === ' ') { e.preventDefault(); togglePlay(); }
  else if (k === 'arrowright' || k === 'n') { e.preventDefault(); skipNext(); }
  else if (k === 'b') playerTrade('buy');
  else if (k === 's') playerTrade('sell');
  else if (k === 'c') playerTrade('flat');
});

function showTutorial() {
  stopAuto();
  const steps = [
    ['🕯️', '看懂 K 線', '圖上方可以切換 K 線週期（5分、15分、1時、4時、日、週）：想做短線就看小週期，想看大方向就切到日K、週K。最後一根標「未收盤」的 K 棒會隨時間變動，跟實際盯盤一樣。'],
    ['🧭', '技術小幫手', '圖表下方的「技術小幫手」會用白話告訴你現在指標的狀態，▲ 偏多、▼ 偏空。不知道指標意思就按「❓ 這是什麼」。'],
    ['🟢', '下單', '按「買進」做多、「賣出/空」減碼或放空、「平倉」全部出場。數量可以直接輸入，或拉滑桿選可用額度的 0～100%；合約／信用帳戶可以隨時調整槓桿。手續費依各交易所真實費率計算（點上方「手續費」可查看）。多標的模式可以用上方的標的分頁切換要交易哪一檔。'],
    ['▶', '時間流動', '按 ▶ 讓時間開始走，K 線會即時跳動。預設速度會依對戰時長自動調整，讓一局大約 6 分鐘玩完（例如加密貨幣當沖是 5分/秒：現實 1 秒＝市場 5 分鐘）。隨時可以 ⏸ 暫停想策略，或切換 1x、5x、30x……1天/秒。選「逐根」就變成按一下前進一根 K 線；⏭ 也可以隨時直接跳到下一根 K 線收盤。'],
    ['📝', '單別與槓桿', '市價單立刻成交（吃單手續費）；限價單掛在你設定的價格，碰到才成交（掛單手續費較低）；觸價單在價格漲到／跌到觸發價時以市價成交，用來停損或追突破。開槓桿時注意「強平價」，價格碰到就會爆倉！'],
    ['🏆', '目標', '時間到時資產最多的人獲勝！點排行榜上的 AI，可以在圖上看到它的買賣點，偷學它的招式。'],
  ];
  let k = 0;
  const render = () => {
    const [ic, t, d] = steps[k];
    modal(`<div class="tut-step"><div class="big">${ic}</div><h2>${t}</h2><p>${d}</p>
      <div class="tut-dots">${steps.map((_, j) => `<i class="${j === k ? 'on' : ''}"></i>`).join('')}</div></div>
      <div class="modal-actions"><button class="btn btn-ghost" id="tut-skip">跳過</button><button class="btn btn-primary" id="tut-next">${k < steps.length - 1 ? '下一步 →' : '開始交易！'}</button></div>`, () => { profile.tutorial = true; saveProfile(); });
    $('#tut-skip').onclick = closeModal;
    $('#tut-next').onclick = () => { if (++k < steps.length) render(); else closeModal(); };
  };
  render();
}

// ---------------- 結算 ----------------
function finishGame() {
  if (!game || game.over) return;
  game.over = true; stopAuto(); deleteSave(game.id);
  const g = game;
  const rows = standings();
  const myRank = rows.findIndex((r) => r.id === 'me') + 1;
  const myStats = g.me.stats();
  const total = rows.length;
  const a = g.A[0].asset;
  const last = g.timeline.length - 1;
  const rets = g.A.map((x) => priceAt(x, g.we) / x.p0 - 1);
  const mkt = rets.reduce((p, q) => p + q, 0) / g.n; // 平均分配買進持有

  // 標題
  const titles = { 1: ['🏆 冠軍！你就是老大！', 'win'], 2: ['🥈 第二名，差一點點！', 'ok'], 3: ['🥉 第三名，表現不錯！', 'ok'] };
  const [tt] = titles[myRank] || [myRank === total ? '🐒 最後一名…再接再厲！' : `第 ${myRank} 名，繼續加油！`];
  $('#result-title').textContent = tt;
  const off = g.A[0].off;
  const span = `${fmtLocal(g.ws + off(g.ws), g.bsec < 86400)} → ${fmtLocal(g.timeline[last] + g.bsec + off(g.timeline[last]), g.bsec < 86400)}｜${ACCOUNTS[g.market][g.margin ? 'margin' : 'spot'][0]}${g.margin ? `（最後槓桿 ${g.lev}x）` : ''}`;
  const shown = g.cfg.free ? g.A.map((_, i) => i).filter((i) => g.me.trades.some((t) => t.a === i)) : g.A.map((_, i) => i);
  const names = (g.cfg.free ? `🌐 全市場自由配置・開啟 ${g.n} 檔${shown.length ? '・你交易過：' : '・你沒有交易任何一檔'}` : '') + shown.map((i) => g.A[i]).map((x, j, arr) => { const i = shown[j]; return `<b>${x.asset.icon} ${esc(x.asset.name)} ${esc(x.asset.ticker)}</b>（${esc(x.asset.exchange)}，<span class="${rets[i] >= 0 ? 'pos-t' : 'neg-t'}">${pct(rets[i])}</span>）`; }).join('、');
  $('#result-sub').innerHTML = `${g.cfg.blind ? '🙈 謎底揭曉：' : ''}${names}<br>${DURATIONS[g.cfg.dur].label}｜${span}${g.n > 1 ? `｜平均漲跌 <b class="${mkt >= 0 ? 'pos-t' : 'neg-t'}">${pct(mkt)}</b>` : ''}`;

  // 頒獎台
  const order = rows.length >= 3 ? [1, 0, 2] : rows.map((_, i) => i);
  $('#podium').innerHTML = order.map((idx) => {
    const r = rows[idx];
    return `<div class="pod p${idx + 1} ${r.id === 'me' ? 'me' : ''}" style="--c:${r.color};animation-delay:${idx * 0.15}s"><div class="ava">${r.avatar}</div><b>${esc(r.name)}</b><span class="rv ${r.ret >= 0 ? 'pos-t' : 'neg-t'}">${pct(r.ret, 1)}</span><div class="block">${idx + 1}</div></div>`;
  }).join('') + (rows.length > 3 ? `<div style="flex-basis:100%;color:var(--muted);font-size:13px">${rows.slice(3).map((r, i) => `${i + 4}. ${r.avatar}${esc(r.name)} ${pct(r.ret, 1)}`).join('　')}</div>` : '');

  // 成績
  $('#my-stats').innerHTML = [
    ['最終資產', g.cur + money(rows.find((r) => r.id === 'me').eq)],
    ['報酬率', `<span class="${myStats.ret >= 0 ? 'pos-t' : 'neg-t'}">${pct(myStats.ret)}</span>`],
    [g.n > 1 ? '平均買進持有' : '同期買進持有', `<span class="${mkt >= 0 ? 'pos-t' : 'neg-t'}">${pct(mkt)}</span>`],
    ['最大回撤', pct(-myStats.mdd)],
    ['交易次數', myStats.trades],
    ['勝率', myStats.winRate == null ? '-' : `${Math.round(myStats.winRate * 100)}%`],
    ['手續費', g.cur + money(myStats.fees)],
    ['爆倉次數', myStats.liquidated],
  ].map(([k, v]) => `<div class="stat"><small>${k}</small><b>${v}</b></div>`).join('');

  // 經驗值與成就
  const beaten = rows.slice(myRank).length;
  const xp = 20 + ({ 1: 60, 2: 35, 3: 20 }[myRank] || 0) + beaten * 5 + Math.round(Math.max(0, Math.min(myStats.ret, 1)) * 100) + (g.cfg.daily ? 20 : 0);
  const before = levelInfo(profile.xp).lv;
  profile.xp += xp; profile.games++;
  if (myRank === 1) profile.wins++;
  profile.markets[a.market] = true;
  if (profile.best == null || myStats.ret > profile.best) profile.best = myStats.ret;
  if (g.cfg.daily) profile.daily[g.cfg.daily] = Math.max(profile.daily[g.cfg.daily] ?? -Infinity, myStats.ret);
  const beat = (id) => { const x = rows.find((r) => r.id === id); return x && rows.findIndex((r) => r.id === id) > myRank - 1; };
  const newAch = [];
  const unlock = (id, cond) => { if (cond && !profile.ach[id]) { profile.ach[id] = Date.now(); newAch.push(ACHIEVEMENTS.find((x) => x[0] === id)); } };
  unlock('first_game', true);
  unlock('first_win', myRank === 1);
  unlock('beat_monkey', beat('monkey'));
  unlock('beat_grandma', beat('hold'));
  unlock('beat_quant', beat('quant'));
  unlock('ret20', myStats.ret >= 0.2);
  unlock('ret50', myStats.ret >= 0.5);
  unlock('short_win', g.me.roundTrips.some((t) => t.dir < 0 && t.ret > 0));
  unlock('low_dd', myStats.mdd < 0.05 && myStats.ret > 0 && myStats.trades > 0);
  unlock('all_markets', profile.markets.crypto && profile.markets.us && profile.markets.tw);
  unlock('blind_win', g.cfg.blind && myRank === 1);
  unlock('five_win', g.ais.length >= 5 && myRank === 1);
  unlock('daily', !!g.cfg.daily);
  unlock('zen', myStats.trades === 0);
  profile.history.unshift({ t: Date.now(), name: g.cfg.free ? `全市場自由配置（開啟 ${g.n} 檔）` : g.n > 1 ? `${g.n} 檔組合（${g.A.map((x) => x.asset.name).join('、')}）` : a.name, icon: g.cfg.free ? '🌐' : g.n > 1 ? '🧺' : a.icon, rank: myRank, total, ret: myStats.ret, mkt: a.market, dur: DURATIONS[g.cfg.dur].label });
  profile.history = profile.history.slice(0, 30);
  saveProfile();
  const after = levelInfo(profile.xp);
  $('#xp-gain').innerHTML = `✨ 獲得 ${xp} XP${after.lv > before ? `　🎉 升級！Lv.${after.lv} ${after.icon}${after.title}` : ''}` +
    (newAch.length ? `<br>🏅 解鎖成就：${newAch.map((x) => `${x[1]} ${x[2]}`).join('、')}` : '');

  // 教練講評
  $('#coach').innerHTML = coachTips(g, rows, myRank, myStats, mkt).map((t) => `<li>${t}</li>`).join('');
  const smart = g.ais.filter((x) => x.def.smart);
  $('#ai-mistakes').innerHTML = smart.length ? smart.map((x) => {
    const list = Object.entries(x.mistakes);
    const st = x.acc.stats();
    return `<li style="--c:${x.def.color}"><span class="ava">${x.def.avatar}</span><b>${x.def.name}</b>　報酬 <span class="${st.ret >= 0 ? 'pos-t' : 'neg-t'}">${pct(st.ret, 1)}</span>　${list.length ? `判斷失誤 ${list.reduce((s2, [, c]) => s2 + c, 0)} 次：${list.map(([k2, c]) => `${k2} ${c}`).join('、')}` : '這局沒有失誤 👍'}</li>`;
  }).join('') : '<li>這局沒有會判斷的 AI 對手</li>';
  $('#ai-mistakes-card').hidden = !smart.length;

  show('result');
  renderRaceChart(g, rows);
  renderReplay(g);
  if (myRank === 1) { confetti(); sfx('win'); } else sfx(myRank <= 3 ? 'ok' : 'lose');
}

function coachTips(g, rows, myRank, st, mkt) {
  const tips = [];
  const winner = rows[0];
  const hold = mkt;
  // 判斷行情型態：效率比（淨變動 / 總路徑）
  const X = g.A[0]; const i0 = X.idx[0], i1 = X.idx[g.timeline.length - 1];
  let path = 0;
  for (let i = i0 + 1; i <= i1; i++) path += Math.abs(X.base[i].close - X.base[i - 1].close);
  const er = Math.abs(X.base[i1].close - X.base[i0].close) / (path || 1);
  const trend = er > 0.25 || (er > 0.1 && Math.abs(mkt) > 0.1);
  const regime = er > 0.25 ? (mkt > 0 ? '上升趨勢盤' : '下跌趨勢盤') : trend ? (mkt > 0 ? '震盪向上' : '震盪向下') : '盤整震盪盤';
  tips.push(`${g.n > 1 ? `以 ${esc(X.asset.name)} 來看，` : ''}這段行情屬於 <b>${regime}</b>（趨勢效率 ${(er * 100).toFixed(0)}%，越高代表走勢越直）。${trend ? '有方向的行情適合用均線、MACD、海龜突破等「順勢」策略，或乾脆抱住部位。' : '盤整盤適合用 RSI、KD、布林通道等「逆勢」策略，追高殺低容易被巴。'}`);
  if (winner.id !== 'me') {
    const d = AI_MAP[winner.id];
    tips.push(`本局冠軍是 ${d.avatar} <b>${d.name}</b>，它的策略是「${d.style}」，使用 <b>${d.indicator}</b>。下次可以多留意這個指標！`);
  } else tips.push('你打敗了所有 AI！試試其他對戰時長、多標的組合或盲測模式來挑戰自己。');
  if (st.ret < hold - 0.02 && hold > 0) tips.push(`同期「買進持有」（平均分配）可以賺 ${pct(hold)}，比你多。上漲趨勢中，<b>抱得住</b>往往比頻繁進出更重要。`);
  if (hold < -0.05 && st.ret > hold) tips.push(`標的同期下跌 ${pct(hold)}，你成功躲過了大部分跌幅${st.ret > 0 ? '，還賺到錢，太強了' : ''}！`);
  if (st.liquidated) tips.push(`你被強制平倉了 ${st.liquidated} 次。${g.lev}x 槓桿下，價格只要反向約 ${(100 / g.lev).toFixed(1)}% 就會賠光保證金，記得降低槓桿或設停損。`);
  if (st.trades > (g.timeline.length - 1) / 4) tips.push(`你交易了 ${st.trades} 次，手續費共 ${g.cur}${money(st.fees)}。<b>過度交易</b>是散戶最常見的問題，等明確訊號再出手。`);
  if (st.trades === 0) tips.push('整局都沒出手。觀察也是一種學習，但試著在小幫手出現強烈訊號時，用 25% 小部位試試看！');
  if (st.mdd > 0.15) tips.push(`你的最大回撤達 ${pct(-st.mdd)}。看錯方向時要果斷<b>停損</b>，或降低每次下單比例。`);
  if (st.winRate != null && st.closed >= 3) tips.push(st.winRate >= 0.5 ? `出場勝率 ${Math.round(st.winRate * 100)}%，判斷力不錯！` : `出場勝率 ${Math.round(st.winRate * 100)}%。勝率低不一定不好，只要「賺的時候賺多、賠的時候賠少」就行。`);
  const monkey = rows.find((r) => r.id === 'monkey');
  if (monkey && monkey.ret > st.ret) tips.push('🐒 猴子贏你了……別灰心，市場短期本來就有很多運氣成分，多練幾局！');
  return tips;
}

let raceChart = null, replayChart = null;
function renderRaceChart(g, rows) {
  if (raceChart) raceChart.remove();
  const el = $('#race-chart');
  raceChart = LightweightCharts.createChart(el, {
    autoSize: true,
    layout: { background: { type: 'solid', color: 'transparent' }, textColor: '#9aa5d6', attributionLogo: false },
    grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(124,138,200,.1)' } },
    rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, visible: false },
    localization: { priceFormatter: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%` }, handleScroll: false, handleScale: false,
  });
  for (const r of [...rows].reverse()) {
    const s = raceChart.addSeries(LightweightCharts.LineSeries, { color: r.color, lineWidth: r.id === 'me' ? 4 : 2, priceLineVisible: false, lastValueVisible: true, title: r.avatar });
    s.setData(r.acc.equityCurve.map((v, i) => ({ time: i + 1, value: (v / g.cash - 1) * 100 })));
  }
  raceChart.timeScale().fitContent();
}
function renderReplay(g, a = 0) {
  const tabs = $('#replay-tabs');
  tabs.hidden = g.n < 2;
  tabs.innerHTML = g.A.map((x, i) => `<button class="chip ${i === a ? 'on' : ''}" data-a="${i}">${x.asset.icon} ${esc(x.asset.name)}</button>`).join('');
  tabs.onclick = (e) => { const c = e.target.closest('.chip'); if (c) renderReplay(g, +c.dataset.a); };
  if (replayChart) replayChart.remove();
  const X = g.A[a];
  replayChart = new GameChart($('#replay-chart'), { up: cssVar('--up'), down: cssVar('--down'), intraday: g.bsec < 86400, minimal: true, offset: X.off, params: g.params });
  replayChart.setAll(X.base, computeDisplay(X.base, g.params), X.ind);
  const i0 = X.idx[0], i1 = X.idx[g.timeline.length - 1];
  const m = tradeMarkers(g.me.trades, a, true);
  m.push({ t: X.base[i0].time, position: 'aboveBar', shape: 'square', color: '#ffc94d', text: '開賽' });
  replayChart.setMarkers(m);
  replayChart.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, i0 - 40), to: i1 + 3 });
  $('#replay-title').textContent = `🔁 復盤：${X.asset.name} 完整走勢（${TF[g.btf].long}）與我的買賣點`;
}

function confetti() {
  const em = ['🎉', '💰', '🪙', '📈', '✨', '🏆'];
  for (let i = 0; i < 40; i++) {
    const s = document.createElement('div'); s.className = 'confetti'; s.textContent = em[i % em.length];
    s.style.left = Math.random() * 100 + 'vw'; s.style.animationDuration = 2 + Math.random() * 2.5 + 's'; s.style.animationDelay = Math.random() * 0.8 + 's';
    document.body.appendChild(s); setTimeout(() => s.remove(), 5500);
  }
}

$('#btn-again').onclick = () => { sfx('click'); $('#setup-step1').hidden = false; $('#setup-step2').hidden = true; $('#step2').classList.remove('on'); show('setup'); renderAssets(); };
$('#btn-same').onclick = () => { if (!game) return; const c = { ...game.cfg, seed: Math.floor(Math.random() * 1e9), daily: null }; startGame(c); };

// ---------------- 教室 / 戰績 / 設定 ----------------
function renderSchool() { $('#school-grid').innerHTML = LESSONS.map((l) => lessonHTML(l, AI_MAP)).join(''); }

function renderRecords() {
  const L = levelInfo(profile.xp);
  $('#records-stats').innerHTML = [
    ['等級', `${L.icon} Lv.${L.lv}`], ['稱號', L.title], ['總場數', profile.games], ['冠軍次數', profile.wins],
    ['勝率', profile.games ? `${Math.round((profile.wins / profile.games) * 100)}%` : '-'], ['單局最佳', profile.best == null ? '-' : pct(profile.best)],
  ].map(([k, v]) => `<div class="stat"><small>${k}</small><b>${v}</b></div>`).join('');
  $('#ach-grid').innerHTML = ACHIEVEMENTS.map(([id, ic, n, d]) => `<div class="ach ${profile.ach[id] ? '' : 'locked'}"><span class="ic">${ic}</span><div><b>${n}</b><small>${d}</small></div></div>`).join('');
  $('#history').innerHTML = profile.history.length ? profile.history.map((h) => `<div class="hrow"><span class="rk">${['🥇', '🥈', '🥉'][h.rank - 1] || h.rank}</span><div>${h.icon} ${esc(h.name)} <small>${MARKET_NAME[h.mkt] || ''}${h.dur ? ` · ${h.dur}` : ''} · ${new Date(h.t).toLocaleDateString('zh-TW')}</small></div><small>${h.rank}/${h.total}</small><b class="${h.ret >= 0 ? 'pos-t' : 'neg-t'}">${pct(h.ret, 1)}</b></div>`).join('') : '<div class="empty">還沒有對戰紀錄，快去開一局吧！</div>';
}

$('#btn-settings').onclick = () => {
  const segs = (id, opts, cur) => `<div class="seg" id="${id}">${opts.map(([v, t]) => `<button data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  modal(`<h2>⚙️ 設定</h2>
    <div class="setting-row"><span>K 線顏色</span>${segs('st-colors', [['tw', '紅漲綠跌（台灣）'], ['us', '綠漲紅跌（歐美）']], settings.colors)}</div>
    <div class="setting-row"><span>音效</span>${segs('st-sound', [['1', '開'], ['0', '關']], settings.sound ? 1 : 0)}</div>
    <div class="setting-row"><span>自動播放速度</span>${segs('st-speed', [['900', '慢'], ['500', '中'], ['200', '快']], settings.speed)}</div>
    <div class="setting-row"><span>技術指標參數</span><button class="btn" id="st-params">⚙️ 調整（目前：${settings.preset === 'auto' ? '依市場自動' : settings.preset === 'custom' ? '自訂' : PRESETS[settings.preset].label}）</button></div>
    <div class="setting-row"><span>重置進度</span><button class="btn" id="st-reset">🗑️ 清除所有紀錄</button></div>`);
  segBind($('#st-colors'), (v) => { settings.colors = v; saveSettings(); applySettings(); });
  segBind($('#st-sound'), (v) => { settings.sound = v === '1'; saveSettings(); applySettings(); });
  segBind($('#st-speed'), (v) => { settings.speed = +v; saveSettings(); });
  $('#st-params').onclick = openParams;
  $('#st-reset').onclick = () => { if (confirm('確定要清除等級、成就與戰績嗎？')) { store.set('profile', {}); location.reload(); } };
};

// ---------- 快速設定 MA／EMA 週期 ----------
const MA_COLORS_UI = ['#ffd43b', '#ff6bcb', '#4dabf7', '#51cf66', '#ff922b'];
const EMA_COLORS_UI = ['#38d9a9', '#f783ac', '#74c0fc', '#ffa94d'];
const MA_QUICK = [[5, 10, 20, 60], [5, 20, 60, 120, 240], [7, 25, 99], [20, 50, 200], [10, 30, 60]];
const EMA_QUICK = [[12, 26], [7, 25, 99], [9, 21], [20, 50, 200], [8, 13, 21, 55]];
function openMaEditor() {
  const was = game?.playing; stopAuto();
  const base = game ? game.params : currentParams(setup.market);
  const st = { ma: [...base.ma], ema: [...base.ema] };
  const MAX = { ma: 5, ema: 4 };
  const render = () => {
    const sec = (k, name, colors, quick) => `
      <div class="ma-sec">
        <div class="ma-head"><b>${name}</b><small>最多 ${MAX[k]} 條，點數字可移除</small></div>
        <div class="ma-chips">${st[k].map((n, i) => `<button class="ma-chip" data-k="${k}" data-i="${i}" style="--c:${colors[i % colors.length]}">${name}${n} ✕</button>`).join('') || '<span class="wempty">還沒有設定</span>'}</div>
        <div class="ma-add"><input type="number" min="2" max="400" inputmode="numeric" placeholder="輸入週期，例如 30" id="add-${k}"><button class="btn" data-add="${k}" ${st[k].length >= MAX[k] ? 'disabled' : ''}>＋ 加入</button></div>
        <div class="ma-quick">常用：${quick.map((q) => `<button class="mini" data-k="${k}" data-q="${q.join(',')}">${q.join('/')}</button>`).join('')}</div>
      </div>`;
    $('#ma-body').innerHTML = sec('ma', 'MA', MA_COLORS_UI, MA_QUICK) + sec('ema', 'EMA', EMA_COLORS_UI, EMA_QUICK);
  };
  modal(`<h2>✎ 均線週期</h2><p class="note">MA＝簡單移動平均，EMA＝指數移動平均。週期是「幾根 K 線」，例如日K 的 MA20 就是 20 天均線。其他指標參數不會改變。</p>
    <div id="ma-body"></div>
    <div class="modal-actions"><button class="btn btn-primary" id="ma-ok">套用</button></div>`, () => { if (was) play(); });
  render();
  const add = (k) => {
    const inp = $(`#add-${k}`); const v = Math.round(+inp.value);
    if (!(v >= 2 && v <= 400)) { toast('週期要介於 2～400', ''); return; }
    if (st[k].includes(v)) { toast('這個週期已經有了', ''); return; }
    if (st[k].length >= MAX[k]) return;
    st[k].push(v); st[k].sort((a, b) => a - b); render(); sfx('click');
  };
  $('#ma-body').onclick = (e) => {
    const chip = e.target.closest('.ma-chip'); if (chip) { st[chip.dataset.k].splice(+chip.dataset.i, 1); render(); sfx('click'); return; }
    const ad = e.target.closest('[data-add]'); if (ad) { add(ad.dataset.add); return; }
    const q = e.target.closest('[data-q]'); if (q) { st[q.dataset.k] = q.dataset.q.split(',').map(Number); render(); sfx('click'); }
  };
  $('#ma-body').onkeydown = (e) => { if (e.key === 'Enter' && e.target.id?.startsWith('add-')) add(e.target.id.slice(4)); };
  $('#ma-ok').onclick = async () => {
    if (!st.ma.length && !st.ema.length) { toast('至少留一條均線', ''); return; }
    // 以目前的參數為底，只換掉 MA／EMA，存成「自訂」
    const cur = game ? game.params : currentParams(setup.market);
    settings.custom = normalizeParams({ ...cur, label: '自訂', ma: st.ma.length ? st.ma : cur.ma, ema: st.ema.length ? st.ema : cur.ema });
    settings.preset = 'custom'; saveSettings();
    closeModal();
    if (game && !game.over) {
      await applyParamsInGame();
      // 自動打開對應的均線
      for (const k of ['ma', 'ema']) { const c = $(`#overlay-chips .chip[data-ov="${k}"]`); if (st[k].length && !c.classList.contains('on')) { c.classList.add('on'); chart.setOverlay(k, true); } }
      renderLegend(game.view.bars.length - 1);
      toast(`✅ MA ${st.ma.join('/') || '（不變）'}・EMA ${st.ema.join('/') || '（不變）'}`, '');
    }
  };
}
$('#btn-ma-edit').onclick = () => { sfx('click'); openMaEditor(); };

function openParams() {
  stopAuto();
  const cur = settings.preset;
  const c = normalizeParams(settings.custom);
  const opt = (v, t, sub) => `<button data-v="${v}" class="${cur === v ? 'on' : ''}">${t}<small>${sub}</small></button>`;
  const desc = (k) => { const p = PRESETS[k]; return `MA ${p.ma.join('/')}・EMA ${p.ema.join('/')}・BOLL(${p.boll.n},${p.boll.k})・MACD(${p.macd.f},${p.macd.s},${p.macd.sig})・RSI ${p.rsi.join('/')}・${p.kdName}(${p.kd.n},${p.kd.m1},${p.kd.m2})`; };
  modal(`<h2>⚙️ 技術指標參數</h2>
    <p>選擇和你平常看盤軟體一樣的參數，遊戲裡的指標就會跟實際盯盤時完全相同。</p>
    <div class="seg seg-col" id="pp-preset">
      ${opt('auto', '依市場自動', '加密貨幣＝幣安、台股＝台股券商、美股＝TradingView')}
      ${opt('binance', '幣安 App', desc('binance'))}
      ${opt('tw', '台股券商', desc('tw'))}
      ${opt('tv', 'TradingView', desc('tv'))}
      ${opt('custom', '自訂', '自己設定每個參數')}
    </div>
    <div id="pp-custom" ${cur === 'custom' ? '' : 'hidden'}>
      <div class="param-grid">
        <label>MA 週期（逗號分隔，最多 5 條）<input id="pc-ma" value="${c.ma.join(',')}"></label>
        <label>EMA 週期（逗號分隔，最多 4 條）<input id="pc-ema" value="${c.ema.join(',')}"></label>
        <label>RSI 週期（逗號分隔，最多 3 條）<input id="pc-rsi" value="${c.rsi.join(',')}"></label>
        <label>BOLL 週期 / 倍數<span class="pair"><input id="pc-bn" value="${c.boll.n}"><input id="pc-bk" value="${c.boll.k}"></span></label>
        <label>MACD 快 / 慢 / 訊號<span class="pair"><input id="pc-mf" value="${c.macd.f}"><input id="pc-ms" value="${c.macd.s}"><input id="pc-mg" value="${c.macd.sig}"></span></label>
        <label>KD 週期 / K 平滑 / D 平滑<span class="pair"><input id="pc-kn" value="${c.kd.n}"><input id="pc-k1" value="${c.kd.m1}"><input id="pc-k2" value="${c.kd.m2}"></span></label>
        <label>KD 算法<select id="pc-km"><option value="kdj" ${c.kd.mode === 'kdj' ? 'selected' : ''}>台式 KD／幣安 KDJ（遞迴平滑）</option><option value="stoch" ${c.kd.mode === 'stoch' ? 'selected' : ''}>TradingView Stoch（SMA 平滑）</option></select></label>
        <label class="inline"><input type="checkbox" id="pc-kj" ${c.kd.j ? 'checked' : ''}> 顯示 J 線</label>
      </div>
    </div>
    <p class="note">💡 指標都是用真實 K 線、依各軟體相同的公式計算；開局前會先跑足夠的歷史 K 線，讓數值和看盤軟體一致。</p>
    <div class="modal-actions"><button class="btn btn-primary" id="pp-save">套用</button></div>`);
  let pick = cur;
  segBind($('#pp-preset'), (v) => { pick = v; $('#pp-custom').hidden = v !== 'custom'; });
  $('#pp-save').onclick = () => {
    settings.preset = pick;
    if (pick === 'custom') {
      const list = (id) => $(id).value.split(/[,，\s]+/).filter(Boolean).map(Number);
      settings.custom = normalizeParams({
        ma: list('#pc-ma'), ema: list('#pc-ema'), rsi: list('#pc-rsi'),
        boll: { n: $('#pc-bn').value, k: $('#pc-bk').value },
        macd: { f: $('#pc-mf').value, s: $('#pc-ms').value, sig: $('#pc-mg').value },
        kd: { mode: $('#pc-km').value, n: $('#pc-kn').value, m1: $('#pc-k1').value, m2: $('#pc-k2').value, j: $('#pc-kj').checked },
      });
    }
    saveSettings();
    closeModal();
    if (game && !game.over && $('#screen-game').classList.contains('active')) { applyParamsInGame(); toast('✅ 已套用新的指標參數', ''); }
  };
}

// ---------------- 啟動 ----------------
function buildBgFx() {
  const el = $('#bg-fx'); if (!el) return;
  const small = window.innerWidth < 600; let html = '';
  for (let i = 0; i < (small ? 8 : 16); i++) {
    const up = Math.random() > 0.45; const h = 20 + Math.random() * 50;
    html += `<i style="left:${Math.random() * 100}%;height:${h}px;background:var(${up ? '--up' : '--down'});animation-duration:${14 + Math.random() * 18}s;animation-delay:${-Math.random() * 30}s"></i>`;
  }
  for (let i = 0; i < (small ? 25 : 50); i++) html += `<i class="star" style="left:${Math.random() * 100}%;top:${Math.random() * 100}%;animation-delay:${-Math.random() * 3}s;opacity:${0.1 + Math.random() * 0.3}"></i>`;
  el.innerHTML = html;
}

(async function init() {
  buildBgFx();
  applySettings();
  renderHome();
  try {
    manifest = await loadManifest();
    const counts = { crypto: 0, us: 0, tw: 0 };
    manifest.assets.forEach((a) => counts[a.market]++);
    $('#data-note').innerHTML = `📡 收錄 ${counts.crypto} 檔加密貨幣・${counts.us} 檔美股・${counts.tw} 檔台股真實 K 線<br>資料更新：${new Date(manifest.updated).toLocaleString('zh-TW')}　手續費依各交易所真實費率<br><small>本遊戲僅供學習，不構成任何投資建議</small>`;
    renderAssets();
  } catch (e) {
    $('#data-note').textContent = '⚠️ 無法載入市場資料：' + e.message;
  }
})();
