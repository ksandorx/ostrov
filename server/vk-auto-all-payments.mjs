import { createHash, timingSafeEqual } from 'node:crypto';

const sku = 'ostrov_auto_all';
const error = (error_code, error_msg, critical = true) => ({ error: { error_code, error_msg, critical } });

export function createVkAutoAllPayments(env, request = fetch) {
  const { VK_APP_SECRET: secret, OSTROV_PAYMENTS_DB_URL: dbUrl,
    OSTROV_PAYMENTS_DB_KEY: dbKey, OSTROV_AUTO_ALL_VOTES: rawPrice } = env;
  if (!secret || !dbUrl || !dbKey || !/^[1-9]\d{0,4}$/.test(rawPrice || '')) return null;
  const price = Number(rawPrice);
  const database = new URL('/rest/v1/ostrov_vk_auto_all_orders', dbUrl);
  if (database.protocol !== 'https:') throw Error('Payments require HTTPS');
  const headers = { apikey: dbKey, Authorization: 'Bearer ' + dbKey, 'Content-Type': 'application/json' };

  async function rows(filter, method = 'GET', body) {
    const url = new URL(database);
    url.search = new URLSearchParams(filter);
    const response = await request(url, { method, headers: { ...headers, Prefer: 'return=representation' },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(6000) });
    if (method === 'POST' && response.status === 409) return [];
    if (!response.ok) throw Error('VK order database unavailable');
    return response.json();
  }

  return { price, async hasAccess(id) {
    return (await rows({ vk_user_id: 'eq.' + id, test: 'eq.false', refunded: 'eq.false', limit: '1' })).length > 0;
  }, async callback(raw) {
    const p = new URLSearchParams(raw);
    if (new Set(p.keys()).size !== [...p.keys()].length) return error(10, 'Invalid signature');
    const sig = p.get('sig') || '';
    p.delete('sig');
    p.sort();
    const expected = createHash('md5').update([...p].map(([key, value]) => key + '=' + value).join('') + secret).digest('hex');
    if (!/^[a-f0-9]{32}$/.test(sig) || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return error(10, 'Invalid signature');
    if (p.get('app_id') !== '54884719') return error(10, 'Invalid application');

    const notification = p.get('notification_type') || '';
    const test = notification.endsWith('_test');
    const itemId = test ? 2 : 1;
    if (notification === 'get_item' || notification === 'get_item_test') {
      if (p.get('item') !== sku) return error(20, 'Unknown item');
      return { response: { item_id: itemId, title: 'Авто всё навсегда' + (test ? ' · тест' : ''), price } };
    }
    const orderId = p.get('order_id') || '', status = p.get('status');
    if (!['order_status_change', 'order_status_change_test'].includes(notification) ||
        !/^[1-9]\d{0,14}$/.test(orderId) || !['chargeable', 'refunded'].includes(status)) return error(100, 'Invalid order');
    const filter = { order_id: 'eq.' + orderId, test: 'eq.' + test };
    const accepted = { response: { order_id: Number(orderId), app_order_id: Number(orderId) } };
    let [order] = await rows(filter);
    const receiver = p.get('receiver_id') || '';
    if (order && order.vk_user_id !== receiver) return error(100, 'Invalid recipient');
    if (status === 'refunded') {
      if (!order) return error(100, 'Unknown order', false);
      if (!order.refunded) await rows(filter, 'PATCH', { refunded: true });
      return accepted;
    }
    if (order) return accepted;
    if (p.get('item_id') !== String(itemId) || p.get('item_price') !== String(price) ||
        !/^[1-9]\d*$/.test(receiver)) return error(100, 'Invalid item or amount');
    [order] = await rows({}, 'POST', { order_id: orderId, test, vk_user_id: receiver, price });
    if (!order) [order] = await rows(filter);
    if (!order) return error(100, 'Access already exists');
    return order.vk_user_id === receiver ? accepted : error(100, 'Invalid recipient');
  } };
}
