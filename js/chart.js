// K 線圖封裝（TradingView Lightweight Charts v5）
const L = window.LightweightCharts;

const C = {
  bg: '#0d1431', grid: 'rgba(124,138,200,0.08)', text: '#9aa5d6', border: '#2c3a75',
  boll: '#a29bfe', bollMid: '#ffa94d', don: '#20c997',
  dif: '#ffd43b', dea: '#4dabf7', k: '#ffd43b', d: '#4dabf7', j: '#e056fd',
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

// 資料的 time 已經換算成「當地時間」顯示用，所以這裡用 UTC 方法讀
function fmtTime(t, intraday) {
  const d = new Date(t * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  const s = `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}`;
  return intraday ? `${s} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : s;
}

const PF = { type: 'custom', minMove: 1e-10, formatter: priceFmt };
const NF = { type: 'custom', minMove: 0.01, formatter: (v) => v.toFixed(2) };

export class GameChart {
  constructor(el, { up, down, intraday = false, blind = false, baseIndex = 0, minimal = false, disp, ind }) {
    this.el = el;
    this.up = up; this.down = down;
    this.timeToIdx = new Map();
    this.baseIndex = baseIndex;
    this.blind = blind;
    this.intraday = intraday;
    this.disp = disp;
    const label = (t) => {
      if (this.blind) { const i = this.timeToIdx.get(t); return i == null ? '' : `第 ${i - this.baseIndex} 根`; }
      return fmtTime(t, this.intraday);
    };
    this.chart = L.createChart(el, {
      autoSize: true,
      layout: { background: { type: 'solid', color: C.bg }, textColor: C.text, fontFamily: "'Noto Sans TC', sans-serif", attributionLogo: false, panes: { separatorColor: C.border, separatorHoverColor: 'rgba(124,92,255,.3)' } },
      grid: { vertLines: { color: C.grid }, horzLines: { color: C.grid } },
      rightPriceScale: { borderColor: C.border },
      timeScale: {
        borderColor: C.border, rightOffset: 6, barSpacing: 8, timeVisible: intraday,
        tickMarkFormatter: (t) => {
          if (this.blind) { const i = this.timeToIdx.get(t); return i == null ? '' : String(i - this.baseIndex); }
          return null;
        },
      },
      localization: { timeFormatter: label },
      crosshair: { mode: L.CrosshairMode.Normal },
      handleScale: { axisPressedMouseMove: true },
    });

    const ch = this.chart;
    this.s = {};
    this.getters = {};
    const add = (key, series, get) => { this.s[key] = series; this.getters[key] = get; };
    const line = (color, w = 1.5, pane = 0, extra = {}) => ch.addSeries(L.LineSeries, { priceFormat: pane === 0 ? PF : NF, color, lineWidth: w, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...extra }, pane);
    const val = (arr) => (i, t) => (arr[i] == null ? { time: t } : { time: t, value: arr[i] });

    add('candle', ch.addSeries(L.CandlestickSeries, { priceFormat: PF, upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down }),
      (i, t) => { const c = this.candles[i]; return { time: t, open: c.open, high: c.high, low: c.low, close: c.close }; });
    disp.ma.forEach((m, j) => add(`ma${j}`, line(m.color), val(m.v)));
    add('bu', line(C.boll, 1), val(disp.boll.upper));
    add('bm', line(C.bollMid, 1, 0, { lineStyle: 2 }), val(disp.boll.mid));
    add('bl', line(C.boll, 1), val(disp.boll.lower));
    if (ind) {
      add('du', line(C.don, 1, 0, { lineStyle: 1 }), val(ind.don20.upper));
      add('dl', line(C.don, 1, 0, { lineStyle: 1 }), val(ind.don20.lower));
    }
    this.markers = L.createSeriesMarkers(this.s.candle, []);

    this.minimal = minimal;
    if (!minimal) {
      add('vol', ch.addSeries(L.HistogramSeries, { priceFormat: { type: 'custom', minMove: 0.01, formatter: volFmt }, priceLineVisible: false, lastValueVisible: false }, 1),
        (i, t) => { const c = this.candles[i]; return { time: t, value: c.volume, color: (c.close >= c.open ? this.up : this.down) + '88' }; });
      add('hist', ch.addSeries(L.HistogramSeries, { priceFormat: PF, priceLineVisible: false, lastValueVisible: false }, 2),
        (i, t) => { const h = disp.macd.hist[i]; return h == null ? { time: t } : { time: t, value: h, color: h >= 0 ? this.up : this.down }; });
      const pline = (color, w = 1.5, extra = {}) => ch.addSeries(L.LineSeries, { priceFormat: PF, color, lineWidth: w, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...extra }, 2);
      add('dif', pline(C.dif), val(disp.macd.dif));
      add('dea', pline(C.dea), val(disp.macd.dea));
      disp.rsi.forEach((r, j) => {
        const s = line(r.color, 1.5, 2, { lastValueVisible: j === 0 });
        if (j === 0) {
          const hi = r.n <= 9 ? 80 : 70, lo = r.n <= 9 ? 20 : 30;
          s.createPriceLine({ price: hi, color: 'rgba(255,77,109,.6)', lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: '超買' });
          s.createPriceLine({ price: lo, color: 'rgba(47,212,122,.6)', lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: '超賣' });
        }
        add(`rsi${j}`, s, val(r.v));
      });
      const ks = line(C.k, 1.5, 2, { lastValueVisible: true });
      ks.createPriceLine({ price: 80, color: 'rgba(255,77,109,.5)', lineStyle: 2, lineWidth: 1, axisLabelVisible: false });
      ks.createPriceLine({ price: 20, color: 'rgba(47,212,122,.5)', lineStyle: 2, lineWidth: 1, axisLabelVisible: false });
      add('k', ks, val(disp.kd.K));
      add('d', line(C.d, 1.5, 2), val(disp.kd.D));
      if (disp.p.kd.j) add('j', line(C.j, 1.2, 2), val(disp.kd.J));
      const panes = ch.panes();
      panes[0].setStretchFactor(3.2);
      panes[1].setStretchFactor(0.8);
      panes[2].setStretchFactor(1.3);
    }
    this.overlays = { ma: true, boll: false, don: false };
    this.sub = 'macd';
    this.costLine = null;
  }

  point(key, i) { return this.getters[key](i, this.candles[i].time); }

  load(candles, from, upto) {
    this.candles = candles; this.from = from; this.upto = upto;
    candles.forEach((c, i) => this.timeToIdx.set(c.time, i));
    for (const key of Object.keys(this.s)) {
      const arr = [];
      for (let i = from; i <= upto; i++) arr.push(this.point(key, i));
      this.s[key].setData(arr);
    }
    this.applyVisibility();
    const n = upto - from;
    this.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 90), to: n + 6 });
  }

  reveal(i) {
    this.upto = i;
    for (const key of Object.keys(this.s)) this.s[key].update(this.point(key, i));
  }

  setOverlay(key, on) { this.overlays[key] = on; this.applyVisibility(); }
  setSub(key) { this.sub = key; this.applyVisibility(); }
  applyVisibility() {
    const keys = Object.keys(this.s);
    const vis = (pred, on) => keys.filter(pred).forEach((k) => this.s[k].applyOptions({ visible: on }));
    vis((k) => /^ma\d/.test(k), this.overlays.ma);
    vis((k) => ['bu', 'bm', 'bl'].includes(k), this.overlays.boll);
    vis((k) => ['du', 'dl'].includes(k), this.overlays.don);
    if (!this.minimal) {
      vis((k) => ['hist', 'dif', 'dea'].includes(k), this.sub === 'macd');
      vis((k) => /^rsi\d/.test(k), this.sub === 'rsi');
      vis((k) => ['k', 'd', 'j'].includes(k), this.sub === 'kd');
    }
  }

  setMarkers(list) { this.markers.setMarkers(list.slice().sort((a, b) => a.time - b.time)); }

  setCostLine(price, label) {
    if (this.costLine) { this.s.candle.removePriceLine(this.costLine); this.costLine = null; }
    if (price) this.costLine = this.s.candle.createPriceLine({ price, color: '#ffc94d', lineStyle: 1, lineWidth: 1, axisLabelVisible: true, title: label });
  }

  onCrosshair(fn) {
    this.chart.subscribeCrosshairMove((param) => {
      const i = param.time != null ? this.timeToIdx.get(param.time) : null;
      fn(i != null && i <= this.upto ? i : this.upto);
    });
  }

  getRange() { return this.chart.timeScale().getVisibleLogicalRange(); }
  setRange(r) { if (r) this.chart.timeScale().setVisibleLogicalRange(r); }
  remove() { this.chart.remove(); }
}

export const COLORS = C;
