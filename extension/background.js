importScripts('config.js');
const settings = globalThis.MIXAMO_BRIDGE_CONFIG;
let socket = null;
let tabId = null;
let heartbeat = null;
let reconnect = null;
let status = 'disconnected';
let userDisconnected = false;
function mixamoURL(url) {
  try { const value = new URL(url); return value.protocol === 'https:' && ['www.mixamo.com', 'mixamo.com'].includes(value.hostname); } catch { return false; }
}
function stopSocket() {
  clearInterval(heartbeat); clearTimeout(reconnect);
  if (socket) { const old = socket; socket = null; old.close(); }
}
async function connect() {
  if (tabId === null || userDisconnected || socket) return;
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!mixamoURL(tab.url)) throw new Error('The connected tab is no longer on Mixamo.');
    const ws = new WebSocket(`ws://127.0.0.1:${settings.port}/bridge`);
    socket = ws; status = 'connecting';
    ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', token: settings.token }));
    ws.onmessage = async event => {
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (message.type === 'ready') {
        status = 'connected';
        heartbeat = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' })); }, 15000);
        return;
      }
      if (!message.id) return;
      try {
        const tab = await chrome.tabs.get(tabId);
        if (!mixamoURL(tab.url)) throw new Error('Connected tab left Mixamo; reconnect on the intended tab.');
        const response = await chrome.tabs.sendMessage(tabId, { kind: 'mixamo-mcp-command', action: message.action, args: message.args });
        if (!response?.ok) throw new Error(response?.error || 'Content script unavailable; click Connect again.');
        ws.send(JSON.stringify({ id: message.id, ok: true, result: response.result }));
      } catch (error) { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ id: message.id, ok: false, error: error.message })); }
    };
    ws.onerror = () => { status = 'bridge unavailable'; };
    ws.onclose = () => {
      clearInterval(heartbeat);
      if (socket !== ws) return;
      socket = null; status = 'disconnected';
      if (!userDisconnected) reconnect = setTimeout(connect, 3000);
    };
  } catch (error) { status = error.message; }
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.tab) return;
  if (message.kind === 'state') { respond({ status, tabId }); return; }
  if (message.kind === 'disconnect') {
    userDisconnected = true; tabId = null; stopSocket(); status = 'disconnected';
    chrome.storage.session.remove('tabId'); respond({ status }); return;
  }
  if (message.kind === 'connect') {
    (async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id || !mixamoURL(tab.url)) throw new Error('Open your signed-in Mixamo tab first.');
        userDisconnected = false; stopSocket(); tabId = tab.id;
        await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
        await chrome.storage.session.set({ tabId });
        await connect(); respond({ status, tabId });
      } catch (error) { respond({ error: error.message }); }
    })();
    return true;
  }
});
chrome.tabs.onRemoved.addListener(id => { if (id === tabId) { userDisconnected = true; tabId = null; stopSocket(); status = 'tab closed'; chrome.storage.session.remove('tabId'); } });
chrome.storage.session.get('tabId').then(saved => { if (Number.isInteger(saved.tabId)) { tabId = saved.tabId; connect(); } });
