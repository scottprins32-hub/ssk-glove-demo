import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupabaseStagingStore } from '../commerce/backend/supabase-staging-store.js';
import { createCommerce } from '../commerce/backend/service.js';
import { COLOUR_ORDER } from '../glove_builder/customiser/glove-catalog.js';

test('Supabase staging preserves validated snapshots and read capabilities', async () => {
  const rows = new Map();
  const fetchImpl = async (target, options) => {
    const url = new URL(target);
    assert.equal(url.origin, 'https://hlaenctkizjmphhxcnmb.supabase.co');
    assert.equal(options.headers.apikey, 'sb_secret_fixture');
    if (url.pathname.endsWith('/rpc/ssk_staging_reserve_glove_draft')) {
      assert.match(JSON.parse(options.body).requested_hour, /T\d\d:00:00Z$/);
      return Response.json(true);
    }
    if (options.method === 'POST') {
      const { id, snapshot } = JSON.parse(options.body);
      assert.equal(snapshot.design.name, undefined);
      assert.ok(!('viewToken' in snapshot));
      rows.set(id, snapshot);
      return Response.json([{ id, snapshot }], { status: 201 });
    }
    const snapshot = rows.get(url.searchParams.get('id').slice(3));
    return Response.json(snapshot ? [{ snapshot }] : []);
  };
  const store = createSupabaseStagingStore('sb_secret_fixture', fetchImpl);
  const run = createCommerce({ store, ccv: { configured: false }, appUrl: 'http://localhost/' });
  const design = {
    hand: 'RHT', size: '11.75"', webType: 'H-Web', pad: 'None', bullet: 7,
    colors: Object.fromEntries(COLOUR_ORDER.map(field => [field, '10'])),
    materials: {}, flag: 'None', lang: 'nl', name: 'discard from payload',
  };
  const previews = ['back', 'palm', 'thumb', 'pinky'].map(view => ({ view, available: false, notes: [] }));
  const draft = await run({ action: 'create', confirmed: true, design, previews });
  const read = await run({ action: 'read', id: draft.id, token: draft.viewToken });
  assert.equal(read.reference, draft.reference);
  assert.deepEqual(read.previews, previews);
  await assert.rejects(run({ action: 'read', id: draft.id, token: draft.checkoutToken }), /design_not_found/);
  await assert.rejects(run({ action: 'checkout', id: draft.id, token: draft.checkoutToken }), /checkout_approval_pending/);
  const copy = await run({ action: 'copy', id: draft.id, token: draft.viewToken, confirmed: true });
  assert.notEqual(copy.id, draft.id);
  assert.equal(copy.reference, draft.reference);
});

test('a publishable or missing key cannot initialize the server adapter', () => {
  assert.throws(() => createSupabaseStagingStore('sb_publishable_fixture'), /server-side/);
  assert.throws(() => createSupabaseStagingStore(), /server-side/);
});
