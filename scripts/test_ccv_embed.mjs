import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import vm from 'node:vm';
import {trustedEmbed,navigateCheckout} from '../glove_builder/customiser/embed-context.js';
const SHOP='https://sskeurope.ccvshop.nl',BUILDER='https://ssk-glove-configurator-da8db964.base44.app';
async function framedContext(dev,referrer,ancestors) {
 const document={body:{},documentElement:{dataset:{},replaceChildren(){document.body=null;}}};
 document.referrer=referrer;
 const location={origin:BUILDER,ancestorOrigins:ancestors};
 const window={parent:{},document,location};
 const source=(await readFile(new URL('../glove_builder/customiser/embed-context.js',import.meta.url),'utf8'))
  .replace(/^export /gm,'').replace('import.meta.env?.DEV',String(dev));
 return {document,run:()=>vm.runInNewContext(source,{window,document,location,URL})};
}
test('development iframe preserves the body and the standalone configurator header',async()=>{
 const {document,run}=await framedContext(true,'https://app.base44.com/', ['https://app.base44.com']);
 const body=document.body;
 assert.doesNotThrow(run);assert.equal(document.body,body);
 assert.equal(document.documentElement.dataset.embedded,undefined);
});
test('production and raw static packages still reject non-merchant frames',async()=>{
 for(const dev of [false,undefined])for(const origin of ['https://app.base44.com','https://evil.test']) {
  const {run}=await framedContext(dev,origin+'/?preview=1',[origin]);
  assert.throws(run,/This configurator can only be embedded by SSK Europe/);
 }
});
test('production merchant framing still applies the embedded layout',async()=>{
 const {document,run}=await framedContext(false,SHOP+'/',[SHOP]);
 assert.doesNotThrow(run);assert.ok(document.body);
 assert.equal(document.documentElement.dataset.embedded,'true');
});
test('only SSK or the builder may frame the builder, including all ancestors',()=>{
 assert.equal(trustedEmbed(SHOP+'/SSK-Custom-Glove',[SHOP],BUILDER),true);
 for(const [ref,ancestors] of [['',[]],['https://evil.test',[SHOP]],[SHOP,[SHOP,'https://evil.test']]])assert.equal(trustedEmbed(ref,ancestors,BUILDER),false);
});
test('embedded checkout asks only its trusted merchant parent to navigate',()=>{
 const messages=[],assignments=[],parent={postMessage:(...x)=>messages.push(x)};
 navigateCheckout(SHOP+'/website/index.php?Show=WebShopOneStepCheckout&OrderId=example',{parent,document:{referrer:SHOP+'/SSK-Custom-Glove'},location:{origin:BUILDER,ancestorOrigins:[SHOP],assign:x=>assignments.push(x)}});
 assert.equal(messages[0][1],SHOP);assert.equal(messages[0][0].type,'ssk:checkout');assert.equal(assignments.length,0);
 assert.throws(()=>navigateCheckout('https://evil.test'));
});
test('merchant ignores messages from other frames/origins and unsafe checkout destinations',async()=>{
 const assignments=[],frame={dataset:{},style:{},contentWindow:{}},section={style:{}};let receive,resize;
 const header={style:{position:'sticky',top:'-40px'}},nav={closest:()=>header};
 const phone={matches:false,addEventListener:(event,handler)=>{assert.equal(event,'change');resize=handler;}};
 const context={location:{origin:SHOP,assign:url=>assignments.push(url)},document:{getElementById:id=>id==='navbar__scroll'?nav:id.endsWith('-frame')?frame:section,querySelector:()=>null},window:{matchMedia:()=>phone,addEventListener:(event,handler)=>receive=handler},URL};
 vm.runInNewContext(await readFile(new URL('../glove_builder/customiser/shop-embed.js',import.meta.url),'utf8'),context);
 assert.equal(frame.style.minHeight,'680px');
 phone.matches=true;resize();assert.equal(frame.style.height,'100dvh');assert.equal(frame.style.minHeight,'0');
 assert.deepEqual(header.style,{position:'relative',top:'auto'});
 phone.matches=false;resize();assert.deepEqual(header.style,{position:'sticky',top:'-40px'});
 const valid={origin:BUILDER,source:frame.contentWindow,data:{type:'ssk:checkout',url:SHOP+'/website/index.php?Show=WebShopOneStepCheckout&OrderId=abc'}};
 for(const bad of [{...valid,origin:'https://evil.test'},{...valid,source:{}},{...valid,data:{...valid.data,url:'https://evil.test/'}},{...valid,data:{...valid.data,url:SHOP+'/other'}}])receive(bad);
 assert.equal(assignments.length,0);receive(valid);assert.equal(assignments.length,1);
 receive({...valid,data:{...valid.data,url:SHOP+'/website/index.php?Show=WebShopBasket&OrderId=abc'}});assert.equal(assignments.length,2);
});

test('same-origin preview parents navigate the top document without a dropped message',()=>{
 const assigned=[];const win={parent:{postMessage(){},location:{origin:BUILDER,assign:url=>assigned.push(url)}},document:{referrer:BUILDER+'/'},location:{origin:BUILDER,ancestorOrigins:[BUILDER]}};
 navigateCheckout(SHOP+'/website/index.php?Show=WebShopOneStepCheckout&OrderId=abc',win);assert.equal(assigned.length,1);
});

test('internal iframe navigation keeps checkout addressed to SHOP when referrer becomes BUILDER',()=>{
 const messages=[],win={parent:{postMessage:(...args)=>messages.push(args)},document:{referrer:BUILDER+'/index.html'},location:{origin:BUILDER,ancestorOrigins:[SHOP]}};
 navigateCheckout(SHOP+'/website/index.php?Show=WebShopOneStepCheckout&OrderId=abc',win);assert.equal(messages[0][1],SHOP);
});
test('checkout on the branded storefront retains the exact CCV order key',()=>{
 const branded='https://shop.sskeurope.com',messages=[];
 const path='/website/index.php?Show=WebShopOneStepCheckout&OrderId=abc%2F123';
 const win={parent:{postMessage:(...args)=>messages.push(args)},document:{referrer:BUILDER+'/index.html'},location:{origin:BUILDER,ancestorOrigins:[branded]}};
 assert.equal(trustedEmbed(branded+'/',[branded],BUILDER),true);
 navigateCheckout(SHOP+path,win);
 assert.equal(messages[0][1],branded);
 assert.equal(messages[0][0].url,branded+path);
 const assigned=[];
 const standalone={location:{assign:url=>assigned.push(url)},sessionStorage:{getItem:()=> 'branded'}};
 standalone.parent=standalone;
 navigateCheckout(SHOP+path,standalone);
 assert.deepEqual(assigned,[branded+path]);
});
