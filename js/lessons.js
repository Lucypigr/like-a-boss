// 指標教室內容 + 小型示意圖
import { sma, bollinger, rsi, macd, kd, donchian } from './indicators.js';
import { rng } from './traders.js';

function synth(seed = 7, n = 110) {
  const r = rng(seed);
  let p = 100; const out = [];
  for (let i = 0; i < n; i++) {
    const drift = Math.sin(i / 7) * 0.7 + Math.sin(i / 23) * 0.4;
    const o = p; const c = o + drift + (r() - 0.5) * 3.4;
    const h = Math.max(o, c) + r() * 1.5, l = Math.min(o, c) - r() * 1.5;
    out.push({ open: o, high: h, low: l, close: c, volume: 50 + r() * 100 + Math.abs(c - o) * 30 });
    p = c;
  }
  return out;
}

function svgMini(kind) {
  const W = 300, H = 90;
  const cs = synth(kind.length * 13 + 3);
  const closes = cs.map((c) => c.close);
  let lo = Math.min(...cs.map((c) => c.low)), hi = Math.max(...cs.map((c) => c.high));
  if (kind === 'boll') { const b = bollinger(closes); b.upper.forEach((v, i) => { if (v != null) { hi = Math.max(hi, v); lo = Math.min(lo, b.lower[i]); } }); }
  const isOsc = ['rsi', 'macd', 'kd', 'vol'].includes(kind);
  const priceH = isOsc ? 50 : H - 6;
  const x = (i) => 4 + (i * (W - 8)) / (cs.length - 1);
  const y = (v) => 3 + (hi - v) / (hi - lo) * priceH;
  const up = 'var(--up)', dn = 'var(--down)';
  let s = '';
  cs.forEach((c, i) => {
    const col = c.close >= c.open ? up : dn;
    s += `<line x1="${x(i)}" x2="${x(i)}" y1="${y(c.high)}" y2="${y(c.low)}" stroke="${col}" stroke-width="1"/>`;
    s += `<rect x="${x(i) - 1.3}" y="${Math.min(y(c.open), y(c.close))}" width="2.6" height="${Math.max(1, Math.abs(y(c.open) - y(c.close)))}" fill="${col}"/>`;
  });
  const path = (arr, yy, color, w = 1.4, dash = '') => {
    let d = ''; arr.forEach((v, i) => { if (v == null) return; d += (d ? 'L' : 'M') + x(i).toFixed(1) + ',' + yy(v).toFixed(1); });
    return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
  };
  if (kind === 'ma') { s += path(sma(closes, 5), y, '#ffd43b') + path(sma(closes, 20), y, '#ff6bcb'); }
  if (kind === 'boll') { const b = bollinger(closes); s += path(b.upper, y, '#a29bfe') + path(b.mid, y, '#ffa94d', 1, '3 2') + path(b.lower, y, '#a29bfe'); }
  if (kind === 'don') { const d = donchian(cs, 20); s += path(d.upper, y, '#20c997') + path(d.lower, y, '#20c997'); }
  if (isOsc) {
    const top = 58, bh = 28;
    if (kind === 'rsi') {
      const r = rsi(closes); const yy = (v) => top + (100 - v) / 100 * bh;
      s += `<line x1="0" x2="${W}" y1="${yy(70)}" y2="${yy(70)}" stroke="rgba(255,77,109,.5)" stroke-dasharray="3 3"/><line x1="0" x2="${W}" y1="${yy(30)}" y2="${yy(30)}" stroke="rgba(47,212,122,.5)" stroke-dasharray="3 3"/>`;
      s += path(r, yy, '#e056fd');
    } else if (kind === 'kd') {
      const k = kd(cs); const yy = (v) => top + (100 - v) / 100 * bh;
      s += path(k.K, yy, '#ffd43b') + path(k.D, yy, '#4dabf7');
    } else if (kind === 'macd') {
      const m = macd(closes); const vals = m.hist.filter((v) => v != null).concat(m.dif.filter((v) => v != null));
      const mx = Math.max(...vals.map(Math.abs)) || 1; const yy = (v) => top + bh / 2 - (v / mx) * (bh / 2);
      m.hist.forEach((h, i) => { if (h == null) return; s += `<rect x="${x(i) - 1}" y="${Math.min(yy(0), yy(h))}" width="2" height="${Math.abs(yy(h) - yy(0))}" fill="${h >= 0 ? up : dn}" opacity=".7"/>`; });
      s += path(m.dif, yy, '#ffd43b') + path(m.dea, yy, '#4dabf7');
    } else if (kind === 'vol') {
      const mx = Math.max(...cs.map((c) => c.volume));
      cs.forEach((c, i) => { const h = (c.volume / mx) * bh; s += `<rect x="${x(i) - 1.3}" y="${top + bh - h}" width="2.6" height="${h}" fill="${c.close >= c.open ? up : dn}" opacity=".7"/>`; });
    }
  }
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${kind} 示意圖">${s}</svg>`;
}

export const LESSONS = [
  {
    id: 'candle', title: 'K 線（蠟燭圖）', en: 'Candlestick', fig: 'candle',
    body: `<p>每一根 K 線記錄一段時間內的 4 個價格：<b>開盤、最高、最低、收盤</b>。</p>
    <ul><li>收盤 &gt; 開盤 → 上漲 K 棒（本遊戲預設<b class="pos-t">紅色</b>，可在設定改為歐美習慣）</li>
    <li>收盤 &lt; 開盤 → 下跌 K 棒（<b class="neg-t">綠色</b>）</li>
    <li>上下細線叫「影線」，長上影線代表上方賣壓重，長下影線代表下方有買盤支撐。</li></ul>`,
    tip: '一根 K 線看情緒，一串 K 線看趨勢：高點越來越高、低點越來越高 = 上升趨勢。',
  },
  {
    id: 'vol', title: '成交量', en: 'Volume', fig: 'vol',
    body: `<p>成交量是市場的「燃料」。價格上漲搭配量增，代表買盤真的有力；上漲但量縮，要小心是假突破。</p>
    <ul><li><b>價漲量增</b>：健康的多頭</li><li><b>價跌量增</b>：恐慌賣壓</li><li><b>爆量</b>（均量 2 倍以上）：常出現在趨勢的起點或終點</li></ul>`,
    tip: '小幫手會在「爆量」時提醒你，觀察爆量後的走勢是很好的練習。',
  },
  {
    id: 'ma', title: '移動平均線 MA', en: 'Moving Average', fig: 'ma', ai: 'ma',
    body: `<p>把過去 N 根 K 線的收盤價平均起來連成線，用來看<b>趨勢方向</b>。遊戲預設使用和看盤軟體相同的週期：加密貨幣是幣安的 MA7／25／99，台股是券商常用的 MA5（週線）／10／20（月線）／60（季線），可在「⚙️ 參數」調整。</p>
    <ul><li><b>黃金交叉</b>：短均線由下往上穿過長均線 → 偏多</li><li><b>死亡交叉</b>：短均線由上往下穿過長均線 → 偏空</li>
    <li><b>多頭排列</b>：短均線在上、長均線在下（例如 MA5 &gt; MA20 &gt; MA60），趨勢最強</li></ul>`,
    tip: '均線是「落後指標」：趨勢明確時很好用，盤整時會頻繁假交叉、來回被巴。',
  },
  {
    id: 'boll', title: '布林通道 BOLL', en: 'Bollinger Bands', fig: 'boll', ai: 'boll',
    body: `<p>中軌是 20 均線，上下軌是中軌 ± 2 倍標準差。約 95% 的價格會落在通道內。</p>
    <ul><li>碰到下軌：可能超跌（逆勢買點）</li><li>碰到上軌：可能過熱（逆勢賣點）</li>
    <li><b>通道收窄</b>：波動壓縮，常常是大行情的前兆</li><li>沿著上軌一路走：強勢趨勢，別急著放空</li></ul>`,
    tip: '盤整盤用「碰軌反轉」，趨勢盤要看「突破後沿軌道走」，同一個指標兩種用法！',
  },
  {
    id: 'rsi', title: '相對強弱指標 RSI', en: 'Relative Strength Index', fig: 'rsi', ai: 'rsi',
    body: `<p>比較最近 N 根 K 線的「平均漲幅」與「平均跌幅」（Wilder 平滑法），數值在 0～100 之間。幣安預設 RSI6／12／24，台股券商常用 RSI5／10，TradingView 預設 RSI14。</p>
    <ul><li><b>RSI &gt; 70</b>：超買，漲太多了，可能拉回（短週期如 RSI6 常用 80）</li><li><b>RSI &lt; 30</b>：超賣，跌太多了，可能反彈（短週期常用 20）</li><li>RSI 在 50 上方：多方占優；下方：空方占優</li></ul>`,
    tip: '強勢股可以一直待在 70 以上（鈍化），只因為超買就放空，在大多頭會很痛。',
  },
  {
    id: 'macd', title: 'MACD 指數平滑異同移動平均', en: 'MACD', fig: 'macd', ai: 'macd',
    body: `<p>用快的 EMA(12) 減慢的 EMA(26) 得到 <b>DIF（快線）</b>，再取 9 日平均得到 <b>DEA（慢線）</b>，兩者差就是<b>柱狀體</b>。</p>
    <ul><li>DIF 上穿 DEA（柱狀體由負轉正）→ 動能轉多</li><li>DIF 下穿 DEA（柱狀體由正轉負）→ 動能轉空</li><li>柱狀體逐漸縮短 → 動能減弱，可能快要反轉</li></ul>`,
    tip: '觀察柱狀體「縮短」可以比交叉更早察覺轉折。',
  },
  {
    id: 'kd', title: 'KD 隨機指標', en: 'Stochastic Oscillator', fig: 'kd', ai: 'kd',
    body: `<p>台灣投資人最愛用的指標之一。看收盤價在最近 9 根 K 線高低區間的相對位置（RSV），再平滑得到 K 值與 D 值（K、D 起始值 50，各用 1/3 權重遞迴平滑）。幣安的 KDJ 用同一套算法，另外多一條 J = 3K − 2D。TradingView 的 Stoch 算法不同（用簡單平均），數值會不一樣。</p>
    <ul><li>K 值上穿 D 值 = 黃金交叉；下穿 = 死亡交叉</li><li><b>20 以下</b>的黃金交叉訊號較可靠；<b>80 以上</b>的死亡交叉訊號較可靠</li><li>K 值連續在 80 以上叫「高檔鈍化」，代表非常強勢</li></ul>`,
    tip: 'KD 反應很快，適合短線，但也比較容易出現假訊號。',
  },
  {
    id: 'don', title: '唐奇安通道（海龜交易法）', en: 'Donchian Channel', fig: 'don', ai: 'turtle',
    body: `<p>上軌 = 最近 20 根 K 線的最高價；下軌 = 最近 20 根最低價。傳奇的「海龜交易員」就是用它做突破交易。</p>
    <ul><li>收盤突破 20 根新高 → 做多</li><li>跌破 10 根新低 → 多單出場</li><li>勝率不高，但抓到大趨勢時賺很多</li></ul>`,
    tip: '「截斷虧損，讓利潤奔跑」——趨勢交易者的核心心法。',
  },
  {
    id: 'risk', title: '部位與風險管理', en: 'Position Sizing', fig: null,
    body: `<p>技術指標只告訴你「機率」，不會告訴你「答案」。所以老手都很重視<b>資金控管</b>：</p>
    <ul><li>沒把握時用 25% 或 50% 小部位試單</li><li>看錯就認賠（停損），不要凹單</li><li>交易越頻繁，手續費（每次 0.1%）吃掉越多利潤</li><li>放空的風險：價格可以無限上漲，要更嚴格停損</li></ul>`,
    tip: '結算畫面的「最大回撤」就是你在這局中，資產從高點最多跌了多少。',
  },
  {
    id: 'regime', title: '趨勢盤 vs. 盤整盤', en: 'Market Regime', fig: null,
    body: `<p>沒有一種指標能通吃所有行情，先判斷現在是哪種盤：</p>
    <ul><li><b>趨勢盤</b>：均線排列整齊、MACD 遠離零軸 → 用均線、MACD、海龜突破（順勢）</li>
    <li><b>盤整盤</b>：均線糾結、布林通道走平 → 用 RSI、KD、布林碰軌（逆勢）</li></ul>`,
    tip: '比賽結束後，看看哪位 AI 贏了，就能推測這段行情是趨勢還是盤整！',
  },
];

export function lessonHTML(l, aiMap) {
  const ai = l.ai && aiMap[l.ai];
  return `<article class="lesson">
    <h3>${l.title}</h3><div class="en">${l.en}</div>
    ${l.fig ? svgMini(l.fig) : ''}
    ${l.body}
    <div class="tip">💡 ${l.tip}</div>
    ${ai ? `<p class="who">${ai.avatar} 使用這招的 AI：<b>${ai.name}</b>（${ai.style}）</p>` : ''}
  </article>`;
}
