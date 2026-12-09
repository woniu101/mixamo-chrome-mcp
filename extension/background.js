importScripts('config.js');
importScripts('downloads.js');
const settings = globalThis.MIXAMO_BRIDGE_CONFIG;
const jobs = new Map();
const uploads = new Map();
const downloadsReady = chrome.storage.session.get('downloadJobs').then(saved => {
  for (const job of saved.downloadJobs || []) jobs.set(job.request_id, job);
});
const uploadsReady=chrome.storage.session.get('uploadJobs').then(saved=>{for(const job of saved.uploadJobs||[]) uploads.set(job.request_id,job);});
async function saveUploads(){await chrome.storage.session.set({uploadJobs:[...uploads.values()]});}
async function saveJobs() { await chrome.storage.session.set({ downloadJobs: [...jobs.values()] }); }
function publicJob(job) {
  const { options, return_url, tab_id, expected_stem, ...result } = job;
  return { ...result, options, note: job.state === 'unconfirmed' ? 'No confirmed receipt; inspect the original job before resubmitting.' : 'Automatic export. Chrome downloads API saves into Mixamo/ under its download directory. Poll the original request_id until complete. Browser security warnings are never accepted automatically.' };
}
async function pageCommand(action, args = {}) {
  if (['download', 'open_upload', 'upload_status'].includes(action)) {
    const probe = await chrome.tabs.sendMessage(tabId, { kind: 'mixamo-mcp-command', action: 'status', args: {} });
    if (probe?.result?.content_protocol !== 4) throw new Error('PAGE_REFRESH_REQUIRED: refresh the Mixamo page to load the updated content script, then reconnect. No transfer submitted.');
  }
  const response = await chrome.tabs.sendMessage(tabId, { kind: 'mixamo-mcp-command', action, args });
  if (!response?.ok) throw new Error(response?.error || 'Content script unavailable; reload the Mixamo tab and reconnect.');
  return response.result;
}
chrome.downloads.onCreated.addListener(async item => {
  await downloadsReady;
  const candidates = [...jobs.values()].filter(job => job.mode !== 'automatic' && MixamoDownloads.matches(job, item));
  if (candidates.length !== 1) return;
  const job = candidates[0]; jobs.set(job.request_id, MixamoDownloads.receipt(job, item)); await saveJobs();
});
async function captureExport(details) {
  // Watch only the bound tab and the exact vendor export host/path. The signed
  // URL stays inside this callback and is never logged, persisted or sent to MCP.
  if (details.frameId !== 0 || details.tabId !== tabId) return;
  const target = MixamoDownloads.exportTarget(details.url);
  if (!target) return;
  await downloadsReady;
  const candidates = [...jobs.values()].filter(job => job.mode === 'automatic' && job.tab_id === details.tabId &&
    ['submitting','awaiting_export'].includes(job.state) && Date.now() - job.started_at < 180000);
  if (candidates.length !== 1) return;
  const job = candidates[0];
  const expected = job.options.format === 'collada' ? ['dae','zip'] : ['fbx','zip'];
  if (!expected.includes(target.extension)) return;
  if(job.expected_stem && target.filename!==`${job.expected_stem}.${target.extension}`.slice(0,180)){
    job.state='unconfirmed';job.error='Export filename did not match the requested character/animation. No Chrome download was started. Inspect the original selection.';
    await saveJobs();await chrome.tabs.update(details.tabId,{url:job.return_url});return;
  }
  job.state = 'starting_download';
  await saveJobs(); // Claim before calling Chrome, including across worker restarts.
  try {
    // Restore the selected Mixamo page instead of navigating the whole tab to a
    // binary attachment. This is normal tab navigation, not a network rule.
    await chrome.tabs.update(details.tabId, { url: job.return_url });
    const id = await chrome.downloads.download({ url: details.url, filename: `Mixamo/${target.filename}`, conflictAction: 'uniquify', saveAs: false });
    if (!Number.isInteger(id)) throw new Error('No download id');
    job.download_id = id; job.state = 'downloading';
    job.filename = `Mixamo/${target.filename}`;
    delete job.error;
  } catch {
    job.state = 'unconfirmed';
    job.error = 'Chrome could not confirm the download start. Inspect this original job; no automatic retry.';
  }
  await saveJobs();
}
chrome.webNavigation.onBeforeNavigate.addListener(details => { captureExport(details).catch(() => {}); }, {
  url: [{ schemes: ['https'], hostEquals: 'mixamo-storage-prod.s3.us-west-2.amazonaws.com', pathPrefix: '/system/tmp/export_' },{schemes:['https'],hostEquals:'mixamo-storage-prod.s3.us-west-2.amazonaws.com',pathPrefix:'/user/'}]
});
async function transferCommand(action, args) {
  await downloadsReady;
  if(action==='upload_status' && args.request_id){
    await uploadsReady;
    const job=uploads.get(args.request_id);
    if(!job)throw new Error('Unknown upload request_id');
    return {job,dialog:await pageCommand('upload_status')};
  }
  if(action==='screenshot'){
    const tab=await chrome.tabs.get(tabId);
    const [active]=await chrome.tabs.query({active:true,windowId:tab.windowId});
    if(active?.id!==tabId || !mixamoURL(tab.url))throw new Error('Activate the connected Mixamo tab first; no other tab will be captured.');
    const data=await chrome.tabs.captureVisibleTab(tab.windowId,{format:'png'});
    const [after]=await chrome.tabs.query({active:true,windowId:tab.windowId});
    const current=await chrome.tabs.get(tabId);
    if(after?.id!==tabId || !mixamoURL(current.url))throw new Error('Active tab changed during capture; screenshot discarded.');
    if(!data.startsWith('data:image/png;base64,'))throw new Error('Unexpected screenshot format');
    return {image:data.split(',')[1]};
  }
  if(action.startsWith('upload_') && action!=='upload_status'){
    await uploadsReady;
    if(!/^[\w-]{8,80}$/.test(args.request_id||''))throw new Error('Invalid upload request_id');
    const known=uploads.get(args.request_id);
    if(action==='upload_begin'){
      if(known && (known.sha256!==args.sha256 || known.size!==args.size))throw new Error('Upload ID already belongs to a different file');
      if(known && known.state!=='receiving')return known;
      if([...uploads.values()].some(job=>job.request_id!==args.request_id && ['receiving','submitting','unconfirmed'].includes(job.state)))throw new Error('Another upload is pending; inspect the original before replacing it.');
      const result=await pageCommand(action,args);
      uploads.set(args.request_id,{request_id:args.request_id,sha256:args.sha256,size:args.size,state:'receiving'});await saveUploads();return result;
    }
    if(!known)throw new Error('Unknown upload request_id');
    if(known.state!=='receiving')return known;
    if(action==='upload_chunk')return pageCommand(action,args);
    if(action==='upload_commit'){
      known.state='submitting';await saveUploads();
      try{const result=await pageCommand(action,args);known.state='submitted';await saveUploads();return result;}
      catch{known.state='unconfirmed';await saveUploads();throw new Error('Upload submission is uncertain. Inspect the original request; never replay with a new ID.');}
    }
    throw new Error('Unsupported upload action');
  }
  if (action === 'download_status') {
    const job = jobs.get(args.request_id);
    if (!job) throw new Error('Unknown request_id; do not create a replacement export to recover it.');
    if (job.download_id === null && job.mode !== 'automatic') {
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
    } else if (Date.now() - active.started_at > 180000) active.state = 'unconfirmed';
    await saveJobs(); return publicJob(jobs.get(job.request_id));
  }
  if (action !== 'download') {
    const result=await pageCommand(action,args);
    if(action==='rig_action' && args.action==='close'){
      await uploadsReady;
      for(const job of uploads.values())if(job.state==='receiving')job.state='cancelled';
      await saveUploads();
    }
    return result;
  }
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(args.request_id || '')) throw new Error('Invalid request_id');
  const existing = jobs.get(args.request_id);
  if (existing) {
    if (!MixamoDownloads.sameOptions(existing.options, args)) throw new Error('request_id already belongs to different download options.');
    return publicJob(existing);
  }
  if ([...jobs.values()].some(job => ['submitting','awaiting_user_confirmation','awaiting_download','awaiting_export','starting_download','downloading'].includes(job.state))) throw new Error('An export is already active. Check its original request_id first.');
  if (jobs.size >= 100) throw new Error('Download session history is full. Restart Chrome after checking all original jobs.');
  const probe = await pageCommand('status');
  if (probe.content_protocol !== 4) throw new Error('PAGE_REFRESH_REQUIRED: refresh the Mixamo page then reconnect. No transfer submitted.');
  const currentTab = await chrome.tabs.get(tabId);
  if (!mixamoURL(currentTab.url)) throw new Error('Open the intended Mixamo tab first.');
  const job = { request_id: args.request_id, options: args, started_at: Date.now(), download_id: null, state: 'submitting', mode: 'automatic', tab_id: tabId, return_url: currentTab.url };
  if(probe.character){
    const animation=probe.selected_animation?.name||probe.active_animation;
    job.expected_stem=`${probe.character}${animation?'@'+animation:''}`.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_');
  }
  jobs.set(job.request_id, job); await saveJobs();
  try {
    const prepared = await pageCommand(action, args);
    const current = jobs.get(job.request_id);
    if (current.state === 'submitting') current.state = prepared.submitted ? 'awaiting_export' : 'unconfirmed';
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
    ws.onopen = () => ws.send(JSON.stringify({ type: 'hello', token: settings.token, extension_version: chrome.runtime.getManifest().version, protocol_version: 4 }));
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
