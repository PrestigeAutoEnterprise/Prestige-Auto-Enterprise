'use strict';

const login = document.querySelector('#login');
const form = document.querySelector('#login-form');
const workspace = document.querySelector('#live-workspace');
const statusMessage = document.querySelector('#connection-status');
const signOut = document.querySelector('#sign-out');
const vehicleForm = document.querySelector('#vehicle-form');
const vehicleList = document.querySelector('#vehicle-list');
const bookingList = document.querySelector('#booking-list');
const fleetRoles = ['owner', 'manager', 'fleet'];
const bookingRoles = ['owner', 'manager', 'finance'];
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
let membership;
let revision = 0;

async function verifiedRole() {
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) throw new Error('Sign in with your Prestige staff account.');
  const result = await client.from('prestige_staff').select('role,active')
    .eq('user_id', user.id).maybeSingle();
  if (result.error) throw result.error;
  if (!result.data?.active || ![...fleetRoles, ...bookingRoles].includes(result.data.role)) {
    throw new Error('This account has no active Prestige staff access.');
  }
  return result.data.role;
}

function showSignIn(message) {
  membership = null;
  document.querySelector('#site-editor').hidden = true;
  workspace.hidden = true;
  document.querySelector('#operations-nav').hidden = true;
  document.querySelector('#admin-account').hidden = true;
  document.querySelector('#admin-page-title').textContent = 'Operations';
  signOut.hidden = true;
  vehicleList.replaceChildren();
  bookingList.replaceChildren();
  vehicleForm.reset();
  login.hidden = false;
  statusMessage.textContent = message;
}

function editVehicle(vehicle) {
  const { elements } = vehicleForm;
  elements.id.value = vehicle.id;
  elements.name.value = vehicle.name;
  elements.description.value = vehicle.description;
  elements.rate.value = vehicle.daily_rate_cents / 100;
  elements.published.checked = vehicle.published;
  document.querySelector('#vehicle-editor').open = true;
  document.querySelector('#fleet-preset').disabled = true;
  for (const key of Object.keys(fleetFields)) elements.namedItem(key).value = vehicle.details?.[key] ?? '';
  elements.photos.value = (vehicle.photos ?? []).join('\n');
  elements.name.focus();
}

function renderList(list, records, describe, action) {
  const entries = records.map(record => {
    const row = document.createElement('li');
    row.textContent = describe(record);
    row.dataset.recordId = record.id;
    if (action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'plain';
      button.textContent = 'Edit vehicle';
      button.addEventListener('click', () => action(record));
      row.append(' ', button);
    }
    if (list === bookingList && ['owner', 'manager'].includes(membership)) {
      row.append(' ', bookingStatusControl(record), applicationReview(record));
    }
    return row;
  });
  if (!entries.length) {
    const empty = document.createElement('li');
    empty.textContent = 'No records yet.';
    entries.push(empty);
  }
  list.replaceChildren(...entries);
}


function applicationReview(booking) {
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = 'Renter application and documents';
  details.append(summary);
  details.addEventListener('toggle', async () => {
    if (!details.open || details.children.length > 1) return;
    const panel = document.createElement('div');
    panel.textContent = 'Loading application…';
    details.append(panel);
    const { data, error } = await client.from('prestige_rental_applications').select('*').eq('booking_id', booking.id).maybeSingle();
    if (error || !data) {
      panel.textContent = error?.message ?? 'No application is attached.';
      return;
    }
    panel.textContent = '';
    for (const [label, value] of Object.entries({
      Renter: data.full_name, Email: data.email, Phone: data.phone, Address: data.physical_address,
      'Date of birth': data.dob, 'Intended use': data.intended_use, 'Coverage option': data.coverage,
      Delivery: data.delivery ? 'Requested' : 'Pickup'
    })) {
      const line = document.createElement('p');
      line.textContent = label + ' · ' + value;
      panel.append(line);
    }
    for (const [label, object] of [['Government ID', data.id_path], ['Insurance proof', data.proof_path]]) {
      if (!object) continue;
      const button = document.createElement('button');
      button.className = 'plain';
      button.textContent = 'Get private link for ' + label;
      button.onclick = async () => {
        const result = await client.storage.from('prestige-private-documents').createSignedUrl(object, 60, { download: true });
        if (result.error) { statusMessage.textContent = result.error.message; return; }
        const link = document.createElement('a');
        link.href = result.data.signedUrl;
        link.textContent = 'Download ' + label;
        link.rel = 'noreferrer';
        button.replaceWith(link);
      };
      panel.append(button);
    }
    const review = document.createElement('form');
    const flags = {id_verified: 'ID verified', coverage_verified: 'Coverage verified', deposit_received: 'Deposit received outside this website'};
    for (const [key, caption] of Object.entries(flags)) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.name = key;
      input.checked = data[key];
      label.append(input, caption);
      review.append(label);
    }
    const save = document.createElement('button');
    save.className = 'plain';
    save.textContent = 'Save review';
    review.append(save);
    review.onsubmit = async event => {
      event.preventDefault();
      const values = new FormData(review);
      save.disabled = true;
      try {
        const { error } = await client.from('prestige_rental_applications')
          .update(Object.fromEntries(Object.keys(flags).map(key => [key, values.has(key)])))
          .eq('booking_id', booking.id).select('booking_id').single();
        statusMessage.textContent = error?.message ?? 'Application review saved.';
      } finally { save.disabled = false; }
    };
    panel.append(review);
  });
  return details;
}

function bookingStatusControl(booking) {
  const control = document.createElement('form');
  const status = document.createElement('select');
  status.setAttribute('aria-label', 'Status for booking ' + booking.id);
  for (const value of ['pending', 'confirmed', 'active', 'completed', 'cancelled']) {
    status.append(new Option(value, value, false, value === booking.status));
  }
  const save = document.createElement('button');
  save.className = 'plain';
  save.textContent = 'Save booking status';
  control.append(status, save);
  control.onsubmit = async event => {
    event.preventDefault();
    save.disabled = true;
    try {
      const { error } = await client.from('prestige_bookings').update({ status: status.value })
        .eq('id', booking.id).eq('status', booking.status).select('id').single();
      if (error) throw error;
      await loadWorkspace();
      if (membership) statusMessage.textContent = 'Booking status saved.';
    } catch (error) {
      statusMessage.textContent = error.message;
    } finally {
      save.disabled = false;
    }
  };
  return control;
}

async function loadWorkspace() {
  const request = ++revision;
  try {
    const role = await verifiedRole();
    const canSeeFleet = fleetRoles.includes(role);
    const canSeeBookings = bookingRoles.includes(role);
    const [fleet, bookings] = await Promise.all([
      canSeeFleet ? client.from('prestige_vehicles')
        .select('id,name,description,daily_rate_cents,published,photos,details').order('name') : {},
      canSeeBookings ? client.from('prestige_bookings')
        .select('id,confirmation_code,agreement_status,rental_period,status,total_cents,created_at,prestige_vehicles(name),prestige_rental_applications(full_name,vehicle_name,deposit_cents,deposit_received,id_verified,coverage_verified)').order('created_at', { ascending: false }) : {}
    ]);
    if (request !== revision) return;
    if (fleet.error || bookings.error) throw fleet.error || bookings.error;
    membership = role;
    document.querySelector('#site-editor').hidden = role !== 'owner';
    if (role === 'owner') void refreshSiteEditor();
    renderList(vehicleList, fleet.data ?? [],
      car => [car.name, money.format(car.daily_rate_cents / 100), car.published ? 'Published' : 'Draft'].join(' · '), editVehicle);
    renderList(bookingList, bookings.data ?? [],
      booking => [booking.confirmation_code ?? booking.id, booking.prestige_vehicles?.name ?? 'Vehicle', booking.rental_period, booking.status, money.format(booking.total_cents / 100), 'Agreement: ' + booking.agreement_status.replaceAll('_', ' ')].join(' · '));
    document.querySelector('#staff-role').textContent = role;
    document.querySelector('#live-fleet').hidden = !canSeeFleet;
    document.querySelector('#live-bookings').hidden = !canSeeBookings;
    login.hidden = true;
    workspace.hidden = false;
    document.querySelector('#operations-nav').hidden = false;
    document.querySelector('#admin-account').hidden = false;
    signOut.hidden = false;
    statusMessage.textContent = 'Connected to Prestige Supabase.';
    workspace.dispatchEvent(new CustomEvent('records-loaded', { detail: { role, fleet: fleet.data ?? [], bookings: bookings.data ?? [] } }));
  } catch (error) {
    if (request !== revision) return;
    showSignIn(error.message);
    const { data } = await client.auth.getSession();
    if (request === revision) {
      signOut.hidden = !data.session;
      document.querySelector('#admin-account').hidden = !data.session;
      document.querySelector('#staff-role').textContent = '';
    }
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const values = new FormData(form);
  const button = event.submitter;
  button.disabled = true;
  try {
    const result = await client.auth.signInWithPassword({
      email: values.get('email').trim(),
      password: values.get('password')
    });
    if (result.error) throw result.error;
    form.reset();
    await loadWorkspace();
  } catch (error) {
    statusMessage.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

signOut.addEventListener('click', async () => {
  ++revision;
  showSignIn('Signing out…');
  const { error } = await client.auth.signOut({ scope: 'local' });
  statusMessage.textContent = error?.message ?? 'Signed out.';
  signOut.hidden = !error;
});

document.querySelector('#refresh-records').addEventListener('click', loadWorkspace);

async function imageFile(file){
  if(!file?.size)return '';
  if(file.size>750000||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Use a PNG, JPEG or WebP up to 750 KB.');
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Photo could not be read.'));reader.readAsDataURL(file);});
}

vehicleForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!fleetRoles.includes(membership)) return;
  const button = event.submitter;
  const values = new FormData(vehicleForm);
  const id = values.get('id');
  const record = {
    photos: values.get('photos').split(/\r?\n/).map(safeImage).filter(Boolean),
    details: readVehicleFields(values),
    name: values.get('name').trim(),
    description: values.get('description').trim(),
    daily_rate_cents: Math.round(Number(values.get('rate')) * 100),
    published: values.has('published')
  };
  button.disabled = true;
  try {
    const uploads = values.getAll('uploads').filter(file => file.size);
    if (record.photos.length + uploads.length > 8) throw new Error('Use up to eight gallery images.');
    record.photos.push(...await Promise.all(uploads.map(imageFile)));
    const command = id ? client.from('prestige_vehicles').update(record).eq('id', id)
      : client.from('prestige_vehicles').insert(record);
    const { error } = await command.select('id').single();
    if (error) throw error;
    vehicleForm.reset();
    await loadWorkspace();
    if (membership) statusMessage.textContent = 'Vehicle saved.';
  } catch (error) {
    statusMessage.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

createVehicleFields();
setupFleetPresets();
vehicleForm.addEventListener('reset', () => { document.querySelector('#fleet-preset').disabled = false; });
loadWorkspace();
