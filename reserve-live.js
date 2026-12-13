'use strict';

const shownVehicles = new Map();
let fullApplicationAvailable;
async function supportsFullApplication() {
  if (typeof fullApplicationAvailable === 'boolean') return fullApplicationAvailable;
  const { error } = await client.rpc('prestige_available_fleet', { pickup: day(), return_on: shift(day(), 3) });
  if (!error) fullApplicationAvailable = true;
  else if (['PGRST202','42883'].includes(error.code)) fullApplicationAvailable = false;
  else throw new Error('The reservation service is temporarily unavailable. Please try again or contact Prestige.');
  return fullApplicationAvailable;
}

const privateBucket = 'prestige-private-documents';
const documentTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const useLabels = { commute: 'Daily commute', doordash: 'DoorDash', uber: 'Uber', lyft: 'Lyft', spark: 'Spark', other: 'Other' };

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

async function verifiedUser() {
  const { data } = await client.auth.getUser();
  return data.user?.email_confirmed_at && data.user.email ? data.user : null;
}

function emailVerification(emailField, onVerified) {
  const box = document.createElement('fieldset');
  box.className = 'fields';
  box.innerHTML = `<legend>Verify your email</legend>
    <button type="button" class="plain" data-send-code>Send email code</button>
    <label>Email code<input inputmode="numeric" autocomplete="one-time-code" maxlength="10"></label>
    <button type="button" class="plain" data-verify-code>Verify code</button>`;
  const send = box.querySelector('[data-send-code]'), verify = box.querySelector('[data-verify-code]');
  let sentTo = '';
  send.onclick = async () => {
    if (!emailField.reportValidity()) return;
    send.disabled = true;
    try {
      const email = emailField.value.trim();
      const { error } = await client.auth.signInWithOtp({ email });
      if (error) throw error;
      sentTo = email;
      note('Check your email and enter the verification code.');
    } catch (error) { note(error.message); }
    finally { send.disabled = false; }
  };
  verify.onclick = async () => {
    const token = box.querySelector('input').value.trim();
    if (!sentTo || sentTo !== emailField.value.trim() || !/^\d{6,10}$/.test(token)) {
      note('Request a code for the email above and enter that code.');
      return;
    }
    verify.disabled = true;
    try {
      const { data, error } = await client.auth.verifyOtp({ email: sentTo, token, type: 'email' });
      if (error) throw error;
      if (!data.user?.email_confirmed_at) throw new Error('Could not verify this email.');
      box.remove();
      emailField.readOnly = true;
      await onVerified();
    } catch (error) { note(error.message); }
    finally { verify.disabled = false; }
  };
  return box;
}

function estimate(vehicle, fields) {
  const days = duration(fields.get('pickup'), fields.get('returnOn'));
  const rental = days * vehicle.daily_rate_cents;
  const coverage = fields.get('coverage') === 'prestige' ? days * 800 : 0;
  const delivery = fields.has('delivery') ? 3000 : 0;
  return { days, rental, coverage, delivery, total: rental + coverage + delivery };
}

function priceDetails(rental, coverage, delivery, total, deposit, received = false) {
  return `<dl class="totals"><dt>Rental</dt><dd>${dollars(rental)}</dd>
    <dt>Coverage</dt><dd>${dollars(coverage)}</dd><dt>Delivery</dt><dd>${dollars(delivery)}</dd>
    <dt>Estimated total before tax</dt><dd>${dollars(total)}</dd>
    <dt>Deposit ${received ? 'received' : 'due'}</dt><dd>${dollars(deposit)}</dd>
    <dt>Balance after deposit</dt><dd>${dollars(Math.max(0, total - deposit))}</dd></dl>`;
}

function checkDocument(file) {
  if (!file?.size || file.size > 10485760 || !documentTypes.includes(file.type)) {
    throw new Error('Each required document must be a PDF, JPEG, PNG or WebP up to 10 MB.');
  }
}

async function uploadDocument(object, file) {
  const { error } = await client.storage.from(privateBucket).upload(object, file, { contentType: file.type });
  if (error && String(error.statusCode) !== '409') throw error;
}

async function reserveVehicle(id) {
  if (!(await supportsFullApplication())) return reserveLegacyVehicle(id);
  const vehicle = shownVehicles.get(id);
  if (!vehicle) return;
  const firstDate = [day(), vehicle.details?.availableFrom].filter(Boolean).sort().at(-1);
  const pickup = trip.start >= firstDate ? trip.start : '';
  const returnOn = pickup && trip.end >= shift(pickup, 3) ? trip.end : '';
  const accept = documentTypes.join(',');
  open('Rental application', `<form id="live-reservation" class="admin-form">
    <p id="booking-progress" class="eyebrow" aria-live="polite"></p>
    <fieldset data-booking-step>
      <legend>Vehicle and dates</legend>
      <div class="fields">
        <label>Vehicle<select name="vehicle" required>${[...shownVehicles.values()].map(car => `<option value="${esc(car.id)}" ${car.id === id ? 'selected' : ''}>${esc(car.name)} · ${dollars(car.daily_rate_cents)}/day</option>`).join('')}</select></label>
        <label>Pickup<input type="date" name="pickup" required min="${esc(firstDate)}" value="${esc(pickup)}"></label>
        <label>Return<input type="date" name="returnOn" required min="${esc(shift(firstDate, 3))}" value="${esc(returnOn)}"></label>
      </div>
      <p id="application-availability" role="status"></p>
    </fieldset>
    <fieldset data-booking-step hidden>
      <legend>Renter details</legend>
      <div class="fields">
        <label>Full name<input name="renter" required minlength="2" maxlength="100" autocomplete="name"></label>
        <label>Email<input type="email" name="email" required autocomplete="email"></label>
        <label>Phone number<input type="tel" name="phone" required minlength="7" maxlength="35" autocomplete="tel"></label>
        <label>Physical address<input name="address" required minlength="5" maxlength="300" autocomplete="street-address"></label>
        <label>Date of birth<input type="date" name="dob" required autocomplete="bday"></label>
      </div>
      <div id="live-email-verification"></div>
    </fieldset>
    <fieldset data-booking-step hidden>
      <legend>Coverage and documents</legend>
      <div class="fields">
        <label>Intended use<select name="use" required><option value="">Choose an option</option>${Object.entries(useLabels).map(([key,label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
        <label>Coverage<select name="coverage" required><option value="">Choose an option</option><option value="prestige">Prestige coverage · $8/day</option><option value="own">Use my own coverage</option></select></label>
        <label>Government ID<input type="file" name="identity" accept="${accept}" required></label>
        <label data-coverage-proof hidden>Proof of insurance<input type="file" name="proof" accept="${accept}"></label>
      </div>
      <label><input type="checkbox" name="delivery"> Vehicle delivery · $30</label>
    </fieldset>
    <fieldset data-booking-step hidden>
      <legend>Review and submit</legend>
      <div id="booking-review"></div>
      <div id="application-price"></div>
      <p>A $100 deposit is required to confirm the rental. Submit your application here, then follow up with Prestige to arrange the deposit. The remaining balance is due at vehicle handover.</p>
    </fieldset>
    <div class="fields">
      <button class="plain" type="button" id="booking-back" hidden>Back</button>
      <button class="button" type="submit" id="booking-next">Continue</button>
    </div>
  </form>`);
  const form = get('live-reservation');
  const email = form.elements.email;
  const steps = [...form.querySelectorAll('[data-booking-step]')];
  const next = get('booking-next'), back = get('booking-back');
  let step = 0;
  let emailVerified = false;

  function showStep(index) {
    step = index;
    steps.forEach((panel, i) => { panel.hidden = i !== step; });
    form.noValidate = true;
    next.textContent = step === steps.length - 1 ? 'Submit rental application' : 'Continue';
    back.hidden = step === 0;
    get('booking-progress').textContent = 'Step ' + (step + 1) + ' of ' + steps.length;
    if (step === steps.length - 1) {
      const fields = new FormData(form);
      const car = shownVehicles.get(fields.get('vehicle'));
      const summary = [
        ['Vehicle', car?.name], ['Pickup', fields.get('pickup')], ['Return', fields.get('returnOn')],
        ['Renter', fields.get('renter')], ['Verified email', fields.get('email')],
        ['Phone', fields.get('phone')], ['Address', fields.get('address')],
        ['Intended use', useLabels[fields.get('use')]], ['Coverage', fields.get('coverage') === 'own' ? 'Your own coverage' : 'Prestige coverage'],
        ['Handover', fields.has('delivery') ? 'Delivery requested' : 'Pickup'],
        ['Government ID', fields.get('identity')?.name],
        ...(fields.get('coverage') === 'own' ? [['Coverage proof', fields.get('proof')?.name]] : [])
      ];
      get('booking-review').innerHTML = '<dl class="totals">' + summary.map(([label, value]) => '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd>').join('') + '</dl>';
    }
    if (index > 0) {
      const legend = steps[index].querySelector('legend');
      legend.tabIndex = -1;
      legend.focus();
    }
  }

  function validateStep(index) {
    for (const control of steps[index].querySelectorAll('input, select')) {
      if (!control.closest('[hidden]') && !control.reportValidity()) throw new Error('Complete the required fields in this step.');
    }
    const fields = new FormData(form);
    if (index === 0) {
      const days = duration(fields.get('pickup'), fields.get('returnOn'));
      if (!fields.get('vehicle') || !Number.isFinite(days) || days < 3 || days > 90) throw new Error('Choose an available vehicle and rental dates 3 to 90 days apart.');
      if (pendingAvailability) throw new Error('Wait for the availability check, then continue.');
    }
    if (index === 1) {
      if (!eligible(fields.get('dob'))) throw new Error('Renters must be at least 21 years old.');
      if (!emailVerified) throw new Error('Verify your email before continuing.');
    }
    if (index === 2) {
      checkDocument(fields.get('identity'));
      if (fields.get('coverage') === 'own') checkDocument(fields.get('proof'));
    }
  }

  showStep(0);
  back.onclick = () => { note(''); showStep(step - 1); };
  function paint() {
    const values = new FormData(form);
    const selected = shownVehicles.get(form.elements.vehicle.value) ?? vehicle;
    const start = [day(), selected.details?.availableFrom].filter(Boolean).sort().at(-1);
    form.elements.pickup.min = start;
    form.elements.returnOn.min = shift(form.elements.pickup.value || start, 3);
    form.elements.proof.required = values.get('coverage') === 'own';
    form.querySelector('[data-coverage-proof]').hidden = !form.elements.proof.required;
    const q = estimate(selected, values);
    get('application-price').innerHTML = Number.isFinite(q.days) && q.days >= 3
      ? priceDetails(q.rental, q.coverage, q.delivery, q.total, 10000)
      : '<p>Choose pickup and return dates at least three days apart for a price estimate.</p>';
  }
  const vehicleSelect = form.elements.vehicle;
  const availability = get('application-availability');
  let dateRequest = 0;
  let pendingAvailability = false;
  async function checkAvailability() {
    const request = ++dateRequest;
    const pickup = form.elements.pickup.value, return_on = form.elements.returnOn.value;
    const days = duration(pickup, return_on);
    if (!Number.isFinite(days) || days < 3 || days > 90) {
      for (const option of vehicleSelect.options) option.disabled = false;
      pendingAvailability = false;
      availability.textContent = '';
      return;
    }
    pendingAvailability = true;
    availability.textContent = 'Checking availability…';
    const { data, error } = await client.rpc('prestige_available_fleet', { pickup, return_on });
    if (request !== dateRequest || !form.isConnected) return;
    pendingAvailability = false;
    if (error) {
      for (const option of vehicleSelect.options) option.disabled = false;
      availability.textContent = 'Availability will be checked on submission.';
      return;
    }
    const available = new Set(data.map(row => row.vehicle_id));
    for (const option of vehicleSelect.options) option.disabled = !available.has(option.value);
    if (!available.has(vehicleSelect.value) && available.size) {
      vehicleSelect.value = [...vehicleSelect.options].find(option => !option.disabled)?.value ?? vehicleSelect.value;
    }
    availability.textContent = available.size ? 'Vehicle choices reflect availability for these dates.' : 'No vehicles are available for these dates.';
    paint();
  }
  form.oninput = event => {
    paint();
    if (['pickup', 'returnOn'].includes(event.target.name)) void checkAvailability();
  };
  paint();
  void checkAvailability();
  next.disabled = true;
  form.onsubmit = event => event.preventDefault();
  const current = await verifiedUser();
  next.disabled = false;
  if (!form.isConnected) return;
  if (current) {
    email.value = current.email;
    email.readOnly = true;
    emailVerified = true;
  } else {
    get('live-email-verification').append(emailVerification(email, () => { emailVerified = true; note('Email verified. You can continue.'); }));
  }

  let requestKey, lastSubmission;
  form.onsubmit = async event => {
    event.preventDefault();
    await withRenterForm(event, async fields => {
      if (step < steps.length - 1) {
        validateStep(step);
        showStep(step + 1);
        return;
      }
      const user = await verifiedUser();
      if (!user || user.email.toLowerCase() !== email.value.trim().toLowerCase()) throw new Error('Verify your email before submitting.');
      if (!eligible(fields.get('dob'))) throw new Error('Renters must be at least 21 years old.');
      const pickup = fields.get('pickup'), return_on = fields.get('returnOn');
      if (duration(pickup, return_on) < 3 || duration(pickup, return_on) > 90) throw new Error('Choose a rental of 3 to 90 days.');
      const identity = fields.get('identity'), proof = fields.get('proof');
      checkDocument(identity);
      if (fields.get('coverage') === 'own') checkDocument(proof);
      const application = {
        name: fields.get('renter').trim(), phone: fields.get('phone').trim(), address: fields.get('address').trim(),
        dob: fields.get('dob'), use: fields.get('use'), coverage: fields.get('coverage'), delivery: fields.has('delivery')
      };
      const vehicle = fields.get('vehicle');
      if (!vehicle) throw new Error('Choose an available vehicle.');
      const signature = JSON.stringify([vehicle, pickup, return_on, application, identity.name,
        identity.size, identity.lastModified, proof?.name, proof?.size, proof?.lastModified]);
      if (signature !== lastSubmission) {
        requestKey = crypto.randomUUID();
        lastSubmission = signature;
      }
      const root = user.id + '/' + requestKey + '/';
      await uploadDocument(root + 'id', identity);
      if (application.coverage === 'own') await uploadDocument(root + 'coverage', proof);
      const { data, error } = await client.rpc('prestige_apply_for_rental', { vehicle, pickup, return_on, application, request_key: requestKey }).single();
      if (error) throw error;
      await showLiveBookings(data.code, true);
    });
  };
}

function bookingDetails(row, payments = null) {
  const app = Array.isArray(row.prestige_rental_applications) ? row.prestige_rental_applications[0] : row.prestige_rental_applications;
  const dates = row.rental_period.match(/\d{4}-\d{2}-\d{2}/g) || [];
  const signing = row.agreement_status === 'completed' ? 'Signed' : row.agreement_status === 'signed' ? 'Awaiting completion' : row.agreement_status.replaceAll('_',' ');
  const balancePaid = payments?.some(payment => payment.phase === 'balance' && payment.state === 'paid');
  const balance = app ? Math.max(0, row.total_cents - app.deposit_cents) : 0;
  const depositDue = app && !app.deposit_received && ['pending','confirmed'].includes(row.status);
  const balanceDue = app?.deposit_received && !balancePaid && balance > 0 &&
    ['confirmed','active'].includes(row.status) && dates[0] <= day();
  const agreementSent = ['sent', 'delivered'].includes(row.agreement_status);
  const paymentButton = (phase, cents) => `<button type="button" class="button" data-rental-pay="${phase}" data-booking-code="${esc(row.confirmation_code)}">Pay ${phase} · ${dollars(cents)}</button>`;
  const statusText = {
    pending: 'Application received. Prestige will review your reservation.',
    confirmed: 'Prestige has confirmed your reservation.',
    active: 'Your rental is in progress.',
    completed: 'Your rental is complete.',
    cancelled: 'This reservation was cancelled.'
  }[row.status] ?? '';
  return `<article><h3>${esc(app?.vehicle_name ?? row.prestige_vehicles?.name ?? 'Vehicle reservation')}</h3>
    <p>${row.status === 'pending' ? 'Booking reference' : 'Confirmation code'} <strong>${esc(row.confirmation_code)}</strong></p>
    <p>${esc(statusText)}</p>
    <dl class="totals"><dt>Status</dt><dd>${esc(row.status)}</dd><dt>Agreement</dt><dd>${esc(signing)}</dd>
    <dt>Pickup</dt><dd>${esc(dates[0])}</dd><dt>Return</dt><dd>${esc(dates[1])}</dd>
    ${app ? `<dt>Renter</dt><dd>${esc(app.full_name)}</dd><dt>Email</dt><dd>${esc(app.email)}</dd>
    <dt>Phone</dt><dd>${esc(app.phone)}</dd><dt>Physical address</dt><dd>${esc(app.physical_address)}</dd>
    <dt>Intended use</dt><dd>${esc(useLabels[app.intended_use])}</dd><dt>Delivery</dt><dd>${app.delivery ? 'Requested' : 'Pickup'}</dd>
    <dt>Coverage</dt><dd>${app.coverage === 'own' ? 'Your own coverage' : 'Prestige coverage'}</dd>
    <dt>ID review</dt><dd>${app.id_verified ? 'Verified' : 'Pending'}</dd><dt>Coverage review</dt><dd>${app.coverage_verified ? 'Verified' : 'Pending'}</dd>` : ''}</dl>
    ${app ? priceDetails(app.rental_cents, app.coverage_cents, app.delivery_cents, row.total_cents, app.deposit_cents, app.deposit_received) : `<p>Rental total: ${dollars(row.total_cents)}</p>`}
    ${balancePaid || app?.deposit_received && balance === 0 ? '<p><strong>Balance paid.</strong></p>' : app?.deposit_received && balance > 0 ? '<p>The remaining balance is due at pickup.</p>' : ''}
    ${payments && depositDue ? paymentButton('deposit', app.deposit_cents) : ''}
    ${payments && balanceDue ? paymentButton('balance', balance) : ''}
    ${!payments && row.status === 'pending' && (!app || !app.deposit_received) ? '<p>Contact Prestige to arrange your deposit.</p>' : ''}
    ${app?.deposit_received && agreementSent ? '<p role="status"><strong>Deposit received. Check your email to sign your rental contract.</strong></p>' : ''}
    ${app?.deposit_received && ['awaiting_signature','queued'].includes(row.agreement_status) ? '<p role="status">Deposit received. The contract email is pending. Once it is sent, check your email for the signing link.</p>' : ''}
    ${app?.deposit_received && row.agreement_status === 'needs_review' ? '<p role="status">Deposit received. Contact Prestige for an update on the contract email.</p>' : ''}
    <p><a href="#contact" data-close-reservation>Contact Prestige about your reservation</a></p></article>`;
}

async function showLiveBookings(code = new URL(location.href).searchParams.get('booking'), newlySubmitted = false) {
  open('My booking', code ? `<p>Confirmation code <strong>${esc(code)}</strong></p><p>Loading reservation details…</p>` : '<p>Loading reservations…</p>');
  if (!(await supportsFullApplication())) return showLegacyBookings(code);
  const user = await verifiedUser();
  if (!user) {
    open('Find my booking', '<label>Email<input type="email" id="booking-email" required autocomplete="email"></label>');
    get('booking-email').after(emailVerification(get('booking-email'), () => showLiveBookings(code)));
    return;
  }
  let query = client.from('prestige_bookings').select('id,confirmation_code,rental_period,status,agreement_status,total_cents,prestige_vehicles(name),prestige_rental_applications(full_name,email,phone,physical_address,intended_use,coverage,delivery,vehicle_name,rental_cents,coverage_cents,delivery_cents,deposit_cents,deposit_received,id_verified,coverage_verified)')
    .eq('renter_id', user.id).order('created_at', { ascending: false });
  if (code) query = query.eq('confirmation_code', code.toUpperCase());
  const { data, error } = await query;
  if (error) { note(error.message); return; }
  let payments = null;
  if (window.prestigeOnlinePayments && data.length) {
    const result = await client.from('prestige_rental_payments').select('booking_id,phase,state')
      .in('booking_id', data.map(row => row.id));
    if (!result.error) payments = result.data;
  }
  open(newlySubmitted ? 'Application submitted' : code ? 'Reservation details' : 'My bookings', '<button type="button" class="plain" data-renter-sign-out>Sign out</button>' +
    (data.length ? data.map(row => bookingDetails(row, payments?.filter(payment => payment.booking_id === row.id))).join('<hr>') : '<p>No matching reservations for this verified account.</p>'));
  if (code && new URL(location.href).searchParams.get('payment') === 'return') {
    const paid = data[0]?.prestige_rental_applications;
    const app = Array.isArray(paid) ? paid[0] : paid;
    if (!app?.deposit_received || payments?.some(payment => payment.phase === 'balance' && payment.state === 'open')) {
      note('Payment verification may take a moment. Refresh this page to check the status.');
    }
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button?.dataset.rentalPay) {
    button.disabled = true;
    void (async () => {
      try {
        const { data, error } = await client.functions.invoke('rental-checkout', {
          body: { code: button.dataset.bookingCode, phase: button.dataset.rentalPay }
        });
        if (error) throw error;
        const target = new URL(data.url);
        if (target.origin !== 'https://checkout.stripe.com') throw new Error('Unexpected checkout URL.');
        location.assign(target.href);
      } catch {
        note('Could not open checkout. Refresh My booking or contact Prestige.');
      } finally {
        button.disabled = false;
      }
    })();
  }
  if (button?.dataset.liveReserve) void reserveVehicle(button.dataset.liveReserve).catch(error => open('Reservation', '<p>' + esc(error.message) + '</p>'));
  if (button?.hasAttribute('data-renter-sign-out')) {
    void client.auth.signOut({ scope: 'local' }).then(({ error }) => {
      if (error) note(error.message);
      else void showLiveBookings();
    });
  }
  if (event.target.closest('[data-close-reservation]')) dialog.close();
});

if (new URL(location.href).searchParams.has('booking')) {
  document.addEventListener('DOMContentLoaded', () => void showLiveBookings().catch(error => note(error.message)));
}
