// 中継サーバーの動作確認：先に `npx wrangler dev --port 8787` を起動してから `node --test test/relay.test.mjs`
// （BASE を変えると公開中のサーバーでも確かめられる）
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://localhost:8787';
const WS = BASE.replace(/^http/, 'ws');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function create(name = 'ホスト', v = 1) {
  const r = await fetch(BASE + '/api/room', { method: 'POST', body: JSON.stringify({ name, v }) });
  return r.json();
}
function open(code, q = {}) {
  const ws = new WebSocket(`${WS}/api/room/${code}/ws?${new URLSearchParams({ v: '1', ...q })}`);
  const box = { ws, msgs: [], waiters: [] };
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data); box.msgs.push(m);
    for (const w of box.waiters.slice()) if (w.f(m)) { box.waiters.splice(box.waiters.indexOf(w), 1); w.res(m); }
  });
  box.closed = new Promise((r) => ws.addEventListener('close', r));
  box.send = (m) => ws.send(JSON.stringify(m));
  box.wait = (f, ms = 5000) => {
    const hit = box.msgs.find(f); if (hit) { box.msgs.splice(box.msgs.indexOf(hit), 1); return Promise.resolve(hit); }
    return new Promise((res, rej) => { const w = { f: (m) => { if (f(m)) { box.msgs.splice(box.msgs.indexOf(m), 1); return true; } return false; }, res }; box.waiters.push(w); setTimeout(() => rej(new Error('timeout')), ms); });
  };
  box.waitT = (t, ms) => box.wait((m) => m.t === t, ms);
  return box;
}
const LO = (name) => ({ name, deck: [{ key: 'mass', cost: 50 }], mana: { start: 400, max: 1000, regen: 28 } });

async function startMatch() {
  const { code, token } = await create();
  assert.match(code, /^\d{6}$/);
  const A = open(code, { token }); const wa = await A.waitT('welcome'); assert.equal(wa.side, 'demon');
  const B = open(code, { name: 'ゲスト' }); const wb = await B.waitT('welcome'); assert.equal(wb.side, 'human');
  A.send({ t: 'rules', rules: { units: 3, bosses: 0, minutes: 3, chapter: 4, growth: 'max', spell: false } });
  await A.waitT('rulesChanged');
  A.send({ t: 'ready', loadout: LO('ホスト') });
  const st = await B.wait((m) => m.t === 'state' && m.players[0] && m.players[0].ready);
  assert.equal(st.rules.units, 3); assert.equal(st.rules.spell, false);
  assert.ok(!B.msgs.some((m) => m.t === 'reveal')); // 片方だけ完了では編成を見せない
  B.send({ t: 'ready', loadout: LO('ゲスト') });
  const ra = await A.waitT('reveal'); const rb = await B.waitT('reveal');
  assert.equal(ra.mid, rb.mid); assert.equal(ra.seed, rb.seed); assert.equal(ra.chapter, 4);
  assert.equal(ra.sides.human.name, 'ゲスト');
  A.send({ t: 'loaded', mid: ra.mid });
  await sleep(100); assert.ok(!A.msgs.some((m) => m.t === 'go'));
  B.send({ t: 'loaded', mid: ra.mid });
  await A.waitT('go'); await B.waitT('go');
  return { code, token, A, B, mid: ra.mid, guestToken: wb.token };
}

test('部屋：作成 → 入室 → ルール → 準備 → 同時公開 → 開始 → 操作の中継 → 結果 → 再戦', async () => {
  const { A, B, mid } = await startMatch();
  A.send({ t: 'turn', mid, n: 0, c: [] });
  A.send({ t: 'turn', mid, n: 1, c: [{ f: 4, k: 's', a: 'mass' }] });
  A.send({ t: 'turn', mid, n: 1, c: [{ f: 4, k: 's', a: 'mass' }] }); // 重複は捨てる
  A.send({ t: 'turn', mid: 'old', n: 2, c: [] }); // 古い試合の入力は捨てる
  const t0 = await B.waitT('turn'); const t1 = await B.waitT('turn');
  assert.equal(t0.n, 0); assert.equal(t1.n, 1); assert.equal(t1.s, 'demon'); assert.equal(t1.c[0].a, 'mass');
  await sleep(150); assert.ok(!B.msgs.some((m) => m.t === 'turn'));
  A.send({ t: 'hash', mid, n: 10, h: 'abc' }); B.send({ t: 'hash', mid, n: 10, h: 'abc' });
  A.send({ t: 'result', mid, winner: 'human', reason: 'time', frame: 5400 });
  const fa = await A.waitT('final'); const fb = await B.waitT('final');
  assert.equal(fa.winner, 'human'); assert.equal(fb.reason, 'time');
  B.send({ t: 'result', mid, winner: 'demon', reason: 'time' }); // 2回目は無視（結果は一度だけ）
  await sleep(150); assert.ok(!A.msgs.some((m) => m.t === 'final'));
  A.send({ t: 'turn', mid, n: 2, c: [] }); // 終わった試合への遅れた入力は捨てる
  A.msgs.length = 0; B.msgs.length = 0;
  A.send({ t: 'rematch' });
  await B.wait((m) => m.t === 'state' && m.players[0].rematch);
  B.send({ t: 'rematch' });
  const lobby = await A.wait((m) => m.t === 'state' && m.phase === 'lobby');
  assert.equal(lobby.rules.units, 3); // 同じ部屋・同じ条件で編成から
  A.send({ t: 'ready', loadout: LO('ホスト') }); B.send({ t: 'ready', loadout: LO('ゲスト') });
  const r2 = await A.waitT('reveal'); assert.notEqual(r2.mid, mid); // 新しい試合ID
  A.ws.close(); B.ws.close();
});

test('部屋：計算のずれ（ハッシュ不一致）は無効試合', async () => {
  const { A, B, mid } = await startMatch();
  A.send({ t: 'hash', mid, n: 30, h: 'aaa' }); B.send({ t: 'hash', mid, n: 30, h: 'bbb' });
  const f = await A.waitT('final'); assert.equal(f.reason, 'desync'); assert.equal(f.void, true);
  A.ws.close(); B.ws.close();
});

test('部屋：満員・番号違い・ゲームの版違い', async () => {
  const { code, token } = await create();
  const A = open(code, { token }); await A.waitT('welcome');
  const B = open(code, { name: 'b' }); await B.waitT('welcome');
  const C = open(code, { name: 'c' }); const e = await C.waitT('error'); assert.equal(e.code, 'full');
  const r = await (await fetch(`${BASE}/api/room/000001`)).json(); // まず使われていない番号
  assert.ok(['nf'].includes(r.error) || r.ok);
  const { code: c2, token: t2 } = await create('h', 2);
  const H = open(c2, { token: t2, v: '2' }); await H.waitT('welcome');
  const G = open(c2, { name: 'g', v: '1' }); const e2 = await G.waitT('error'); assert.equal(e2.code, 'version');
  A.ws.close(); B.ws.close(); H.ws.close();
});

test('部屋：切断しても30秒以内なら同じ参加者が戻れる（それまでの操作を受け取る）', async () => {
  const { code, A, B, mid, guestToken } = await startMatch();
  B.send({ t: 'turn', mid, n: 0, c: [{ f: 1, k: 'f' }] });
  await A.waitT('turn');
  B.ws.close();
  const down = await A.waitT('peerDown'); assert.ok(down.deadline - down.now >= 29000 && down.deadline - down.now <= 31000);
  const B2 = open(code, { token: guestToken });
  const w = await B2.waitT('welcome'); assert.equal(w.side, 'human');
  const rs = await B2.waitT('resume'); assert.equal(rs.mid, mid); assert.equal(rs.turns[1].length, 1); assert.equal(rs.turns[1][0][0].k, 'f');
  await A.waitT('peerUp');
  A.ws.close(); B2.ws.close();
});

test('部屋：30秒たっても戻らなければ切断した側の負け', { timeout: 45000 }, async () => {
  const { A, B } = await startMatch();
  B.ws.close();
  await A.waitT('peerDown');
  const f = await A.waitT('final', 36000);
  assert.equal(f.reason, 'disconnect'); assert.equal(f.winner, 'demon');
  A.ws.close();
});
