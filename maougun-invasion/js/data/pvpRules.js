/* 対戦モードのルールと、試合で使う「仮のプロフィール」（2026-12-14）
 *
 * - ルールはホストが試合ごとに決める（通常枠・幹部枠・呪文・制限時間・背景の章・育成条件）。
 * - 育成条件（現在／Lv.MAX／Lv.1）は、本編のセーブをコピーした「仮のプロフィール」で表す。
 *   本編のセーブには書き込まない（編成は対戦専用の保存場所に別に残す）。
 * - 試合に送るのは、戦闘に必要な数値だけ（編成の魔物の能力・魔力・魔力炉・呪文）。セーブ全体は送らない。
 */
import { UNITS, UNIT_ORDER, BOSSES, BOSS_ORDER, EVOLUTIONS } from './units.js';
import { STAGE_ORDER, CHAPTERS, CONFIG } from './stages.js';
import { newProfile, migrate, MAX_UNIT_LEVEL, UPGRADES, normalizeFormation, buildDeck, resolveMana, resolveSpell, resolveFurnace, canForm } from './progress.js';

export const PVP_VERSION = 3; // 2026-12-21：ルールに「編成（自分で選ぶ／ランダム）」を足した // 対戦のルール・戦闘の版。2台で違えば試合を始めない（ゲームを更新してもらう）
export const GROWTHS = ['current', 'max', 'lv1'];
export const GROWTH_LABEL = { current: '現在', max: 'Lv.MAX', lv1: 'Lv.1' };
export const GROWTH_DESC = {
  current: 'それぞれのセーブのまま（解放ずみの仲間・レベル・進化・大魔王の力）',
  max: '全員を解放・レベル最大・最終形態・大魔王の力も最大',
  lv1: '全員を解放・レベル1・最初の姿・大魔王の力もなし',
};
export const MINUTES = [3, 5, 7];
export const CHAPTER_IDS = CHAPTERS.filter((c) => !c.special && typeof c.id === 'number').map((c) => c.id);
export const DEFAULT_RULES = { units: 6, bosses: 2, spell: true, minutes: 5, chapter: 'arena', growth: 'current', pick: 'free' };
export const PICKS = ['free', 'random']; // 編成：自分で選ぶ／ランダム（2026-12-21）
export const PICK_LABEL = { free: '自分で選ぶ', random: 'ランダム' }; // 2026-12-17：背景のはじめは決戦場
export const PVP_FPS = 30;
export const PVP_LENGTH = 1500;     // 戦場の長さ（どの章の背景でも同じ）
export const PVP_SHRINE_HP = 10000; // 祠の最大HP（両軍とも同じ）
export const PVP_MANA = { start: 400, max: 1000, regen: 28 }; // 第2章以降の本編と同じ（大魔王の力はこの上に足す）

// 届いたルールを正しい範囲に直す（ホスト以外から来た値・古い値でも壊れないように）
export function cleanRules(r = {}) {
  const n = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
  return {
    units: n(r.units, 1, 6, DEFAULT_RULES.units),
    bosses: n(r.bosses, 0, 2, DEFAULT_RULES.bosses),
    spell: r.spell !== false,
    minutes: MINUTES.includes(r.minutes) ? r.minutes : DEFAULT_RULES.minutes,
    chapter: r.chapter === 'arena' || r.chapter === 'random' || CHAPTER_IDS.includes(r.chapter) ? r.chapter : 'arena',
    growth: GROWTHS.includes(r.growth) ? r.growth : DEFAULT_RULES.growth,
    pick: r.pick === 'random' ? 'random' : 'free',
  };
}
export const framesFor = (rules) => rules.minutes * 60 * PVP_FPS; // 3分＝5400・5分＝9000・7分＝12600

// 試合の戦場（背景だけ章のもの。人間軍・章の仕掛けは無し）
export function pvpStage(chapter) {
  if (chapter === 'arena') return { id: 'pvp', chapter: 10, bg: 'arena', arena: true, name: '決戦場', length: PVP_LENGTH, shrineHp: PVP_SHRINE_HP, baseHp: PVP_SHRINE_HP, mana: PVP_MANA, theme: 'plaza', spawns: [] }; // 決戦場（曲は終盤の戦闘曲）
  return { id: 'pvp', chapter, name: '対戦', length: PVP_LENGTH, shrineHp: PVP_SHRINE_HP, baseHp: PVP_SHRINE_HP, mana: PVP_MANA, theme: 'plaza', spawns: [] };
}

// 最終形態のキー。分岐（A／B）は choice（'a'|'b'）で選ぶ。進化しない魔物・幹部はそのまま
export function finalFormOf(key, choice = 'a') {
  let k = key; let def = UNITS[key];
  for (let i = 0; def && def.evolvesTo && i < 4; i++) {
    const next = Array.isArray(def.evolvesTo) ? (def.evolvesTo.find((t) => t.endsWith(choice)) || def.evolvesTo[0]) : def.evolvesTo;
    if (!EVOLUTIONS[next] || EVOLUTIONS[next].ready === false) break;
    k = next; def = EVOLUTIONS[next];
  }
  return k;
}
// 最終形態が A／B に分かれる魔物か
export const hasBranch = (key) => finalFormOf(key, 'a') !== finalFormOf(key, 'b');

/* 育成条件に合わせた仮のプロフィール。real：本編のプロフィール（変えない）。branch：{ key: 'a'|'b' }（Lv.MAX の最終形態の選択）
 * slots：ルールの枠数（編成画面と normalizeFormation が使う） */
export function makeVsProfile(real, growth, rules, branch = {}) {
  let p;
  if (growth === 'current') p = migrate(JSON.parse(JSON.stringify(real)));
  else {
    p = newProfile();
    for (const k of [...UNIT_ORDER, ...BOSS_ORDER]) p.units[k] = { unlocked: true, level: 1, form: 0 };
    if (growth === 'max') {
      for (const k of [...UNIT_ORDER, ...BOSS_ORDER]) {
        const fk = UNITS[k] ? finalFormOf(k, branch[k] || 'a') : k;
        const tier = fk !== k && EVOLUTIONS[fk] ? EVOLUTIONS[fk].tier : 1;
        p.units[k] = { unlocked: true, level: MAX_UNIT_LEVEL, form: tier - 1, ...(fk !== k ? { formKey: fk } : {}) };
      }
      for (const id of Object.keys(UPGRADES)) p.upgrades[id] = UPGRADES[id].max;
      for (const id of STAGE_ORDER) p.stages[id] = { cleared: true, clears: 1, stars: 3 };
      p.events = { crystal: { done: true }, ultimate: { done: true }, ruin: { done: true, choice: 'recruit', recruited: true } };
    }
  }
  p.vsSlots = { units: rules.units, bosses: rules.bosses };
  p.vsGrowth = growth;
  return p;
}

// 対戦の編成は本編とは別に、育成条件ごとに端末へ保存する（本編の編成・セーブは変えない）
const FORM_KEY = 'maougunInvasion.vsForm';
export function loadVsForm(growth) {
  try { const all = JSON.parse(localStorage.getItem(FORM_KEY) || '{}'); return all[growth] || null; } catch { return null; }
}
export function saveVsForm(growth, f, branch) {
  try { const all = JSON.parse(localStorage.getItem(FORM_KEY) || '{}'); all[growth] = { units: f.units.slice(), bosses: f.bosses.slice(), branch: { ...(branch || {}) } }; localStorage.setItem(FORM_KEY, JSON.stringify(all)); } catch { /* 保存できない環境 */ }
}
// 仮のプロフィールに、保存してある対戦の編成を入れる（無ければ本編の編成 → 足りなければ順に埋める）
export function applyVsForm(p, saved) {
  const f = p.formation;
  if (saved) { f.units = saved.units.slice(); f.bosses = saved.bosses.slice(); }
  normalizeFormation(p);
  if (!f.units.length) for (const k of UNIT_ORDER) if (f.units.length < p.vsSlots.units && canForm(p, k) && !f.units.includes(k)) f.units.push(k);
  return f;
}

// ランダム編成（2026-12-21）：編成できる魔物から、枠いっぱいまでランダムに選ぶ。rnd は 0〜1 の乱数
export function randomFormation(p, rnd = Math.random) {
  const pick = (ks, n) => { const a = ks.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };
  p.formation.units = pick(UNIT_ORDER.filter((k) => canForm(p, k)), p.vsSlots.units);
  p.formation.bosses = pick(BOSS_ORDER.filter((k) => canForm(p, k)), p.vsSlots.bosses);
  normalizeFormation(p);
  return p.formation;
}
// Lv.MAX のランダム編成：最終形態の A／B もランダム
export function randomBranch(rnd = Math.random) { const b = {}; for (const k of UNIT_ORDER) if (hasBranch(k)) b[k] = rnd() < 0.5 ? 'a' : 'b'; return b; }

// 試合に送る数値（編成の魔物の能力・魔力・魔力炉・呪文）。name：表示名
export function buildLoadout(p, rules, name) {
  const f = normalizeFormation(p);
  if (!f.units.length) return null; // 通常枠は最低1体
  return {
    name: String(name || '').slice(0, 12),
    deck: buildDeck(p),
    mana: resolveMana(PVP_MANA, p),
    furnace: resolveFurnace(CONFIG.furnace, p),
    spell: resolveSpell(CONFIG.spell, p),
    forms: [...f.units, ...f.bosses].map((k) => { const u = p.units[k] || {}; return { key: k, skin: u.formKey || k, level: u.level || 1, boss: !!BOSSES[k] }; }),
  };
}

// 受け取った編成がルールに合っているか（枠の数・重複・知らない魔物）。合っていなければ理由を返す
export function checkLoadout(lo, rules) {
  if (!lo || !Array.isArray(lo.deck)) return 'empty';
  const units = lo.deck.filter((d) => !d.unique); const bosses = lo.deck.filter((d) => d.unique);
  if (!units.length) return 'empty';
  if (units.length > rules.units || bosses.length > rules.bosses) return 'slots';
  const keys = lo.deck.map((d) => d.key);
  if (new Set(keys).size !== keys.length) return 'dup';
  if (keys.some((k) => !UNITS[k] && !BOSSES[k])) return 'unknown';
  return null;
}
