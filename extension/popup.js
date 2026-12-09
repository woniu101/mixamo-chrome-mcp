const output = document.getElementById('state');
async function refresh() { const state = await chrome.runtime.sendMessage({ kind: 'state' }); output.textContent = state.error || `${state.status}\nTab: ${state.tabId ?? 'none'}`; }
for (const kind of ['connect', 'disconnect']) document.getElementById(kind).onclick = async () => { const value = await chrome.runtime.sendMessage({ kind }); if (value.error) output.textContent = value.error; else await refresh(); };
refresh();
setInterval(refresh, 1500);
