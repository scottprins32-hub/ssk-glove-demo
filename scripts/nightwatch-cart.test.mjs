import test from 'node:test';
import assert from 'node:assert/strict';
import { CART_CHECK, checkAttempts, checkCcvCart, navigateCcv } from './nightwatch-cart.mjs';

const shop = { origin: 'https://example.invalid', productUrl: 'https://example.invalid/product', productName: 'SSK Custom Glove' };
const product = shop.productUrl + '#nachtwacht';
const basket = shop.origin + '/website/index.php?Show=WebShopBasket';
const checkout = shop.origin + '/website/index.php?Show=WebShopOneStepCheckout';
const closed = () => Error('page.goto: net::ERR_CONNECTION_CLOSED at ' + product);
const reset = () => Error('page.goto: net::ERR_CONNECTION_RESET at ' + basket);
const response = status => ({ ok: () => status >= 200 && status < 300, status: () => status });
function mock({ failures = {}, pageText = {}, buttonCount = 1, clickError } = {}) {
  const calls = [], delays = [], retries = [];
  let clickCount = 0, current;
  const p = {
    async goto(url, opt) {
      calls.push(url);
      assert.equal(opt.waitUntil, 'load');
      assert.equal(opt.timeout, 45000);
      const result = failures[url]?.shift();
      if (result instanceof Error) throw result;
      current = url;
      return response(result ?? 200);
    },
    locator() {
      return {
        async count() { return buttonCount; },
        first() { return { async evaluate() { clickCount++; if (clickError) throw clickError; } }; },
      };
    },
    async waitForTimeout() {},
    async evaluate() { return pageText[current] ?? (current === basket ? 'SSK Custom Glove 374,95' : 'Betaalmethode'); },
  };
  return {
    p, calls, delays, retries, clicks: () => clickCount,
    opts: { shop, basePrice: 374.95, navigation: { sleep: async ms => delays.push(ms), onRetry: (attempt, error) => retries.push([attempt, error.message]) } },
  };
}

test('retries the observed connection closure before clicking and can subsequently pass', async () => {
  const m = mock({ failures: { [product]: [closed(), closed()] } });
  await checkCcvCart(m.p, m.opts);
  assert.deepEqual(m.calls, [product, product, product, basket, checkout]);
  assert.deepEqual(m.delays, [4000, 8000]);
  assert.equal(m.retries.length, 2);
  assert.equal(m.clicks(), 1);
});

test('retry basket/checkout transport errors in the same visit, never click again', async () => {
  const m = mock({ failures: { [basket]: [reset()], [checkout]: [closed()] } });
  await checkCcvCart(m.p, m.opts);
  assert.deepEqual(m.calls, [product, basket, basket, checkout, checkout]);
  assert.equal(m.clicks(), 1);
});

test('persistent transport failure propagates after exactly three navigations', async () => {
  const m = mock({ failures: { [product]: [closed(), closed(), closed()] } });
  await assert.rejects(checkCcvCart(m.p, m.opts), /ERR_CONNECTION_CLOSED/);
  assert.equal(m.calls.length, 3);
  assert.equal(m.clicks(), 0);
});

test('persistent basket transport failure cannot repeat the click', async () => {
  const m = mock({ failures: { [basket]: [reset(), reset(), reset()] } });
  await assert.rejects(checkCcvCart(m.p, m.opts), /ERR_CONNECTION_RESET/);
  assert.deepEqual(m.calls, [product, basket, basket, basket]);
  assert.equal(m.clicks(), 1);
});

test('non-transient navigation errors and HTTP status errors remain failures', async () => {
  for (const bad of [Error('page.goto: Timeout 45000ms exceeded.'), Error('page.goto: net::ERR_CERT_AUTHORITY_INVALID'), 503, 404]) {
    const m = mock({ failures: { [product]: [bad] } });
    await assert.rejects(navigateCcv(m.p, product, m.opts.navigation));
    assert.deepEqual(m.calls, [product]);
    assert.deepEqual(m.delays, []);
  }
});

test('missing button, empty cart, wrong price, and missing payment method are never retried', async () => {
  for (const [options, error, n, clicks] of [
    [{ buttonCount: 0 }, /geen bestelknop/, 1, 0],
    [{ pageText: { [basket]: 'Winkelwagen leeg' } }, /winkelwagen is leeg/, 2, 1],
    [{ pageText: { [basket]: 'SSK Custom Glove 499,95' } }, /prijs in de winkelwagen wijkt af/, 2, 1],
    [{ pageText: { [checkout]: 'Geen betaling' } }, /geen betaalmethodes/, 3, 1],
  ]) {
    const m = mock(options);
    await assert.rejects(checkCcvCart(m.p, m.opts), error);
    assert.equal(m.calls.length, n);
    assert.equal(m.clicks(), clicks);
    assert.deepEqual(m.delays, []);
  }
});

test('an ambiguous failed click is not retried', async () => {
  const m = mock({ clickError: closed() });
  await assert.rejects(checkCcvCart(m.p, m.opts), /ERR_CONNECTION_CLOSED/);
  assert.deepEqual(m.calls, [product]);
  assert.equal(m.clicks(), 1);
});

test('the outer worker runs the cart check once, other checks still twice', () => {
  assert.equal(checkAttempts(CART_CHECK), 1);
  assert.equal(checkAttempts('Website: homepage'), 2);
});
