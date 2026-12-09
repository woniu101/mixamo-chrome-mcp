// Small local diagnostic client. It launches the same MCP stdio entry as Codex.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
const client = new Client({ name: 'mixamo-local-check', version: '0.1.0' });
const transport = new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('./mcp.js', import.meta.url))], stderr: 'inherit' });
try {
  await client.connect(transport);
  const name = process.argv[2];
  if (!name) console.log(JSON.stringify(await client.listTools(), null, 2));
  else console.log(JSON.stringify(await client.callTool({ name, arguments: JSON.parse(process.argv[3] || '{}') }), null, 2));
} finally { await client.close(); }
