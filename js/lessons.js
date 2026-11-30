// 指標教室內容 + 小型示意圖
import { sma, ema, bollinger, rsi, macd, kd, donchian, obv, cci, williamsR, dmi, sar } from './indicators.js';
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
  const isOsc = ['rsi', 'macd', 'kd', 'vol', 'obv', 'cci', 'wr', 'dmi', 'atr'].includes(kind);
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
  if (kind === 'ema') { s += path(sma(closes, 20), y, '#ff6bcb', 1, '3 2') + path(ema(closes, 20), y, '#38d9a9'); }
  if (kind === 'sar') { sar(cs).forEach((v, i) => { if (v != null) s += `<circle cx="${x(i)}" cy="${y(v)}" r="1.2" fill="#e599f7"/>`; }); }
  if (kind === 'fib') { const hi2 = Math.max(...closes), lo2 = Math.min(...closes); [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1].forEach((r, j) => { const v = hi2 - (hi2 - lo2) * r; s += `<line x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="${['#868e96', '#ff6b6b', '#ffa94d', '#ffd43b', '#51cf66', '#4dabf7', '#868e96'][j]}" stroke-dasharray="${r === 0 || r === 1 ? '' : '3 2'}"/>`; }); }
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
    } else if (['obv', 'cci', 'wr', 'atr'].includes(kind)) {
      const arr = kind === 'obv' ? obv(cs) : kind === 'cci' ? cci(cs) : kind === 'wr' ? williamsR(cs) : cs.map((c, i) => (i ? Math.max(c.high - c.low, Math.abs(c.high - cs[i - 1].close), Math.abs(c.low - cs[i - 1].close)) : null));
      const vals = arr.filter((v) => v != null); const mx = Math.max(...vals), mn = Math.min(...vals);
      s += path(arr, (v) => top + (mx - v) / ((mx - mn) || 1) * bh, ['#74c0fc', '#63e6be', '#f783ac', '#ff922b'][['obv', 'cci', 'wr', 'atr'].indexOf(kind)]);
    } else if (kind === 'dmi') {
      const d = dmi(cs); const yy = (v) => top + (60 - Math.min(60, v)) / 60 * bh;
      s += path(d.plus, yy, '#51cf66') + path(d.minus, yy, '#ff6b6b') + path(d.adx, yy, '#ffd43b');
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
    id: 'ema', title: '指數移動平均 EMA', en: 'Exponential Moving Average', fig: 'ema',
    body: `<p>跟 MA 一樣是平均線，但<b>越近的價格權重越大</b>，所以轉彎比 MA 快（圖中綠線是 EMA20，虛線是 MA20）。</p>
    <ul><li>短線交易者常用 EMA 判斷趨勢，例如 EMA9 / EMA21 交叉</li><li>MACD 就是用兩條 EMA 相減算出來的</li><li>幣安預設 EMA 7/25/99，可在「⚙️ 參數」調整</li></ul>`,
    tip: 'EMA 反應快、假訊號也比較多；MA 比較穩但比較慢。兩條一起看可以互相確認。',
  },
  {
    id: 'vwap', title: '成交量加權平均價 VWAP', en: 'Volume Weighted Average Price', fig: null,
    body: `<p>從當天開盤開始，把每根 K 線的價格依成交量加權平均。代表<b>今天所有人的平均成本</b>，每天重新計算。</p>
    <ul><li>價格在 VWAP 之上：今天買的人大多賺錢，偏多</li><li>價格在 VWAP 之下：偏空</li><li>機構常用 VWAP 當作進出場的參考價</li></ul>`,
    tip: 'VWAP 是當沖指標，只在 1 小時以下的 K 線顯示。',
  },
  {
    id: 'sar', title: '拋物線 SAR', en: 'Parabolic Stop and Reverse', fig: 'sar',
    body: `<p>畫在 K 線上下的小點點，用來<b>追蹤停損</b>。點在 K 線下方＝多頭，點在上方＝空頭。</p>
    <ul><li>價格跌破下方的點 → 多轉空（點跳到上方）</li><li>趨勢越久，點會越來越貼近價格，像逐步上移的停損</li><li>參數：起始 0.02、每次加 0.02、最大 0.2</li></ul>`,
    tip: '趨勢盤很好用；盤整盤會一直翻來翻去。',
  },
  {
    id: 'obv', title: '能量潮 OBV', en: 'On-Balance Volume', fig: 'obv',
    body: `<p>收漲的那天把成交量加上去、收跌的那天減掉，累積成一條線。用來看<b>資金是流入還是流出</b>。</p>
    <ul><li>價格創新高、OBV 也創新高 → 上漲有量支撐</li><li>價格創新高、OBV 沒跟上 → <b>量價背離</b>，小心反轉</li><li>黃線是 OBV 的 20 期均線</li></ul>`,
    tip: 'OBV 的絕對數字沒意義，重點是方向與背離。',
  },
  {
    id: 'atr', title: '平均真實區間 ATR', en: 'Average True Range', fig: 'atr',
    body: `<p>最近 14 根 K 線平均每根「波動多大」。它不告訴你方向，只告訴你<b>現在市場有多激烈</b>。</p>
    <ul><li>用來設停損：例如停損放在進場價 − 2×ATR</li><li>用來決定部位：波動越大，下單越小</li><li>ATR 突然放大，常代表行情要啟動或恐慌出現</li></ul>`,
    tip: '開槓桿前先看 ATR：如果 ATR 佔價格 3%，開 30 倍槓桿一根 K 線就可能爆倉。',
  },
  {
    id: 'cci', title: '順勢指標 CCI', en: 'Commodity Channel Index', fig: 'cci',
    body: `<p>看價格偏離「平均價」多少個標準單位，大部分時間落在 −100 ～ +100 之間。</p>
    <ul><li>突破 +100：進入強勢區，順勢偏多</li><li>跌破 −100：進入弱勢區，順勢偏空</li><li>從極端值回到 ±100 內：可能反轉</li></ul>`,
    tip: 'CCI 沒有上下限，數值可以到 ±300 以上。',
  },
  {
    id: 'wr', title: '威廉指標 %R', en: 'Williams %R', fig: 'wr',
    body: `<p>收盤價在最近 14 根 K 線高低區間的位置，範圍 0 ～ −100（跟 KD 的 RSV 概念相同，只是倒過來）。</p>
    <ul><li>高於 −20：超買區</li><li>低於 −80：超賣區</li><li>反應很快，適合短線</li></ul>`,
    tip: '強勢行情可以一直停在 −20 以上，不要只因為超買就放空。',
  },
  {
    id: 'dmi', title: '趨向指標 DMI／ADX', en: 'Directional Movement Index', fig: 'dmi',
    body: `<p>由三條線組成：<b>+DI</b>（多方力道，綠）、<b>−DI</b>（空方力道，紅）、<b>ADX</b>（趨勢強度，黃）。</p>
    <ul><li>+DI 上穿 −DI：偏多；−DI 上穿 +DI：偏空</li><li>ADX &gt; 25：有明顯趨勢，適合順勢策略</li><li>ADX &lt; 20：盤整，適合逆勢策略</li></ul>`,
    tip: 'ADX 只看「有沒有趨勢」，不看方向；方向要看 +DI 與 −DI。',
  },
  {
    id: 'fib', title: '斐波那契回撤', en: 'Fibonacci Retracement', fig: 'fib',
    body: `<p>在一段漲勢（或跌勢）的起點和終點之間，畫出 23.6%、38.2%、50%、61.8%、78.6% 的回撤位置，常被當成<b>支撐與壓力</b>。</p>
    <ul><li>用法：按「🌀 斐波那契」，先點波段起點、再點終點</li><li>上漲後回檔到 38.2%～61.8% 止跌，常被視為健康的回檔</li><li>跌破 78.6%，原本的趨勢可能結束</li></ul>`,
    tip: '畫線工具還有「➖ 水平線」標支撐壓力、「📐 趨勢線」連接高點或低點；🗑 清除。畫的線會依標的保存，切換週期也不會消失。',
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
