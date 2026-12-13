'use strict';
const roles={owner:['operations','calendar','bookings','fleet','branding','reports','staff'],manager:['operations','calendar','bookings','fleet','reports'],fleet:['calendar','fleet'],finance:['reports']};
const sessionKey='prestige-demo-admin';
const staffUser=(state=read())=>state.staff?.find(user=>user.id===sessionStorage.getItem(sessionKey)&&!user.disabled);
const permits=(area,state)=>roles[staffUser(state)?.role]?.includes(area)??false;
function requireArea(area,state){if(!permits(area,state))throw Error('Your role cannot perform this action.');}
async function staffHash(password,salt){
  const encode=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',encode.encode(password),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encode.encode(salt),iterations:210000},key,256);
  return Array.from(new Uint8Array(bits),n=>n.toString(16).padStart(2,'0')).join('');
}
async function staffCredential(data,role){
  const email=data.email.trim().toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||data.password.length<12)throw Error('Enter an email and a demo password of at least 12 characters.');
  const salt=randomId();
  return {id:randomId(),email,role,salt,hash:await staffHash(data.password,salt)};
}
const credentialFields=()=>'<label>Email<input type="email" name="email" required autocomplete="username"></label><label>Demo password<input type="password" name="password" minlength="12" maxlength="128" required></label>';
function staffView(state){
  return `<h2>Staff access</h2><p>Managers handle reservations, fleet and reports. Fleet staff manage vehicles and calendar blocks. Finance staff view reports.</p>
  <form class="admin-form fields" data-action="staff">${credentialFields()}<label>Role<select name="role"><option value="manager">Manager</option><option value="fleet">Fleet</option><option value="finance">Finance</option></select></label><button class="button">Create demo staff account</button></form>
  <ul>${state.staff.map(user=>`<li>${esc(user.email)} · ${esc(user.role)}${user.role==='owner'?'':` · <button class="plain" data-staff-toggle="${esc(user.id)}">${user.disabled?'Restore access':'Revoke access'}</button>`}</li>`).join('')}</ul>`;
}
let reportDays=30;
function reportView(data){
  const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'});
  const start=shift(day(),1-reportDays);
  const daily=Array.from({length:reportDays},(_,i)=>({day:shift(start,i),gross:0,refunds:0}));
  const vehicles=new Map(data.fleet.map(c=>[c.id,{name:c.name,net:0}]));
  for(const b of data.bookings){
    for(const event of b.ledger||[{at:b.created,amount:b.paid-(b.refund||0)}]){
      const row=daily.find(r=>r.day===date.format(new Date(event.at)));if(!row)continue;
      if(event.amount>=0)row.gross+=event.amount;else row.refunds-=event.amount;
      if(vehicles.has(b.carId))vehicles.get(b.carId).net+=event.amount;
    }
  }
  const gross=daily.reduce((n,r)=>n+r.gross,0), refunds=daily.reduce((n,r)=>n+r.refunds,0);
  const balance=data.bookings.filter(b=>b.status==='confirmed').reduce((n,b)=>n+Math.max(0,b.quote.total-b.paid),0);
  const peak=Math.max(1,...daily.map(r=>r.gross));
  return `<div class="ops-toolbar"><h2>Financial overview</h2><label>Period <select id="report-period">${[7,30,90].map(n=>`<option value="${n}" ${n===reportDays?'selected':''}>Last ${n} days</option>`).join('')}</select></label></div>
  <div class="ops-metrics">${[['Collected',gross],['Refunds',refunds],['Net receipts',gross-refunds],['Open balances · all dates',balance]].map(([label,value])=>`<section><span>${label}</span><strong>${dollars(value)}</strong></section>`).join('')}</div>
  <section><h2>Daily collections</h2><p>${start} to ${day()} · Eastern time</p><div class="report-bars" aria-hidden="true">${daily.map(r=>`<div title="${r.day}: ${dollars(r.gross)}" style="height:${Math.max(2,r.gross/peak*100)}%"></div>`).join('')}</div>
  <details><summary>Daily breakdown</summary>${daily.map(r=>`<p>${r.day} · Collected ${dollars(r.gross)} · Refunded ${dollars(r.refunds)}</p>`).join('')}</details></section>
  <section><h2>Net receipts by vehicle</h2>${[...vehicles.values()].sort((a,b)=>b.net-a.net).map(v=>`<p>${esc(v.name)} · <strong>${dollars(v.net)}</strong></p>`).join('')}<button class="button" data-export>Export reservation history</button></section>`;
}
