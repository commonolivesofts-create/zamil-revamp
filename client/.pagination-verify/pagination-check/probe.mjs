const j = await (await fetch('http://127.0.0.1:9333/json/list')).json();
const p = j.find(t => t.type === 'page' && t.url.includes('pagination-audit')) || j.find(t => t.type === 'page');
const ws = new WebSocket(p.webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map();
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    console.log('EXC', (d.exception && d.exception.description) || d.text);
  }
};
const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
for (const spec of process.argv.slice(2)) {
  await send('Page.navigate', { url: `http://localhost:8791/pagination-audit.html?${spec}&t=${Date.now()}` });
  await new Promise(r => setTimeout(r, 3000));
  const r = await send('Runtime.evaluate', { expression: `JSON.stringify({aud:window.__AUDIT__||null, rootLen:(document.getElementById('root')||{innerHTML:''}).innerHTML.length})`, returnByValue: true });
  console.log(spec, '=>', r.result?.result?.value);
}
ws.close(); process.exit(0);
