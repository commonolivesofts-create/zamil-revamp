import { writeFileSync } from 'node:fs';
const j = await (await fetch('http://127.0.0.1:9333/json/list')).json();
const p = j.find(t => t.type === 'page');
const ws = new WebSocket(p.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Page.enable'); await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
for (const spec of process.argv.slice(2)) {
  const [q, name] = spec.split('|');
  await send('Page.navigate', { url: `http://localhost:8791/pagination-audit.html?${q}&t=${Date.now()}` });
  await new Promise(r => setTimeout(r, 2500));
  await send('Emulation.setEmulatedMedia', { media: 'print' });
  await new Promise(r => setTimeout(r, 500));
  await send('Emulation.setDeviceMetricsOverride', { width: 800, height: 1200, deviceScaleFactor: 1, mobile: false });
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  writeFileSync(`${name}.png`, Buffer.from(shot.result.data, 'base64'));
  await send('Emulation.clearDeviceMetricsOverride');
  console.log('shot', name);
}
ws.close(); process.exit(0);
