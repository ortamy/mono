const { chromium } = require('playwright');
(async()=>{
  const b = await chromium.launch();
  const p = await (await b.newContext({viewport:{width:1280,height:1000}})).newPage();
  await p.goto('http://localhost:3000/network-preview/', {waitUntil:'load', timeout:120000});
  await p.waitForSelector('button[aria-label^="Запустить агента"]');
  await p.waitForTimeout(1600);
  console.log(JSON.stringify(await p.evaluate(()=>{
    const group = document.querySelector('[role="group"]');
    const stage = group.parentElement;
    const sr = stage.getBoundingClientRect();
    const cards = [...document.querySelectorAll('button[aria-label^="Запустить агента"]')].filter(x=>x.offsetWidth===160);
    const bad = cards.map(c=>{const r=c.getBoundingClientRect(); return {n:c.getAttribute('aria-label'), l:+(r.x-sr.x).toFixed(2), t:+(r.y-sr.y).toFixed(2), r:+(sr.x+sr.width-(r.x+r.width)).toFixed(2), b:+(sr.y+sr.height-(r.y+r.height)).toFixed(2)};}).filter(v=>v.l<-1||v.t<-1||v.r<-1||v.b<-1);
    return {stage:{x:sr.x,y:sr.y,w:sr.width,h:sr.height}, badCount:bad.length, bad, first:cards.length ? (()=>{const r=cards[0].getBoundingClientRect();return {w:r.width,h:r.height};})() : null};
  }), null, 1));
  await b.close();
})();
