/* 対戦モード（プレイヤー VS プレイヤー・2026-12-14）の戦闘ロジック。
 *
 * 本編の Battle をそのまま使い、両軍とも魔物にする。
 * - 内部の陣営は本編と同じ2つ：'demon'（ホスト・右の祠・右から左へ）と 'human'（ゲスト・左の祠・左から右へ）。
 *   ゲストの画面は左右を反転して描くので、どちらのプレイヤーにも「自分の祠が右」に見える。
 * - 魔力・魔力炉・再召喚・呪文・集計は陣営ごと。this.cur（今どちらの陣営か）で切りかえ、本編の処理をそのまま使う。
 * - 人間軍は出てこない。章の仕掛けもない。時間切れは「残りHP ÷ 最大HP」の高いほうの勝ち。
 * - 同じシード・同じ操作なら同じ結果になる（2台で同じ計算をしてずれないように）。
 */
import { Battle, STEP } from './battle.js';

export const PVP_SIDES = ['demon', 'human'];
export const other = (side) => (side === 'demon' ? 'human' : 'demon');
const PER_SIDE = ['mana', 'manaMax', 'manaRegen', 'furnaceLv', 'deck', 'cooldowns', 'spellCharge', 'stats', 'config', 'bossSwitch'];

export class PvpBattle extends Battle {
  /* opts: { stage, config, seed, frames（制限時間のコマ数）, spellOn,
   *         sides: { demon: { deck, mana:{start,max,regen}, furnace, spell, name }, human: {…} } } */
  constructor(opts) {
    const { stage, config, seed, sides } = opts;
    super({ stage: { ...stage, spawns: [] }, deck: sides.demon.deck, humanDefs: {}, config, seed, mana: sides.demon.mana });
    this.pvp = true;
    this.spawnerOff = true;
    this.limitFrames = opts.frames || 9000;
    this.spellOn = opts.spellOn !== false;
    this.winner = null; this.endReason = null;
    // 両端とも祠（左の祠は本編の「拠点」の位置）。最大HPは陣営ごとに持てる
    this.base.hp = this.base.maxHp = sides.human.shrineHp || stage.shrineHp;
    this.base.halfWidth = config.baseHalfWidth;
    this.shrine.hp = this.shrine.maxHp = sides.demon.shrineHp || stage.shrineHp;
    this.names = { demon: sides.demon.name || '', human: sides.human.name || '' };
    for (const s of PVP_SIDES) {
      this.cur = s;
      const d = sides[s];
      this.mana = d.mana.start; this.manaMax = d.mana.max; this.manaRegen = d.mana.regen;
      this.furnaceLv = 1; this.deck = d.deck;
      this.cooldowns = Object.fromEntries(d.deck.map((u) => [u.key, 0]));
      this.spellCharge = 0; this.bossSwitch = 0;
      this.stats = { summoned: 0, kills: 0, lost: 0, manaSpent: 0, spells: 0 };
      this.config = { ...config, furnace: d.furnace || config.furnace, spell: d.spell || config.spell };
    }
    this.cur = 'demon';
  }

  // 陣営ごとの値（mana など）は this.cur の陣営のものを読み書きする
  side(s) { if (!this._S) this._S = { demon: {}, human: {} }; return this._S[s || this.cur || 'demon']; }
  withSide(s, fn) { const prev = this.cur; this.cur = s; try { return fn(); } finally { this.cur = prev; } }
  homeOf(s) { return this.home(s); }
  hpRatio(s) { const h = this.home(s); return h.hp / h.maxHp; }

  aliveDemons(s = this.cur) { let n = 0; for (const e of this.entities) if (e.side === s && e.state !== 'dead' && !e.def.unique) n++; return n; }
  aliveBoss(s = this.cur) { return this.entities.find((e) => e.side === s && e.def.unique && e.state !== 'dead') || null; }

  canSummon(key) {
    if (this.result) return { ok: false, reason: 'ended' };
    const d = this.deckDef(key);
    if (!d) return { ok: false, reason: 'locked' };
    const s = this.cur;
    if (d.unique && this.entities.some((e) => e.side === s && e.key === key && e.state !== 'dead')) return { ok: false, reason: 'alive', who: key };
    if (!d.unique && this.aliveDemons(s) >= this.config.demonCap) return { ok: false, reason: 'cap' };
    const wait = this.cooldowns[key] || 0;
    if (wait > 0) return { ok: false, reason: 'cooldown', wait };
    if (d.needFurnace && this.furnaceLv < d.needFurnace) return { ok: false, reason: 'furnace', lv: d.needFurnace };
    if (this.mana < d.cost) return { ok: false, reason: 'mana', need: d.cost - this.mana };
    return { ok: true };
  }
  canCastSpell() {
    if (this.result) return { ok: false, reason: 'ended' };
    if (!this.spellOn) return { ok: false, reason: 'off' };
    if (this.spellCharge < this.config.spell.charge) return { ok: false, reason: 'charging' };
    const foe = other(this.cur);
    if (!this.entities.some((e) => e.side === foe && e.state !== 'dead')) return { ok: false, reason: 'noTarget' };
    return { ok: true };
  }

  step() {
    const dt = STEP;
    if (this.result) { this.commands.length = 0; return; }
    for (const c of this.commands.splice(0)) if (PVP_SIDES.includes(c.side)) this.withSide(c.side, () => this.apply(c));
    for (const s of PVP_SIDES) this.withSide(s, () => {
      this.mana = Math.min(this.manaMax, this.mana + this.manaRegen * dt);
      if (this.spellOn) this.spellCharge = Math.min(this.config.spell.charge, this.spellCharge + dt);
      for (const k in this.cooldowns) if (this.cooldowns[k] > 0) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
    });
    for (const e of this.entities) { e.px = e.x; this.updateEntity(e, dt); }
    if (this.pierces.length) this.stepPierces(dt);
    if (this.pendingSpells.length) {
      const due = this.pendingSpells.filter((f) => f.at <= this.t + 1e-9);
      if (due.length) { this.pendingSpells = this.pendingSpells.filter((f) => f.at > this.t + 1e-9); for (const f of due) this.landSpell(f); }
    }
    if (this.inFlight.length) {
      const due = this.inFlight.filter((f) => f.at <= this.t + 1e-9);
      if (due.length) { this.inFlight = this.inFlight.filter((f) => f.at > this.t + 1e-9); for (const f of due) this.applyHits(f.hits, f.dmg, f.src); }
    }
    if (this.entities.some((e) => e.state === 'dead' && e.timer >= this.config.deathTime)) {
      this.entities = this.entities.filter((e) => !(e.state === 'dead' && e.timer >= this.config.deathTime));
    }
    this.t += dt;
    this.frame++;
    this.judge();
  }

  // 勝敗：祠の破壊を時間より優先。同じコマで両方壊れたら引き分け。時間切れは残りHPの割合（丸める前の値・たすきがけで比べる）
  judge() {
    const dDown = this.shrine.hp <= 0; const hDown = this.base.hp <= 0;
    if (dDown || hDown) { this.end(dDown && hDown ? null : dDown ? 'human' : 'demon', 'destroy'); return; }
    if (this.frame >= this.limitFrames) {
      const a = this.shrine.hp * this.base.maxHp; const b = this.base.hp * this.shrine.maxHp;
      this.end(a > b ? 'demon' : b > a ? 'human' : null, 'time');
    }
  }
  end(winner, reason) {
    this.winner = winner; this.endReason = reason;
    this.finish(winner || 'draw');
  }
  // 切断などで外から決める（どちらかの負け・無効試合）
  forceEnd(winner, reason) { if (!this.result) this.end(winner, reason); }

  apply(c) {
    const s = this.cur;
    if (c.type === 'summon') {
      const chk = this.canSummon(c.key);
      if (!chk.ok) { this.events.push({ type: 'denied', key: c.key, side: s, ...chk }); return; }
      const d = this.deckDef(c.key);
      this.mana -= d.cost;
      this.stats.manaSpent += d.cost;
      if (!d.unique) this.cooldowns[c.key] = d.cooldown;
      this.spawn(s, d, this.spawnX(s));
      this.events[this.events.length - 1].summoned = true;
      this.stats.summoned++;
    } else if (c.type === 'furnace') {
      const chk = this.canUpgradeFurnace();
      if (!chk.ok) { this.events.push({ type: 'denied', key: 'furnace', side: s, ...chk }); return; }
      this.mana -= this.furnaceCost();
      this.furnaceLv++;
      this.manaMax += this.config.furnace.maxAdd;
      this.manaRegen += this.config.furnace.regenAdd;
      this.events.push({ type: 'furnace', lv: this.furnaceLv, side: s });
    } else if (c.type === 'spell') {
      const chk = this.canCastSpell();
      if (!chk.ok) { this.events.push({ type: 'denied', key: 'spell', side: s, ...chk }); return; }
      this.castSpell();
    }
  }

  kill(o) {
    o.hp = 0;
    o.state = 'dead'; o.timer = 0; o.stun = 0;
    this.events.push({ type: 'death', id: o.id, x: o.x, side: o.side, key: o.key, lane: o.lane, hero: false });
    this.side(other(o.side)).stats.kills++; // 敵の魔物を撃破（祠は数えない）
    const mine = this.side(o.side);
    mine.stats.lost++;
    if (o.def.unique && mine.cooldowns[o.key] != null) mine.cooldowns[o.key] = o.def.cooldown;
  }

  // 魔王の呪文：相手の魔物がいちばん密集している地点へ（同じ数なら自分の祠に近い方）
  spellCenter() {
    const sp = this.config.spell; const me = this.cur; const foe = other(me);
    const hs = this.entities.filter((o) => o.side === foe && o.state !== 'dead');
    const home = this.home(me).x;
    let best = null; let bestN = -1;
    for (const h of hs) {
      let n = 0; for (const o of hs) if (Math.abs(o.x - h.x) <= sp.radius) n += o.def.unique ? 3 : 1;
      if (n > bestN || (n === bestN && Math.abs(h.x - home) < Math.abs(best - home))) { bestN = n; best = h.x; }
    }
    return best;
  }
  castSpell() {
    const sp = this.config.spell; const me = this.cur;
    const cx = this.spellCenter();
    this.spellCharge = 0;
    this.stats.spells++;
    const charge = sp.fxCharge ?? 0.2;
    const [lo, hi] = sp.fxFlight || [0.28, 0.4];
    const from = this.home(me).x;
    const flight = lo + (hi - lo) * Math.max(0, Math.min(1, Math.abs(from - cx) / Math.max(1, this.stage.length)));
    const delay = charge + flight;
    this.events.push({ type: 'spell', x: cx, radius: sp.radius, charge, flight, delay, side: me, from });
    this.pendingSpells.push({ at: this.t + delay, cx, damage: sp.damage, radius: sp.radius, side: me });
  }
  landSpell(s) {
    this.events.push({ type: 'spellHit', x: s.cx, radius: s.radius, side: s.side });
    for (const o of this.entities) {
      if (o.side === s.side || o.state === 'dead') continue;
      if (Math.abs(o.x - s.cx) > s.radius) continue;
      this.damageUnit(o, s.damage, null, true);
    }
  }

  // 2台の計算がずれていないかを確かめる要約（数字の文字列 → FNV-1a）
  hash() {
    let str = `${this.frame}|${this.shrine.hp}|${this.base.hp}|${this.nextId}`;
    for (const s of PVP_SIDES) { const S = this.side(s); str += `|${Math.round(S.mana * 100)}|${S.furnaceLv}|${S.stats.summoned}|${S.stats.kills}`; }
    for (const e of this.entities) str += `|${e.id},${Math.round(e.x * 100)},${Math.round(e.hp * 100)},${e.state}`;
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16);
  }
}
for (const k of PER_SIDE) {
  Object.defineProperty(PvpBattle.prototype, k, {
    get() { return this.side()[k]; },
    set(v) { this.side()[k] = v; },
    configurable: true,
  });
}

export function createPvpBattle(opts) { return new PvpBattle(opts); }
