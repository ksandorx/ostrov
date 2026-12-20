import { createHash } from 'node:crypto';

export function createAutoCodes(env) {
  const { OSTROV_PAYMENTS_DB_URL: url, OSTROV_PAYMENTS_DB_KEY: key } = env;
  if (!url || !key) return null;
  async function request(path, options = {}) {
    const response = await fetch(new URL('/rest/v1/' + path, url), {
      ...options,
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }
    });
    if (!response.ok) throw new Error('Auto pass storage unavailable');
    return response.json();
  }
  return {
    async expiresAt(id) {
      const rows = await request('ostrov_auto_passes?select=expires_at&vk_id=eq.' + encodeURIComponent(id));
      return rows[0]?.expires_at ?? null;
    },
    redeem(id, code) {
      if (!/^[A-F0-9]{24}$/.test(code)) return null;
      const digest = createHash('sha256').update(code).digest('hex');
      return request('rpc/ostrov_redeem_auto', {
        method: 'POST', body: JSON.stringify({ p_digest: digest, p_vk_id: id })
      });
    }
  };
}
