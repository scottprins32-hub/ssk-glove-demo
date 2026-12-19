// Serve dist locally. Supply Playwright through NODE_PATH if needed.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const site=process.env.BASE_URL||'http://127.0.0.1:53722/';
const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM});
const snapshots=new Map();
let offline=true;
async function session(){
  const ctx=await browser.newContext({locale:'nl-NL',viewport:{width:1440,height:940}});
  await ctx.route('**/functions/glove-share',route=>{
    if(offline)return route.fulfill({status:503,json:{}});
    const {lookup,action,payload}=route.request().postDataJSON();
    if(action==='save')snapshots.set(lookup,{payload,expires:new Date(Date.now()+86400000).toISOString()});
    return route.fulfill({json:snapshots.get(lookup)});
  });
  const page=await ctx.newPage();
  await page.goto(site);
  return page;
}
const fields=page=>page.locator('#body input[maxlength="18"],#body input[maxlength="2"]');
async function make(page){
  await page.locator('#ssk-create').click();
  const id=await page.locator('#ssk-result').inputValue();
  assert.match(id,/^SSKD-(?:[A-Z0-9]{4}-){3}[A-Z0-9]{4}$/);
  await page.locator('.ssk-close').click();
  return id;
}
try{
  const p=await session();
  await p.locator('#share').click();
  await p.locator('#ssk-create').click();
  await p.waitForFunction(()=>document.querySelector('.ssk-message')?.textContent&&document.querySelector('#ssk-create:enabled'));
  assert.equal(await p.locator('#ssk-result').count(),0);
  assert.doesNotMatch(await p.locator('.ssk-share').innerText(),/lange link|zonder deelcode/i);
  offline=false;
  const blank=await make(p);
  await p.locator('#steps button').nth(5).click();
  const expected=['Test Duim','08','Test Pink'];
  for(const [i,text] of expected.entries())await fields(p).nth(i).fill(text);
  await p.locator('#share').click();
  const id=await make(p);
  assert.notEqual(id,blank);
  assert.equal(snapshots.size,2);
  const q=await session();
  const details=q.locator('details:has(.hero-open)');
  await q.locator('.hero-open input').waitFor({state:'attached'});
  if(await details.count()&&!await details.evaluate(e=>e.open))await details.locator('summary').click();
  await q.locator('.hero-open input').fill(id);
  await q.locator('.hero-open button').click();
  await q.locator('#ssk-review-share').click();
  assert.equal(await q.locator('#ssk-result').inputValue(),id);
  await q.locator('.ssk-close').click();
  await q.locator('#steps button').nth(5).click();
  await fields(q).first().waitFor();
  assert.deepEqual(await fields(q).evaluateAll(nodes=>nodes.map(e=>e.value)),expected);
  console.log('PASS short-only sharing, service failure, edits and fresh-session embroidery');
}finally{await browser.close()}
