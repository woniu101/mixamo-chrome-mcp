import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

export function config() {
  const dir = process.env.MIXAMO_BRIDGE_CONFIG_DIR || join(process.env.LOCALAPPDATA || join(homedir(), '.config'), 'MixamoChromeMCP');
  const file = join(dir, 'config.json');
  mkdirSync(dir, { recursive: true });
  try { return JSON.parse(readFileSync(file, 'utf8')); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const value = { port: 18767, token: randomBytes(32).toString('hex') };
    writeFileSync(file, JSON.stringify(value, null, 2), { mode: 0o600, flag: 'wx' });
    return value;
  }
}
