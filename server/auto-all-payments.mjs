import { randomUUID } from 'node:crypto';

const price = '99.00';
const product = 'ostrov-auto-all';
const paymentIdPattern = /^[a-f0-9-]{36}$/i;

export function createAutoAllPayments(env, request = fetch) {
  const { YOOKASSA_SHOP_ID: shop, YOOKASSA_SECRET_KEY: secret,
    OSTROV_PAYMENTS_DB_URL: dbUrl, OSTROV_PAYMENTS_DB_KEY: dbKey,
    OSTROV_PAYMENT_RETURN_URL: returnUrl } = env;
  if (!shop || !secret || !dbUrl || !dbKey || !returnUrl) return null;
  const returnTarget = new URL(returnUrl);
  const database = new URL('/rest/v1/ostrov_auto_all_orders', dbUrl);
  if (returnTarget.protocol !== 'https:' || database.protocol !== 'https:') throw Error('Payments require HTTPS');
  const dbAuth = { apikey: dbKey, Authorization: 'Bearer ' + dbKey };
  const providerAuth = 'Basic ' + Buffer.from(shop + ':' + secret).toString('base64');

  async function json(url, options) {
    const response = await request(url, { ...options, signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw Error('Payment service unavailable');
    return response.json();
  }

  async function rows(filter, method = 'GET', body, prefer = 'return=representation') {
    const url = new URL(database);
    url.search = new URLSearchParams(filter);
    return json(url, { method, headers: { ...dbAuth, 'Content-Type': 'application/json', Prefer: prefer },
      body: body && JSON.stringify(body) });
  }

  function provider(path, body, key) {
    const headers = { Authorization: providerAuth };
    if (body) Object.assign(headers, { 'Content-Type': 'application/json', 'Idempotence-Key': key });
    return json('https://api.yookassa.ru/v3/' + path, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) });
  }

  const byUser = async id => (await rows({ vk_user_id: 'eq.' + id }))[0];
  const byOrder = order => ({ vk_user_id: 'eq.' + order.vk_user_id, order_key: 'eq.' + order.order_key });
  function matches(payment, order) {
    return payment.test === (env.YOOKASSA_TEST_MODE === '1') &&
      payment.metadata?.product === product && payment.metadata?.order === order.order_key &&
      payment.metadata?.vk_user_id === order.vk_user_id &&
      payment.amount?.value === price && payment.amount?.currency === 'RUB';
  }

  async function sync(payment, order) {
    if (!matches(payment, order) || !paymentIdPattern.test(payment.id)) throw Error('Unexpected payment');
    if (order.payment_id && order.payment_id !== payment.id) throw Error('Unexpected payment ID');
    const status = payment.status === 'succeeded' && payment.paid === true
      ? (Number(payment.refunded_amount?.value || 0) >= Number(price) ? 'refunded' : 'paid')
      : payment.status === 'canceled' ? 'canceled' : 'pending';
    const filter = { ...byOrder(order), status: 'eq.' + order.status };
    await rows(filter, 'PATCH', { payment_id: payment.id, status });
    return status;
  }

  async function checkout(userId) {
    let order = await byUser(userId);
    if (!order) {
      await rows({ on_conflict: 'vk_user_id' }, 'POST', { vk_user_id: userId, order_key: randomUUID() },
        'resolution=ignore-duplicates,return=representation');
      order = await byUser(userId);
    }
    if (order.status === 'paid') return { unlocked: true };
    if (['refunded', 'canceled'].includes(order.status)) {
      await rows({ ...byOrder(order), status: 'eq.' + order.status }, 'PATCH',
        { order_key: randomUUID(), payment_id: null, status: 'pending', created_at: new Date().toISOString() });
      order = await byUser(userId);
    }
    // A provider idempotency key is valid for 24 hours. An ambiguous old attempt needs reconciliation.
    if (!order.payment_id && Date.now() - Date.parse(order.created_at) > 86400000) throw Error('Unresolved order');
    const payment = order.payment_id ? await provider('payments/' + order.payment_id) :
      await provider('payments', {
        amount: { value: price, currency: 'RUB' }, capture: true,
        description: 'Остров Заката — Авто всё навсегда',
        confirmation: { type: 'redirect', return_url: returnTarget.href },
        metadata: { product, vk_user_id: userId, order: order.order_key }
      }, order.order_key);
    const status = await sync(payment, order);
    if (status === 'paid') return { unlocked: true };
    if (!payment.confirmation?.confirmation_url) return { status };
    const link = new URL(payment.confirmation.confirmation_url);
    if (link.protocol !== 'https:') throw Error('Unexpected checkout URL');
    return { checkoutUrl: link.href };
  }

  async function webhook(event) {
    const refund = event?.event === 'refund.succeeded';
    if (!refund && !['payment.succeeded', 'payment.canceled'].includes(event?.event)) return;
    const id = refund ? event.object?.payment_id : event.object?.id;
    if (typeof id !== 'string' || !paymentIdPattern.test(id)) return;
    const payment = await provider('payments/' + id);
    if (payment.metadata?.product !== product) return;
    const order = await byUser(payment.metadata.vk_user_id);
    if (order && order.order_key === payment.metadata.order) await sync(payment, order);
  }

  return { checkout, webhook, async hasAccess(id) {
    const order = await byUser(id);
    if (order?.status === 'paid') return true;
    if (order?.status !== 'pending' || !order.payment_id) return false;
    return (await sync(await provider('payments/' + order.payment_id), order)) === 'paid';
  } };
}
