import { spawn } from 'node:child_process';
import { writeFileSync, existsSync } from 'node:fs';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9333;
const BASE = 'http://localhost:8791/pagination-audit.html';
const docs = process.argv[2].split(',');
const chrome = { kill(){} }; // reuse already-running Chrome on :9333
async function until(fn, ms=15000){ const t0=Date.now(); while(Date.now()-t0<ms){ try{ const r=await fn(); if(r) return r;}catch{} await new Promise(r=>setTimeout(r,250)); } throw new Error('timeout'); }
try {
  const targets = await until(async()=>{ const r=await fetch(`http://127.0.0.1:${PORT}/json/list`); const j=await r.json(); return j.find(t=>t.type==='page' && t.url.includes('pagination-audit')) || j.find(t=>t.type==='page'); });
  const ws = new WebSocket(targets.webSocketDebuggerUrl);
  await new Promise((res,rej)=>{ ws.onopen=res; ws.onerror=rej; });
  let id=0; const pending=new Map();
  const send=(method,params={})=>new Promise((res,rej)=>{ const i=++id; pending.set(i,{res,rej}); ws.send(JSON.stringify({id:i,method,params})); });
  ws.onmessage=(ev)=>{ const m=JSON.parse(ev.data); if(m.id&&pending.has(m.id)){ const p=pending.get(m.id); pending.delete(m.id); m.error?p.rej(new Error(JSON.stringify(m.error))):p.res(m.result); } };
  await send('Page.enable'); await send('Runtime.enable');
  for (const spec of docs) {
    const [doc, scenario='normal', lang='en'] = spec.split(':');
    const url = `${BASE}?doc=${doc}&scenario=${scenario}&lang=${lang}`;
    await send('Page.navigate',{url});
    await until(async()=>{ const r=await send('Runtime.evaluate',{expression:`document.readyState==='complete' && !!window.__AUDIT__ && !!document.querySelector('img[src*="zamil-logo"]')`, returnByValue:true}); return r.result.value; });
    await new Promise(r=>setTimeout(r,700));
    const info = await send('Runtime.evaluate',{expression:`(()=>{const img=document.querySelector('img[src*="zamil-logo"]'); const aud=window.__AUDIT__; if(!img) return {doc:${JSON.stringify(doc)}, logo:false, aud}; const r=img.getBoundingClientRect(); return {doc:${JSON.stringify(doc)}, logo:true, src:img.src.split('/').pop(), natW:img.naturalWidth, natH:img.naturalHeight, w:Math.round(r.width), h:Math.round(r.height), complete:img.complete, aud};})()`, returnByValue:true});
    console.log(JSON.stringify(info.result.value));
    await send('Emulation.setEmulatedMedia',{media:'print'});
    await new Promise(r=>setTimeout(r,350));
    const shot = await send('Page.captureScreenshot',{format:'png', captureBeyondViewport:false});
    writeFileSync(`client/.pagination-verify/logo-check/${doc}-${scenario}-${lang}.png`, Buffer.from(shot.data,'base64'));
    const pdf = await send('Page.printToPDF',{printBackground:true, preferCSSPageSize:true});
    const buf = Buffer.from(pdf.data,'base64');
    writeFileSync(`client/.pagination-verify/logo-check/${doc}-${scenario}-${lang}.pdf`, buf);
    const pages = (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)||[]).length;
    console.log(JSON.stringify({doc, scenario, lang, pdfPages: pages, pdfKB: Math.round(buf.length/1024)}));
    await send('Emulation.setEmulatedMedia',{media:''});
  }
  ws.close();
} finally { chrome.kill(); }
