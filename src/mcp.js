import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { uploadFile } from './upload.js';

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
const mcp = new McpServer({ name: 'mixamo-chrome-mcp', version: '0.4.1' });
async function call(action,args) {
  const response=await fetch(`${base}/call`,{method:'POST',headers,body:JSON.stringify({action,args}),signal:AbortSignal.timeout(28000)});
  const result=await response.json();
  if(!result.ok)throw new Error(result.error);
  return result.result;
}
function tool(name, description, schema, action, readOnly = true) {
  mcp.registerTool(name, { description, inputSchema: schema, annotations: { readOnlyHint: readOnly, destructiveHint: false, openWorldHint: true } }, async args => {
    try {
      const response = await fetch(`${base}/call`, { method: 'POST', headers, body: JSON.stringify({ action, args }), signal: AbortSignal.timeout(28000) });
      const value = await response.json();
      if (!value.ok) throw new Error(value.error);
      if (value.result?.image) return {content:[{type:'image',data:value.result.image,mimeType:'image/png'}]};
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
tool('mixamo_set_parameter', 'Change one current animation parameter. Use index 0/1 for the two trim endpoints. Read live controls first; DOM readback is not proof of rendered motion.', { name: z.string().min(1).max(80), value: z.union([z.boolean(), z.number().finite()]),index:z.number().int().min(0).max(1).optional() }, 'set_parameter', false);
tool('mixamo_download_animation', 'Automatically export the current character/animation and save through Chrome downloads API into Mixamo/ under Chrome’s download directory. No final user click is required. Returns a job; poll mixamo_download_status until complete. Use a stable request_id; repeating it never resubmits. Uncertain jobs must be inspected before any replacement request. Browser security warnings are not accepted automatically.', {
  request_id: z.string().regex(/^[a-zA-Z0-9_-]{8,80}$/),
  format: z.enum(['fbx_unity', 'fbx', 'fbx_ascii', 'fbx_7.4', 'fbx_6.1', 'collada']).default('fbx_unity'),
  skin: z.boolean().default(true), fps: z.union([z.literal(24), z.literal(30), z.literal(60)]).default(30),
  keyframe_reduction: z.enum(['none', 'uniform', 'non-uniform']).default('none')
}, 'download', false);
tool('mixamo_download_status', 'Read a download job by its original request_id. Only complete with a matched Chrome download ID is download completion. Unmatched receipts stay uncertain; never resubmit with a new ID automatically.', { request_id: z.string().regex(/^[a-zA-Z0-9_-]{8,80}$/) }, 'download_status');
tool('mixamo_open_character_upload', 'Open Mixamo\'s upload dialog without submitting a file. Use mixamo_upload_character to submit a requested local file. Inspect upload_status and screenshot before rigging.', {}, 'open_upload', false);
tool('mixamo_upload_status', 'Read the visible upload/auto-rig dialog, progress and marker/review prompts. Optional request_id also returns the original upload submission record. Dialog disappearance is not proof that a character upload succeeded.', {request_id:z.string().regex(/^[\w-]{8,80}$/).optional()}, 'upload_status');
tool('mixamo_catalog','Search/list either catalog with explicit pagination. Animation cards return motion IDs; character cards return UUIDs.',{kind:z.enum(['characters','animations']),query:z.string().max(120).default(''),page:z.number().int().min(1).max(10000).default(1)},'catalog',false);
tool('mixamo_select_character','Select a visible character UUID, including its Use This Character confirmation when present. This changes the active character.',{character_id:z.string().uuid()},'select_character',false);
tool('mixamo_screenshot','Capture only the connected Mixamo tab if it is the active tab. Returns a PNG for animation/rigging inspection. Never captures another tab.',{},'screenshot');
tool('mixamo_rig_action','Operate an enabled Next, Back or Close/Cancel button in the auto-rig dialog. Read upload_status and inspect the rig before next; clicking is not a success claim.',{action:z.enum(['next','back','close'])},'rig_action',false);
tool('mixamo_rig_control','Operate a visible auto-rig button, checkbox, radio or select from upload_status.controls. Supply its exact current index and key to reject stale controls. Intended for orientation, symmetry and skeleton options. Experimental until live verified.',{index:z.number().int().min(0).max(100),expected_key:z.string().max(1000),value:z.union([z.string().max(120),z.boolean()]).optional()},'rig_control',false);
tool('mixamo_preview','Read/control animation playback, frame, skeleton and camera. Inspect screenshot for the rendered result. follow_camera toggles current state; other camera modes select a tool.',{action:z.enum(['status','play','pause','frame','skeleton','reset_camera','follow_camera','rotate','pan','zoom']),frame:z.number().int().min(0).optional(),enabled:z.boolean().optional()},'preview',false);
tool('mixamo_rig_drag','Drag a joint marker in the auto-rig preview using normalized coordinates within the dialog. Inspect screenshot before and after. Experimental; dispatch alone does not confirm acceptance.',{from_x:z.number().min(0).max(1),from_y:z.number().min(0).max(1),to_x:z.number().min(0).max(1),to_y:z.number().min(0).max(1)},'rig_drag',false);
mcp.registerTool('mixamo_upload_character',{description:'Upload an explicitly requested local FBX/OBJ/ZIP (absolute path, max 128 MiB) through Mixamo’s normal file input. Transfers chunks locally, validates SHA-256, then submits once per request_id. Poll upload_status. This sends the file to Adobe and can replace the active character. Reuse original request_id to recover; never retry an uncertain submission under a new ID.',inputSchema:{file_path:z.string().min(1),request_id:z.string().regex(/^[\w-]{8,80}$/)},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:true}},async args=>{
  try{return {content:[{type:'text',text:JSON.stringify(await uploadFile(call,args))}]};}
  catch(error){return {isError:true,content:[{type:'text',text:error.message}]};}
});
await mcp.connect(new StdioServerTransport());
