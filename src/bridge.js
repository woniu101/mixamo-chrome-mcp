import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';

const ACTIONS = new Set(['status', 'list', 'search', 'select', 'parameters', 'set_parameter', 'download', 'download_status', 'open_upload', 'upload_status','catalog','select_character','screenshot','rig_action','rig_drag','rig_control','preview','upload_begin','upload_chunk','upload_commit']);
export function createBridge(settings = config()) {
  let peer = null;
  let peerVersion = null;
  let peerProtocol = 0;
  let sequence = 0;
  let busy = false;
  const pending = new Map();
  function authorized(value) {
    const a = Buffer.from(value || ''), b = Buffer.from(`Bearer ${settings.token}`);
    return a.length === b.length && timingSafeEqual(a, b);
  }
  function rejectPending(message) {
    for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(new Error(message)); }
    pending.clear();
  }
  async function dispatch(action, args = {}) {
    if (!ACTIONS.has(action)) throw new Error('Unsupported action');
    if (!peer || peer.readyState !== WebSocket.OPEN) throw new Error('EXTENSION_DISCONNECTED: load the extension and click Connect on a signed-in Mixamo tab.');
    if (['download', 'download_status', 'open_upload', 'upload_status'].includes(action) && peerProtocol < 3) throw new Error('EXTENSION_UPDATE_REQUIRED: automatic transfers need extension 0.3.0. Reload Mixamo Chrome MCP in chrome://extensions, refresh the Mixamo page, then connect again. No transfer submitted.');
    if (['catalog','select_character','screenshot','rig_action','rig_drag','rig_control','preview','upload_begin','upload_chunk','upload_commit'].includes(action) && peerProtocol<4) throw new Error('EXTENSION_UPDATE_REQUIRED: reload extension 0.4.0 and refresh Mixamo.');
    if (busy) throw new Error('BUSY: another operation is running; wait for it to finish.');
    busy = true;
    const id = String(++sequence);
    try {
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); reject(new Error('TIMEOUT: inspect the Mixamo tab before repeating a state-changing operation.')); }, 25000);
        pending.set(id, { resolve, reject, timer });
        peer.send(JSON.stringify({ id, action, args }));
      });
    } finally { busy = false; }
  }
  const server = createServer(async (req, res) => {
    // Never expose cross-origin HTTP access. Browser extension uses WebSocket.
    res.setHeader('Cache-Control', 'no-store');
    if (req.headers.origin || !authorized(req.headers.authorization)) { res.writeHead(403).end(); return; }
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'GET' && req.url === '/health') {
      res.end(JSON.stringify({ service: 'mixamo-chrome-mcp', version: '0.4.1', connected: Boolean(peer), extension_version: peerVersion, protocol_version: peerProtocol, transfers_supported: Boolean(peer) && peerProtocol >= 3, busy })); return;
    }
    if (req.method !== 'POST' || req.url !== '/call') { res.writeHead(404).end(); return; }
    try {
      let body = '';
      for await (const chunk of req) { body += chunk; if (body.length > 262144) throw new Error('Request too large'); }
      const { action, args } = JSON.parse(body);
      const result = await dispatch(action, args);
      res.end(JSON.stringify({ ok: true, result }));
    } catch (error) { res.writeHead(400).end(JSON.stringify({ ok: false, error: error.message })); }
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 12*1024*1024 });
  server.on('upgrade', (req, socket, head) => {
    const origin = req.headers.origin || '';
    if (req.url !== '/bridge' || !/^chrome-extension:\/\/[a-p]{32}$/.test(origin)) { socket.destroy(); return; }
    sockets.handleUpgrade(req, socket, head, ws => {
      let authenticated = false;
      const authTimer = setTimeout(() => ws.close(1008, 'Authentication required'), 3000);
      ws.on('error', () => {});
      ws.on('message', raw => {
        let message;
        try { message = JSON.parse(raw.toString()); } catch { ws.close(1008, 'Invalid JSON'); return; }
        if (!authenticated) {
          if (message.type !== 'hello' || !authorized(`Bearer ${message.token}`) || peer) { ws.close(1008, 'Authentication failed or already connected'); return; }
          authenticated = true; clearTimeout(authTimer); peer = ws;
          peerVersion = typeof message.extension_version === 'string' ? message.extension_version.slice(0,32) : 'legacy';
          peerProtocol = [2,3,4].includes(message.protocol_version) ? message.protocol_version : 0;
          ws.send(JSON.stringify({ type: 'ready' })); return;
        }
        if (message.type === 'ping') { ws.send(JSON.stringify({ type: 'pong' })); return; }
        const entry = pending.get(message.id);
        if (!entry) return;
        pending.delete(message.id); clearTimeout(entry.timer);
        if (message.ok) entry.resolve(message.result);
        else entry.reject(new Error(String(message.error || 'Browser operation failed')));
      });
      ws.on('close', () => { clearTimeout(authTimer); if (peer === ws) { peer = null; peerVersion = null; peerProtocol = 0; rejectPending('EXTENSION_DISCONNECTED'); } });
    });
  });
  return {
    server,
    async listen() { await new Promise((resolve, reject) => { server.once('error', reject); server.listen(settings.port, '127.0.0.1', resolve); }); return server.address(); },
    async close() { rejectPending('Bridge stopped'); for (const ws of sockets.clients) ws.terminate(); sockets.close(); await new Promise(resolve => server.close(resolve)); }
  };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const bridge = createBridge();
  await bridge.listen();
  console.error('Mixamo Chrome bridge listening on loopback.');
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await bridge.close(); process.exit(0); });
}
