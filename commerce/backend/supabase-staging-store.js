// Only the shared staging project holds these rehearsal snapshots.
const restUrl = 'https://hlaenctkizjmphhxcnmb.supabase.co/rest/v1';

export function createSupabaseStagingStore(key, fetchImpl = fetch) {
  if (!key?.startsWith('sb_secret_')) {
    throw new Error('SSK_PREVIEW_SUPABASE_SECRET_KEY must be a server-side staging key');
  }

  async function request(path, { method = 'GET', body } = {}) {
    const response = await fetchImpl(restUrl + path, {
      method,
      headers: {
        apikey: key,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`Supabase staging store request failed (${response.status})`);
    return response.json();
  }

  return {
    async get(id) {
      const filters = new URLSearchParams({ id: `eq.${id}`, select: 'snapshot', limit: '1' });
      const [row] = await request(`/ssk_staging_glove_drafts?${filters}`);
      return row ? { ...row.snapshot, id } : null;
    },
    async create(snapshot) {
      const id = crypto.randomUUID();
      await request('/ssk_staging_glove_drafts', { method: 'POST', body: { id, snapshot } });
      return { ...snapshot, id };
    },
    async reserveRate(_fingerprint, hour) {
      return (await request('/rpc/ssk_staging_reserve_glove_draft', {
        method: 'POST',
        body: { requested_hour: hour + ':00:00Z' },
      })) === true;
    },
  };
}
