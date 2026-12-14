/* 対戦モードの通信（2026-12-14）。中継サーバー（Cloudflare Workers + Durable Objects・server/）とつなぐ。
 * - 部屋を作る：POST /api/room → { code, token }
 * - 部屋に入る：WebSocket /api/room/:code/ws?token=&name=&v=
 * - 切れたら同じ token で自動的につなぎ直す（サーバーは30秒待つ）。
 * - 部屋番号と token は、ページを読み直しても戻れるよう sessionStorage に置く（パスワード等の秘密情報は扱わない）。 */
export const PVP_SERVER = (() => {
  try { const q = new URLSearchParams(location.search).get('pvpServer'); if (q && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(q)) return q; } catch { /* */ }
  return 'https://maougun-pvp.vimclip05take.workers.dev';
})();
const SESSION_KEY = 'maougunInvasion.pvpSession';

export async function createRoom(name, v) {
  const r = await fetch(PVP_SERVER + '/api/room', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, v }) });
  if (!r.ok) throw new Error('create');
  return r.json();
}

export function saveSession(s) { try { sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...s, at: Date.now() })); } catch { /* */ } }
export function loadSession() { try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; } }
export function clearSession() { try { sessionStorage.removeItem(SESSION_KEY); } catch { /* */ } }

export class PvpNet {
  // onMsg(msg) / onStatus('open'|'reconnecting'|'lost')
  constructor({ code, token, name, v, onMsg, onStatus }) {
    Object.assign(this, { code, token, name, v, onMsg, onStatus });
    this.ws = null; this.closed = false; this.fatal = false; this.retryUntil = 0; this.queue = [];
    this.open();
  }
  url() {
    const q = new URLSearchParams({ v: String(this.v || 0), name: this.name || '' });
    if (this.token) q.set('token', this.token);
    return `${PVP_SERVER.replace(/^http/, 'ws')}/api/room/${this.code}/ws?${q}`;
  }
  open() {
    let ws;
    try { ws = new WebSocket(this.url()); } catch { this.lost(); return; }
    this.ws = ws;
    ws.onopen = () => { this.retryUntil = 0; this.onStatus && this.onStatus('open'); for (const m of this.queue.splice(0)) this.send(m); this.pinger = setInterval(() => this.send({ t: 'ping' }), 10000); };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === 'welcome') this.token = m.token;
      if (m.t === 'error' || m.t === 'closed') this.fatal = true;
      this.onMsg && this.onMsg(m);
    };
    ws.onclose = () => {
      clearInterval(this.pinger);
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.closed || this.fatal) return;
      if (!this.retryUntil) this.retryUntil = Date.now() + 32000; // サーバーは30秒待つ
      if (Date.now() > this.retryUntil) { this.lost(); return; }
      this.onStatus && this.onStatus('reconnecting');
      setTimeout(() => { if (!this.closed) this.open(); }, 1200);
    };
  }
  lost() { this.onStatus && this.onStatus('lost'); }
  send(m) {
    if (this.ws && this.ws.readyState === 1) { try { this.ws.send(JSON.stringify(m)); return true; } catch { /* */ } }
    if (m.t !== 'ping' && m.t !== 'turn' && m.t !== 'hash') this.queue.push(m); // 操作は再接続のときにまとめて送り直す
    return false;
  }
  close() { this.closed = true; clearInterval(this.pinger); if (this.ws) try { this.ws.close(1000); } catch { /* */ } this.ws = null; }
}
