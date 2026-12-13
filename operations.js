'use strict';
let calendarStart=day();
const panel=()=>document.querySelector('#reservation-panel');
let selectedBooking='';
function refreshReservation(){
  if(!panel().open)return;
  const booking=read().bookings.find(b=>b.code===selectedBooking);
  if(!booking){panel().close();return;}
  const {code,vehicle,name,start,end,agreement,review,quote,paid}=booking;
  document.querySelector('#reservation-detail').innerHTML=`<p class="eyebrow">${esc(code)}</p><h2>${esc(vehicle)}</h2>
    <p>${esc(name)} · ${esc(booking.status)}</p><dl class="totals"><dt>Pickup</dt><dd>${esc(start)}</dd><dt>Return</dt><dd>${esc(end)}</dd>
    <dt>Agreement</dt><dd>${esc(agreement)}</dd><dt>ID review</dt><dd>${esc(review)}</dd><dt>Total</dt><dd>${dollars(quote.total)}</dd>
    <dt>Paid</dt><dd>${dollars(paid)}</dd><dt>Balance</dt><dd>${dollars(booking.status==='confirmed'?Math.max(0,quote.total-paid):0)}</dd></dl>
    ${booking.status==='confirmed'?bookingForm(booking):''}`;
}
function openReservation(code){selectedBooking=code;document.querySelector('#panel-status').textContent='';panel().showModal();refreshReservation();}
function addFleetBlock(state,data){
  const {carId,start,end,kind}=data;
  if(!state.fleet.some(c=>c.id===carId&&!c.archived)||!validDate(start)||!validDate(end)||start<day()||start>=end||!['Maintenance','Cleaning'].includes(kind))throw Error('Check the vehicle, dates and block type.');
  if(nextDate(state,{id:carId},start,end)!==start)throw Error('This block overlaps another booking or fleet block.');
  (state.blocks??=[]).push({id:randomId(),carId,start,end,kind});
}
function attention(b,date){
  return [b.end<date?'Return overdue':'',b.agreement==='Awaiting signature'?'Agreement unsigned':'',
    b.review==='Pending sample review'?'ID review pending':'',b.quote.total>b.paid&&b.start<=date?'Balance due':''].filter(Boolean);
}
function renderOperations(data,tab){
  const today=day(), bookings=data.bookings.filter(b=>b.status==='confirmed');
  const fleet=data.fleet.filter(c=>!c.archived), blocks=data.blocks||[];
  const item=(b,labels)=>`<li><button class="ops-item" data-reservation="${esc(b.code)}"><strong>${esc(b.vehicle)}</strong>
    <small>${esc(b.code+' · '+b.name)}</small><span>${esc(labels.join(' · '))}</span></button></li>`;
  if(tab==='operations'){
    const scheduled=bookings.filter(b=>b.start===today||b.end===today);
    const queue=bookings.map(b=>({b,issues:attention(b,today)})).filter(x=>x.issues.length)
      .sort((a,b)=>Number(b.b.end<today)-Number(a.b.end<today)||a.b.start.localeCompare(b.b.start));
    const ready=fleet.filter(c=>nextDate(data,c,today,shift(today,1))===today).length;
    return `<div class="ops-metrics">${[[scheduled.length,'Today’s bookings'],[ready,'Vehicles available today'],[queue.length,'Need attention']].map(([n,label])=>`<section><strong>${n}</strong><span>${label}</span></section>`).join('')}</div>
    <div class="ops-grid"><section><h2>Today’s operations</h2><p>${today}</p><ul>${scheduled.map(b=>item(b,[b.start===today?'Pickup':'Return'])).join('')||'<li>No pickups or returns today.</li>'}</ul></section>
    <section><h2>Needs attention</h2><ul>${queue.map(x=>item(x.b,x.issues)).join('')||'<li>No open issues.</li>'}</ul></section></div>`;
  }
  const dates=Array.from({length:7},(_,i)=>shift(calendarStart,i));
  return `<section><div class="ops-toolbar"><h2>Fleet calendar</h2><div><button class="plain" data-week="-7" aria-label="Previous week">‹</button> <button class="plain" data-week="7" aria-label="Next week">›</button></div></div>
    <div class="ops-scroll"><table><thead><tr><th>Vehicle</th>${dates.map(d=>`<th scope="col"><time datetime="${d}">${d.slice(5)}</time></th>`).join('')}</tr></thead><tbody>
    ${fleet.map(car=>`<tr><th scope="row">${esc(car.name)}</th>${dates.map(d=>{
      const b=bookings.find(x=>x.carId===car.id&&x.start<=d&&x.end>d);
      const block=blocks.find(x=>x.carId===car.id&&x.start<=d&&x.end>d);
      return `<td>${b&&!permits('bookings')?'Booked':b?`<button class="ops-chip" data-reservation="${esc(b.code)}">Booked</button>`:block?esc(block.kind):d<(car.from||'')?'Unavailable':'Open'}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div></section>
    <section><h2>Fleet blocks</h2><form class="admin-form" data-action="block"><div class="fields">
      <label>Vehicle<select name="carId" required>${fleet.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label>
      <label>Type<select name="kind"><option>Maintenance</option><option>Cleaning</option></select></label>
      <label>Start<input type="date" name="start" min="${today}" required></label><label>Available again<input type="date" name="end" min="${today}" required></label>
      </div><button class="button">Add block</button></form>${blocks.filter(b=>b.end>today).map(b=>`<p>${esc((data.fleet.find(c=>c.id===b.carId)?.name||'Vehicle')+' · '+b.kind+' · '+b.start+' to '+b.end)} <button class="plain" data-unblock="${esc(b.id)}">Remove block</button></p>`).join('')}</section>`;
}
