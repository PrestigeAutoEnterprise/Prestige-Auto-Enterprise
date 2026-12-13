'use strict';

const shownVehicles = new Map();

function renterAuth(mode = 'signin') {
  const register = mode === 'signup';
  open(register ? 'Create a renter account' : 'Renter sign in', `<form id="live-renter-auth">
    <label>Email<input type="email" name="email" required autocomplete="email"></label>
    <label>Password<input type="password" name="password" minlength="8" required autocomplete="${register ? 'new-password' : 'current-password'}"></label>
    <button class="button">${register ? 'Create account' : 'Sign in'}</button>
    <button class="plain" type="button" data-renter-mode="${register ? 'signin' : 'signup'}">${register ? 'Sign in' : 'Create account'}</button>
  </form>`);
  get('live-renter-auth').onsubmit = async event => {
    event.preventDefault();
    await withRenterForm(event, async fields => {
      const email = fields.get('email').trim(), password = fields.get('password');
      const emailRedirectTo = new URL('index.html', location.href).href;
      const result = register ? await client.auth.signUp({ email, password, options: { emailRedirectTo } })
        : await client.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (!result.data.session) {
        note('Check your email to verify the account before reserving.');
        return;
      }
      const selected = sessionStorage.getItem('prestige-pending-vehicle');
      if (selected && shownVehicles.has(selected)) await reserveVehicle(selected);
      else await showLiveBookings();
    });
  };
}

async function withRenterForm(event, callback) {
  const button = event.submitter;
  button.disabled = true;
  note('');
  try {
    await callback(new FormData(event.target));
  } catch (error) {
    note(error.message || 'Please try again.');
  } finally {
    button.disabled = false;
  }
}

async function reserveVehicle(id) {
  const vehicle = shownVehicles.get(id);
  if (!vehicle) return;
  sessionStorage.setItem('prestige-pending-vehicle', id);
  const { data: { user } } = await client.auth.getUser();
  if (!user) {
    renterAuth();
    return;
  }
  const firstDate = [day(), vehicle.details?.availableFrom].filter(Boolean).sort().at(-1);
  const selectedPickup = trip.start >= firstDate ? trip.start : '';
  const selectedReturn = selectedPickup && trip.end >= shift(selectedPickup, 3) ? trip.end : '';
  open('Reserve ' + vehicle.name, `<form id="live-reservation">
    <p>${esc(dollars(vehicle.daily_rate_cents))} per day. Your reservation starts as pending. No payment is charged here.</p>
    <p>Agreement recipient: ${esc(user.email)}</p>
    <p>Prestige uses DocuSign to send the agreement to this email for review and signature.</p>
    <label>Full name for the agreement<input name="renter" required maxlength="100" autocomplete="name"></label>
    <label>Pickup<input type="date" name="pickup" required min="${esc(firstDate)}" value="${esc(selectedPickup)}"></label>
    <label>Return<input type="date" name="returnOn" required min="${esc(shift(firstDate, 3))}" value="${esc(selectedReturn)}"></label>
    <button class="button">Submit reservation</button>
  </form>`);
  get('live-reservation').onsubmit = async event => {
    event.preventDefault();
    await withRenterForm(event, async fields => {
      const pickup = fields.get('pickup'), return_on = fields.get('returnOn');
      if (duration(pickup, return_on) < 3) throw new Error('Choose a rental of at least three days.');
      const renter_name = fields.get('renter').trim();
      const fingerprint = JSON.stringify([user.id, id, pickup, return_on, renter_name]);
      const previous = JSON.parse(sessionStorage.getItem('prestige-reservation-request') || 'null');
      const request_key = previous?.fingerprint === fingerprint ? previous.key : crypto.randomUUID();
      sessionStorage.setItem('prestige-reservation-request', JSON.stringify({ fingerprint, key: request_key }));
      const { data, error } = await client.rpc('prestige_reserve', { vehicle: id, pickup, return_on, renter_name, request_key }).single();
      if (error) throw error;
      sessionStorage.removeItem('prestige-pending-vehicle');
      sessionStorage.removeItem('prestige-reservation-request');
      open('Reservation received', `<p>Confirmation code <strong>${esc(data.code)}</strong></p>
        <p>Your reservation is ${esc(data.booking_status)}. Use My booking to check the agreement status.</p>`);
    });
  };
}

async function showLiveBookings() {
  open('My bookings', '<p>Loading reservations…</p>');
  const { data: { user } } = await client.auth.getUser();
  if (!user) {
    renterAuth();
    return;
  }
  const { data, error } = await client.from('prestige_bookings')
    .select('confirmation_code,rental_period,status,agreement_status,total_cents')
    .eq('renter_id', user.id).order('created_at', { ascending: false });
  if (error) {
    note(error.message);
    return;
  }
  open('My bookings', `<button type="button" class="plain" data-renter-sign-out>Sign out</button>` +
    (data.length ? '<ul>' + data.map(row => `<li><strong>${esc(row.confirmation_code)}</strong> · ${esc(row.rental_period)}
      · ${esc(row.status)} · ${esc(dollars(row.total_cents))} · Agreement: ${esc(row.agreement_status.replaceAll('_', ' '))}</li>`).join('') + '</ul>'
      : '<p>You have no reservations.</p>'));
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.liveReserve) void reserveVehicle(button.dataset.liveReserve);
  if (button.dataset.renterMode) renterAuth(button.dataset.renterMode);
  if (button.hasAttribute('data-renter-sign-out')) {
    void client.auth.signOut({ scope: 'local' }).then(({ error }) => {
      if (error) note(error.message);
      else {
        sessionStorage.removeItem('prestige-pending-vehicle');
        sessionStorage.removeItem('prestige-reservation-request');
        renterAuth();
      }
    });
  }
});
