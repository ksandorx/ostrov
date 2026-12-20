import { createAutoAllAccess } from './vk-auto-all.mjs';

// An explicit empty list disables all complimentary grants.
const defaultFreeUserIds = '12965769,506624831';

export function createOstrovAutoAllAccess({
  secret,
  hasPaidAccess,
  freeIds = process.env.OSTROV_AUTO_ALL_FREE_IDS ?? defaultFreeUserIds
}) {
  const freeUserIds = freeIds.split(',').map(id => id.trim()).filter(id => /^[1-9]\d*$/.test(id));
  return createAutoAllAccess({ appId: '54884719', secret, freeUserIds, hasPaidAccess });
}
