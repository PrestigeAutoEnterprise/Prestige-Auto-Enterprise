import { json, secret, service } from '../_shared/payments.ts';

Deno.serve(async request => {
  const origin = request.headers.get('origin');
  const allowedOrigin = new URL(secret('PRESTIGE_BOOKING_URL')).origin;
  const cors = {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin'
  };
  if (origin !== allowedOrigin) return new Response(null, { status: 403 });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: cors });
  const reply = (body: object, status = 200) => Response.json(body, { status, headers: cors });
  const token = request.headers.get('authorization');
  if (!token?.startsWith('Bearer ')) return reply({ error: 'Sign in to pay for a booking.' }, 401);
  try {
    const user = await json(secret('SUPABASE_URL') + '/auth/v1/user', {
      headers: { Authorization: token, apikey: secret('SUPABASE_SERVICE_ROLE_KEY') }
    });
    if (!user.email_confirmed_at) return reply({ error: 'Verify your email before paying.' }, 401);
    const { code, phase } = await request.json();
    if (!/^[A-F0-9]{16}$/i.test(code) || !['deposit','balance'].includes(phase)) return reply({ error: 'Invalid booking or payment type.' }, 400);
    const [intent] = await service('rpc/prestige_prepare_payment', { renter: user.id, code, payment_phase: phase });
    const endpoint = 'https://api.stripe.com/v1/checkout/sessions';
    const stripe = { Authorization: 'Bearer ' + secret('STRIPE_SECRET_KEY') };
    if (intent.stripe_session_id) {
      const existing = await json(endpoint + '/' + encodeURIComponent(intent.stripe_session_id), { headers: stripe });
      if (existing.status === 'open' && existing.url) return reply({ url: existing.url });
      return reply({ error: 'This checkout is closed. Refresh My booking to see its status or try again after it expires.' }, 409);
    }
    const success = new URL(secret('PRESTIGE_BOOKING_URL'));
    success.searchParams.set('booking', code);
    success.searchParams.set('payment', 'return');
    const cancel = new URL(success);
    cancel.searchParams.delete('payment');
    const form = new URLSearchParams({
      mode: 'payment', 'payment_method_types[0]': 'card', success_url: success.href, cancel_url: cancel.href,
      client_reference_id: intent.id,
      'metadata[intent_id]': intent.id,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(intent.amount_cents),
      'line_items[0][price_data][product_data][name]': phase === 'deposit' ? 'Prestige rental deposit' : 'Prestige rental balance'
    });
    const session = await json(endpoint, {
      method: 'POST', headers: { ...stripe, 'Idempotency-Key': 'prestige-' + intent.id }, body: form
    });
    await service('prestige_rental_payments?id=eq.' + encodeURIComponent(intent.id) + '&state=eq.open',
      { stripe_session_id: session.id }, 'PATCH');
    return reply({ url: session.url });
  } catch (error) {
    console.error('Rental checkout:', error instanceof Error ? error.message : 'Unknown error');
    return reply({ error: 'Checkout is unavailable for this booking. Refresh My booking or contact Prestige.' }, 409);
  }
});
