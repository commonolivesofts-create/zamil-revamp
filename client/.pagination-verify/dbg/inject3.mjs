const PORT=9333
const targetsRes=await fetch(`http://127.0.0.1:${PORT}/json/list`)
const targets=await targetsRes.json()
const page=targets.find(t=>t.type==='page'&&t.url.includes('pagination-audit'))||targets.find(t=>t.type==='page')
const ws=new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej})
let id=0; const pending=new Map()
ws.onmessage=(e)=>{const m=JSON.parse(e.data); if(m.id&&pending.has(m.id)){pending.get(m.id)(m); pending.delete(m.id)}}
const send=(method,params={})=>new Promise(r=>{const i=++id; pending.set(i,r); ws.send(JSON.stringify({id:i,method,params}))})
const EXPR = `(()=>{try{const root=document.getElementById('root');const cs=getComputedStyle(root);const sheets=[...document.querySelectorAll('*')].filter(e=>{const c=String(e.className||'');return c.includes('-print')&&e.getBoundingClientRect().height>100&&c.split(' ')[0].endsWith('-print')}).map(e=>({cls:String(e.className).split(' ')[0],h:Math.round(e.getBoundingClientRect().height)})).slice(0,3);return {docScrollH:document.documentElement.scrollHeight,rootMinH:cs.minHeight,rootH:Math.round(root.getBoundingClientRect().height),sheets}}catch(e){return {err:String(e)}}})()`
for(const doc of ['requisition','orientation','clearance']){
  await send('Page.navigate',{url:`http://localhost:8791/pagination-audit.html?doc=${doc}&scenario=normal&lang=en&v=${Date.now()}`})
  await new Promise(r=>setTimeout(r,2000))
  await send('Runtime.evaluate',{expression:`(()=>{const s=document.createElement('style');s.textContent='#root{min-height:100vh}';document.head.appendChild(s);return 'ok'})()`,returnByValue:true})
  await send('Emulation.setEmulatedMedia',{media:'print'})
  await new Promise(r=>setTimeout(r,500))
  const info=await send('Runtime.evaluate',{expression:EXPR,returnByValue:true})
  const v=info.result&&info.result.result?info.result.result.value:info
  console.log('INJ',doc,JSON.stringify(v))
  await send('Emulation.setEmulatedMedia',{media:''})
}
ws.close(); process.exit(0)
