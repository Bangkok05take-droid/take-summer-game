// 効果音（2026-12-03）。Web Audio で鳴らす。
// - 素材は assets/approved/se/ に置き、SE_FILES に名前を足すだけで使えるようになる（届いていない音は鳴らさないだけ）
// - スマホは最初に画面に触れるまで音が出せないので、最初のタップで音の仕組みを起こす
// - 同じ音の連打は間引く（乱戦で音が重なりすぎないように）
// - 音量（0〜1）と ON/OFF は端末に保存（セーブとは別）
export const SE_FILES = [
  // 第2弾（2026-12-03 受領）
  'se_hit_heavy', 'se_arrow', 'se_fire', 'se_magic', 'se_heal', 'se_spell_charge', 'se_spell',
  'se_base_break', 'se_boss_appear', 'se_denied', 'se_talk', 'se_levelup', 'se_coin',
  // 第1弾（未着。届いたらここに足す）：se_tap, se_cancel, se_summon, se_hit_light, se_hit_slash, se_down_demon, se_down_human, se_base_hit
];
const DIR = 'assets/approved/se/';
// 音ごとの音量（全体の音量に掛ける）と、間引きの間隔（秒）
const TUNE = {
  se_talk: { vol: 0.4, gap: 0.05 },
  se_arrow: { vol: 0.5, gap: 0.2 },
  se_fire: { vol: 0.55, gap: 0.2 },
  se_magic: { vol: 0.5, gap: 0.2 },
  se_hit_heavy: { vol: 0.7, gap: 0.12 },
  se_heal: { vol: 0.6, gap: 0.5 },
  se_denied: { vol: 0.6, gap: 0.25 },
  se_base_hit: { vol: 0.6, gap: 0.2 },
};
const KEY = 'maougunInvasion.sound';

let ctx = null; let master = null;
const buffers = {}; const last = {};
let settings = { on: true, vol: 0.8 };
try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) settings = { ...settings, ...s }; } catch { /* 保存できない環境 */ }

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = settings.on ? settings.vol : 0; master.connect(ctx.destination);
  for (const n of SE_FILES) load(n);
  return ctx;
}
function load(name) {
  if (buffers[name] !== undefined) return;
  buffers[name] = null;
  fetch(DIR + name + '.mp3').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
    .then((a) => new Promise((ok, ng) => ctx.decodeAudioData(a, ok, ng)))
    .then((b) => { buffers[name] = b; })
    .catch(() => { buffers[name] = false; }); // 未着・読めない音は鳴らさない
}
// 最初の操作で音の仕組みを起こす（スマホの決まり）
export function initSound() {
  const wake = () => { const c = ensure(); if (c && c.state === 'suspended') c.resume(); };
  for (const t of ['pointerdown', 'keydown', 'touchend']) document.addEventListener(t, wake, { capture: true, passive: true });
}
export function hasSe(name) { return !!buffers[name]; }

// 鳴らす。opts.vol：この回だけの音量、opts.delay：何秒後に鳴らすか
export function playSe(name, opts = {}) {
  if (!settings.on || !ctx || ctx.state !== 'running') return false;
  const buf = buffers[name]; if (!buf) return false;
  const t = TUNE[name] || {};
  const now = ctx.currentTime + (opts.delay || 0);
  if (last[name] != null && now - last[name] < (t.gap ?? 0.06)) return false;
  last[name] = now;
  const src = ctx.createBufferSource(); src.buffer = buf;
  const g = ctx.createGain(); g.gain.value = (t.vol ?? 0.8) * (opts.vol ?? 1);
  src.connect(g); g.connect(master); src.start(now);
  if (window.__seLog) window.__seLog.push(name); // テスト用の記録
  return true;
}

export function soundSettings() { return { ...settings }; }
export function setSound(next) {
  settings = { ...settings, ...next };
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* 保存できない環境 */ }
  if (master) master.gain.value = settings.on ? settings.vol : 0;
}
