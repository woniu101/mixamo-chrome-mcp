// Small local diagnostic client. It launches the same MCP stdio entry as Codex.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import { writeFile } from 'node:fs/promises';
const client = new Client({ name: 'mixamo-local-check', version: '0.1.0' });
const transport = new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('./mcp.js', import.meta.url))], stderr: 'inherit' });
try {
  await client.connect(transport);
  const name = process.argv[2];
  if (!name) console.log(JSON.stringify(await client.listTools(), null, 2));
  else {
    const result=await client.callTool({ name, arguments: JSON.parse(process.argv[3] || '{}') });
    const image=result.content?.find(x=>x.type==='image');
    if(image){
      if(!process.argv[4])throw new Error('Supply an output PNG path as the fourth argument; image data is never printed.');
      await writeFile(process.argv[4],Buffer.from(image.data,'base64'));
      console.log(JSON.stringify({saved:process.argv[4]}));
    }else console.log(JSON.stringify(result,null,2));
  }
} finally { await client.close(); }
