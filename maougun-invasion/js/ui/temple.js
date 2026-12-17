/* 進化の神殿（2026-12-17）：強化画面の左下、モンスター図鑑の隣のボタンから。
 * 強化（レベル上げ）と進化を分けた。進化・分岐の入れかえはここだけでする。
 * 強化画面には「進化できます」のお知らせだけを出す（進化のレベルに届いた魔物だけ）。 */
import { SKIN } from '../data/skin.js';
import { UNITS, UNIT_ORDER, EVOLUTIONS } from '../data/units.js';
import {
  resolveUnit, evolutionChoices, evolveTierCap, EVOLVE_NEED, evolveLevelFor, canEvolveNow, evolveCapFor,
  branchSwitchTarget, BRANCH_SWITCH_COST,
} from '../data/progress.js';
import { Renderer } from '../render/renderer.js';

const $ = (id) => document.getElementById(id);
const choicesOf = (p, k) => evolutionChoices(p, k).filter((t) => EVOLUTIONS[t].tier <= evolveCapFor(p, k));

// 進化のレベルに届いていて、進化先のデザインもそろっている（魔界石が足りるかは問わない）
export function evolveReady(p, k) {
  const u = p.units[k];
  if (!u || !u.unlocked || !canEvolveNow(p, k)) return false;
  return u.level >= evolveLevelFor(k) && choicesOf(p, k).some((t) => EVOLUTIONS[t].ready !== false);
}
export const anyEvolveReady = (p) => UNIT_ORDER.some((k) => evolveReady(p, k));

// onEvolve(k, t)：進化の確認を出す。onBranch(k)：分岐の入れかえ。onInfo(k)：魔物の説明
export function renderTemple(p, onEvolve, onBranch, onInfo) {
  $('templeStones').textContent = p.stones;
  const ul = $('templeUnits'); ul.innerHTML = '';
  const keys = UNIT_ORDER.filter((k) => p.units[k] && p.units[k].unlocked);
  keys.sort((a, b) => (evolveReady(p, b) ? 1 : 0) - (evolveReady(p, a) ? 1 : 0)); // 進化できる魔物を先に
  for (const k of keys) {
    const u = p.units[k];
    const now = resolveUnit(k, p);
    const need = evolveLevelFor(k);
    const li = document.createElement('li');
    const cv = document.createElement('canvas'); cv.width = 88; cv.height = 74;
    const info = document.createElement('div');
    info.innerHTML = `<div class="nm">${SKIN.names[u.formKey || k] || SKIN.names[k]}　Lv${u.level}</div>`;
    const st = document.createElement('div'); st.className = 'ds';
    const ev = document.createElement('div'); ev.className = 'evo';
    if (!canEvolveNow(p, k)) st.textContent = '物語を進めると進化できるようになる';
    else {
      const ch = choicesOf(p, k);
      const sw = branchSwitchTarget(p, k);
      if (!ch.length) {
        if (now.tier < 3 && now.evolvesTo) st.textContent = now.tier === 2 && evolveTierCap(p) < 3 ? '最終進化：8-4 のあとに解放' : '進化先は準備中';
        else st.textContent = sw ? '最終進化ずみ（分岐を入れかえられる）' : '最終進化ずみ';
      } else if (evolveReady(p, k)) { st.textContent = '進化できます！'; li.classList.add('ready'); }
      else st.textContent = `Lv${need}で進化できる`;
      if (sw) {
        const b3 = document.createElement('button'); b3.type = 'button'; b3.dataset.branch = sw;
        b3.textContent = `分岐を入れかえ：${SKIN.names[sw] || sw} ${BRANCH_SWITCH_COST}`; b3.disabled = p.stones < BRANCH_SWITCH_COST;
        b3.addEventListener('click', () => onBranch(k));
        ev.appendChild(b3);
      }
      for (const t of ch) {
        const b2 = document.createElement('button'); b2.type = 'button'; b2.dataset.evolve = t;
        const cost = EVOLVE_NEED.stones(EVOLUTIONS[t].tier);
        const ready = EVOLUTIONS[t].ready !== false;
        b2.textContent = ready ? `進化：${SKIN.names[t] || t} ${cost}` : `進化：${SKIN.names[t] || t}（デザイン待ち）`;
        b2.disabled = !ready || u.level < need || p.stones < cost;
        if (ready && u.level < need) b2.textContent += `（Lv${need}から）`;
        b2.addEventListener('click', () => onEvolve(k, t));
        ev.appendChild(b2);
      }
    }
    info.append(st);
    if (ev.childNodes.length) info.append(ev);
    li.append(cv, info);
    li.classList.add('hasInfo', 'noBtn');
    li.addEventListener('click', (e) => { if (e.target.closest('button')) return; onInfo(k); });
    ul.appendChild(li);
    Renderer.thumb(cv, u.formKey || k, UNITS[k].size);
  }
}
