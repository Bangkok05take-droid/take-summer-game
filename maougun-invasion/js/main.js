/* 入口：画面の流れ（タイトル → ステージ選択 → 会話 → 戦闘 → 結果 → 報告・戦利品 → 解放 → ステージ選択）と、
 * 戦闘・時計・描画・操作をつなぐ */
import { localizeDom, setLang, getLang } from './core/i18n.js';
import { renderWorldMap, preloadWorldMap } from './ui/worldmap.js';
import { renderBook, openBookEntry } from './ui/book.js';
import { renderTemple } from './ui/temple.js';
import { CHAPTER_ARENA } from './data/stages.js';
import { createBattle, STEP } from './core/battle.js';
import { createClock } from './core/clock.js';
import { HUMANS } from './data/humans.js';
import { STAGES, CONFIG, TEST_ENEMY_POWER } from './data/stages.js';
import { UNIT_ORDER, BOSSES, BOSS_ORDER } from './data/units.js';
import { STAFF, CREDITS_TIME } from './data/credits.js';
import { startPointer } from './ui/pointer.js';
import { installFormDrag } from './ui/formDrag.js';
import { getSort, setSort, nextSort } from './data/sorting.js';
import { STORY, CRYSTAL_EVENT, ULTIMATE_EVENT, FINAL_MARCH, ENDING, OPENING_SLIDES } from './data/story.js';
import { SKIN } from './data/skin.js';
import {
  loadProfile, saveProfile, resetProfile, buildDeck, resolveMana, applyResult, isStageOpen, nextStage,
  levelUpUnit, buyUpgrade, SAVE_KEY, resolveSpell, addToFormation, removeFromFormation, normalizeFormation, placeInFormation,
  ruinPending, finishRuinEvent, crystalPending, applyCrystal, ultimatePending, applyUltimate, resolveFurnace, finalPending, markFinal, conquestPending, markConquest, joinPending, joinBoss, switchBranch, tryEvolve,
} from './data/progress.js';
import { Renderer, VIEW_W, VIEW_H, MINIMAP } from './render/renderer.js';
import { Hud, reasonText } from './ui/hud.js';
import { TalkPlayer, renderSelect, renderRewards, renderUnlock, renderUpgrade, renderRecon, renderEnemyInfo, renderFormation, renderEvolveConfirm, renderUnitInfo } from './ui/screens.js';
import { applyUiSkin } from './ui/uiskin.js';
import { Tutor } from './ui/tutorial.js';
import { RUIN_EVENT } from './data/event_ruin.js';
import { SCREEN_TIPS, LOSE_TIPS, SELF_HINT, FORM_GUIDE, UPGRADE_GUIDE } from './data/tutorial.js';
import { ScreenTutor } from './ui/screenTutor.js';
import { CHAPTER1, STAGE_ORDER, chapterOf } from './data/stages.js';
import { sound, battleSounds, installUiSounds } from './core/sound.js';
import { initPvp } from './ui/pvp.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

const canvas = $('field');
const renderer = new Renderer(canvas);
const clock = createClock(STEP);
const talk = new TalkPlayer();
const tutor = new Tutor(clock);
const stutor = new ScreenTutor();

const app = {
  screen: 'title',
  profile: loadProfile(),
  stageId: '1-1',
  battle: null,      // 戦闘中の Battle
  scene: null,       // 背景に描くだけの Battle（タイトル・選択・会話の背景）
  lastResult: null,
};

const SCREENS = ['scTitle', 'scSelect', 'scRecon', 'scForm', 'scResult', 'scUnlock', 'scUpgrade', 'scBook', 'scTemple', 'scWorld', 'scVsMenu', 'scVsRoom', 'scVsResult'];
// 画面ごとの BGM（2026-12-04）。届いた曲だけここに足す。載っていない画面では BGM を止める
const MENU_BGM = 'assets/bgm/bgm_menu.mp3'; // 作戦会議（2026-12-04）。画面を移っても同じ曲なら続きから流れる
const BGM_FOR = { scTitle: 'assets/bgm/bgm_title.mp3', scSelect: MENU_BGM, scWorld: MENU_BGM, scRecon: MENU_BGM, scForm: MENU_BGM, scUpgrade: MENU_BGM, scBook: MENU_BGM, scTemple: MENU_BGM, scVsMenu: MENU_BGM, scVsRoom: MENU_BGM };
// 戦闘の BGM（2026-12-04）。章ごとに決める。まだ届いていない曲は、届いている近い曲で代わりに鳴らす
//   第1〜3章：進軍（bgm_battle_1）。第4〜7章：中盤（bgm_battle_2）。第8〜10章（bgm_battle_3）は届くまで中盤の曲で代用。壊滅した町は進軍。ボスが現れたら bgm_boss に切りかえ
const BATTLE_BGM = { 1: 'assets/bgm/bgm_battle_1.mp3', 2: 'assets/bgm/bgm_battle_2.mp3' }; // 2：第4〜7章（2026-12-05）
function battleBgm(stageId) {
  const st = stageId === 'pvp' && app.battle ? app.battle.stage : STAGES[stageId]; const ch = st ? st.chapter : 1; // 対戦は背景の章の曲
  const want = typeof ch === 'number' ? (ch <= 3 ? 1 : ch <= 7 ? 2 : 3) : 1;
  return BATTLE_BGM[want] || (want === 3 && BATTLE_BGM[2]) || BATTLE_BGM[1]; // 第8〜10章の曲が届くまでは中盤の曲
}
function show(id) {
  sound.playBgm(id === 'battle' ? battleBgm(app.stageId) : (BGM_FOR[id] || null));
  for (const s of SCREENS) $(s).hidden = s !== id;
  $('battleUi').hidden = id !== 'battle';
  $('ovPause').hidden = true;
  $('ovEnemy').hidden = true;
  if (id !== 'battle') tutor.stop();
  // 画面の説明（編成・強化）は戦闘に持ちこまない。最後の手順（出撃！）から始まった戦闘なら、説明は済んだことにする
  if (id === 'battle' && stutor.active) { if (stutor.atLastStep) stutor.finish(); else stutor.cancel(); }
  app.screen = id;
}
const save = () => saveProfile(app.profile);
function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } }

function makeScene(stageId) {
  const st = STAGES[stageId];
  app.scene = createBattle({ stage: st, deck: [], humanDefs: HUMANS, config: CONFIG, seed: 1, mana: st.mana });
}

// ---------- タイトル ----------
function toTitle() {
  app.playedChapter = null;
  makeScene('1-1');
  renderer.camX = 0;
  $('btnContinue').hidden = !hasSave();
  $('scTitle').classList.toggle('noSave', !hasSave()); // 絵の「つづきから」を暗くする
  $('btnNew').textContent = hasSave() ? 'はじめから' : 'はじめる';
  show('scTitle');
}
$('btnContinue').addEventListener('click', () => toSelect());
// 2026-12-17：対戦はタイトルからではなく、ステージ選択・全体マップの「決戦場」から入る
$('btnNew').addEventListener('click', () => {
  if (hasSave()) { app.confirmFor = 'new'; $('ovConfirm').hidden = false; return; }
  startNew();
});
function startNew() {
  try { localStorage.removeItem(SLIDES_KEY); } catch { /* 保存できない環境 */ } // 2026-12-05：「はじめから」は毎回オープニングから（前は端末で1回だけ）
  app.profile = resetProfile();
  save();
  playOpening(() => startStage('1-1'));
}
// オープニングのスライド（初めてだけ。見た・スキップした記録はセーブとは別に残すので、「はじめから」でも二度は出ない）
const SLIDES_KEY = 'maougunInvasion.openingSeen';
function slidesSeen() { try { return localStorage.getItem(SLIDES_KEY) === '1'; } catch { return false; } }
function playSlides(done) {
  for (const sl of OPENING_SLIDES) { const im = new Image(); im.src = sl.src; } // 先に読み込む
  let i = -1;
  const finish = () => { try { localStorage.setItem(SLIDES_KEY, '1'); } catch { /* 保存できない環境 */ } app.slideNext = null; $('scSlides').hidden = true; sound.playBgm(null); done(); }; // オープニングの曲はスライドの間だけ
  const next = () => {
    i++;
    if (i >= OPENING_SLIDES.length) { finish(); return; }
    const sl = OPENING_SLIDES[i]; const img = $('slideImg'); const tx = $('slideText');
    if (i > 0) sound.play('page'); // ページをめくる（第3弾）
    img.classList.remove('on'); tx.classList.remove('on');
    setTimeout(() => { img.src = sl.src; tx.textContent = sl.text; void tx.offsetWidth; img.classList.add('on'); tx.classList.add('on'); }, i === 0 ? 0 : 250);
  };
  app.slideNext = next; app.slideSkip = finish;
  show(null); $('scSlides').hidden = false;
  sound.playBgm('assets/bgm/bgm_opening.mp3'); // オープニング「かつての決戦と封印」（2026-12-05）
  next();
}
$('scSlides').addEventListener('click', (e) => { if (e.target.id === 'btnSlideSkip') return; if (app.slideNext) app.slideNext(); });
$('btnSlideSkip').addEventListener('click', () => { if (app.slideSkip) { const f = app.slideSkip; app.slideSkip = null; f(); } });
function playOpening(done) {
  if (!slidesSeen() && !app.profile.story.opening) { playSlides(() => { app.slidesJustShown = true; playOpening(done); }); return; }
  show(null);
  // スライドを見た（スキップした）直後は、冒頭ナレーション（過去の決戦と封印の説明）を出さない（スライドと重なるため・2026-11-27）
  const lines = app.slidesJustShown ? STORY.opening.lines.filter((l, i) => !(i === 0 && l.who === 'narr')) : STORY.opening.lines;
  app.slidesJustShown = false;
  talk.play(lines, 'shrine', () => { app.profile.story.opening = true; save(); done(); });
}
// ===== 言語（日本語／English）。端末ごとに保存し、切り替えたら読み直す（2026-12-10） =====
for (const b of document.querySelectorAll('.langSw button')) {
  b.classList.toggle('on', b.dataset.lang === getLang());
  b.addEventListener('click', () => { if (b.dataset.lang !== getLang()) setLang(b.dataset.lang); });
}
localizeDom();
// ===== テロップの文字の大きさ（小・中・大）。セーブとは別に端末へ保存 =====
const TEXT_KEY = 'maougunInvasion.textSize';
function setTextSize(v) {
  if (!['s', 'm', 'l'].includes(v)) v = 'm';
  $('game').dataset.text = v;
  for (const b of document.querySelectorAll('.textSize button')) b.classList.toggle('on', b.dataset.ts === v);
  try { localStorage.setItem(TEXT_KEY, v); } catch { /* 保存できない環境 */ }
}
let savedText = 'm';
try { savedText = localStorage.getItem(TEXT_KEY) || 'm'; } catch { /* 保存できない環境 */ }
setTextSize(savedText);
for (const b of document.querySelectorAll('.textSize button')) b.addEventListener('click', () => setTextSize(b.dataset.ts));

// ===== 全画面（スマホ横向き） =====
function isFull() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
function goFull() {
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!req || isFull()) return;
  try {
    const p = req.call(el, { navigationUI: 'hide' });
    const lock = () => { try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch (e) {} };
    if (p && p.then) p.then(lock).catch(() => {}); else lock();
  } catch (e) {}
}
const canFull = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone;
if (standalone) $('btnFull').hidden = true; // 絵に「全画面」が描かれているので、使えない端末でもボタンは残して案内を出す
$('btnFull').addEventListener('click', () => { if (canFull) goFull(); else alert('この端末では、共有メニューの「ホーム画面に追加」から開くと全画面で遊べます。'); });
// スマホは最初のタップで自動的に全画面へ
if (canFull && !standalone && matchMedia('(pointer: coarse)').matches) {
  document.addEventListener('pointerup', function once() { document.removeEventListener('pointerup', once, true); goFull(); }, true);
}
$('btnReset').addEventListener('click', () => { app.confirmFor = 'reset'; $('ovConfirm').hidden = false; });
$('btnResetNo').addEventListener('click', () => { $('ovConfirm').hidden = true; });
$('btnResetYes').addEventListener('click', () => {
  $('ovConfirm').hidden = true;
  if (app.confirmFor === 'new') { startNew(); return; }
  app.profile = resetProfile();
  toTitle();
});

// ---------- ステージ選択 ----------
// ch：見せる章（省略すると、つぎに攻めるステージの章）
function toSelect(ch) {
  const id = nextStage(app.profile) || STAGE_ORDER[STAGE_ORDER.length - 1];
  const show1 = ch && ch.stages ? ch : app.playedChapter || chapterOf(id);
  app.playedChapter = null;
  const sceneId = show1.stages.includes(id) ? id : show1.stages[0] || id; // 決戦場はステージが無い（背景は専用の絵）
  makeScene(sceneId);
  renderer.centerOn(app.scene, app.scene.stage.length / 2);
  app.lastChapter = show1;
  renderSelect(app.profile, pickStage, show1, (c) => toSelect(c));
  show('scSelect');
  // 3-3 をクリアして戻ったら：特殊イベント「壊滅した町」（1回だけ）
  if (ruinPending(app.profile) && !app.event) { startRuinEvent(); return; }
  // 1-2 をクリアして戻ったら：強化の手順つき説明（最初の1回）
  const r12 = app.profile.stages['1-2'];
  if (r12 && r12.cleared && !app.profile.story['tip:upgrade'] && !stutor.active) stutor.start(UPGRADE_GUIDE, () => { app.profile.story['tip:upgrade'] = true; save(); });
}
// 2026-12-11：ステージ選択で横にスワイプすると、となりの章へ（左へ→つぎの章／右へ→前の章）。鍵のかかった章は飛ばさない
{
  const sc = document.getElementById('scSelect'); let st = null; let swiped = 0;
  sc.addEventListener('pointerdown', (e) => { st = (e.isPrimary && !stutor.active) ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
  sc.addEventListener('pointerup', (e) => {
    if (!st) return; const dx = e.clientX - st.x; const dy = e.clientY - st.y; const dt = performance.now() - st.t; st = null;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5 || dt > 700) return;
    const tabs = [...document.querySelectorAll('#chapTabs .chapTab')]; const i = tabs.findIndex((t) => t.classList.contains('on'));
    const to = tabs[i + (dx < 0 ? 1 : -1)];
    if (!to || to.disabled) { swiped = performance.now(); const m = document.getElementById('stageMap'); m.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${dx < 0 ? -12 : 12}px)` }, { transform: 'translateX(0)' }], { duration: 220 }); return; } // 端・鍵：少し揺れるだけ
    to.click(); swiped = performance.now();
    document.getElementById('stageMap').animate([{ transform: `translateX(${dx < 0 ? 60 : -60}px)`, opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 220, easing: 'ease-out' });
  });
  sc.addEventListener('pointercancel', () => { st = null; });
  sc.addEventListener('click', (e) => { if (performance.now() - swiped < 300) { e.preventDefault(); e.stopPropagation(); } }, true); // スワイプの指を離した所のカードは押さない
}
function pickStage(id) {
  if (id === 'arena') { sound.play('page'); pvp.openMenu(); return; } // 決戦場のカード → 対戦メニュー（2026-12-17）
  if (!isStageOpen(app.profile, id)) return;
  const key = 'before:' + id;
  const lines = [...(STORY.before[id] || [])];
  if (!app.profile.story[key] && lines.length) {
    // 偵察の報告 → 村の様子 → 侵略の命令
    const st = STAGES[id];
    if (st.talk) lines.splice(1, 0, { who: 'narr', text: `――そのころ、${st.name}では……` }, ...st.talk.map((t) => ({ who: speakerKey(t.who), text: t.text })), { who: 'narr', text: '――封印の祠。' });
    makeScene(id); renderer.camX = 0;
    show(null);
    talk.play(lines, 'field', () => { app.profile.story[key] = true; save(); afterBriefing(id); });
  } else afterBriefing(id);
}
// 1-1（説明のステージ）は偵察と編成をとばして、すぐ戦闘へ。幹部が加わるステージは、先に加入の演出（初回だけ）
function afterBriefing(id) {
  if (joinPending(app.profile, id)) { showJoin(id, () => afterBriefing(id)); return; }
  if (STAGES[id].tutorial === 'guide') startStage(id); else toRecon(id);
}
// 幹部の加入演出（2026-11-26）：幹部の絵と名前、「この戦闘から召喚可能！」。加入は記録され、負けても残る
function showJoin(id, done) {
  const key = joinBoss(app.profile, id); save();
  if (!key) { done(); return; }
  renderUnlock(key);
  $('unlockEyebrow').textContent = 'この戦闘から召喚可能！';
  $('unlockName').textContent = `${SKIN.names[key]} 解放！`;
  if (key === 'mist') { // 最後の幹部（承認済みの文言）
    $('unlockEyebrow').textContent = 'FINAL OFFICER　最後の幹部モンスター';
    $('unlockName').textContent = SKIN.names[key];
    $('unlockRole').textContent = '魔王軍に参戦！ この戦闘から召喚可能！';
  }
  $('scUnlock').classList.add('join');
  sound.play('join'); // 幹部が仲間に加わる瞬間（第3弾）
  show('scUnlock');
  app.joinThen = () => { $('scUnlock').classList.remove('join'); done(); };
}

// ---------- 偵察報告 → 編成 → 出撃 ----------
// 偵察報告は毎回（初回は上の会話のあとに1行、2回目以降は1行だけ）。スキップで編成へ
function toRecon(id) {
  app.stageId = id;
  makeScene(id); renderer.camX = 0;
  renderRecon(id, app.profile);
  // 1-2：偵察の使い方を最初の1回だけ／1-3：2回以上負けたら助言を1つ
  const st = STAGES[id]; const rec = app.profile.stages[id];
  if (st.tutorial === 'hints' && !app.profile.story['tip:recon']) { $('reconText').textContent = SCREEN_TIPS.recon + '　' + $('reconText').textContent; app.profile.story['tip:recon'] = true; save(); }
  if (st.tutorial === 'self' && rec && !rec.cleared && (rec.losses || 0) >= 2) $('reconText').textContent += '　' + SELF_HINT;
  show('scRecon');
}
$('btnReconSkip').addEventListener('click', () => toForm(app.stageId));
$('btnReconNext').addEventListener('click', () => toForm(app.stageId));
$('btnReconBack').addEventListener('click', toSelect);

// 2026-12-13：編成のドラッグ＆ドロップ（長押しでつかんで、離した所に置く）。説明の途中はつかめない
installFormDrag($('scForm'), (key, t) => {
  const p = app.formProfile || app.profile; const f = normalizeFormation(p); // 対戦の編成は仮のプロフィール（本編のセーブは変えない）
  if (t === 'pool') { if (!f.units.includes(key) && !f.bosses.includes(key)) return; removeFromFormation(p, key); sound.play('cancel'); $('formHint').textContent = ''; }
  else if (t) {
    const r = placeInFormation(p, key, t.kind, t.index);
    sound.play(r.ok ? 'tap' : 'denied');
    $('formHint').textContent = r.ok ? '' : r.reason === 'kind' ? (BOSSES[key] ? '幹部は幹部の枠に置いてください' : '幹部の枠には幹部だけ置けます') : 'この魔物はまだ編成できません';
  } else return;
  if (app.vsForm) app.vsForm.save(); else save();
  if (app.formRedraw) app.formRedraw();
}, () => !stutor.active);
// 2026-12-13：並び替えボタン（強化画面・編成の控えで共通）。押すたびに 種類別 → 強さ順 → 仲間になった順 → 魔力順 → レベル順
for (const id of ['btnUpSort', 'btnPoolSort']) $(id).addEventListener('click', () => {
  setSort(nextSort(getSort())); sound.play('page');
  if (id === 'btnPoolSort') { if (app.formRedraw) app.formRedraw(); } else if (app.upRedraw) app.upRedraw();
});
function toForm(id) {
  app.stageId = id;
  if (!app.scene || app.scene.stage.id !== id) { makeScene(id); renderer.camX = 0; }
  $('formHint').textContent = '';
  const redraw = () => renderFormation(app.profile, id, (key) => {
    const f = normalizeFormation(app.profile);
    if (f.units.includes(key) || f.bosses.includes(key)) { removeFromFormation(app.profile, key); $('formHint').textContent = ''; sound.play('cancel'); }
    else {
      const r = addToFormation(app.profile, key);
      sound.play(r.ok ? 'tap' : 'denied');
      $('formHint').textContent = r.ok ? '' : r.reason === 'full' ? '枠がいっぱいです。編成の魔物をタップして外してください' : 'この魔物はまだ編成できません';
    }
    save(); redraw();
  });
  app.formRedraw = redraw;
  redraw();
  // 1-2：編成の手順つき説明（最初の1回）
  if (STAGES[id].tutorial === 'hints' && !app.profile.story['tip:form'] && !stutor.active) stutor.start(FORM_GUIDE, () => { app.profile.story['tip:form'] = true; save(); });
  show('scForm');
}
$('btnSortie').addEventListener('click', () => { if (app.vsForm) { app.vsForm.ready(); return; } if (normalizeFormation(app.profile).units.length) startStage(app.stageId); });
$('btnFormBack').addEventListener('click', () => { if (app.vsForm) { app.vsForm.back(); return; } toRecon(app.stageId); });
$('btnEnemyInfo').addEventListener('click', () => { renderEnemyInfo(app.stageId, app.profile); $('ovEnemy').hidden = false; });
$('btnEnemyClose').addEventListener('click', () => { $('ovEnemy').hidden = true; });
$('btnUnitClose').addEventListener('click', () => { $('ovUnit').hidden = true; });
$('ovUnit').addEventListener('click', (e) => { if (e.target.id === 'ovUnit') $('ovUnit').hidden = true; });
const speakerKey = (name) => ({ ティウ: 'tiw', モッ: 'mot', ワーン: 'waan', コイ: 'koi' }[name] || name);
$('btnToTitle').addEventListener('click', toTitle);
// 全体マップ（2026-11-29。「オープニングを見る」の場所に置きかえ）
$('btnWorldMap').addEventListener('click', () => { sound.play('page'); show('scWorld'); renderWorldMap(app.profile, $('worldMap'), $('worldLabels'), $('worldCount'), (c) => { sound.play('page'); toSelect(c); }); });
$('btnWorldBack').addEventListener('click', () => toSelect(app.lastChapter));
$('btnUpgrade').addEventListener('click', () => { app.upBack = null; toUpgrade(); });
// 編成画面から強化へ（2026-12-05）。もどると編成画面に戻り、強化した数値で編成を見直せる
$('btnFormUpgrade').addEventListener('click', () => { app.upBack = () => toForm(app.stageId); toUpgrade(); });

// ---------- 強化 ----------
function toUpgrade() {
  const redraw = () => renderUpgrade(app.profile, (k) => { if (levelUpUnit(app.profile, k).ok) { sound.play('levelup'); save(); redraw(); } else sound.play('denied'); }, (id) => { if (buyUpgrade(app.profile, id).ok) { sound.play('lord_up'); save(); redraw(); } else sound.play('denied'); }, (k, t) => { sound.play('tap'); renderEvolveConfirm(app.profile, k, t); $('ovEvolve').hidden = false; app.evolving = { k, t, redraw }; }, (k) => { if (switchBranch(app.profile, k).ok) { sound.play('levelup'); save(); redraw(); } else sound.play('denied'); }, (k) => { sound.play('page'); renderUnitInfo(app.profile, k); $('ovUnit').hidden = false; });
  app.upRedraw = redraw;
  redraw();
  show('scUpgrade');
}
// モンスター図鑑（2026-12-17）：強化画面の左下から。もどると強化画面へ
$('btnBook').addEventListener('click', () => { sound.play('page'); renderBook(app.profile, (k, boss) => { sound.play('page'); openBookEntry(app.profile, k, boss); }); show('scBook'); $('bookList').scrollTop = 0; });
$('btnBookBack').addEventListener('click', () => { sound.play('page'); show('scUpgrade'); });
// 進化の神殿（2026-12-17）：図鑑の隣のボタンから。進化と分岐の入れかえはここで。もどると強化画面へ（お知らせも描き直す）
function toTemple() {
  const redraw = () => renderTemple(app.profile, (k, t) => { sound.play('tap'); renderEvolveConfirm(app.profile, k, t); $('ovEvolve').hidden = false; app.evolving = { k, t, redraw }; }, (k) => { if (switchBranch(app.profile, k).ok) { sound.play('levelup'); save(); redraw(); } else sound.play('denied'); }, (k) => { sound.play('page'); renderUnitInfo(app.profile, k); $('ovUnit').hidden = false; });
  redraw(); show('scTemple'); $('templeList').scrollTop = 0;
}
$('btnTemple').addEventListener('click', () => { sound.play('page'); toTemple(); });
$('btnTempleBack').addEventListener('click', () => { sound.play('page'); if (app.upRedraw) app.upRedraw(); show('scUpgrade'); });
$('btnUpBack').addEventListener('click', () => { const b = app.upBack; app.upBack = null; if (b) b(); else toSelect(); });

// ---------- 戦闘 ----------
const hud = new Hud({
  summon(key) {
    const b = app.battle; if (!b || app.screen !== 'battle') return;
    const chk = b.canSummon(key);
    if (chk.ok && b.pvp) { pvp.command({ type: 'summon', key }); return; } // 対戦：2台そろえて実行（ロックステップ）
    if (chk.ok) { b.queue({ type: 'summon', key }); tutor.notify('summon', key); }
    else { hud.deny(key); hud.toast(reasonText(chk, b.config.demonCap)); sound.play('denied'); }
  },
  furnace() {
    const b = app.battle; if (!b || app.screen !== 'battle') return;
    const chk = b.canUpgradeFurnace();
    if (chk.ok && b.pvp) { sound.play('furnace'); pvp.command({ type: 'furnace' }); hud.toast(`魔力炉 Lv${b.furnaceLv + 1}！ 魔力の上限と回復が上がった`, true); return; }
    if (chk.ok) { sound.play('furnace'); b.queue({ type: 'furnace' }); hud.toast(`魔力炉 Lv${b.furnaceLv + 1}！ 魔力の上限と回復が上がった`, true); tutor.notify('furnace'); }
    else { hud.toast(reasonText(chk)); sound.play('denied'); }
  },
  spell() {
    const b = app.battle; if (!b || app.screen !== 'battle') return;
    const chk = b.canCastSpell();
    if (chk.ok && b.pvp) { sound.play('tap'); pvp.command({ type: 'spell' }); return; }
    if (chk.ok) { sound.play('tap'); b.queue({ type: 'spell' }); tutor.notify('spell'); }
    else { hud.toast(reasonText(chk)); sound.play('denied'); }
  },
  speed(v) { if (app.battle && app.battle.pvp) return; clock.speed = v; hud.setSpeed(v); }, // 対戦は等速・一時停止なし
  pause() { if (app.battle && app.battle.pvp) return; if (app.screen === 'battle' && app.battle && !app.battle.result && !tutor.pausing && !app.forced) setPaused(!clock.paused); },
});

// ---------- 対戦（プレイヤー VS プレイヤー・2026-12-14）。画面と通信は js/ui/pvp.js ----------
const pvp = initPvp({ app, show, renderer, hud, sound, getProfile: () => app.profile, toTitle: () => toTitle(), toArena: () => toSelect(CHAPTER_ARENA) });

// ---------- 特殊イベント「壊滅した町」（js/data/event_ruin.js） ----------
// ①② 会話 → 特殊戦闘（強制敗北。③の台詞を吹き出しで）→ ④ → 選択肢 → ⑤A/B → ⑥ → ステージ選択
function startRuinEvent() {
  app.event = 'ruin';
  makeScene('ex-1'); renderer.camX = 0;
  show(null);
  talk.play(RUIN_EVENT.DISCOVER, 'ruin', () => startStage('ex-1', { forced: true }));
}
// branch：'charger'＝ワニ将軍が倒された（専用会話のあと、提案から合流）／それ以外＝通常の敗北
function ruinAfterDefeat(branch) {
  makeScene('ex-1'); renderer.camX = 0;
  show(null);
  const lines = branch === 'charger' ? [...RUIN_EVENT.CHARGER_DOWN, ...RUIN_EVENT.AFTER_DEFEAT.slice(RUIN_EVENT.PROPOSAL_FROM)] : RUIN_EVENT.AFTER_DEFEAT;
  talk.play(lines, 'ruin', () => {
    $('btnChoiceA').textContent = RUIN_EVENT.CHOICES.recruit;
    $('btnChoiceB').textContent = RUIN_EVENT.CHOICES.reject;
    $('ovChoice').hidden = false;
  });
}
function ruinChoose(choice) {
  $('ovChoice').hidden = true;
  finishRuinEvent(app.profile, choice); save(); // 選んだ時点で記録（加入・再戦の状態）
  const lines = [...(choice === 'recruit' ? RUIN_EVENT.RECRUIT : RUIN_EVENT.REJECT), ...RUIN_EVENT.MARCH];
  talk.play(lines, 'ruin', () => { app.event = null; toSelect(); });
}
$('btnChoiceA').addEventListener('click', () => ruinChoose('recruit'));
$('btnChoiceB').addEventListener('click', () => ruinChoose('reject'));

function startStage(id, opts = {}) {
  app.ruinBranch = null;
  if (joinPending(app.profile, id)) { joinBoss(app.profile, id); save(); } // 演出をとおらずに始めたときも、幹部は使えるように
  app.stageId = id;
  // 2026-12-09：前の章のステージを遊んだら、終わったあとはその章のステージ選択に戻る（最新のステージなら、これまでどおり次の章へ進む）
  { const c = chapterOf(id); app.playedChapter = c && c.stages && id !== nextStage(app.profile) ? c : null; }
  app.forced = !!opts.forced;
  const st = STAGES[id];
  const seed = Number(params.get('seed')) || ((Date.now() % 100000) + 1);
  const config = { ...CONFIG, spell: resolveSpell(CONFIG.spell, app.profile), furnace: resolveFurnace(CONFIG.furnace, app.profile), enemyPower: enemyPower() }; // 魔王の力（呪文の強化）を反映
  app.jadeBgm = false; // 翠角の双刃鬼の曲（召喚したら切りかえ・2026-12-14）
  app.battle = createBattle({ stage: st, deck: buildDeck(app.profile), humanDefs: HUMANS, config, seed, mana: resolveMana(st.mana, app.profile) });
  app.resultShown = false;
  renderer.fx = [];
  renderer.centerOn(app.battle, app.battle.shrine.x); // 祠（右）から始める
  clock.reset();
  hud.build(app.battle, st);
  hud.setSpeed(clock.speed);
  show('battle');
  setPaused(false);
  // チュートリアル：1-1 は手順つき説明（クリア済みなら出さない）、1-2 はヒント
  const rec = app.profile.stages[id];
  tutor.start(app.battle, st.tutorial === 'guide' && !(rec && rec.cleared) ? 'guide' : st.tutorial === 'hints' ? 'hints' : null);
  app.forcedLines = opts.forced ? RUIN_EVENT.BATTLE_LINES.slice() : null;
  // 初戦（20秒）でもワニ将軍を呼べるように：魔力炉の強化（Lv3まで）と召喚の分の魔力を最初から持たせる（2026-11-26）
  if (opts.forced && app.profile.units.charger && app.profile.units.charger.unlocked) {
    const b = app.battle; const need = BOSSES.charger.cost + CONFIG.furnace.costs[0] + CONFIG.furnace.costs[1];
    b.manaMax = Math.max(b.manaMax, need); b.mana = Math.max(b.mana, need);
  }
}
// 壊滅した町の初戦（強制敗北）：オルドはとても強く呪文も効かない。台本の秒数で吹き出しを出し、最後に敗北
function tickForced(b) {
  if (!app.forced || b.result) return;
  for (const e of b.entities) if (e.key === 'ord' && e.side === 'human' && !e.forcedBoost) {
    // 2026-11-28：「技2発で祠が壊れる」くらいに。ふつうの攻撃は魔物を一撃で倒し、歩く速さは少しゆっくり（60→38）。
    //   カミナリスラッシュ（貫通・祠まで届く）を14秒・29秒ごろに撃つ。1発で前線の魔物をなぎ倒し、祠の約半分を削る → 2発目で祠が壊れて敗北
    const atk = e.def.atk * 10;
    const thunder = { id: 'thunder', name: 'カミナリスラッシュ', type: 'pierce', every: RUIN_EVENT.THUNDER_EVERY, first: RUIN_EVENT.THUNDER_FIRST, windup: 1.1, recover: 0.5, speed: 900, mult: (b.shrine.maxHp * 0.52) / atk };
    e.forcedBoost = true; e.spellImmune = true; e.maxHp = e.hp = 999999; e.def = { ...e.def, atk, speed: 38, skills: [thunder] };
    e.skillCd = { thunder: Math.max(1, RUIN_EVENT.THUNDER_FIRST - b.t) };
  }
  b.base.hp = b.base.maxHp; // 初戦は拠点を壊せない
  // 2026-11-26：召喚したワニ将軍が倒れたら、その場で戦闘を終える（専用会話へ）。初戦だけ
  if (b.entities.some((e) => e.key === 'charger' && e.side === 'demon' && (e.state === 'dead' || e.hp <= 0))) { app.ruinBranch = 'charger'; b.finish('lose'); return; }
  const l = app.forcedLines[0];
  if (l && b.t >= l.at) {
    app.forcedLines.shift();
    $('tutorHintWho').textContent = SKIN.speakers[l.who]; $('tutorHintText').textContent = l.text; $('tutorHint').hidden = false;
  }
  // カミナリスラッシュが飛んでいる間は、ワニ将軍もその一撃で倒れる（2発目で祠と一緒に倒れ → 専用会話へ）
  const ordE = b.entities.find((e) => e.key === 'ord' && e.side === 'human' && e.forcedBoost);
  if (ordE && b.shrine.hp < b.shrine.maxHp * 0.6 && ((ordE.skill && ordE.skill.id === 'thunder') || b.pierces.some((p) => p.src === ordE))) {
    for (const c of b.entities) if (c.key === 'charger' && c.side === 'demon' && c.state !== 'dead') c.hp = Math.min(c.hp, 1);
  }
  // 終わりの秒数になってもワニ将軍が戦っていれば、倒れるまで少し待つ（最大30秒。専用会話を優先）
  const chargerOut = b.entities.some((e) => e.key === 'charger' && e.side === 'demon' && e.state !== 'dead');
  if (b.t >= RUIN_EVENT.BATTLE_END && !(chargerOut && b.t < RUIN_EVENT.BATTLE_END + 30)) { b.shrine.hp = 0; b.finish('lose'); }
}

function setPaused(p) {
  clock.paused = p;
  $('ovPause').hidden = !p;
  hud.setPaused(p);
}
$('btnResume').addEventListener('click', () => setPaused(false));
$('btnRetryP').addEventListener('click', () => startStage(app.stageId));
$('btnQuit').addEventListener('click', () => { app.battle = null; toSelect(); });

const frameEvents = []; // 1フレーム分の戦闘イベント（効果音をまとめて決める）
function onBattleEvent(ev) {
  // 2026-12-14：翠角の双刃鬼を召喚したら専用の曲（ほかの曲より少し大きめに仕上げた音源）。そのあとボスが出ても曲は変えない
  if (ev.type === 'spawn' && ev.side === 'demon' && ev.key === 'jadeoni' && app.screen === 'battle') { app.jadeBgm = true; sound.playBgm('assets/bgm/bgm_jadeoni.mp3'); }
  if (ev.type === 'heroAlarm' && app.screen === 'battle' && !app.jadeBgm) sound.playBgm('assets/bgm/bgm_boss.mp3'); // ボス・強敵が現れた瞬間からボス戦の曲（2026-12-04）
  frameEvents.push(ev);
  if (ev.type === 'denied') hud.deny(ev.key);
  if (ev.type === 'heroAlarm' && app.stageId === '1-5' && STORY.heroLines && STORY.heroLines[ev.who]) { // 旧 1-5 用の一言（最終決戦では出さない）
    const l = STORY.heroLines[ev.who];
    ev.line = { who: SKIN.speakers[l.who], text: l.text };
  }
}

function showResult() {
  app.resultShown = true;
  const b = app.battle;
  if (app.forced) { // 強制敗北：結果も記録もせず、イベントの続きへ
    // 通常の敗北と同時にワニ将軍が倒れていたら、ワニ将軍の専用会話を優先
    const branch = app.ruinBranch || (b.entities.some((e) => e.key === 'charger' && e.side === 'demon' && (e.state === 'dead' || e.hp <= 0)) ? 'charger' : null);
    app.forced = false; app.ruinBranch = null; $('tutorHint').hidden = true;
    setTimeout(() => { app.battle = null; ruinAfterDefeat(branch); }, 1200);
    return;
  }
  const win = b.result === 'win';
  const t = Math.floor(b.t);
  const res = applyResult(app.profile, app.stageId, b.result, Math.round(b.t * 100) / 100); // タイムは 0.01 秒まで記録（ベストタイムの短縮幅を出すため・2026-12-11）
  save();
  app.lastResult = res;
  $('resTitle').textContent = win ? '侵略成功！' : '祠が破られた…';
  $('resTitle').className = win ? 'win' : 'lose';
  $('resText').textContent = win ? `${STAGES[app.stageId].name}を制圧した！` : '魔物の組み合わせや強化を見直して、もう一度挑もう。';
  // 第7章から：進化できる魔物がいるのに進化していないとき、ヴェイルが進化をすすめる（2026-11-25）
  if (!win && STAGES[app.stageId].chapter >= 7 && UNIT_ORDER.some((k) => { const u = app.profile.units[k]; return u && u.unlocked && !u.formKey && u.level >= 5; })) {
    $('resText').textContent = SKIN.speakers.aide + '「' + LOSE_TIPS.evolve + '」';
  }
  if (!win && STAGES[app.stageId].tutorial) { // 第1章：負けた理由の見当を一言
    const priest = b.entities.some((e) => e.side === 'human' && e.state !== 'dead' && e.def.heal);
    $('resText').textContent = SKIN.speakers.aide + '「' + (b.furnaceLv === 1 ? LOSE_TIPS.furnace : b.stats.summoned < 12 ? LOSE_TIPS.few : priest ? LOSE_TIPS.healer : LOSE_TIPS.default) + '」';
  }
  tutor.stop();
  renderRewards(app.stageId, res, win, app.profile);
  if (res.stones > 0) sound.play('coin', { delay: 0.7 }); // 魔界石を受け取った音（崩れる音のあと）
  $('resStats').innerHTML = [
    ['時間', `${Math.floor(t / 60)}分${String(t % 60).padStart(2, '0')}秒`],
    ['召喚した魔物', b.stats.summoned + ' 体'],
    ['倒した人間', b.stats.kills + ' 人'],
    ['魔王の呪文', b.stats.spells + ' 回'],
  ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  const btns = $('resButtons'); btns.innerHTML = '';
  const mk = (label, cls, fn, id) => { const x = document.createElement('button'); x.type = 'button'; x.className = cls; x.textContent = label; if (id) x.id = id; x.addEventListener('click', fn); btns.appendChild(x); };
  if (win) mk('報告を聞く', 'big', afterWin, 'btnReport');
  else { mk('もう一度', 'big', () => startStage(app.stageId), 'btnRetry'); mk('編成を見直す', 'big sub', () => toForm(app.stageId), 'btnReform'); mk('ステージ選択へ', 'big sub', toSelect, 'btnBackSelect'); }
  const toResult = () => { if (app.screen === 'battle' || app.screen === 'scResult') { show('scResult'); if (win) sound.playJingle('assets/bgm/jingle_win.mp3'); else sound.playBgm('assets/bgm/bgm_lose.mp3'); } }; // 勝利のジングル・敗北の曲（2026-12-04）
  setTimeout(() => { if (win && res.bestNew && app.screen === 'battle') playBestTime(res, toResult); else toResult(); }, 800); // 前のベストを縮めたら、先に「ベストタイム！」の演出
}

// ベストタイム更新の演出（2026-12-11）：ロゴが中央に飛び出す（0.15秒で少し大きく → 0.1秒で定位置）→ 着地で金の火花 → 下にクリアタイムと短縮幅 → 約1.5秒見せて結果へ。タップで早送り
for (const f of ['logo_ja', 'logo_en', 'sparks']) new Image().src = `assets/approved/fx/besttime/${f}.png`; // 演出の絵は先に読んでおく
const fmtClear = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
function playBestTime(res, done) {
  const box = $('bestFx');
  box.querySelector('.logo').src = `assets/approved/fx/besttime/logo_${getLang() === 'en' ? 'en' : 'ja'}.png`;
  box.querySelector('.bt').textContent = fmtClear(res.bestTime);
  box.querySelector('.cut').textContent = `前回より ${res.bestCut.toFixed(2)} 秒短縮`;
  localizeDom(box);
  box.hidden = false; box.classList.remove('out'); void box.offsetWidth; box.classList.add('go');
  sound.play('levelup', { delay: 0.25 });
  let ended = false; const t0 = performance.now();
  const end = () => { if (ended) return; ended = true; box.classList.add('out'); done(); setTimeout(() => { box.hidden = true; box.classList.remove('go', 'out'); }, 200); }; // 結果画面を下に出してから、演出を薄くして消す
  const timer = setTimeout(end, 2150); // 時間と短縮幅が出てから約1.5秒
  box.onclick = () => { if (performance.now() - t0 > 400) { clearTimeout(timer); end(); } };
}

// 勝利のあと：側近の報告（初回のみ）→ 戦利品 → 解放 → ステージ選択
function afterWin() {
  const res = app.lastResult;
  const key = 'after:' + app.stageId;
  const lines = res.firstClear && !app.profile.story[key] ? STORY.after[app.stageId] : null;
  show(null);
  talk.play(lines, 'shrine', () => {
    if (lines) { app.profile.story[key] = true; save(); }
    const toLoot = () => { app.unlockQueue = (res.unlockedAll || []).slice(); nextUnlock(); }; // 会話・イベントのあと：新しい仲間の紹介 → ステージ選択（報酬は結果画面で表示ずみ）
    // 6-3 の初回クリア：特殊イベント「大魔王の魔力回復」→ 新機能の解放画面 → 続きの会話（1回だけ・再クリアでは起きない）
    if (app.stageId === '6-3' && crystalPending(app.profile)) { playCrystalEvent(toLoot); return; }
    // 8-4 の初回クリア：特殊イベント「魔王軍の究極進化」→ 新機能の解放画面 → 第9章への進軍（1回だけ）
    if (app.stageId === '8-4' && ultimatePending(app.profile)) { playFeatureEvent(ULTIMATE_EVENT, applyUltimate, toLoot); return; }
    // 9-4 の初回クリア：最終章への進軍 → 最終章解放演出（1回だけ）
    if (app.stageId === '9-4' && finalPending(app.profile)) { playFinalMarch(toLoot); return; }
    // 10-5 の初回クリア：エンディング（大魔王復活 → 世界征服達成画面 → おまけ会話 → THE END）。1回だけ
    if (app.stageId === '10-5' && conquestPending(app.profile)) { playEnding(toLoot); return; }
    toLoot();
  });
}
function playCrystalEvent(done) { playFeatureEvent(CRYSTAL_EVENT, applyCrystal, done); }
// 特殊イベント：会話 → 記録（apply は1回だけ効く）→ 新機能の解放画面 → 続きの会話
const EVENT_BGM = 'assets/bgm/bgm_event.mp3'; // 特殊イベントの曲（2026-12-05）
function playFeatureEvent(EV, apply, done) {
  talk.play(EV.LINES, 'shrine', () => { // 特殊イベント（魔力回復・究極進化）は特殊イベントの曲
    apply(app.profile); save(); // 解放を記録（重複しない）
    const F = EV.FEATURE;
    $('featTitle').textContent = F.title; $('featText').textContent = F.text;
    $('featItems').innerHTML = F.items.map((t) => `<li>・${t}</li>`).join('');
    $('ovFeature').hidden = false;
    app.afterFeature = () => talk.play(EV.AFTER, 'shrine', done, { bgm: EVENT_BGM });
  }, { bgm: EVENT_BGM });
}
function playFinalMarch(done) {
  talk.play(FINAL_MARCH.LINES, 'shrine', () => {
    markFinal(app.profile); save();
    showTitleCard(FINAL_MARCH.TITLE, SKIN.images.finalBg, done);
  });
}
// 文字だけの演出画面（最終章解放・世界征服達成・THE END）。T：{ eyebrow, chapter, name, text, end }（無い項目は出さない）
function showTitleCard(T, bg, done) {
  for (const [id, k] of [['finEyebrow', 'eyebrow'], ['finChapter', 'chapter'], ['finName', 'name'], ['finText', 'text'], ['finEnd', 'end']]) { $(id).textContent = T[k] || ''; $(id).hidden = !T[k]; }
  document.querySelector('#ovFinal .finalCard').classList.toggle('endOnly', !T.name && !!T.end);
  const card = document.querySelector('#ovFinal .finalCard'); card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
  $('ovFinal').style.backgroundImage = bg ? `linear-gradient(rgba(12,6,32,.5), rgba(12,6,32,.5)), url(${bg})` : ''; // 文字が読めるよう少し暗く
  $('ovFinal').hidden = false;
  app.afterFinal = done;
}
// エンディング：ENDING.STEPS の順に進める。SKIN.movies.ending（保留中）があれば、replaces の段の代わりに動画を流す
function playEnding(done) {
  talk.revived = false; // 復活の行から復活後の絵。おまけ会話も復活後のまま
  const finish = done; done = () => { talk.revived = false; finish(); };
  const movie = SKIN.movies && SKIN.movies.ending;
  const steps = ENDING.STEPS.slice();
  let movieShown = false;
  const next = () => {
    const st = steps.shift();
    if (!st) { done(); return; }
    if (movie && movie.src && (movie.replaces || []).includes(st)) { if (movieShown) { next(); return; } movieShown = true; playMovie(movie.src, next); return; }
    if (st === 'lines') talk.play(ENDING.LINES, 'shrine', next);
    else if (st === 'title') { markConquest(app.profile); save(); showTitleCard(ENDING.TITLE, SKIN.images.endingBg, next); } // 世界征服達成をセーブ
    else if (st === 'epilogue') talk.play(ENDING.EPILOGUE, 'shrine', next);
    else if (st === 'credits') playCredits(next);
    else if (st === 'end') showTitleCard(ENDING.END, SKIN.images.endingBg, next);
    else next();
  };
  next();
}
// エンドロール（2026-12-09）：スタッフとキャスト（ゲームのデータから）を下から上へ流す。タップで早送り、スキップで終わる
const CREDITS_BGM = 'assets/bgm/bgm_title.mp3'; // エンドロールの曲（bgm_staff）が届いたら差し替える。今は魔王軍のテーマ
function playCredits(done) {
  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const sec = (title, items) => `<section><h3>${esc(title)}</h3>${items.map((t) => `<p>${esc(t)}</p>`).join('')}</section>`;
  const nm = (k) => SKIN.names[k] || k;
  const forms = (k) => [k, k + '_2', k + '_3a', k + '_3b'].map((f) => SKIN.names[f]).filter((v, i, a) => v && a.indexOf(v) === i).join(' ／ '); // 名前の無い形（まだ無い最終進化）は出さない
  const heroes = Object.values(HUMANS).filter((h) => h.hero && h.name !== '竜人オルド' && h.name !== '国王');
  const html = `<div class="crTitle"><p class="crSub">― 封印の大魔王と側近 ―</p><h2>魔王軍の世界侵略</h2></div>`
    + sec('大魔王', ['大魔王バーン']) + sec('側近', [SKIN.speakers.aide || 'ヴェイル'])
    + sec('魔王軍の幹部', BOSS_ORDER.map(nm))
    + sec('魔王軍の魔物たち', UNIT_ORDER.map(forms))
    + sec('人間軍', heroes.map((h) => h.name))
    + STAFF.map((x) => sec(x.role, x.names)).join('')
    + `<div class="crEnd"><p>ご覧いただき、ありがとうございました</p><h2>魔王軍の世界侵略</h2></div>`;
  const roll = $('creditRoll'); roll.innerHTML = html;
  const ov = $('ovCredits'); ov.hidden = false;
  const prevBgm = sound.bgmSrc; sound.playBgm(CREDITS_BGM);
  const view = roll.parentElement; const H = view.clientHeight; const total = roll.scrollHeight + H;
  let y = 0; let fast = false; let last = performance.now(); let raf = 0; let ended = false;
  const finish = () => { if (ended) return; ended = true; cancelAnimationFrame(raf); ov.hidden = true; ov.onpointerdown = ov.onpointerup = null; $('btnCreditsSkip').onclick = null; sound.playBgm(prevBgm || null); done(); };
  const step = (now) => { const dt = Math.min(0.1, (now - last) / 1000); last = now; y += (total / CREDITS_TIME) * dt * (fast ? 4 : 1); roll.style.transform = `translateY(${H - y}px)`; if (y >= total) { setTimeout(finish, 600); return; } raf = requestAnimationFrame(step); };
  ov.onpointerdown = (e) => { if (e.target.id !== 'btnCreditsSkip') fast = true; }; ov.onpointerup = () => { fast = false; };
  $('btnCreditsSkip').onclick = (e) => { e.stopPropagation(); finish(); };
  roll.style.transform = `translateY(${H}px)`; raf = requestAnimationFrame(step);
}
function playMovie(src, done) {
  const v = $('movieVideo'); const ov = $('ovMovie');
  const end = () => { v.pause(); v.removeAttribute('src'); ov.hidden = true; v.onended = v.onerror = null; $('btnMovieSkip').onclick = null; done(); };
  v.onended = end; v.onerror = end; $('btnMovieSkip').onclick = end;
  v.src = src; ov.hidden = false;
  const pr = v.play(); if (pr && pr.catch) pr.catch(() => {});
}
$('btnFinalNext').addEventListener('click', () => { $('ovFinal').hidden = true; const f = app.afterFinal; app.afterFinal = null; if (f) f(); });
$('btnEvoYes').addEventListener('click', () => { const e = app.evolving; $('ovEvolve').hidden = true; app.evolving = null; if (e && tryEvolve(app.profile, e.k, e.t).ok) { sound.play('levelup'); save(); e.redraw(); } else sound.play('denied'); });
$('btnEvoNo').addEventListener('click', () => { $('ovEvolve').hidden = true; app.evolving = null; });
$('btnFeatNext').addEventListener('click', () => { $('ovFeature').hidden = true; const f = app.afterFeature; app.afterFeature = null; if (f) f(); });
// 解放した仲間を1体ずつ見せる（複数のときは順に）
function nextUnlock() {
  const q = app.unlockQueue || [];
  const u = q.shift();
  if (u) { renderUnlock(u); app.profile.seen[u] = true; save(); show('scUnlock'); }
  else toSelect();
}
$('btnUnlockNext').addEventListener('click', () => { const j = app.joinThen; if (j) { app.joinThen = null; j(); } else nextUnlock(); });

// ---------- 画面の大きさ ----------
function fit() {
  const w = window.innerWidth; const h = window.innerHeight;
  const portrait = h > w && Math.min(w, h) < 900;
  document.body.classList.toggle('portrait', portrait);
  const u = Math.min(w / VIEW_W, h / VIEW_H);
  document.documentElement.style.setProperty('--u', u + 'px');
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  renderer.resize(VIEW_W * u, VIEW_H * u, dpr);
  if (portrait && app.screen === 'battle' && app.battle && !app.battle.pvp && !app.battle.result && !clock.paused) setPaused(true);
}
window.addEventListener('resize', fit);
window.addEventListener('orientationchange', () => setTimeout(fit, 200));

// ---------- 戦場のドラッグ・地図のタップ ----------
let drag = null;
const toLogical = (ev) => {
  const r = canvas.getBoundingClientRect();
  const x = (ev.clientX - r.left) / r.width * VIEW_W;
  return { x: renderer.mirror ? VIEW_W - x : x, y: (ev.clientY - r.top) / r.height * VIEW_H }; // 対戦のゲストは画面が左右反転
};
canvas.addEventListener('pointerdown', (ev) => {
  const b = app.battle; if (!b || app.screen !== 'battle') return;
  const p = toLogical(ev); const m = MINIMAP;
  if (p.y >= m.y - 10 && p.y <= m.y + m.h + 10 && p.x >= m.x - 10 && p.x <= m.x + m.w + 10) {
    renderer.centerOn(b, (p.x - m.x) / m.w * b.stage.length); drag = { mini: true };
  } else drag = { x: p.x, cam: renderer.camX };
  canvas.setPointerCapture(ev.pointerId);
});
canvas.addEventListener('pointermove', (ev) => {
  const b = app.battle; if (!drag || !b) return;
  const p = toLogical(ev);
  if (drag.mini) renderer.centerOn(b, (p.x - MINIMAP.x) / MINIMAP.w * b.stage.length);
  else { renderer.camX = drag.cam - (p.x - drag.x); renderer.clampCam(b); }
});
const endDrag = () => { drag = null; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', (ev) => { const b = app.battle; if (!b || app.screen !== 'battle') return; ev.preventDefault(); renderer.camX += (ev.deltaX || ev.deltaY); renderer.clampCam(b); }, { passive: false });

// ---------- キーボード（PC） ----------
const keysDown = new Set();
window.addEventListener('keydown', (ev) => {
  if (!$('scSlides').hidden) { // オープニングのスライド：Enter・スペースで次へ、Esc でスキップ
    if ((ev.key === 'Enter' || ev.key === ' ') && app.slideNext) { app.slideNext(); ev.preventDefault(); }
    else if (ev.key === 'Escape' && app.slideSkip) { const f = app.slideSkip; app.slideSkip = null; f(); }
    return;
  }
  if (talk.active) {
    if (ev.key === 'Enter' || ev.key === ' ') { talk.next(); ev.preventDefault(); }
    else if (ev.key === 'Escape') talk.finish();
    return;
  }
  if (app.screen !== 'battle' || !app.battle) return;
  if (tutor.pausing && (ev.key === 'Enter' || ev.key === ' ')) { tutor.next(); ev.preventDefault(); return; } // 説明を Enter で送る
  if (ev.repeat && !['ArrowLeft', 'ArrowRight'].includes(ev.key)) return;
  keysDown.add(ev.key);
  const b = app.battle;
  const n = ev.key === '0' ? 10 : Number(ev.key);
  if (n >= 1 && n <= b.deck.length) { hud.press(n - 1); hud.h.summon(b.deck[n - 1].key); }
  else if (ev.key === 'q' || ev.key === 'Q') hud.h.furnace();
  else if (ev.key === ' ') { hud.h.spell(); ev.preventDefault(); }
  else if (ev.key === 's' || ev.key === 'S') hud.h.speed(clock.speed === 1 ? 2 : 1);
  else if (ev.key === 'p' || ev.key === 'P' || ev.key === 'Escape') hud.h.pause();
});
window.addEventListener('keyup', (ev) => keysDown.delete(ev.key));

// ---------- ループ ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const b = app.screen === 'battle' || app.screen === 'scResult' ? app.battle : null;
  if (b) {
    if (app.screen === 'battle' && !b.result) {
      if (b.pvp) pvp.advance(dt); // 対戦：両者の入力がそろった分だけ進める
      else {
        const n = clock.advance(dt);
        for (let i = 0; i < n; i++) b.step();
      }
    }
    if (keysDown.has('ArrowLeft')) { renderer.camX -= 700 * dt; renderer.clampCam(b); }
    if (keysDown.has('ArrowRight')) { renderer.camX += 700 * dt; renderer.clampCam(b); }
    if (app.screen === 'battle' && !b.pvp) { tutor.tick(b, now); tickForced(b); }
    renderer.consume(b, onBattleEvent);
    if (app.screen === 'battle') battleSounds(frameEvents, b);
    frameEvents.length = 0;
    if (b.pvp) renderer.render(b, b.result ? 1 : pvp.alpha(), dt);
    else renderer.render(b, clock.paused || b.result ? 1 : clock.alpha(), clock.paused ? 0 : dt * clock.speed);
    hud.update(b);
    if (b.result && !app.resultShown && !b.pvp) showResult(); // 対戦の結果は js/ui/pvp.js（サーバーの確定を待つ）
  } else if (app.scene) {
    // 背景だけ（タイトル・ステージ選択・会話）：ゆっくり横へ流す
    if (app.screen === 'scTitle') { renderer.camX = (renderer.camX + dt * 18) % Math.max(1, app.scene.stage.length - VIEW_W); }
    app.scene.events.length = 0;
    renderer.render(app.scene, 1, dt);
  }
  requestAnimationFrame(frame);
}

// テスト・不具合調査用（ゲームの進行には使わない）
// テストプレイ用の敵の強さ。?full を付けると本番の強さ（自動テストもこちら）。?easy で自動テスト中も弱く
function enemyPower() { try { const q = new URLSearchParams(location.search); if (q.has('easy')) return TEST_ENEMY_POWER; if (q.has('full') || navigator.webdriver) return 1; } catch { /* */ } return TEST_ENEMY_POWER; }
startPointer();
if (enemyPower() !== 1) { const t = document.createElement('div'); t.id = 'testBadge'; t.textContent = `テスト中：敵の強さ ${Math.round(enemyPower() * 100)}%`; document.body.appendChild(t); }
window.__game = {
  app, clock, renderer, talk, SKIN, sound,
  get battle() { return app.battle; },
  startStage, toSelect, toTitle, toRecon, toForm, tutor, stutor, startRuinEvent, tickForced, playEnding, pvp,
};

document.addEventListener('visibilitychange', () => { if (document.hidden && app.screen === 'battle' && app.battle && !app.battle.pvp && !app.battle.result) setPaused(true); });
document.addEventListener('dblclick', (ev) => ev.preventDefault());

applyUiSkin();
installUiSounds($('game'));
// タイトルの音量スライダー：つまみの左側を紫で塗る（--p）
for (const r of document.querySelectorAll('.volume input[type=range]')) { const f = () => r.style.setProperty('--p', r.value + '%'); f(); r.addEventListener('input', f); }
preloadWorldMap();
fit();
toTitle();
pvp.boot(); // 招待リンク（?room=）から開いた・対戦中にページを読み直した
requestAnimationFrame(frame);
