import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { createBridge } from '../src/bridge.js';

test('bridge rejects unauthenticated HTTP, web origins, and bad extension tokens', async t => {
  const bridge = createBridge({ port: 0, token: 'test-secret' });
  const address = await bridge.listen(); t.after(() => bridge.close());
  const base = `http://127.0.0.1:${address.port}`;
  assert.equal((await fetch(`${base}/health`)).status, 403);
  assert.equal((await fetch(`${base}/health`, { headers: { Authorization: 'Bearer test-secret', Origin: 'https://evil.test' } })).status, 403);
  const ws = new WebSocket(base.replace('http', 'ws') + '/bridge', { origin: 'chrome-extension://' + 'a'.repeat(32) });
  await once(ws, 'open');
  ws.send(JSON.stringify({ type: 'hello', token: 'wrong' }));
  const [code] = await once(ws, 'close'); assert.equal(code, 1008);
});

test('authenticated commands correlate results, reject concurrency and recover after disconnect', async t => {
  const bridge = createBridge({ port: 0, token: 'test-secret' });
  const address = await bridge.listen(); t.after(() => bridge.close());
  const base = `http://127.0.0.1:${address.port}`;
  const headers = { Authorization: 'Bearer test-secret', 'Content-Type': 'application/json' };
  const call = (action = 'status') => fetch(`${base}/call`, { method: 'POST', headers, body: JSON.stringify({ action }) }).then(r => r.json());
  assert.match((await call()).error, /DISCONNECTED/);
  const ws = new WebSocket(base.replace('http', 'ws') + '/bridge', { origin: 'chrome-extension://' + 'a'.repeat(32) });
  await once(ws, 'open');
  const ready = once(ws, 'message'); ws.send(JSON.stringify({ type: 'hello', token: 'test-secret' })); await ready;
  const incoming = once(ws, 'message'); const operation = call();
  const [raw] = await incoming; const message = JSON.parse(raw);
  assert.equal(message.action, 'status');
  assert.match((await call()).error, /BUSY/);
  ws.send(JSON.stringify({ id: 'not-the-request', ok: true, result: 'ignored' }));
  ws.send(JSON.stringify({ id: message.id, ok: true, result: { logged_in: true } }));
  assert.deepEqual(await operation, { ok: true, result: { logged_in: true } });
  assert.match((await call('download')).error, /EXTENSION_UPDATE_REQUIRED/);
  assert.match((await call('arbitrary_eval')).error, /Unsupported/);
  const next = once(ws, 'message'); const pending = call(); await next; ws.close();
  assert.match((await pending).error, /DISCONNECTED/);
});
