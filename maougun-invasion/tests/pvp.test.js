// 対戦モード（PvP）の戦闘ロジック・ルールの自動テスト：node --test tests/pvp.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPvpBattle, other } from '../js/core/pvp.js';
import { CONFIG } from '../js/data/stages.js';
import { newProfile, resolveUnit } from '../js/data/progress.js';
import { cleanRules, makeVsProfile, buildLoadout, checkLoadout, pvpStage, framesFor, finalFormOf, hasBranch, applyVsForm, DEFAULT_RULES } from '../js/data/pvpRules.js';

const lo = (p, rules = DEFAULT_RULES, name = 'A') => { applyVsForm(p, null); return buildLoadout(p, rules, name); };
function makePvp({ rules = DEFAULT_RULES, growth = 'lv1', seed = 7, a, b } = {}) {
  const r = cleanRules({ ...rules, growth });
  const pa = makeVsProfile(newProfile(), r.growth, r); const pb = makeVsProfile(newProfile(), r.growth, r);
  return createPvpBattle({ stage: pvpStage(3), config: CONFIG, seed, frames: framesFor(r), spellOn: r.spell, sides: { demon: a || lo(pa, r, 'A'), human: b || lo(pb, r, 'B') } });
}
const steps = (bt, n) => { for (let i = 0; i < n && !bt.result; i++) bt.step(); };

test('対戦：両端は祠。ホストは右から左、ゲストは左から右へ進む', () => {
  const bt = makePvp();
  assert.equal(bt.shrine.maxHp, bt.base.maxHp);
  bt.queue({ type: 'summon', key: 'mass', side: 'demon' }); bt.queue({ type: 'summon', key: 'mass', side: 'human' });
  steps(bt, 30);
  const d = bt.entities.find((e) => e.side === 'demon'); const h = bt.entities.find((e) => e.side === 'human');
  assert.ok(d.x < bt.shrine.x && d.dir === -1); assert.ok(h.x > bt.base.x && h.dir === 1);
});

test('対戦：魔力・召喚・魔力炉は陣営ごと', () => {
  const bt = makePvp();
  const m0 = bt.withSide('human', () => bt.mana);
  bt.queue({ type: 'summon', key: 'vanguard', side: 'demon' }); bt.queue({ type: 'furnace', side: 'demon' });
  bt.step();
  assert.equal(bt.withSide('demon', () => bt.furnaceLv), 2);
  assert.equal(bt.withSide('human', () => bt.furnaceLv), 1);
  assert.ok(bt.withSide('demon', () => bt.mana) < bt.withSide('human', () => bt.mana));
  assert.ok(bt.withSide('human', () => bt.mana) > m0); // ゲスト側は回復しただけ
  assert.equal(bt.withSide('demon', () => bt.stats.summoned), 1);
  assert.equal(bt.withSide('human', () => bt.stats.summoned), 0);
  assert.equal(bt.withSide('demon', () => bt.canSummon('vanguard').reason), 'cooldown');
  assert.equal(bt.withSide('human', () => bt.canSummon('vanguard').ok), true);
});

test('対戦：呪文ナシなら使えない（戦闘処理でも拒否）', () => {
  const bt = makePvp({ rules: { ...DEFAULT_RULES, spell: false } });
  bt.queue({ type: 'summon', key: 'mass', side: 'human' });
  steps(bt, 30 * 60);
  assert.equal(bt.withSide('demon', () => bt.canCastSpell().reason), 'off');
  bt.queue({ type: 'spell', side: 'demon' }); bt.step();
  assert.equal(bt.withSide('demon', () => bt.stats.spells), 0);
});

test('対戦：呪文は相手の魔物にだけ当たる', () => {
  const bt = makePvp();
  bt.withSide('demon', () => { bt.spellCharge = 999; });
  bt.queue({ type: 'summon', key: 'mass', side: 'human' }); bt.queue({ type: 'summon', key: 'mass', side: 'demon' });
  steps(bt, 20);
  const foe = bt.entities.find((e) => e.side === 'human'); const mine = bt.entities.find((e) => e.side === 'demon');
  const fh = foe.hp; const mh = mine.hp;
  bt.withSide('demon', () => { bt.spellCharge = 999; });
  bt.queue({ type: 'spell', side: 'demon' });
  steps(bt, 30);
  assert.ok(foe.hp < fh || foe.state === 'dead');
  assert.equal(mine.hp, mh);
});

test('対戦：時間切れは残りHPの割合。600/1000 と 900/1500 は引き分け、601/1000 なら前者の勝ち', () => {
  for (const [hpA, want] of [[600, 'draw'], [601, 'demon'], [599, 'human']]) {
    const bt = makePvp();
    bt.shrine.maxHp = 1000; bt.shrine.hp = hpA; bt.base.maxHp = 1500; bt.base.hp = 900;
    bt.frame = bt.limitFrames - 1; bt.step();
    assert.equal(bt.endReason, 'time');
    assert.equal(bt.winner || 'draw', want, `hpA=${hpA}`);
  }
});

test('対戦：最後のコマの破壊は時間判定より優先。同じコマで両方壊れたら引き分け', () => {
  for (const minutes of [3, 5, 7]) {
    const bt = makePvp({ rules: { ...DEFAULT_RULES, minutes } });
    assert.equal(bt.limitFrames, minutes * 60 * 30);
    bt.frame = bt.limitFrames - 1; bt.base.hp = 0; bt.step();
    assert.equal(bt.endReason, 'destroy'); assert.equal(bt.winner, 'demon');
    assert.equal(bt.frame, bt.limitFrames);
  }
  const bt = makePvp(); bt.base.hp = 0; bt.shrine.hp = 0; bt.step();
  assert.equal(bt.result, 'draw'); assert.equal(bt.winner, null);
});

test('対戦：同じシード・同じ操作なら、2台で同じ結果（ハッシュも一致）', () => {
  const play = () => {
    const bt = makePvp({ growth: 'max', seed: 42 });
    const keysA = bt.withSide('demon', () => bt.deck.map((d) => d.key)); const keysB = bt.withSide('human', () => bt.deck.map((d) => d.key));
    const hs = [];
    for (let f = 0; f < 30 * 120 && !bt.result; f++) {
      if (f % 45 === 0) bt.queue({ type: 'summon', key: keysA[(f / 45) % keysA.length | 0], side: 'demon' });
      if (f % 50 === 7) bt.queue({ type: 'summon', key: keysB[(f / 50) % keysB.length | 0], side: 'human' });
      if (f === 300) { bt.queue({ type: 'furnace', side: 'demon' }); bt.queue({ type: 'furnace', side: 'human' }); }
      bt.step();
      if (f % 300 === 0) hs.push(bt.hash());
    }
    return { hs, end: bt.hash(), stats: [bt.withSide('demon', () => ({ ...bt.stats })), bt.withSide('human', () => ({ ...bt.stats }))] };
  };
  const a = play(); const b = play();
  assert.deepEqual(a, b);
  assert.ok(a.stats[0].summoned > 5 && a.stats[1].summoned > 5);
  assert.ok(a.stats[0].kills + a.stats[1].kills > 0); // 撃破数は敵の魔物だけ数える
});

test('対戦：試合は最後まで進み、結果が決まる（5分・全力で召喚し合う）', () => {
  const bt = makePvp({ growth: 'max' });
  const k = (s) => bt.withSide(s, () => bt.deck.map((d) => d.key));
  const A = k('demon'); const B = k('human');
  for (let f = 0; f < bt.limitFrames + 10 && !bt.result; f++) {
    for (const [s, keys] of [['demon', A], ['human', B]]) for (const key of keys) if (bt.withSide(s, () => bt.canSummon(key).ok)) bt.queue({ type: 'summon', key, side: s });
    bt.step();
  }
  assert.ok(bt.result);
  assert.ok(['destroy', 'time'].includes(bt.endReason));
});

test('対戦の育成条件：Lv.MAX は全員の最終形態・Lv10、Lv.1 は最初の姿。本編のセーブは変わらない', () => {
  const real = newProfile(); const before = JSON.stringify(real);
  const rules = cleanRules({ growth: 'max' });
  const mx = makeVsProfile(real, 'max', rules, { mass: 'b' });
  assert.equal(mx.units.mass.formKey, 'mass_3b'); assert.equal(mx.units.vanguard.formKey, 'vanguard_3a');
  assert.equal(mx.units.ogre.formKey, 'ogre_3a'); assert.equal(mx.units.lion.formKey, undefined); // 進化しない魔物はそのまま
  assert.equal(mx.units.lion.level, 10); assert.ok(mx.units.ord.unlocked);
  assert.equal(resolveUnit('mass', mx).skin, 'mass_3b');
  const l1 = makeVsProfile(real, 'lv1', cleanRules({ growth: 'lv1' }));
  assert.equal(l1.units.horseknight.level, 1); assert.ok(l1.units.horseknight.unlocked); assert.equal(l1.units.mass.formKey, undefined);
  const cur = makeVsProfile(real, 'current', cleanRules({}));
  assert.equal(cur.units.horseknight.unlocked, false); // 現在：解放していない仲間は使えない
  assert.equal(JSON.stringify(real), before);
  assert.ok(hasBranch('mass')); assert.ok(!hasBranch('ogre')); assert.equal(finalFormOf('whim'), 'whim');
});

test('対戦のルール：通常枠1〜6・幹部枠0〜2。枠を超える編成は受け付けない', () => {
  assert.deepEqual(cleanRules({ units: 9, bosses: -1, minutes: 4, chapter: 99, growth: 'x' }), DEFAULT_RULES);
  const r = cleanRules({ units: 1, bosses: 0, growth: 'max' });
  const p = makeVsProfile(newProfile(), 'max', r); p.formation = { units: ['mass', 'vanguard'], bosses: ['ord'] };
  const l = lo(p, r);
  assert.equal(l.deck.length, 1); assert.equal(checkLoadout(l, r), null);
  const big = lo(makeVsProfile(newProfile(), 'max', cleanRules({ growth: 'max' })), cleanRules({ growth: 'max' }));
  assert.equal(checkLoadout(big, r), 'slots');
  assert.equal(other('demon'), 'human');
});

// コンピューター対戦（2026-12-20）
import { CpuBrain, cpuFormation, applyCpuBonus, CPU_LEVELS } from '../js/core/pvpAi.js';
function cpuMatch(la, lb, growth, seed, slots = {}) {
  const r = cleanRules({ ...DEFAULT_RULES, ...slots, growth, minutes: 3 });
  const mk = (lv, s) => { const p = makeVsProfile(newProfile(), growth, r); cpuFormation(p, lv, s); return buildLoadout(p, r, lv); };
  const sides = { demon: mk(la, seed), human: mk(lb, seed + 1) };
  for (const s of ['demon', 'human']) assert.equal(checkLoadout(sides[s], r), null, 'コンピューターの編成はルールに合う');
  applyCpuBonus(sides.demon, la, 10000); applyCpuBonus(sides.human, lb, 10000);
  const b = createPvpBattle({ stage: pvpStage('arena'), config: CONFIG, seed, frames: framesFor(r), spellOn: r.spell, sides });
  const A = new CpuBrain(la, 'demon', seed); const B = new CpuBrain(lb, 'human', seed + 2);
  let denied = 0;
  while (!b.result) {
    if (b.frame % 3 === 0) for (const [br, s] of [[A, 'demon'], [B, 'human']]) for (const c of br.think(b)) { assert.ok(['summon', 'furnace', 'spell'].includes(c.type)); b.queue({ ...c, side: s }); }
    b.step(); denied += b.events.filter((e) => e.type === 'denied').length; b.events.length = 0;
  }
  return { b, denied };
}
test('コンピューター：どの強さ・育成・枠でも、ルールに合う編成で最後まで戦える（ずるなし＝同じ入口で操作）', () => {
  for (const g of ['current', 'max', 'lv1']) for (const lv of CPU_LEVELS) {
    const { b } = cpuMatch(lv, 'normal', g, 5);
    assert.ok(b.result && b.frame <= framesFor(cleanRules({ minutes: 3 })));
    assert.ok(b.withSide('demon', () => b.stats.summoned) > 0, `${lv}/${g} は魔物を出す`);
  }
  const one = cpuMatch('veryhard', 'easy', 'lv1', 9, { units: 1, bosses: 0, spell: false });
  assert.ok(one.b.result);
});
test('コンピューター：強いほうが勝ち越す（Lv.1・ベリーハード 対 イージー）', () => {
  let w = 0;
  for (let s = 1; s <= 4; s++) { const { b } = cpuMatch('veryhard', 'easy', 'lv1', s * 17); if (b.winner === 'demon') w++; }
  assert.ok(w >= 3, `ベリーハードの勝ち ${w}/4`);
});
test('コンピューター：おまけはナイトメア・アビスだけ。アビスはベリーハードにすぐ勝つ', () => {
  const r = cleanRules({ growth: 'lv1' }); const p = makeVsProfile(newProfile(), 'lv1', r); cpuFormation(p, 'veryhard', 1);
  const base = buildLoadout(p, r, 'x'); const same = applyCpuBonus(JSON.parse(JSON.stringify(base)), 'veryhard', 10000);
  assert.deepEqual(same, base);
  const ab = applyCpuBonus(JSON.parse(JSON.stringify(base)), 'abyss', 10000);
  assert.ok(ab.shrineHp > 10000 && ab.mana.regen > base.mana.regen && ab.deck[0].hp > base.deck[0].hp);
  for (const s of [3, 8]) { const { b } = cpuMatch('abyss', 'veryhard', 'max', s); assert.equal(b.winner, 'demon'); assert.ok(b.frame < 30 * 90); }
});
