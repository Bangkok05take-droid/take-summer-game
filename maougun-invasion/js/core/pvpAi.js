/* コンピューター対戦（2026-12-20）：対戦モードの相手をコンピューターが受け持つ。
 *
 * - ルール・育成条件・魔力・魔物の強さはプレイヤーと同じ（ずるはしない）。強さの違いは「編成の選び方」と「考え方」だけ。
 *   イージー　　：編成はおまかせ（でたらめ）。ゆっくり考え、ときどき何もしない。魔力炉は上げない。
 *   ノーマル　　：強い編成から1体入れかえ。ときどき迷う。魔力炉は少し。
 *   ハード　　　：強い編成。魔力が足りないときだけ魔力炉を上げる。呪文は敵が固まったときに。
 *   ベリーハード：ハードより速く考え、攻められるとすぐに守る。
 *   値はコンピューター同士を何百試合も戦わせて決めた（育成 現在／Lv.MAX／Lv.1 のそれぞれで、上の強さが勝ち越す）。
 * - 試合の計算（PvpBattle）は変えない。操作（召喚・魔力炉・呪文）を、人と同じ入口（ロックステップの入力）で入れる。
 */
import { other } from './pvp.js';
import { UNIT_ORDER, BOSS_ORDER } from '../data/units.js';
import { canForm, resolveUnit, normalizeFormation, resolveMana, resolveFurnace } from '../data/progress.js';
import { PVP_MANA } from '../data/pvpRules.js';
import { CONFIG } from '../data/stages.js';

export const CPU_LEVELS = ['easy', 'normal', 'hard', 'veryhard', 'nightmare', 'abyss'];
export const CPU_LABEL = { easy: 'イージー', normal: 'ノーマル', hard: 'ハード', veryhard: 'ベリーハード', nightmare: 'ナイトメア', abyss: 'アビス' };
export const CPU_DESC = {
  easy: '編成はおまかせ。のんびり考える。はじめての対戦に',
  normal: 'ほどほどに考える。ときどき迷う',
  hard: '強い編成を組み、魔力炉と呪文も上手に使う',
  veryhard: 'ハードより速く考え、攻められるとすぐ守る。本気の相手',
  nightmare: 'ベリーハードの上。コンピューターに魔力・祠・魔物の強さのおまけつき',
  abyss: '最強。ナイトメアより大きなおまけつき',
};

// every：考える間隔（コマ）・mistake：ときどき別の魔物・skip：ときどき何もしない・furnaceMax：魔力炉の上限・econ：魔力が足りないときだけ魔力炉
// spellMin：呪文を使う敵の数・front：前衛の割合・save：強い魔物を少し待つ・pick：編成の選び方・backs：後衛の数・mix：いろいろな魔物をまんべんなく・react：攻められたらすぐ考える
export const CPU_PARAMS = {
  easy: { every: 90, mistake: 0.6, skip: 0.5, furnaceMax: 1, spellMin: 99, spellRandom: 0.03, front: 0.3, save: false, boss: 0.1, pick: 'random' },
  normal: { mix: true, every: 30, mistake: 0.3, skip: 0.3, furnaceMax: 3, spellMin: 4, spellRandom: 0, front: 0.85, save: true, boss: 0.6, pick: 'near', backs: 3 },
  hard: { econ: 0.3, mix: true, every: 24, mistake: 0.12, skip: 0.1, furnaceMax: 5, spellMin: 3, spellRandom: 0, front: 0.85, save: true, boss: 1, pick: 'best', backs: 3 },
  veryhard: { econ: 0.3, react: true, mix: true, every: 12, mistake: 0.12, skip: 0, furnaceMax: 7, spellMin: 3, spellRandom: 0, front: 0.85, save: true, boss: 1, pick: 'best', backs: 3 },
  nightmare: { econ: 0.3, react: true, mix: true, every: 9, mistake: 0.08, skip: 0, furnaceMax: 7, spellMin: 3, spellRandom: 0, front: 0.85, save: true, boss: 1, pick: 'best', backs: 3 },
  abyss: { econ: 0.3, react: true, mix: true, every: 6, mistake: 0.05, skip: 0, furnaceMax: 7, spellMin: 2, spellRandom: 0, front: 0.85, save: true, boss: 1, pick: 'best', backs: 3 },
};

/* 2026-12-21：ベリーハードより上の2つ（ナイトメア・アビス）は、考え方だけでは人に勝てないので「おまけ」をつける（画面にも書く）。
 * mana：魔力の回復・最大の倍率、start：はじめの魔力、shrine：祠の最大HPの倍率、hp／atk：魔物の体力・攻撃の倍率、cd：再召喚の待ち時間の倍率、spell：呪文のため時間の倍率 */
export const CPU_BONUS = {
  nightmare: { mana: 1.6, start: 800, shrine: 1.5, hp: 1.35, atk: 1.35, cd: 0.8, spell: 0.75 },
  abyss: { mana: 2, start: 1500, shrine: 2, hp: 3, atk: 1.5, cd: 0.5, spell: 0.4 }, // 2026-12-21：たけさんの指定で調整（はじめの魔力+1500・魔力2倍・祠20000・攻撃1.5倍）
};
// コンピューターの送る数値（loadout）におまけを足す。おまけのない強さはそのまま
export function applyCpuBonus(lo, level, baseShrine) {
  const B = CPU_BONUS[level]; if (!B || !lo) return lo;
  lo.mana = { ...lo.mana, max: Math.round(lo.mana.max * B.mana), regen: lo.mana.regen * B.mana, start: Math.min(Math.round(lo.mana.max * B.mana), lo.mana.start + B.start) };
  lo.deck = lo.deck.map((d) => ({ ...d, hp: Math.round(d.hp * B.hp), atk: Math.round(d.atk * B.atk), cooldown: d.cooldown * B.cd }));
  lo.shrineHp = Math.round(baseShrine * B.shrine);
  lo.spell = { ...lo.spell, charge: lo.spell.charge * B.spell };
  lo.bonus = level;
  return lo;
}

const rngOf = (seed) => { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const isFront = (d) => d.attackType === 'melee';
const dps = (d) => (d.atk || 0) / Math.max(0.3, d.interval || 1);
// 魔力あたりの戦力（体力×攻撃÷魔力²）。後衛は守られて長く戦えるので射程の分だけ上乗せ
const lan = (d) => (Math.max(1, d.hp) * Math.max(1, dps(d)) / Math.max(30, d.cost) ** 2) * (isFront(d) ? 1 : 1 + Math.min(330, d.range || 30) / 100) * (d.attack === 'area' ? 1.5 : 1);

/* 編成を決める（仮のプロフィール p の formation を書きかえる）。slots は p.vsSlots */
export function cpuFormation(p, level, seed = 1, cfgIn = null) {
  const R = rngOf(seed); const cfg = cfgIn || CPU_PARAMS[level] || CPU_PARAMS.normal;
  const nU = p.vsSlots.units; const nB = p.vsSlots.bosses;
  const units = UNIT_ORDER.filter((k) => canForm(p, k));
  // 幹部は、魔力炉を上げきって届く最大魔力より高いと出せないので選ばない
  const fu = resolveFurnace(CONFIG.furnace, p); const reach = resolveMana(PVP_MANA, p).max + fu.maxAdd * Math.min(fu.costs.length, (cfg.furnaceMax || 1) - 1);
  const bosses = BOSS_ORDER.filter((k) => canForm(p, k) && resolveUnit(k, p).cost <= reach);
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  let pickU; let pickB;
  if (cfg.pick === 'random') { pickU = shuffle(units).slice(0, nU); pickB = shuffle(bosses).slice(0, Math.floor(R() * (nB + 1))); }
  else {
    // 強い順（魔力あたりの戦力）。後衛は cfg.backs 体まで入れる
    const rank = (ks) => ks.map((k) => ({ k, d: resolveUnit(k, p) })).sort((x, y) => lan(y.d) * Math.sqrt(y.d.cost) - lan(x.d) * Math.sqrt(x.d.cost)); // 安すぎる魔物は数だけ多く、出撃の上限と範囲攻撃に弱いので少し下げる
    const fronts = rank(units.filter((k) => isFront(resolveUnit(k, p)))); const backs = rank(units.filter((k) => !isFront(resolveUnit(k, p))));
    { const hs = backs.filter((x) => x.d.heal).slice(0, cfg.healers ?? 1); for (const h of hs.reverse()) { backs.splice(backs.indexOf(h), 1); backs.unshift(h); } } // 回復役を先に（体力×攻撃では測れないが、とても役に立つ）
    const nBack = Math.min(backs.length, cfg.backs ?? 1, nU - 1 >= 0 ? Math.max(0, nU - 1) : 0);
    pickU = [...backs.slice(0, nBack), ...fronts].slice(0, nU).map((x) => x.k);
    if (pickU.length < nU) for (const x of backs) if (pickU.length < nU && !pickU.includes(x.k)) pickU.push(x.k);
    if (cfg.pick === 'near') { const r = shuffle(units.filter((k) => !pickU.includes(k))); if (r.length && pickU.length > 1) pickU[pickU.length - 1 - Math.floor(R() * 2)] = r[0]; } // ノーマル：いちばん強い組み合わせから1体だけ入れかえる
    if (cfg.pick === 'mixed') { const r = shuffle(units.filter((k) => !pickU.includes(k))); for (let i = Math.ceil(nU / 2); i < pickU.length && r.length; i++) pickU[i] = r.shift(); }
    pickB = rank(bosses).slice(0, nB).map((x) => x.k);
  }
  p.formation.units = pickU; p.formation.bosses = pickB;
  normalizeFormation(p);
  return p.formation;
}

/* 試合中の頭脳。think(b) を1区間（3コマ）ごとに呼ぶと、その区間に入れる操作の配列を返す */
export class CpuBrain {
  constructor(level, side, seed = 1, cfg = null) { this.level = level; this.cfg = cfg || CPU_PARAMS[level] || CPU_PARAMS.normal; this.side = side; this.R = rngOf(seed ^ 0x9e3779b9); this.next = 0; }
  think(b) {
    if (b.result || b.frame < this.next) return [];
    this.next = b.frame + this.cfg.every;
    return b.withSide(this.side, () => this.decide(b));
  }
  decide(b) {
    const C = this.cfg; const R = this.R; const me = this.side; const foe = other(me);
    const L = b.stage.length; const home = b.home(me).x;
    const d = (e) => Math.abs(e.x - home);
    const alive = b.entities.filter((e) => e.state !== 'dead');
    const mine = alive.filter((e) => e.side === me); const foes = alive.filter((e) => e.side === foe);
    const near = foes.filter((e) => d(e) < L * 0.3);
    const danger = near.length > 0 && (near.reduce((s, e) => s + e.hp, 0) > mine.filter((e) => d(e) < L * 0.4).reduce((s, e) => s + e.hp, 0) * 0.8);
    const out = [];
    if (danger && C.react) this.next = b.frame + 3; // ベリーハード：攻められているあいだは、すぐに次の手を考える
    if (R() < C.skip) return out;

    // 1) 呪文：敵が固まっているとき（攻められているときは少なくても）
    if (b.canCastSpell().ok) {
      const cx = b.spellCenter(); const r = b.config.spell.radius;
      const hit = foes.filter((e) => Math.abs(e.x - cx) <= r);
      const n = hit.reduce((s, e) => s + (e.def.unique ? 3 : 1), 0);
      const close = Math.abs(cx - home) < L * 0.45;
      if (n >= C.spellMin || (C.spellMin < 99 && danger && close && n >= 2) || (C.spellRandom && hit.length && R() < C.spellRandom * C.every / 10)) out.push({ type: 'spell' });
    }

    const deck = b.deck;
    const can = (k) => b.canSummon(k).ok;
    // 2) 幹部：出せるなら出す（強い相手ほど確実に）。前に味方の壁がいるとよい
    for (const u of deck) if (u.unique && can(u.key) && R() < C.boss && (mine.length >= 2 || danger || C.pick === 'random')) { out.push({ type: 'summon', key: u.key }); return out; }

    // 3) 魔力炉：攻められていないときに上げる
    const fc = b.furnaceCost();
    // 賢い相手は「魔力が足りていない」ときだけ上げる（魔物を出しきれる速さより回復が速ければ、上げても意味がない）
    const spendRate = deck.filter((u) => !u.unique).reduce((t, u) => t + u.cost / Math.max(1, u.cooldown), 0);
    const starved = !C.econ || b.manaRegen < spendRate * C.econ;
    if (fc != null && b.furnaceLv < C.furnaceMax && !danger && starved && b.canUpgradeFurnace().ok) {
      const early = b.frame < 30 * 20; const calm = near.length === 0;
      if ((early && b.furnaceLv < 3) || (calm && b.mana >= fc + 100) || (C.save && calm && mine.length >= 4)) { out.push({ type: 'furnace' }); return out; }
    }

    // 4) 召喚
    const units = deck.filter((u) => !u.unique);
    const ready = units.filter((u) => can(u.key));
    if (!ready.length) return out;
    if (R() < C.mistake) { out.push({ type: 'summon', key: ready[Math.floor(R() * ready.length)].key }); return out; }
    const nFront = mine.filter((e) => !e.def.unique && isFront(e.def)).length;
    const nAll = Math.max(1, mine.filter((e) => !e.def.unique).length);
    const wantFront = nFront < nAll * C.front || nFront === 0;
    let pool = ready.filter((u) => isFront(u) === wantFront);
    if (!pool.length) pool = ready;
    const pick = pool.slice().sort((a, z) => (danger ? z.hp / z.cost - a.hp / a.cost : lan(z) - lan(a)))[0];
    // もう少しで出せる、もっと強い魔物を待つ
    if (C.save && !danger) {
      const best = units.filter((u) => isFront(u) === wantFront).sort((a, z) => lan(z) - lan(a))[0];
      if (best && best.key !== pick.key && !can(best.key) && (b.cooldowns[best.key] || 0) <= 2 && best.cost - b.mana < b.manaRegen * 3) return out;
    }
    if (C.mix) { // 2026-12-20：いろいろな魔物をまんべんなく（出した魔力の合計がいちばん少ない魔物から）。回復役・後衛も混ざる
      const spent = this.spent || (this.spent = {});
      const p2 = ready.slice().sort((a, z) => (spent[a.key] || 0) - (spent[z.key] || 0))[0];
      spent[p2.key] = (spent[p2.key] || 0) + p2.cost;
      out.push({ type: 'summon', key: p2.key });
      return out;
    }
    out.push({ type: 'summon', key: pick.key });
    return out;
  }
}
