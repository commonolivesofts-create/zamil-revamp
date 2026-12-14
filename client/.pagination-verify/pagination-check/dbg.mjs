const j = await (await fetch('http://127.0.0.1:9333/json/list')).json();
console.log(j.filter(t=>t.type==='page').map(t=>t.url).join('\n'));
