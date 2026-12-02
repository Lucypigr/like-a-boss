// K 線圖封裝（TradingView Lightweight Charts v5）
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
    this.drawn = []; // 畫線用的 series／價格線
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
    this.chart.timeScale().setVisibleLogicalRange({ from: Math.max(-5, n - visible), to: n + 6 });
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

  // ---------- 畫線：水平線、趨勢線、斐波那契 ----------
  // 點擊位置 → { t（UTC 秒，K 棒時間）, price }
  pointFromClick(param, magnet = false) {
    if (!param.point) return null;
    if (param.paneIndex != null && param.paneIndex !== 0) return { wrongPane: true };
    let price = this.s.candle.coordinateToPrice(param.point.y);
    let i = param.time != null ? this.idxOf.get(param.time) : null;
    if (i == null) { const lg = this.chart.timeScale().coordinateToLogical(param.point.x); if (lg == null) return null; i = Math.max(0, Math.min(this.bars.length - 1, Math.round(lg))); }
    if (price == null || !this.bars[i]) return null;
    let snap = null;
    if (magnet) {
      // 磁鐵：吸到這根 K 棒最近的開、高、低、收
      const c = this.bars[i]; let best = Infinity;
      for (const [k, v] of [['開', c.open], ['高', c.high], ['低', c.low], ['收', c.close]]) {
        const yy = this.s.candle.priceToCoordinate(v); if (yy == null) continue;
        const d = Math.abs(yy - param.point.y); if (d < best) { best = d; price = v; snap = k; }
      }
    }
    return { t: this.bars[i].time, price, snap };
  }
  setMagnet(on) { this.chart.applyOptions({ crosshair: { mode: on ? L.CrosshairMode.MagnetOHLC : L.CrosshairMode.Normal } }); }
  idxOfTime(t) { const b = this.bars; let lo = 0, hi = b.length - 1, ans = 0; while (lo <= hi) { const m = (lo + hi) >> 1; if (b[m].time <= t) { ans = m; lo = m + 1; } else hi = m - 1; } return ans; }
  _clear(arr) { for (const d of arr) { if (d.series) this.chart.removeSeries(d.series); if (d.line) this.s.candle.removePriceLine(d.line); } arr.length = 0; }
  _draw(d, out, preview = false, selected = false) {
    const noScale = { autoscaleInfoProvider: () => null };
    const alpha = preview ? 'aa' : '';
    const W = selected ? 3 : 1; const hi = (c) => (selected ? '#ffffff' : c);
    if (d.type === 'hline') {
      out.push({ line: this.s.candle.createPriceLine({ price: d.p1.price, color: hi(d.color || '#ffd43b') + alpha, lineWidth: W, lineStyle: preview ? 2 : d.locked ? 1 : 0, axisLabelVisible: true, title: (d.locked ? '🔒' : '') + (selected ? '已選取' : '') }) });
    } else if (d.type === 'trend') {
      let i1 = this.idxOfTime(d.p1.t), i2 = this.idxOfTime(d.p2.t); let a = d.p1, b = d.p2;
      if (i2 < i1) { [i1, i2] = [i2, i1]; [a, b] = [b, a]; }
      if (i1 === i2) return;
      const slope = (b.price - a.price) / (i2 - i1);
      const last = this.bars.length - 1;
      const ser = this.chart.addSeries(L.LineSeries, { priceFormat: PF, color: hi(d.color || '#4dabf7') + alpha, lineWidth: selected ? 4 : 2, lineStyle: preview ? 2 : d.locked ? 1 : 0, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, pointMarkersVisible: false, ...noScale }, 0);
      const pts = [{ time: this.dtime(i1), value: a.price }];
      if (i2 < last) pts.push({ time: this.dtime(i2), value: b.price });
      pts.push({ time: this.dtime(Math.max(i2, last)), value: a.price + slope * (Math.max(i2, last) - i1) });
      ser.setData(pts);
      out.push({ series: ser });
      // 端點把手：選取（且沒鎖定）時放大，表示可以拖
      const big = selected && !d.locked;
      const hs = this.chart.addSeries(L.LineSeries, { priceFormat: PF, color: big ? '#ffffff' : (d.color || '#4dabf7') + alpha, lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: big ? 7 : 3, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...noScale }, 0);
      hs.setData([{ time: this.dtime(i1), value: a.price }, { time: this.dtime(i2), value: b.price }]);
      out.push({ series: hs });
    } else if (d.type === 'fib') {
      const LV = [[0, '#868e96'], [0.236, '#ff6b6b'], [0.382, '#ffa94d'], [0.5, '#ffd43b'], [0.618, '#51cf66'], [0.786, '#4dabf7'], [1, '#868e96']];
      for (const [r, col] of LV) {
        const price = d.p2.price + (d.p1.price - d.p2.price) * r;
        out.push({ line: this.s.candle.createPriceLine({ price, color: (selected ? '#ffffff' : col) + alpha, lineWidth: selected && !d.locked && (r === 0 || r === 1) ? 3 : W, lineStyle: r === 0 || r === 1 ? 0 : 2, axisLabelVisible: !preview || r === 0 || r === 1, title: `${d.locked && r === 0 ? '🔒' : ''}Fib ${r}` }) });
      }
    }
  }
  setDrawings(list, selected = -1) {
    this._clear(this.drawn);
    if (!this.bars.length) return;
    list.forEach((d, i) => this._draw(d, this.drawn, false, i === selected));
  }
  // 點擊位置附近的畫線把手：{ idx, part: 'p1' | 'p2' | 'body' }
  hitHandle(list, x, y, idx) {
    const ts = this.chart.timeScale(); const py = (v) => this.s.candle.priceToCoordinate(v);
    const d = list[idx]; if (!d || d.locked) return null;
    if (d.type === 'trend') {
      // 兩個端點取比較近的那個
      let best = null, bd = 24;
      for (const part of ['p1', 'p2']) {
        const xx = ts.logicalToCoordinate(this.idxOfTime(d[part].t)), yy = py(d[part].price);
        if (xx == null || yy == null) continue;
        const dist = Math.hypot(xx - x, yy - y); if (dist < bd) { bd = dist; best = part; }
      }
      if (best) return { idx, part: best };
    } else if (d.type === 'fib') {
      const y1 = py(d.p1.price), y2 = py(d.p2.price);
      const d1 = y1 == null ? Infinity : Math.abs(y1 - y), d2 = y2 == null ? Infinity : Math.abs(y2 - y);
      if (Math.min(d1, d2) < 12) return { idx, part: d1 <= d2 ? 'p1' : 'p2' };
    }
    return this.distTo(d, x, y) < 16 ? { idx, part: 'body' } : null;
  }
  // 像素 → 資料座標（K 棒索引、價格）
  dataAt(x, y) {
    const lg = this.chart.timeScale().coordinateToLogical(x); const price = this.s.candle.coordinateToPrice(y);
    if (lg == null || price == null) return null;
    return { i: Math.max(0, Math.min(this.bars.length - 1, Math.round(lg))), price };
  }
  // 拖曳畫線：拖線身整條移動，拖端點只移動那一端
  enableDrag({ enabled, getList, getSel, magnet, onUpdate, onEnd }) {
    const el = this.el; const opt = { signal: this.ac.signal, capture: true };
    let drag = null, raf = 0, last = null;
    const rel = (e) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    el.addEventListener('pointerdown', (e) => {
      if (!enabled() || this.removed) return;
      const { x, y } = rel(e); if (y > this.chart.paneSize(0).height || x > this.chart.timeScale().width()) return;
      // 只能拖「已選取」而且沒鎖定的線，避免平移圖表時誤動到線
      const list = getList(); const h = this.hitHandle(list, x, y, getSel()); if (!h) return;
      const start = this.dataAt(x, y); if (!start) return;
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
        const cur = this.dataAt(last.x, last.y); if (!cur) return;
        const o = drag.orig; const d = JSON.parse(JSON.stringify(o));
        const at = (i) => this.bars[Math.max(0, Math.min(this.bars.length - 1, i))].time;
        if (drag.part === 'body') {
          const di = cur.i - drag.start.i, dp = cur.price - drag.start.price;
          d.p1 = { t: at(this.idxOfTime(o.p1.t) + di), price: o.p1.price + dp };
          if (o.p2) d.p2 = { t: at(this.idxOfTime(o.p2.t) + di), price: o.p2.price + dp };
        } else {
          let price = cur.price;
          if (magnet()) { const pt = this.pointFromClick({ point: last, paneIndex: 0 }, true); if (pt && !pt.wrongPane) price = pt.price; }
          d[drag.part] = { t: at(cur.i), price };
        }
        onUpdate(drag.idx, d);
      });
    }, { signal: this.ac.signal });
    window.addEventListener('pointerup', () => {
      if (!drag) return;
      const was = drag; drag = null; el.style.cursor = '';
      onEnd(was.idx, was.moved, was.part);
    }, { signal: this.ac.signal });
  }

  // 點擊位置附近的畫線（回傳索引，沒有則 -1）
  hitDrawing(list, x, y) {
    let best = -1, bestD = 16;
    list.forEach((d, idx) => { const dist = this.distTo(d, x, y); if (dist < bestD) { bestD = dist; best = idx; } });
    return best;
  }
  // 游標到某條畫線的像素距離
  distTo(d, x, y) {
    const ts = this.chart.timeScale(); const py = (v) => this.s.candle.priceToCoordinate(v);
    {
      let dist = Infinity;
      if (d.type === 'hline') { const yy = py(d.p1.price); if (yy != null) dist = Math.abs(yy - y); }
      else if (d.type === 'fib') {
        for (const r of [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]) { const yy = py(d.p2.price + (d.p1.price - d.p2.price) * r); if (yy != null) dist = Math.min(dist, Math.abs(yy - y)); }
      } else if (d.type === 'trend') {
        let i1 = this.idxOfTime(d.p1.t), i2 = this.idxOfTime(d.p2.t); let a = d.p1, b = d.p2;
        if (i2 < i1) { [i1, i2] = [i2, i1]; [a, b] = [b, a]; }
        if (i1 === i2) return Infinity;
        const end = Math.max(i2, this.bars.length - 1); const slope = (b.price - a.price) / (i2 - i1);
        const x1 = ts.logicalToCoordinate(i1), y1 = py(a.price), x2 = ts.logicalToCoordinate(end), y2 = py(a.price + slope * (end - i1));
        if ([x1, y1, x2, y2].some((v) => v == null)) return Infinity;
        const dx = x2 - x1, dy = y2 - y1; const tt = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
        dist = Math.hypot(x - (x1 + tt * dx), y - (y1 + tt * dy));
      }
      return dist;
    }
  }
  // 畫線預覽（跟著游標移動）
  setPreview(d) {
    this.previewArr = this.previewArr || [];
    this._clear(this.previewArr);
    if (d && this.bars.length) this._draw(d, this.previewArr, true);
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
