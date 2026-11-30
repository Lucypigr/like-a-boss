// 用 WebAudio 合成的簡單音效（不需要音檔）
let enabled = true;
let ctx = null;
export function setSound(on) { enabled = on; }

function tone(freq, dur = 0.08, type = 'square', vol = 0.05, delay = 0) {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch {}
}

const SOUNDS = {
  click: () => tone(660, 0.04, 'triangle', 0.04),
  tick: () => tone(420, 0.03, 'sine', 0.03),
  buy: () => { tone(523, 0.07); tone(784, 0.1, 'square', 0.05, 0.07); },
  sell: () => { tone(659, 0.07); tone(440, 0.1, 'square', 0.05, 0.07); },
  error: () => tone(160, 0.15, 'sawtooth', 0.04),
  rankup: () => { tone(880, 0.06, 'triangle'); tone(1175, 0.1, 'triangle', 0.05, 0.06); },
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.18, 'triangle', 0.06, i * 0.11)),
  ok: () => [523, 659, 784].forEach((f, i) => tone(f, 0.15, 'triangle', 0.05, i * 0.12)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.2, 'sawtooth', 0.04, i * 0.15)),
};
export function sfx(name) { if (enabled && SOUNDS[name]) SOUNDS[name](); }
