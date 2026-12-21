/* 魔王軍の世界侵略 対戦モードの中継サーバー（2026-12-14）
 *
 * 入口（Worker）
 *   POST /api/room                 部屋を作る → { code, token }（6桁・先頭ゼロあり・使用中なら引き直し）
 *   GET  /api/room/:code           部屋の様子（入れるか） → { ok } | { error: 'nf'|'expired'|'full' }
 *   GET  /api/room/:code/ws?token=&name=&v=   WebSocket で部屋に入る（token が無ければ新しい参加者）
 *
 * 部屋（Durable Object・1部屋に1つ）
 *   定員はホスト込み2名。作成から初戦の開始までの有効時間は10分。再戦の待ち時間は結果から10分。
 *   ホスト＝席0＝陣営 'demon'（右の祠）、ゲスト＝席1＝陣営 'human'（左の祠。ゲストの画面では左右反転）。
 *   準備完了までは相手の編成を伏せる。両者そろったら同時に公開（reveal）→ 読込完了（loaded）を待って開始（go）。
 *   戦闘はロックステップ：各自が「何コマ目に何をしたか」を区間（turn）ごとに送り、ここは相手へ中継して記録するだけ。
 *   位置やHPは送らない。区間のハッシュを照合して、計算がずれたら無効試合。
 *   切断したら、サーバーの時計で30秒待つ。戻れなければ切断した側の負け（両方戻らなければ無効試合）。
 */

const ROOM_TTL = 10 * 60 * 1000;      // 作成から初戦開始まで
const REMATCH_TTL = 10 * 60 * 1000;   // 結果から再戦まで
const RECONNECT = 30 * 1000;          // 切断してから戻るまで
const SIDES = ['demon', 'human'];

const json = (obj, status = 200, origin = '*') => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...cors(origin) } });
const cors = (origin) => ({ 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' });
const randInt = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
const randToken = () => { const a = new Uint8Array(18); crypto.getRandomValues(a); return [...a].map((b) => b.toString(16).padStart(2, '0')).join(''); };

function allowedOrigin(req, env) {
  const o = req.headers.get('origin');
  if (!o) return '*'; // ブラウザ以外（テスト用の道具）
  const list = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (list.includes(o) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)) return o;
  return null;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = allowedOrigin(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin || 'null') });
    if (!origin) return json({ error: 'origin' }, 403, 'null');
    if (url.pathname === '/api/health') return json({ ok: true }, 200, origin);
    const room = (code) => env.ROOMS.get(env.ROOMS.idFromName(code));

    if (url.pathname === '/api/room' && req.method === 'POST') {
      let body = {}; try { body = await req.json(); } catch { /* 空 */ }
      for (let i = 0; i < 10; i++) {
        const code = String(randInt(1000000)).padStart(6, '0');
        const r = await room(code).fetch('https://room/create', { method: 'POST', body: JSON.stringify({ code, name: body.name, v: body.v }) });
        if (r.status === 200) return json({ code, ...(await r.json()) }, 200, origin);
      }
      return json({ error: 'busy' }, 503, origin);
    }
    let m = url.pathname.match(/^\/api\/room\/(\d{6})$/);
    if (m && req.method === 'GET') {
      const r = await room(m[1]).fetch('https://room/info');
      return json(await r.json(), 200, origin);
    }
    m = url.pathname.match(/^\/api\/room\/(\d{6})\/ws$/);
    if (m) {
      if (req.headers.get('upgrade') !== 'websocket') return json({ error: 'upgrade' }, 426, origin);
      return room(m[1]).fetch(new Request('https://room/ws' + url.search, req));
    }
    return json({ error: 'nf' }, 404, origin);
  },
};

// ルールを正しい範囲に直す（ゲーム側 js/data/pvpRules.js の cleanRules と同じ）
function cleanRules(r = {}) {
  const n = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
  return {
    units: n(r.units, 1, 6, 6), bosses: n(r.bosses, 0, 2, 2), spell: r.spell !== false,
    minutes: [3, 5, 7].includes(r.minutes) ? r.minutes : 5,
    chapter: r.chapter === 'arena' || r.chapter === 'random' || (Number.isInteger(r.chapter) && r.chapter >= 1 && r.chapter <= 10) ? r.chapter : 'arena',
    growth: ['current', 'max', 'lv1'].includes(r.growth) ? r.growth : 'current',
    pick: r.pick === 'random' ? 'random' : 'free', // 2026-12-21：編成（自分で選ぶ／ランダム）
  };
}

export class Room {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env;
    this.meta = null;      // { code, v, createdAt, expiresAt, phase, rules, players:[…], rematchUntil, matchNo }
    this.socks = [null, null];
    this.match = null;     // { mid, seed, chapter, reveal, loaded:[], turns:[[],[]], hashes:{}, down:[0,0], final }
    this.loaded = ctx.blockConcurrencyWhile(async () => { this.meta = (await ctx.storage.get('meta')) || null; });
  }
  now() { return Date.now(); }
  async persist() { if (this.meta) await this.ctx.storage.put('meta', this.meta); }
  alive() { const m = this.meta; return !!(m && m.phase !== 'closed' && !(m.expiresAt && this.now() > m.expiresAt && !m.matchNo)); }

  async fetch(req) {
    await this.loaded;
    const url = new URL(req.url);
    if (url.pathname === '/create') {
      if (this.alive()) return new Response('busy', { status: 409 });
      const body = await req.json();
      const token = randToken();
      this.meta = {
        code: body.code, v: body.v || 0, createdAt: this.now(), expiresAt: this.now() + ROOM_TTL, phase: 'lobby',
        rules: cleanRules({}), matchNo: 0, rematchUntil: 0,
        players: [{ token, name: String(body.name || '').slice(0, 12), ready: false, loadout: null, rematch: false }, null],
      };
      this.match = null; this.socks = [null, null];
      await this.ctx.storage.deleteAll(); await this.persist();
      await this.ctx.storage.setAlarm(this.meta.expiresAt + 1000);
      return Response.json({ token, expiresAt: this.meta.expiresAt });
    }
    if (url.pathname === '/info') return Response.json(this.joinCheck(null, Number(url.searchParams.get('v')) || 0));
    if (url.pathname === '/ws') return this.connect(url);
    return new Response('nf', { status: 404 });
  }

  // 入れるか。token があれば同じ参加者の復帰
  joinCheck(token, v) {
    const m = this.meta;
    if (!m || m.phase === 'closed') return { error: 'nf' };
    const seat = token ? m.players.findIndex((p) => p && p.token === token) : -1;
    if (seat >= 0) return { ok: true, seat };
    if (m.expiresAt && this.now() > m.expiresAt && !m.matchNo) return { error: 'expired' };
    if (m.players[1]) return { error: 'full' };
    if (v && m.v && v !== m.v) return { error: 'version' };
    return { ok: true, seat: 1, fresh: true };
  }

  connect(url) {
    const v = Number(url.searchParams.get('v')) || 0;
    const chk = this.joinCheck(url.searchParams.get('token'), v);
    const pair = new WebSocketPair(); const [client, server] = Object.values(pair);
    server.accept();
    if (!chk.ok) { server.send(JSON.stringify({ t: 'error', code: chk.error })); server.close(1000, chk.error); return new Response(null, { status: 101, webSocket: client }); }
    const m = this.meta; let seat = chk.seat;
    if (!this.match && ['reveal', 'battle', 'result'].includes(m.phase)) { m.phase = 'lobby'; for (const q of m.players) if (q) { q.ready = false; q.loadout = null; q.rematch = false; } } // 試合の記録が消えていたら（サーバーの再起動）部屋に戻す
    m.idleSince = 0;
    if (chk.fresh) m.players[1] = { token: randToken(), name: String(url.searchParams.get('name') || '').slice(0, 12), ready: false, loadout: null, rematch: false };
    const p = m.players[seat];
    if (url.searchParams.get('name') && !chk.fresh) p.name = String(url.searchParams.get('name')).slice(0, 12);
    const old = this.socks[seat]; this.socks[seat] = server;
    if (old) { try { old.close(4000, 'replaced'); } catch { /* */ } }
    server.addEventListener('message', (ev) => { this.onMessage(seat, server, ev.data).catch(() => {}); });
    const gone = () => { if (this.socks[seat] === server) { this.socks[seat] = null; this.onDown(seat); } };
    server.addEventListener('close', gone); server.addEventListener('error', gone);
    this.send(seat, { t: 'welcome', seat, side: SIDES[seat], token: p.token, code: m.code, v: m.v, now: this.now() });
    // 戦闘中（または公開のあと）に戻ってきた：試合の中身と、これまでの操作をまとめて渡す
    const mt = this.match;
    if (mt && (m.phase === 'reveal' || m.phase === 'battle' || (m.phase === 'result' && mt.final))) {
      if (mt.down[seat]) { mt.down[seat] = 0; this.broadcast({ t: 'peerUp', seat }); }
      this.send(seat, { t: 'resume', ...mt.reveal, phase: m.phase, turns: mt.turns, final: mt.final || null });
    }
    this.persist();
    this.sendState();
    return new Response(null, { status: 101, webSocket: client });
  }

  send(seat, msg) { const s = this.socks[seat]; if (s) { try { s.send(JSON.stringify(msg)); } catch { /* 切れている */ } } }
  broadcast(msg, except = -1) { for (const i of [0, 1]) if (i !== except) this.send(i, msg); }
  sendState() {
    const m = this.meta; if (!m) return;
    const players = m.players.map((p, i) => p && { name: p.name, ready: !!p.ready, rematch: !!p.rematch, connected: !!this.socks[i] });
    this.broadcast({ t: 'state', phase: m.phase, rules: m.rules, players, expiresAt: m.matchNo ? 0 : m.expiresAt, rematchUntil: m.phase === 'result' ? m.rematchUntil : 0, now: this.now(), mid: this.match ? this.match.mid : null });
  }

  async onMessage(seat, sock, data) {
    if (this.socks[seat] !== sock) return;
    let msg; try { msg = JSON.parse(data); } catch { return; }
    if (typeof data === 'string' && data.length > 200000) return;
    const m = this.meta; const p = m && m.players[seat]; if (!p) return;
    const mt = this.match;
    switch (msg.t) {
      case 'ping': this.send(seat, { t: 'pong', id: msg.id, now: this.now() }); return;
      case 'name': p.name = String(msg.name || '').slice(0, 12); break;
      case 'rules':
        if (seat !== 0 || m.phase !== 'lobby') return;
        m.rules = cleanRules(msg.rules || {});
        for (const q of m.players) if (q) { q.ready = false; q.loadout = null; } // 条件が変わったら両者の準備を解除
        this.broadcast({ t: 'rulesChanged' });
        break;
      case 'ready':
        if (m.phase !== 'lobby' || !msg.loadout) return;
        p.ready = true; p.loadout = msg.loadout;
        if (m.players[0] && m.players[1] && m.players[0].ready && m.players[1].ready) { await this.startMatch(); return; }
        break;
      case 'unready': if (m.phase === 'lobby') { p.ready = false; p.loadout = null; } break;
      case 'loaded':
        if (!mt || msg.mid !== mt.mid || m.phase !== 'reveal') return;
        mt.loaded[seat] = true;
        if (mt.loaded[0] && mt.loaded[1]) { m.phase = 'battle'; this.broadcast({ t: 'go', mid: mt.mid }); }
        break;
      case 'turn': {
        if (!mt || msg.mid !== mt.mid || m.phase !== 'battle' || mt.final) return; // 古い試合・終わった試合の入力は捨てる
        const log = mt.turns[seat];
        if (msg.n !== log.length) return; // 重複・飛び番は捨てる（送る側は順番どおりに送る）
        const c = Array.isArray(msg.c) ? msg.c.slice(0, 8) : [];
        log.push(c);
        this.send(1 - seat, { t: 'turn', mid: mt.mid, s: SIDES[seat], n: msg.n, c });
        return;
      }
      case 'hash': {
        if (!mt || msg.mid !== mt.mid || mt.final) return;
        const h = mt.hashes[msg.n] || (mt.hashes[msg.n] = [null, null]);
        h[seat] = String(msg.h);
        if (h[0] && h[1]) { if (h[0] !== h[1]) { await this.finish({ winner: null, reason: 'desync', void: true }); return; } delete mt.hashes[msg.n]; }
        return;
      }
      case 'result':
        if (!mt || msg.mid !== mt.mid || mt.final) return;
        await this.finish({ winner: SIDES.includes(msg.winner) ? msg.winner : null, reason: String(msg.reason || ''), frame: msg.frame | 0 });
        return;
      case 'rematch':
        if (m.phase !== 'result') return;
        p.rematch = true;
        if (m.players[0] && m.players[1] && m.players[0].rematch && m.players[1].rematch) {
          m.phase = 'lobby'; this.match = null;
          for (const q of m.players) { q.ready = false; q.loadout = null; q.rematch = false; }
        }
        break;
      case 'leave': await this.leave(seat); return;
      default: return;
    }
    await this.persist();
    this.sendState();
  }

  async startMatch() {
    const m = this.meta;
    const chapter = m.rules.chapter === 'random' ? 1 + randInt(10) : m.rules.chapter; // ランダムは試合ごとに一度だけ選び、両者に同じ章
    const mid = randToken().slice(0, 12);
    m.matchNo++; m.phase = 'reveal'; m.expiresAt = 0;
    const reveal = { mid, seed: 1 + randInt(2147483646), chapter, rules: m.rules, sides: { demon: m.players[0].loadout, human: m.players[1].loadout }, names: { demon: m.players[0].name, human: m.players[1].name } };
    this.match = { mid, reveal, loaded: [false, false], turns: [[], []], hashes: {}, down: [0, 0], final: null };
    for (const q of m.players) q.rematch = false;
    await this.persist();
    this.broadcast({ t: 'reveal', ...reveal });
    this.sendState();
  }

  async finish(fin) {
    const m = this.meta; const mt = this.match; if (!mt || mt.final) return;
    mt.final = { mid: mt.mid, ...fin };
    m.phase = 'result'; m.rematchUntil = this.now() + REMATCH_TTL;
    for (const q of m.players) if (q) q.rematch = false;
    this.broadcast({ t: 'final', ...mt.final });
    await this.persist();
    await this.ctx.storage.setAlarm(m.rematchUntil + 1000);
    this.sendState();
  }

  async onDown(seat) {
    const m = this.meta; const mt = this.match; if (!m) return;
    if (mt && !mt.final && (m.phase === 'battle' || m.phase === 'reveal')) {
      mt.down[seat] = this.now() + RECONNECT;
      this.broadcast({ t: 'peerDown', seat, deadline: mt.down[seat], now: this.now() });
      await this.ctx.storage.setAlarm(mt.down[seat] + 200);
    } else if (!this.socks[0] && !this.socks[1] && m.phase !== 'closed') { // 2人ともいない部屋は10分で閉じる
      m.idleSince = this.now(); await this.persist();
      await this.ctx.storage.setAlarm(m.idleSince + ROOM_TTL + 1000);
    }
    this.sendState();
  }

  async leave(seat) {
    const m = this.meta; const mt = this.match;
    if (mt && !mt.final && (m.phase === 'battle' || m.phase === 'reveal')) await this.finish({ winner: SIDES[1 - seat], reason: 'leave' });
    const s = this.socks[seat]; this.socks[seat] = null;
    if (seat === 0) { // ホストが抜けたら部屋を閉じる
      this.broadcast({ t: 'closed', reason: 'hostLeft' });
      m.phase = 'closed'; await this.persist();
      for (const x of this.socks) if (x) try { x.close(1000, 'closed'); } catch { /* */ }
      this.socks = [null, null];
    } else {
      m.players[1] = null;
      if (m.phase === 'result') m.phase = 'lobby';
      if (m.players[0]) { m.players[0].ready = false; m.players[0].loadout = null; }
      this.match = m.phase === 'lobby' ? null : this.match;
      this.broadcast({ t: 'peerLeft' });
      await this.persist(); this.sendState();
    }
    if (s) try { s.close(1000, 'left'); } catch { /* */ }
  }

  async alarm() {
    await this.loaded;
    const m = this.meta; if (!m || m.phase === 'closed') return;
    const now = this.now(); const mt = this.match;
    if (mt && !mt.final && (m.phase === 'battle' || m.phase === 'reveal')) {
      const out = [0, 1].map((i) => mt.down[i] && now >= mt.down[i] && !this.socks[i]);
      if (out[0] && out[1]) await this.finish({ winner: null, reason: 'abandoned', void: true });
      else if (out[0] || out[1]) await this.finish({ winner: out[0] ? 'human' : 'demon', reason: 'disconnect' });
      else { const next = Math.min(...mt.down.filter((d) => d > now)); if (Number.isFinite(next)) await this.ctx.storage.setAlarm(next + 200); }
      return;
    }
    const idle = m.idleSince && !this.socks[0] && !this.socks[1] && now >= m.idleSince + ROOM_TTL;
    const expired = idle || (m.phase === 'lobby' && !m.matchNo && m.expiresAt && now > m.expiresAt) || (m.phase === 'result' && m.rematchUntil && now > m.rematchUntil);
    if (expired) {
      this.broadcast({ t: 'closed', reason: 'expired' });
      m.phase = 'closed'; await this.persist();
      for (const x of this.socks) if (x) try { x.close(1000, 'expired'); } catch { /* */ }
      this.socks = [null, null];
    } else if (m.phase === 'lobby' && !m.matchNo && m.expiresAt) await this.ctx.storage.setAlarm(m.expiresAt + 1000);
    else if (m.phase === 'result' && m.rematchUntil) await this.ctx.storage.setAlarm(m.rematchUntil + 1000);
  }
}
