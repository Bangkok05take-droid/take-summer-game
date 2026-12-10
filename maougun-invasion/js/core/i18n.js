/* 英語版（MONSTER MARCH）の切り替え（2026-12-10）
 * 日本語の文言・データには手を入れず、画面に出る直前に英語へ置きかえる。
 *   ・HTML の文字（あとから書きかわる所も MutationObserver で拾う）と aria-label / title / alt
 *   ・canvas の fillText / strokeText / measureText
 * 辞書は js/data/i18n_en.js（日本語の文 → 英語）。見つからない文は日本語のまま出し、window.__i18nMissing に記録する。
 * 言語は端末ごとに保存（セーブデータとは別）。切り替えたらページを読み直す。 */
import { EN, EN_PATTERNS } from '../data/i18n_en.js';

const LANG_KEY = 'maougunInvasion.lang';
let lang = 'ja';
try { if (localStorage.getItem(LANG_KEY) === 'en') lang = 'en'; } catch { /* 保存できない環境 */ }

export const getLang = () => lang;
export const isEn = () => lang === 'en';
export function setLang(l) {
  try { localStorage.setItem(LANG_KEY, l === 'en' ? 'en' : 'ja'); } catch { /* 保存できない環境 */ }
  location.reload();
}

const JP = /[぀-ヿ㐀-鿿！-～　-〿]/;
const RUN = /[\u3040-\u30fa\u30fc-\u30ff\u3400-\u9fff\u3005]+/g;
const PUNCT = { '　': ' ', '・': ' · ', '、': ', ', '。': '. ', '！': '! ', '？': '? ', '（': ' (', '）': ') ', '「': '"', '」': '"', '『': '"', '』': '"', '【': '[', '】': '] ', '：': ': ', '／': ' / ', '＋': '+', '〜': '–', '…': '...', '―': '—', '→': '→', '％': '%', '×': '×' };
const missing = new Set();
const cache = new Map();

/** 日本語の文を英語に（日本語モードのときはそのまま） */
export function tr(s) {
  if (lang !== 'en' || typeof s !== 'string' || !JP.test(s)) return s;
  let r = cache.get(s);
  if (r !== undefined) return r;
  r = translate(s);
  if (cache.size > 4000) cache.clear();
  cache.set(s, r);
  return r;
}

/** 「A・B」「AやB」「AとB」のような名前の並びを訳す */
export function trList(s, sep = ' and ') {
  const parts = s.split(/[・やと、]/).filter(Boolean);
  if (parts.length > 1 && parts.every((x) => EN[x] !== undefined)) return parts.map((x) => EN[x]).join(sep);
  return tr(s);
}

function translate(s) {
  const lead = s.match(/^\s*/)[0];
  const trail = s.match(/\s*$/)[0];
  const core = s.trim();
  if (!core) return s;
  if (EN[core] !== undefined) return lead + EN[core] + trail;
  // 文がいくつか続くときは1文ずつ
  const sents = core.match(/[^。！？]+[。！？]+|[^。！？]+$/g);
  if (sents && sents.length > 1) {
    const parts = sents.map((x) => tr(x.trim()));
    if (parts.some((x) => JP.test(x))) { missing.add(core); return s; } // 1文でも訳せなければ日本語のまま
    return lead + parts.join(' ').replace(/\s+/g, ' ').trim() + trail;
  }
  for (const [re, fn] of EN_PATTERNS) {
    const m = core.match(re);
    if (m) return lead + fn(m, tr, trList) + trail;
  }
  // 最後の手：日本語のかたまりごとに置きかえ
  let miss = false;
  let out = core.replace(RUN, (w) => {
    if (EN[w] !== undefined) return ` ${EN[w]} `;
    miss = true; return w;
  });
  out = out.replace(/[　・、。！？（）「」『』【】：／＋〜…―％×]/g, (c) => PUNCT[c] || c)
    .replace(/\s+/g, ' ').replace(/\s+([,.!?:)\]])/g, '$1').replace(/([(\[])\s+/g, '$1').trim();
  if (miss) { // 訳せない所があるときは、まぜこぜにせず日本語のまま
    missing.add(core); if (typeof window !== 'undefined') window.__i18nMissing = [...missing];
    return s;
  }
  if (/^[・　]/.test(core)) out = ' ' + out;
  return lead + out + trail;
}

// ===== canvas の文字 =====
if (lang === 'en' && typeof CanvasRenderingContext2D !== 'undefined') {
  const P = CanvasRenderingContext2D.prototype;
  for (const f of ['fillText', 'strokeText', 'measureText']) {
    const orig = P[f];
    P[f] = function (text, ...rest) { return orig.call(this, typeof text === 'string' ? tr(text) : text, ...rest); };
  }
}

// ===== HTML の文字 =====
const ATTRS = ['aria-label', 'title', 'alt', 'placeholder'];
// 文字が描きこまれた画像は英語版（同じ名前で en/ フォルダ）に差しかえる
const IMG_EN = /(assets\/approved\/ui\/select\/)((?:status-(?:cleared|locked|next)|nav-(?:map|strength|title))\.png)$/;
function swapImg(n) {
  const v = n.getAttribute('src');
  if (v && IMG_EN.test(v)) n.setAttribute('src', v.replace(IMG_EN, '$1en/$2'));
}
function doNode(n) {
  if (n.nodeType === 3) {
    const t = tr(n.data);
    if (t !== n.data) n.data = t;
  } else if (n.nodeType === 1) {
    if (n.tagName === 'SCRIPT' || n.tagName === 'STYLE' || n.hasAttribute('data-noi18n')) return;
    if (n.tagName === 'IMG') swapImg(n);
    for (const a of ATTRS) {
      const v = n.getAttribute(a);
      if (v && JP.test(v)) n.setAttribute(a, tr(v));
    }
    for (const c of n.childNodes) doNode(c);
  }
}

/** 英語モードなら、画面の日本語を英語にし、あとから変わる所も見張る */
export function localizeDom(root = document.body) {
  document.documentElement.lang = lang;
  if (lang !== 'en') return;
  document.title = 'MONSTER MARCH';
  document.getElementById('game')?.classList.add('lang-en');
  doNode(root);
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'characterData') doNode(m.target);
      else if (m.type === 'attributes') {
        if (m.attributeName === 'src') { swapImg(m.target); continue; }
        const v = m.target.getAttribute(m.attributeName);
        if (v && JP.test(v)) m.target.setAttribute(m.attributeName, tr(v));
      } else m.addedNodes.forEach(doNode);
    }
  }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS, 'src'] });
}
