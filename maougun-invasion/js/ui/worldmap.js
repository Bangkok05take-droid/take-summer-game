// 全体マップ（2026-11-29・ユーザー支給の絵）。
// 色つきの地図（worldmap_color）と、同じ構図のシルエットの地図（worldmap_dark）を重ねる。
// 制圧した章（その章の最後のステージをクリア）の場所だけ、ふちをぼかした楕円で色つきの地図を見せる。
// 2026-12-02：地図を新しい絵に差し替え。ゲームクリア（全10章を制圧）後は「魔王軍が世界を侵略した地図」（worldmap_conquered）を出す。
import { CHAPTERS, CHAPTER_ARENA } from '../data/stages.js';
import { isStageOpen, completeDone, allComplete } from '../data/progress.js';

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

// 決戦場（2026-12-17）：北西の火山のふもとの高原。いつでも入れる（友達との対戦）
export const ARENA = { cx: 480, cy: 165, rx: 150, ry: 95, label: '決戦場' };
function arenaLabel(labels, onPick, hitOnly) {
  const el = document.createElement('div'); const r = ARENA;
  if (hitOnly) { // 完全制覇の地図：名前札は出さず、見えない当たり判定だけ
    el.className = 'worldHit'; el.style.left = ((r.cx - r.rx * 0.6) / MAP_W * 100) + '%'; el.style.top = ((r.cy - r.ry * 0.6) / MAP_H * 100) + '%';
    el.style.width = (r.rx * 1.2 / MAP_W * 100) + '%'; el.style.height = (r.ry * 1.2 / MAP_H * 100) + '%';
  } else {
    el.className = 'worldLabel arena tap'; el.style.left = (r.cx / MAP_W * 100) + '%'; el.style.top = ((r.cy + r.ry * 0.5) / MAP_H * 100) + '%';
    el.innerHTML = '<b>対戦</b><span>決戦場</span><small>友達と対戦</small>';
  }
  el.dataset.chapter = 'arena';
  if (onPick) el.addEventListener('click', () => onPick(CHAPTER_ARENA));
  labels.appendChild(el);
}

const cache = {};
function load(src) {
  if (cache[src]) return cache[src];
  cache[src] = new Promise((resolve) => { const im = new Image(); im.onload = () => resolve(im); im.onerror = () => resolve(null); im.src = src; });
  return cache[src];
}
export function preloadWorldMap() { load(COLOR_SRC); load(DARK_SRC); }

// 章コンプリートで魔王軍の街になる場所（2026-12-09）。魔王軍版の地図（worldmap_conquered・構図が少し違う）から、街ごとにずれ（dx, dy）を直して切り出す
//   cx, cy, rx, ry：街の建物のまわり（地図 1536×864 の画素）
export const TOWNS = {
  1: { cx: 175, cy: 640, rx: 130, ry: 95, dx: -48, dy: 60 },
  2: { cx: 180, cy: 455, rx: 150, ry: 70, dx: 12, dy: 32 },
  3: { cx: 165, cy: 265, rx: 110, ry: 75, dx: -4, dy: 12 },
  4: { cx: 560, cy: 345, rx: 150, ry: 80, dx: 4, dy: 20 },
  5: { cx: 820, cy: 590, rx: 200, ry: 110, dx: 56, dy: -4 },
  6: { cx: 1255, cy: 515, rx: 200, ry: 95, dx: -52, dy: 12 },
  7: { cx: 1110, cy: 350, rx: 125, ry: 85, dx: -28, dy: -4 },
  8: { cx: 1300, cy: 275, rx: 135, ry: 85, dx: 8, dy: 0 },
  9: { cx: 925, cy: 195, rx: 200, ry: 90, dx: -24, dy: -8 },
  10: { cx: 1215, cy: 78, rx: 170, ry: 70, dx: 40, dy: 4 },
};
export const isConquered = (p, ch) => { const last = ch.stages[ch.stages.length - 1]; return !!(p.stages[last] && p.stages[last].cleared); };
const isOpen = (p, ch) => isStageOpen(p, ch.stages[0]); // いま攻めている（入れる）章

// canvas に地図を描き、labels に章の名前札を並べる
// onPick(章)：入れる章（色がついた章）の札をタップすると、その章のステージ選択へ（2026-12-09）
export async function renderWorldMap(p, canvas, labels, countEl, onPick = null) {
  const done = CHAPTERS.filter((c) => isConquered(p, c));
  labels.innerHTML = '';
  // 全10章コンプリート（全ステージ★3）：魔王軍が侵略した世界の地図（名前札は出さない）。2026-12-09：全編クリアから変更
  if (allComplete(p)) {
    countEl.textContent = '完全制覇！ 魔王軍の世界';
    // 名前札は出さないが、街のあたりをタップするとその章へ飛べる（見えない当たり判定）
    if (onPick) for (const c of CHAPTERS) { const r = REGIONS[c.id]; if (!r) continue;
      const el = document.createElement('div'); el.className = 'worldHit'; el.dataset.chapter = c.id;
      el.style.left = ((r.cx - r.rx * 0.6) / MAP_W * 100) + '%'; el.style.top = ((r.cy - r.ry * 0.6) / MAP_H * 100) + '%';
      el.style.width = (r.rx * 1.2 / MAP_W * 100) + '%'; el.style.height = (r.ry * 1.2 / MAP_H * 100) + '%';
      el.addEventListener('click', () => onPick(c)); labels.appendChild(el); }
    arenaLabel(labels, onPick, true);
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
    const comp = completeDone(p, c.id);
    el.className = 'worldLabel' + (comp ? ' comp' : got ? ' got' : now ? ' now' : ' unknown');
    el.style.left = (r.cx / MAP_W * 100) + '%';
    el.style.top = ((r.cy + r.ry * 0.5) / MAP_H * 100) + '%';
    el.innerHTML = `<b>第${c.id}章</b><span>${got ? r.label + (comp ? ' <i>★</i>' : ' <i>✓</i>') : now ? r.label : '？？？'}</span>${now ? '<small>侵略中</small>' : comp ? '<small>魔王軍の街</small>' : ''}`;
    el.dataset.chapter = c.id;
    if (onPick && (got || now)) { el.classList.add('tap'); el.addEventListener('click', () => onPick(c)); }
    labels.appendChild(el);
  }
  arenaLabel(labels, onPick, false);
  const [color, dark] = await Promise.all([load(COLOR_SRC), load(DARK_SRC)]);
  const ctx = canvas.getContext('2d');
  canvas.width = MAP_W; canvas.height = MAP_H;
  if (!color || !dark) { ctx.fillStyle = '#1a1040'; ctx.fillRect(0, 0, MAP_W, MAP_H); return; }
  ctx.drawImage(dark, 0, 0, MAP_W, MAP_H);
  // 2026-12-04：その章に足を踏み入れたら（最初のステージに挑めるようになったら）色がつく。制圧の前から明るくなる
  const lit = CHAPTERS.filter((c) => isConquered(p, c) || isOpen(p, c));
  // 2026-12-03：都市のまわりの土地にも色がつくように、地図全体を章ごとの「なわばり」に分ける。
  //   各点を、いちばん近い章（楕円の大きさで割った距離）のものとし、制圧した章のなわばりを白く塗ってから、ぼかしてふちをなじませる
  const m = document.createElement('canvas'); m.width = MAP_W; m.height = MAP_H;
  const mc = m.getContext('2d');
  const G = 8; const gw = Math.ceil(MAP_W / G); const gh = Math.ceil(MAP_H / G);
  const small = document.createElement('canvas'); small.width = gw; small.height = gh;
  const sc = small.getContext('2d'); const img = sc.createImageData(gw, gh);
  const ids = [...Object.keys(REGIONS).map(Number), 'arena']; const got = new Set([...lit.map((c) => c.id), 'arena']); // 決戦場のあたりはいつも色つき
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const x = gx * G + G / 2; const y = gy * G + G / 2; let best = Infinity; let who = 0;
    for (const id of ids) { const r = id === 'arena' ? ARENA : REGIONS[id]; const d = ((x - r.cx) / r.rx) ** 2 + ((y - r.cy) / r.ry) ** 2; if (d < best) { best = d; who = id; } }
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
  // 章コンプリートの街：魔王軍版の地図から街のまわりだけを重ねる（まわりの地形はそのまま）
  const towns = CHAPTERS.filter((c) => completeDone(p, c.id) && TOWNS[c.id]);
  if (towns.length) {
    const conq = await load(CONQ_SRC);
    if (conq) for (const c of towns) {
      const t = TOWNS[c.id];
      const tm = document.createElement('canvas'); tm.width = MAP_W; tm.height = MAP_H; const tc = tm.getContext('2d');
      tc.filter = 'blur(20px)'; tc.fillStyle = '#fff'; tc.beginPath(); tc.ellipse(t.cx, t.cy, t.rx, t.ry, 0, 0, Math.PI * 2); tc.fill(); tc.filter = 'none';
      tc.globalCompositeOperation = 'source-in'; tc.drawImage(conq, -t.dx, -t.dy, MAP_W, MAP_H);
      ctx.drawImage(tm, 0, 0);
    }
  }
}
