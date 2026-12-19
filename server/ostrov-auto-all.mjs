import { createAutoAllAccess } from './vk-auto-all.mjs';

// Server-only configuration. The verified VK account gets access regardless of character slot.
const freeUserIds = ['12965769', '506624831'];

export function createOstrovAutoAllAccess({ secret, hasPaidAccess }) {
  return createAutoAllAccess({ appId: '54884719', secret, freeUserIds, hasPaidAccess });
}
