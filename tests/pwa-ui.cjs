const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
let pw;try{pw=require('playwright');}catch{pw=require(path.join(require('node:os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));}
const root=path.resolve(__dirname,'..'),tmp=path.join(root,'tmp'),profile=path.join(tmp,'pwa-profile'),qa=path.join(tmp,'qa');
fs.mkdirSync(tmp,{recursive:true});fs.mkdirSync(qa,{recursive:true});
if(fs.existsSync(profile))fs.renameSync(profile,profile+'-previous-'+Date.now());
let revision='base',disconnected=false,count=0,context;
const check=(value,label)=>{assert.ok(value,label);count++;};
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{
 if(disconnected){req.socket.destroy();return;}
 const url=new URL(req.url,'http://localhost');
 if(!url.pathname.startsWith('/zsd/')){res.writeHead(404);res.end();return;}
 const rel=decodeURIComponent(url.pathname.slice(5))||'index.html',file=path.resolve(root,rel);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
 let body=fs.readFileSync(file);
 if(rel==='sw.js'&&revision==='next')body=Buffer.from(body.toString().replace(/const CACHE=PREFIX\+'[^']+';/,"const CACHE=PREFIX+'test-update-version';"));
 res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url=`http://127.0.0.1:${server.address().port}/zsd/`;
 const options={headless:true,executablePath:process.env.ZSD_CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',viewport:{width:1440,height:1100}};
 try{
  context=await pw.chromium.launchPersistentContext(profile,options);
  let page=context.pages()[0]||await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  check((await page.locator('#offlineStatus').innerText()).includes('готово'),'offline readiness reflects installed cache');
  check(await page.locator('#calendarPanel #start').count()===1&&await page.locator('#settingsForm #start').count()===0,'period is part of calendar');
  check(await page.locator('#calendarPanel #weekdays').count()===1&&await page.locator('#calendarPanel #chooseThirtyDays').count()===1,'schedule and thirty days are next to calendar');
  check(!(await page.locator('body').innerText()).includes('зсд'),'abbreviation is uppercase throughout visible page');
  const cdp=await context.newCDPSession(page);await cdp.send('Page.enable');
  const manifest=await cdp.send('Page.getAppManifest');check(manifest.errors.length===0&&JSON.parse(manifest.data).scope==='./','manifest supports GitHub Pages subdirectory');
  const installability=await cdp.send('Page.getInstallabilityErrors');check(installability.installabilityErrors.length===0,'normal Chrome profile meets installability criteria: '+JSON.stringify(installability.installabilityErrors));
  const change=async(id,value)=>{await page.locator('#'+id).fill(value);await page.locator('#'+id).dispatchEvent('change');};
  await change('outboundTime','06:50');await page.locator('#chooseThirtyDays').click();
  check(await page.locator('#end').inputValue()==='2027-01-09'&&(await page.locator('#calendarPeriodSummary').innerText()).includes('30 дней'),'moved controls drive the calendar');
  await page.locator('#browse-0-from').selectOption('south');await page.locator('#browse-0-to').selectOption('shkip');
  await page.locator('[data-day="2026-12-14"]').click();await page.locator('#trip-0-time').fill('08:15');await page.locator('#dayForm [type="submit"]').click();
  const key='zsd-winter-calculator-1',before=await page.evaluate(k=>localStorage.getItem(k),key);
  disconnected=true;await context.setOffline(true);await page.reload();
  check(await page.evaluate(async()=>{try{await fetch('uncached-network-probe',{cache:'no-store'});return false;}catch{return true;}}),'uncached network request really fails');
  check(await page.locator('#outboundTime').inputValue()==='06:50'&&await page.locator('#browse-0-from').inputValue()==='south','offline reload keeps settings and comparison');
  await page.screenshot({path:path.join(qa,'pwa-desktop.png'),fullPage:true});
  await context.close();context=null;
  context=await pw.chromium.launchPersistentContext(profile,{...options,offline:true});
  page=context.pages()[0]||await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url+'?from=home');
  check(await page.evaluate(async()=>{try{await fetch('uncached-cold-probe',{cache:'no-store'});return false;}catch{return true;}}),'cold browser cannot reach origin');
  check(await page.locator('#outboundTime').inputValue()==='06:50','cold offline launch retains local settings');
  check(await page.evaluate(k=>localStorage.getItem(k),key)===before,'cold offline launch preserves entire saved state');
  await page.locator('[data-day="2026-12-14"]').click();check(await page.locator('#trip-0-time').inputValue()==='08:15','cold launch preserves custom day');await page.locator('#closeDay').click();
  disconnected=false;await context.setOffline(false);revision='next';
  await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
  await page.waitForFunction(()=>!document.getElementById('updateApp').hidden);
  check((await page.locator('#updateApp').innerText()).includes('обновить'),'new worker waits for explicit update');
  const reload=page.waitForEvent('load');await page.locator('#updateApp').click();await reload;
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  check(await page.evaluate(k=>localStorage.getItem(k),key)===before,'app update never clears settings');
  const names=await page.evaluate(()=>caches.keys());check(names.filter(n=>n.startsWith('zsd-app:/zsd/:')).length===1&&names[0].endsWith('test-update-version'),'update replaces only its old app cache');
  disconnected=true;await context.setOffline(true);await page.reload();check(await page.locator('#outboundTime').inputValue()==='06:50','updated app works offline');
  await page.setViewportSize({width:390,height:844});
  await page.locator('#calendarPanel').screenshot({path:path.join(qa,'pwa-calendar-mobile.png')});
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'combined calendar fits phone width');
  await page.locator('#installHelp > summary').click();await page.locator('.app-notice').screenshot({path:path.join(qa,'pwa-help-mobile.png')});
  check(errors.length===0,'no browser errors: '+errors.join('; '));
  console.log(count+' persistent PWA checks passed; normal Chrome installability, cold offline launch, update retention');
 }finally{if(context)await context.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e.stack);process.exit(1);});
