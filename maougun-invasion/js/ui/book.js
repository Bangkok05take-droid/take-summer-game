/* モンスター図鑑（2026-12-17）：強化画面の左下のボタンから。
 * 通常モンスターと幹部をすべて並べる。仲間になった魔物は絵と名前、まだの魔物は黒い影と「？？？」、解放の手がかり。
 * 仲間の魔物をタップすると説明（強化画面と同じ「魔物の説明」）。セーブには何も書かない（見るだけ） */
import { SKIN } from '../data/skin.js';
import { STAGES, CHAPTERS } from '../data/stages.js';
import { UNITS, BOSSES, UNIT_ORDER, BOSS_ORDER, ATTACK_TYPES, EVOLUTIONS } from '../data/units.js';
import { BOSS_SKILL_DESC } from '../data/unitinfo.js';
import { resolveUnit, COMPLETE_REWARDS } from '../data/progress.js';
import { Renderer } from '../render/renderer.js';
import { renderUnitInfo } from './screens.js';

const $ = (id) => document.getElementById(id);

// まだ仲間でない魔物の、解放の手がかり
function unlockHint(k) {
  if (k === 'ord') return '特別な出来事で仲間になる';
  const rc = Object.entries(COMPLETE_REWARDS).find(([, u]) => [].concat(u).includes(k));
  if (rc) return `第${rc[0]}章をコンプリートで解放`;
  for (const ch of CHAPTERS) for (const id of ch.stages) {
    const r = STAGES[id] && STAGES[id].reward;
    if (r && [].concat(r.unlock || []).includes(k)) return `${id} をクリアで解放`;
    if (STAGES[id] && STAGES[id].joinBoss === k) return `${id} で仲間になる`; // ボス戦の前に加わる幹部
  }
  return 'ステージをクリアで解放';
}

// 幹部の説明（「魔物の説明」の画面を使う）
function renderBossInfo(p, key) {
  const u = p.units[key]; const now = resolveUnit(key, p); const base = BOSSES[key];
  const at = ATTACK_TYPES[base.attackType];
  $('uiName').textContent = SKIN.names[key] || key;
  $('uiType').textContent = `${at ? at.name + '・' : ''}${base.role}`;
  const sk = (base.skills || []).map((s) => s.name).filter(Boolean);
  $('uiDesc').textContent = BOSS_SKILL_DESC[key] || (sk.length ? `技：${sk.join('・')}` : ''); // 説明が無い幹部は技の名前
  $('uiStats').innerHTML = [['Lv', u.level], ['HP', now.hp], ['攻撃', now.atk], ['射程', now.range], ['魔力', now.cost]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
  Renderer.thumb($('uiArt'), key, base.size);
  $('uiEvo').innerHTML = '<li class="note">幹部は進化しない（レベルを上げるほど強くなる）</li>';
}

export function renderBook(p, onOpen) {
  const groups = [['通常モンスター', UNIT_ORDER.filter((k) => UNITS[k]), false], ['幹部', BOSS_ORDER.filter((k) => BOSSES[k]), true]];
  const all = groups.flatMap((g) => g[1]);
  const got = all.filter((k) => p.units[k] && p.units[k].unlocked).length;
  $('bookCount').textContent = `仲間にした魔物　${got} / ${all.length}`;
  const box = $('bookList'); box.innerHTML = '';
  for (const [title, keys, boss] of groups) {
    const h = document.createElement('h3'); h.textContent = title; box.appendChild(h);
    const ul = document.createElement('ul'); ul.className = 'bookGrid'; box.appendChild(ul);
    for (const k of keys) {
      const u = p.units[k]; const has = !!(u && u.unlocked);
      const skin = has ? (u.formKey || (u.form ? resolveUnit(k, p).skin : null) || k) : k; // 今の姿で見せる
      const def = boss ? BOSSES[k] : UNITS[k];
      const li = document.createElement('li'); li.className = 'bookCell' + (has ? '' : ' locked') + (boss ? ' boss' : '');
      const cv = document.createElement('canvas'); cv.width = 96; cv.height = 80;
      const at = ATTACK_TYPES[def.attackType];
      const forms = !boss && def.evolvesTo ? 1 + (EVOLUTIONS[def.evolvesTo] && EVOLUTIONS[def.evolvesTo].evolvesTo ? 2 : 1) : 1;
      li.append(cv);
      li.insertAdjacentHTML('beforeend', has
        ? `<b>${SKIN.names[skin] || SKIN.names[k] || k}</b><small>${at ? at.name : ''}${!boss && forms > 1 ? `・進化${forms - 1}段` : ''}</small>`
        : `<b>？？？</b><small>${unlockHint(k)}</small>`);
      ul.appendChild(li);
      Renderer.thumb(cv, skin, def.size);
      if (has) { li.tabIndex = 0; li.setAttribute('role', 'button'); li.addEventListener('click', () => onOpen(k, boss)); }
    }
  }
}

export function openBookEntry(p, k, boss) {
  if (boss) renderBossInfo(p, k); else renderUnitInfo(p, k);
  $('ovUnit').hidden = false;
}
