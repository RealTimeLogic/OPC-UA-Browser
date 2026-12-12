const { spawn } = require('child_process');
const path = require('path');
const config = require('./test-config');

const viteBin = path.join(path.dirname(require.resolve('vite/package.json')), 'bin', 'vite.js');

const resolveLuaPath = (relativePath) => path.join(__dirname, relativePath);

const env = {
  ...process.env,
  LUA_PATH: `${resolveLuaPath('../../lua/?.lua')};${resolveLuaPath('../../?.lua')}`,
  LUA_CPATH: `${resolveLuaPath('../../bin/?.so')}`,
};

let makoProcess;
let viteProcess;
let exiting = false;

function stopProcess(child) {
  if (child && child.exitCode === null && child.signalCode === null) {
    child.kill('SIGTERM');
  }
}

function cleanupAndExit(code = 0) {
  if (exiting) return;
  exiting = true;
  process.exitCode = code;
  console.log('[DevServer] Cleaning up child processes...');
  stopProcess(viteProcess);
  stopProcess(makoProcess);

  const forceExit = setTimeout(() => process.exit(code), 1000);
  forceExit.unref();
}

function handleChild(child, name) {
  child.on('error', error => {
    console.error(`[DevServer] Failed to start ${name}:`, error);
    cleanupAndExit(1);
  });
  child.on('exit', (code, signal) => {
    console.log(`[DevServer] ${name} exited with code ${code}, signal ${signal}`);
    if (!exiting) cleanupAndExit(code || 1);
  });
}

function main() {
  console.log(`[DevServer] Starting Mako server using binary: ${config.makoBinary}`);
  makoProcess = spawn(
    config.makoBinary,
    ['-c', 'mako.conf', '-l::public', `-lserver::${path.resolve(__dirname, '../opcua-server')}`],
    { env, stdio: 'inherit' }
  );
  handleChild(makoProcess, 'Mako');

  console.log('[DevServer] Starting Vite dev server...');
  viteProcess = spawn(process.execPath, [viteBin], { stdio: 'inherit' });
  handleChild(viteProcess, 'Vite');
}

process.on('SIGINT', () => cleanupAndExit(0));
process.on('SIGTERM', () => cleanupAndExit(0));

main();
