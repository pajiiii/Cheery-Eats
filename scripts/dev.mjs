import { spawn } from 'node:child_process';

const ports = [5173, 5174, 5175];
const paths = ['customer-web', 'merchant-web', 'rider-app'];
const processes = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of processes) if (child.exitCode === null) child.kill();
}
function run(args, cwd) {
  const child = spawn(process.execPath, args, { cwd, stdio: 'inherit' });
  processes.push(child);
  child.on('error', error => {
    console.error(error.message);
    stop(1);
  });
  child.on('exit', code => stop(code || 0));
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
process.on('disconnect', () => stop(0));
run(['apps/api-server/src/server.js'], new URL('../', import.meta.url));
paths.forEach((name, index) => {
  run(['../../node_modules/vite/bin/vite.js', '--port', String(ports[index]), '--strictPort'], new URL('../apps/' + name + '/', import.meta.url));
});
