import { secret, service } from '../_shared/payments.ts';

async function verified(body: string, header: string) {
  const parts = header.split(',').map(part => part.split('=', 2));
  const timestamp = parts.find(([key]) => key === 't')?.[1];
  if (!timestamp || !/^\d+$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret('STRIPE_WEBHOOK_SECRET')),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const message = encoder.encode(timestamp + '.' + body);
  for (const [kind, hex] of parts) {
    if (kind !== 'v1' || !/^[0-9a-f]{64}$/i.test(hex)) continue;
    const bytes = Uint8Array.from(hex.match(/../g)!, pair => parseInt(pair, 16));
    if (await crypto.subtle.verify('HMAC', key, bytes, message)) return true;
  }
  return false;
}

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  try {
    const body = await request.text();
    if (!await verified(body, request.headers.get('stripe-signature') ?? '')) return new Response(null, { status: 400 });
    const event = JSON.parse(body);
    const session = event.data?.object;
    const intent = session?.metadata?.intent_id;
    if (!intent) return new Response(null, { status: 204 });
    const stripeKey = secret('STRIPE_SECRET_KEY');
    if (event.livemode !== stripeKey.startsWith('sk_live_') && !(event.livemode && stripeKey.startsWith('rk_live_'))) {
      return new Response('Stripe mode mismatch', { status: 400 });
    }
    if (!/^[0-9a-f-]{36}$/i.test(intent) || session.client_reference_id !== intent ||
      session.currency !== 'usd' || !Number.isSafeInteger(session.amount_total)) return new Response(null, { status: 400 });
    const paid = event.type === 'checkout.session.completed' && session.payment_status === 'paid';
    const expired = event.type === 'checkout.session.expired';
    if (paid || expired) await service('rpc/prestige_record_checkout', {
      intent_id: intent, session_id: session.id, cents: session.amount_total, outcome: paid ? 'paid' : 'expired'
    });
    return new Response(null, { status: 204 });
  } catch {
    return new Response('Processing failed; retry required', { status: 500 });
  }
});
