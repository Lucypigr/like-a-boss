// 帳戶與 AI 交易者
// ================= 手續費（依各交易所／券商一般用戶費率） =================
// maker：掛單成交（限價單）；taker：吃單成交（市價單）；sellTax：賣出另收的稅或規費；min：每筆最低手續費
export function feeModel(asset, { leverage = 1, allowShort = false, dayTrade = false } = {}) {
  if (asset.market === 'tw') {
    const etf = asset.cat === 'ETF' || asset.id.startsWith('^');
    return {
      name: '台股', maker: 0.001425, taker: 0.001425, min: 20, lot: 1,
      sellTax: etf ? 0.001 : dayTrade ? 0.0015 : 0.003,
      note: `手續費 0.1425%（最低 NT$20）＋ 賣出證交稅 ${etf ? '0.1%（ETF）' : dayTrade ? '0.15%（當沖減半）' : '0.3%'}`,
    };
  }
  if (asset.market === 'us') return { name: '美股', maker: 0, taker: 0, sellTax: 0.0000278, lot: 1, note: '券商零手續費，賣出收 SEC 規費 0.00278%' };
  const futures = leverage > 1 || allowShort; // 開槓桿或放空 → 用永續合約
  const ex = asset.exchange;
  const spot = { Binance: [0.001, 0.001], OKX: [0.0008, 0.001], Kraken: [0.0025, 0.004] }[ex] || [0.001, 0.001];
  const fut = [0.0002, 0.0005];
  const [maker, taker] = futures ? fut : spot;
  return { name: `${ex} ${futures ? 'U 本位合約' : '現貨'}`, maker, taker, note: `${ex} ${futures ? 'U 本位永續合約' : '現貨'}：掛單 ${(maker * 100).toFixed(3).replace(/0+$/, '')}%／吃單 ${(taker * 100).toFixed(3).replace(/0+$/, '')}%` };
}
// 維持保證金率：低於這個比例會被強制平倉
export const MMR = { crypto: 0.005, us: 0.25, tw: 0.25 };

// 多標的帳戶：pos[a] = { units（負數＝放空）, cost（平均成本） }
export class Account {
  constructor(id, cash, n = 1, fees = []) {
    this.id = id;
    this.startCash = cash;
    this.cash = cash;
    this.pos = Array.from({ length: n }, () => ({ units: 0, cost: 0 }));
    this.feeM = fees;
    this.trades = []; // {a, t, side, price, units, maker, fee}
    this.equityCurve = [];
    this.fees = 0;
    this.roundTrips = [];
    this.liquidated = 0;
  }
  equity(prices) { return this.pos.reduce((s, p, a) => s + p.units * prices[a], this.cash); }
  notional(prices) { return this.pos.reduce((s, p, a) => s + Math.abs(p.units * prices[a]), 0); }
  exposure(a, prices) { const e = this.equity(prices); return e > 0 ? (this.pos[a].units * prices[a]) / e : 0; }
  gross(prices) { const e = this.equity(prices); return e > 0 ? this.notional(prices) / e : 0; }

  fee(a, side, notional, maker) {
    const m = this.feeM[a] || { maker: 0.001, taker: 0.001 };
    let f = notional * (maker ? m.maker : m.taker);
    if (m.min && notional > 0) f = Math.max(f, m.min);
    if (side === 'sell') f += notional * (m.sellTax || 0);
    return f;
  }

  // 直接買賣 delta 單位（正＝買、負＝賣），maxGross＝槓桿上限
  trade(a, delta, price, prices, t, { maxGross = 1, maker = false, force = false } = {}) {
    const eq = this.equity(prices);
    if (!(price > 0) || (eq <= 0 && !force)) return null;
    const P = this.pos[a];
    if (!force) {
      // 槓桿上限：只限制「加大部位」的那一部分
      const after = P.units + delta;
      if (Math.abs(after) > Math.abs(P.units)) {
        const others = this.notional(prices) - Math.abs(P.units * prices[a]);
        const maxUnits = Math.max(0, (maxGross * eq - others) / (price * (1 + 0.002)));
        if (Math.abs(after) > maxUnits) delta = Math.sign(after) * maxUnits - P.units;
      }
      if (Math.abs(delta * price) < Math.max(eq * 0.002, 1e-9)) return null;
    }
    // 股票以整股成交
    if ((this.feeM[a] || {}).lot) { delta = Math.trunc(delta); if (!delta) return null; }
    const side = delta > 0 ? 'buy' : 'sell';
    const fee = this.fee(a, side, Math.abs(delta * price), maker);
    const prev = P.units;
    if (prev !== 0 && Math.sign(delta) !== Math.sign(prev)) {
      const closed = Math.min(Math.abs(delta), Math.abs(prev));
      const ret = prev > 0 ? price / P.cost - 1 : P.cost / price - 1;
      this.roundTrips.push({ ret, size: closed * price, dir: Math.sign(prev) });
    }
    let nu = prev + delta;
    if (Math.abs(nu * price) < 1e-6 * Math.max(1, Math.abs(eq))) nu = 0;
    if (nu === 0) P.cost = 0;
    else if (prev === 0 || Math.sign(nu) !== Math.sign(prev)) P.cost = price;
    else if (Math.abs(nu) > Math.abs(prev)) P.cost = (P.cost * Math.abs(prev) + price * Math.abs(delta)) / Math.abs(nu);
    this.cash -= delta * price + fee;
    P.units = nu;
    this.fees += fee;
    const tr = { a, t, side, price, units: delta, maker, fee };
    this.trades.push(tr);
    return tr;
  }

  // 把標的 a 調整到目標曝險（佔總資產倍數，例如 3 = 三倍做多）
  setExposure(a, target, prices, t, maxGross = 1) {
    const price = prices[a]; const eq = this.equity(prices);
    if (eq <= 0 || !(price > 0)) return null;
    const targetUnits = (target * eq) / price;
    return this.trade(a, targetUnits - this.pos[a].units, price, prices, t, { maxGross });
  }

  // 強制平倉檢查：worst 為這段時間對自己最不利的價格
  // forfeit：加密貨幣合約爆倉時，剩下的維持保證金會被交易所收走（強平清算費）
  checkLiquidation(worst, mmr, t, forfeit = false) {
    const eq = this.equity(worst); const need = this.notional(worst) * mmr;
    if (this.notional(worst) === 0 || eq > need) return null;
    const closed = [];
    this.pos.forEach((P, a) => { if (P.units !== 0) closed.push(this.trade(a, -P.units, worst[a], worst, t, { force: true })); });
    this.liquidated++;
    if (forfeit) { const fee = Math.min(Math.max(0, this.cash), need); this.cash -= fee; this.fees += fee; }
    if (this.cash < 0) this.cash = 0; // 虧損以保證金為限
    return closed;
  }

  // 估算標的 a 的強平價（其他標的價格不變）
  liqPrice(a, prices, mmr) {
    const u = this.pos[a].units; if (!u) return null;
    let restEq = this.cash, restN = 0;
    this.pos.forEach((P, j) => { if (j !== a) { restEq += P.units * prices[j]; restN += Math.abs(P.units * prices[j]); } });
    // restEq + u·p = mmr·(restN + |u|·p)
    const den = u - mmr * Math.abs(u);
    const p = (mmr * restN - restEq) / den;
    return p > 0 ? p : null;
  }

  mark(prices) { this.equityCurve.push(Math.max(0, this.equity(prices))); }

  stats() {
    const curve = this.equityCurve;
    let peak = -Infinity, mdd = 0;
    for (const v of curve) { peak = Math.max(peak, v); mdd = Math.max(mdd, peak > 0 ? (peak - v) / peak : 0); }
    const wins = this.roundTrips.filter((r) => r.ret > 0).length;
    return {
      ret: curve.length ? curve[curve.length - 1] / this.startCash - 1 : 0,
      mdd,
      trades: this.trades.length,
      winRate: this.roundTrips.length ? wins / this.roundTrips.length : null,
      closed: this.roundTrips.length,
      fees: this.fees,
      liquidated: this.liquidated,
    };
  }
}

// 可重現的亂數
export function rng(seed) {
  let s = seed >>> 0 || 1;
  const f = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e9) / 1e9; };
  f.get = () => s; f.set = (v) => { s = v >>> 0 || 1; }; // 存檔用
  return f;
}

// ================= AI 交易者 =================
// AI 跟玩家看到一模一樣的資訊：同樣的 K 線（含未收盤那根）、同樣的指標參數，
// 並且同時看「進場週期」（小）與「趨勢週期」（大）兩張圖。
// 每位 AI 擅長的指標不同（權重不同），也會像真人一樣犯錯：看錯指標、追高、恐慌殺低、凹單、猶豫。

const clamp = (v, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, v));
const ok = (v) => v != null && !Number.isNaN(v);

// 從一張圖（bars + 指標）讀出各指標的多空分數（-1 ~ 1）與白話說明
export function readChart(view, tfLabel) {
  const { bars, disp, ind } = view;
  const L = bars.length - 1;
  if (L < 30) return null;
  const c = bars[L].close;
  const cu = (a, b) => ok(a[L]) && ok(b[L]) && ok(a[L - 1]) && ok(b[L - 1]) && a[L - 1] <= b[L - 1] && a[L] > b[L];
  const cd = (a, b) => ok(a[L]) && ok(b[L]) && ok(a[L - 1]) && ok(b[L - 1]) && a[L - 1] >= b[L - 1] && a[L] < b[L];
  const R = {};
  const put = (k, s, up, dn) => { R[k] = { s: clamp(s), up: `【${tfLabel}】${up}`, dn: `【${tfLabel}】${dn}` }; };

  // 均線趨勢
  const ma = disp.ma;
  if (ma.length >= 2 && ma.every((m) => ok(m.v[L]))) {
    const v = ma.map((m) => m.v[L]);
    const names = ma.map((m) => `MA${m.n}`);
    let s = 0;
    if (v.every((x, j) => j === 0 || v[j - 1] > x)) s += 0.7;
    else if (v.every((x, j) => j === 0 || v[j - 1] < x)) s -= 0.7;
    s += c > v[1] ? 0.3 : -0.3;
    if (cu(ma[0].v, ma[1].v)) s += 0.8;
    if (cd(ma[0].v, ma[1].v)) s -= 0.8;
    put('trend', s, cu(ma[0].v, ma[1].v) ? `${names[0]} 黃金交叉 ${names[1]}` : `均線偏多（價格在 ${names[1]} 之上）`,
      cd(ma[0].v, ma[1].v) ? `${names[0]} 死亡交叉 ${names[1]}` : `均線偏空（價格在 ${names[1]} 之下）`);
  }
  // MACD
  const m = disp.macd;
  if (ok(m.hist[L]) && ok(m.hist[L - 1])) {
    let s = (m.hist[L] > 0 ? 0.5 : -0.5) + (m.hist[L] > m.hist[L - 1] ? 0.3 : -0.3);
    if (cu(m.dif, m.dea)) s = 1; if (cd(m.dif, m.dea)) s = -1;
    put('macd', s, cu(m.dif, m.dea) ? 'MACD 黃金交叉' : 'MACD 動能偏多', cd(m.dif, m.dea) ? 'MACD 死亡交叉' : 'MACD 動能偏空');
  }
  // RSI（逆勢：超買超賣；順勢：強弱）
  const r0 = disp.rsi[0]; const r = r0 && r0.v[L];
  if (ok(r)) {
    const hi = r0.n <= 9 ? 80 : 70, lo = r0.n <= 9 ? 20 : 30;
    put('rsiRev', r < lo ? 1 : r > hi ? -1 : r < 40 ? 0.3 : r > 60 ? -0.3 : 0, `RSI${r0.n}=${r.toFixed(0)} 超賣`, `RSI${r0.n}=${r.toFixed(0)} 超買`);
    put('rsiMom', (r - 50) / 30, `RSI${r0.n}=${r.toFixed(0)} 多方強勢`, `RSI${r0.n}=${r.toFixed(0)} 空方強勢`);
  }
  // KD
  const { K, D } = disp.kd;
  if (ok(K[L]) && ok(D[L])) {
    let s = K[L] > D[L] ? 0.2 : -0.2;
    if (cu(K, D)) s = K[L] < 30 ? 1 : 0.5;
    if (cd(K, D)) s = K[L] > 70 ? -1 : -0.5;
    put('kd', s, cu(K, D) ? `${disp.p.kdName} 低檔黃金交叉（K=${K[L].toFixed(0)}）` : `K 值在 D 值之上`, cd(K, D) ? `${disp.p.kdName} 高檔死亡交叉（K=${K[L].toFixed(0)}）` : `K 值在 D 值之下`);
  }
  // 布林（逆勢）
  const b = disp.boll;
  if (ok(b.upper[L])) {
    const half = (b.upper[L] - b.mid[L]) || 1;
    put('bollRev', c < b.lower[L] ? 1 : c > b.upper[L] ? -1 : clamp(((b.mid[L] - c) / half) * 0.5), '跌出布林下軌，有反彈機會', '衝出布林上軌，可能過熱');
  }
  // 突破
  const dn = ind.don20;
  if (ok(dn.upper[L - 1])) put('breakout', c > dn.upper[L - 1] ? 1 : c < dn.lower[L - 1] ? -1 : 0, '突破 20 根新高', '跌破 20 根新低');
  // 成交量
  if (ok(ind.volMa20[L]) && bars[L].volume > ind.volMa20[L] * 2) put('vol', bars[L].close >= bars[L].open ? 0.6 : -0.6, '爆量收紅', '爆量收黑');
  // 最近走勢（給追高、恐慌用）
  const back = Math.max(0, L - 3);
  let vol = 0; for (let i = Math.max(1, L - 30); i <= L; i++) vol += Math.abs(bars[i].close / bars[i - 1].close - 1);
  vol /= Math.min(30, L) || 1;
  R._move = (c / bars[back].close - 1) / (vol * 3 || 1); // 最近 3 根的漲跌幅，以平常波動為單位
  return R;
}

// 用法：think(def, ctx) → { target, say, mistake } 或 null
// ctx: { entry, trend（readChart 的結果）, pos（目前部位，相對這檔的配置 -1~1）, unreal（未實現報酬）,
//        rand, errMul, allowShort, since（距上次交易步數）, tfEntry, tfTrend }
function think(def, ctx) {
  const { entry, trend, pos, unreal, rand, errMul, since } = ctx;
  if (!entry) return null;
  const err = def.err * errMul;
  const w = def.weights;
  const tw = trend ? def.trendW : 0;
  const parts = [];
  for (const [k, wt] of Object.entries(w)) {
    if (entry[k]) parts.push({ k, src: entry[k], v: wt * entry[k].s * (1 - tw) });
    if (trend && trend[k]) parts.push({ k, src: trend[k], v: wt * trend[k].s * tw });
  }
  const total = Object.values(w).reduce((a, b) => a + b, 0) || 1;
  let mistake = null;

  // 失誤 1：看錯指標（把最重要的訊號看反了）
  if (parts.length && rand() < err * 0.6) {
    const top = parts.reduce((a, b) => (Math.abs(b.v) > Math.abs(a.v) ? b : a));
    if (Math.abs(top.v) > 0.3) { top.v = -top.v; top.flipped = true; mistake = '看錯指標'; }
  }
  let score = parts.reduce((s, p) => s + p.v, 0) / total;
  score += (rand() - 0.5) * err * 0.8; // 判斷總有點雜訊
  const why = (dir) => parts
    .filter((p) => Math.sign(p.v) === dir && Math.abs(p.v) > 0.05)
    .sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 2)
    .map((p) => ((p.v > 0) !== !!p.flipped ? p.src.up : p.src.dn)).join('、');
  const size = (s) => clamp(Math.round((def.size * (0.6 + Math.abs(s))) * 4) / 4, 0.25, def.size);
  const canShort = ctx.allowShort && def.short;
  const mv = entry._move || 0;

  // 失誤 2：恐慌殺低／恐慌回補
  if (pos > 0 && mv < -2.2 && rand() < err * 1.5) return { target: 0, say: '跌好兇……先跑再說！', mistake: '恐慌殺低' };
  if (pos < 0 && mv > 2.2 && rand() < err * 1.5) return { target: 0, say: '噴這麼兇，空單先逃！', mistake: '恐慌回補' };
  // 失誤 3：追高／追空
  if (pos <= 0 && mv > 2.2 && rand() < err * def.fomo) return { target: def.size * 0.5, say: '漲成這樣，不追會後悔！', mistake: '追高' };

  // 停損與停利（紀律）；失誤 4：凹單
  if (pos !== 0 && unreal < -def.stop) {
    if (rand() < err * 1.2) { if (!ctx.held) { ctx.markHeld(); return { target: pos, say: '應該會彈回來吧……再等等。', mistake: '凹單', noTrade: true }; } }
    else return { target: 0, say: `虧損 ${(unreal * 100).toFixed(1)}%，照紀律停損。` };
  }
  if (pos !== 0 && unreal > def.take && rand() < 0.5) return { target: pos * 0.5, say: `賺 ${(unreal * 100).toFixed(1)}%，先獲利了結一半。` };
  if (since < def.cooldown) return null;

  const th = def.enter;
  if (pos <= 0 && score > th) {
    if (rand() < err * 0.5) return null; // 猶豫
    const t = size(score);
    return { target: t, say: `${why(1) || '整體偏多'} → 做多 ${Math.round(t * 100)}%`, mistake };
  }
  if (pos >= 0 && score < -th) {
    if (rand() < err * 0.5) return null;
    if (pos > 0) return { target: 0, say: `${why(-1) || '整體轉弱'} → 出場`, mistake };
    if (canShort) { const t = size(score); return { target: -t, say: `${why(-1) || '整體偏空'} → 放空 ${Math.round(t * 100)}%`, mistake }; }
    return null;
  }
  if (pos > 0 && score < -def.exit) return { target: 0, say: `${why(-1) || '多方轉弱'} → 先出場`, mistake };
  if (pos < 0 && score > def.exit) return { target: 0, say: `${why(1) || '空方轉弱'} → 空單回補`, mistake };
  if (pos > 0 && pos < def.size && score > th + 0.25) { const t = Math.min(def.size, pos + 0.25); return { target: t, say: `${why(1)}，訊號更強了 → 加碼到 ${Math.round(t * 100)}%`, mistake }; }
  return null;
}

const PERSONA_DEFAULT = { size: 1, enter: 0.32, exit: 0.12, stop: 0.08, take: 0.15, cooldown: 2, trendW: 0.35, fomo: 1, short: false, smart: true };
const persona = (o) => { const d = { ...PERSONA_DEFAULT, ...o }; d.decide = (ctx) => think(d, ctx); return d; };

export const AI_TRADERS = [
  persona({
    id: 'ma', maxLev: 2, name: '均線阿伯', avatar: '👴', color: '#f5a623', level: '入門',
    style: '順勢派：大週期看趨勢、小週期等均線交叉進場', indicator: '最信均線', habit: '容易追高',
    intro: '「我做了三十年，均線往上就是王道！」',
    weights: { trend: 3, macd: 1, breakout: 0.5 }, trendW: 0.45, err: 0.14, fomo: 1.8, stop: 0.1,
  }),
  persona({
    id: 'rsi', maxLev: 1, name: 'RSI 小姐', avatar: '👩‍🔬', color: '#e056fd', level: '入門',
    style: '逆勢派：超賣撿便宜、超買先跑', indicator: '最信 RSI', habit: '容易太早接刀',
    intro: '「別人恐懼我貪婪，超賣就是打折季！」',
    weights: { rsiRev: 3, kd: 1, bollRev: 1 }, trendW: 0.2, err: 0.16, fomo: 0.4, stop: 0.07, take: 0.1,
  }),
  persona({
    id: 'macd', maxLev: 3, name: 'MACD 博士', avatar: '🧙‍♂️', color: '#4dabf7', level: '中階',
    style: '動能派：多空都做，看 MACD 動能翻轉', indicator: '最信 MACD', habit: '偶爾看錯方向',
    intro: '「動能就是一切。上漲做多、下跌放空！」',
    weights: { macd: 3, trend: 1, rsiMom: 0.6 }, trendW: 0.35, err: 0.12, short: true,
  }),
  persona({
    id: 'boll', maxLev: 1, name: '布林忍者', avatar: '🥷', color: '#20c997', level: '中階',
    style: '區間派：碰下軌買、碰上軌賣', indicator: '最信布林通道', habit: '趨勢盤容易逆勢被巴',
    intro: '「價格像橡皮筋，拉太遠總會彈回來。」',
    weights: { bollRev: 3, rsiRev: 1, kd: 0.5 }, trendW: 0.2, err: 0.14, fomo: 0.3, take: 0.08,
  }),
  persona({
    id: 'turtle', maxLev: 3, name: '海龜大師', avatar: '🐢', color: '#51cf66', level: '高階',
    style: '突破派：創新高追進、創新低放空，嚴格停損', indicator: '最信突破與趨勢', habit: '假突破時會被洗',
    intro: '「截斷虧損，讓利潤奔跑。」',
    weights: { breakout: 3, trend: 1.5, vol: 0.5 }, trendW: 0.45, err: 0.09, short: true, stop: 0.06, take: 0.3, cooldown: 3,
  }),
  persona({
    id: 'kd', maxLev: 5, name: 'KD 阿姨', avatar: '👩‍🦳', color: '#ff8787', level: '入門',
    style: '短線派：KD 低檔金叉買、高檔死叉賣', indicator: '最信 KD', habit: '容易恐慌殺低',
    intro: '「菜市場聽來的，KD 金叉就要買！」',
    weights: { kd: 3, rsiRev: 1, macd: 0.5 }, trendW: 0.2, err: 0.2, fomo: 1.2, cooldown: 1,
  }),
  persona({
    id: 'quant', maxLev: 3, name: '量化機器人 Q', avatar: '🤖', color: '#a29bfe', level: '魔王',
    style: '綜合派：所有指標加權、兩個週期一起看', indicator: '全部指標', habit: '很少犯錯',
    intro: '「嗶嗶。同步分析大小週期、六種指標中……」',
    weights: { trend: 1.5, macd: 1.5, rsiMom: 0.7, rsiRev: 0.6, kd: 0.7, bollRev: 0.4, breakout: 1, vol: 0.4 }, trendW: 0.4, err: 0.05, short: true, enter: 0.28,
  }),
  {
    id: 'hold', maxLev: 1, name: '存股阿嬤', avatar: '👵', color: '#ffd43b', level: '對照組',
    style: '第一天買進，抱到最後（用來比較「什麼都不做」的結果）', indicator: '不看指標', habit: '不會犯錯也不會停損',
    intro: '「看什麼線？買好股票放著就對了啦！」',
    decide({ first, pos }) {
      if (first && pos === 0) return { target: 1, say: '買好買滿，放著不動～' };
      return null;
    },
  },
  {
    id: 'monkey', maxLev: 10, name: '射飛鏢猴子', avatar: '🐒', color: '#ff922b', level: '對照組',
    style: '完全隨機亂買亂賣（用來比較「純靠運氣」的結果）', indicator: '香蕉', habit: '全部都是亂猜',
    intro: '「吱吱！（我是用來證明你比猴子強的）」',
    decide({ rand, pos }) {
      if (rand() > 0.1) return null;
      const opts = [1, 0, -1, 0.5].filter((x) => Math.abs(x - pos) > 0.2);
      const t = opts[Math.floor(rand() * opts.length)];
      return { target: t, say: t > 0 ? '吱吱！買！🍌' : t < 0 ? '吱吱吱！放空！🙈' : '吱……賣掉吃香蕉 🍌' };
    },
  },
];

export const AI_LEVELS = { easy: { label: '新手', sub: '常犯錯', mul: 2 }, normal: { label: '一般', sub: '偶爾犯錯', mul: 1 }, hard: { label: '高手', sub: '很少犯錯', mul: 0.35 } };
