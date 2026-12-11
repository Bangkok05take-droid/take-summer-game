/* 偵察：ステージの出現データから、人間軍の兵種・特徴をまとめる（編成画面・偵察報告で使う）
 * 報告する側近の表示名は SKIN.speakers.aide（ストーリー側の正式名称が決まったら skin.js の1か所を変えるだけ）。 */
import { HUMANS } from './humans.js';
import { STAGES, STAGE_ORDER } from './stages.js';
import { SKIN } from './skin.js';
import { BOSSES } from './units.js';

// 出てくる順に、兵種ごとの情報を返す。[{ key, name, role, note, counter, hero, when }]
export function enemiesOf(stageId) {
  const st = STAGES[stageId];
  const list = []; const seen = new Map();
  const add = (who, when, hero) => {
    if (!HUMANS[who]) return;
    if (seen.has(who)) return;
    const h = HUMANS[who];
    const e = { key: who, name: h.name, role: h.role + (h.line === 'back' ? '・後衛' : ''), back: h.line === 'back', note: h.note || '', counter: h.counter || '', hero: !!(hero || h.hero), when };
    seen.set(who, e); list.push(e);
  };
  const rows = (st.spawns || []).slice().sort((a, b) => (a.start ?? 1e9) - (b.start ?? 1e9));
  for (const s of rows) {
    if (s.who) add(s.who, s.start <= 30 ? '最初から' : '途中から');
    else if (s.wave) for (const w of s.wave) add(w.who, `拠点HP${Math.round(s.trigger.baseBelow * 100)}%で登場`, s.hero === w.who);
  }
  // 前のステージにいなかった兵種に NEW の印
  const i = STAGE_ORDER.indexOf(stageId);
  const prev = i > 0 ? enemyKeys(STAGE_ORDER[i - 1]) : null;
  for (const e of list) e.isNew = !!prev && !prev.has(e.key);
  return list;
}
function enemyKeys(stageId) {
  const ks = new Set();
  for (const s of STAGES[stageId].spawns || []) { if (s.who) ks.add(s.who); else if (s.wave) for (const w of s.wave) ks.add(w.who); }
  return ks;
}

// 側近のひとこと対策（2026-12-09）：敵の顔ぶれから、ポイントを2つまで。
//   p（プロフィール）を渡すと、仲間にいる魔物の名前（進化していれば今の姿）だけで助言する
const CATS = [
  { id: 'heal', has: (h) => !h.hero && h.line === 'back' && !!(h.heal || (h.skills || []).some((s) => /heal/.test(s.type))),
    say: (n) => `${n}が仲間を回復します。`, use: ['mallet', 'ranged'], tip: (x) => `${x}を入れて、回復役を先に倒しましょう。`, none: '魔王の呪文で、回復役ごと吹き飛ばしましょう。' },
  { id: 'back', has: (h) => !h.hero && (h.line === 'back' || h.range >= 150),
    say: (n) => `${n}が後ろから撃ってきます。`, use: ['flamecat', 'fast', 'mallet', 'ranged'], tip: (x) => `${x}で、後ろの敵を先に倒しましょう。`, none: '前衛で持ちこたえ、魔王の呪文で後ろを狙いましょう。' },
  { id: 'armor', has: (h) => !h.hero && h.line !== 'back' && (h.guard || 0) >= 0.15,
    say: (n) => `${n}は守りが硬い相手です。`, use: ['area', 'tank'], tip: (x) => `${x}を入れて、じっくり崩しましょう。`, none: '数をそろえて、じっくり崩しましょう。' },
  { id: 'hero', has: (h) => !!h.hero,
    say: (n) => `最後に${n}が現れます。`, use: [], tip: () => '', none: '魔王の呪文と幹部は、そのときまでとっておきましょう。' },
  { id: 'fast', has: (h) => !h.hero && h.speed >= 70,
    say: (n) => `足の速い${n}が一気に迫ってきます。`, use: ['tank', 'ogre', 'skeleton', 'horseknight', 'witch', 'vanguard'], tip: (x) => `${x}を前に置いて、足止めしましょう。`, none: 'グミを並べて足止めしましょう。' },
  { id: 'swarm', has: (h) => !h.hero && h.hp <= 150 && h.line !== 'back',
    say: (n) => `${n}が数で押してきます。`, use: ['area'], tip: (x) => `${x}の範囲攻撃で、まとめて倒しましょう。`, none: 'グミを並べて受け止めましょう。' },
];
export function reconTips(stageId, p = null, max = 2) {
  const es = enemiesOf(stageId);
  const own = (k) => !p || (p.units && p.units[k] && p.units[k].unlocked);
  const nm = (k) => (p && p.units && p.units[k] && SKIN.names[p.units[k].formKey]) || SKIN.names[k] || k;
  const heroes = es.filter((e) => HUMANS[e.key].hero);
  const cap = heroes.length ? 1 : max; // 強敵が出るステージは、ポイント1つ＋強敵の予告
  const out = []; const named = new Set(); const usedU = new Set();
  for (const c of CATS) {
    if (c.id === 'hero' || out.length >= cap) continue;
    const who = es.filter((e) => !named.has(e.key) && c.has(HUMANS[e.key]));
    if (!who.length) continue;
    who.forEach((e) => named.add(e.key));
    const names = who.slice(0, 2).map((e) => e.name).join('・');
    const free = c.use.filter((k) => own(k) && !usedU.has(k)); const ks = (free.length ? free : c.use.filter(own)).slice(0, 2);
    ks.forEach((k) => usedU.add(k));
    out.push(c.say(names) + (ks.length ? c.tip(ks.map(nm).join('や')) : c.none));
  }
  const boss = !p || Object.keys(BOSSES).some((k) => p.units && p.units[k] && p.units[k].unlocked);
  if (heroes.length) out.push(`最後に${heroes.map((e) => e.name).slice(0, 2).join('と')}が現れます。魔王の呪文${boss ? 'と幹部' : ''}は、そのときまでとっておきましょう。`);
  return out;
}

// 偵察報告の側近のことば：「大魔王様。」＋ひとこと対策
export function reconLine(stageId, p = null) {
  const tips = reconTips(stageId, p);
  return '大魔王様。' + (tips.length ? tips.join('') : `${STAGES[stageId].name}の守りは手薄です。一気に攻めこみましょう。`);
}
