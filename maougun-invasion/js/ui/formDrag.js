/* 編成画面のドラッグ＆ドロップ（2026-12-13）。
 * 魔物のカードを長押しする（マウスは少し動かす）とつかめる。指についてきて、離した所に置く。
 *   編成の枠の上で離す → その位置へ（編成の中なら並び替え。控えからなら入れる。枠がいっぱいなら、その枠の魔物と入れかえ）
 *   控えの上で離す     → 編成から外す
 * 置き場所の決まりは onDrop(key, target) にまかせる。target は { kind: 'units'|'bosses', index } か 'pool' か null */
const HOLD_MS = 260; // 長押しとみなす時間
const SLOP = 10;     // これ以上動いたら長押しではない（指ならスクロール）

export function installFormDrag(root, onDrop, canStart = () => true) {
  const game = document.getElementById('game') || document.body;
  let st = null; let suppress = 0; let over = null;
  const clear = () => {
    if (!st) return;
    clearTimeout(st.timer);
    if (st.ghost) st.ghost.remove();
    if (st.card) st.card.classList.remove('dragSrc');
    root.classList.remove('dragging');
    if (over) over.classList.remove('dropOver'); over = null;
    st = null;
  };
  const targetAt = (x, y) => {
    const el = document.elementFromPoint(x, y); if (!el) return { t: null, el: null };
    for (const [id, kind] of [['formUnits', 'units'], ['formBosses', 'bosses']]) {
      const wrap = document.getElementById(id); if (!wrap || !wrap.contains(el)) continue;
      const kids = [...wrap.children];
      let slot = kids.find((c) => c.contains(el));
      if (!slot) { // 枠と枠のすきま：いちばん近い枠
        let best = Infinity; for (const c of kids) { const r = c.getBoundingClientRect(); const d = Math.abs(r.left + r.width / 2 - x); if (d < best) { best = d; slot = c; } }
      }
      if (!slot || slot.classList.contains('locked')) return { t: null, el: null };
      return { t: { kind, index: kids.indexOf(slot) }, el: slot };
    }
    const pool = el.closest('.formPool'); if (pool && root.contains(pool)) return { t: 'pool', el: pool };
    return { t: null, el: null };
  };
  const begin = () => {
    if (!st || st.ghost) return;
    const r = st.card.getBoundingClientRect(); const g = game.getBoundingClientRect();
    const ghost = st.card.cloneNode(true); ghost.classList.add('dragGhost');
    const src = st.card.querySelector('canvas'); const dst = ghost.querySelector('canvas');
    if (src && dst) dst.getContext('2d').drawImage(src, 0, 0); // canvas の絵は複製されないので描き写す
    ghost.style.cssText = `position:absolute;left:${r.left - g.left}px;top:${r.top - g.top}px;width:${r.width}px;height:${r.height}px;margin:0`;
    game.appendChild(ghost);
    st.ghost = ghost; st.dx = st.x - r.left; st.dy = st.y - r.top; st.gl = g.left; st.gt = g.top;
    st.card.classList.add('dragSrc'); root.classList.add('dragging');
    try { navigator.vibrate && navigator.vibrate(12); } catch { /* 振動できない端末 */ }
  };
  root.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('.fcard');
    if (!card || !root.contains(card) || !e.isPrimary || !canStart()) return;
    clear();
    st = { card, key: card.dataset.key, x: e.clientX, y: e.clientY, id: e.pointerId, mouse: e.pointerType === 'mouse', ghost: null };
    if (!st.mouse) st.timer = setTimeout(begin, HOLD_MS);
  });
  document.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.id) return;
    if (!st.ghost) {
      if (Math.hypot(e.clientX - st.x, e.clientY - st.y) > (st.mouse ? 6 : SLOP)) { if (st.mouse) { begin(); } else { clear(); return; } }
      else return;
    }
    st.ghost.style.left = `${e.clientX - st.gl - st.dx}px`; st.ghost.style.top = `${e.clientY - st.gt - st.dy}px`;
    const { el } = targetAt(e.clientX, e.clientY);
    if (el !== over) { if (over) over.classList.remove('dropOver'); over = el; if (over) over.classList.add('dropOver'); }
  });
  // つかんでいる間は、控えのスクロールを止める
  root.addEventListener('touchmove', (e) => { if (st && st.ghost && e.cancelable) e.preventDefault(); }, { passive: false });
  const end = (e) => {
    if (!st || e.pointerId !== st.id) return;
    if (st.ghost) {
      const { t } = targetAt(e.clientX, e.clientY); const key = st.key;
      suppress = performance.now() + 400; clear();
      onDrop(key, t);
    } else clear();
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', (e) => { if (st && e.pointerId === st.id) clear(); });
  root.addEventListener('contextmenu', (e) => { if (e.target.closest('.fcard')) e.preventDefault(); }); // 長押しのメニューを出さない
  root.addEventListener('click', (e) => { if (performance.now() < suppress) { e.preventDefault(); e.stopPropagation(); } }, true); // 置いた直後のタップは無視
}
