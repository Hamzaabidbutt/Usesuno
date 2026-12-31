import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const config=process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote','--single-process']}:{};
const repository=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const root=path.join(repository,'dist'),tools=JSON.parse(fs.readFileSync(path.join(repository,'src/data/tools.json'),'utf8'));
const browser=await chromium.launch({headless:true,...config});
const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true});
const errors=[],mimes={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.xml':'application/xml','.txt':'text/plain'};
await context.route('https://usesuno.test/**',async route=>{
 const u=new URL(route.request().url());let relative=decodeURIComponent(u.pathname).replace(/^\/Usesuno\/?/,'');let f=path.resolve(root,relative);if(!f.startsWith(root+path.sep)&&f!==root)return route.fulfill({status:403,body:'Forbidden'});if(fs.existsSync(f)&&fs.statSync(f).isDirectory())f=path.join(f,'index.html');if(!fs.existsSync(f))return route.fulfill({status:404,body:'Not found'});await route.fulfill({status:200,contentType:mimes[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
});
await context.route(/^(?!https:\/\/usesuno\.test\/).*/,route=>route.abort());
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));const go=async route=>{const r=await page.goto('https://usesuno.test/Usesuno/'+route,{waitUntil:'networkidle'});assert.equal(r.status(),200);await page.waitForFunction(()=>document.fonts.status==='loaded')};
await go('');assert.equal(await page.locator('h1').count(),1);assert.equal(await page.locator('[data-home-group]').count(),4);if(process.env.PREVIEW_DIR){fs.mkdirSync(process.env.PREVIEW_DIR,{recursive:true});await page.screenshot({path:process.env.PREVIEW_DIR+'/home-desktop.png'})}
await go('tools');assert.equal(await page.locator('[data-tool]:visible').count(),36);await page.locator('[data-filter="prompt"]').click();assert.equal(await page.locator('[data-tool]:visible').count(),4);await page.locator('[data-filter="all"]').click();await page.locator('#tool-search').fill('mp3');assert((await page.locator('[data-tool]:visible').count())>0);await page.locator('#tool-search').fill('not-a-real-tool');assert(await page.locator('#empty-tools').isVisible());await page.locator('#clear-tools').click();assert.equal(await page.locator('[data-tool]:visible').count(),36);if(process.env.PREVIEW_DIR)await page.screenshot({path:process.env.PREVIEW_DIR+'/tools-desktop.png'});
await page.locator('#theme-select').selectOption('dark');assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');await page.reload({waitUntil:'networkidle'});assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');await page.locator('#theme-select').selectOption('light');
for(const t of tools){await go('tools/'+t.slug+'/');await page.waitForFunction(()=>document.querySelector('#tool')?.querySelector('input,textarea,select,button'));assert.equal(await page.locator('#tool [role=alert]').filter({hasText:'Unable to initialize'}).count(),0,t.slug);assert.equal(await page.locator('h1').innerText(),t.name,t.slug);assert(await page.locator('#tool input,#tool textarea,#tool select,#tool button').count()>0,t.slug)}
await go('tools/builder/');if(process.env.PREVIEW_DIR)await page.screenshot({path:process.env.PREVIEW_DIR+'/builder-desktop.png'});
await go('tools/parser/');await page.locator('#inspect-data').fill(JSON.stringify({title:'Test fixture',duration:92,tags:'ambient, soft'}));await page.locator('#inspect-run').click();assert((await page.locator('#inspect-output').innerText()).includes('Test fixture'));
await go('tools/profile-downloader/');await page.locator('#inspect-data').fill(JSON.stringify([{title:'A',duration:60,tags:'ambient'},{title:'B',duration:120,tags:'ambient, piano'}]));await page.locator('#inspect-run').click();assert((await page.locator('#inspect-output').innerText()).includes('1:30'));
await page.setViewportSize({width:390,height:844});await go('');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.locator('.menu-toggle').click();assert(await page.locator('#main-nav').isVisible());await page.locator('.menu-toggle').click();if(process.env.PREVIEW_DIR)await page.screenshot({path:process.env.PREVIEW_DIR+'/home-mobile.png'});
await go('tools');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(process.env.PREVIEW_DIR)await page.screenshot({path:process.env.PREVIEW_DIR+'/tools-mobile.png'});
await go('tools/builder/');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(process.env.PREVIEW_DIR)await page.screenshot({path:process.env.PREVIEW_DIR+'/builder-mobile.png'});
assert.deepEqual(errors,[]);console.log('PASS: 36 browser tool mounts, homepage, directory filters/search, dark theme persistence, local metadata import, mobile nav and overflow; no JS errors.');
await browser.close();
