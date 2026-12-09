import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';

const settings = config();
const base = `http://127.0.0.1:${settings.port}`;
const headers = { Authorization: `Bearer ${settings.token}`, 'Content-Type': 'application/json' };
async function health() {
  const response = await fetch(`${base}/health`, { headers, signal: AbortSignal.timeout(1000) });
  if (!response.ok) throw new Error('Bridge authentication failed; rerun npm run setup.');
  const value = await response.json();
  if (value.service !== 'mixamo-chrome-mcp') throw new Error('Unexpected service on bridge port.');
  return value;
}
async function ensureBridge() {
  try { return await health(); } catch (error) {
    if (!['ECONNREFUSED', 'UND_ERR_CONNECT_TIMEOUT'].includes(error.cause?.code) && error.name !== 'TimeoutError') throw error;
  }
  const child = spawn(process.execPath, [fileURLToPath(new URL('./bridge.js', import.meta.url))], { detached: true, stdio: 'ignore', windowsHide: true, env: process.env });
  child.unref();
  for (let attempt = 0; attempt < 30; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 100));
    try { return await health(); } catch {}
  }
  throw new Error('Cannot start the local bridge; run npm run bridge to see the error.');
}
await ensureBridge();
const mcp = new McpServer({ name: 'mixamo-chrome-mcp', version: '0.3.0' });
function tool(name, description, schema, action, readOnly = true) {
  mcp.registerTool(name, { description, inputSchema: schema, annotations: { readOnlyHint: readOnly, destructiveHint: false, openWorldHint: true } }, async args => {
    try {
      const response = await fetch(`${base}/call`, { method: 'POST', headers, body: JSON.stringify({ action, args }), signal: AbortSignal.timeout(28000) });
      const value = await response.json();
      if (!value.ok) throw new Error(value.error);
      return { content: [{ type: 'text', text: JSON.stringify(value.result) }] };
    } catch (error) { return { isError: true, content: [{ type: 'text', text: error.message }] }; }
  });
}
mcp.registerTool('mixamo_connection', { description: 'Check local Chrome extension connectivity without reading account data.', inputSchema: {}, annotations: { readOnlyHint: true } }, async () => ({ content: [{ type: 'text', text: JSON.stringify(await health()) }] }));
tool('mixamo_status', 'Read the connected Mixamo tab, visible character, selected animation and login state. Never accesses cookies.', {}, 'status');
tool('mixamo_list_animations', 'List visible animation cards from the current result page.', {}, 'list');
tool('mixamo_search_animations', 'Search the Mixamo animation catalog in the connected tab. Changes that tab\'s search and waits for results.', { query: z.string().trim().max(120) }, 'search', false);
tool('mixamo_select_animation', 'Select an animation ID from the current visible result page and wait for its controls.', { animation_id: z.string().regex(/^\d{1,20}$/) }, 'select', false);
tool('mixamo_get_parameters', 'Read current animation controls, values and available limits.', {}, 'parameters');
tool('mixamo_set_parameter', 'Change one current animation parameter. Uses live DOM limits and verifies the value afterward.', { name: z.string().min(1).max(80), value: z.union([z.boolean(), z.number().finite()]) }, 'set_parameter', false);
tool('mixamo_download_animation', 'Automatically export the current character/animation and save through Chrome downloads API into Mixamo/ under Chrome’s download directory. No final user click is required. Returns a job; poll mixamo_download_status until complete. Use a stable request_id; repeating it never resubmits. Uncertain jobs must be inspected before any replacement request. Browser security warnings are not accepted automatically.', {
  request_id: z.string().regex(/^[a-zA-Z0-9_-]{8,80}$/),
  format: z.enum(['fbx_unity', 'fbx', 'fbx_ascii', 'fbx_7.4', 'fbx_6.1', 'collada']).default('fbx_unity'),
  skin: z.boolean().default(true), fps: z.union([z.literal(24), z.literal(30), z.literal(60)]).default(30),
  keyframe_reduction: z.enum(['none', 'uniform', 'non-uniform']).default('none')
}, 'download', false);
tool('mixamo_download_status', 'Read a download job by its original request_id. Only complete with a matched Chrome download ID is download completion. Unmatched receipts stay uncertain; never resubmit with a new ID automatically.', { request_id: z.string().regex(/^[a-zA-Z0-9_-]{8,80}$/) }, 'download_status');
tool('mixamo_open_character_upload', 'Open Mixamo\'s upload dialog so the user can choose an FBX/OBJ/ZIP file in Chrome. Does not read local files or submit a model by itself. This version requires manual file selection and joint marker placement.', {}, 'open_upload', false);
tool('mixamo_upload_status', 'Read the visible upload/auto-rig dialog, progress and marker/review prompts. Dialog disappearance is not proof that a character upload succeeded.', {}, 'upload_status');
await mcp.connect(new StdioServerTransport());
