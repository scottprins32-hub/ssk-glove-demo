/* Installed only in SSK product896372573. Only the verified CCV checkout destination is sent to the merchant. */
(()=>{
 const BUILDER='https://ssk-glove-configurator-da8db964.base44.app',SHOP=location.origin;
 const shopOrigins=new Set(['https://sskeurope.ccvshop.nl','https://shop.sskeurope.com']);
 const section=document.getElementById('ssk-custom-builder'),frame=document.getElementById('ssk-custom-builder-frame');
 if(!shopOrigins.has(SHOP)||!section||!frame||frame.dataset.mounted)return;
 frame.dataset.mounted='true';
 const legacy=document.querySelector('.product__content-top');
 if(legacy&&legacy.contains(section)) {legacy.before(section);legacy.hidden=true;legacy.style.display='none';}
 section.style.cssText='display:block;width:100%;margin:24px 0 36px;';
 frame.style.cssText='display:block;width:100%;height:calc(100svh - 132px);min-height:680px;max-height:1050px;border:1px solid #d8d8d8;border-radius:6px;background:#f7f7f7;';
 const phone=window.matchMedia('(max-width: 700px) and (orientation: portrait), (max-width: 1050px) and (max-height: 620px) and (orientation: landscape)');
 // On the product builder, let the shop header leave the viewport so it
 // does not cover the canvas or angle controls inside the mobile iframe.
 const header=document.getElementById('navbar__scroll')?.closest('header');
 const headerPosition=header?.style.position||'',headerTop=header?.style.top||'';
 const sizeFrame=()=>{
  frame.style.height=phone.matches?'100dvh':'calc(100svh - 132px)';
  frame.style.minHeight=phone.matches?'0':'680px';
  if(header){
   header.style.position=phone.matches?'relative':headerPosition;
   header.style.top=phone.matches?'auto':headerTop;
  }
 };
 sizeFrame();
 phone.addEventListener('change',sizeFrame);
 window.addEventListener('message',event=>{
  if(event.origin!==BUILDER||event.source!==frame.contentWindow||event.data?.type!=='ssk:checkout'||typeof event.data.url!=='string')return;
  let url;try{url=new URL(event.data.url);}catch{return;}
  if(url.origin!==SHOP||url.username||url.password||url.pathname!=='/website/index.php'||!['WebShopOneStepCheckout','WebShopBasket'].includes(url.searchParams.get('Show'))||!url.searchParams.get('OrderId'))return;
  location.assign(url.href);
 });
})();
