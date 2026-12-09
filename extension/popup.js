const $ = id => document.getElementById(id);
let busy = false;
let lastState = { status: 'checking', tabId: null };
let actionError = '';
function friendlyError(error) {
  if (/Open your signed-in Mixamo tab/i.test(error)) return '请先切换到已登录的 Mixamo 页面，再点击连接。';
  if (/no longer on Mixamo|left Mixamo/i.test(error)) return '原标签页已离开 Mixamo，请回到目标页面重新连接。';
  if (/unavailable|receiving end|connection|disconnected/i.test(error)) return '暂时无法连接，请确认 MCP 客户端已启动，再试一次。';
  return '连接未完成，请重新加载扩展后再试。';
}
function render(state) {
  lastState = state;
  const connected = state.status === 'connected';
  const connecting = busy || state.status === 'connecting' || state.status === 'checking';
  document.body.dataset.state = connected ? 'connected' : connecting ? 'checking' : 'disconnected';
  $('badge-text').textContent = connected ? '已连接' : connecting ? '检测中' : '未连接';
  $('state-title').textContent = connected ? '已连接 Mixamo' : connecting ? '正在建立连接' : '连接 Mixamo';
  $('state-description').textContent = connected ? '页面已就绪，可以开始操作。' : connecting ? '正在连接当前页面，请稍候。' : '在已登录的 Mixamo 页面点击连接。';
  $('connect-label').textContent = busy ? '正在连接…' : connected ? '重新连接页面' : '连接当前页面';
  $('connect').disabled = busy;
  $('disconnect').disabled = busy || state.tabId === null || state.tabId === undefined;
  $('tab-id').textContent = state.tabId ?? '—';
  $('raw-state').textContent = state.status || 'unknown';
  const error = actionError || (state.status === 'bridge unavailable' ? '本地服务尚未就绪，请启动 MCP 客户端后再连接。' : '');
  $('error').textContent = error; $('error').hidden = !error;
}
async function refresh() {
  if (busy) return;
  try { render(await chrome.runtime.sendMessage({ kind: 'state' })); }
  catch { actionError = '扩展暂时不可用，请关闭面板并重新打开。'; render(lastState); }
}
for (const kind of ['connect', 'disconnect']) $(kind).onclick = async () => {
  if (busy) return;
  busy = true; actionError = ''; render(lastState);
  try { const value = await chrome.runtime.sendMessage({ kind }); if (value.error) actionError = friendlyError(value.error); }
  catch { actionError = '操作未完成，请关闭面板并重新打开。'; }
  finally { busy = false; await refresh(); }
};
refresh();
setInterval(refresh, 1500);
$('details-toggle').onclick = () => {
  const open = $('details-toggle').getAttribute('aria-expanded') !== 'true';
  $('details-toggle').setAttribute('aria-expanded', String(open));
  $('connection-details').hidden = !open;
};
