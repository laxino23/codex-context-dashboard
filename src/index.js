// This entry stays at the LaunchAgent's original path across service upgrades.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { bootRelease } from './release.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const installed = process.env.XPC_SERVICE_NAME === 'com.codex.context-dashboard' &&
  root === join(homedir(), '.gemini/antigravity/scratch/codex-context-dashboard/') &&
  process.argv.length === 2;
const release = installed ? bootRelease(root) : null;
const entry = join(release?.directory ?? root, 'src/service.js');
const { start } = await import(pathToFileURL(entry));
await start(release);
