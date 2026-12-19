import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { createAutoAllPayments } from './auto-all-payments.mjs';

const env = { YOOKASSA_SHOP_ID: 'test', YOOKASSA_SECRET_KEY: 'test', YOOKASSA_TEST_MODE: '1',
  OSTROV_PAYMENTS_DB_URL: 'https://db.example', OSTROV_PAYMENTS_DB_KEY: 'test',
  OSTROV_PAYMENT_RETURN_URL: 'https://vk.ru/app54884719' };
const orders = new Map(), payments = new Map();
async function request(input, options) {
  const url = new URL(input);
  const data = options.body && JSON.parse(options.body);
  if (url.hostname === 'db.example') {
    if (options.method === 'POST' && !orders.has(data.vk_user_id)) {
      orders.set(data.vk_user_id, { ...data, status: 'pending', created_at: new Date().toISOString() });
    }
    const matches = [...orders.values()].filter(row => [...url.searchParams]
      .every(([key, value]) => key === 'on_conflict' || value === 'eq.' + row[key]));
    if (options.method === 'PATCH') matches.forEach(row => Object.assign(row, data));
    return Response.json(matches);
  }
  if (options.method === 'POST') {
    assert.equal(data.amount.value, '99.00');
    assert.equal(data.amount.currency, 'RUB');
    const key = options.headers['Idempotence-Key'];
    if (!payments.has(key)) payments.set(key, { ...data, id: randomUUID(), status: 'pending', test: true,
      confirmation: { confirmation_url: 'https://checkout.example/pay' } });
    return Response.json(payments.get(key));
  }
  const id = url.pathname.split('/').pop();
  return Response.json([...payments.values()].find(payment => payment.id === id));
}

const service = createAutoAllPayments(env, request);
const [a, b] = await Promise.all([service.checkout('10'), service.checkout('10')]);
assert.equal(a.checkoutUrl, b.checkoutUrl);
assert.equal(payments.size, 1);
assert.equal(await service.hasAccess('10'), false);
const payment = [...payments.values()][0];
const event = { event: 'payment.succeeded', object: { id: payment.id } };
await service.webhook(event);
assert.equal(await service.hasAccess('10'), false);
payment.status = 'succeeded';
payment.paid = true;
await service.webhook(event);
await service.webhook(event);
assert.equal(await createAutoAllPayments(env, request).hasAccess('10'), true);
assert.equal(await service.hasAccess('11'), false);
assert.deepEqual(await service.checkout('10'), { unlocked: true });
payment.refunded_amount = { value: '99.00', currency: 'RUB' };
await service.webhook({ event: 'refund.succeeded', object: { payment_id: payment.id } });
assert.equal(await service.hasAccess('10'), false);
console.log('Auto All: concurrent checkout, verified payment, replay, restart, account isolation and refund');
