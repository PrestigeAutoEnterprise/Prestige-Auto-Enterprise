'use strict';



function legacyBookingAuth(mode = 'signin') {
  const register = mode === 'signup';
  open(register ? 'Create a renter account' : 'Renter sign in', `<form id="live-renter-auth">
    <label>Email<input type="email" name="email" required autocomplete="email"></label>
    <label>Password<input type="password" name="password" minlength="8" required autocomplete="${register ? 'new-password' : 'current-password'}"></label>
    <button class="button">${register ? 'Create account' : 'Sign in'}</button>
    <button class="plain" type="button" data-customer-auth="signup">Create an account</button><button class="plain" type="button" data-customer-auth="reset">Forgot password</button>
    <button class="plain" type="button" data-guest-email>Continue as guest by email</button>
  </form>`);
  const authForm = get('live-renter-auth');
  authForm.querySelector('[data-guest-email]').onclick = async event => {
    const email = authForm.elements.email;
    if (!email.reportValidity()) return;
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const redirect = new URL('index.html', location.href);
      const chosen = sessionStorage.getItem('prestige-pending-vehicle');
      const booking = new URL(location.href).searchParams.get('booking');
      if (chosen) redirect.searchParams.set('vehicle', chosen);
      else redirect.searchParams.set('booking', booking ?? '');
      const { error } = await client.auth.signInWithOtp({ email: email.value.trim(), options: { emailRedirectTo: redirect.href } });
      if (error) throw error;
      note('Check your email for the sign-in link.');
    } catch (error) { note(error.message); }
    finally { button.disabled = false; }
  };
  get('live-renter-auth').onsubmit = async event => {
    event.preventDefault();
    await withLegacyBookingForm(event, async fields => {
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
      if (selected && shownVehicles.has(selected)) await reserveLegacyVehicle(selected);
      else await showLegacyBookings();
    });
  };
}

async function withLegacyBookingForm(event, callback) {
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

async function reserveLegacyVehicle(id) {
  const vehicle = shownVehicles.get(id);
  if (!vehicle) return;
  sessionStorage.setItem('prestige-pending-vehicle', id);
  const { data: { user } } = await client.auth.getUser();
  if (!user) {
    legacyBookingAuth();
    return;
  }
  const firstDate = [day(), vehicle.details?.availableFrom].filter(Boolean).sort().at(-1);
  const selectedPickup = trip.start >= firstDate ? trip.start : '';
  const selectedReturn = selectedPickup && trip.end >= shift(selectedPickup, 3) ? trip.end : '';
  open('Request ' + vehicle.name, `<form id="live-reservation">
    <p>${esc(dollars(vehicle.daily_rate_cents))} per day. This submits a pending reservation request. Contact Prestige to complete the required ID review, coverage, and deposit.</p>
    <p>Agreement recipient: ${esc(user.email)}</p>
    <p>Prestige will provide the next steps for your agreement.</p>
    <label>Full name for the agreement<input name="renter" required maxlength="100" autocomplete="name"></label>
    <label>Pickup<input type="date" name="pickup" required min="${esc(firstDate)}" value="${esc(selectedPickup)}"></label>
    <label>Return<input type="date" name="returnOn" required min="${esc(shift(firstDate, 3))}" value="${esc(selectedReturn)}"></label>
    <div id="request-review" hidden></div><button class="plain" type="button" id="request-back" hidden>Back</button><button class="button">Review request</button>
  </form>`);
  const form = get('live-reservation');
  const review = get('request-review');
  const back = get('request-back');
  const submit = form.querySelector('button[type="submit"], button.button');
  const fieldsToHide = [...form.querySelectorAll('label')];
  let reviewing = false;
  function setReview(value) {
    reviewing = value;
    review.hidden = !value;
    back.hidden = !value;
    for (const field of fieldsToHide) field.hidden = value;
    submit.textContent = value ? 'Submit reservation request' : 'Review request';
  }
  back.onclick = () => { note(''); setReview(false); };
  form.onsubmit = async event => {
    event.preventDefault();
    await withLegacyBookingForm(event, async fields => {
      const pickup = fields.get('pickup'), return_on = fields.get('returnOn');
      const days = duration(pickup, return_on);
      if (days < 3 || days > 90) throw new Error('Choose a rental of 3 to 90 days.');
      const renter_name = fields.get('renter').trim();
      if (renter_name.length < 2) throw new Error('Enter your full name.');
      if (!reviewing) {
        review.innerHTML = `<h3>Review your reservation request</h3>
          <dl class="totals"><dt>Vehicle</dt><dd>${esc(vehicle.name)}</dd>
          <dt>Renter</dt><dd>${esc(renter_name)}</dd><dt>Pickup</dt><dd>${esc(pickup)}</dd>
          <dt>Return</dt><dd>${esc(return_on)}</dd><dt>Rental subtotal</dt><dd>${dollars(vehicle.daily_rate_cents * days)}</dd>
          <dt>Required deposit</dt><dd>${dollars(10000)}</dd></dl>
          <p>Contact Prestige to complete the application and confirm the final estimate.</p>`;
        setReview(true);
        return;
      }
      const fingerprint = JSON.stringify([user.id, id, pickup, return_on, renter_name]);
      const previous = JSON.parse(sessionStorage.getItem('prestige-reservation-request') || 'null');
      const request_key = previous?.fingerprint === fingerprint ? previous.key : crypto.randomUUID();
      sessionStorage.setItem('prestige-reservation-request', JSON.stringify({ fingerprint, key: request_key }));
      const { data, error } = await client.rpc('prestige_reserve', { vehicle: id, pickup, return_on, renter_name, request_key }).single();
      if (error) throw error;
      sessionStorage.removeItem('prestige-pending-vehicle');
      sessionStorage.removeItem('prestige-reservation-request');
      await showLegacyBookings(data.code);
    });
  };
}

async function showLegacyBookings(code = new URL(location.href).searchParams.get('booking')) {
  open('My bookings', '<p>Loading reservations…</p>');
  const { data: { user } } = await client.auth.getUser();
  if (!user) {
    legacyBookingAuth();
    return;
  }
  let query = client.from('prestige_bookings')
    .select('confirmation_code,rental_period,status,agreement_status,total_cents,prestige_vehicles(name)')
    .eq('renter_id', user.id).order('created_at', { ascending: false });
  if (code) query = query.eq('confirmation_code', code.toUpperCase());
  const { data, error } = await query;
  if (error) {
    note(error.message);
    return;
  }
  open(code ? 'Reservation details' : 'My bookings',
    '<button type="button" class="plain" data-renter-sign-out>Sign out</button>' +
    (data.length ? data.map(bookingDetails).join('<hr>') : '<p>No matching reservations for this account.</p>'));
}
