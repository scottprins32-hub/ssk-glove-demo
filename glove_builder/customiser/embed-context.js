const SHOP_ORIGIN='https://sskeurope.ccvshop.nl';
const BRANDED_SHOP='https://shop.sskeurope.com';
const shops=new Set([SHOP_ORIGIN,BRANDED_SHOP]);
export function trustedEmbed(referrer,ancestors,selfOrigin) {
  let parent;try{parent=new URL(referrer).origin;}catch{return false;}
  const allowed=new Set([...shops,selfOrigin]);
  return allowed.has(parent)&&Array.from(ancestors||[]).every(origin=>allowed.has(origin));
}
export function navigateCheckout(url,win=window) {
  const target=new URL(url);
  if(!shops.has(target.origin)||target.username||target.password)throw Error('invalid_checkout_response');
  if(win.parent!==win&&trustedEmbed(win.document.referrer,win.location.ancestorOrigins,win.location.origin)) {
    // The referrer can become the configurator after internal navigation.
    const referrer=new URL(win.document.referrer).origin;
    const parent=win.location.ancestorOrigins?.[0];
    const merchant=shops.has(parent)?parent:shops.has(referrer)?referrer:target.origin;
    target.hostname=new URL(merchant).hostname;
    win.parent.postMessage({type:'ssk:checkout',url:target.href},merchant);
    try {if(win.parent.location?.origin===win.location.origin)win.parent.location.assign(target.href);}catch{}
    return;
  }
  try {
    if(win.sessionStorage?.getItem('ssk-checkout-host')==='branded') target.hostname=new URL(BRANDED_SHOP).hostname;
  } catch { /* The checkout still works with the address returned by CCV. */ }
  win.location.assign(target.href);
}
if(typeof window!=='undefined'&&window.parent===window&&new URLSearchParams(location.search).get('shop')==='ssk') {
  try {window.sessionStorage.setItem('ssk-checkout-host','branded');}catch{ /* Optional. */ }
}
// The editor is a development iframe, not a merchant embed. Its document must
// stay intact for the preview's body observer. Raw static/production packages
// have no development flag, so they keep the full merchant-only policy.
if(typeof window!=='undefined'&&window.parent!==window&&import.meta.env?.DEV!==true) {
  if(!trustedEmbed(document.referrer,location.ancestorOrigins,location.origin)) {
    document.documentElement.replaceChildren();
    throw Error('This configurator can only be embedded by SSK Europe.');
  }
  document.documentElement.dataset.embedded='true';
}
