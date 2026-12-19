import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { createVkAutoAllPayments } from './vk-auto-all-payments.mjs';

const env = { VK_APP_SECRET: 'test-secret', OSTROV_AUTO_ALL_VOTES: '14',
  OSTROV_PAYMENTS_DB_URL: 'https://db.example', OSTROV_PAYMENTS_DB_KEY: 'test' };
const orders = [];
async function request(input, options) {
  const url = new URL(input);
  const data = options.body && JSON.parse(options.body);
  if (options.method === 'POST') {
    if (orders.some(row => row.test === data.test &&
      (row.order_id === data.order_id || (row.vk_user_id === data.vk_user_id && !row.refunded)))) {
      return new Response(null, { status: 409 });
    }
    const row = { ...data, refunded: false };
    orders.push(row);
    return Response.json([row]);
  }
  const matches = orders.filter(row => [...url.searchParams]
    .every(([key, value]) => key === 'limit' || value === 'eq.' + row[key]));
  if (options.method === 'PATCH') matches.forEach(row => Object.assign(row, data));
  return Response.json(matches);
}

const service = createVkAutoAllPayments(env, request);
function signed(fields) {
  const params = new URLSearchParams({ app_id: '54884719', ...fields });
  params.sort();
  const checksum = createHash('md5').update([...params].map(([key, value]) => key+'='+value).join('') + env.VK_APP_SECRET);
  params.append('sig', checksum.digest('hex'));
  return params.toString();
}
const order = { notification_type: 'order_status_change', status: 'chargeable', order_id: '1',
  receiver_id: '222', item_id: '1', item_price: '14' };
assert.equal((await service.callback(signed({ notification_type: 'get_item', item: 'ostrov_auto_all' }))).response.price,14);
assert.equal((await service.callback(signed(order).replace('222','333'))).error.error_code,10);
assert.ok((await service.callback(signed({ ...order, item_price:'13' }))).error);
assert.ok((await service.callback(signed({ ...order, notification_type:'order_status_change_test', item_id:'2' }))).response);
assert.equal(await service.hasAccess('222'),false);
const [a,b] = await Promise.all([service.callback(signed(order)),service.callback(signed(order))]);
assert.deepEqual(a,b);
assert.equal(await createVkAutoAllPayments(env,request).hasAccess('222'),true);
assert.equal(await service.hasAccess('333'),false);
assert.ok((await service.callback(signed({ ...order, order_id:'2' }))).error);
assert.ok((await service.callback(signed({ ...order, status:'refunded' }))).response);
assert.deepEqual(await service.callback(signed(order)),a);
assert.equal(await service.hasAccess('222'),false);
console.log('VK payments: signed item and order, tamper rejection, test isolation, duplicate prevention, refund');
