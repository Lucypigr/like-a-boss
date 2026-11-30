// K 線圖封裝（TradingView Lightweight Charts v5）
const L = window.LightweightCharts;

const C = {
  bg: '#0d1431', grid: 'rgba(124,138,200,0.08)', text: '#9aa5d6', border: '#2c3a75',
  ma5: '#ffd43b', ma20: '#ff6bcb', ma60: '#4dabf7',
  boll: '#a29bfe', bollMid: '#ffa94d', don: '#20c997',
  dif: '#ffd43b', dea: '#4dabf7', rsi: '#e056fd', k: '#ffd43b', d: '#4dabf7',
};

export const OVERLAY_LEGEND = {
  ma: [['MA5', C.ma5], ['MA20', C.ma20], ['MA60', C.ma60]],
  boll: [['BOLL 上', C.boll], ['中', C.bollMid], ['下', C.boll]],
  don: [['20 高', C.don], ['20 低', C.don]],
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
  if (a >= 1e9) return (v / 1e9).toFixed(1) + 'B';
  if (a >= 1e6) return (v / 1e6).toFixed(1) + 'M';
  if (a >= 1e3) return (v / 1e3).toFixed(1) + 'K';
  return v.toFixed(0);
}

function fmtTime(t, intraday) {
  const d = new Date(t * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  const s = `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
  return intraday ? `${s} ${pad(d.getHours())}:${pad(d.getMinutes())}` : s;
}

const PF = { type: 'custom', minMove: 1e-10, formatter: priceFmt };

export class GameChart {
  constructor(el, { up, down, intraday = false, blind = false, baseIndex = 0, minimal = false }) {
    this.el = el;
    this.up = up; this.down = down;
    this.timeToIdx = new Map();
    this.baseIndex = baseIndex;
    this.blind = blind;
    this.intraday = intraday;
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
    this.s.candle = ch.addSeries(L.CandlestickSeries, { priceFormat: PF, upColor: up, downColor: down, borderUpColor: up, borderDownColor: down, wickUpColor: up, wickDownColor: down });
    const line = (color, w = 1.5, pane = 0, extra = {}) => ch.addSeries(L.LineSeries, { priceFormat: PF, color, lineWidth: w, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, ...extra }, pane);
    this.s.ma5 = line(C.ma5); this.s.ma20 = line(C.ma20); this.s.ma60 = line(C.ma60);
    this.s.bu = line(C.boll, 1); this.s.bm = line(C.bollMid, 1, 0, { lineStyle: 2 }); this.s.bl = line(C.boll, 1);
    this.s.du = line(C.don, 1, 0, { lineStyle: 1 }); this.s.dl = line(C.don, 1, 0, { lineStyle: 1 });
    this.markers = L.createSeriesMarkers(this.s.candle, []);

    this.minimal = minimal;
    if (!minimal) {
      this.s.vol = ch.addSeries(L.HistogramSeries, { priceFormat: { type: 'custom', minMove: 1, formatter: volFmt }, priceLineVisible: false, lastValueVisible: false }, 1);
      this.s.hist = ch.addSeries(L.HistogramSeries, { priceFormat: PF, priceLineVisible: false, lastValueVisible: false }, 2);
      this.s.dif = line(C.dif, 1.5, 2); this.s.dea = line(C.dea, 1.5, 2);
      this.s.rsi = line(C.rsi, 1.5, 2, { lastValueVisible: true });
      this.s.rsi.createPriceLine({ price: 70, color: 'rgba(255,77,109,.6)', lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: '超買' });
      this.s.rsi.createPriceLine({ price: 30, color: 'rgba(47,212,122,.6)', lineStyle: 2, lineWidth: 1, axisLabelVisible: true, title: '超賣' });
      this.s.k = line(C.k, 1.5, 2, { lastValueVisible: true }); this.s.d = line(C.d, 1.5, 2);
      this.s.k.createPriceLine({ price: 80, color: 'rgba(255,77,109,.5)', lineStyle: 2, lineWidth: 1, axisLabelVisible: false });
      this.s.k.createPriceLine({ price: 20, color: 'rgba(47,212,122,.5)', lineStyle: 2, lineWidth: 1, axisLabelVisible: false });
      const panes = ch.panes();
      panes[0].setStretchFactor(3.2);
      panes[1].setStretchFactor(0.8);
      panes[2].setStretchFactor(1.3);
    }
    this.overlays = { ma: true, boll: false, don: false };
    this.sub = 'macd';
    this.costLine = null;
  }

  // 依 index 取得各 series 的資料點
  point(key, i) {
    const c = this.candles[i], t = c.time, ind = this.ind;
    const v = (x) => (x == null ? { time: t } : { time: t, value: x });
    switch (key) {
      case 'candle': return { time: t, open: c.open, high: c.high, low: c.low, close: c.close };
      case 'ma5': return v(ind.ma5[i]);
      case 'ma20': return v(ind.ma20[i]);
      case 'ma60': return v(ind.ma60[i]);
      case 'bu': return v(ind.boll.upper[i]);
      case 'bm': return v(ind.boll.mid[i]);
      case 'bl': return v(ind.boll.lower[i]);
      case 'du': return v(ind.don20.upper[i]);
      case 'dl': return v(ind.don20.lower[i]);
      case 'vol': return { time: t, value: c.volume, color: c.close >= c.open ? this.alpha(this.up) : this.alpha(this.down) };
      case 'hist': { const h = ind.macd.hist[i]; return h == null ? { time: t } : { time: t, value: h, color: h >= 0 ? this.up : this.down }; }
      case 'dif': return v(ind.macd.dif[i]);
      case 'dea': return v(ind.macd.dea[i]);
      case 'rsi': return v(ind.rsi[i]);
      case 'k': return v(ind.kd.K[i]);
      case 'd': return v(ind.kd.D[i]);
    }
  }
  alpha(hex) { return hex + '88'; }

  load(candles, ind, from, upto) {
    this.candles = candles; this.ind = ind; this.from = from; this.upto = upto;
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
    const vis = (keys, on) => keys.forEach((k) => this.s[k]?.applyOptions({ visible: on }));
    vis(['ma5', 'ma20', 'ma60'], this.overlays.ma);
    vis(['bu', 'bm', 'bl'], this.overlays.boll);
    vis(['du', 'dl'], this.overlays.don);
    if (!this.minimal) {
      vis(['hist', 'dif', 'dea'], this.sub === 'macd');
      vis(['rsi'], this.sub === 'rsi');
      vis(['k', 'd'], this.sub === 'kd');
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

  remove() { this.chart.remove(); }
}

export const COLORS = C;
