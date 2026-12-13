'use strict';

const sections = {
  'live-overview': 'Overview',
  'live-fleet': 'Fleet',
  'live-bookings': 'Bookings',
  'live-reports': 'Reports',
  'site-editor': 'Website',
  'live-staff': 'Staff access'
};
const nav = document.querySelector('#operations-nav');
const staffForm = document.querySelector('#staff-form');
const staffStatus = document.querySelector('#staff-status');
const staffList = document.querySelector('#staff-list');
let view = 'live-overview';
let access = [];
let reportBookings = [];

function renderNavigation() {
  if (!access.includes(view)) view = access[0];
  nav.replaceChildren(...access.map(id => {
    const button = document.createElement('button');
    button.textContent = sections[id];
    button.setAttribute('aria-pressed', String(view === id));
    button.onclick = () => {
      view = id;
      renderNavigation();
      if (id === 'live-staff') void getStaff();
    };
    return button;
  }));
  for (const id of Object.keys(sections)) document.getElementById(id).hidden = view !== id;
}

function metrics(destination, values) {
  destination.replaceChildren(...values.map(([label, value]) => {
    const card = document.createElement('section');
    const caption = document.createElement('span');
    const number = document.createElement('strong');
    caption.textContent = label;
    number.textContent = value;
    card.append(caption, number);
    return card;
  }));
}

const reportRange = document.querySelector('#report-range');
function reportRows() {
  const days = Number(reportRange.value);
  const cutoff = Date.now() - days * 86400000;
  return reportBookings.filter(booking => !days || Date.parse(booking.created_at) >= cutoff);
}

function renderReport() {
  const rows = reportRows();
  const total = rows.filter(row => row.status !== 'cancelled').reduce((sum, row) => sum + row.total_cents, 0);
  metrics(document.querySelector('#report-metrics'), [
    ['Bookings', rows.length], ['Cancelled', rows.filter(row => row.status === 'cancelled').length],
    ['Booked value, excluding cancellations', money.format(total / 100)]
  ]);
}
reportRange.onchange = renderReport;

document.querySelector('#download-report').onclick = () => {
  const rows = [['Booking ID', 'Confirmation code', 'Agreement status', 'Vehicle', 'Rental dates', 'Status', 'Total cents', 'Created at'],
    ...reportRows().map(row => [row.id, row.confirmation_code, row.agreement_status, row.prestige_vehicles?.name, row.rental_period, row.status, row.total_cents, row.created_at])];
  const csv = rows.map(row => row.map(value => {
    const safe = String(value ?? '').replace(/^\s*[=+@-]/, match => "'" + match);
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'prestige-booking-report.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

async function getStaff() {
  const { data, error } = await client.rpc('prestige_list_staff');
  if (membership !== 'owner') return;
  if (error) {
    staffStatus.textContent = error.message;
    return;
  }
  staffList.replaceChildren(...data.map(member => {
    const row = document.createElement('li');
    row.textContent = [member.email, member.role, member.active ? 'Active' : 'Revoked'].join(' · ');
    if (member.role !== 'owner') {
      const edit = document.createElement('button');
      edit.className = 'plain';
      edit.textContent = 'Edit access';
      edit.onclick = () => {
        staffForm.elements.email.value = member.email;
        staffForm.elements.role.value = member.role;
        staffForm.elements.enabled.value = String(member.active);
        staffForm.elements.role.focus();
      };
      row.append(' ', edit);
    }
    return row;
  }));
}

staffForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (membership !== 'owner') return;
  const data = new FormData(staffForm);
  event.submitter.disabled = true;
  try {
    const result = await client.rpc('prestige_manage_staff', {
      target_email: data.get('email').trim(),
      target_role: data.get('role'),
      enabled: data.get('enabled') === 'true'
    });
    if (result.error) throw result.error;
    staffStatus.textContent = 'Staff access saved.';
    staffForm.reset();
    await getStaff();
  } catch (error) {
    staffStatus.textContent = error.message;
  } finally {
    event.submitter.disabled = false;
  }
});

workspace.addEventListener('records-loaded', ({ detail: { role, fleet, bookings } }) => {
  const canSeeFleet = fleetRoles.includes(role), canSeeBookings = bookingRoles.includes(role);
  access = ['live-overview', ...(canSeeFleet ? ['live-fleet'] : []),
    ...(canSeeBookings ? ['live-bookings', 'live-reports'] : []),
    ...(role === 'owner' ? ['site-editor', 'live-staff'] : [])];
  reportBookings = bookings;
  metrics(document.querySelector('#overview-metrics'), [
    ...(canSeeFleet ? [['Fleet vehicles', fleet.length], ['Published vehicles', fleet.filter(car => car.published).length]] : []),
    ...(canSeeBookings ? [['Pending bookings', bookings.filter(booking => booking.status === 'pending').length],
      ['Confirmed or active', bookings.filter(booking => ['confirmed', 'active'].includes(booking.status)).length]] : [])
  ]);
  renderReport();
  renderNavigation();
});

signOut.addEventListener('click', () => {
  reportBookings = [];
  staffList.replaceChildren();
  staffForm.reset();
  staffStatus.textContent = '';
});
