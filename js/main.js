import { loadManifest, loadCandles } from './data.js';
import { computeAll, computeDisplay, readDisplaySignals, PRESETS, DEFAULT_PRESET_BY_MARKET, normalizeParams } from './indicators.js';
import { Account, AI_TRADERS, rng, FEE } from './traders.js';
import { GameChart, priceFmt, volFmt, COLORS } from './chart.js';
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
const settings = Object.assign({ colors: 'tw', sound: true, speed: 500, helper: true, preset: 'auto', custom: PRESETS.binance }, store.get('settings', {}));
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
  if (id === 'school') renderSchool();
  if (id === 'records') renderRecords();
  if (id !== 'game') stopAuto();
}
document.addEventListener('click', (e) => {
  const go = e.target.closest('[data-go]');
  if (go) { sfx('click'); if (go.dataset.go === 'home' && game && !game.over) game = null; show(go.dataset.go); }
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
  const d = profile.daily[todayKey()];
  $('#daily-tag').textContent = d != null ? `今日最佳 ${pct(d, 1)}` : '今天還沒挑戰！';
}

// ---------------- 設定頁 ----------------
const setup = { market: 'crypto', cat: '全部', q: '', asset: null, tf: '1d', rounds: 80, mode: 'open', short: true, ais: ['ma', 'rsi', 'macd', 'hold'] };

function segBind(el, cb) {
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    $$('button', el).forEach((x) => x.classList.toggle('on', x === b));
    sfx('click'); cb(b.dataset.v);
  });
}
function renderAssets() {
  $$('.market-card').forEach((c) => c.classList.toggle('on', c.dataset.market === setup.market));
  const all = manifest.assets.filter((a) => a.market === setup.market);
  const cats = [...new Set(all.map((a) => a.cat).filter(Boolean))];
  if (setup.cat !== '全部' && !cats.includes(setup.cat)) setup.cat = '全部';
  $('#cat-chips').innerHTML = ['全部', ...cats].map((c) => `<button class="chip ${c === setup.cat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  const q = setup.q.trim().toLowerCase();
  const list = all.filter((a) => (setup.cat === '全部' || a.cat === setup.cat) &&
    (!q || [a.name, a.ticker, a.id, a.exchange].some((x) => String(x).toLowerCase().includes(q))));
  if (setup.asset !== 'random' && !all.find((a) => a.id === setup.asset)) setup.asset = 'random';
  $('#asset-count').textContent = `（共 ${all.length} 檔${list.length !== all.length ? `，顯示 ${list.length} 檔` : ''}）`;
  $('#asset-grid').innerHTML = `<button class="asset random ${setup.asset === 'random' ? 'on' : ''}" data-id="random"><span class="ai">🎲</span><div><b>隨機抽一檔</b><small>${setup.cat === '全部' ? '考驗臨場判斷' : `從「${esc(setup.cat)}」抽`}</small></div></button>` +
    list.map((a) => `<button class="asset ${setup.asset === a.id ? 'on' : ''}" data-id="${esc(a.id)}"><span class="ai">${a.icon}</span><div><b>${esc(a.name)}</b><small>${esc(a.ticker)} · ${esc(a.exchange)}</small></div></button>`).join('') +
    (list.length ? '' : '<div class="empty" style="grid-column:1/-1">找不到符合的標的</div>');
  renderTf();
}
$('#cat-chips').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (!c) return; sfx('click'); setup.cat = c.dataset.cat; renderAssets(); });
$('#asset-search').addEventListener('input', (e) => { setup.q = e.target.value; renderAssets(); });
function renderTf() {
  const list = manifest.assets.filter((a) => a.market === setup.market);
  const a = list.find((x) => x.id === setup.asset);
  const tfs = a ? Object.entries(a.timeframes) : setup.market === 'crypto' ? [['1d', { label: '日K' }], ['4h', { label: '4小時K' }]] : [['1d', { label: '日K' }]];
  if (!tfs.find(([k]) => k === setup.tf)) setup.tf = '1d';
  $('#opt-tf').innerHTML = tfs.map(([k, v]) => `<button data-v="${k}" class="${k === setup.tf ? 'on' : ''}">${v.label}</button>`).join('');
}
$('#market-tabs').addEventListener('click', (e) => { const c = e.target.closest('.market-card'); if (!c) return; sfx('click'); setup.market = c.dataset.market; setup.asset = 'random'; setup.cat = '全部'; setup.q = ''; $('#asset-search').value = ''; renderAssets(); });
$('#asset-grid').addEventListener('click', (e) => { const b = e.target.closest('.asset'); if (!b) return; sfx('click'); setup.asset = b.dataset.id; renderAssets(); });
segBind($('#opt-tf'), (v) => (setup.tf = v));
segBind($('#opt-rounds'), (v) => (setup.rounds = +v));
segBind($('#opt-mode'), (v) => (setup.mode = v));
segBind($('#opt-short'), (v) => (setup.short = v === '1'));

function renderAIs() {
  $('#ai-grid').innerHTML = AI_TRADERS.map((a) => `
    <button class="ai-card ${setup.ais.includes(a.id) ? 'on' : ''}" data-id="${a.id}" style="--c:${a.color}">
      <span class="check"></span>
      <div class="ai-top"><div class="ai-ava">${a.avatar}</div>
        <div><b>${a.name}</b><span class="lv">${a.level}</span><div class="ai-ind">📐 ${a.indicator}</div></div></div>
      <div class="ai-style">策略：${a.style}</div>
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
$('#btn-random-ai').onclick = () => { const ids = AI_TRADERS.map((a) => a.id).sort(() => Math.random() - 0.5); setup.ais = ids.slice(0, 4); sfx('click'); renderAIs(); };
$('#btn-to-step2').onclick = () => { sfx('click'); $('#setup-step1').hidden = true; $('#setup-step2').hidden = false; $('#step2').classList.add('on'); renderAIs(); window.scrollTo(0, 0); };
$('#btn-back-step1').onclick = () => { sfx('click'); $('#setup-step1').hidden = false; $('#setup-step2').hidden = true; $('#step2').classList.remove('on'); };
$('#btn-start').onclick = () => {
  const list = manifest.assets.filter((a) => a.market === setup.market && a.timeframes[setup.tf] && (setup.cat === '全部' || a.cat === setup.cat));
  const asset = setup.asset === 'random' ? list[Math.floor(Math.random() * list.length)] : list.find((a) => a.id === setup.asset) || list[0];
  startGame({ asset, tf: setup.tf, rounds: setup.rounds, blind: setup.mode === 'blind', allowShort: setup.short, ais: [...setup.ais], seed: Math.floor(Math.random() * 1e9) });
};
$('#btn-daily').onclick = () => {
  sfx('click');
  const key = todayKey(); const r = rng(+key * 7 + 13);
  const list = manifest.assets.filter((a) => a.timeframes['1d']);
  const asset = list[Math.floor(r() * list.length)];
  startGame({ asset, tf: '1d', rounds: 80, blind: true, allowShort: true, ais: ['ma', 'rsi', 'macd', 'turtle', 'quant'], seed: +key, daily: key });
};

// ---------------- 遊戲核心 ----------------
let game = null;
let chart = null;
let autoTimer = null;

async function startGame(cfg) {
  loading(true, `載入 ${cfg.blind ? '神秘標的' : cfg.asset.name} 的 K 線…`);
  let data;
  try { data = await loadCandles(cfg.asset, cfg.tf); }
  catch (e) { loading(false); modal(`<h2>😵 資料載入失敗</h2><p>${esc(e.message)}，請換一檔標的試試。</p>`); return; }
  loading(false);

  const candles = data.candles;
  const ind = computeAll(candles);
  const disp = computeDisplay(candles, currentParams(cfg.asset.market));
  // 開局前保留足夠歷史，讓圖上最左邊的指標也已完全收斂，數值與看盤軟體一致
  let WARM = 160 + Math.max(disp.warm, 400);
  WARM = Math.max(100, Math.min(WARM, candles.length - cfg.rounds - 1));
  const r = rng(cfg.seed);
  const maxStart = candles.length - cfg.rounds - 1;
  const rounds = maxStart < WARM ? Math.max(20, candles.length - WARM - 1) : cfg.rounds;
  const start = maxStart < WARM ? WARM : WARM + Math.floor(r() * (maxStart - WARM + 1));
  const isTW = cfg.asset.market === 'tw';
  const cash = isTW ? 1_000_000 : 100_000;

  game = {
    cfg, candles, ind, disp, start, end: start + rounds, i: start, rounds, source: data.source,
    cur: isTW ? 'NT$' : '$', cash, over: false,
    me: new Account('me', cash),
    ais: cfg.ais.map((id) => ({ def: AI_MAP[id], acc: new Account(id, cash), rand: rng(cfg.seed + id.length * 97) })),
    step: 0.5, focus: null, lastRank: null,
  };

  // HUD
  const a = cfg.asset;
  $('#hud-icon').textContent = cfg.blind ? '❓' : a.icon;
  $('#hud-name').textContent = cfg.blind ? '神秘標的 ???' : `${a.name} ${a.ticker}`;
  $('#hud-meta').textContent = `${MARKET_NAME[a.market]} · ${a.timeframes[cfg.tf].label} · ${cfg.blind ? '盲測模式' : data.source}${cfg.daily ? ' · 每日挑戰' : ''}`;
  updateParamChip();
  $('#hud-total').textContent = rounds;
  $('#sell-label').textContent = cfg.allowShort ? '賣出/空' : '賣出';
  $('#feed').innerHTML = '';
  $$('#opt-step button').forEach((b) => b.classList.toggle('on', b.dataset.v === '0.5'));

  show('game');
  const from = Math.max(0, start - 160);
  game.from = from;
  buildChart();

  sysMsg(`🔔 比賽開始！共 ${rounds} 根 K 線，起始資金 ${game.cur}${money(cash)}。前面 ${start - from} 根是歷史走勢，給你參考。`);
  game.ais.forEach((x) => feedMsg(x.def, x.def.intro.replace(/[「」]/g, ''), null));
  aiTurn(true);
  markAll();
  renderAll();
  $('#btn-next').classList.add('pulse');

  if (!profile.tutorial) showTutorial();
}

function buildChart(keepRange) {
  const g = game;
  const range = keepRange && chart ? chart.getRange() : null;
  if (chart) chart.remove();
  chart = new GameChart($('#chart'), { up: cssVar('--up'), down: cssVar('--down'), intraday: g.cfg.tf !== '1d', blind: g.cfg.blind, baseIndex: g.start, disp: g.disp, ind: g.ind });
  chart.load(g.candles, g.from, g.i);
  $$('#overlay-chips .chip').forEach((c) => chart.setOverlay(c.dataset.ov, c.classList.contains('on')));
  chart.setSub($('#sub-chips .chip.on').dataset.sub);
  chart.onCrosshair(renderLegend);
  $('#sub-chips .chip[data-sub=kd]').textContent = g.disp.p.kdName;
  if (range) chart.setRange(range);
}

function updateParamChip() {
  const k = presetKey(game ? game.cfg.asset.market : 'crypto');
  $('#btn-params').textContent = `⚙️ 參數：${k === 'custom' ? '自訂' : PRESETS[k].label}`;
}

// 遊戲中更換指標參數：重算指標並重畫圖
function applyParamsInGame() {
  if (!game || game.over) return;
  game.disp = computeDisplay(game.candles, currentParams(game.cfg.asset.market));
  buildChart(true);
  updateMarkers();
  updateParamChip();
  renderAll();
}

function price() { return game.candles[game.i].close; }

function markAll() {
  const p = price();
  game.me.mark(p);
  game.ais.forEach((x) => x.acc.mark(p));
}

function aiTurn(first = false) {
  const { i, candles, ind } = game; const p = price();
  for (const x of game.ais) {
    const pos = x.acc.exposure(p);
    const d = x.def.decide({ i, c: candles, ind, pos: Math.abs(pos) < 1e-9 ? 0 : pos, first, rand: x.rand });
    if (!d) continue;
    const t = x.acc.setExposure(d.target, p, i, candles[i].time);
    if (t) { feedMsg(x.def, d.say, t); if (game.focus === x.def.id) updateMarkers(); }
  }
}

function nextCandle() {
  if (!game || game.over) return;
  if (game.i >= game.end) return finishGame();
  game.i++;
  chart.reveal(game.i);
  markAll();
  aiTurn();
  sfx('tick');
  $('#btn-next').classList.remove('pulse');
  renderAll();
  if (game.i >= game.end) { stopAuto(); setTimeout(finishGame, 700); }
}

function playerTrade(kind) {
  if (!game || game.over) return;
  const p = price();
  const cur = game.me.exposure(p);
  const minE = game.cfg.allowShort ? -1 : 0;
  let target;
  if (kind === 'buy') target = Math.min(1, Math.round((cur + game.step) * 4) / 4);
  else if (kind === 'sell') target = Math.max(minE, Math.round((cur - game.step) * 4) / 4);
  else target = 0;
  const t = game.me.setExposure(target, p, game.i, game.candles[game.i].time);
  if (!t) {
    toast(kind === 'buy' ? '已經滿倉做多囉！' : kind === 'sell' ? (game.cfg.allowShort ? '已經滿倉放空囉！' : '手上沒有部位可以賣') : '目前沒有部位', '');
    sfx('error'); return;
  }
  sfx(t.side === 'buy' ? 'buy' : 'sell');
  const label = target > 0 ? `做多 ${Math.round(target * 100)}%` : target < 0 ? `放空 ${Math.round(-target * 100)}%` : '平倉空手';
  toast(`${t.side === 'buy' ? '🟢 買進' : '🔴 賣出'} @ ${priceFmt(p)} → ${label}`, t.side);
  feedMsg({ name: '你', avatar: '😎', color: cssVar('--accent') }, label, t);
  updateMarkers();
  renderAll();
}

// ---------------- 畫面更新 ----------------
function renderAll() {
  const g = game; const p = price();
  const done = g.i - g.start;
  $('#hud-round').textContent = done;
  $('#hud-bar').style.width = `${(done / g.rounds) * 100}%`;
  const eq = g.me.equity(p); const ret = eq / g.cash - 1;
  $('#hud-equity').textContent = g.cur + money(eq);
  const rEl = $('#hud-ret'); rEl.textContent = pct(ret); rEl.className = 'ret ' + (ret >= 0 ? 'pos' : 'neg');

  // 部位
  const ex = g.me.exposure(p);
  const fill = $('#pos-fill');
  const w = Math.min(50, Math.abs(ex) * 50);
  fill.style.left = ex >= 0 ? '50%' : `${50 - w}%`;
  fill.style.width = `${w}%`;
  fill.style.background = ex >= 0 ? 'var(--up)' : 'var(--down)';
  $('#pos-text').textContent = Math.abs(ex) < 0.005 ? '空手' : ex > 0 ? `做多 ${Math.round(ex * 100)}%` : `放空 ${Math.round(-ex * 100)}%`;
  const pnlEl = $('#pos-pnl');
  if (g.me.units !== 0) {
    const unreal = g.me.units > 0 ? p / g.me.openCost - 1 : g.me.openCost / p - 1;
    pnlEl.innerHTML = `成本 ${priceFmt(g.me.openCost)} <span class="${unreal >= 0 ? 'pos-t' : 'neg-t'}">${pct(unreal)}</span>`;
    chart.setCostLine(g.me.openCost, g.me.units > 0 ? '多單成本' : '空單成本');
  } else { pnlEl.textContent = ''; chart.setCostLine(null); }
  $('#btn-sell').disabled = !g.cfg.allowShort && g.me.units <= 0;

  renderRanking();
  renderHelper();
  renderLegend(g.i);
}

function standings() {
  const p = price();
  const rows = [{ id: 'me', name: '你', avatar: '😎', color: cssVar('--accent'), acc: game.me }]
    .concat(game.ais.map((x) => ({ id: x.def.id, name: x.def.name, avatar: x.def.avatar, color: x.def.color, acc: x.acc })));
  rows.forEach((r) => { r.eq = r.acc.equity(p); r.ret = r.eq / game.cash - 1; r.ex = r.acc.exposure(p); });
  return rows.sort((a, b) => b.ret - a.ret);
}

function renderRanking() {
  const rows = standings();
  const myRank = rows.findIndex((r) => r.id === 'me') + 1;
  if (game.lastRank && myRank < game.lastRank && game.i > game.start) { toast(`⬆️ 排名上升到第 ${myRank} 名！`, 'buy'); sfx('rankup'); }
  game.lastRank = myRank;
  $('#ranking').innerHTML = rows.map((r, i) => {
    const pos = Math.abs(r.ex) < 0.005 ? '空手' : r.ex > 0 ? `多 ${Math.round(r.ex * 100)}%` : `空 ${Math.round(-r.ex * 100)}%`;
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

function updateMarkers() {
  const up = cssVar('--up'), down = cssVar('--down');
  const list = game.me.trades.map((t) => ({
    time: t.time, position: t.side === 'buy' ? 'belowBar' : 'aboveBar', shape: t.side === 'buy' ? 'arrowUp' : 'arrowDown',
    color: t.side === 'buy' ? up : down, text: t.side === 'buy' ? '我買' : '我賣', size: 1.4,
  }));
  if (game.focus) {
    const x = game.ais.find((a) => a.def.id === game.focus);
    x.acc.trades.forEach((t) => list.push({ time: t.time, position: t.side === 'buy' ? 'belowBar' : 'aboveBar', shape: 'circle', color: x.def.color, text: x.def.avatar + (t.side === 'buy' ? '買' : '賣'), size: 1 }));
  }
  chart.setMarkers(list);
}

function renderHelper() {
  const body = $('#helper-body');
  if (!settings.helper) { body.innerHTML = '<span class="sig neutral">小幫手休息中（點右上「顯示」打開）</span>'; $('#btn-helper-toggle').textContent = '顯示'; return; }
  $('#btn-helper-toggle').textContent = '隱藏';
  const sigs = readDisplaySignals(game.disp, game.ind, game.candles, game.i);
  body.innerHTML = sigs.map((s) => `<span class="sig ${s.tone}">${esc(s.text)}</span>`).join('') || '<span class="sig neutral">目前沒有明顯訊號</span>';
}
$('#btn-helper-toggle').onclick = () => { settings.helper = !settings.helper; saveSettings(); renderHelper(); };

function renderLegend(i) {
  if (!game) return;
  const c = game.candles[i], ind = game.ind, d = game.disp;
  const chg = i > 0 ? c.close / game.candles[i - 1].close - 1 : 0;
  const f = (v) => (v == null ? '-' : priceFmt(v));
  const n = (v, k = 2) => (v == null ? '-' : v.toFixed(k));
  const volUnit = game.cfg.asset.market === 'tw' && !game.cfg.asset.id.startsWith('^') ? ' 張' : '';
  let html = `<div class="ohlc">開 ${f(c.open)} 高 ${f(c.high)} 低 ${f(c.low)} 收 ${f(c.close)} <span class="${chg >= 0 ? 'pos-t' : 'neg-t'}">${pct(chg)}</span>　量 ${volFmt(c.volume)}${volUnit}</div>`;
  if (chart.overlays.ma) html += d.ma.map((m) => `<span style="color:${m.color}">MA${m.n} ${f(m.v[i])}</span>`).join('');
  if (chart.overlays.boll) html += `<span style="color:${COLORS.boll}">BOLL(${d.p.boll.n},${d.p.boll.k}) 上 ${f(d.boll.upper[i])} 中 ${f(d.boll.mid[i])} 下 ${f(d.boll.lower[i])}</span>`;
  if (chart.overlays.don) html += `<span style="color:${COLORS.don}">通道(20) ${f(ind.don20.upper[i])} / ${f(ind.don20.lower[i])}</span>`;
  const m = d.p.macd;
  if (chart.sub === 'macd') { const [n1, n2, n3] = d.p.macdNames; html += `<span>MACD(${m.f},${m.s},${m.sig})</span><span style="color:${COLORS.dif}">${n1} ${f(d.macd.dif[i])}</span><span style="color:${COLORS.dea}">${n2} ${f(d.macd.dea[i])}</span><span>${n3} ${f(d.macd.hist[i])}</span>`; }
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
$('#btn-next').onclick = () => nextCandle();
$('#btn-auto').onclick = () => (autoTimer ? stopAuto() : startAuto());
segBind($('#opt-step'), (v) => game && (game.step = +v));
function startAuto() {
  if (!game || game.over) return;
  $('#btn-auto').classList.add('on');
  autoTimer = setInterval(nextCandle, settings.speed);
}
function stopAuto() { clearInterval(autoTimer); autoTimer = null; $('#btn-auto').classList.remove('on'); }

$('#overlay-chips').addEventListener('click', (e) => {
  const c = e.target.closest('.chip'); if (!c || !chart) return;
  c.classList.toggle('on'); chart.setOverlay(c.dataset.ov, c.classList.contains('on')); renderLegend(game.i); sfx('click');
});
$('#sub-chips').addEventListener('click', (e) => {
  const c = e.target.closest('.chip'); if (!c || !chart) return;
  $$('#sub-chips .chip').forEach((x) => x.classList.toggle('on', x === c)); chart.setSub(c.dataset.sub); renderLegend(game.i); sfx('click');
});
$('#btn-params').onclick = openParams;
$('#btn-ind-help').onclick = () => {
  stopAuto();
  const ids = ['candle'];
  $$('#overlay-chips .chip.on').forEach((c) => ids.push(c.dataset.ov));
  ids.push($('#sub-chips .chip.on').dataset.sub);
  modal(`<h2>📚 圖上的指標</h2>${ids.map((id) => lessonHTML(LESSONS.find((l) => l.id === id), AI_MAP)).join('<br>')}`);
};

$('#btn-pause').onclick = () => {
  stopAuto();
  modal(`<h2>⏸ 暫停</h2><p>${game.cfg.blind ? '神秘標的' : esc(game.cfg.asset.name)}・第 ${game.i - game.start} / ${game.rounds} 回合</p>
    <p>快捷鍵：<b>B</b> 買進、<b>S</b> 賣出、<b>C</b> 平倉、<b>空白鍵</b> 下一根、<b>A</b> 自動播放</p>
    <div class="modal-actions"><button class="btn" id="pm-params">⚙️ 指標參數</button><button class="btn" id="pm-tut">📖 玩法說明</button><button class="btn" id="pm-quit">🏳️ 放棄回主選單</button><button class="btn btn-primary" id="pm-go">▶ 繼續</button></div>`);
  $('#pm-go').onclick = closeModal;
  $('#pm-tut').onclick = showTutorial;
  $('#pm-params').onclick = openParams;
  $('#pm-quit').onclick = () => { closeModal(); game = null; show('home'); };
};

document.addEventListener('keydown', (e) => {
  if (!$('#screen-game').classList.contains('active') || !game || game.over || !$('#modal').hidden) return;
  if (e.target.matches('input, textarea')) return;
  const k = e.key.toLowerCase();
  if (k === ' ' || k === 'arrowright' || k === 'n') { e.preventDefault(); nextCandle(); }
  else if (k === 'b') playerTrade('buy');
  else if (k === 's') playerTrade('sell');
  else if (k === 'c') playerTrade('flat');
  else if (k === 'a') autoTimer ? stopAuto() : startAuto();
});

function showTutorial() {
  stopAuto();
  const steps = [
    ['🕯️', '看懂 K 線', '圖上每一根 K 線就是一天（或 4 小時）的價格。下面的小圖是成交量與 MACD/RSI/KD 指標，點上方按鈕可以切換。'],
    ['🧭', '技術小幫手', '圖表下方的「技術小幫手」會用白話告訴你現在指標的狀態，▲ 偏多、▼ 偏空。不知道指標意思就按「❓ 這是什麼」。'],
    ['🟢', '下單', '按「買進」做多、「賣出/空」減碼或放空、「平倉」全部出場。每次下單的大小可以選 25% / 50% / 100%。成交價是目前這根 K 線的收盤價，手續費 0.1%。'],
    ['▶', '推進時間', '想好了就按「下一根 ▶」（或空白鍵）看下一根 K 線。⏩ 是自動播放。AI 對手也會同時交易，右邊可以看到牠們的想法。'],
    ['🏆', '目標', '回合結束時資產最多的人獲勝！點排行榜上的 AI，可以在圖上看到它的買賣點，偷學它的招式。'],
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
  game.over = true; stopAuto();
  const g = game;
  const rows = standings();
  const myRank = rows.findIndex((r) => r.id === 'me') + 1;
  const myStats = g.me.stats();
  const total = rows.length;
  const a = g.cfg.asset;
  const c0 = g.candles[g.start], c1 = g.candles[g.end];
  const mkt = c1.close / c0.close - 1;

  // 標題
  const titles = { 1: ['🏆 冠軍！你就是老大！', 'win'], 2: ['🥈 第二名，差一點點！', 'ok'], 3: ['🥉 第三名，表現不錯！', 'ok'] };
  const [tt] = titles[myRank] || [myRank === total ? '🐒 最後一名…再接再厲！' : `第 ${myRank} 名，繼續加油！`];
  $('#result-title').textContent = tt;
  const fmtD = (t) => new Date(t * 1000).toLocaleDateString('zh-TW');
  $('#result-sub').innerHTML = `${g.cfg.blind ? '🙈 謎底揭曉：' : ''}<b>${a.icon} ${esc(a.name)} ${esc(a.ticker)}</b>（${esc(a.exchange)}）｜${fmtD(c0.time)} → ${fmtD(c1.time)}｜同期漲跌 <b class="${mkt >= 0 ? 'pos-t' : 'neg-t'}">${pct(mkt)}</b>`;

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
    ['同期買進持有', `<span class="${mkt >= 0 ? 'pos-t' : 'neg-t'}">${pct(mkt)}</span>`],
    ['最大回撤', pct(-myStats.mdd)],
    ['交易次數', myStats.trades],
    ['勝率', myStats.winRate == null ? '-' : `${Math.round(myStats.winRate * 100)}%`],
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
  profile.history.unshift({ t: Date.now(), name: a.name, icon: a.icon, rank: myRank, total, ret: myStats.ret, mkt: a.market });
  profile.history = profile.history.slice(0, 30);
  saveProfile();
  const after = levelInfo(profile.xp);
  $('#xp-gain').innerHTML = `✨ 獲得 ${xp} XP${after.lv > before ? `　🎉 升級！Lv.${after.lv} ${after.icon}${after.title}` : ''}` +
    (newAch.length ? `<br>🏅 解鎖成就：${newAch.map((x) => `${x[1]} ${x[2]}`).join('、')}` : '');

  // 教練講評
  $('#coach').innerHTML = coachTips(g, rows, myRank, myStats, mkt).map((t) => `<li>${t}</li>`).join('');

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
  let path = 0;
  for (let i = g.start + 1; i <= g.end; i++) path += Math.abs(g.candles[i].close - g.candles[i - 1].close);
  const er = Math.abs(g.candles[g.end].close - g.candles[g.start].close) / (path || 1);
  const trend = er > 0.25 || (er > 0.1 && Math.abs(mkt) > 0.1);
  const regime = er > 0.25 ? (mkt > 0 ? '上升趨勢盤' : '下跌趨勢盤') : trend ? (mkt > 0 ? '震盪向上' : '震盪向下') : '盤整震盪盤';
  tips.push(`這段行情屬於 <b>${regime}</b>（趨勢效率 ${(er * 100).toFixed(0)}%，越高代表走勢越直）。${trend ? '有方向的行情適合用均線、MACD、海龜突破等「順勢」策略，或乾脆抱住部位。' : '盤整盤適合用 RSI、KD、布林通道等「逆勢」策略，追高殺低容易被巴。'}`);
  if (winner.id !== 'me') {
    const d = AI_MAP[winner.id];
    tips.push(`本局冠軍是 ${d.avatar} <b>${d.name}</b>，它的策略是「${d.style}」，使用 <b>${d.indicator}</b>。下次可以多留意這個指標！`);
  } else tips.push('你打敗了所有 AI！試試更長的回合或盲測模式來挑戰自己。');
  if (st.ret < hold - 0.02 && hold > 0) tips.push(`同期「買進持有」可以賺 ${pct(hold)}，比你多。上漲趨勢中，<b>抱得住</b>往往比頻繁進出更重要。`);
  if (hold < -0.05 && st.ret > hold) tips.push(`標的同期下跌 ${pct(hold)}，你成功躲過了大部分跌幅${st.ret > 0 ? '，還賺到錢，太強了' : ''}！`);
  if (st.trades > g.rounds / 4) tips.push(`你交易了 ${st.trades} 次，手續費共 ${g.cur}${money(st.fees)}。<b>過度交易</b>是散戶最常見的問題，等明確訊號再出手。`);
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
function renderReplay(g) {
  if (replayChart) replayChart.remove();
  replayChart = new GameChart($('#replay-chart'), { up: cssVar('--up'), down: cssVar('--down'), intraday: g.cfg.tf !== '1d', minimal: true, disp: g.disp });
  replayChart.load(g.candles, Math.max(0, g.start - 40), g.end);
  const up = cssVar('--up'), down = cssVar('--down');
  const m = g.me.trades.map((t) => ({ time: t.time, position: t.side === 'buy' ? 'belowBar' : 'aboveBar', shape: t.side === 'buy' ? 'arrowUp' : 'arrowDown', color: t.side === 'buy' ? up : down, text: t.side === 'buy' ? '我買' : '我賣' }));
  m.push({ time: g.candles[g.start].time, position: 'aboveBar', shape: 'square', color: '#ffc94d', text: '開賽' });
  replayChart.setMarkers(m);
  replayChart.chart.timeScale().fitContent();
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
  $('#history').innerHTML = profile.history.length ? profile.history.map((h) => `<div class="hrow"><span class="rk">${['🥇', '🥈', '🥉'][h.rank - 1] || h.rank}</span><div>${h.icon} ${esc(h.name)} <small>${MARKET_NAME[h.mkt] || ''} · ${new Date(h.t).toLocaleDateString('zh-TW')}</small></div><small>${h.rank}/${h.total}</small><b class="${h.ret >= 0 ? 'pos-t' : 'neg-t'}">${pct(h.ret, 1)}</b></div>`).join('') : '<div class="empty">還沒有對戰紀錄，快去開一局吧！</div>';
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

function openParams() {
  stopAuto();
  const cur = settings.preset;
  const c = normalizeParams(settings.custom);
  const opt = (v, t, sub) => `<button data-v="${v}" class="${cur === v ? 'on' : ''}">${t}<small>${sub}</small></button>`;
  const desc = (k) => { const p = PRESETS[k]; return `MA ${p.ma.join('/')}・BOLL(${p.boll.n},${p.boll.k})・MACD(${p.macd.f},${p.macd.s},${p.macd.sig})・RSI ${p.rsi.join('/')}・${p.kdName}(${p.kd.n},${p.kd.m1},${p.kd.m2})`; };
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
        ma: list('#pc-ma'), rsi: list('#pc-rsi'),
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
(async function init() {
  applySettings();
  renderHome();
  try {
    manifest = await loadManifest();
    const counts = { crypto: 0, us: 0, tw: 0 };
    manifest.assets.forEach((a) => counts[a.market]++);
    $('#data-note').innerHTML = `📡 收錄 ${counts.crypto} 檔加密貨幣・${counts.us} 檔美股・${counts.tw} 檔台股真實 K 線<br>資料更新：${new Date(manifest.updated).toLocaleString('zh-TW')}　手續費每次 ${FEE * 100}%<br><small>本遊戲僅供學習，不構成任何投資建議</small>`;
    renderAssets();
  } catch (e) {
    $('#data-note').textContent = '⚠️ 無法載入市場資料：' + e.message;
  }
})();
