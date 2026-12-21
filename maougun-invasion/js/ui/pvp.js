/* 対戦モード（プレイヤー VS プレイヤー・2026-12-14）の画面と試合の流れ
 *
 * 対戦メニュー → 部屋（ルール・参加者）→ 編成（対戦専用）→ 準備完了 → 同時公開 → 3・2・1・開戦！ → 戦闘 → 結果 → もう一度／退室
 * 戦闘はロックステップ：3コマを1区間とし、各自の操作は2区間先（6コマ先）に予約して送る。
 * 両者の入力がそろった区間だけ進める（足りなければ双方とも止まって待つ）。位置やHPは送らない。
 * 本編のセーブには書き込まない（対戦の編成は別の保存場所）。勝っても負けても報酬はない。
 */
import { createPvpBattle, other, PVP_SIDES } from '../core/pvp.js';
import { CONFIG } from '../data/stages.js';
import { SKIN } from '../data/skin.js';
import { UNITS, BOSSES } from '../data/units.js';
import { Renderer } from '../render/renderer.js';
import { whenSpriteReady } from '../render/shapes.js';
import { renderFormation } from './screens.js';
import { addToFormation, removeFromFormation, normalizeFormation } from '../data/progress.js';
import * as PR from '../data/pvpRules.js';
import { tr } from '../core/i18n.js';
import '../fx/volcanoTimeout.js'; // window.VolcanoTimeout（タイムアップの噴火）
import '../fx/duelTimer.js'; // window.DuelTimer（残り時間の時計）
import { PvpNet, createRoom, saveSession, loadSession, clearSession } from '../net/pvpNet.js';
import { CpuBrain, cpuFormation, applyCpuBonus, CPU_LEVELS, CPU_LABEL, CPU_DESC } from '../core/pvpAi.js';

const TURN = 3;        // 1区間のコマ数
const DELAY = 2;       // 操作は何区間先に予約するか（6コマ＝0.2秒）
const HASH_EVERY = 30; // 何区間ごとに計算のずれを照合するか（3秒）
const NAME_KEY = 'maougunInvasion.vsName';
const CPU_KEY = 'maougunInvasion.vsCpu'; // コンピューター対戦の強さ（端末に覚える）
const GAME_URL = 'https://bangkok05take-droid.github.io/take-summer-game/maougun-invasion/';
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/* ---------- ロックステップ ---------- */
class Lockstep {
  constructor(battle, side, mid, send) {
    Object.assign(this, { b: battle, side, mid, send });
    this.inputs = { demon: [], human: [] };
    this.sent = 0; this.pending = []; this.acc = 0; this.stall = 0; this.reported = false;
  }
  local(cmd) { this.pending.push(cmd); }
  receive(side, n, c) { if (side !== this.side && !this.inputs[side][n]) this.inputs[side][n] = c; }
  ready(t) { return !!(this.inputs.demon[t] && this.inputs.human[t]); }
  // n 区間目まで、自分の入力を順番どおりに送る（今たまっている操作は最後の区間に入れる）
  sendUpTo(n) {
    while (this.sent <= n) {
      const c = this.sent === n ? this.pending.splice(0, 8) : [];
      this.inputs[this.side][this.sent] = c;
      this.send({ t: 'turn', mid: this.mid, n: this.sent, c });
      this.sent++;
    }
  }
  resend(fromN) { for (let n = fromN; n < this.sent; n++) this.send({ t: 'turn', mid: this.mid, n, c: this.inputs[this.side][n] || [] }); }
  stepFrame() {
    const b = this.b;
    if (b.result) return false;
    if (b.frame % TURN === 0) {
      const t = b.frame / TURN;
      if (!this.ready(t)) return false;
      for (const s of PVP_SIDES) for (const c of this.inputs[s][t]) if (c && (c.type === 'summon' || c.type === 'furnace' || c.type === 'spell')) b.queue({ type: c.type, key: c.key, side: s });
      this.sendUpTo(t + DELAY);
    }
    b.step();
    if (b.frame % (TURN * HASH_EVERY) === 0) this.send({ t: 'hash', mid: this.mid, n: b.frame, h: b.hash() });
    return true;
  }
  // 実時間で進める。相手より遅れていれば少し早回しで追いつく。止まった時間は stall に
  advance(dt) {
    this.acc = Math.min(this.acc + dt / (1 / 30), 8);
    let n = 0; let stalled = false;
    while (this.acc >= 1 && n < 6) { if (!this.stepFrame()) { stalled = !this.b.result; break; } this.acc -= 1; n++; }
    if (stalled) { this.acc = Math.min(this.acc, 1); this.stall += dt; } else this.stall = 0;
  }
  // 読み直したあと：そろっている区間まで一気に進める（描画なし）
  fastForward() { let n = 0; while (n < 20000 && this.stepFrame()) n++; this.b.events.length = 0; }
}

export function initPvp(ctx) {
  const { app, show, renderer, hud, sound } = ctx;
  const S = { net: null, seat: -1, side: null, code: null, room: null, rules: PR.cleanRules({}), match: null, lock: null, offset: 0, branch: {}, vsProfile: null, ready: false, peerDown: 0, myStatus: 'open', screen: null, cpu: null };
  const myName = () => { try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; } };
  const now = () => Date.now() + S.offset;

  /* ---------- 対戦メニュー ---------- */
  // 対戦サーバーにつなげるのは公開ページ（GitHub Pages）と手元の確認用だけ。Claude の試遊ページなどでは通信が止められる
  const PAGE_URL = 'https://bangkok05take-droid.github.io/take-summer-game/maougun-invasion/';
  const OK_PAGE = /(^|\.)github\.io$|^maougun-world-invasion\.takenoriaoki3638\.chatgpt\.site$|^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  $('btnVsOpenPage').addEventListener('click', () => { const w = window.open(PAGE_URL, '_blank'); if (!w) location.href = PAGE_URL; });
  function openMenu(err = '', code = '') {
    leaveForm();
    S.cpu = null; $('scVsRoom').classList.remove('cpu');
    $('vsName').value = myName() || '';
    if (code) $('vsCode').value = code;
    $('vsMenuErr').textContent = err || (OK_PAGE ? '' : 'この画面からは友達と対戦できません（コンピューターとは対戦できます）。友達との対戦は、下の「対戦できるページを開く」から');
    $('btnVsOpenPage').hidden = OK_PAGE;
    S.screen = 'menu';
    show('scVsMenu');
  }
  const takeName = () => {
    const n = $('vsName').value.trim().slice(0, 8);
    if (!n) { $('vsMenuErr').textContent = '名前を入れてください'; $('vsName').focus(); return null; }
    try { localStorage.setItem(NAME_KEY, n); } catch { /* */ }
    return n;
  };
  $('btnVsCreate').addEventListener('click', async () => {
    const name = takeName(); if (!name) return;
    $('vsMenuErr').textContent = '部屋を作っています…';
    if (!OK_PAGE) { openMenu(); return; }
    try { const r = await createRoom(name, PR.PVP_VERSION); connect(r.code, r.token, name); }
    catch (e) { $('vsMenuErr').textContent = `サーバーにつながりません。通信を確認して、もう一度ためしてください（${e && e.message === 'create' ? 'サーバーの返事が不正' : '通信できない'}）`; }
  });
  $('btnVsJoin').addEventListener('click', () => {
    const name = takeName(); if (!name) return;
    const code = $('vsCode').value.replace(/\D/g, '');
    if (!OK_PAGE) { openMenu(); return; }
    if (code.length !== 6) { $('vsMenuErr').textContent = '番号を確認してください（6桁の数字）'; return; }
    $('vsMenuErr').textContent = '入室しています…';
    connect(code, null, name);
  });
  $('vsCode').addEventListener('input', () => { $('vsCode').value = $('vsCode').value.replace(/\D/g, '').slice(0, 6); });
  $('btnVsMenuBack').addEventListener('click', () => { closeNet(); ctx.toArena ? ctx.toArena() : ctx.toTitle(); }); // 2026-12-17：決戦場（ステージ選択）へもどる

  /* ---------- 接続 ---------- */
  function connect(code, token, name) {
    closeNet();
    S.code = code;
    S.net = new PvpNet({ code, token, name, v: PR.PVP_VERSION, onMsg, onStatus });
  }
  function closeNet() { if (S.net) S.net.close(); S.net = null; }
  const send = (m) => (S.cpu ? cpuSend(m) : S.net && S.net.send(m));
  function onStatus(st) {
    S.myStatus = st;
    if (st === 'lost') { if (S.match && !S.match.final) { /* サーバーが結果を決める。つながらなければ結果は出せない */ } }
    updateWait();
  }
  const ERR = { nf: '部屋が見つかりません。番号を確認してください', expired: '部屋の期限が切れました（作ってから10分）', full: '満員です（1部屋2人まで）', version: '相手とゲームの版が違います。ページを読み直して最新版にしてください', origin: 'このページからは対戦できません' };

  function onMsg(m) {
    switch (m.t) {
      case 'welcome':
        S.seat = m.seat; S.side = m.side; S.offset = m.now - Date.now();
        saveSession({ code: m.code, token: m.token, name: S.net.name });
        if (!S.match && S.screen !== 'form') toRoom();
        break;
      case 'state': {
        S.offset = m.now - Date.now();
        const prev = S.room; S.room = m; S.rules = PR.cleanRules(m.rules);
        const me = m.players[S.seat]; S.ready = !!(me && me.ready);
        if (m.phase === 'lobby' && S.screen === 'result') { endMatch(); toRoom(); break; } // 2人とも「もう一度」→ 同じ部屋の編成へ
        if (S.screen === 'room') renderRoom();
        if (S.screen === 'result') renderRematch();
        if (prev && prev.players[1 - S.seat] && !m.players[1 - S.seat] && S.screen === 'room') $('vsRoomInfo').textContent = '相手が退室しました';
        break;
      }
      case 'rulesChanged':
        S.ready = false;
        if (S.screen === 'form') { buildVsProfile(); redrawForm(); $('formHint').textContent = 'ルールが変わりました。編成を確かめてください'; }
        else if (S.screen === 'room') $('vsRoomInfo').textContent = 'ルールが変わりました。もう一度、編成して準備完了にしてください';
        break;
      case 'reveal': startReveal(m); break;
      case 'resume': resume(m); break;
      case 'go': if (S.match && m.mid === S.match.mid) countdown(); break;
      case 'turn': if (S.lock && m.mid === S.match.mid) S.lock.receive(m.s, m.n, m.c); break;
      case 'peerDown': S.peerDown = m.deadline - m.now + Date.now(); updateWait(); break;
      case 'peerUp': S.peerDown = 0; updateWait(); break;
      case 'final': onFinal(m); break;
      case 'peerLeft': if (S.screen === 'room') $('vsRoomInfo').textContent = '相手が退室しました'; break;
      case 'closed': fatal(m.reason === 'hostLeft' ? 'ホストが退室したので、部屋を閉じました' : '部屋の期限が切れました'); break;
      case 'error': fatal(ERR[m.code] || '部屋に入れませんでした'); break;
      default: break;
    }
  }
  function fatal(text) {
    closeNet(); clearSession(); endMatch();
    openMenu(text);
  }

  /* ---------- コンピューター対戦（2026-12-20）：サーバーの代わりを端末の中でする ---------- */
  // 部屋・ルール・編成・同時公開・戦闘・結果は友達との対戦と同じ画面。相手（ゲスト側・左の祠）をコンピューターが受け持つ
  const cpuName = (lv) => `CPU・${CPU_LABEL[lv]}`;
  const later = (fn) => setTimeout(fn, 0);
  $('btnVsCpu').addEventListener('click', () => {
    const typed = $('vsName').value.trim().slice(0, 8);
    if (typed) { try { localStorage.setItem(NAME_KEY, typed); } catch { /* */ } }
    let lv = 'normal'; try { lv = localStorage.getItem(CPU_KEY) || 'normal'; } catch { /* */ }
    closeNet(); clearSession(); endMatch();
    S.cpu = { level: CPU_LEVELS.includes(lv) ? lv : 'normal', phase: 'lobby', me: { name: typed || 'あなた', ready: false }, mid: null, brain: null, final: null, loadout: null };
    S.seat = 0; S.side = 'demon'; S.offset = 0; S.code = '------'; S.myStatus = 'open'; S.ready = false; S.room = null;
    sound.play('tap');
    toRoom(); cpuState();
  });
  function cpuState() {
    const C = S.cpu; if (!C) return;
    onMsg({ t: 'state', phase: C.phase, rules: S.rules, now: Date.now(), expiresAt: 0, rematchUntil: 0, mid: C.mid,
      players: [{ name: C.me.name, ready: C.me.ready, rematch: false, connected: true }, { name: cpuName(C.level), ready: true, rematch: C.phase === 'result', connected: true }] });
  }
  function cpuStart() {
    const C = S.cpu; if (!C || C.phase !== 'lobby' || !C.me.ready) return;
    const rules = S.rules;
    const seed = 1 + Math.floor(Math.random() * 2147483646);
    const chapter = rules.chapter === 'random' ? 1 + Math.floor(Math.random() * 10) : rules.chapter;
    const rand = rules.pick === 'random';
    const cp = PR.makeVsProfile(ctx.getProfile(), rules.growth, rules, rand && rules.growth === 'max' ? PR.randomBranch() : {}); // 育成条件はあなたと同じ（「現在」ならあなたのセーブと同じ強さ）
    if (rand) PR.randomFormation(cp); else cpuFormation(cp, C.level, seed); // ランダム編成のルールでは、コンピューターもランダム
    const lo = PR.buildLoadout(cp, rules, cpuName(C.level));
    applyCpuBonus(lo, C.level, PR.PVP_SHRINE_HP); // ナイトメア・アビスだけ、おまけ（魔力・祠・魔物の強さ）
    C.mid = `cpu${seed.toString(36)}`; C.final = null; C.phase = 'reveal';
    C.brain = new CpuBrain(C.level, 'human', seed);
    onMsg({ t: 'reveal', mid: C.mid, seed, chapter, rules, sides: { demon: C.loadout, human: lo }, names: { demon: C.me.name, human: lo.name } });
    cpuState();
  }
  function cpuSend(m) {
    const C = S.cpu;
    switch (m.t) {
      case 'rules': if (C.phase !== 'lobby') return; S.rules = PR.cleanRules(m.rules); C.me.ready = false; later(() => { onMsg({ t: 'rulesChanged' }); cpuState(); }); return;
      case 'ready': if (C.phase !== 'lobby' || !m.loadout) return; C.me.ready = true; C.loadout = m.loadout; later(cpuStart); return;
      case 'unready': C.me.ready = false; later(cpuState); return;
      case 'loaded': if (m.mid === C.mid && C.phase === 'reveal') later(() => { C.phase = 'battle'; onMsg({ t: 'go', mid: C.mid }); }); return;
      case 'turn': // あなたの操作が届いたら、同じ区間のコンピューターの操作を決めて返す（同じ遅れ＝同じ条件）
        if (m.mid !== C.mid || C.final || !S.match || !S.lock) return;
        S.lock.receive('human', m.n, C.brain.think(S.match.battle).slice(0, 8));
        return;
      case 'result': if (m.mid !== C.mid || C.final) return; C.final = { mid: C.mid, winner: m.winner, reason: m.reason, frame: m.frame }; C.phase = 'result'; later(() => { onMsg({ t: 'final', ...C.final }); cpuState(); }); return;
      case 'rematch': if (C.phase !== 'result') return; C.phase = 'lobby'; C.me.ready = false; C.mid = null; C.final = null; later(cpuState); return;
      default: return; // hash・leave・ping など
    }
  }

  /* ---------- 部屋 ---------- */
  function toRoom() {
    leaveForm();
    S.screen = 'room';
    $('vsRoomInfo').textContent = '';
    show('scVsRoom');
    renderRoom();
  }
  const RULE_ROWS = [
    ['units', '通常枠', [1, 2, 3, 4, 5, 6], (v) => `${v}`],
    ['bosses', '幹部枠', [0, 1, 2], (v) => `${v}`],
    ['spell', '魔王の呪文', [true, false], (v) => (v ? 'アリ' : 'ナシ')],
    ['minutes', '制限時間', PR.MINUTES, (v) => `${v}分`],
    ['chapter', '背景', ['arena', 'random', ...PR.CHAPTER_IDS], (v) => (v === 'arena' ? '決戦場' : v === 'random' ? 'ランダム' : `第${v}章`)],
    ['growth', '育成', PR.GROWTHS, (v) => PR.GROWTH_LABEL[v]],
    ['pick', '編成', PR.PICKS, (v) => PR.PICK_LABEL[v]], // 2026-12-21：ランダム編成
  ];
  function renderRoom() {
    const m = S.room; if (!m) return;
    $('vsRoomCode').textContent = S.code;
    $('scVsRoom').classList.toggle('cpu', !!S.cpu);
    const host = S.seat === 0;
    $('vsPlayers').innerHTML = [0, 1].map((i) => {
      const p = m.players[i];
      const tag = S.cpu ? (i === 0 ? 'あなた' : 'コンピューター') : i === 0 ? 'ホスト' : 'ゲスト';
      if (!p) return `<div class="vsP empty"><small>${tag}</small><b>まだ来ていません</b><span>部屋番号を送って待ちましょう</span></div>`;
      const st = !p.connected ? '通信が切れています' : p.ready ? '準備完了！' : '編成中';
      return `<div class="vsP${p.ready ? ' ready' : ''}${i === S.seat ? ' me' : ''}"><small>${tag}${i === S.seat && !S.cpu ? '（あなた）' : ''}</small><b>${esc(p.name || '？')}</b><span>${st}</span></div>`;
    }).join('');
    const r = S.rules;
    const cpuRow = S.cpu ? `<div class="vsRule cpuLv"><span>相手の強さ</span><div class="seg">${CPU_LEVELS.map((v) => `<button type="button" data-cpu="${v}" class="${S.cpu.level === v ? 'on' : ''}">${CPU_LABEL[v]}</button>`).join('')}</div></div><p class="vsGrowthDesc">${CPU_DESC[S.cpu.level]}</p>` : '';
    $('vsRules').innerHTML = `<h3>ルール${S.cpu ? '<small>（あなたが決めます。コンピューターも同じルール）</small>' : host ? '<small>（ホストが決めます）</small>' : '<small>（ホストが決めます・見るだけ）</small>'}</h3>` + cpuRow + RULE_ROWS.map(([k, label, vals, fmt]) =>
      `<div class="vsRule"><span>${label}</span><div class="seg">${vals.map((v) => `<button type="button" data-k="${k}" data-v="${String(v)}" class="${r[k] === v ? 'on' : ''}" ${host ? '' : 'disabled'}>${fmt(v)}</button>`).join('')}</div></div>`).join('')
      + `<p class="vsGrowthDesc">${PR.GROWTH_DESC[r.growth]}${r.pick === 'random' ? '<br>編成：両軍とも、編成できる魔物から枠いっぱいまでランダムに選ぶ（公開まで中身はわからない）' : ''}</p>`;
    $('btnVsForm').hidden = S.ready; $('btnVsUnready').hidden = !S.ready;
    $('btnVsForm').textContent = r.pick === 'random' ? '準備完了！（ランダム編成）' : '編成する';
    $('btnVsUnready').textContent = r.pick === 'random' ? '準備を取り消す' : '編成をやり直す';
    if (S.ready) $('vsRoomInfo').textContent = m.players[1 - S.seat] ? '準備完了！ 相手の準備を待っています' : '準備完了！ 相手の入室を待っています';
    tickRoomTimer();
  }
  $('vsRules').addEventListener('click', (e) => {
    const c = e.target.closest('button[data-cpu]');
    if (c && S.cpu && S.cpu.phase === 'lobby') { S.cpu.level = c.dataset.cpu; try { localStorage.setItem(CPU_KEY, S.cpu.level); } catch { /* */ } sound.play('tap'); cpuState(); return; }
    const b = e.target.closest('button[data-k]'); if (!b || S.seat !== 0) return;
    const k = b.dataset.k; const raw = b.dataset.v;
    const v = raw === 'true' ? true : raw === 'false' ? false : raw === 'random' || raw === 'free' || PR.GROWTHS.includes(raw) || raw === 'arena' ? raw : Number(raw);
    send({ t: 'rules', rules: { ...S.rules, [k]: v } }); sound.play('tap');
  });
  function tickRoomTimer() {
    const m = S.room; let t = '';
    if (m && m.expiresAt) t = `部屋の残り時間 ${mmss(Math.max(0, (m.expiresAt - now()) / 1000))}`;
    else if (m && m.rematchUntil) t = `再戦の受付 ${mmss(Math.max(0, (m.rematchUntil - now()) / 1000))}`;
    $('vsRoomTimer').textContent = t;
    if ($('vsResInfo') && S.screen === 'result' && m && m.rematchUntil) renderRematch();
  }
  setInterval(() => { if (S.screen === 'room' || S.screen === 'result') tickRoomTimer(); }, 1000);
  $('btnVsCopy').addEventListener('click', () => copy(S.code, '部屋番号をコピーしました'));
  $('btnVsLink').addEventListener('click', () => copy(inviteUrl(), 'リンクをコピーしました'));
  $('btnVsLine').addEventListener('click', async () => {
    const text = tr(`『魔王軍の世界侵略』で対戦しよう！ 部屋番号 ${S.code}`); // 英語版では英語で送る
    if (navigator.share) { try { await navigator.share({ text, url: inviteUrl() }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const w = window.open(`https://line.me/R/share?text=${encodeURIComponent(text + '\n' + inviteUrl())}`, '_blank');
    if (!w) copy(inviteUrl(), 'リンクをコピーしました');
  });
  const inviteUrl = () => `${location.origin.includes('github.io') ? location.origin + location.pathname : GAME_URL}?room=${S.code}`;
  async function copy(text, ok) {
    try { await navigator.clipboard.writeText(text); $('vsRoomInfo').textContent = ok; }
    catch { $('vsRoomInfo').textContent = text; }
  }
  $('btnVsLeave').addEventListener('click', () => { send({ t: 'leave' }); setTimeout(closeNet, 300); clearSession(); endMatch(); openMenu(); });
  $('btnVsUnready').addEventListener('click', () => { send({ t: 'unready' }); S.ready = false; if (S.rules.pick === 'random') { $('vsRoomInfo').textContent = ''; renderRoom(); } else toForm(); });
  $('btnVsForm').addEventListener('click', () => (S.rules.pick === 'random' ? randomReady() : toForm()));
  // ランダム編成（2026-12-21）：編成画面は出さず、枠いっぱいまでランダムに選んで準備完了。対戦の編成の保存は変えない
  function randomReady() {
    const keep = S.branch;
    S.branch = S.rules.growth === 'max' ? PR.randomBranch() : {};
    S.vsProfile = PR.makeVsProfile(ctx.getProfile(), S.rules.growth, S.rules, S.branch);
    S.branch = keep;
    PR.randomFormation(S.vsProfile);
    const lo = PR.buildLoadout(S.vsProfile, S.rules, myName() || (S.cpu && S.cpu.me.name));
    if (!lo) { $('vsRoomInfo').textContent = '編成できる魔物がいません'; sound.play('denied'); return; }
    send({ t: 'ready', loadout: lo }); S.ready = true; sound.play('tap');
    $('vsRoomInfo').textContent = 'ランダムに編成しました。中身は公開までのお楽しみ！';
    renderRoom();
  }

  /* ---------- 編成（対戦専用。本編の編成・セーブは変えない） ---------- */
  function buildVsProfile() {
    const saved = PR.loadVsForm(S.rules.growth);
    if (saved && saved.branch && !Object.keys(S.branch).length) S.branch = { ...saved.branch };
    const keep = S.vsProfile && S.vsProfile.vsGrowth === S.rules.growth ? { units: S.vsProfile.formation.units.slice(), bosses: S.vsProfile.formation.bosses.slice() } : saved;
    S.vsProfile = PR.makeVsProfile(ctx.getProfile(), S.rules.growth, S.rules, S.branch);
    PR.applyVsForm(S.vsProfile, keep);
  }
  function toForm() {
    S.screen = 'form';
    buildVsProfile();
    $('scForm').classList.add('vs');
    $('btnSortie').textContent = '準備完了！';
    $('formHint').textContent = '';
    app.formProfile = S.vsProfile;
    app.vsForm = { ready: formReady, back: () => toRoom(), save: () => PR.saveVsForm(S.rules.growth, S.vsProfile.formation, S.branch) };
    app.formRedraw = redrawForm;
    redrawForm();
    show('scForm');
  }
  function leaveForm() {
    if (!app.vsForm) return;
    app.vsForm = null; app.formProfile = null; app.formRedraw = null;
    $('scForm').classList.remove('vs'); $('vsBranch').hidden = true;
    $('btnSortie').textContent = '出撃！';
  }
  function redrawForm() {
    const p = S.vsProfile; app.formProfile = p;
    renderFormation(p, null, (key) => {
      const f = normalizeFormation(p);
      if (f.units.includes(key) || f.bosses.includes(key)) { removeFromFormation(p, key); sound.play('cancel'); $('formHint').textContent = ''; }
      else {
        const r = addToFormation(p, key);
        sound.play(r.ok ? 'tap' : 'denied');
        $('formHint').textContent = r.ok ? '' : r.reason === 'full' ? '枠がいっぱいです。編成の魔物をタップして外してください' : 'この魔物はまだ編成できません';
      }
      app.vsForm.save(); redrawForm();
    }, { title: `対戦の編成（${PR.GROWTH_LABEL[S.rules.growth]}）`, after: renderBranch });
  }
  // Lv.MAX：最終形態が A／B に分かれる魔物は、どちらで戦うかを選ぶ
  function renderBranch(f) {
    const box = $('vsBranch');
    const list = S.rules.growth === 'max' ? f.units.filter((k) => PR.hasBranch(k)) : [];
    box.hidden = !list.length;
    box.innerHTML = list.length ? '<span>最終形態</span>' + list.map((k) => {
      const cur = S.branch[k] || 'a';
      return `<button type="button" data-k="${k}">${esc(SKIN.names[PR.finalFormOf(k, cur)] || k)}<small>${cur.toUpperCase()} → ${cur === 'a' ? 'B' : 'A'}</small></button>`;
    }).join('') : '';
  }
  $('vsBranch').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-k]'); if (!b) return;
    const k = b.dataset.k; S.branch[k] = (S.branch[k] || 'a') === 'a' ? 'b' : 'a';
    sound.play('tap'); buildVsProfile(); app.vsForm.save(); redrawForm();
  });
  function formReady() {
    const lo = PR.buildLoadout(S.vsProfile, S.rules, myName());
    if (!lo) { $('formHint').textContent = '通常モンスターを1体以上えらんでください'; sound.play('denied'); return; }
    const bad = PR.checkLoadout(lo, S.rules);
    if (bad) { $('formHint').textContent = '編成がルールに合っていません'; sound.play('denied'); return; }
    app.vsForm.save();
    send({ t: 'ready', loadout: lo }); S.ready = true; sound.play('tap');
    toRoom();
  }

  /* ---------- 同時公開 → 読込 → 3・2・1・開戦！ ---------- */
  function makeMatch(m) {
    const rules = PR.cleanRules(m.rules);
    const stage = PR.pvpStage(m.chapter);
    const battle = createPvpBattle({ stage, config: CONFIG, seed: m.seed, frames: PR.framesFor(rules), spellOn: rules.spell, sides: m.sides });
    battle.mySide = S.side; battle.cur = S.side;
    S.match = { mid: m.mid, seed: m.seed, chapter: m.chapter, rules, sides: m.sides, names: m.names, battle, final: null, reported: false };
    S.lock = new Lockstep(battle, S.side, m.mid, send);
    return S.match;
  }
  function startReveal(m) {
    leaveForm();
    makeMatch(m);
    showReveal();
    // 5秒は編成を見せる。そのあいだに絵を読み込み、読込が終わったら知らせる
    const keys = PVP_SIDES.flatMap((s) => (m.sides[s].deck || []).map((d) => d.skin || d.key));
    const loads = keys.map((k) => new Promise((res) => { if (!SKIN.sprites[k]) { res(); return; } whenSpriteReady(k, res); setTimeout(res, 8000); }));
    Promise.all([Promise.all(loads), new Promise((r) => setTimeout(r, 5000))]).then(() => { if (S.match && S.match.mid === m.mid) send({ t: 'loaded', mid: m.mid }); });
  }
  // 軍のカード（2026-12-17）：5体までは1段、6〜8体は2段。カードの大きさは並ぶ数で決める（枠は border-image で角を保って伸ばす）
  function army(el, side) {
    const lo = S.match.sides[side]; const forms = lo.forms || [];
    const n = Math.max(1, forms.length); const rows = n > 5 ? 2 : 1; const per = Math.ceil(n / rows);
    const AW = 384; const AH = rows === 1 ? 184 : 214; const GAP = 6; // カードを並べる場所の大きさ（論理ドット）
    const cw = Math.min(96, (AW - GAP * (per - 1)) / per); const ch = rows === 1 ? Math.min(AH, cw * 1.9) : (AH - GAP) / 2;
    el.style.cssText = `--cw:${cw};--ch:${ch};--per:${per};--k:${cw / 192}`;
    el.classList.toggle('two', rows === 2);
    el.innerHTML = '';
    for (const f of forms) {
      const c = document.createElement('div'); c.className = 'vsUnit' + (f.boss ? ' boss' : '');
      const cv = document.createElement('canvas'); cv.width = 96; cv.height = 80;
      c.innerHTML = '<i class="in"></i><i class="fr"></i>';
      c.append(cv);
      c.insertAdjacentHTML('beforeend', `${f.boss ? '<em>幹部</em>' : ''}<b>${esc(SKIN.names[f.skin] || SKIN.names[f.key] || f.key)}</b><small>Lv.${f.level}</small>`);
      el.appendChild(c);
      Renderer.thumb(cv, f.skin, (UNITS[f.key] || BOSSES[f.key] || {}).size);
    }
  }
  const nameFit = (el, s) => { el.textContent = s; el.style.fontSize = `calc(var(--u) * ${Math.min(34, 250 / Math.max(3, [...s].length))})`; }; // 長い名前は小さく
  function showReveal() {
    const M = S.match; const me = S.side; const foe = other(me);
    $('vsRevTitle').textContent = `${M.names[me] || '？'}軍 VS ${M.names[foe] || '？'}軍`;
    nameFit($('vsRevMineName'), `${M.names[me] || '？'}軍`); nameFit($('vsRevFoeName'), `${M.names[foe] || '？'}軍`);
    army($('vsRevMine'), me); army($('vsRevFoe'), foe);
    const r = M.rules; const IC = 'assets/approved/ui/vs/icon_';
    const item = (ic, label, val) => `<span class="it"><img src="${IC}${ic}.png" alt=""><span>${label}</span>${val ? `<span>${val}</span>` : ''}</span>`;
    $('vsRevRule').innerHTML = [
      item('flags', M.chapter === 'arena' ? '決戦場' : `第${M.chapter}章の戦場`),
      item('hourglass', '制限時間', `${r.minutes}分`),
      item('crystal', '魔王の呪文', r.spell ? 'アリ' : 'ナシ'),
      item('crown', '育成', PR.GROWTH_LABEL[r.growth] + (r.pick === 'random' ? '・ランダム編成' : '')),
    ].join('<i class="sep"></i>');
    $('vsCount').hidden = true;
    S.screen = 'reveal';
    show(null);
    $('ovVsReveal').hidden = false;
    sound.play('join');
  }
  function countdown() {
    const el = $('vsCount'); el.hidden = false;
    const seq = ['3', '2', '1', '開戦！'];
    let i = 0;
    const next = () => {
      if (!S.match) return;
      if (i >= seq.length) { beginBattle(); return; }
      el.textContent = seq[i]; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
      sound.play(i === seq.length - 1 ? 'levelup' : 'tap');
      i++; setTimeout(next, i === seq.length ? 600 : 1000);
    };
    next();
  }
  function beginBattle() {
    const M = S.match; const b = M.battle;
    $('ovVsReveal').hidden = true;
    app.battle = b; app.stageId = 'pvp'; app.resultShown = false; app.forced = false;
    renderer.fx = []; renderer.mirror = S.side === 'human'; renderer.mySide = S.side; fxT0 = 0;
    renderer.centerOn(b, b.home(S.side).x);
    hud.build(b, b.stage);
    S.screen = 'battle';
    show('battle');
    if (b.frame === 0) S.lock.sendUpTo(DELAY);
  }

  /* ---------- 時計とタイムアップの演出（2026-12-17）：いちばん手前の透明な canvas（#fxTop）に描く ---------- */
  // 時計は対戦中ずっと画面上の真ん中。時間切れで試合が終わったら、決戦場では火山が噴火して「タイムアップ！」（約2.65秒）→ 結果。
  // 勝敗は試合の計算（とサーバーの確定）のまま。演出は見た目だけで、2台で時刻を合わせない
  const TOP = $('fxTop'); const tctx = TOP.getContext('2d'); const FIELD = $('field');
  const plate = new Image(); plate.src = 'assets/approved/ui/duel_timer.png';
  let fxT0 = 0; let topDirty = false;
  const fxLeft = () => (fxT0 ? Math.max(0, window.VolcanoTimeout.duration - (performance.now() - fxT0) / 1000) : 0);
  function startTimeUp() {
    const M = S.match; if (fxT0 || !M || S.screen !== 'battle' || !M.battle.stage.arena) return; // 火山があるのは決戦場の背景だけ
    fxT0 = performance.now(); sound.play('timeup'); // 支給の効果音（2026-12-17）
  }
  function drawTop() {
    requestAnimationFrame(drawTop);
    if (TOP.width !== FIELD.width || TOP.height !== FIELD.height) { TOP.width = FIELD.width; TOP.height = FIELD.height; }
    const M = S.match; const b = M && M.battle;
    const on = !!(b && S.screen === 'battle' && app.battle === b);
    if (!on && !topDirty) return;
    tctx.setTransform(1, 0, 0, 1, 0, 0); tctx.clearRect(0, 0, TOP.width, TOP.height); topDirty = false;
    if (!on) return;
    topDirty = true;
    if (!b.result) { // 残り時間（小数つき）。区間の途中の分も足して、なめらかに
      const a = S.lock ? Math.min(1, S.lock.acc) : 0;
      if (plate.complete && plate.naturalWidth) window.DuelTimer.draw(tctx, plate, (b.limitFrames - b.frame - a) / 30);
      return;
    }
    if (!fxT0) return;
    const t = (performance.now() - fxT0) / 1000;
    if (t >= window.VolcanoTimeout.duration) return;
    if (t < 0.46 && plate.complete && plate.naturalWidth) window.DuelTimer.draw(tctx, plate, 0); // 00:00 を少しだけ
    renderer.centerOn(b, b.stage.length / 2); // 火山が見える真ん中の画角へ
    const g = renderer.lastBg; if (!g) return;
    let x = (g.x + g.w * 0.5) * renderer.scale; const y = (g.y + g.h * 0.177) * renderer.scale; // 火口：背景の左から50%・上から17.7%
    if (renderer.mirror) x = TOP.width - x; // ゲストは画面が左右反転
    window.VolcanoTimeout.draw(tctx, t, x, y);
  }
  requestAnimationFrame(drawTop);

  /* ---------- 戦闘中 ---------- */
  function advance(dt) {
    const L = S.lock; if (!L || !S.match || S.match.final) return;
    L.advance(dt);
    updateWait();
    const b = S.match.battle;
    if (b.result && b.endReason === 'time') startTimeUp();
    if (b.result && !S.match.reported) { S.match.reported = true; send({ t: 'result', mid: S.match.mid, winner: b.winner, reason: b.endReason, frame: b.frame }); }
  }
  function updateWait() {
    const el = $('vsWait'); let t = '';
    if (S.screen === 'battle' || S.screen === 'reveal') {
      if (S.myStatus === 'reconnecting') t = '通信が切れました。再接続しています…';
      else if (S.myStatus === 'lost') t = '通信が切れました。電波のよい所で、ページを読み直してください';
      else if (S.peerDown) t = `相手の通信が切れました。再接続を待っています（残り${Math.max(0, Math.ceil((S.peerDown - Date.now()) / 1000))}秒）`;
      else if (S.lock && S.lock.stall > 0.4 && S.screen === 'battle') t = '通信待ち…';
    }
    el.hidden = !t; if (el.textContent !== t) el.textContent = t;
  }
  setInterval(updateWait, 500);
  function command(cmd) { if (S.lock) S.lock.local(cmd); }

  /* ---------- 再接続・読み直し ---------- */
  function resume(m) {
    const T = m.turns || [[], []];
    if (S.match && S.match.mid === m.mid && S.lock) { // 通信が一度切れて、戻ってきた
      const foe = other(S.side); const fs = 1 - S.seat;
      T[fs].forEach((c, n) => S.lock.receive(foe, n, c));
      S.lock.resend(T[S.seat].length);
      if (m.final) onFinal(m.final);
      return;
    }
    // ページを読み直した：試合を作り直し、これまでの操作で同じ所まで進める
    makeMatch(m);
    const L = S.lock; const foe = other(S.side);
    T[1 - S.seat].forEach((c, n) => L.receive(foe, n, c));
    T[S.seat].forEach((c, n) => { L.inputs[S.side][n] = c; });
    L.sent = T[S.seat].length;
    if (m.phase === 'reveal') { showReveal(); setTimeout(() => send({ t: 'loaded', mid: m.mid }), 1500); return; }
    if (L.sent === 0) L.sendUpTo(DELAY);
    L.fastForward();
    beginBattle();
    if (m.final) onFinal(m.final);
  }

  /* ---------- 結果 ---------- */
  const REASON = {
    destroy: (w) => (w ? '祠を破壊した！' : '祠が破壊された…'),
    time: () => '時間切れ（祠の残りHPの割合で判定）',
    disconnect: (w) => (w ? '相手の通信が30秒以上切れたため' : '通信が30秒以上切れたため'),
    leave: (w) => (w ? '相手が退室したため' : '退室したため'),
    desync: () => '2台の計算がずれたため、この試合は無効になりました',
    abandoned: () => '両者の通信が切れたため、この試合は無効になりました',
  };
  function onFinal(f) {
    const M = S.match; if (!M || M.final || f.mid !== M.mid) return;
    M.final = f;
    const b = M.battle;
    if (!b.result) b.forceEnd(f.winner, f.reason);
    app.resultShown = true;
    S.peerDown = 0; updateWait();
    if (f.reason === 'time' && !f.void) startTimeUp(); // 相手のほうが先に時間切れを知らせてきたとき
    setTimeout(showResult, S.screen === 'battle' ? (fxT0 ? fxLeft() * 1000 + 150 : 1000) : 0); // 演出のあいだは結果を出さない
  }
  function showResult() {
    const M = S.match; if (!M) return;
    const f = M.final; const b = M.battle; const me = S.side; const foe = other(me);
    const win = !f.void && f.winner === me; const lose = !f.void && f.winner === foe;
    $('vsResTitle').textContent = f.void ? '無効試合' : win ? '勝利！' : lose ? '敗北…' : '引き分け';
    $('vsResTitle').className = f.void ? 'void' : win ? 'win' : lose ? 'lose' : 'draw';
    const rf = REASON[f.reason] || (() => '');
    $('vsResReason').textContent = (f.reason === 'destroy' && !f.winner) ? '両軍の祠が同時に壊れた' : rf(win);
    const sec = b.frame / 30;
    const row = (label, fn) => `<tr><th>${label}</th><td>${fn(me)}</td><td>${fn(foe)}</td></tr>`;
    const hp = (s) => { const h = b.home(s); return `${Math.max(0, Math.ceil(h.hp))}/${h.maxHp}<small>（${Math.max(0, Math.floor(h.hp / h.maxHp * 1000) / 10)}%）</small>`; };
    const st = (s, k) => b.withSide(s, () => b.stats[k]);
    $('vsResTable').innerHTML = `<tr><th>対戦時間 ${mmss(sec)}</th><td class="me">${esc(M.names[me] || '？')}軍<small>（あなた）</small></td><td>${esc(M.names[foe] || '？')}軍</td></tr>`
      + row('祠の残りHP', hp) + row('召喚した魔物', (s) => `${st(s, 'summoned')}体`) + row('倒した魔物', (s) => `${st(s, 'kills')}体`);
    S.screen = 'result';
    show('scVsResult');
    if (win) sound.playJingle('assets/bgm/jingle_win.mp3'); else if (lose) sound.playBgm('assets/bgm/bgm_lose.mp3');
    $('btnVsRematch').disabled = false;
    renderRematch();
  }
  function renderRematch() {
    const m = S.room; if (!m || S.screen !== 'result') return;
    const me = m.players[S.seat]; const foe = m.players[1 - S.seat];
    let t = '';
    if (!foe) { t = '相手が退室しました'; $('btnVsRematch').disabled = true; }
    else if (me && me.rematch) t = foe.rematch ? '' : '相手の返事を待っています…';
    else if (foe.rematch) t = '相手がもう一度対戦したがっています！';
    if (m.rematchUntil) t += `${t ? '　' : ''}（受付 ${mmss(Math.max(0, (m.rematchUntil - now()) / 1000))}）`;
    $('vsResInfo').textContent = t;
    if (me && me.rematch) $('btnVsRematch').disabled = true;
  }
  $('btnVsRematch').addEventListener('click', () => { send({ t: 'rematch' }); $('btnVsRematch').disabled = true; sound.play('tap'); });
  $('btnVsResLeave').addEventListener('click', () => { send({ t: 'leave' }); setTimeout(closeNet, 300); clearSession(); endMatch(); openMenu(); });
  function endMatch() {
    S.match = null; S.lock = null; S.peerDown = 0; fxT0 = 0;
    if (app.battle && app.battle.pvp) app.battle = null;
    renderer.mirror = false;
    $('ovVsReveal').hidden = true; $('vsWait').hidden = true;
  }

  /* ---------- 起動時：招待リンク（?room=）・読み直し前の部屋 ---------- */
  function boot() {
    let code = '';
    try { code = (new URLSearchParams(location.search).get('room') || '').replace(/\D/g, '').slice(0, 6); } catch { /* */ }
    const ses = loadSession();
    if (ses && ses.code && Date.now() - ses.at < 15 * 60 * 1000) { S.code = ses.code; S.net = new PvpNet({ code: ses.code, token: ses.token, name: ses.name, v: PR.PVP_VERSION, onMsg, onStatus }); S.screen = 'menu'; openMenu('部屋に戻っています…'); return; }
    if (code.length === 6) openMenu('', code);
  }

  return {
    openMenu, boot, advance, command,
    get active() { return !!(S.match && app.battle && app.battle.pvp); },
    alpha() { return S.lock ? Math.min(1, S.lock.acc) : 1; },
    _S: S, _reveal: () => showReveal(), // テスト用
  };
}
