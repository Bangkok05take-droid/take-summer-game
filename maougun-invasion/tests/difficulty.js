// 難しさの確認（2026-12-05）：ステージごとに「強化なし」「強化あり」「強化あり＋敵に合わせた編成」で勝てるかを比べる
//   node tests/difficulty.js [シード数] [ステージ…]
//   強化あり：それまでの初回クリア報酬×1.3（再挑戦の分）の魔界石を、編成の魔物のレベルと魔力・呪文の強化に順に使う
//   敵に合わせた編成：通常8体から6体を選ぶ組み合わせのうち、いくつかを試していちばんよいもの（偵察を見て対策した想定）
import { makeBattle, run, botPlayer, profileFor, STAGES } from './helpers.js';
import { STAGE_ORDER } from '../js/data/stages.js';
import { applyResult, newProfile, levelUpUnit, buyUpgrade, normalizeFormation, fillFormation, slotsFor } from '../js/data/progress.js';
import { UNIT_ORDER } from '../js/data/units.js';

const seeds = Number(process.argv[2] || 3);
const only = process.argv.slice(3);
const stonesBefore = (id) => { const p = newProfile(); for (const s of STAGE_ORDER) { if (s === id) break; applyResult(p, s, 'win', 200); } return Math.round(p.stones * 1.3); };
function spend(p, budget) {
  p.stones = budget; const f = normalizeFormation(p);
  const ups = ['manaRegen', 'manaMax', 'spellPower', 'manaRegen', 'cooldown', 'manaMax', 'spellCharge'];
  let i = 0; let guard = 0;
  while (guard++ < 400) {
    const k = f.units[i % f.units.length]; i++;
    const ok1 = levelUpUnit(p, k).ok;
    const ok2 = i % 3 === 0 ? buyUpgrade(p, ups[(i / 3) % ups.length]).ok : false;
    if (!ok1 && !ok2 && p.stones < 60) break;
    if (!ok1 && !ok2 && guard > 300) break;
  }
  return p;
}
let STYLE = process.env.STYLE || 'normal';
const play = (id, p, seed) => { const b = makeBattle({ stageId: id, seed, profile: p }); run(b, 900, botPlayer(STYLE)); return { win: b.result === 'win', t: b.t, sh: b.shrine.hp / b.shrine.maxHp }; };
const winRate = (id, mk) => { let w = 0, t = 0, sh = 0; for (let s = 1; s <= seeds; s++) { const r = play(id, mk(), s); if (r.win) w++; t += r.t; sh += r.sh; } return { w, t: t / seeds, sh: sh / seeds, toString() { return `${w}/${seeds} ${Math.floor(this.t / 60)}:${String(Math.round(this.t % 60)).padStart(2, '0')} 祠${Math.round(this.sh * 100)}%`; } }; };
const combos = (arr, n) => { const out = []; const rec = (st, cur) => { if (cur.length === n) { out.push(cur.slice()); return; } for (let i = st; i < arr.length; i++) { cur.push(arr[i]); rec(i + 1, cur); cur.pop(); } }; rec(0, []); return out; };
for (const id of STAGE_ORDER) {
  if (only.length && !only.includes(id)) continue;
  if (id === 'ex-1' || id === '1-1') continue;
  const budget = stonesBefore(id);
  const base = () => { const p = profileFor(id); fillFormation(p); return p; };
  const up = () => spend(base(), budget);
  const nNo = winRate(id, base); const nUp = winRate(id, up);
  // 敵に合わせた編成：ランダムに選んだ12通りの組み合わせから、いちばん勝てるもの
  const n = slotsFor(base()).units; const cs = combos(UNIT_ORDER, n); let best = null; let bestC = null;
  for (let t = 0; t < Math.min(Number(process.env.COMBOS || 0), cs.length); t++) { const c = cs[(t * 7919) % cs.length]; const w = winRate(id, () => { const p = base(); p.formation.units = c.slice(); return spend(p, budget); }); if (!best || w.w > best.w || (w.w === best.w && w.sh > best.sh)) { best = w; bestC = c; } }
  console.log(`${id.padEnd(5)} 石${String(budget).padStart(6)}  強化なし ${nNo}/${seeds}  強化あり ${nUp}/${seeds}  強化＋対策編成 ${best ? best + ' (' + bestC.join(',') + ')' : '-'}`);
}
