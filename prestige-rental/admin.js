'use strict';
const root=document.querySelector('#admin'), status=document.querySelector('#status');
let tab='operations';
const auth=document.querySelector('#admin-auth'), workspace=document.querySelector('#workspace');
function authView(){
  const setup=!read().staff?.length;
  auth.innerHTML=`<div class="admin-login"><p class="eyebrow">Prestige Enterprise</p><h1>${setup?'Set up demo administration':'Staff sign in'}</h1><p>Use fictional credentials. This workspace stores demo data in this browser.</p><form>${credentialFields()}<button class="button">${setup?'Create owner account':'Sign in'}</button></form><p role="status" id="auth-status"></p></div>`;
}
auth.addEventListener('submit',async e=>{
  e.preventDefault();
  const form=e.target, data=Object.fromEntries(new FormData(form)), button=e.submitter;
  button.disabled=true;
  try{
    const state=read();
    let user;
    if(!state.staff?.length){
      user=await staffCredential(data,'owner');
      await change(current=>{if(current.staff?.length)throw Error('Owner setup was already completed.');current.staff=[user];});
    }else{
      user=state.staff.find(u=>u.email===data.email.trim().toLowerCase()&&!u.disabled);
      if(!user||await staffHash(data.password,user.salt)!==user.hash)throw Error('Invalid credentials or access revoked.');
    }
    sessionStorage.setItem(sessionKey,user.id);render();
  }catch(error){auth.querySelector('#auth-status').textContent=error.message;}
  finally{button.disabled=false;}
});

const field=(label,name,value='',type='text',attrs='')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
const options=(values,value)=>values.map(v=>`<option ${v===value?'selected':''}>${esc(v)}</option>`).join('');
function vehicle(c={}){
  return `<form class="admin-form" data-action="vehicle" data-id="${esc(c.id)}"><div class="fields">
  ${field('Listing title','name',c.name,'text','required maxlength="80"')}${field('Make','make',c.make,'text','required')}${field('Model','model',c.model,'text','required')}
  <label>Type<select name="type">${options(['Sedan','SUV'],c.type)}</select></label><label>City<select name="city">${options(Object.keys(LOCATIONS),c.city)}</select></label>
  ${field('Daily rate ($)','rate',c.rate?c.rate/100:'','number','required min="1" step=".01"')}${field('Available from','from',c.from,'date')}
  <label>Sample photo<select name="image">${options(['sedan.webp','luxury.webp','midsize.webp'],photo(c.image).startsWith('data:')?'':c.image)}</select></label>
  <label>Gallery photos (up to 8; uploads replace gallery)<input type="file" name="upload" multiple accept="image/jpeg,image/png,image/webp"></label>
  <label>Description<textarea name="description" required maxlength="1000">${esc(c.description)}</textarea></label></div>
  <div class="admin-gallery">${gallery(c).map((src,i)=>`<img src="${esc(src)}" alt="Vehicle photo ${i+1}">`).join('')}</div><button class="button">Save vehicle</button>${c.id?` <button class="plain" type="button" data-archive="${esc(c.id)}">${c.archived?'Restore listing':'Remove from fleet'}</button>`:''}</form>`;
}
function bookingForm(b){return `<form class="admin-form" data-action="booking" data-id="${esc(b.code)}"><div class="fields">
      ${field('Return date','end',b.end,'date','required')}${field('DocuSign signing link','signingUrl',b.signingUrl,'url')}<label>Agreement<select name="agreement">${options(['Awaiting signature','Signed (demo)'],b.agreement)}</select></label>
      <label>ID status<select name="review">${options(['Pending sample review','Verified (demo)','Declined (demo)'],b.review)}</select></label></div>
      <button name="task" value="save" class="button">Save changes</button>
      <button name="task" value="pay" class="plain">Record demo balance payment</button>
      <button name="task" value="cancel" class="plain">Cancel and record demo refund</button></form>`;}
function render(){
  const data=read(), user=staffUser(data);
  workspace.hidden=!user;
  auth.hidden=!!user;
  if(!user){root.replaceChildren();if(panel().open)panel().close();authView();return;}
  if(!permits(tab,data))tab=roles[user.role][0];
  document.querySelectorAll('[data-tab]').forEach(b=>b.hidden=!permits(b.dataset.tab,data));
  document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));
  if(tab==='operations'||tab==='calendar'){
    root.innerHTML=renderOperations(data,tab);
  }else if(tab==='fleet'){
    root.innerHTML='<h2>Fleet</h2><details><summary>Add vehicle</summary>'+vehicle()+'</details>'+data.fleet.map(c=>`<details><summary>${esc(c.name)}${c.archived?' · Removed':''}</summary>${vehicle(c)}</details>`).join('');
  }else if(tab==='branding'){
    const b=data.branding;
    root.innerHTML=`<h2>Site settings</h2><form class="admin-form" data-action="branding"><div class="fields">
    ${field('Headline','slogan',b.slogan,'text','required')}${field('Introduction','intro',b.intro)}${field('About us','about',b.about)}
    ${field('Phone for calls and texts','phone',b.phone,'tel')}${field('WhatsApp with country code','whatsapp',b.whatsapp,'tel')}${field('Contact email','email',b.email,'email')}
    ${field('Instagram URL','instagram',b.instagram,'url')}${field('Facebook URL','facebook',b.facebook,'url')}
    ${field('Demo tax rate (%)','tax',b.tax,'number','required min="0" max="100" step=".01"')}
    <label>Upload logo<input type="file" name="logo" accept="image/jpeg,image/png,image/webp"></label><label>Upload hero photo<input type="file" name="hero" accept="image/jpeg,image/png,image/webp"></label>
    </div><button class="button">Save site settings</button></form>`;
  }else if(tab==='reports'){
    root.innerHTML=reportView(data);
  }else if(tab==='staff'){
    root.innerHTML=staffView(data);
  }else{
    root.innerHTML='<h2>Reservation history</h2>'+(data.bookings.slice().reverse().map(b=>`<details><summary>${esc(b.code+' · '+b.vehicle+' · '+b.status)}</summary>
    <p>${esc(b.name+' · '+b.email+' · '+b.start+' to '+b.end)}</p><p>${esc(b.agreement+' · '+b.review)} · Demo paid ${dollars(b.paid)} · Due ${dollars(Math.max(0,b.quote.total-b.paid))}</p>
    ${b.status==='confirmed'?`${bookingForm(b)}`:''}</details>`).join('')||'<p>No reservations yet.</p>');
  }
}
async function imageFile(file){
  if(!file?.size)return '';
  if(file.size>750000||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Use a PNG, JPEG or WebP up to 750 KB.');
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Photo could not be read.'));reader.readAsDataURL(file);});
}
async function adminSubmit(e){
  e.preventDefault();const form=e.target, data=Object.fromEntries(new FormData(form)), button=e.submitter;
  if(button.disabled)return;button.disabled=true;
  try{
    const action=form.dataset.action;
    const area={vehicle:'fleet',branding:'branding',booking:'bookings',block:'calendar',staff:'staff'}[action];
    requireArea(area);
    const uploads=new FormData(form).getAll('upload').filter(file=>file.size);
    if(uploads.length>8)throw Error('Choose up to eight photos.');
    const staff=action==='staff'?await staffCredential(data,data.role):null;
    const images=action==='vehicle'?{gallery:await Promise.all(uploads.map(imageFile))}:action==='branding'?{logo:await imageFile(data.logo),hero:await imageFile(data.hero)}:{};
    if(action==='booking'&&button.value==='cancel'&&!confirm('Cancel this demo reservation and return the simulated amount paid?'))return;
    await change(state=>{
      requireArea(area,state);
      if(action==='staff'){
        if(!['manager','fleet','finance'].includes(staff.role)||state.staff.some(u=>u.email===staff.email))throw Error('Choose a valid role and a new email.');
        state.staff.push(staff);
      }else if(action==='block'){
        addFleetBlock(state,data);
      }else if(action==='vehicle'){
        const {name,make,model,type,city,from,description}=data, rate=Math.round(Number(data.rate)*100);
        if(!Object.hasOwn(LOCATIONS,city)||!['Sedan','SUV'].includes(type)||!Number.isSafeInteger(rate)||rate<100||![name,make,model,description].every(v=>v.trim()))throw Error('Check the vehicle fields.');
        const existing=state.fleet.find(c=>c.id===form.dataset.id);
        const previous=gallery(existing||{});
        const selected=photo(data.image);
        const galleryImages=images.gallery.length?images.gallery:
          previous.length&&(previous[0].startsWith('data:')||previous[0]===selected)?previous:[selected];
        const car={id:existing?.id||randomId(),name,make,model,type,city,from,description,rate,
          image:galleryImages[0],images:galleryImages,archived:existing?.archived||false};
        if(existing)Object.assign(existing,car);else state.fleet.push(car);
      }else if(action==='branding'){
        for(const key of ['instagram','facebook'])if(data[key]&&!webLink(data[key]))throw Error('Social links must use HTTPS.');
        for(const k of ['slogan','intro','about','phone','whatsapp','email','instagram','facebook'])state.branding[k]=data[k].trim();
        state.branding.tax=Number(data.tax);
        for(const k of ['logo','hero'])if(images[k])state.branding[k]=images[k];
      }else{
        const b=state.bookings.find(x=>x.code===form.dataset.id&&x.status==='confirmed');
        if(!b)throw Error('Booking unavailable.');
        const ledger=b.ledger??=[{at:b.created,amount:b.paid}];
        if(button.value==='cancel'){
          b.status='cancelled';b.refund=b.paid;ledger.push({at:new Date().toISOString(),amount:-b.paid});return;
        }
        if(button.value==='pay'){
          const owing=b.quote.total-b.paid;
          if(owing<=0)throw Error('Balance already paid.');
          b.paid+=owing;ledger.push({at:new Date().toISOString(),amount:owing});return;
        }
        if(data.end!==b.end){
          const car=state.fleet.find(c=>c.id===b.carId);
          if(!validDate(data.end)||data.end<b.end||nextDate(state,{...car,from:''},b.start,data.end,b.code)!==b.start)throw Error('The extension overlaps another reservation or the return date is invalid.');
          const extra=duration(b.end,data.end), rent=extra*b.rate, coverage=b.insurance==='add'?extra*800:0;
          const tax=Math.round((rent+coverage)*(b.taxRate??0)/100);
          Object.assign(b.quote,{days:b.quote.days+extra,rent:b.quote.rent+rent,coverage:b.quote.coverage+coverage,
            tax:b.quote.tax+tax,total:b.quote.total+rent+coverage+tax,balance:b.quote.balance+rent+coverage+tax});
          b.end=data.end;
        }
        if(data.signingUrl&&!docusignLink(data.signingUrl))throw Error('Enter an HTTPS DocuSign signing link.');
        b.signingUrl=docusignLink(data.signingUrl);
        b.agreement=data.agreement;b.review=data.review;
      }
    });
    status.textContent='Saved.';document.querySelector('#panel-status').textContent='Saved.';render();refreshReservation();
  }catch(error){status.textContent=error.message;document.querySelector('#panel-status').textContent=error.message;}finally{button.disabled=false;}
}
root.addEventListener('submit',adminSubmit);
document.querySelector('#reservation-detail').addEventListener('submit',adminSubmit);
document.addEventListener('click',async e=>{
  const button=e.target.closest('button');if(!button)return;
  if(button.hasAttribute('data-logout')){sessionStorage.removeItem(sessionKey);render();return;}
  if(!staffUser())return;
  if(button.dataset.staffToggle){
    try{await change(state=>{requireArea('staff',state);const user=state.staff.find(u=>u.id===button.dataset.staffToggle&&u.role!=='owner');if(user)user.disabled=!user.disabled;});render();}
    catch(error){status.textContent=error.message;}
    return;
  }
  if(button.dataset.reservation&&permits('bookings')){openReservation(button.dataset.reservation);return;}
  if(button.dataset.week&&permits('calendar')){calendarStart=shift(calendarStart,Number(button.dataset.week));render();return;}
  if(button.dataset.unblock&&permits('calendar')){
    try{await change(data=>{requireArea('calendar',data);data.blocks=(data.blocks||[]).filter(x=>x.id!==button.dataset.unblock);});render();}
    catch(error){status.textContent=error.message;}
    return;
  }
  if(button.dataset.tab){tab=button.dataset.tab;status.textContent='';render();}
  if(button.dataset.archive&&permits('fleet')){
    try{await change(data=>{requireArea('fleet',data);const car=data.fleet.find(c=>c.id===button.dataset.archive);if(car)car.archived=!car.archived;});render();}catch(error){status.textContent=error.message;}
  }
  if(button.hasAttribute('data-export')&&permits('reports')){
    const rows=read().bookings.map(b=>[b.code,b.vehicle,b.start,b.end,b.status,b.quote.total,b.paid,b.refund||0]);
    const csv=[['Booking','Vehicle','Pickup','Return','Status','Total cents','Paid cents','Refund cents'],...rows]
      .map(row=>row.map(v=>'"'+String(v).replace(/^\s*[=+@-]/,m=>"'"+m).replaceAll('"','""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'})), link=document.createElement('a');
    link.href=url;link.download='prestige-reservations.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
});
root.addEventListener('change',e=>{if(e.target.id==='report-period'){reportDays=Number(e.target.value);render();}});
window.addEventListener('storage',e=>{if(e.key===KEY&&!staffUser())render();});
render();
