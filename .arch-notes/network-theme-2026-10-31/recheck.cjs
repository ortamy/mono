const { chromium } = require('playwright');
(async()=>{
  const b = await chromium.launch();
  const c = await b.newContext({viewport:{width:1280,height:900}});
  const p = await c.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', e=>console.log('PAGEERROR', e.message.slice(0,200)));
  p.on('crash', ()=>console.log('PAGE CRASH'));
  console.log('open preview');
  await p.goto('http://localhost:3101/network-preview/', {waitUntil:'load', timeout:60000});
  await p.waitForTimeout(1200);
  console.log('eval', await p.evaluate(()=>1+1));
  console.log('cards', await p.evaluate(()=>document.querySelectorAll('button[aria-label^="Запустить агента"]').length));
  await p.screenshot({path:'.arch-notes/network-theme-2026-10-31/preview-recheck.png'});
  console.log('shot ok');
  await b.close();
})().catch(e=>{console.error('ERR', e.message); process.exit(1);});
