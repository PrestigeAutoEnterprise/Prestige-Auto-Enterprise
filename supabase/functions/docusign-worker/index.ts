type Job = {
  booking_id: string;
  recipient_name: string;
  recipient_email: string;
  vehicle_name: string;
  confirmation_code: string;
  pickup: string;
  return_on: string;
  total_cents: number;
  state: string;
  envelope_id: string | null;
  updated_at: string;
};

function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing configuration: ${name}`);
  return value;
}

const bytes = new TextEncoder();
function base64Url(value: Uint8Array): string {
  return btoa(String.fromCharCode(...value)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function digest(value: string) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes.encode(value)));
}

async function authorized(provided: string, expected: string) {
  const [actual, required] = await Promise.all([digest(provided), digest(expected)]);
  return actual.reduce((diff, value, index) => diff | (value ^ required[index]), 0) === 0;
}

async function request(url: string, init: RequestInit = {}) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error(`Upstream request failed (HTTP ${response.status})`);
  return response.status === 204 ? null : response.json();
}

async function database(path: string, method = 'GET', body?: object) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  return request(env('SUPABASE_URL') + '/rest/v1/' + path, {
    method,
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body ? JSON.stringify(body) : undefined
  });
}

async function docusignClient() {
  const host = env('DOCUSIGN_AUTH_HOST');
  if (!['account-d.docusign.com', 'account.docusign.com'].includes(host)) throw new Error('Invalid DocuSign OAuth hostname');
  const privateKey = env('DOCUSIGN_PRIVATE_KEY').replace(/\\n/g, '\n')
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(privateKey), char => char.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: env('DOCUSIGN_INTEGRATION_KEY'), sub: env('DOCUSIGN_USER_ID'), aud: host,
    iat: now, exp: now + 300, scope: 'signature impersonation'
  };
  const unsigned = [ { alg: 'RS256', typ: 'JWT' }, claims ].map(object => base64Url(bytes.encode(JSON.stringify(object)))).join('.');
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, bytes.encode(unsigned));
  const token = await request(`https://${host}/oauth/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: unsigned + '.' + base64Url(new Uint8Array(signature))
    })
  });
  const headers = { Authorization: 'Bearer ' + token.access_token, 'Content-Type': 'application/json' };
  const info = await request(`https://${host}/oauth/userinfo`, { headers });
  const accountId = env('DOCUSIGN_ACCOUNT_ID');
  const account = info.accounts.find((item: { account_id: string }) => item.account_id === accountId);
  if (!account) throw new Error('The configured DocuSign account is unavailable to this sender');
  const root = `${account.base_uri}/restapi/v2.1/accounts/${encodeURIComponent(accountId)}/envelopes`;
  return (path = '', body?: object) => request(root + path, {
    method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined
  });
}

const agreementStates = ['sent', 'delivered', 'signed', 'completed', 'declined', 'voided'];
const terminal = ['completed', 'declined', 'voided'];
const bookingFilter = (job: Job) => 'booking_id=eq.' + encodeURIComponent(job.booking_id);

async function syncBooking(job: Job, state: string) {
  await database('prestige_bookings?id=eq.' + encodeURIComponent(job.booking_id), 'PATCH', { agreement_status: state });
}

async function saveEnvelope(job: Job, envelopeId: string, state: string) {
  await database('prestige_agreement_jobs?' + bookingFilter(job), 'PATCH', {
    envelope_id: envelopeId, state, updated_at: new Date().toISOString()
  });
  await syncBooking(job, state);
}

async function dispatch(send: Awaited<ReturnType<typeof docusignClient>>, job: Job) {
  const [booking] = await database('prestige_bookings?select=status&id=eq.' + encodeURIComponent(job.booking_id));
  if (!booking || booking.status === 'cancelled') {
    await database('prestige_agreement_jobs?' + bookingFilter(job), 'PATCH', { state: 'cancelled' });
    if (booking) await syncBooking(job, 'cancelled');
    return;
  }
  if (job.state === 'awaiting_review') {
    const [application] = await database('prestige_rental_applications?booking_id=eq.' + encodeURIComponent(job.booking_id)
      + '&select=id_verified,coverage_verified,deposit_received');
    if (!application?.id_verified || !application.coverage_verified || !application.deposit_received) return;
  }
  const [claimed] = await database('prestige_agreement_jobs?' + bookingFilter(job) + '&state=eq.' + job.state,
    'PATCH', { state: 'sending', updated_at: new Date().toISOString() });
  if (!claimed) return;
  const template = env('DOCUSIGN_TEMPLATE_ID');
  const roleName = env('DOCUSIGN_SIGNER_ROLE');
  const labels = {
    ConfirmationCode: job.confirmation_code, BookingID: job.booking_id, RenterName: job.recipient_name, Vehicle: job.vehicle_name, PickupDate: job.pickup,
    ReturnDate: job.return_on, AgreedPrice: (job.total_cents / 100).toFixed(2) + ' USD'
  };
  let result;
  try {
    result = await send('', {
      templateId: template,
      transactionId: job.booking_id,
      emailSubject: 'Prestige Auto Enterprise rental agreement ' + job.confirmation_code,
      templateRoles: [{
        roleName, name: job.recipient_name, email: job.recipient_email,
        tabs: { textTabs: Object.entries(labels).map(([tabLabel, value]) => ({ tabLabel, value })) }
      }],
      status: 'sent'
    });
    if (!result.envelopeId) throw new Error('DocuSign response did not include an envelope ID');
  } catch {
    // A timeout may have occurred after acceptance. Require reconciliation before any resend.
    await database('prestige_agreement_jobs?' + bookingFilter(job) + '&state=eq.sending', 'PATCH', {
      state: 'needs_review', updated_at: new Date().toISOString()
    });
    await syncBooking(job, 'needs_review');
    return;
  }
  await saveEnvelope(job, result.envelopeId, 'sent');
}

type Application = {
  booking_id: string;
  full_name: string;
  email: string;
  vehicle_name: string;
  rental_cents: number;
  coverage_cents: number;
  delivery_cents: number;
  deposit_cents: number;
  prestige_bookings: { confirmation_code: string; rental_period: string; total_cents: number; status: string };
};

async function sendConfirmations() {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const sender = Deno.env.get('PRESTIGE_FROM_EMAIL');
  const site = Deno.env.get('PRESTIGE_BOOKING_URL');
  if (!apiKey || !sender || !site) return;
  const applications: Application[] = await database('prestige_rental_applications?confirmation_sent_at=is.null&select=booking_id,full_name,email,vehicle_name,rental_cents,coverage_cents,delivery_cents,deposit_cents,prestige_bookings(confirmation_code,rental_period,total_cents,status)&order=booking_id&limit=5');
  const dollars = (amount: number) => '$' + (amount / 100).toFixed(2);
  for (const app of applications) {
    const booking = app.prestige_bookings;
    const [pickup, returned] = booking.rental_period.match(/\d{4}-\d{2}-\d{2}/g) ?? [];
    const link = new URL(site);
    link.searchParams.set('booking', booking.confirmation_code);
    await request('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', 'Idempotency-Key': 'prestige-confirmation-' + app.booking_id },
      body: JSON.stringify({ from: sender, to: [app.email], subject: 'Prestige reservation ' + booking.confirmation_code,
        text: [
          'Hello ' + app.full_name + ',', 'Your rental application was received.',
          'Confirmation code: ' + booking.confirmation_code, 'Vehicle: ' + app.vehicle_name,
          'Pickup: ' + pickup, 'Return: ' + returned, 'Status: ' + booking.status,
          'Rental: ' + dollars(app.rental_cents), 'Coverage: ' + dollars(app.coverage_cents),
          'Delivery: ' + dollars(app.delivery_cents), 'Estimated total: ' + dollars(booking.total_cents),
          'Required deposit: ' + dollars(app.deposit_cents), 'Check My booking: ' + link.href
        ].join('\n') })
    });
    await database('prestige_rental_applications?booking_id=eq.' + encodeURIComponent(app.booking_id), 'PATCH',
      { confirmation_sent_at: new Date().toISOString() });
  }
}

Deno.serve(async requestEvent => {
  if (requestEvent.method !== 'POST') return new Response(null, { status: 405 });
  try {
    if (!await authorized(requestEvent.headers.get('x-prestige-worker-secret') || '', env('DOCUSIGN_WORKER_SECRET'))) {
      return new Response(null, { status: 401 });
    }
    try { await sendConfirmations(); }
    catch (error) { console.error('Reservation confirmation:', error instanceof Error ? error.message : 'Unknown failure'); }
    if (!Deno.env.get('DOCUSIGN_TEMPLATE_ID')) return Response.json({ docusign: 'not_configured' });
    // Validate template and signer settings before any queued job is claimed.
    env('DOCUSIGN_TEMPLATE_ID');
    env('DOCUSIGN_SIGNER_ROLE');
    const send = await docusignClient();
    const queued: Job[] = await database('prestige_agreement_jobs?state=eq.queued&order=updated_at&limit=5');
    const reviewed = await database('prestige_rental_applications?deposit_received=eq.true&id_verified=eq.true&coverage_verified=eq.true&select=prestige_bookings!inner(prestige_agreement_jobs!inner(*))&prestige_bookings.prestige_agreement_jobs.state=eq.awaiting_review&limit=5');
    const approvedJobs: Job[] = reviewed.map((row: { prestige_bookings: { prestige_agreement_jobs: Job | Job[] } }) =>
      Array.isArray(row.prestige_bookings.prestige_agreement_jobs) ? row.prestige_bookings.prestige_agreement_jobs[0] : row.prestige_bookings.prestige_agreement_jobs);
    for (const job of [...queued, ...approvedJobs]) if (job) await dispatch(send, job);

    const strandedAt = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const stranded: Job[] = await database('prestige_agreement_jobs?state=eq.sending&updated_at=lt.' + encodeURIComponent(strandedAt),
      'PATCH', { state: 'needs_review', updated_at: new Date().toISOString() });
    for (const job of stranded) await syncBooking(job, 'needs_review');

    const outstanding: Job[] = await database('prestige_agreement_jobs?envelope_id=not.is.null&state=not.in.(' + terminal.join(',') + ')&order=updated_at&limit=5');
    for (const job of outstanding) {
      const info = await send('/' + encodeURIComponent(job.envelope_id!));
      const state = agreementStates.includes(info.status) ? info.status : job.state;
      await saveEnvelope(job, job.envelope_id!, state);
    }
    return Response.json({ processed: queued.length, checked: outstanding.length });
  } catch (error) {
    console.error('DocuSign worker:', error instanceof Error ? error.message : 'Unknown failure');
    return Response.json({ error: 'Worker could not complete. Check server logs.' }, { status: 500 });
  }
});
