// K 線圖封裝（TradingView Lightweight Charts v5）
import { DrawLayer } from './drawings.js';
const L = window.LightweightCharts;

const C = {
  bg: '#0d1431', grid: 'rgba(124,138,200,0.08)', text: '#9aa5d6', border: '#2c3a75',
  boll: '#a29bfe', bollMid: '#ffa94d', don: '#20c997',
  dif: '#ffd43b', dea: '#4dabf7', k: '#ffd43b', d: '#4dabf7', j: '#e056fd',
  vwap: '#fab005', sar: '#e599f7', obv: '#74c0fc', obvMa: '#ffd43b', atr: '#ff922b', cci: '#63e6be', wr: '#f783ac', pdi: '#51cf66', mdi: '#ff6b6b', adx: '#ffd43b',
};

export function priceFmt(v) {
  if (v == null || !Number.isFinite(v)) return '-';
  const a = Math.abs(v);
  if (a > 0 && a < 0.01) return v.toPrecision(4);
  const d = a >= 10 ? 2 : a >= 1 ? 3 : 5;
  return v.toLocaleString('en-US', { minimumFractionDigits: d > 2 ? 2 : d, maximumFractionDigits: d });
}

export function volFmt(v) {
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (v / 1e6).toFixed(2) + 'M';
  return a >= 100 ? Math.round(v).toLocaleString('en-US') : v.toFixed(2);
}

const pad = (n) => String(n).padStart(2, '0');
// t 為已換算時區的秒數，所以用 UTC 方法讀
export function fmtLocal(t, withTime) {
  const d = new Date(t * 1000);
  const s = `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}`;
  return withTime ? `${s} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : s;
}

const PF = { type: 'custom', minMove: 1e-10, formatter: priceFmt };
const NF = { type: 'custom', minMove: 0.01, formatter: (v) => v.toFixed(2) };

export class GameChart {
  // opts: up, down, intraday, minimal, offset(t)=>秒, blind, blindStart(UTC 秒), params（指標參數）
  constructor(el, opts) {
    const { up, down, intraday = false, minimal = false, offset = () => 0, blind = false, blindStart = 0, params } = opts;
    Object.assign(this, { el, up, down, intraday, minimal, offset, blind, blindStart, params });
    this.idxOf = new Map(); // 顯示時間 → index
    this.ac = new AbortController(); // 移除圖表時一併移除事件監聽
    const label = (t) => {
      if (this.blind) {
        const i = this.idxOf.get(t); if (i == null) return '';
        const real = this.bars[i].time; const day = Math.floor((real - this.blindStart) / 86400);
        const d = new Date(t * 1000);
        return `${day >= 0 ? `第 ${day + 1} 天` : `開賽前 ${-day} 天`}${this.intraday ? ` ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : ''}`;
      }
      return fmtLocal(t, this.intraday);
    };
    this.chart = L.createChart(el, {
      autoSize: true,
      layout: { background: { type: 'solid', color: C.bg }, textColor: C.text, fontFamily: "'Noto Sans TC', sans-serif", attributionLogo: false, panes: { separatorColor: C.border, separatorHoverColor: 'rgba(124,92,255,.3)', enableResize: false } },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
      rightPriceScale: { borderColor: C.border },
      timeScale: {
        borderColor: C.border, rightOffset: 6, barSpacing: 8, timeVisible: intraday,
        tickMarkFormatter: (t) => {
          if (!this.blind) return null;
          const i = this.idxOf.get(t); if (i == null) return '';
          const day = Math.floor((this.bars[i].time - this.blindStart) / 86400);
          return day >= 0 ? `D${day + 1}` : `-${-day}`;
        },
      },
      localization: { timeFormatter: label },
      crosshair: { mode: L.CrosshairMode.Normal },
      handleScale: { axisPressedMouseMove: true },
    });

    const ch = this.chart;
    this.s = {}; this.get = {};
    const add = (key, series, get) => { this.s[key] = series; this.get[key] = get; };
    const line = (color, w = 1.5, pane = 0, extra = {}) => ch.addSeries(L.LineSeries, { priceFormat: pane === 0 ? PF : NF, color, lineWidth: w, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...extra }, pane);
    const val = (pick) => (i, t) => { const v = pick()[i]; return v == null ? { time: t } : { time: t, value: v }; };
    const P = params;

    add('candle', ch.addSeries(L.CandlestickSeries, { priceFormat: PF, upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down }),
      (i, t) => { const c = this.bars[i]; return { time: t, open: c.open, high: c.high, low: c.low, close: c.close }; });
    P.ma.forEach((n, j) => add(`ma${j}`, line(this.maColor(j)), val(() => this.disp.ma[j].v)));
    add('bu', line(C.boll, 1), val(() => this.disp.boll.upper));
    add('bm', line(C.bollMid, 1, 0, { lineStyle: 2 }), val(() => this.disp.boll.mid));
    add('bl', line(C.boll, 1), val(() => this.disp.boll.lower));
    P.ema.forEach((n, j) => add(`ema${j}`, line(['#38d9a9', '#f783ac', '#74c0fc', '#ffa94d'][j % 4], 1.5, 0, { lineStyle: 0 }), val(() => this.disp.ema[j].v)));
    add('vwap', line(C.vwap, 2), val(() => this.disp.vwap));
    add('sar', ch.addSeries(L.LineSeries, { priceFormat: PF, color: C.sar, lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 1.6, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, 0), val(() => this.disp.sar));
    add('du', line(C.don, 1, 0, { lineStyle: 1 }), val(() => this.ind.don20.upper));
    add('dl', line(C.don, 1, 0, { lineStyle: 1 }), val(() => this.ind.don20.lower));
    this.markers = L.createSeriesMarkers(this.s.candle, []);

    if (!minimal) {
      add('vol', ch.addSeries(L.HistogramSeries, { priceFormat: { type: 'custom', minMove: 0.01, formatter: volFmt }, priceLineVisible: false, lastValueVisible: false }, 1),
        (i, t) => { const c = this.bars[i]; return { time: t, value: c.volume, color: (c.close >= c.open ? this.up : this.down) + '88' }; });
      add('hist', ch.addSeries(L.HistogramSeries, { priceFormat: PF, priceLineVisible: false, lastValueVisible: false }, 2),
        (i, t) => { const h = this.disp.macd.hist[i]; return h == null ? { time: t } : { time: t, value: h, color: h >= 0 ? this.up : this.down }; });
      const pline = (color) => ch.addSeries(L.LineSeries, { priceFormat: PF, color, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }, 2);
      add('dif', pline(C.dif), val(() => this.disp.macd.dif));
      add('dea', pline(C.dea), val(() => this.disp.macd.dea));
      P.rsi.forEach((n, j) => {
        const s = line(this.rsiColor(j), 1.5, 2, { lastValueVisible: j === 0 });
        if (j === 0) {
          const hi = n <= 9 ? 80 : 70, lo = n <= 9 ? 20 : 30;
          s.createPriceLine({ price: hi, color: 'rgba(255,77,109,.6)', lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: '超買' });
          s.createPriceLine({ price: lo, color: 'rgba(47,212,122,.6)', lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: '超賣' });
        }
        add(`rsi${j}`, s, val(() => this.disp.rsi[j].v));
      });
      const ks = line(C.k, 1.5, 2, { lastValueVisible: true });
      ks.createPriceLine({ price: 80, color: 'rgba(255,77,109,.5)', lineStyle: 2, lineWidth: 1, axisLabelVisible: false });
      ks.createPriceLine({ price: 20, color: 'rgba(47,212,122,.5)', lineStyle: 2, lineWidth: 1, axisLabelVisible: false });
      add('k', ks, val(() => this.disp.kd.K));
      add('d', line(C.d, 1.5, 2), val(() => this.disp.kd.D));
      if (P.kd.j) add('j', line(C.j, 1.2, 2), val(() => this.disp.kd.J));
      const sub = (color, extra = {}) => ch.addSeries(L.LineSeries, { priceFormat: extra.pf || NF, color, lineWidth: 1.5, priceLineVisible: false, lastValueVisible: !!extra.last, crosshairMarkerVisible: false }, 2);
      add('obv', sub(C.obv, { pf: { type: 'custom', minMove: 1, formatter: volFmt }, last: true }), val(() => this.disp.obv));
      add('obvMa', sub(C.obvMa, { pf: { type: 'custom', minMove: 1, formatter: volFmt } }), val(() => this.disp.obvMa));
      add('atr', sub(C.atr, { pf: PF, last: true }), val(() => this.disp.atr));
      const cciS = sub(C.cci, { last: true });
      cciS.createPriceLine({ price: 100, color: 'rgba(255,77,109,.5)', lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: '' });
      cciS.createPriceLine({ price: -100, color: 'rgba(47,212,122,.5)', lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: '' });
      add('cci', cciS, val(() => this.disp.cci));
      const wrS = sub(C.wr, { last: true });
      wrS.createPriceLine({ price: -20, color: 'rgba(255,77,109,.5)', lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: '超買' });
      wrS.createPriceLine({ price: -80, color: 'rgba(47,212,122,.5)', lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: '超賣' });
      add('wr', wrS, val(() => this.disp.wr));
      add('pdi', sub(C.pdi), val(() => this.disp.dmi.plus));
      add('mdi', sub(C.mdi), val(() => this.disp.dmi.minus));
      const adxS = sub(C.adx, { last: true });
      adxS.createPriceLine({ price: 25, color: 'rgba(255,255,255,.25)', lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: '趨勢' });
      add('adx', adxS, val(() => this.disp.dmi.adx));
      const panes = ch.panes();
      panes[0].setStretchFactor(3.2);
      panes[1].setStretchFactor(0.8);
      panes[2].setStretchFactor(1.3);
    }
    this.overlays = { ma: true, ema: false, boll: false, don: false, vwap: false, sar: false };
    this.fmt = priceFmt;
    this.drawLayer = new DrawLayer(this);
    this.sub = 'macd';
    this.costLine = null;
    this.bars = [];
  }
  maColor(j) { return ['#ffd43b', '#ff6bcb', '#4dabf7', '#51cf66', '#ff922b'][j % 5]; }
  rsiColor(j) { return ['#e056fd', '#ffd43b', '#4dabf7'][j % 3]; }

  dtime(i) { const t = this.bars[i].time; return t + this.offset(t); }
  point(key, i) { return this.get[key](i, this.dtime(i)); }

  // 整批載入（換週期、換標的時）
  setAll(bars, disp, ind, visible = 110) {
    this.bars = bars; this.disp = disp; this.ind = ind;
    this.idxOf = new Map(); bars.forEach((_, i) => this.idxOf.set(this.dtime(i), i));
    for (const key of Object.keys(this.s)) this.s[key].setData(bars.map((_, i) => this.point(key, i)));
    this.applyVisibility();
    const n = bars.length - 1;
    this.chart.timeScale().setVisibleLogicalRange({ from: Math.max(-5, n - visible), to: n + 10 });
  }

  // 推進時間：前面的 K 棒不變，只更新最後幾根（含尚未收完的那一根）
  updateTail(bars, disp, ind) {
    const prevLen = this.bars.length;
    if (bars.length < prevLen || bars.length > prevLen + 30 || (prevLen && bars[prevLen - 2] && bars[prevLen - 2].time !== this.bars[prevLen - 2].time)) {
      const r = this.chart.timeScale().getVisibleLogicalRange();
      this.setAll(bars, disp, ind); if (r) this.chart.timeScale().setVisibleLogicalRange(r); return;
    }
    this.bars = bars; this.disp = disp; this.ind = ind;
    const from = Math.max(0, prevLen - 1);
    for (let i = from; i < bars.length; i++) {
      this.idxOf.set(this.dtime(i), i);
      for (const key of Object.keys(this.s)) this.s[key].update(this.point(key, i));
    }
  }

  setOverlay(key, on) { this.overlays[key] = on; this.applyVisibility(); }
  setSub(key) { this.sub = key; this.applyVisibility(); }
  applyVisibility() {
    const keys = Object.keys(this.s);
    const vis = (pred, on) => keys.filter(pred).forEach((k) => this.s[k].applyOptions({ visible: on }));
    vis((k) => /^ma\d/.test(k), this.overlays.ma);
    vis((k) => ['bu', 'bm', 'bl'].includes(k), this.overlays.boll);
    vis((k) => ['du', 'dl'].includes(k), this.overlays.don);
    vis((k) => /^ema\d/.test(k), this.overlays.ema);
    vis((k) => k === 'vwap', this.overlays.vwap);
    vis((k) => k === 'sar', this.overlays.sar);
    if (!this.minimal) {
      const SUB = { macd: ['hist', 'dif', 'dea'], kd: ['k', 'd', 'j'], obv: ['obv', 'obvMa'], atr: ['atr'], cci: ['cci'], wr: ['wr'], dmi: ['pdi', 'mdi', 'adx'] };
      for (const [name, keys] of Object.entries(SUB)) vis((k) => keys.includes(k), this.sub === name);
      vis((k) => /^rsi\d/.test(k), this.sub === 'rsi');
    }
  }

  // UTC 時間 → 所在 K 棒的顯示時間
  barTimeOf(t) {
    const b = this.bars; let lo = 0, hi = b.length - 1, ans = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (b[m].time <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
    return ans < 0 ? null : this.dtime(ans);
  }
  // list: [{t(UTC), position, shape, color, text, size}]
  setMarkers(list) {
    const seen = new Map();
    const out = [];
    for (const m of list) {
      const time = this.barTimeOf(m.t); if (time == null) continue;
      const k = `${time}|${m.position}|${m.text}`;
      if (seen.has(k)) continue; seen.set(k, 1);
      out.push({ time, position: m.position, shape: m.shape, color: m.color, text: m.text, size: m.size || 1 });
    }
    this.markers.setMarkers(out.sort((a, b) => a.time - b.time));
  }

  setCostLine(price, label) {
    if (this.costLine) { this.s.candle.removePriceLine(this.costLine); this.costLine = null; }
    if (price) this.costLine = this.s.candle.createPriceLine({ price, color: '#ffc94d', lineStyle: 1, lineWidth: 1, axisLabelVisible: true, title: label });
  }

  // ---------- 畫線（實際繪製在 drawings.js 的 DrawLayer） ----------
  // K 棒索引（可以是未來，超過最後一根就用 K 棒間距往後推）
  step() {
    const b = this.bars; let st = Infinity;
    for (let k = Math.max(1, b.length - 12); k < b.length; k++) { const d = b[k].time - b[k - 1].time; if (d > 0) st = Math.min(st, d); }
    return Number.isFinite(st) ? st : 60;
  }
  lgOf(t) {
    const b = this.bars; const n = b.length; if (!n) return 0;
    if (t > b[n - 1].time) return n - 1 + (t - b[n - 1].time) / this.step();
    return this.idxOfTime(t);
  }
  timeOfLg(lg) {
    const b = this.bars; const n = b.length; lg = Math.round(lg);
    if (lg <= n - 1) return b[Math.max(0, lg)].time;
    return b[n - 1].time + (lg - (n - 1)) * this.step();
  }
  // 像素位置 → { t, price, lg, snap }；磁鐵會吸到那根 K 棒的開高低收
  snapAt(x, y, magnet = false) {
    if (!this.bars.length) return null;
    const lgF = this.chart.timeScale().coordinateToLogical(x); let price = this.s.candle.coordinateToPrice(y);
    if (lgF == null || price == null) return null;
    const lg = Math.max(0, Math.round(lgF)); let snap = null;
    if (magnet && lg <= this.bars.length - 1) {
      const c = this.bars[lg]; let best = Infinity;
      for (const [k, v] of [['開', c.open], ['高', c.high], ['低', c.low], ['收', c.close]]) {
        const yy = this.s.candle.priceToCoordinate(v); if (yy == null) continue;
        const d = Math.abs(yy - y); if (d < best) { best = d; price = v; snap = k; }
      }
    }
    return { t: this.timeOfLg(lg), price, snap, lg };
  }
  pointFromClick(param, magnet = false) {
    if (!param.point) return null;
    if (param.paneIndex != null && param.paneIndex !== 0) return { wrongPane: true };
    const pt = this.snapAt(param.point.x, param.point.y, magnet); if (!pt) return null;
    return { t: pt.t, price: pt.price, snap: pt.snap };
  }
  setMagnet(on) { this.chart.applyOptions({ crosshair: { mode: on ? L.CrosshairMode.MagnetOHLC : L.CrosshairMode.Normal } }); }
  idxOfTime(t) { const b = this.bars; let lo = 0, hi = b.length - 1, ans = 0; while (lo <= hi) { const m = (lo + hi) >> 1; if (b[m].time <= t) { ans = m; lo = m + 1; } else hi = m - 1; } return ans; }
  setDrawings(list, selected = -1) { this.drawLayer.set(list, selected); }
  setPreview(d) { this.drawLayer.setPreview(d); }
  setPosInfo(fn) { this.drawLayer.info = fn; }
  makePosition(type, pt) { return this.drawLayer.makePosition(type, pt); }
  hitDrawing(list, x, y) { return this.drawLayer.hitDrawing(list, x, y); }
  hitHandle(list, x, y, idx) { return this.drawLayer.hitHandle(list, x, y, idx); }

  // 拖曳畫線：只能拖「已選取」而且沒鎖定的線；拖線身整個移動，拖把手只動那一點
  enableDrag({ enabled, getList, getSel, magnet, onUpdate, onEnd }) {
    const el = this.el; const opt = { signal: this.ac.signal, capture: true };
    let drag = null, raf = 0, last = null;
    const rel = (e) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    el.addEventListener('pointerdown', (e) => {
      this.touch = e.pointerType === 'touch';
      if (!enabled() || this.removed) return;
      const { x, y } = rel(e); if (y > this.chart.paneSize(0).height || x > this.chart.timeScale().width()) return;
      const list = getList(); const h = this.hitHandle(list, x, y, getSel()); if (!h) return;
      const start = this.snapAt(x, y, false); if (!start) return;
      drag = { ...h, start, orig: JSON.parse(JSON.stringify(list[h.idx])), moved: false, x0: x, y0: y };
      el.style.cursor = 'grabbing';
    }, opt);
    // 攔住圖表自己的拖曳（平移），改成拖線
    const block = (e) => { if (drag) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); } };
    el.addEventListener('mousedown', block, opt);
    el.addEventListener('touchstart', block, { ...opt, passive: false });
    el.addEventListener('touchmove', block, { ...opt, passive: false });
    el.addEventListener('mousemove', (e) => { if (drag) e.stopPropagation(); }, opt);
    window.addEventListener('pointermove', (e) => {
      if (!drag) return;
      last = rel(e);
      if (!drag.moved && Math.hypot(last.x - drag.x0, last.y - drag.y0) < 4) return;
      drag.moved = true;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0; if (!drag || this.removed) return;
        const cur = this.snapAt(last.x, last.y, false); if (!cur) return;
        const pt = drag.part === 'body' ? cur : this.snapAt(last.x, last.y, magnet());
        onUpdate(drag.idx, this.drawLayer.applyDrag(drag.orig, drag.part, drag.start, cur, pt));
      });
    }, { signal: this.ac.signal });
    window.addEventListener('pointerup', () => {
      if (!drag) return;
      const was = drag; drag = null; el.style.cursor = '';
      onEnd(was.idx, was.moved, was.part);
    }, { signal: this.ac.signal });
  }

  setOrderLines(list) {
    (this.orderLines || []).forEach((l) => this.s.candle.removePriceLine(l));
    this.orderLines = list.map((o) => this.s.candle.createPriceLine({ price: o.price, color: o.color, lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: o.title }));
  }

  onCrosshair(fn) {
    this.chart.subscribeCrosshairMove((param) => {
      const i = param.time != null ? this.idxOf.get(param.time) : null;
      fn(i != null ? i : this.bars.length - 1);
    });
  }

  // 自己處理點擊（圖表內建的 click 在連續快速點擊時會被當成雙擊吃掉）
  onClick(fn) {
    let down = null;
    this.el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; }, { signal: this.ac.signal });
    this.el.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; }
      down = null;
      const r = this.el.getBoundingClientRect(); const x = e.clientX - r.left, y = e.clientY - r.top;
      const h0 = this.chart.paneSize(0).height;
      if (x > this.chart.timeScale().width()) return; // 點在價格軸上
      fn({ point: { x, y }, paneIndex: y <= h0 ? 0 : 1 });
    }, { signal: this.ac.signal });
  }
  onMove(fn) {
    let raf = 0, last = null;
    this.el.addEventListener('pointermove', (e) => {
      const r = this.el.getBoundingClientRect(); last = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; if (this.removed) return; const h0 = this.chart.paneSize(0).height; if (last.x <= this.chart.timeScale().width()) fn({ point: last, paneIndex: last.y <= h0 ? 0 : 1 }); });
    }, { signal: this.ac.signal });
  }
  remove() { this.removed = true; this.ac.abort(); this.chart.remove(); }
}

export const COLORS = C;
