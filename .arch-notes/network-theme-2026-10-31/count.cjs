const fs=require('fs');
const { chromium } = require('playwright');
function env(){const r=fs.readFileSync('.env.local','utf8');const o={};for(const l of r.split(/\r?\n/)){const i=l.indexOf('=');if(i>0)o[l.slice(0,i).trim()]=l.slice(i+1).trim();}return o;}
(async()=>{
  const e=env();
  const b=await chromium.launch(); const c=await b.newContext({viewport:{width:1440,height:1000}}); const p=await c.newPage();
  p.setDefaultTimeout(30000);
  await p.goto('http://localhost:3101/admin/login/', {waitUntil:'load', timeout:60000});
  await p.fill('input[name="login"]', e.ADMIN_LOGIN);
  await p.fill('input[name="password"]', e.ADMIN_PASSWORD);
  const respPromise = p.waitForResponse(r=>r.url().includes('/api/admin/session')&&r.request().method()==='POST');
  await p.click('button[type="submit"]');
  const resp = await respPromise.catch(()=>null);
  console.log('login status', resp ? resp.status() : 'none');
  await p.waitForTimeout(1500);
  console.log('url', p.url());
  const api = await p.request.get('http://localhost:3101/api/admin/agents/');
  console.log('agents status', api.status());
  const body = await api.json().catch(()=>null);
  const agents = body && body.agents ? body.agents : [];
  console.log('agents count', agents.length);
  if (agents.length) console.log('sample', JSON.stringify(agents.slice(0,3).map(a=>({name:a.name,type:a.agentType,priority:a.priority,runs:a.runsCount,last:a.lastRunAt})),null,1));
  console.log('by type', agents.reduce((m,a)=>(m[a.agentType]=(m[a.agentType]||0)+1,m),{}));
  await b.close();
})().catch(e=>{console.error('ERR',e.message);process.exit(1);});
