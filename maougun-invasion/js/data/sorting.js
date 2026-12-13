/* 魔物の並び替え（2026-12-13）。強化画面と編成画面の控えで共通。選んだ並びは端末に保存（セーブとは別）。
 *   type  ：種類別（近接 → 高速 → 盾 → 遠距離 → 魔法 → 回復 → 特殊 → 幹部）。同じ種類の中は弱い順
 *   power ：強さ順（弱い → 強い）。いまのレベルと進化をふくめた体力と1秒あたりの攻撃から
 *   join  ：仲間になった順（最初からの8体 → 章コンプリートの報酬を章の順に）
 *   cost  ：魔力順（安い → 高い）
 *   level ：レベル順（低い → 高い） */
import { UNITS, BOSSES, UNIT_ORDER, BOSS_ORDER } from './units.js';
import { START_UNITS, COMPLETE_REWARDS, resolveUnit } from './progress.js';

export const SORTS = ['type', 'power', 'join', 'cost', 'level'];
export const SORT_LABEL = { type: '種類別', power: '強さ順', join: '仲間になった順', cost: '魔力順', level: 'レベル順' };
export const GROUPS = ['melee', 'fast', 'guard', 'ranged', 'magic', 'heal', 'special', 'boss'];
export const GROUP_LABEL = { melee: '近接', fast: '高速', guard: '盾', ranged: '遠距離', magic: '魔法', heal: '回復', special: '特殊', boss: '幹部' };
const GROUP_OF = {
  mass: 'melee', vanguard: 'melee', skeleton: 'melee', horseknight: 'melee',
  fast: 'fast', flamecat: 'fast',
  tank: 'guard', ogre: 'guard',
  ranged: 'ranged', mallet: 'ranged', lion: 'ranged',
  area: 'magic', witch: 'magic',
  healer: 'heal', hornimp: 'heal',
  whim: 'special',
};
export function groupOf(key) {
  if (BOSSES[key]) return 'boss';
  if (GROUP_OF[key]) return GROUP_OF[key];
  const d = UNITS[key] || {}; // 新しい魔物で表に無いとき：攻撃の種類から
  return d.heal ? 'heal' : d.attackType === 'melee' ? 'melee' : d.attackType === 'mid' ? 'magic' : 'ranged';
}

const KEY = 'maougunInvasion.sort';
export function getSort() { try { const v = localStorage.getItem(KEY); return SORTS.includes(v) ? v : 'type'; } catch { return 'type'; } }
export function setSort(v) { try { localStorage.setItem(KEY, v); } catch { /* 保存できない環境 */ } }
export const nextSort = (v) => SORTS[(SORTS.indexOf(v) + 1) % SORTS.length];

// 強さの目安：体力 × 1秒あたりの攻撃 の平方根（レベル・進化をふくむ）
export function powerOf(key, p) {
  const d = resolveUnit(key, p);
  return Math.sqrt(Math.max(1, d.hp) * Math.max(1, d.atk / (d.interval || 1)));
}
function joinRank(key) {
  const b = BOSS_ORDER.indexOf(key); if (b >= 0) return 10000 + b;
  const s = START_UNITS.indexOf(key); if (s >= 0) return s;
  const rc = Object.entries(COMPLETE_REWARDS).find(([, u]) => [].concat(u).includes(key));
  if (rc) return 100 * Number(rc[0]) + [].concat(rc[1]).indexOf(key);
  return 5000 + UNIT_ORDER.indexOf(key);
}

/** keys を mode の順に並べた新しい配列。幹部はいつも通常の魔物のあと */
export function sortUnits(keys, p, mode = 'type') {
  const pw = new Map(keys.map((k) => [k, powerOf(k, p)]));
  const lv = (k) => (p.units[k] && p.units[k].level) || 1;
  const by = {
    type: (a, b) => GROUPS.indexOf(groupOf(a)) - GROUPS.indexOf(groupOf(b)) || pw.get(a) - pw.get(b),
    power: (a, b) => pw.get(a) - pw.get(b),
    join: (a, b) => joinRank(a) - joinRank(b),
    cost: (a, b) => resolveUnit(a, p).cost - resolveUnit(b, p).cost || pw.get(a) - pw.get(b),
    level: (a, b) => lv(a) - lv(b) || pw.get(a) - pw.get(b),
  }[mode] || (() => 0);
  const boss = (k) => (BOSSES[k] ? 1 : 0);
  return [...keys].sort((a, b) => boss(a) - boss(b) || by(a, b) || joinRank(a) - joinRank(b));
}
