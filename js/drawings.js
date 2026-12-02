// 畫線工具（參考 TradingView）：用 Lightweight Charts 的 series primitive 直接畫在 K 線圖上，
// 縮放、平移時會自動跟著重畫。所有畫線都存成「時間＋價格」，換週期也會留在同樣的位置。

export const TOOLS = {
  trend: { name: '趨勢線', icon: '📐', pts: 2, tip: ['點起點', '點第二個點（線會往右延伸）'] },
  seg: { name: '線段', icon: '╱', pts: 2, tip: ['點起點', '點終點'] },
  xline: { name: '延長線', icon: '⟷', pts: 2, tip: ['點第一個點', '點第二個點（線會往兩邊延伸）'] },
  hline: { name: '水平線', icon: '➖', pts: 1, tip: ['點一下放水平線'] },
  hray: { name: '水平射線', icon: '⟶', pts: 1, tip: ['點起點（往右延伸的水平線）'] },
  vline: { name: '垂直線', icon: '┃', pts: 1, tip: ['點一下標記時間'] },
  channel: { name: '平行通道', icon: '▱', pts: 3, tip: ['點通道起點', '點通道終點', '點一下決定通道寬度'] },
  rect: { name: '矩形區域', icon: '▭', pts: 2, tip: ['點一個角', '點對角（適合標供需區、支撐壓力區）'] },
  fib: { name: '斐波那契', icon: '🌀', pts: 2, tip: ['點起點（例如波段低點）', '點終點（例如波段高點）'] },
  range: { name: '價格測量', icon: '📏', pts: 2, tip: ['點起點', '點終點（顯示漲跌幅與 K 棒數）'] },
  long: { name: '多單部位', icon: '🟩', pts: 1, tip: ['點進場價，自動放好目標與停損，之後可以拖動調整'] },
  short: { name: '空單部位', icon: '🟥', pts: 1, tip: ['點進場價，自動放好目標與停損，之後可以拖動調整'] },
};
export const TOOL_GROUPS = [
  ['線條', ['trend', 'seg', 'xline', 'hline', 'hray', 'vline']],
  ['通道／區域', ['channel', 'rect']],
  ['斐波那契／測量', ['fib', 'range']],
  ['部位（盈虧比）', ['long', 'short']],
];
const COLOR = { trend: '#4dabf7', seg: '#4dabf7', xline: '#74c0fc', hline: '#ffd43b', hray: '#ffd43b', vline: '#adb5bd', channel: '#b197fc', rect: '#ff922b', range: '#4dabf7' };
const FIB = [[0, '#868e96'], [0.236, '#ff6b6b'], [0.382, '#ffa94d'], [0.5, '#ffd43b'], [0.618, '#51cf66'], [0.786, '#4dabf7'], [1, '#868e96']];
const GREEN = '#26a69a', RED = '#ef5350';
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

// 點到線段的距離
function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1; const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function inPoly(px, py, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi) c = !c;
  }
  return c;
}
// 把 (x1,y1)→(x2,y2) 這條線延伸到畫面邊緣：right＝往 p2 方向延伸，left＝往 p1 方向延伸
function extend(x1, y1, x2, y2, W, H, left, right) {
  const dx = x2 - x1, dy = y2 - y1; const L = Math.max(W, H) * 4 / (Math.hypot(dx, dy) || 1);
  return [left ? x1 - dx * L : x1, left ? y1 - dy * L : y1, right ? x2 + dx * L : x2, right ? y2 + dy * L : y2];
}

export class DrawLayer {
  constructor(gc) {
    this.gc = gc; this.list = []; this.sel = -1; this.preview = null; this.axis = [];
    this.info = null; // () => ({ notional, money(v) })：部位工具試算金額用
    this._pv = [{ zOrder: () => 'top', renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(({ context, mediaSize }) => this.render(context, mediaSize)) }) }];
    gc.s.candle.attachPrimitive(this);
  }
  attached(p) { this.req = p.requestUpdate; }
  detached() { this.req = null; }
  updateAllViews() {}
  paneViews() { return this._pv; }
  priceAxisViews() { return this.axis; }
  update() { this.req && this.req(); }
  set(list, sel = -1) { this.list = list || []; this.sel = sel; this.buildAxis(); this.update(); }
  setPreview(d) { this.preview = d; this.update(); }

  // ---------- 座標 ----------
  X(t) { return this.gc.chart.timeScale().logicalToCoordinate(this.gc.lgOf(t)); }
  Y(p) { return this.gc.s.candle.priceToCoordinate(p); }
  size() { return { W: this.gc.chart.timeScale().width(), H: this.gc.chart.paneSize(0).height }; }

  // 右側價格軸上的標籤：水平線一直顯示，選取中的線顯示它的關鍵價格
  buildAxis() {
    const out = [];
    const add = (price, color) => out.push({ coordinate: () => this.Y(price) ?? -999, text: () => this.gc.fmt(price), textColor: () => '#fff', backColor: () => color, visible: () => true, tickVisible: () => true });
    this.list.forEach((d, i) => {
      if (d.type === 'hline' || d.type === 'hray') add(d.p1.price, COLOR[d.type] === '#ffd43b' ? '#c49b00' : COLOR[d.type]);
      if (i !== this.sel) return;
      if (d.type === 'long' || d.type === 'short') { add(d.p1.price, '#5c677d'); add(d.tp, GREEN); add(d.p2.price, RED); }
      else if (d.p2 && d.type !== 'vline') { add(d.p1.price, '#5c677d'); add(d.p2.price, '#5c677d'); }
    });
    this.axis = out;
  }

  // 部位工具：預設目標＝2R、停損＝1.5 倍平均振幅，寬度 20 根
  makePosition(type, pt) {
    const gc = this.gc; const b = gc.bars; const i = Math.min(b.length - 1, Math.max(0, Math.round(gc.lgOf(pt.t))));
    let rng = 0, n = 0; for (let k = Math.max(0, i - 13); k <= i; k++) { rng += b[k].high - b[k].low; n++; }
    const X = Math.max((rng / (n || 1)) * 1.5, pt.price * 0.003);
    const s = type === 'long' ? 1 : -1;
    return { type, p1: { t: pt.t, price: pt.price }, p2: { t: gc.timeOfLg(Math.round(gc.lgOf(pt.t)) + 20), price: pt.price - s * X }, tp: pt.price + s * 2 * X };
  }
  // 部位走到哪：先碰到目標或停損
  posStatus(d) {
    const gc = this.gc; const b = gc.bars; const long = d.type === 'long';
    const i0 = Math.floor(gc.lgOf(d.p1.t)) + 1, i1 = Math.min(b.length - 1, Math.floor(gc.lgOf(d.p2.t)));
    for (let i = Math.max(0, i0); i <= i1; i++) {
      const c = b[i];
      if (long ? c.low <= d.p2.price : c.high >= d.p2.price) return 'stop';
      if (long ? c.high >= d.tp : c.low <= d.tp) return 'target';
    }
    return i1 >= i0 ? 'open' : 'wait';
  }

  // 一條畫線 → 要畫的東西（線、填色、文字、把手），畫圖和點擊判定都用這個
  shape(d, W, H) {
    const gc = this.gc; const fmt = gc.fmt;
    const P = (q) => [this.X(q.t), this.Y(q.price)];
    const lines = [], fills = [], texts = [], handles = {};
    const col = COLOR[d.type] || '#4dabf7';
    const ln = (x1, y1, x2, y2, color = col, w = 2, dash = null, hit = true) => lines.push({ x1, y1, x2, y2, color, w, dash, hit });
    const ok = (...v) => v.every((x) => x != null && Number.isFinite(x));
    switch (d.type) {
      case 'hline': { const y = this.Y(d.p1.price); if (!ok(y)) break; ln(0, y, W, y); break; }
      case 'hray': { const [x, y] = P(d.p1); if (!ok(x, y)) break; ln(x, y, W, y); handles.p1 = [x, y]; break; }
      case 'vline': { const x = this.X(d.p1.t); if (!ok(x)) break; ln(x, 0, x, H); break; }
      case 'seg': case 'trend': case 'xline': {
        const [x1, y1] = P(d.p1), [x2, y2] = P(d.p2); if (!ok(x1, y1, x2, y2)) break;
        const e = d.type === 'seg' ? [x1, y1, x2, y2] : extend(x1, y1, x2, y2, W, H, d.type === 'xline', true);
        ln(...e); handles.p1 = [x1, y1]; handles.p2 = [x2, y2];
        break;
      }
      case 'channel': {
        const [x1, y1] = P(d.p1), [x2, y2] = P(d.p2); if (!ok(x1, y1, x2, y2)) break;
        const l1 = gc.lgOf(d.p1.t), l2 = gc.lgOf(d.p2.t), l3 = gc.lgOf(d.p3.t);
        const slope = l2 === l1 ? 0 : (d.p2.price - d.p1.price) / (l2 - l1);
        const off = d.p3.price - (d.p1.price + slope * (l3 - l1));
        const u1 = this.Y(d.p1.price + off), u2 = this.Y(d.p2.price + off), m1 = this.Y(d.p1.price + off / 2), m2 = this.Y(d.p2.price + off / 2);
        if (!ok(u1, u2)) break;
        fills.push({ pts: [[x1, y1], [x2, y2], [x2, u2], [x1, u1]], color: rgba(col, 0.13), hit: true });
        ln(x1, y1, x2, y2); ln(x1, u1, x2, u2); ln(x1, m1, x2, m2, rgba(col, 0.7), 1, [4, 4], false);
        handles.p1 = [x1, y1]; handles.p2 = [x2, y2]; handles.p3 = [(x1 + x2) / 2, (u1 + u2) / 2];
        break;
      }
      case 'rect': {
        const [x1, y1] = P(d.p1), [x2, y2] = P(d.p2); if (!ok(x1, y1, x2, y2)) break;
        fills.push({ pts: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], color: rgba(col, 0.16), hit: true });
        ln(x1, y1, x2, y1, col, 1); ln(x2, y1, x2, y2, col, 1); ln(x2, y2, x1, y2, col, 1); ln(x1, y2, x1, y1, col, 1);
        handles.p1 = [x1, y1]; handles.p2 = [x2, y2]; handles.c = [x1, y2]; handles.d = [x2, y1];
        break;
      }
      case 'fib': {
        const [x1, y1] = P(d.p1), [x2, y2] = P(d.p2); if (!ok(x1, y1, x2, y2)) break;
        const xl = Math.min(x1, x2);
        let prev = null;
        for (const [r, c] of FIB) {
          const price = d.p2.price + (d.p1.price - d.p2.price) * r; const y = this.Y(price); if (!ok(y)) continue;
          if (prev) fills.push({ pts: [[xl, prev.y], [W, prev.y], [W, y], [xl, y]], color: rgba(c, 0.07), hit: false });
          ln(xl, y, W, y, c, r === 0 || r === 1 ? 2 : 1, r === 0 || r === 1 ? null : [5, 4]);
          texts.push({ x: xl + 4, y: y - 8, text: `${r}（${fmt(price)}）`, color: c, align: 'left' });
          prev = { y };
        }
        ln(x1, y1, x2, y2, 'rgba(200,200,220,.5)', 1, [3, 3], false);
        handles.p1 = [x1, y1]; handles.p2 = [x2, y2];
        break;
      }
      case 'range': {
        const [x1, y1] = P(d.p1), [x2, y2] = P(d.p2); if (!ok(x1, y1, x2, y2)) break;
        const up = d.p2.price >= d.p1.price; const c = up ? '#4dabf7' : '#ff6b6b';
        fills.push({ pts: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]], color: rgba(c, 0.18), hit: true });
        const xm = (x1 + x2) / 2, ym = (y1 + y2) / 2;
        ln(xm, y1, xm, y2, c, 1.5); ln(x1, ym, x2, ym, c, 1.5);
        // 箭頭
        const ah = up ? 7 : -7; ln(xm, y2, xm - 5, y2 + ah, c, 1.5, null, false); ln(xm, y2, xm + 5, y2 + ah, c, 1.5, null, false);
        const diff = d.p2.price - d.p1.price; const pct = (diff / d.p1.price) * 100;
        const bars = Math.round(gc.lgOf(d.p2.t) - gc.lgOf(d.p1.t));
        texts.push({ x: xm, y: up ? Math.min(y1, y2) - 22 : Math.max(y1, y2) + 22, text: `${diff >= 0 ? '+' : ''}${fmt(diff)}（${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%）\n${Math.abs(bars)} 根 K 棒`, bg: c, color: '#fff', align: 'center' });
        handles.p1 = [x1, y1]; handles.p2 = [x2, y2];
        break;
      }
      case 'long': case 'short': {
        const x1 = this.X(d.p1.t), x2 = this.X(d.p2.t); const yE = this.Y(d.p1.price), yS = this.Y(d.p2.price), yT = this.Y(d.tp);
        if (!ok(x1, x2, yE, yS, yT)) break;
        fills.push({ pts: [[x1, yE], [x2, yE], [x2, yT], [x1, yT]], color: rgba(GREEN, 0.25), hit: true });
        fills.push({ pts: [[x1, yE], [x2, yE], [x2, yS], [x1, yS]], color: rgba(RED, 0.25), hit: true });
        ln(x1, yE, x2, yE, '#c3c9d9', 1.5); ln(x1, yT, x2, yT, GREEN, 1, null, false); ln(x1, yS, x2, yS, RED, 1, null, false);
        const s = d.type === 'long' ? 1 : -1; const E = d.p1.price;
        const reward = s * (d.tp - E), risk = s * (E - d.p2.price);
        const rr = reward > 0 && risk > 0 ? (reward / risk).toFixed(2) : '—';
        const inf = this.info ? this.info() : null; const units = inf ? inf.notional / E : 0;
        const amt = (v) => (inf ? `　≈ ${v >= 0 ? '+' : '-'}${inf.money(Math.abs(v * units))}` : '');
        const xm = (x1 + x2) / 2;
        // 區域太窄時，標籤往外推，避免和中間的標籤疊在一起
        const yTl = s > 0 ? Math.min(yT - 13, yE - 30) : Math.max(yT + 13, yE + 30);
        const ySl = s > 0 ? Math.max(yS + 13, yE + 30) : Math.min(yS - 13, yE - 30);
        texts.push({ x: xm, y: yTl, text: `目標 ${fmt(d.tp)}（${reward >= 0 ? '+' : ''}${((reward / E) * 100).toFixed(2)}%）${amt(reward)}`, bg: GREEN, color: '#fff', align: 'center' });
        texts.push({ x: xm, y: ySl, text: `停損 ${fmt(d.p2.price)}（-${((risk / E) * 100).toFixed(2)}%）${amt(-risk)}`, bg: RED, color: '#fff', align: 'center' });
        const st = this.posStatus(d);
        const stTxt = { stop: '　❌ 已觸停損', target: '　✅ 已達目標', open: '　⏳ 進行中', wait: '' }[st];
        texts.push({ x: xm, y: yE, text: `${d.type === 'long' ? '多單' : '空單'} 進場 ${fmt(E)}　盈虧比 ${rr}${stTxt}`, bg: st === 'stop' ? '#8a2c2c' : st === 'target' ? '#1b6e66' : '#3d4766', color: '#fff', align: 'center' });
        handles.p1 = [x1, yE]; handles.tp = [x1, yT]; handles.sl = [x1, yS]; handles.r = [x2, yE];
        break;
      }
    }
    return { lines, fills, texts, handles };
  }

  // ---------- 畫圖 ----------
  render(ctx, { width: W0, height: H0 }) {
    const { W, H } = this.size(); const w = W || W0, h = H || H0;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    const order = this.list.map((d, i) => i).filter((i) => i !== this.sel);
    if (this.sel >= 0 && this.list[this.sel]) order.push(this.sel);
    for (const i of order) this.paint(ctx, this.list[i], w, h, i === this.sel, false);
    if (this.preview) this.paint(ctx, this.preview, w, h, false, true);
    ctx.restore();
  }
  paint(ctx, d, W, H, selected, preview) {
    const sh = this.shape(d, W, H);
    ctx.globalAlpha = preview ? 0.7 : 1;
    for (const f of sh.fills) { ctx.fillStyle = f.color; ctx.beginPath(); f.pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); }
    for (const l of sh.lines) {
      ctx.strokeStyle = l.color; ctx.lineWidth = l.w + (selected && l.hit ? 1 : 0);
      ctx.setLineDash(d.locked && l.hit ? [6, 4] : preview ? [6, 4] : l.dash || []);
      if (selected && l.hit) { ctx.shadowColor = 'rgba(255,255,255,.55)'; ctx.shadowBlur = 6; }
      ctx.beginPath(); ctx.moveTo(l.x1, l.y1); ctx.lineTo(l.x2, l.y2); ctx.stroke();
      ctx.shadowBlur = 0;
    }
    ctx.setLineDash([]);
    ctx.font = '600 11px "Noto Sans TC", sans-serif'; ctx.textBaseline = 'middle';
    for (const t of sh.texts) {
      const rows = t.text.split('\n'); const tw = Math.max(...rows.map((r) => ctx.measureText(r).width)) + (t.bg ? 12 : 0); const th = rows.length * 14 + (t.bg ? 6 : 0);
      let x = t.align === 'center' ? t.x - tw / 2 : t.align === 'right' ? t.x - tw : t.x;
      x = Math.max(2, Math.min(W - tw - 2, x));
      const y = t.y - th / 2;
      if (t.bg) { ctx.fillStyle = t.bg; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, tw, th, 4); else ctx.rect(x, y, tw, th); ctx.fill(); }
      ctx.fillStyle = t.color || '#fff'; ctx.textAlign = 'left';
      rows.forEach((r, k) => ctx.fillText(r, x + (t.bg ? 6 : 0), y + (t.bg ? 3 : 0) + 7 + k * 14));
    }
    if (d.locked && !preview) {
      const hp = Object.values(sh.handles)[0] || (sh.lines[0] && [Math.min(W - 20, Math.max(4, (sh.lines[0].x1 + sh.lines[0].x2) / 2)), sh.lines[0].y1]);
      if (hp) { ctx.font = '12px sans-serif'; ctx.fillText('🔒', Math.max(2, Math.min(W - 16, hp[0] + 6)), hp[1] - 10); }
    }
    if (selected && !d.locked) {
      const r = this.gc.touch ? 7 : 5;
      for (const [x, y] of Object.values(sh.handles)) {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#7c5cff'; ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------- 點擊判定 ----------
  distTo(d, x, y) {
    const { W, H } = this.size(); const sh = this.shape(d, W, H);
    let best = Infinity;
    for (const l of sh.lines) if (l.hit) best = Math.min(best, segDist(x, y, l.x1, l.y1, l.x2, l.y2));
    for (const f of sh.fills) if (f.hit && inPoly(x, y, f.pts)) best = Math.min(best, 4);
    return best;
  }
  hitDrawing(list, x, y) {
    let best = -1, bd = 14;
    list.forEach((d, i) => { const dist = this.distTo(d, x, y); if (dist < bd || (dist === bd && i === this.sel)) { bd = dist; best = i; } });
    return best;
  }
  // 選取中的線：先找把手（兩端點等），再找線身
  hitHandle(list, x, y, idx) {
    const d = list[idx]; if (!d || d.locked) return null;
    const { W, H } = this.size(); const sh = this.shape(d, W, H);
    let part = null, bd = this.gc.touch ? 26 : 16;
    for (const [k, [hx, hy]] of Object.entries(sh.handles)) { const dist = Math.hypot(hx - x, hy - y); if (dist < bd) { bd = dist; part = k; } }
    if (part) return { idx, part };
    return this.distTo(d, x, y) < 16 ? { idx, part: 'body' } : null;
  }

  // 拖曳：body＝整個移動；其他＝只動那個把手
  applyDrag(o, part, s, c, pt) {
    const gc = this.gc; const d = JSON.parse(JSON.stringify(o));
    const shift = (q, di, dp) => ({ t: gc.timeOfLg(Math.round(gc.lgOf(q.t)) + di), price: q.price + dp });
    if (part === 'body') {
      const di = c.lg - s.lg, dp = c.price - s.price;
      if (d.type === 'hline') d.p1.price = o.p1.price + dp;
      else if (d.type === 'vline') d.p1 = shift(o.p1, di, 0);
      else {
        d.p1 = shift(o.p1, di, dp); if (o.p2) d.p2 = shift(o.p2, di, dp); if (o.p3) d.p3 = shift(o.p3, di, dp);
        if (o.tp != null) d.tp = o.tp + dp;
      }
      return d;
    }
    const P = { t: pt.t, price: pt.price };
    const pos = d.type === 'long' || d.type === 'short';
    switch (part) {
      case 'p1':
        d.p1 = P;
        if (pos) d.p2.t = gc.timeOfLg(Math.round(gc.lgOf(o.p2.t) + (gc.lgOf(P.t) - gc.lgOf(o.p1.t))));
        break;
      case 'p2': case 'p3': d[part] = P; break;
      case 'c': d.p1.t = P.t; d.p2.price = P.price; break;
      case 'd': d.p2.t = P.t; d.p1.price = P.price; break;
      case 'tp': d.tp = P.price; break;
      case 'sl': d.p2.price = P.price; break;
      case 'r': if (gc.lgOf(P.t) > gc.lgOf(d.p1.t)) d.p2.t = P.t; break;
    }
    return d;
  }
}
