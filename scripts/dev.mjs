import { spawn } from 'node:child_process';

const npm = process.env.npm_execpath;
const services = ['api', 'dashboard', 'products', 'checkout', 'host'];
const children = services.map((service) => spawn(process.execPath, [npm, 'run', `dev:${service}`], {
  stdio: 'inherit',
  detached: process.platform !== 'win32',
}));

let stopping = false;
function stop(exitCode) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) continue;
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
    } else {
      try { process.kill(-child.pid, 'SIGTERM'); } catch (error) {
        if (error.code !== 'ESRCH') console.error(error);
      }
    }
  }
  process.exitCode = exitCode;
}

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(0));
children.forEach((child, index) => {
  child.on('error', (error) => {
    console.error(`Could not start ${services[index]}`, error);
    stop(1);
  });
  child.on('exit', (code) => {
    if (!stopping) console.error(`${services[index]} exited`);
    stop(code || 1);
  });
});
