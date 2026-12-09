importScripts('config.js');
importScripts('downloads.js');
const settings = globalThis.MIXAMO_BRIDGE_CONFIG;
const jobs = new Map();
const downloadsReady = chrome.storage.session.get('downloadJobs').then(saved => {
  for (const job of saved.downloadJobs || []) jobs.set(job.request_id, job);
});
async function saveJobs() { await chrome.storage.session.set({ downloadJobs: [...jobs.values()] }); }
function publicJob(job) {
  const { options, ...result } = job;
  return { ...result, options, note: job.state === 'awaiting_user_confirmation' ? 'Settings prepared. Click Download once in the Mixamo page; MCP has not submitted the export.' : job.state === 'unconfirmed' ? 'No matched download receipt. Inspect Chrome before any resubmission.' : 'Downloads use Chrome’s configured destination. Avoid simultaneous manual Mixamo downloads; matching uses referrer, file type and start time.' };
}
async function pageCommand(action, args = {}) {
  if (['download', 'open_upload', 'upload_status'].includes(action)) {
    const probe = await chrome.tabs.sendMessage(tabId, { kind: 'mixamo-mcp-command', action: 'status', args: {} });
    if (probe?.result?.content_protocol !== 2) throw new Error('PAGE_REFRESH_REQUIRED: refresh the Mixamo page to load the updated content script, then reconnect. No transfer submitted.');
  }
  const response = await chrome.tabs.sendMessage(tabId, { kind: 'mixamo-mcp-command', action, args });
  if (!response?.ok) throw new Error(response?.error || 'Content script unavailable; reload the Mixamo tab and reconnect.');
  return response.result;
}
chrome.downloads.onCreated.addListener(async item => {
  await downloadsReady;
  const candidates = [...jobs.values()].filter(job => MixamoDownloads.matches(job, item));
  if (candidates.length !== 1) return;
  const job = candidates[0]; jobs.set(job.request_id, MixamoDownloads.receipt(job, item)); await saveJobs();
});
async function transferCommand(action, args) {
  await downloadsReady;
  if (action === 'download_status') {
    const job = jobs.get(args.request_id);
    if (!job) throw new Error('Unknown request_id; do not create a replacement export to recover it.');
    if (job.download_id === null) {
      const recent = await chrome.downloads.search({ startedAfter: new Date(job.started_at).toISOString(), limit: 100 });
      const candidates = recent.filter(item => MixamoDownloads.matches(job, item));
      if (candidates.length === 1) jobs.set(job.request_id, MixamoDownloads.receipt(job, candidates[0]));
      else if (candidates.length > 1) { job.state = 'unconfirmed'; job.error = 'Multiple Mixamo downloads matched; inspect Chrome manually.'; }
    }
    const active = jobs.get(args.request_id);
    if (active.download_id !== null) {
      const [item] = await chrome.downloads.search({ id: active.download_id });
      if (item) jobs.set(active.request_id, MixamoDownloads.receipt(active, item));
      else { active.state = 'receipt_missing'; }
    } else if (active.state !== 'awaiting_user_confirmation' && Date.now() - active.started_at > 180000) active.state = 'unconfirmed';
    await saveJobs(); return publicJob(jobs.get(job.request_id));
  }
  if (action !== 'download') return pageCommand(action, args);
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(args.request_id || '')) throw new Error('Invalid request_id');
  const existing = jobs.get(args.request_id);
  if (existing) {
    if (!MixamoDownloads.sameOptions(existing.options, args)) throw new Error('request_id already belongs to different download options.');
    return publicJob(existing);
  }
  if ([...jobs.values()].some(job => ['submitting','awaiting_user_confirmation','awaiting_download','downloading'].includes(job.state))) throw new Error('An export is already active or awaiting your click. Check its original request_id first.');
  if (jobs.size >= 100) throw new Error('Download session history is full. Restart Chrome after checking all original jobs.');
  const probe = await pageCommand('status');
  if (probe.content_protocol !== 2) throw new Error('PAGE_REFRESH_REQUIRED: refresh the Mixamo page then reconnect. No transfer submitted.');
  const job = { request_id: args.request_id, options: args, started_at: Date.now(), download_id: null, state: 'submitting' };
  jobs.set(job.request_id, job); await saveJobs();
  try {
    const prepared = await pageCommand(action, args);
    const current = jobs.get(job.request_id);
    if (current.state === 'submitting') current.state = prepared.awaiting_user_confirmation ? 'awaiting_user_confirmation' : 'unconfirmed';
  } catch (error) {
    const current = jobs.get(job.request_id);
    if (current.download_id === null) { current.state = 'unconfirmed'; current.error = 'Submission not confirmed. Inspect the Mixamo tab; never automatically replay.'; }
  }
  await saveJobs(); return publicJob(jobs.get(job.request_id));
}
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
    ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', token: settings.token, extension_version: chrome.runtime.getManifest().version, protocol_version: 2 }));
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
        // Download receipts belong to the original job, even if export navigated
        // the tab away or Chrome displayed a blocked-download page.
        if (message.action !== 'download_status') {
          const tab = await chrome.tabs.get(tabId);
          if (!mixamoURL(tab.url)) throw new Error('Connected tab left Mixamo; reconnect on the intended tab.');
        }
        const result = await transferCommand(message.action, message.args || {});
        ws.send(JSON.stringify({ id: message.id, ok: true, result }));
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
  if (message.kind === 'mixamo-download-confirmed') {
    if (sender.id !== chrome.runtime.id || sender.tab?.id !== tabId || !mixamoURL(sender.url)) return;
    (async () => {
      await downloadsReady;
      const job = jobs.get(message.request_id);
      if (!job || job.state !== 'awaiting_user_confirmation') return;
      job.started_at = Date.now(); job.state = 'awaiting_download';
      await saveJobs(); respond({ ok: true });
    })();
    return true;
  }
  if (sender.id !== chrome.runtime.id || sender.tab) return;
  if (message.kind === 'state') { respond({ status, tabId, extension_version: chrome.runtime.getManifest().version }); return; }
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
