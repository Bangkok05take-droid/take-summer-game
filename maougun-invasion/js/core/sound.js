/* 音（2026-12-03）：効果音（SE）と BGM を別々の音量で鳴らす。
 *
 * - 効果音は Web Audio で鳴らす（重ねて鳴らしても遅れない・音量を細かく調整できる）。
 * - 音源は assets/se/ の MP3。届いていない音・読み込めなかった音は「鳴らさない」だけで、ゲームはふつうに動く。
 * - スマホのブラウザは、最初のタップまで音を出せない。最初のタップ（タイトル画面）で音を有効にする（unlock）。
 * - 音量（全体・BGM・効果音）は端末に保存する（セーブとは別）。
 * - 連打・乱戦で音が大きくなりすぎないよう、同じ音は「間隔」と「同時に鳴る数」を制限し、最後にリミッターを通す。
 */

// 鳴らす音の一覧。gain：音源ごとの基準音量（0〜1。音源の大きさの差をそろえ、操作音は控えめに）
//   gap：同じ音を次に鳴らせるまでの最短秒数／voices：同じ音が同時に鳴る最大数
export const SE = {
  tap:        { src: 'assets/se/se_tap.mp3',        gain: 0.26, gap: 0.05, voices: 2 },
  cancel:     { src: 'assets/se/se_cancel.mp3',     gain: 0.34, gap: 0.08, voices: 1 },
  summon:     { src: 'assets/se/se_summon.mp3',     gain: 0.55, gap: 0.10, voices: 3 },
  hit_light:  { src: 'assets/se/se_hit_light.mp3',  gain: 0.26, gap: 0.07, voices: 3 },
  hit_slash:  { src: 'assets/se/se_hit_slash.mp3',  gain: 0.62, gap: 0.08, voices: 3 },
  down_demon: { src: 'assets/se/se_down_demon.mp3', gain: 0.55, gap: 0.10, voices: 3 },
  down_human: { src: 'assets/se/se_down_human.mp3', gain: 0.30, gap: 0.09, voices: 3 },
  base_hit:   { src: 'assets/se/se_base_hit.mp3',   gain: 0.34, gap: 0.16, voices: 2 },
  // 第2弾（2026-12-03）
  hit_heavy:    { src: 'assets/se/se_hit_heavy.mp3',    gain: 0.55, gap: 0.12, voices: 2 },
  arrow:        { src: 'assets/se/se_arrow.mp3',        gain: 0.32, gap: 0.20, voices: 2 },
  fire:         { src: 'assets/se/se_fire.mp3',         gain: 0.36, gap: 0.20, voices: 2 },
  magic:        { src: 'assets/se/se_magic.mp3',        gain: 0.32, gap: 0.20, voices: 2 },
  heal:         { src: 'assets/se/se_heal.mp3',         gain: 0.40, gap: 0.50, voices: 1 },
  spell_charge: { src: 'assets/se/se_spell_charge.mp3', gain: 0.50, gap: 1.00, voices: 1 },
  spell:        { src: 'assets/se/se_spell.mp3',        gain: 0.70, gap: 1.00, voices: 1 },
  base_break:   { src: 'assets/se/se_base_break.mp3',   gain: 0.75, gap: 1.00, voices: 1 },
  boss_appear:  { src: 'assets/se/se_boss_appear.mp3',  gain: 0.70, gap: 1.00, voices: 1 },
  denied:       { src: 'assets/se/se_denied.mp3',       gain: 0.36, gap: 0.25, voices: 1 },
  talk:         { src: 'assets/se/se_talk.mp3',         gain: 0.22, gap: 0.05, voices: 2 },
  levelup:      { src: 'assets/se/se_levelup.mp3',      gain: 0.55, gap: 0.15, voices: 2 }, // 魔物のレベル上げ・進化（2026-12-04：「オウ！」に差し替え）
  lord_up:      { src: 'assets/se/se_lord_up.mp3',      gain: 0.55, gap: 0.15, voices: 2 }, // 大魔王の力の強化（2026-12-04：「イェーイ！」）
  coin:         { src: 'assets/se/se_coin.mp3',         gain: 0.50, gap: 0.50, voices: 1 },
  // 第3弾（2026-12-05）
  summon_boss:  { src: 'assets/se/se_summon_boss.mp3',  gain: 0.70, gap: 0.50, voices: 1 },
  furnace:      { src: 'assets/se/se_furnace.mp3',      gain: 0.55, gap: 0.20, voices: 1 },
  join:         { src: 'assets/se/se_join.mp3',         gain: 0.60, gap: 1.00, voices: 1 },
  page:         { src: 'assets/se/se_page.mp3',         gain: 0.40, gap: 0.15, voices: 1 },
  charge:       { src: 'assets/se/se_charge.mp3',       gain: 0.65, gap: 0.50, voices: 1 },
  freeze:       { src: 'assets/se/se_freeze.mp3',       gain: 0.55, gap: 0.50, voices: 1 },
  thunder:      { src: 'assets/se/se_thunder.mp3',      gain: 0.65, gap: 0.80, voices: 1 },
  stun:         { src: 'assets/se/se_stun.mp3',         gain: 0.40, gap: 0.30, voices: 1 },
  wave:         { src: 'assets/se/se_wave.mp3',         gain: 0.55, gap: 0.40, voices: 1 },
  cannon:       { src: 'assets/se/se_cannon.mp3',       gain: 0.50, gap: 0.30, voices: 2 },
  // 第4弾（2026-12-05）
  reap:         { src: 'assets/se/se_reap.mp3',         gain: 0.65, gap: 0.50, voices: 1 },
  slow:         { src: 'assets/se/se_slow.mp3',         gain: 0.55, gap: 0.50, voices: 1 },
  poison:       { src: 'assets/se/se_poison.mp3',       gain: 0.30, gap: 0.35, voices: 1 },
  explode:      { src: 'assets/se/se_explode.mp3',      gain: 0.40, gap: 0.20, voices: 2 },
  miss:         { src: 'assets/se/se_miss.mp3',         gain: 0.35, gap: 0.25, voices: 1 },
  glow:         { src: 'assets/se/se_glow.mp3',         gain: 0.60, gap: 0.50, voices: 1 },
  timeup:       { src: 'assets/se/se_timeup.mp3',       gain: 0.50, gap: 3.00, voices: 1 }, // 2026-12-17：対戦のタイムアップ（火山の噴火・約7秒・強いのは最初の3秒）
  quake:        { src: 'assets/se/se_quake.mp3',        gain: 0.70, gap: 0.50, voices: 1 },
  // 第5弾（2026-12-05）
  fog:          { src: 'assets/se/se_fog.mp3',          gain: 0.55, gap: 0.80, voices: 1 },
  veil:         { src: 'assets/se/se_veil.mp3',         gain: 0.60, gap: 0.80, voices: 1 },
};

const VOL_KEY = 'maougunInvasion.volume';
const DEFAULT_VOL = { bgm: 0.6, se: 0.8 };

class Sound {
  constructor() {
    this.ctx = null;
    this.buffers = {};   // 名前 → AudioBuffer（読み込めたものだけ）
    this.failed = {};    // 読み込めなかった音（未着など）
    this.last = {};      // 名前 → 最後に鳴らした時刻
    this.playing = {};   // 名前 → 鳴っている数
    this.unlocked = false;
    this.vol = { ...DEFAULT_VOL };
    try { const v = JSON.parse(localStorage.getItem(VOL_KEY) || 'null'); if (v) for (const k of ['bgm', 'se']) if (typeof v[k] === 'number') this.vol[k] = Math.max(0, Math.min(1, v[k])); } catch { /* 保存できない環境 */ }
    this.bgmEl = null; this.bgmSrc = null;
  }

  // 最初のタップで呼ぶ。AudioContext を作り（または再開し）、音源を読み込む
  unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      if (!this.ctx) {
        this.ctx = new AC();
        // 効果音 → 音量 → リミッター → スピーカー
        this.seGain = this.ctx.createGain(); this.seGain.gain.value = this.vol.se;
        this.limiter = this.ctx.createDynamicsCompressor();
        const L = this.limiter; L.threshold.value = -10; L.knee.value = 6; L.ratio.value = 12; L.attack.value = 0.003; L.release.value = 0.15;
        this.seGain.connect(L); L.connect(this.ctx.destination);
        this.loadAll();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      if (!this.unlocked) { // iOS：無音を1回鳴らして出力を開く
        const b = this.ctx.createBuffer(1, 1, 22050); const s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.ctx.destination); s.start(0);
        this.unlocked = true;
      }
      if (this.bgmEl && this.bgmEl.paused && this.bgmSrc) this.bgmEl.play().catch(() => {});
    } catch { /* 音が使えない環境：何もしない */ }
  }

  loadAll() {
    for (const [name, d] of Object.entries(SE)) {
      fetch(d.src)
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then((ab) => new Promise((ok, ng) => { const p = this.ctx.decodeAudioData(ab, ok, ng); if (p && p.catch) p.catch(ng); }))
        .then((buf) => { this.buffers[name] = buf; })
        .catch(() => { this.failed[name] = true; }); // 未着：鳴らさないだけ
    }
  }

  // 効果音を鳴らす。届いていない・音を有効にする前・音量0なら何もしない
  play(name, opts = {}) {
    const d = SE[name]; const buf = this.buffers[name];
    if (!d || !buf || !this.ctx || this.ctx.state !== 'running' || this.vol.se <= 0) return false;
    const now = this.ctx.currentTime + (opts.delay || 0); // delay：何秒後に鳴らすか
    if (now - (this.last[name] ?? -9) < d.gap) return false;           // 続けて鳴らしすぎない
    if ((this.playing[name] || 0) >= d.voices) return false;           // 同時に鳴る数の上限
    this.last[name] = now;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const g = this.ctx.createGain(); g.gain.value = d.gain * (opts.gain ?? 1);
    src.connect(g); g.connect(this.seGain);
    this.playing[name] = (this.playing[name] || 0) + 1;
    src.onended = () => { this.playing[name] = Math.max(0, (this.playing[name] || 1) - 1); try { g.disconnect(); } catch { /* */ } };
    src.start(now);
    if (window.__seLog) window.__seLog.push(name); // テスト用の記録
    return true;
  }

  // BGM（今はまだ曲がない。曲が届いたら src を渡して呼ぶ）。ループ再生・BGM の音量で鳴らす
  playBgm(src) {
    if (this.bgmSrc === src) return;
    this.stopJingle(); // 新しい曲が始まるときは、鳴っているジングルを止める
    this.stopBgm();
    if (!src) return;
    this.bgmSrc = src;
    const el = new Audio(src); el.loop = true; el.volume = this.vol.bgm; el.preload = 'auto';
    el.onerror = () => { if (this.bgmEl === el) { this.bgmEl = null; this.bgmSrc = null; } }; // 未着：鳴らさないだけ
    this.bgmEl = el;
    if (this.unlocked) el.play().catch(() => {});
  }
  // ジングル（勝利など・ループなし。2026-12-04）。BGM を止めて1回だけ鳴らす。音量は BGM と同じ
  playJingle(src) {
    this.stopBgm(); this.stopJingle();
    const el = new Audio(src); el.volume = this.vol.bgm; el.preload = 'auto';
    el.onended = () => { if (this.jingleEl === el) this.jingleEl = null; };
    el.onerror = el.onended; // 未着：鳴らさないだけ
    this.jingleEl = el;
    if (this.unlocked) el.play().catch(() => {});
  }
  stopJingle() { if (this.jingleEl) { try { this.jingleEl.pause(); } catch { /* */ } } this.jingleEl = null; }
  stopBgm() { if (this.bgmEl) { try { this.bgmEl.pause(); } catch { /* */ } } this.bgmEl = null; this.bgmSrc = null; }

  setVolume(kind, v) {
    v = Math.max(0, Math.min(1, Number(v) || 0));
    this.vol[kind] = v;
    if (kind === 'se' && this.seGain) this.seGain.gain.value = v;
    if (kind === 'bgm' && this.bgmEl) this.bgmEl.volume = v;
    try { localStorage.setItem(VOL_KEY, JSON.stringify(this.vol)); } catch { /* 保存できない環境 */ }
  }

  // 画面が隠れたら止め、戻ったら再開（スマホでバックグラウンドから戻ったとき）
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); if (this.bgmEl) this.bgmEl.pause(); }
  resume() { if (this.ctx && this.unlocked && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); if (this.bgmEl && this.unlocked) this.bgmEl.play().catch(() => {}); }
}

export const sound = new Sound();

/* ---------- 戦闘の効果音：どの命中にどの音か ---------- */
// 剣で斬る者（魔王軍の闇の騎士系・竜人オルド／人間軍の剣を持つ兵・勇者）
const SWORD = new Set([
  'skeleton', 'skeleton_2', 'horseknight', 'horseknight_2', 'jadeoni', 'goldoni', 'vanguard', 'vanguard_2', 'vanguard_3a', 'vanguard_3b', 'ord',
  'swordsman', 'knight_commander', 'captain', 'knight', 'king', 'harbor_captain', 'naval_soldier', 'paladin', 'holy_captain',
  'ancient_soldier', 'magic_knight', 'royal_guard', 'supreme_commander', 'celestial_knight', 'yanai', 'take',
]);
// 小型の魔物で、殴る・体当たりする者（グミ系・こうもり系）
const LIGHT = new Set(['mass', 'mass_2', 'mass_3a', 'mass_3b', 'fast', 'fast_2', 'fast_3a', 'fast_3b', 'flamecat', 'flamecat_2']);
// 重い攻撃（岩男系・木槌小鬼系・ワニ将軍）。キーは基本形（進化しても同じ）（第2弾・2026-12-03）
const HEAVY = new Set(['tank', 'mallet', 'charger', 'ogre', 'lion']);
let spellWasReady = false;
const BOSS_KEYS = new Set(['charger', 'ord', 'reaper', 'mist', 'elemental', 'shaman', 'jadeoni', 'goldoni']);

/* 1フレーム分の戦闘イベントから、鳴らす音を決める。
 * - 同じ攻撃で「斬撃」と「拠点命中」が重なるときは、拠点命中だけを1回
 * - 同じフレームの同じ音は1回だけ（範囲攻撃・まとめて倒れたときに音が積み重ならない）
 * - 召喚に成功した魔物の出現だけ召喚音（ステージが出す魔物・人間兵の出現では鳴らさない） */
export function battleSounds(events, battle) {
  const want = new Set();
  const baseBy = new Set(); // 拠点・祠に当てた攻撃者
  const ended = events.some((ev) => ev.type === 'end');
  for (const ev of events) if (ev.type === 'baseHit') { if (!ended) want.add('base_hit'); if (ev.src != null) baseBy.add(ev.src); } // 最後の一撃は崩れる音を優先
  if (ended) want.add('base_break');
  const ent = (id) => battle && battle.entities.find((e) => e.id === id);
  // 魔王の呪文がたまった瞬間に1回
  if (battle && battle.config && battle.config.spell) {
    const ready = battle.spellCharge >= battle.config.spell.charge;
    if (ready && !spellWasReady && battle.t > 0.5) want.add('spell_charge');
    spellWasReady = ready;
  }
  const keyOf = (ev) => ev.srcKey || (battle && battle.entities.find((e) => e.id === ev.src) || {}).key;
  for (const ev of events) {
    if (ev.type === 'spawn' && ev.summoned) want.add(BOSS_KEYS.has(ev.key) ? 'summon_boss' : 'summon'); // 幹部は重く派手に
    else if (ev.type === 'skill') { // 特技（第3弾）
      if (ev.skill === 'charge') want.add('charge');
      else if (ev.skill === 'freeze' || ev.skill === 'hyosho') want.add('freeze'); // 氷晶槍（彩冠の呪術師）も凍る音
      else if (ev.skill === 'guren') { want.add('explode'); want.add('fire'); } // 紅蓮砲
      else if (ev.skill === 'thunder') want.add('thunder');
      else if (ev.skill === 'tornado') want.add('wave'); // 大竜巻（まぐれ悪魔）
      else if (ev.skill === 'heal' && ev.side === 'demon') want.add('heal'); // 癒しの風（まぐれ悪魔）
      else if (ev.skill === 'fog') want.add('fog');   // ヴェイル（第5弾）
      else if (ev.skill === 'veil') want.add('veil');
      else if ((ent(ev.id) || {}).def && ent(ev.id).def.hero && /wave/.test(ev.skill)) want.add('wave'); // ボス・勇者の範囲攻撃
    }
    else if (ev.type === 'stun') want.add('stun');
    else if (ev.type === 'fizzle' && ev.trip) want.add('miss'); // まぐれ悪魔がすっ転ぶ
    else if (ev.type === 'reap') want.add('reap');   // 第4弾
    else if (ev.type === 'slow') want.add('slow');
    else if (ev.type === 'miss') want.add('miss');
    else if (ev.type === 'death') want.add(ev.side === 'demon' ? 'down_demon' : 'down_human');
    else if (ev.type === 'shot') {
      const k = (ent(ev.id) || {}).key;
      if (k === 'turret') want.add('cannon'); // 移動式大砲
      else if (ev.kind === 'arrow') want.add('arrow');
      else if (ev.kind === 'rock') want.add('wave'); // 岩投げ獅子の岩（重い風切り）
      else if (ev.kind === 'magic' && k === 'area') want.add('fire');
      else if (ev.kind === 'magic' && /^(witch|hornimp)/.test(k || '')) want.add('magic'); // 魔眼の魔女の闇の魔弾
      else if (ev.kind === 'orb' && ev.side === 'human') want.add('magic');
    }
    else if (ev.type === 'healCast') want.add('heal');
    else if (ev.type === 'spell') want.add('spell');
    else if (ev.type === 'heroAlarm') want.add('boss_appear');
    else if (ev.type === 'denied') want.add('denied');
    else if (ev.type === 'hit' && !ev.poison && !ev.thorns && ev.src != null && !baseBy.has(ev.src)) {
      const k = keyOf(ev);
      const sd = (ent(ev.src) || {}).def || {};
      if (ev.srcSide === 'demon' && sd.poison) want.add('poison'); // ポイズングミ
      if (ev.srcSide === 'demon' && sd.splash) want.add('explode'); // 爆弩ゴブリン
      if (ev.srcSide === 'demon' && HEAVY.has(k)) want.add('hit_heavy'); // 重い打撃を優先
      else if (SWORD.has(k)) want.add('hit_slash');
      else if (LIGHT.has(k) && ev.srcSide === 'demon') want.add('hit_light');
    }
  }
  // 倒れる音が鳴るフレームは、同じ命中の打撃音を控えめに（倒れる音を聞かせる）
  if (want.has('hit_heavy')) want.delete('hit_light');
  if (want.has('summon_boss')) want.delete('summon');
  if (want.has('freeze')) want.delete('stun'); // 凍る音を優先
  for (const n of want) sound.play(n, (n === 'hit_light' || n === 'hit_slash') && (want.has('down_demon') || want.has('down_human')) ? { gain: 0.6 } : {});
}

/* ---------- 画面の操作音 ---------- */
// もどる・キャンセルのボタン（それ以外のボタンは決定音）
const CANCEL_IDS = new Set(['btnReconBack', 'btnFormBack', 'btnWorldBack', 'btnUpBack', 'btnToTitle', 'btnEnemyClose', 'btnResetNo', 'btnEvoNo', 'btnQuit', 'btnBackSelect']);
// 音を自分で決めるボタン（戦闘の召喚・魔力炉・呪文は成功したときだけ、編成のカードは入れる／外すで変える）
const SELF_HANDLED = (b) => b.closest('#slots') || b.id === 'btnFurnace' || b.id === 'btnWorldMap' || b.classList.contains('chapTab') || b.id === 'btnSpell' || b.classList.contains('fcard') || b.closest('.volume') || b.closest('#upUnits, #upGlobal') || b.id === 'btnEvoYes'; // 強化・進化は成功でレベルアップ音（第2弾）

export function installUiSounds(root) {
  // 最初のタップで音を有効にする（スマホ。タイトル画面の最初のタップ）
  const unlock = () => sound.unlock();
  for (const t of ['pointerdown', 'touchend', 'click', 'keydown']) document.addEventListener(t, unlock, { capture: true, passive: true });
  // 決定・キャンセル：ボタンの click が成立したとき（押せないボタンは click が起きないので鳴らない）
  root.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b || b.disabled || SELF_HANDLED(b)) return;
    sound.unlock();
    sound.play(CANCEL_IDS.has(b.id) ? 'cancel' : 'tap');
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) sound.suspend(); else sound.resume(); });
  // 音量のスライダー（タイトル・一時停止。data-vol="bgm" / "se"）
  for (const r of document.querySelectorAll('.volume input[data-vol]')) {
    r.value = Math.round(sound.vol[r.dataset.vol] * 100);
    r.addEventListener('input', () => {
      sound.setVolume(r.dataset.vol, r.value / 100);
      for (const o of document.querySelectorAll(`.volume input[data-vol="${r.dataset.vol}"]`)) if (o !== r) o.value = r.value;
    });
    r.addEventListener('change', () => { if (r.dataset.vol === 'se') { sound.unlock(); sound.play('tap'); } }); // 効果音の大きさを試し聞き
  }
}
