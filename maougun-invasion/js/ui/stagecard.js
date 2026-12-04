// ステージ選択のカード・章の帯の絵（2026-12-04・承認済みデザインに合わせて SVG で描く）。
// 文字は入れない（章名・番号・状態はゲーム側で重ねる）ので、どの章の背景でも使い回せる。
// state：'cleared'（クリア済み・紫と金）／'next'（つぎの挑戦・明るい金）／'locked'（未解放・銀）

const W = 320; const H = 320;           // カードの絵の座標（viewBox）
const L = 10; const R = 310; const T = 70; const B = 294; const P = 314; const N = 20; // 胴の左右・上下・下の尖り・角の切りこみ

// 角を内側に丸く切りこんだ胴の輪郭（d：内側へ寄せる量）。切りこみの円は外側の角が中心
function body(d) {
  const r = N + d; const s = Math.sqrt(Math.max(0, r * r - d * d)).toFixed(2);
  const x0 = L + d; const x1 = R - d; const y0 = T + d; const y1 = B - d;
  const tip = P - d * 1.6; const half = Math.max(6, 20 - d * 0.6);
  return [
    `M${L + +s},${y0}`, `L${R - s},${y0}`, `A${r},${r} 0 0 0 ${x1},${T + +s}`,
    `L${x1},${B - s}`, `A${r},${r} 0 0 0 ${R - s},${y1}`,
    `L${160 + half},${y1}`, `L160,${tip}`, `L${160 - half},${y1}`,
    `L${L + +s},${y1}`, `A${r},${r} 0 0 0 ${x0},${B - s}`,
    `L${x0},${T + +s}`, `A${r},${r} 0 0 0 ${L + +s},${y0}`, 'Z',
  ].join(' ');
}

const PAL = {
  cleared: { m: ['#fff1b8', '#f2c14e', '#b9801f', '#7a4b0e'], groove: '#3d1f08', line: '#ffe39a', face: ['#6b33c4', '#4a1d93', '#2f0f68'], mountTop: '#fff3c4' },
  next: { m: ['#fffbe0', '#ffd96a', '#e3a22b', '#9b620f'], groove: '#5a3209', line: '#fff6cf', face: ['#8545e6', '#5b25b5', '#3a127c'], mountTop: '#fffbe6' },
  locked: { m: ['#ffffff', '#c9ccd8', '#868a9e', '#4c4f63'], groove: '#24253a', line: '#e8eaf2', face: ['#55517a', '#3d395d', '#2a2744'], mountTop: '#f4f5fa' },
};

let uid = 0;
export function cardSvg(state) {
  const p = PAL[state] || PAL.cleared; const k = 'sc' + (++uid);
  const metal = `<linearGradient id="${k}m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.m[0]}"/><stop offset=".28" stop-color="${p.m[1]}"/><stop offset=".62" stop-color="${p.m[2]}"/><stop offset="1" stop-color="${p.m[3]}"/></linearGradient>`;
  const metalH = `<linearGradient id="${k}h" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.m[2]}"/><stop offset=".5" stop-color="${p.m[0]}"/><stop offset="1" stop-color="${p.m[2]}"/></linearGradient>`;
  const face = `<radialGradient id="${k}f" cx=".5" cy=".38" r=".75"><stop offset="0" stop-color="${p.face[0]}"/><stop offset=".55" stop-color="${p.face[1]}"/><stop offset="1" stop-color="${p.face[2]}"/></radialGradient>`;
  const gem = `<linearGradient id="${k}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbe8ff"/><stop offset=".3" stop-color="#d48cff"/><stop offset=".6" stop-color="#8b2fd6"/><stop offset="1" stop-color="#3f0a74"/></linearGradient>`;
  const glow = `<filter id="${k}gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${state === 'next' ? 5 : 3}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`;
  // 胴：外の暗いふち → 金属の枠 → 溝 → 細い光の線 → 面
  const frame = [
    `<path d="${body(-2)}" fill="#1c0b05" opacity=".85"/>`,
    `<path d="${body(0)}" fill="url(#${k}m)"/>`,
    `<path d="${body(5)}" fill="url(#${k}h)" opacity=".55"/>`,
    `<path d="${body(8)}" fill="${p.groove}"/>`,
    `<path d="${body(10)}" fill="none" stroke="${p.line}" stroke-width="1.6" opacity=".9"/>`,
    `<path d="${body(12)}" fill="url(#${k}f)"/>`,
    // 面の上のつや・下の陰
    `<path d="${body(12)}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="10" transform="translate(0,4)" clip-path="url(#${k}c)"/>`,
  ].join('');
  // 四隅の飾り（小さな菱形）と下の尖りの宝石
  const corner = (x, y) => `<path d="M${x},${y - 7} L${x + 7},${y} L${x},${y + 7} L${x - 7},${y} Z" fill="url(#${k}m)" stroke="#2a1405" stroke-width="1.2"/>`;
  const orn = [corner(L + 3, T + 3), corner(R - 3, T + 3), corner(L + 3, B - 3), corner(R - 3, B - 3),
    `<path d="M160,${B + 2} L168,${B + 12} L160,${P + 6} L152,${B + 12} Z" fill="url(#${k}m)" stroke="#2a1405" stroke-width="1.2"/>`].join('');
  // 上の台座：金の翼（未解放は銀のこうもりの翼）
  const blades = state === 'locked'
    ? `<path d="M160,76 C138,66 112,50 84,22 C88,42 80,52 64,54 C76,62 78,70 70,80 C96,78 126,84 160,94 Z" fill="url(#${k}m)" stroke="#1d1e2c" stroke-width="2.2"/>`
      + `<path d="M84,22 L96,56 M70,80 L104,74" stroke="#2a2b3e" stroke-width="2" fill="none"/>`
    : `<path d="M160,64 C126,62 90,50 36,30 C56,54 84,66 116,72 C96,78 74,78 48,72 C78,92 122,98 160,98 Z" fill="url(#${k}m)" stroke="#3a1c05" stroke-width="2.4"/>`
      + `<path d="M160,92 C134,94 112,92 92,86 C116,100 140,104 160,104 Z" fill="url(#${k}m)" stroke="#3a1c05" stroke-width="2"/>`
      + `<path d="M150,70 C126,66 104,58 84,52" stroke="${p.mountTop}" stroke-width="2" fill="none" opacity=".8"/>`;
  const mount = `<g>${blades}<g transform="translate(320,0) scale(-1,1)">${blades}</g>`
    + `<path d="M132,92 L140,46 L160,38 L180,46 L188,92 L172,100 L160,96 L148,100 Z" fill="url(#${k}m)" stroke="#2a1405" stroke-width="2"/></g>`;
  // 紫水晶（細長い六角柱）と爪
  const gemShape = `<g filter="url(#${k}gl)"><path d="M160,4 L181,26 L181,70 L160,94 L139,70 L139,26 Z" fill="url(#${k}g)" stroke="#2c0650" stroke-width="2.2"/>`
    + `<path d="M160,4 L160,94 M139,26 L160,40 L181,26 M139,70 L160,58 L181,70" stroke="#f3d4ff" stroke-width="1.4" fill="none" opacity=".75"/>`
    + `<path d="M145,30 L156,40 L156,60 L145,66 Z" fill="#ffffff" opacity=".35"/></g>`
    + `<path d="M136,58 L146,52 L146,80 L136,74 Z M184,58 L174,52 L174,80 L184,74 Z" fill="url(#${k}m)" stroke="#2a1405" stroke-width="1.5"/>`;
  // つぎの挑戦：面の中のきらめき
  const star = (x, y, s) => `<path d="M${x},${y - s} L${x + s * 0.22},${y - s * 0.22} L${x + s},${y} L${x + s * 0.22},${y + s * 0.22} L${x},${y + s} L${x - s * 0.22},${y + s * 0.22} L${x - s},${y} L${x - s * 0.22},${y - s * 0.22} Z" fill="#fff8d6"/>`;
  const sparkle = state === 'next' ? `<g opacity=".9">${star(50, 118, 9)}${star(270, 116, 7)}${star(252, 146, 4)}${star(68, 150, 4)}</g>` : '';
  // クリア済み：番号の左右の月桂樹
  const laurel = (flip) => {
    let s = '';
    for (let i = 0; i < 5; i++) {
      const t = i / 5; const x = 34 + Math.sin(t * 1.5) * 8; const y = 160 - t * 50; const a = -25 - t * 40;
      s += `<ellipse cx="${x + 9}" cy="${y}" rx="9" ry="4" transform="rotate(${a} ${x + 9} ${y})" fill="url(#${k}m)" stroke="#5a3608" stroke-width="1"/>`;
      s += `<ellipse cx="${x - 3}" cy="${y - 4}" rx="8" ry="3.6" transform="rotate(${a + 70} ${x - 3} ${y - 4})" fill="url(#${k}m)" stroke="#5a3608" stroke-width="1"/>`;
    }
    s = `<path d="M36,164 C28,140 32,124 42,110" stroke="#c48b25" stroke-width="2.4" fill="none"/>` + s;
    return flip ? `<g transform="translate(320,0) scale(-1,1)">${s}</g>` : `<g>${s}</g>`;
  };
  const laurels = state === 'cleared' ? laurel(false) + laurel(true) : '';
  return `<svg class="cardArt" viewBox="0 0 ${W} ${H}" aria-hidden="true" preserveAspectRatio="xMidYMid meet"><defs>${metal}${metalH}${face}${gem}${glow}<clipPath id="${k}c"><path d="${body(12)}"/></clipPath></defs>${frame}${orn}${sparkle}${laurels}${mount}${gemShape}</svg>`;
}

// 宝石だけ（魔界石の表示・強化ボタンなどの小さな飾り）
export function gemSvg(cls = '') {
  const k = 'gm' + (++uid);
  return `<svg class="${cls}" viewBox="0 0 40 52" aria-hidden="true"><defs><linearGradient id="${k}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbe8ff"/><stop offset=".35" stop-color="#d48cff"/><stop offset=".7" stop-color="#8b2fd6"/><stop offset="1" stop-color="#3f0a74"/></linearGradient></defs>`
    + `<path d="M20,2 L37,16 L37,36 L20,50 L3,36 L3,16 Z" fill="url(#${k})" stroke="#2c0650" stroke-width="2.4"/><path d="M20,2 L20,50 M3,16 L20,26 L37,16 M3,36 L20,28 L37,36" stroke="#f3d4ff" stroke-width="1.4" fill="none" opacity=".7"/><path d="M8,18 L17,25 L17,38 L8,34 Z" fill="#fff" opacity=".35"/></svg>`;
}

// 章の帯の左の紋章（こうもりの翼＋金の盾＋紫水晶）
export function crestSvg() {
  const k = 'cr' + (++uid);
  const wing = `<path d="M50,40 C38,26 22,14 4,12 C12,20 12,28 6,34 C14,34 18,40 14,48 C24,44 32,48 34,58 C40,50 46,48 52,50 Z" fill="url(#${k}w)" stroke="#1c0638" stroke-width="2"/>`;
  return `<svg class="crest" viewBox="0 0 120 100" aria-hidden="true"><defs>`
    + `<linearGradient id="${k}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c79bff"/><stop offset=".5" stop-color="#7a3cd0"/><stop offset="1" stop-color="#3b0f7a"/></linearGradient>`
    + `<linearGradient id="${k}m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1b8"/><stop offset=".35" stop-color="#f2c14e"/><stop offset=".7" stop-color="#b9801f"/><stop offset="1" stop-color="#7a4b0e"/></linearGradient>`
    + `<linearGradient id="${k}g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbe8ff"/><stop offset=".35" stop-color="#d48cff"/><stop offset=".7" stop-color="#8b2fd6"/><stop offset="1" stop-color="#3f0a74"/></linearGradient></defs>`
    + `<g transform="translate(6,6)">${wing}</g><g transform="translate(114,6) scale(-1,1)">${wing}</g>`
    + `<path d="M60,8 L84,20 L80,58 L60,90 L40,58 L36,20 Z" fill="url(#${k}m)" stroke="#2a1405" stroke-width="2.2"/>`
    + `<path d="M60,16 L72,28 L72,52 L60,66 L48,52 L48,28 Z" fill="url(#${k}g)" stroke="#2c0650" stroke-width="1.8"/>`
    + `<path d="M60,16 L60,66 M48,28 L60,36 L72,28" stroke="#f3d4ff" stroke-width="1.2" fill="none" opacity=".75"/></svg>`;
}
