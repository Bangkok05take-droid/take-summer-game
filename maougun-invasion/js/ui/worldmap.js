// 全体マップ（2026-11-29・ユーザー支給の絵）。
// 色つきの地図（worldmap_color）と、同じ構図のシルエットの地図（worldmap_dark）を重ねる。
// 制圧した章（その章の最後のステージをクリア）の場所だけ、ふちをぼかした楕円で色つきの地図を見せる。
// 2026-12-02：地図を新しい絵に差し替え。ゲームクリア（全10章を制圧）後は「魔王軍が世界を侵略した地図」（worldmap_conquered）を出す。
import { CHAPTERS } from '../data/stages.js';
import { isStageOpen } from '../data/progress.js';

const COLOR_SRC = 'assets/approved/ui/worldmap_color.jpg';
const DARK_SRC = 'assets/approved/ui/worldmap_dark.jpg';
const CONQ_SRC = 'assets/approved/ui/worldmap_conquered.jpg';
export const MAP_W = 1536;
export const MAP_H = 864;

// 章ごとの場所（地図の画素。cx, cy：中心、rx, ry：楕円の半径）。地図の絵に合わせて決めた
export const REGIONS = {
  1: { cx: 170, cy: 665, rx: 200, ry: 125, label: 'はじまりの村' },
  2: { cx: 190, cy: 450, rx: 185, ry: 95, label: '城下町' },
  3: { cx: 165, cy: 270, rx: 145, ry: 100, label: '王国の城' },
  4: { cx: 565, cy: 370, rx: 185, ry: 125, label: '港町' },
  5: { cx: 820, cy: 615, rx: 265, ry: 170, label: '要塞都市' },
  6: { cx: 1265, cy: 525, rx: 265, ry: 140, label: '砂漠の古代遺跡' },
  7: { cx: 1110, cy: 350, rx: 155, ry: 100, label: '聖なる都' },
  8: { cx: 1300, cy: 265, rx: 165, ry: 110, label: '魔法都市' },
  9: { cx: 925, cy: 205, rx: 255, ry: 105, label: '王都' },
  10: { cx: 1210, cy: 70, rx: 235, ry: 85, label: '天空の聖域' },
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
  labels.innerHTML = '';
  // ゲームクリア後：魔王軍が侵略した世界の地図（名前札は出さない）
  if (done.length >= CHAPTERS.length) {
    countEl.textContent = '世界征服 達成！';
    const conq = await load(CONQ_SRC);
    const ctx = canvas.getContext('2d'); canvas.width = MAP_W; canvas.height = MAP_H;
    if (conq) ctx.drawImage(conq, 0, 0, MAP_W, MAP_H); else { const c = await load(COLOR_SRC); if (c) ctx.drawImage(c, 0, 0, MAP_W, MAP_H); }
    return;
  }
  countEl.textContent = `制圧した国　${done.length} / ${CHAPTERS.length}`;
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
  ctx.drawImage(dark, 0, 0, MAP_W, MAP_H);
  // 2026-12-04：その章に足を踏み入れたら（最初のステージに挑めるようになったら）色がつく。制圧の前から明るくなる
  const lit = CHAPTERS.filter((c) => isConquered(p, c) || isOpen(p, c));
  if (!lit.length) return;
  // 2026-12-03：都市のまわりの土地にも色がつくように、地図全体を章ごとの「なわばり」に分ける。
  //   各点を、いちばん近い章（楕円の大きさで割った距離）のものとし、制圧した章のなわばりを白く塗ってから、ぼかしてふちをなじませる
  const m = document.createElement('canvas'); m.width = MAP_W; m.height = MAP_H;
  const mc = m.getContext('2d');
  const G = 8; const gw = Math.ceil(MAP_W / G); const gh = Math.ceil(MAP_H / G);
  const small = document.createElement('canvas'); small.width = gw; small.height = gh;
  const sc = small.getContext('2d'); const img = sc.createImageData(gw, gh);
  const ids = Object.keys(REGIONS).map(Number); const got = new Set(lit.map((c) => c.id));
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const x = gx * G + G / 2; const y = gy * G + G / 2; let best = Infinity; let who = 0;
    for (const id of ids) { const r = REGIONS[id]; const d = ((x - r.cx) / r.rx) ** 2 + ((y - r.cy) / r.ry) ** 2; if (d < best) { best = d; who = id; } }
    if (got.has(who)) { const k = (gy * gw + gx) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = img.data[k + 3] = 255; }
  }
  sc.putImageData(img, 0, 0);
  mc.filter = 'blur(18px)';
  mc.imageSmoothingEnabled = true;
  mc.drawImage(small, 0, 0, MAP_W, MAP_H);
  mc.filter = 'none';
  mc.globalCompositeOperation = 'source-in';
  mc.drawImage(color, 0, 0, MAP_W, MAP_H);
  ctx.drawImage(m, 0, 0);
}
