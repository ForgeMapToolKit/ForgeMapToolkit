// pnpm run electron:dev — the renderer from Vite with hot reload, inside
// Electron. Starts Vite through its own API on the port electron/main.js
// loads (electron/dev-server.js), waits until it listens, then runs
// Electron with NODE_ENV=development. Closing the app stops Vite; Ctrl+C
// stops both.
//
// Replaces `concurrently` + `wait-on` + `cross-env`, which did the same
// three steps through three packages.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createServer } from 'vite';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { DEV_PORT } = require('../electron/dev-server.js');
const electronBinary = require('electron'); // the package exports the binary's path

const server = await createServer({ root, configFile: resolve(root, 'vite.config.js') });
await server.listen(DEV_PORT);
server.printUrls();

const app = spawn(electronBinary, ['.', ...process.argv.slice(2)], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'development' },
});

let stopping = false;
async function stop(code) {
  if (stopping) return;
  stopping = true;
  if (app.exitCode === null) app.kill();
  await server.close();
  process.exit(code);
}

app.on('exit', (code) => stop(code ?? 0));
process.on('SIGINT', () => stop(130));
process.on('SIGTERM', () => stop(143));
