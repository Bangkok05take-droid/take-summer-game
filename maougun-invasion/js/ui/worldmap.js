// 全体マップ（2026-11-29・ユーザー支給の絵）。
// 色つきの地図（worldmap_color）と、同じ構図のシルエットの地図（worldmap_dark）を重ねる。
// 制圧した章（その章の最後のステージをクリア）の場所だけ、ふちをぼかした楕円で色つきの地図を見せる。全部制圧したら全体に色がつく。
import { CHAPTERS } from '../data/stages.js';
import { isStageOpen } from '../data/progress.js';

const COLOR_SRC = 'assets/approved/ui/worldmap_color.jpg';
const DARK_SRC = 'assets/approved/ui/worldmap_dark.jpg';
export const MAP_W = 1672;
export const MAP_H = 941;

// 章ごとの場所（地図の画素。cx, cy：中心、rx, ry：楕円の半径）。地図の絵に合わせて決めた
export const REGIONS = {
  1: { cx: 210, cy: 800, rx: 250, ry: 160, label: 'はじまりの村' },
  2: { cx: 240, cy: 480, rx: 200, ry: 105, label: '城下町' },
  3: { cx: 180, cy: 250, rx: 175, ry: 125, label: '王国の城' },
  4: { cx: 580, cy: 585, rx: 240, ry: 115, label: '港町' },
  5: { cx: 950, cy: 655, rx: 255, ry: 195, label: '要塞都市' },
  6: { cx: 1420, cy: 565, rx: 275, ry: 200, label: '砂漠の古代遺跡' },
  7: { cx: 1420, cy: 300, rx: 245, ry: 140, label: '聖なる都' },
  8: { cx: 690, cy: 245, rx: 185, ry: 125, label: '魔法都市' },
  9: { cx: 1010, cy: 135, rx: 225, ry: 125, label: '王都' },
  10: { cx: 1440, cy: 95, rx: 255, ry: 115, label: '天空の聖域' },
};

const cache = {};
function load(src) {
  if (cache[src]) return cache[src];
  cache[src] = new Promise((resolve) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = () => resolve(null); im.src = src; });
  return cache[src];
}
export function preloadWorldMap() { load(COLOR_SRC); load(DARK_SRC); }

export const isConquered = (p, ch) => { const last = ch.stages[ch.stages.length - 1]; return !!(p.stages[last] && p.stages[last].cleared); };
const isOpen = (p, ch) => isStageOpen(p, ch.stages[0]); // いま攻めている（入れる）章

// canvas に地図を描き、labels に章の名前札を並べる
export async function renderWorldMap(p, canvas, labels, countEl) {
  const done = CHAPTERS.filter((c) => isConquered(p, c));
  countEl.textContent = `制圧した国　${done.length} / ${CHAPTERS.length}`;
  labels.innerHTML = '';
  for (const c of CHAPTERS) {
    const r = REGIONS[c.id]; if (!r) continue;
    const el = document.createElement('div');
    const got = isConquered(p, c); const now = !got && isOpen(p, c);
    el.className = 'worldLabel' + (got ? ' got' : now ? ' now' : ' unknown');
    el.style.left = (r.cx / MAP_W * 100) + '%';
    el.style.top = ((r.cy + r.ry * 0.5) / MAP_H * 100) + '%';
    el.innerHTML = `<b>第${c.id}章</b><span>${got ? r.label + ' <i>✓</i>' : now ? r.label : '？？？'}</span>${now ? '<small>侵略中</small>' : ''}`;
    labels.appendChild(el);
  }
  const [color, dark] = await Promise.all([load(COLOR_SRC), load(DARK_SRC)]);
  const ctx = canvas.getContext('2d');
  canvas.width = MAP_W; canvas.height = MAP_H;
  if (!color || !dark) { ctx.fillStyle = '#1a1040'; ctx.fillRect(0, 0, MAP_W, MAP_H); return; }
  if (done.length >= CHAPTERS.length) { ctx.drawImage(color, 0, 0, MAP_W, MAP_H); return; }
  ctx.drawImage(dark, 0, 0, MAP_W, MAP_H);
  if (!done.length) return;
  // 制圧した場所の形（ぼかした楕円）を作り、その形で色つきの地図を切り抜いて重ねる
  const m = document.createElement('canvas'); m.width = MAP_W; m.height = MAP_H;
  const mc = m.getContext('2d');
  mc.filter = 'blur(26px)';
  mc.fillStyle = '#fff';
  for (const c of done) { const r = REGIONS[c.id]; mc.beginPath(); mc.ellipse(r.cx, r.cy, r.rx * 0.92, r.ry * 0.92, 0, 0, Math.PI * 2); mc.fill(); }
  mc.filter = 'none';
  mc.globalCompositeOperation = 'source-in';
  mc.drawImage(color, 0, 0, MAP_W, MAP_H);
  ctx.drawImage(m, 0, 0);
}
