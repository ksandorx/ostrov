import { createHmac, timingSafeEqual } from 'node:crypto';

// Configure these values on the server. Never include the secret in site/game.js.
export function createAutoAllAccess({ appId, secret, freeUserIds = [], hasPaidAccess }) {
  const allowed = new Set(freeUserIds.map(String));
  if (!secret || !/^[1-9]\d*$/.test(String(appId))) throw new Error('VK app credentials required');

  function verifyUser(launchQuery) {
    if (typeof launchQuery !== 'string' || launchQuery.length > 8192) return { unlocked: false };
    const params = new URLSearchParams(launchQuery);
    const signed = new URLSearchParams();
    for (const [key, value] of params) {
      if (!key.startsWith('vk_')) continue;
      if (signed.has(key)) return { unlocked: false };
      signed.set(key, value);
    }
    signed.sort();
    const userId = signed.get('vk_user_id') || '';
    const signature = params.get('sign') || '';
    if (signed.get('vk_app_id') !== String(appId) || !/^[1-9]\d*$/.test(userId) ||
        params.getAll('sign').length !== 1 || !/^[A-Za-z0-9_-]{43}$/.test(signature)) {
      return { unlocked: false };
    }
    const expected = createHmac('sha256', secret).update(signed.toString()).digest('base64url');
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return { unlocked: false };

    // Paid access must come from a server-side record of a confirmed purchase.
    return userId;
  }
  async function checkAccess(launchQuery) {
    const userId = verifyUser(launchQuery);
    if (typeof userId !== 'string') return { unlocked: false };
    return { unlocked: allowed.has(userId) || (hasPaidAccess ? (await hasPaidAccess(userId)) === true : false) };
  }
  checkAccess.verifyUser = verifyUser;
  return checkAccess;
}
