import { spawn } from 'node:child_process';
import process from 'node:process';

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const services = [
  ['backend', ['--prefix', 'backend', 'start']],
  ['frontend', ['--prefix', 'frontend', 'run', 'dev', '--', '--host', '127.0.0.1']]
];

let stopping = false;
const children = services.map(([name, args]) => {
  const child = spawn(npm, args, { stdio: 'inherit', shell: process.platform === 'win32' });
  child.on('error', error => {
    console.error(`${name} could not start: ${error.message}`);
    shutdown(1);
  });
  child.on('exit', (code, signal) => {
    if (stopping) return;
    if (code !== 0) console.error(`${name} exited${signal ? ` after ${signal}` : ` with code ${code}`}.`);
    shutdown(code || 1);
  });
  return child;
});

function shutdown(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;
  for (const child of children) if (!child.killed) child.kill('SIGTERM');
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
