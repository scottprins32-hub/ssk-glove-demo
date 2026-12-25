// Keep retries on read-only navigations; never repeat the basket click.
const TRANSIENT = /\bnet::ERR_(?:CONNECTION_CLOSED|CONNECTION_RESET|CONNECTION_TIMED_OUT|TIMED_OUT|NETWORK_CHANGED|HTTP2_PROTOCOL_ERROR)\b/;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const need = (ok, why) => { if (!ok) throw Error(why); };

export const CART_CHECK = 'Kassa: handschoen blijft in de winkelwagen';

export async function navigateCcv(p, url, {
  sleep = wait,
  onRetry = (attempt, error) => console.warn(`CCV verbinding onderbroken (poging ${attempt}/3), opnieuw verbinden: ${String(error.message || error).split('\n')[0]}`),
} = {}) {
  const delays = [4000, 8000];
  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await p.goto(url, { waitUntil: 'load', timeout: 45000 });
    } catch (error) {
      // Only Chromium transport failures qualify; no retries of browser timeouts,
      // HTTP status errors, TLS/certificate errors, or application assertions.
      if (attempt === delays.length || !TRANSIENT.test(String(error?.message || error))) throw error;
      onRetry(attempt + 1, error);
      await sleep(delays[attempt]);
      continue;
    }
    need(response?.ok(), `CCV geeft antwoord ${response?.status() ?? 'zonder HTTP-status'}`);
    return response;
  }
}

export async function checkCcvCart(p, { shop, basePrice, navigation }) {
  // The fragment keeps the shop from forwarding to the website.
  await navigateCcv(p, `${shop.productUrl}#nachtwacht`, navigation);
  const button = p.locator('.page__product__button .hook__product-order');
  need(await button.count(), 'het product heeft geen bestelknop: zet het in CCV op bestelbaar');
  // Do not retry this mutation; even an interrupted click may have taken effect.
  await button.first().evaluate(b => b.click());
  await p.waitForTimeout(3500);
  await navigateCcv(p, `${shop.origin}/website/index.php?Show=WebShopBasket`, navigation);
  const text = await p.evaluate(() => document.body.innerText);
  need(text.includes(shop.productName), 'de winkelwagen is leeg');
  need(text.includes('374,95') || !(basePrice === 374.95), 'de prijs in de winkelwagen wijkt af');
  await navigateCcv(p, `${shop.origin}/website/index.php?Show=WebShopOneStepCheckout`, navigation);
  await p.waitForTimeout(1500);
  need(/Betaalmethode/.test(await p.evaluate(() => document.body.innerText)), 'de afrekenpagina toont geen betaalmethodes');
}

export function checkAttempts(name) {
  // The cart retries its GET navigation in-place; restarting the whole check
  // would repeat the action and obscure errors such as an absent buy button.
  return name === CART_CHECK ? 1 : 2;
}
