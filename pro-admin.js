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

const navSymbols = { 'live-overview': '⌂', 'live-fleet': '◇', 'live-bookings': '▤', 'live-reports': '▥', 'site-editor': '▣', 'live-staff': '♙' };
let bookingFilter = null;
const filterNote = document.querySelector('#booking-filter-status');
const clearFilter = document.querySelector('#clear-booking-filter');

function filterBookingList() {
  filterNote.hidden = !bookingFilter;
  clearFilter.hidden = !bookingFilter;
  filterNote.textContent = bookingFilter?.label ?? '';
  for (const row of bookingList.children) {
    row.hidden = !!bookingFilter && !bookingFilter.ids.has(row.dataset.recordId);
  }
  if (bookingFilter && ![...bookingList.children].some(row => !row.hidden)) {
    filterNote.textContent += ' · No matching bookings';
  }
}

function selectAdminView(id, options = {}) {
  if (!access.includes(id)) return;
  view = id;
  bookingFilter = options.filter ?? null;
  renderNavigation();
  filterBookingList();
  const section = document.getElementById(id);
  section.tabIndex = -1;
  section.focus({ preventScroll: true });
  if (id === 'live-staff') void getStaff();
  if (options.bookingId) {
    const row = [...bookingList.children].find(item => item.dataset.recordId === options.bookingId);
    if (row) {
      row.tabIndex = -1;
      row.focus();
      row.scrollIntoView({ block: 'nearest' });
    }
  } else section.scrollIntoView({ block: 'nearest' });
}

function renderNavigation() {
  if (!access.includes(view)) view = access[0];
  nav.replaceChildren(...access.map(id => {
    const button = document.createElement('button');
    const mark = document.createElement('span');
    mark.setAttribute('aria-hidden','true');
    mark.textContent = navSymbols[id];
    button.append(mark, document.createTextNode(sections[id]));
    button.setAttribute('aria-pressed', String(view === id));
    button.onclick = () => selectAdminView(id);
    return button;
  }));
  document.querySelector('#admin-page-title').textContent = view === 'live-overview' ? 'Operations' : sections[view];
  for (const id of Object.keys(sections)) document.getElementById(id).hidden = view !== id;
}

clearFilter.onclick = () => { bookingFilter = null; filterBookingList(); };
document.querySelector('#overview-add-vehicle').onclick = () => {
  selectAdminView('live-fleet');
  vehicleForm.reset();
  document.querySelector('#vehicle-editor').open = true;
  vehicleForm.elements.namedItem('name').focus();
};

const applicationFor = booking => Array.isArray(booking.prestige_rental_applications)
  ? booking.prestige_rental_applications[0] : booking.prestige_rental_applications;

function renderOverviewBookings(bookings, canReview) {
  const rows = document.querySelector('#overview-reservations');
  const attention = document.querySelector('#overview-attention');
  rows.replaceChildren(...bookings.slice(0, 5).map(booking => {
    const row = document.createElement('tr');
    const link = document.createElement('button');
    link.type = 'button';
    link.textContent = booking.confirmation_code ?? booking.id;
    link.onclick = () => selectAdminView('live-bookings', { bookingId: booking.id });
    row.insertCell().append(link);
    row.insertCell().textContent = applicationFor(booking)?.full_name ?? '—';
    row.insertCell().textContent = booking.prestige_vehicles?.name ?? applicationFor(booking)?.vehicle_name ?? '—';
    row.insertCell().textContent = booking.status.replace(/^./, value => value.toUpperCase());
    return row;
  }));
  if (!rows.children.length) {
    const cell = rows.insertRow().insertCell();
    cell.colSpan = 4;
    cell.textContent = 'No reservations yet.';
  }
  const open = bookings.filter(booking => !['cancelled','completed'].includes(booking.status));
  const tasks = [
    ...(canReview ? [
      ['Review applications', booking => { const app = applicationFor(booking); return !!app && (!app.id_verified || !app.coverage_verified); }],
      ['Check pending deposits', booking => { const app = applicationFor(booking); return !!app && !app.deposit_received; }]
    ] : []),
    ['Review unsigned contracts', booking => !!booking.agreement_status && !['not_requested','completed','cancelled','voided'].includes(booking.agreement_status)]
  ];
  attention.replaceChildren(...tasks.map(([label, predicate]) => {
    const ids = new Set(open.filter(predicate).map(booking => booking.id));
    const button = document.createElement('button');
    const count = document.createElement('span');
    count.textContent = ids.size + ' ›';
    button.append(label, count);
    button.onclick = () => selectAdminView('live-bookings', { filter: { label, ids } });
    return button;
  }));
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
  const canReview = ['owner', 'manager'].includes(role);
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(new Date());
  document.querySelector('#overview-add-vehicle').hidden = !canSeeFleet;
  document.querySelector('#overview-bookings').hidden = !canSeeBookings;
  const pending = bookings.filter(booking => booking.status === 'pending');
  const deposits = bookings.reduce((sum, booking) => {
    const app = applicationFor(booking);
    return sum + (app?.deposit_received ? app.deposit_cents : 0);
  }, 0);
  metrics(document.querySelector('#overview-metrics'), [
    ...(canSeeFleet ? [['Published vehicles', fleet.filter(car => car.published).length],
      ...(!canSeeBookings ? [['Fleet vehicles', fleet.length]] : [])] : []),
    ...(canSeeBookings ? [
      [canReview ? 'Pending applications' : 'Pending bookings', canReview ? pending.filter(applicationFor).length : pending.length],
      ...(canReview ? [['Deposits received', money.format(deposits / 100)]] : []),
      ['Pickups today', bookings.filter(booking => ['confirmed','active'].includes(booking.status)
        && booking.rental_period?.slice(1, 11) === today).length]
    ] : [])
  ]);
  if (canSeeBookings) renderOverviewBookings(bookings, canReview);
  filterBookingList();
  renderReport();
  renderNavigation();
});

signOut.addEventListener('click', () => {
  reportBookings = [];
  bookingFilter = null;
  view = 'live-overview';
  document.querySelector('#overview-reservations').replaceChildren();
  document.querySelector('#overview-attention').replaceChildren();
  document.querySelector('#overview-metrics').replaceChildren();
  staffList.replaceChildren();
  staffForm.reset();
  staffStatus.textContent = '';
});
