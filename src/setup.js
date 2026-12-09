import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';

const destination = fileURLToPath(new URL('../extension-local/', import.meta.url));
mkdirSync(destination, { recursive: true });
cpSync(new URL('../extension/', import.meta.url), destination, { recursive: true });
writeFileSync(new URL('../extension-local/config.js', import.meta.url), `globalThis.MIXAMO_BRIDGE_CONFIG = ${JSON.stringify(config())};\n`);
console.log(`Load this folder as an unpacked Chrome extension:\n${destination}`);
console.log('The generated config is machine-local and excluded from git.');
