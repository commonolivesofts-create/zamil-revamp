// Launch headless Chrome via node spawn (proven pattern from logo session).
import { spawn } from 'node:child_process';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const args = [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  '--remote-debugging-port=9333',
  '--user-data-dir=.chrome-pagination-profile',
  '--window-size=1280,900',
  'about:blank',
];
const child = spawn(CHROME, args, { detached: true, stdio: 'ignore' });
child.unref();
console.log('spawned pid', child.pid);
for (let i = 0; i < 15; i++) {
  await new Promise(r => setTimeout(r, 1000));
  try {
    const r = await fetch('http://127.0.0.1:9333/json/version');
    if (r.ok) { console.log('chrome-up', (await r.text()).slice(0, 120)); process.exit(0); }
  } catch {}
}
console.log('chrome-down-after-15s, pid', child.pid);
process.exit(1);
