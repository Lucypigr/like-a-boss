// 帳戶與 AI 交易者
export const FEE = 0.001; // 單邊手續費 0.1%

// 多標的帳戶：positions[a] = { units（負數＝放空）, cost（平均成本） }
export class Account {
  constructor(id, cash, n = 1) {
    this.id = id;
    this.startCash = cash;
    this.cash = cash;
    this.pos = Array.from({ length: n }, () => ({ units: 0, cost: 0 }));
    this.trades = []; // {a, i, t, side, price, units, exposure}
    this.equityCurve = [];
    this.fees = 0;
    this.roundTrips = [];
  }
  equity(prices) { return this.pos.reduce((s, p, a) => s + p.units * prices[a], this.cash); }
  exposure(a, prices) { const e = this.equity(prices); return e > 0 ? (this.pos[a].units * prices[a]) / e : 0; }
  gross(prices) { const e = this.equity(prices); return e > 0 ? this.pos.reduce((s, p, a) => s + Math.abs(p.units * prices[a]), 0) / e : 0; }

  // 把標的 a 的部位調整到目標曝險（佔總資產比例，-1 ~ 1），總曝險不超過 maxGross
  setExposure(a, target, prices, t, maxGross = 1) {
    const price = prices[a];
    const eq = this.equity(prices);
    if (eq <= 0 || !(price > 0)) return null;
    const others = this.gross(prices) - Math.abs(this.exposure(a, prices));
    const room = Math.max(0, maxGross - others);
    target = Math.max(-room, Math.min(room, Math.max(-1, Math.min(1, target))));
    const P = this.pos[a];
    const targetUnits = (target * eq) / (price * (1 + FEE));
    const delta = targetUnits - P.units;
    if (Math.abs(delta * price) < eq * 0.01) return null; // 太小不動作
    const fee = Math.abs(delta * price) * FEE;
    const prevUnits = P.units;
    if (prevUnits !== 0 && Math.sign(delta) !== Math.sign(prevUnits)) {
      const closed = Math.min(Math.abs(delta), Math.abs(prevUnits));
      const ret = prevUnits > 0 ? price / P.cost - 1 : P.cost / price - 1;
      this.roundTrips.push({ ret, size: closed * price, dir: Math.sign(prevUnits) });
    }
    const newUnits = prevUnits + delta;
    if (Math.abs(newUnits * price) < eq * 0.001) P.cost = 0;
    else if (prevUnits === 0 || Math.sign(newUnits) !== Math.sign(prevUnits)) P.cost = price;
    else if (Math.abs(newUnits) > Math.abs(prevUnits)) P.cost = (P.cost * Math.abs(prevUnits) + price * Math.abs(delta)) / Math.abs(newUnits);
    this.cash -= delta * price + fee;
    P.units = Math.abs(newUnits * price) < eq * 0.001 ? 0 : newUnits;
    this.fees += fee;
    const tr = { a, t, side: delta > 0 ? 'buy' : 'sell', price, units: delta, exposure: target };
    this.trades.push(tr);
    return tr;
  }
  mark(prices) { this.equityCurve.push(this.equity(prices)); }

  stats() {
    const curve = this.equityCurve;
    let peak = -Infinity, mdd = 0;
    for (const v of curve) { peak = Math.max(peak, v); mdd = Math.max(mdd, (peak - v) / peak); }
    const wins = this.roundTrips.filter((r) => r.ret > 0).length;
    return {
      ret: curve.length ? curve[curve.length - 1] / this.startCash - 1 : 0,
      mdd,
      trades: this.trades.length,
      winRate: this.roundTrips.length ? wins / this.roundTrips.length : null,
      closed: this.roundTrips.length,
      fees: this.fees,
    };
  }
}

// 可重現的亂數
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e9) / 1e9; };
}

const p = (v) => v != null && !Number.isNaN(v);
const crossUp = (a, b, i) => p(a[i]) && p(b[i]) && p(a[i - 1]) && p(b[i - 1]) && a[i - 1] <= b[i - 1] && a[i] > b[i];
const crossDn = (a, b, i) => p(a[i]) && p(b[i]) && p(a[i - 1]) && p(b[i - 1]) && a[i - 1] >= b[i - 1] && a[i] < b[i];

// 每個策略：decide(ctx) 回傳 { target, say } 或 null（不動作）
// ctx = { i, c (candles), ind, pos (目前曝險), first (是否第一回合), rand }
export const AI_TRADERS = [
  {
    id: 'ma', name: '均線阿伯', avatar: '👴', color: '#f5a623', level: '入門',
    style: '黃金交叉買、死亡交叉賣', indicator: 'MA 均線',
    intro: '「我做了三十年股票，只相信 5 日線跟 20 日線！」',
    decide({ i, ind, pos }) {
      if (pos <= 0 && crossUp(ind.ma5, ind.ma20, i)) return { target: 1, say: 'MA5 穿過 MA20，黃金交叉！買進！' };
      if (pos > 0 && crossDn(ind.ma5, ind.ma20, i)) return { target: 0, say: '死亡交叉出現，先跑為妙。' };
      if (pos === 0 && ind.ma5[i] > ind.ma20[i] && ind.ma20[i] > ind.ma60[i] && i % 7 === 0) return { target: 1, say: '多頭排列，跟上趨勢！' };
      return null;
    },
  },
  {
    id: 'rsi', name: 'RSI 小姐', avatar: '👩‍🔬', color: '#e056fd', level: '入門',
    style: 'RSI<35 買進、RSI>65 賣出（逆勢）', indicator: 'RSI',
    intro: '「別人恐懼我貪婪，RSI 跌到 35 以下就是打折季！」',
    decide({ i, ind, pos }) {
      const r = ind.rsi[i];
      if (!p(r)) return null;
      if (pos <= 0 && r < 35) return { target: 1, say: `RSI ${r.toFixed(0)} 超賣了，撿便宜！` };
      if (pos > 0 && r > 65) return { target: 0, say: `RSI ${r.toFixed(0)} 超買，獲利了結～` };
      return null;
    },
  },
  {
    id: 'macd', name: 'MACD 博士', avatar: '🧙‍♂️', color: '#4dabf7', level: '中階',
    style: 'MACD 交叉做多也做空', indicator: 'MACD',
    intro: '「動能就是一切。上漲我做多，下跌我放空！」',
    decide({ i, ind, pos }) {
      const m = ind.macd;
      if (pos <= 0 && crossUp(m.dif, m.dea, i)) return { target: 1, say: 'DIF 上穿 DEA，動能翻多，做多！' };
      if (pos >= 0 && crossDn(m.dif, m.dea, i)) return { target: -1, say: 'DIF 下穿 DEA，反手放空！' };
      return null;
    },
  },
  {
    id: 'boll', name: '布林忍者', avatar: '🥷', color: '#20c997', level: '中階',
    style: '碰下軌買、碰上軌賣', indicator: '布林通道',
    intro: '「價格就像橡皮筋，拉太遠總會彈回來。」',
    decide({ i, c, ind, pos }) {
      const b = ind.boll; const x = c[i].close;
      if (!p(b.lower[i])) return null;
      if (pos <= 0 && x < b.lower[i]) return { target: 1, say: '跌出布林下軌，忍術・逢低承接！' };
      if (pos > 0 && x > b.upper[i]) return { target: 0, say: '衝出上軌，收工下班。' };
      return null;
    },
  },
  {
    id: 'turtle', name: '海龜大師', avatar: '🐢', color: '#51cf66', level: '高階',
    style: '突破 20 根高點追進、跌破 10 根低點出場（多空皆做）', indicator: '唐奇安通道',
    intro: '「截斷虧損，讓利潤奔跑。我只做突破！」',
    decide({ i, c, ind, pos }) {
      const x = c[i].close; const u20 = ind.don20.upper[i - 1], l20 = ind.don20.lower[i - 1];
      const u10 = ind.don10.upper[i - 1], l10 = ind.don10.lower[i - 1];
      if (!p(u20)) return null;
      if (pos <= 0 && x > u20) return { target: 1, say: '突破 20 根新高，海龜進場做多！' };
      if (pos >= 0 && x < l20) return { target: -1, say: '跌破 20 根新低，放空！' };
      if (pos > 0 && x < l10) return { target: 0, say: '跌破 10 根低點，停損出場。' };
      if (pos < 0 && x > u10) return { target: 0, say: '站上 10 根高點，空單回補。' };
      return null;
    },
  },
  {
    id: 'kd', name: 'KD 阿姨', avatar: '👩‍🦳', color: '#ff8787', level: '入門',
    style: '低檔黃金交叉買、高檔死亡交叉賣', indicator: 'KD 隨機指標',
    intro: '「菜市場聽來的，KD 低檔黃金交叉就要買！」',
    decide({ i, ind, pos }) {
      const { K, D } = ind.kd;
      if (pos <= 0 && crossUp(K, D, i) && K[i] < 35) return { target: 1, say: `KD 低檔金叉（K=${K[i].toFixed(0)}），阿姨買了！` };
      if (pos > 0 && crossDn(K, D, i) && K[i] > 65) return { target: 0, say: `KD 高檔死叉（K=${K[i].toFixed(0)}），賣掉去吃飯。` };
      return null;
    },
  },
  {
    id: 'quant', name: '量化機器人 Q', avatar: '🤖', color: '#a29bfe', level: '魔王',
    style: '綜合 MA、MACD、RSI、KD、成交量投票決策', indicator: '多指標綜合',
    intro: '「嗶嗶。正在計算 4 種指標的加權分數……」',
    decide({ i, c, ind, pos }) {
      let s = 0; const why = [];
      if (p(ind.ma20[i]) && p(ind.ma60[i])) { if (ind.ma20[i] > ind.ma60[i]) { s++; why.push('趨勢多'); } else { s--; why.push('趨勢空'); } }
      if (p(ind.macd.hist[i])) { if (ind.macd.hist[i] > 0) { s++; why.push('MACD+'); } else { s--; why.push('MACD-'); } }
      if (p(ind.rsi[i])) { if (ind.rsi[i] > 55) s += 0.5; else if (ind.rsi[i] < 45) s -= 0.5; if (ind.rsi[i] > 78) { s -= 1.5; why.push('RSI過熱'); } if (ind.rsi[i] < 22) { s += 1.5; why.push('RSI超跌'); } }
      if (p(ind.kd.K[i])) { if (ind.kd.K[i] > ind.kd.D[i]) s += 0.5; else s -= 0.5; }
      if (p(ind.ma20[i])) { if (c[i].close > ind.ma20[i]) s += 0.5; else s -= 0.5; }
      let target = 0;
      if (s >= 2.5) target = 1; else if (s >= 1.5) target = 0.5; else if (s <= -2.5) target = -0.5;
      if (Math.abs(target - pos) < 0.3) return null;
      return { target, say: `分數 ${s.toFixed(1)}（${why.join('、')}）→ 曝險調整為 ${Math.round(target * 100)}%` };
    },
  },
  {
    id: 'hold', name: '存股阿嬤', avatar: '👵', color: '#ffd43b', level: '佛系',
    style: '第一天買進，抱到最後', indicator: '不看指標',
    intro: '「看什麼線？買好股票放著就對了啦！」',
    decide({ first, pos }) {
      if (first && pos === 0) return { target: 1, say: '買好買滿，放著不動～' };
      return null;
    },
  },
  {
    id: 'monkey', name: '射飛鏢猴子', avatar: '🐒', color: '#ff922b', level: '搞笑',
    style: '完全隨機亂買亂賣', indicator: '香蕉',
    intro: '「吱吱！（我是用來證明你比猴子強的）」',
    decide({ rand, pos }) {
      if (rand() > 0.12) return null;
      const opts = [1, 0, -1, 0.5].filter((x) => x !== pos);
      const t = opts[Math.floor(rand() * opts.length)];
      const say = t > 0 ? '吱吱！買！🍌' : t < 0 ? '吱吱吱！放空！🙈' : '吱……賣掉吃香蕉 🍌';
      return { target: t, say };
    },
  },
];
