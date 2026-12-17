/* 戦闘以外の画面：ステージ選択・会話・戦利品・ユニット解放・強化 */
import { tr, isEn } from '../core/i18n.js';
import { SKIN } from '../data/skin.js';
import { sound } from '../core/sound.js';
import { STAGES, CHAPTER1, CHAPTERS, CHAPTER_EX, CHAPTER_ARENA } from '../data/stages.js';
import { UNITS, BOSSES, UNIT_ORDER, BOSS_ORDER, ATTACK_TYPES, EVOLUTIONS, ALL_DEMONS } from '../data/units.js';
import { HUMANS } from '../data/humans.js';
import { enemiesOf, reconLine, reconTips } from '../data/recon.js';
import { UNIT_DESC, FORM2_DESC, FORM2_SPECIAL, FORM3_DESC, evolveDesc, BOSS_SKILL_DESC } from '../data/unitinfo.js';
import {
  UPGRADES, UPGRADE_GROUPS, unitLevelCost, levelCostFor, MAX_UNIT_LEVEL, resolveUnit, isStageOpen, nextStage, lordLevel,
  slotsFor, slotUnlockLv, normalizeFormation, canForm, MAX_UNIT_SLOTS, MAX_BOSS_SLOTS, SLOTS,
  crystalDone, evolutionChoices, evolveTierCap, EVOLVE_NEED, evolveLevelFor, canEvolveNow, evolveCapFor, branchSwitchTarget, BRANCH_SWITCH_COST,
  starTarget, chapterStars, completeDone, COMPLETE_REWARDS,
} from '../data/progress.js';
import { Renderer } from '../render/renderer.js';
import { sortUnits, getSort, groupOf, GROUP_LABEL, SORT_LABEL } from '../data/sorting.js';
import { drawPortrait } from '../render/shapes.js';
import { getImage, preload } from '../render/images.js';

const $ = (id) => document.getElementById(id);
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------- ステージ選択 ----------
// 地図の上の位置（%）：左下の見張り小屋から、右上の村の広場へ
// 地図の上の位置（%）。章ごとに3つ

// ch：表示する章（CHAPTERS の1つ）。onChapter(ch)：章のタブを押したとき
// ステージ選択（2026-12-05・全章共通テンプレート）。素材は assets/approved/ui/select（文字なしの絵）、文字はゲームのデータから重ねる。
// 座標は 1536×864 基準（layout.json）。画面は 960×540 なので CSS 側で 0.625 倍する（--k）。表示とタップは同じ座標
const SEL = 'assets/approved/ui/select/';
const CARD = { // 状態ごとの大きさと、カードの中の文字・バッジの位置（カードの左上からの割合。preview.html と layout.json の座標差）
  cleared: { w: 291, h: 268, id: [0.38, 42], nm: [0.578, 31], st: { x: 0.141, y: 0.701, w: 0.722 } },
  next: { w: 328, h: 306, id: [0.373, 48], nm: [0.559, 36], st: { x: 0.134, y: 0.686, w: 0.741 } },
  locked: { w: 275, h: 257, id: [0.377, 37], nm: [0.576, 29], st: { x: 0.116, y: 0.70, w: 0.771 } },
};
// 面数ごとのカードの中心（1536×864 基準）と倍率。3面は参考配置どおり
const LAYOUT = {
  1: { x: [768], y: [470], s: 1 },
  2: { x: [500, 1036], y: [440, 490], s: 1 },
  3: { x: [332.5, 786, 1262.5], y: [430, 497, 446.5], s: 1 },
  4: { x: [228, 596, 964, 1318], y: [432, 500, 432, 500], s: 0.86 },
  5: { x: [166, 467, 768, 1069, 1370], y: [430, 500, 430, 500, 430], s: 0.74 },
};
export function renderSelect(p, onPick, ch = CHAPTER1, onChapter = null) {
  $('selChap').textContent = ch.arena ? '決戦場' : ch.special ? '特別' : `第${ch.id}章`;
  $('scSelect').classList.toggle('arena', !!ch.arena); // 決戦場：専用の背景の絵（2026-12-17）
  $('selChapName').textContent = ch.name;
  { // 章の星の合計・コンプリート（2026-12-09）
    const cs = ch.special || ch.arena ? null : chapterStars(p, ch); const el = $('selChapStars');
    el.hidden = !cs || !cs.max;
    if (cs && cs.max) { el.innerHTML = completeDone(p, ch.id) ? '<b>COMPLETE</b>' : `★ ${cs.got}<small>/${cs.max}</small>`; el.classList.toggle('done', completeDone(p, ch.id)); }
  }
  { // 章の帯に収まるように、長い題名は文字を小さく（帯の文字の幅 537・基準 50）
    const t = tr($('selChap').textContent) + '　' + tr(ch.name);
    const n = isEn() ? t.length * 0.56 : [...t].length; // 英語は1文字がおよそ半分の幅
    $('selChap').parentElement.style.fontSize = `calc(var(--k) * ${Math.min(50, 520 / n)})`;
  }
  // 章タブ：通常／選択中／特別。未解放は通常の絵に鍵
  const tabs = $('chapTabs'); tabs.innerHTML = '';
  // 「特別」（壊滅した町）はイベントのあとだけ出す。オルドを仲間にしたあとは出さない（2026-12-09）
  const ruinEv = p.events && p.events.ruin;
  const ruinOpen = !!(ruinEv && ruinEv.done && !ruinEv.recruited);
  for (const c of ruinOpen ? [...CHAPTERS, CHAPTER_ARENA, CHAPTER_EX] : [...CHAPTERS, CHAPTER_ARENA]) { // 決戦場は第10章のとなり（2026-12-17）
    const on = c === ch; const open = c.special || c.arena || isStageOpen(p, c.stages[0]);
    const kind = on ? 'selected' : c.special || c.arena ? 'special' : 'normal';
    const t = document.createElement('button'); t.type = 'button'; t.className = `chapTab ${kind}` + (on ? ' on' : '') + (c.special ? ' special' : '') + (c.arena ? ' arena' : '') + (open ? '' : ' locked'); t.dataset.chapter = c.id;
    const label = c.arena ? '決戦場' : c.special ? '特別' : `第${c.id}章`;
    t.innerHTML = `<img src="${SEL}tab-${kind}.png" alt=""><span class="tl">${label}</span>` + (open ? '' : `<img class="lk" src="${SEL}lock.png" alt="">`);
    t.disabled = !open; t.setAttribute('aria-label', label + (open ? '' : '（未解放）'));
    if (onChapter) t.addEventListener('click', () => { if (!on) sound.play('page'); onChapter(c); }); // 章の切りかえ
    tabs.appendChild(t);
  }
  $('selStones').textContent = p.stones;
  $('selLord').textContent = lordLevel(p);
  const ids = ch.stages;
  const lay = LAYOUT[Math.min(5, ids.length)] || LAYOUT[3];
  const map = $('stageMap'); map.innerHTML = '';
  if (ch.arena) { // 決戦場：カードは1枚だけ。押すと対戦メニュー（2026-12-17）
    const d = CARD.next; const w = d.w; const h = d.h; const x = LAYOUT[1].x[0] - w / 2; const y = LAYOUT[1].y[0] - h / 2;
    const g = document.createElement('img'); g.className = 'glowNext'; g.alt = ''; g.src = SEL + 'glow-next.png';
    g.style.cssText = `--x:${x - 32};--y:${y - 32};--w:${w + 64};--h:${h + 64}`; map.appendChild(g);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'node next arenaCard'; b.dataset.stage = 'arena';
    b.style.cssText = `--x:${x};--y:${y};--w:${w};--h:${h};--s:1`;
    b.innerHTML = `<img class="frame" src="${SEL}card-next.png" alt=""><span class="id" style="top:${d.id[0] * 100}%;font-size:calc(var(--k) * ${d.id[1]})">決戦場</span><span class="nm" style="top:${d.nm[0] * 100}%;font-size:calc(var(--k) * ${d.nm[1]})">友達と対戦</span><span class="exSt">スマホ2台で対戦</span>`;
    b.setAttribute('aria-label', '決戦場・友達と対戦');
    b.addEventListener('click', () => onPick('arena'));
    map.appendChild(b);
    return;
  }
  const next = nextStage(p);
  const ruin = p.events && p.events.ruin;
  const info = ids.map((id, i) => {
    const rec = p.stages[id]; const open = isStageOpen(p, id); const cleared = !!(rec && rec.cleared);
    const isNext = id === 'ex-1' ? !(ruin && ruin.recruited) : id === next;
    const state = isNext && open ? 'next' : cleared || (id === 'ex-1' && open) ? 'cleared' : open ? 'next' : 'locked';
    return { id, i, rec, open, cleared, state, cx: lay.x[i], cy: lay.y[i] };
  });
  const S = lay.s;
  // 進行ルート：カードの中心どうしを結ぶ（到達ずみ＝実線／まだ＝点線をタイル描画）。区間の真ん中に光る点
  for (let i = 0; i < info.length - 1; i++) {
    const a = info[i]; const b = info[i + 1]; const done = a.cleared;
    const dx = b.cx - a.cx; const dy = b.cy - a.cy; const len = Math.hypot(dx, dy); const ang = Math.atan2(dy, dx) * 180 / Math.PI;
    const r = document.createElement('i'); r.className = 'route ' + (done ? 'reached' : 'locked');
    r.style.cssText = `--x:${a.cx};--y:${a.cy};--len:${len};transform:rotate(${ang}deg)`;
    map.appendChild(r);
    const n = document.createElement('img'); n.className = 'routeNode'; n.alt = ''; n.src = SEL + 'route-node.svg';
    const ns = done ? 36 : 27; n.style.cssText = `--x:${(a.cx + b.cx) / 2 - ns / 2};--y:${(a.cy + b.cy) / 2 - ns / 2};--s:${ns}`;
    map.appendChild(n);
  }
  for (const c of info) {
    const st = STAGES[c.id]; const d = CARD[c.state];
    const w = d.w * S; const h = d.h * S; const x = c.cx - w / 2; const y = c.cy - h / 2;
    const status = c.id === 'ex-1' ? (ruin && ruin.recruited ? 'オルド加入ずみ' : '再戦できる') : c.cleared ? 'クリア済み' : c.state === 'next' ? 'つぎの挑戦' : '未解放';
    if (c.state === 'next') { // 次の挑戦のカードの背面の光（上下左右32の余白）
      const g = document.createElement('img'); g.className = 'glowNext'; g.alt = ''; g.src = SEL + 'glow-next.png';
      g.style.cssText = `--x:${x - 32 * S};--y:${y - 32 * S};--w:${w + 64 * S};--h:${h + 64 * S}`;
      map.appendChild(g);
    }
    const b = document.createElement('button'); b.type = 'button';
    b.className = 'node ' + c.state + (c.cleared ? ' cleared' : '') + (c.id === next ? ' next' : '') + (c.open ? '' : ' locked') + (st.boss ? ' boss' : '');
    b.dataset.stage = c.id;
    b.style.cssText = `--x:${x};--y:${y};--w:${w};--h:${h};--s:${S}`;
    const label = c.id === 'ex-1' ? '特別' : c.id;
    // 長い面名は小さく（8文字まで基準の大きさ。それより長いと縮め、2行まで）
    const len = [...st.name].length; const nmSize = d.nm[1] * S * (len <= 7 ? 1 : len <= 9 ? 0.9 : 0.84) * (S < 0.8 && len > 7 ? 1.06 : 1); // 長い面名は少し小さくし、2行に分ける
    const badge = c.id === 'ex-1' ? '' : `<img class="badge" src="${SEL}status-${c.cleared ? 'cleared' : c.state}.png" alt="" style="left:${d.st.x * 100}%;top:${d.st.y * 100}%;width:${d.st.w * 100}%">`;
    b.innerHTML = `<img class="frame" src="${SEL}card-${c.state}.png" alt="">`
      + `<span class="id" style="top:${d.id[0] * 100}%;font-size:calc(var(--k) * ${d.id[1] * S})">${label}${st.boss ? '<b class="bossTag">BOSS</b>' : ''}</span>`
      + `<span class="nm" style="top:${d.nm[0] * 100}%;font-size:calc(var(--k) * ${nmSize})">${st.name}</span>`
      + badge + (c.id === 'ex-1' ? `<span class="exSt">${status}</span>` : '')
      + (starTarget(c.id) && c.cleared ? `<span class="cardStars" style="font-size:calc(var(--k) * ${38 * S})">${starsHtml((c.rec && c.rec.stars) || 0)}${(c.rec && c.rec.stars >= 3 && c.rec.bestTime != null) ? `<span class="cardBest">ベスト ${fmtTime(c.rec.bestTime)}</span>` : ''}</span>` : ''); // ★3なら、その下にベストタイム（2026-12-11） // 星評価（2026-12-09）
    b.disabled = !c.open;
    b.setAttribute('aria-label', `${c.id} ${st.name}${st.boss ? '（ボス）' : ''}・${status}`);
    if (c.cleared && c.rec.bestTime) b.title = `最速 ${fmtTime(c.rec.bestTime)}`; // 最速タイムは長押し・マウスを重ねると見える
    b.addEventListener('click', () => onPick(c.id));
    map.appendChild(b);
  }
}

// ---------- 会話 ----------
// 大魔王は左、ほかは右（2026-11-25：人間の話し手も右に。右向きの絵は左右反転して大魔王のほうを向かせる）
const SIDE = { ord: 'right', lord: 'left', aide: 'right' };
const HUMAN_SPEAKERS = ['take', 'sai', 'tiw', 'mot', 'waan', 'koi', 'yanai', '門番', '商人', '警備隊長', '王国兵', '王国騎士', '国王', '港の警備兵', '港の守備隊長', '海兵', '兵器技師', '人間軍兵士', '人間軍技師', '重装兵団長', '要塞司令官', '古代王', '聖騎士', '聖騎士団長', '自警団', '自警団長', '守備兵', '王国軍', '人間軍魔法使い', '魔導士団長', '大魔導士', '人間軍指揮官', '王国軍指揮官', '人間軍総司令官', '天空の守護兵', '天空の指揮官', '聖竜', '天空の守護者', 'マスター・ヤナイ', 'たけ', 'サイ'];

export class TalkPlayer {
  constructor() {
    preload(Object.values(SKIN.portraits));
    preload(Object.entries(SKIN.ui || {}).filter(([k]) => k.startsWith('loot_')).map(([, v]) => v));
    this.lines = []; this.i = 0; this.done = null;
    $('scTalk').addEventListener('click', (ev) => { if (ev.target.id !== 'btnSkip') this.next(); });
    $('btnSkip').addEventListener('click', (ev) => { ev.stopPropagation(); this.finish(); });
  }
  get active() { return !$('scTalk').hidden; }
  play(lines, bg, done, opts = {}) { // opts.bgm：この会話の BGM（無ければ背景で決める：祠＝祠の曲・壊滅した町＝特殊イベントの曲）
    if (!lines || !lines.length) { done(); return; }
    this.lines = lines; this.i = 0; this.done = done;
    // 場面ごと（地の文で区切る）に、人間が出てくるかどうか
    this.seg = []; this.segHuman = []; let sg = 0;
    lines.forEach((x, i) => { if (x.who === 'narr' && i > 0) sg++; this.seg[i] = sg; if (HUMAN_SPEAKERS.includes(x.who)) this.segHuman[sg] = true; });
    this.lastSeg = -1;
    this.shown = { left: null, right: null };
    $('talkBg').className = 'talkBg ' + (bg || 'field');
    const img = SKIN.images.talkBg[bg || 'field'];
    $('talkBg').style.backgroundImage = img ? `url("${img}")` : '';
    $('talkBg').style.backgroundSize = img ? 'cover' : '';
    $('talkBg').style.backgroundPosition = img ? 'center' : '';
    for (const id of ['ptLeft', 'ptRight']) { const c = $(id); c.getContext('2d').clearRect(0, 0, c.width, c.height); c.hidden = true; }
    $('scTalk').hidden = false;
    // 封印の祠の会話（大魔王と側近）は専用の BGM。終わったら、それまでの曲に戻す（2026-12-04）
    this.prevBgm = undefined;
    const bgm = opts.bgm || (bg === 'shrine' ? 'assets/bgm/bgm_shrine.mp3' : bg === 'ruin' ? 'assets/bgm/bgm_event.mp3' : null); // 2026-12-05：特殊イベントの曲
    if (bgm) { this.prevBgm = sound.bgmSrc; sound.playBgm(bgm); }
    this.show();
  }
  show() {
    const l = this.lines[this.i];
    const who = SKIN.speakers[l.who] ?? l.who;
    const box = $('talkBox');
    box.classList.toggle('narr', l.who === 'narr');
    $('talkWho').textContent = who;
    $('talkWho').classList.toggle('human', HUMAN_SPEAKERS.includes(l.who));
    $('talkText').textContent = l.text;
    // 演出（台詞は変えない）：absorb＝発光と魔力の放出／quake＝画面の振動
    { const sc = $('scTalk'); sc.classList.remove('fx-absorb', 'fx-quake'); if (l.fx) { void sc.offsetWidth; sc.classList.add('fx-' + l.fx); if (l.fx === 'absorb') sound.play('glow'); if (l.fx === 'quake') sound.play('quake'); } } // 演出の音（第4弾）
    if (l.revive) this.revived = true;
    { const sg = this.seg[this.i];
      if (sg !== this.lastSeg) { // 場面が変わったら（地の文から）、前の場面の顔を片づける
        for (const id of ['ptLeft', 'ptRight']) { const c = $(id); c.getContext('2d').clearRect(0, 0, c.width, c.height); c.hidden = true; }
        this.shown = { left: null, right: null }; this.lastSeg = sg;
      } }
    if (l.who !== 'narr') {
      // 2026-12-04：人間は左。人間が出てくる会話では、大魔王（と魔王軍）は右に回る。魔王軍だけの会話は今までどおり（大魔王が左）
      const isHuman = HUMAN_SPEAKERS.includes(l.who);
      const sg = this.seg[this.i];
      const side = isHuman ? 'left' : this.segHuman[sg] ? 'right' : (SIDE[l.who] || 'left');
      const c = side === 'left' ? $('ptLeft') : $('ptRight');
      // 完全復活（エンディング）：revive の付いた行から、大魔王の顔を復活後の絵に（this.revived は TalkPlayer の外から戻す）
      const revived = l.who === 'lord' && this.revived && SKIN.portraits.lord_revived;
      const key = l.who + ':' + (revived ? 'revived' : (l.face || 'normal'));
      if (this.shown[side] !== key) {
        const src = revived ? SKIN.portraits.lord_revived : SKIN.portraits[`${l.who}_${l.face || 'normal'}`] || SKIN.portraits[`${l.who}_normal`] || SKIN.portraits[l.who];
        const img = getImage(src);
        const g = c.getContext('2d');
        const flip = side === 'right' && (isHuman || l.who === 'lord'); // 右向きの絵（人間・大魔王）を右側に置くときは反転して内側を向かせる
        if (img) { g.clearRect(0, 0, c.width, c.height); g.save(); if (flip) { g.translate(c.width, 0); g.scale(-1, 1); } g.drawImage(img, 0, 0, c.width, c.height); g.restore(); this.shown[side] = key; }
        else { drawPortrait(g, l.who, l.face, c.width, c.height); this.shown[side] = src ? null : key; } // 読み込み中なら次の行で描き直す
      }
      c.hidden = false;
      // 表情（仮）：その表情の立ち絵が無いときは、通常の絵のまま動きと色で表す（絵は変えない）
      const face = l.face || 'normal';
      const hasFace = !!SKIN.portraits[`${l.who}_${face}`] || !!revived; // 復活後は表情の動きを付けない
      c.classList.remove('face-angry', 'face-happy', 'face-sad');
      if (face !== 'normal' && !hasFace) { void c.offsetWidth; c.classList.add('face-' + face); }
      $('ptLeft').classList.toggle('dim', side !== 'left');
      $('ptRight').classList.toggle('dim', side !== 'right');
    }
  }
  next() {
    if (!this.active) return;
    sound.play('talk');
    this.i++;
    if (this.i >= this.lines.length) this.finish(); else this.show();
  }
  finish() {
    if (!this.active) return;
    $('scTalk').hidden = true;
    if (this.prevBgm !== undefined) { sound.playBgm(this.prevBgm); this.prevBgm = undefined; }
    const d = this.done; this.done = null;
    if (d) d();
  }
}

// ---------- 戦利品 ----------
// 戦闘結果の報酬（2026-11-27：戦利品の画面を廃止して結果画面に統合）。魔界石を大きく、起きたことだけを目立つように
// 星3つ（取った数だけ金色）
export const starsHtml = (n, cls = '') => `<span class="stars ${cls}" aria-label="星${n}">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}">★</i>`).join('')}</span>`;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const mmssCC = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`; // ベストタイム用（0.01秒まで）
export function renderRewards(stageId, res, win, p) {
  $('resStones').innerHTML = `<span>獲得した魔界石</span><b>+${res.stones}</b>`;
  // 星評価（2026-12-09）：今回の星・最高の星・次の星の目標
  const tg = starTarget(stageId); const box = $('resStars');
  if (win && tg && res.stars) {
    const best = (p.stages[stageId] && p.stages[stageId].stars) || res.stars;
    const nextT = res.stars >= 3 ? null : res.stars === 2 ? tg[1] : tg[0];
    box.innerHTML = starsHtml(res.stars, 'starsBig') + `<p>${res.stars > (res.starsBefore || 0) && res.starsBefore ? '<b class="new">評価アップ！</b> ' : ''}${best > res.stars ? `最高 ${starsHtml(best)}　` : ''}`
      + (nextT ? `つぎの★${res.stars + 1}：${mmss(nextT)} 以内にクリア` : res.bestTime != null ? '' : '最高評価！') + `</p>`;
    // タイムアタック（2026-12-11）：★3をとったステージは、ベストタイムを出す。更新したら「ベストタイム更新！」
    if (res.bestTime != null) box.innerHTML += `${res.bestNew ? '<p class="ta"><b class="new best">ベストタイム更新！</b></p>' : ''}<p class="ta"><span>ベストタイム</span> <b class="bt">${mmssCC(res.bestTime)}</b>`
      + (res.bestNew && res.bestPrev != null ? ` <small>（${mmssCC(res.bestPrev)} → ${mmssCC(res.bestTime)}）</small>` : '') + `</p>`;
    box.hidden = false;
  } else box.hidden = true;
  const g = [];
  if (res.chapterComplete) { const r = CHAPTERS.find((c) => c.id === res.chapterComplete); g.push(['complete', `第${res.chapterComplete}章 コンプリート！`, `全ステージ★3。全体マップの「${(r && r.name) || ''}」が魔王軍の街になった`]); }
  if (win && res.firstClear) g.push(['mana', '大魔王の魔力が戻った', '最大魔力 +60・魔力回復 +1.5/秒']);
  if (res.slotsUp) g.push(['slot', '支配力が戻った', `編成枠が 通常${res.slotsUp.units}＋幹部${res.slotsUp.bosses} に！`]);
  for (const u of res.unlockedAll || []) g.push(['ally', `新しい${BOSSES[u] ? '幹部' : '仲間'}`, SKIN.names[u] || u]);
  if (win && res.firstClear && stageId === '6-3') g.push(['evo', '進化の解放', '上位モンスター進化が解放される！']);
  if (win && res.firstClear && stageId === '8-4') g.push(['evo', '進化の解放', '最上位モンスター進化が解放される！']);
  $('resGains').innerHTML = g.map(([c, h, t]) => `<li class="gain-${c}"><b>${h}</b><span>${t}</span></li>`).join('');
  $('resGains').hidden = !g.length;
}

// ---------- ユニット解放 ----------
export function renderUnlock(key) {
  const def = UNITS[key] || BOSSES[key];
  const boss = !!BOSSES[key];
  $('unlockEyebrow').textContent = boss ? '幹部を呼び戻せるようになった！' : '新しい魔物が仲間になった！';
  $('unlockName').textContent = SKIN.names[key];
  const at = ATTACK_TYPES[def.attackType];
  const typeNote = def.target === 'backline' ? '敵の後衛（回復役・弓兵など）と拠点だけを狙う。前衛は狙わない' : def.target === 'support' ? '回復役 → 中間距離の敵（魔導士・弓兵など）を優先して狙う。いなければ前列' : '';
  $('unlockRole').textContent = boss ? `${def.role}（編成の幹部枠に入れて出撃。魔力炉Lv${def.needFurnace}以上で召喚できる切り札。同じ幹部は戦場に1体まで）${BOSS_SKILL_DESC[key] ? '　' + BOSS_SKILL_DESC[key] : ''}`
    : `${def.role}${at ? `・${at.name}` : ''}${typeNote ? `（${typeNote}）` : ''}`;
  Renderer.thumb($('unlockArt'), key, def.size);
  const rows = [['魔力', def.cost], ...(boss ? [['魔力炉', 'Lv' + def.needFurnace + '〜']] : []), ['HP', def.hp], ['攻撃', def.atk], ['射程', def.range], ['再召喚', def.cooldown + '秒']];
  $('unlockStats').innerHTML = rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
}

// ---------- 強化 ----------
export function renderUpgrade(p, onUnit, onGlobal, onEvolve = null, onBranch, onInfo = null) {
  $('upStones').textContent = p.stones;
  const ul = $('upUnits'); ul.innerHTML = '';
  // 2026-12-13：並び替え（種類別・強さ順・仲間になった順・魔力順・レベル順）。種類別のときは種類の見出しを入れる
  const mode = getSort(); if ($('btnUpSort')) $('btnUpSort').textContent = `並び：${SORT_LABEL[mode]}`;
  let lastGroup = null;
  for (const k of sortUnits(UNIT_ORDER.filter((x) => p.units[x] && p.units[x].unlocked), p, mode)) { // 2026-12-11：まだ仲間になっていない魔物は出さない
    const u = p.units[k];
    if (mode === 'type' && groupOf(k) !== lastGroup) { lastGroup = groupOf(k); const h = document.createElement('li'); h.className = 'group'; h.textContent = GROUP_LABEL[lastGroup]; ul.appendChild(h); }
    const li = document.createElement('li');
    const cv = document.createElement('canvas'); cv.width = 88; cv.height = 74;
    const info = document.createElement('div');
    const btn = document.createElement('button'); btn.type = 'button'; btn.dataset.unit = k;
    if (!u.unlocked) {
      li.className = 'locked';
      { const rc = Object.entries(COMPLETE_REWARDS).find(([, u]) => [].concat(u).includes(k)); // 章コンプリートの報酬モンスター
        info.innerHTML = `<div class="nm">？？？</div><div class="ds">${UNITS[k].role}（${rc ? `第${rc[0]}章をコンプリート（全ステージ★3）で解放` : 'ステージをクリアで解放'}）</div>`; }
      btn.textContent = '未解放'; btn.disabled = true;
    } else {
      const now = resolveUnit(k, p);
      const max = u.level >= MAX_UNIT_LEVEL;
      const cost = levelCostFor(p, k);
      // 2026-11-29：レベルを上げたときの HP と攻撃の伸びを「今 → 次」で並べて出す
      const next = max ? null : resolveUnit(k, { ...p, units: { ...p.units, [k]: { ...u, level: u.level + 1 } } });
      const up = (a, b) => (next ? `${a}<span class="up">→${b}</span>` : `${a}`);
      info.innerHTML = `<div class="nm">${SKIN.names[u.formKey || k] || SKIN.names[k]}　Lv${u.level}</div><div class="ds">HP ${up(now.hp, next && next.hp)}・攻撃 ${up(now.atk, next && next.atk)}</div>`;
      // 上位進化（古代の魔力結晶のあと）：進化先ごとのボタン。進化先のデザインが届いていなければ「準備中」
      if (canEvolveNow(p, k)) {
        const need = evolveLevelFor(k);
        const ev = document.createElement('div'); ev.className = 'evo';
        const ch = evolutionChoices(p, k).filter((t) => EVOLUTIONS[t].tier <= evolveCapFor(p, k));
        if (!ch.length && now.tier < 3 && now.evolvesTo) ev.textContent = now.tier === 2 && evolveTierCap(p) < 3 ? '最終進化：8-4 のあとに解放' : '進化：進化先は準備中';
        // 最終進化ずみ：分岐の入れかえ（魔界石600・レベルはそのまま）
        const sw = branchSwitchTarget(p, k);
        if (sw) {
          const b3 = document.createElement('button'); b3.type = 'button'; b3.dataset.branch = sw;
          b3.textContent = `分岐を入れかえ：${SKIN.names[sw] || sw} ${BRANCH_SWITCH_COST}`; b3.disabled = p.stones < BRANCH_SWITCH_COST;
          if (onBranch) b3.addEventListener('click', () => onBranch(k));
          ev.appendChild(b3);
        }
        for (const t of ch) {
          const b2 = document.createElement('button'); b2.type = 'button'; b2.dataset.evolve = t;
          const cost = EVOLVE_NEED.stones(EVOLUTIONS[t].tier);
          const ready = EVOLUTIONS[t].ready !== false;
          b2.textContent = ready ? `進化：${SKIN.names[t] || t} ${cost}` : `進化：${SKIN.names[t] || t}（デザイン待ち）`;
          b2.disabled = !ready || u.level < need || p.stones < cost;
          if (ready && u.level < need) { b2.title = `Lv${need}から`; b2.textContent += `（Lv${need}から）`; }
          if (onEvolve) b2.addEventListener('click', () => onEvolve(k, t));
          ev.appendChild(b2);
        }
        info.appendChild(ev);
      }
      btn.textContent = max ? 'MAX' : `Lv上げ ${cost}`;
      btn.disabled = max || p.stones < cost;
      btn.addEventListener('click', () => onUnit(k));
    }
    li.append(cv, info, btn);
    // 2026-12-09：魔物（絵・名前）をタップすると、とくちょうと進化の説明
    if (u.unlocked && onInfo) { li.classList.add('hasInfo'); li.addEventListener('click', (e) => { if (e.target.closest('button')) return; onInfo(k); }); } // 2026-12-11：？マークはなし（タップで見られることは強化の説明で伝える）
    ul.appendChild(li);
    Renderer.thumb(cv, u.formKey || k, UNITS[k].size);
    if (!u.unlocked) { const c = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop'; c.fillStyle = '#1a1030'; c.fillRect(0, 0, cv.width, cv.height); }
  }
  const gl = $('upGlobal'); gl.innerHTML = '';
  const head = (t) => { const h = document.createElement('li'); h.className = 'group'; h.textContent = t; gl.appendChild(h); };
  // 支配力：大魔王Lvで自動（編成枠）
  head('支配力（大魔王Lvで自動）');
  const sl = slotsFor(p); const nx = SLOTS.find((x) => x.lv > lordLevel(p));
  const dom = document.createElement('li'); dom.className = 'noicon';
  dom.innerHTML = `<div><div class="nm">大魔王　Lv${lordLevel(p)}</div><div class="ds">編成枠：通常${sl.units}＋幹部${sl.bosses}${nx ? `　→ Lv${nx.lv}で 通常${nx.units}＋幹部${nx.bosses}` : ''}</div></div><span></span>`;
  gl.appendChild(dom);
  for (const [g, title] of Object.entries(UPGRADE_GROUPS)) {
    head(title);
    if (g === 'mana') {
      const lord = document.createElement('li'); lord.className = 'noicon';
      lord.innerHTML = `<div><div class="nm">封印のほころび</div><div class="ds">ステージを初めて制圧するたびに、最大魔力 +60・回復 +1.5/秒</div></div><span></span>`;
      gl.appendChild(lord);
    }
    for (const [id, def] of Object.entries(UPGRADES)) {
      if (def.group !== g) continue;
      const lv = p.upgrades[id] || 0;
      const li = document.createElement('li'); li.className = 'noicon';
      const max = lv >= def.max;
      const cost = def.cost(lv);
      li.innerHTML = `<div><div class="nm">${def.name}　Lv${lv}</div><div class="ds">${def.desc}（最大 Lv${def.max}）</div></div>`;
      const btn = document.createElement('button'); btn.type = 'button'; btn.dataset.up = id;
      btn.textContent = max ? 'MAX' : `強化 ${cost}`;
      btn.disabled = max || p.stones < cost;
      btn.addEventListener('click', () => onGlobal(id));
      li.appendChild(btn);
      gl.appendChild(li);
    }
  }
}

// ---------- 偵察報告・敵軍情報 ----------
function enemyCards(ul, stageId) {
  ul.innerHTML = '';
  for (const e of enemiesOf(stageId)) {
    const li = document.createElement('li');
    li.className = 'enemy' + (e.hero ? ' hero' : '') + (e.isNew ? ' new' : '');
    li.dataset.enemy = e.key;
    // 2026-12-09：登場のタイミングと対策は出さない（対策は側近のひとことにまとめる）。絵を大きく
    const cv = document.createElement('canvas'); cv.width = 150; cv.height = 124;
    const tx = document.createElement('div');
    tx.innerHTML = `<div class="nm"><b>${e.name}</b>${e.isNew ? '<em>NEW</em>' : ''}</div><small class="rl">${e.role}</small><div class="nt">${e.note}</div>`;
    li.append(cv, tx);
    ul.appendChild(li);
    Renderer.thumb(cv, e.key, HUMANS[e.key].size, 'idle', 1);
  }
}
export function renderRecon(stageId, p = null) {
  const st = STAGES[stageId];
  $('reconTitle').textContent = `${st.id}　${st.name}`;
  $('reconWho').textContent = SKIN.speakers.aide;
  $('reconText').textContent = reconLine(stageId, p);
  const c = $('reconFace'); const g = c.getContext('2d');
  const img = getImage(SKIN.portraits.aide_normal || SKIN.portraits.aide);
  g.clearRect(0, 0, c.width, c.height);
  if (img) g.drawImage(img, 0, 0, c.width, c.height); else drawPortrait(g, 'aide', 'normal', c.width, c.height);
  enemyCards($('reconEnemies'), stageId);
}
export function renderEnemyInfo(stageId, p = null) {
  $('ovEnemyTitle').textContent = `敵軍情報　${stageId}　${STAGES[stageId].name}`;
  $('ovEnemyTip').innerHTML = `<b>${SKIN.speakers.aide}</b>${reconTips(stageId, p).join('')}`;
  enemyCards($('ovEnemyList'), stageId);
}

// ---------- 編成 ----------
// onToggle(key)：控え・編成の魔物をタップしたとき
export function renderFormation(p, stageId, onToggle, opts = {}) {
  const st = STAGES[stageId];
  const f = normalizeFormation(p); const sl = slotsFor(p);
  $('formTitle').textContent = opts.title || `${st.id}　${st.name}`; // opts.title：対戦の編成（2026-12-14）
  $('formLord').textContent = lordLevel(p);
  $('formUnitCount').textContent = `${f.units.length}/${sl.units}`;
  $('formBossCount').textContent = `${f.bosses.length}/${sl.bosses}`;
  const card = (key, cls) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'fcard ' + cls; b.dataset.key = key;
    const d = resolveUnit(key, p); const boss = !!BOSSES[key];
    const cv = document.createElement('canvas'); cv.width = 112; cv.height = 92;
    b.innerHTML = '';
    b.append(cv);
    const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = SKIN.names[d.skin || key] || key;
    const cs = document.createElement('span'); cs.className = 'cs'; cs.textContent = d.cost;
    b.append(nm, cs);
    if (boss) { const fl = document.createElement('span'); fl.className = 'fl'; fl.textContent = `炉Lv${d.needFurnace}`; b.append(fl); }
    const at = ATTACK_TYPES[d.attackType];
    if (at) { const t = document.createElement('span'); t.className = 'at at-' + d.attackType; t.textContent = at.short; t.title = at.name; b.append(t); }
    b.setAttribute('aria-label', `${SKIN.names[d.skin || key]}（${at ? at.name + '・' : ''}魔力${d.cost}${boss ? `・魔力炉Lv${d.needFurnace}以上` : ''}）`);
    b.addEventListener('click', () => onToggle(key));
    Renderer.thumb(cv, d.skin || key, d.size);
    return b;
  };
  const slots = (wrap, list, max, total, kind) => {
    wrap.innerHTML = '';
    for (let i = 0; i < total; i++) {
      if (i < list.length) { wrap.appendChild(card(list[i], 'in')); continue; }
      const e = document.createElement('div');
      if (i < max) { e.className = 'fslot empty'; e.textContent = '空き'; }
      else { e.className = 'fslot locked'; e.innerHTML = p.vsSlots ? '<span class="lock" aria-hidden="true">🔒</span><span>ルールで使わない枠</span>' : `<span class="lock" aria-hidden="true">🔒</span><span>大魔王Lv${slotUnlockLv(kind, i)}で解放</span>`; }
      wrap.appendChild(e);
    }
  };
  slots($('formUnits'), f.units, sl.units, MAX_UNIT_SLOTS, 'units');
  slots($('formBosses'), f.bosses, sl.bosses, MAX_BOSS_SLOTS, 'bosses');
  const pool = $('formPool'); pool.innerHTML = '';
  const mode = getSort(); if ($('btnPoolSort')) $('btnPoolSort').textContent = `並び：${SORT_LABEL[mode]}`; // 2026-12-13：控えの並び替え（強化画面と共通）
  const bench = sortUnits([...UNIT_ORDER, ...BOSS_ORDER].filter((k) => canForm(p, k) && !f.units.includes(k) && !f.bosses.includes(k)), p, mode);
  for (const k of bench) pool.appendChild(card(k, 'out' + (BOSSES[k] ? ' boss' : '')));
  if (!bench.length) { const e = document.createElement('p'); e.className = 'poolEmpty'; e.textContent = '控えの魔物はいません（新しい魔物はステージをクリアすると仲間になります）'; pool.appendChild(e); }
  if (opts.after) opts.after(f);
  $('btnSortie').disabled = f.units.length === 0;
}

// 魔物の説明（2026-12-09・強化画面で魔物をタップ）：とくちょう・いまの強さ・進化の道すじ（第3形態の能力）
export function renderUnitInfo(p, key) {
  const u = p.units[key]; const now = resolveUnit(key, p); const base = UNITS[key];
  const at = ATTACK_TYPES[base.attackType];
  $('uiName').textContent = SKIN.names[u.formKey || key] || SKIN.names[key];
  $('uiType').textContent = `${at ? at.name + '・' : ''}${base.role}`;
  $('uiDesc').textContent = UNIT_DESC[key] || base.role;
  $('uiStats').innerHTML = [['Lv', u.level], ['HP', now.hp], ['攻撃', now.atk], ['射程', now.range], ['魔力', now.cost]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  Renderer.thumb($('uiArt'), u.formKey || key, base.size);
  const ev = $('uiEvo'); ev.innerHTML = '';
  const row = (k, label, desc, cur) => {
    if (!EVOLUTIONS[k] && k !== key) return;
    const li = document.createElement('li'); if (cur) li.className = 'cur';
    const cv = document.createElement('canvas'); cv.width = 84; cv.height = 70;
    const tx = document.createElement('div');
    tx.innerHTML = `<small>${label}${cur ? '<em>いまの姿</em>' : ''}</small><b>${SKIN.names[k] || k}</b><p>${desc}</p>`;
    li.append(cv, tx); ev.appendChild(li);
    Renderer.thumb(cv, k, base.size);
  };
  const f = u.formKey || key;
  row(key, '第1形態', UNIT_DESC[key] || '', f === key);
  const k2 = base.evolvesTo; if (k2) row(k2, '第2形態', FORM2_SPECIAL[k2] || FORM2_DESC, f === k2);
  const k3 = k2 && EVOLUTIONS[k2] && EVOLUTIONS[k2].evolvesTo;
  if (Array.isArray(k3)) for (const t of k3) row(t, EVOLUTIONS[t].variant === null ? '第3形態' : `第3形態 ${t.endsWith('a') ? 'A：純粋強化' : 'B：特殊能力'}`, FORM3_DESC[t] || '', f === t);
  if (!k2) { const n = document.createElement('li'); n.className = 'note'; n.textContent = base.noEvolve ? '進化しない（レベルを上げるほど強くなる）' : '進化先は準備中'; ev.appendChild(n); }
}

// 進化の確認（2026-11-25）：レベルが1に戻ることと、進化の前後の能力を見せる
export function renderEvolveConfirm(p, key, toKey) {
  const now = resolveUnit(key, p);
  const after = resolveUnit(key, { ...p, units: { ...p.units, [key]: { ...p.units[key], formKey: toKey, form: EVOLUTIONS[toKey].tier - 1, level: Math.max(1, p.units[key].level - (evolveLevelFor(key) - 1)) } } });
  $('evoDrop').textContent = `今のレベル−${evolveLevelFor(key) - 1}`;
  $('evoTitle').textContent = `${SKIN.names[now.skin] || key} → ${SKIN.names[toKey] || toKey}`;
  { const t = EVOLUTIONS[toKey]; $('evoDesc').innerHTML = `${t.tier >= 3 && t.variant ? `<b>${t.variant === 'b' ? 'B：特殊能力' : 'A：純粋強化'}</b>` : ''}${evolveDesc(toKey)}`; }
  $('evoTable').innerHTML = [['レベル', `Lv${now.level}`, `Lv${after.level}`], ['HP', now.hp, after.hp], ['攻撃', now.atk, after.atk], ['召喚の魔力', now.cost, after.cost]]
    .map(([k, a, b]) => `<tr><th>${k}</th><td>${a}</td><td>→</td><td><b>${b}</b></td></tr>`).join('');
  $('evoCost').textContent = EVOLVE_NEED.stones(EVOLUTIONS[toKey].tier);
  $('evoBack').textContent = EVOLUTIONS[toKey].tier >= 3 && EVOLUTIONS[toKey].variant ? `最終進化の分岐（A／B）は、あとで魔界石${BRANCH_SWITCH_COST}で入れかえられます。` : '元の姿には戻せません。';
  Renderer.thumb($('evoFrom'), now.skin, UNITS[key].size); Renderer.thumb($('evoTo'), toKey, UNITS[key].size);
}
