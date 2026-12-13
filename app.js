'use strict';
const get=id=>document.getElementById(id), dialog=get('details'), body=get('detail-body'), search=get('search');
let publishedSite, publishedFleet;
let trip={location:'',start:'',end:''}, account='', bookingCar='';
const open=(title,html)=>{get('dialog-status').textContent='';body.innerHTML='<h2 id="dialog-title">'+esc(title)+'</h2>'+html;if(!dialog.open)dialog.showModal();};
const note=text=>get('dialog-status').textContent=text;
const control=(label,name,type='text',extra='')=>`<label>${label}<input name="${name}" type="${type}" ${extra} required></label>`;
function render(){
  const data=read(), brand=publishedSite ?? data.branding;
  get('slogan').textContent=brand.slogan;get('intro').textContent=brand.intro;get('about-text').textContent=brand.about;
  document.querySelector('.brand img').src=safeImage(brand.logo)||'logo.webp';
  document.querySelector(".hero-image").style.backgroundImage = "url(" + JSON.stringify(safeImage(brand.hero) || "hero.webp") + ")";
  const links=[];
  const phone=brand.phone.replace(/[^\d+]/g,'');
  if(phone)links.push(['Call us','tel:'+phone],['Message us','sms:'+phone+'?body='+encodeURIComponent(brand.smsMessage ?? siteDefaults.smsMessage)]);
  if(brand.whatsapp.replace(/\D/g,''))links.push(['Message on WhatsApp','https://wa.me/'+brand.whatsapp.replace(/\D/g,'')+'?text='+encodeURIComponent(brand.smsMessage ?? siteDefaults.smsMessage)]);
  if(brand.email)links.push(['Email us','mailto:'+brand.email]);
  for(const k of ['instagram','facebook'])if(webLink(brand[k]))links.push([k[0].toUpperCase()+k.slice(1),brand[k]]);
  get('contact-links').innerHTML=links.map(([label,url])=>`<a href="${esc(url)}">${label}</a>`).join('')||'';
  if (publishedSite) renderPublishedContent(publishedSite);
  if (publishedFleet) {
    renderPublishedFleet(publishedFleet);
    return;
  }
  const query=trip.location.toLowerCase();
  const cities=Object.entries(LOCATIONS).filter(([city,zips])=>!query||city.toLowerCase()===query||zips.includes(query)).map(([city])=>city);
  get('search-status').textContent=cities.length?'':'Not available in this location.';
  const start=trip.start||day(),end=trip.end||shift(start,3);
  const rows=data.fleet.filter(c=>!c.archived&&cities.includes(c.city)&&(!get('type').value||c.type===get('type').value))
    .map(c=>({...c,next:nextDate(data,c,start,end)})).filter(c=>!get('available').value||(get('available').value==='yes')===(c.next===start));
  if(get('sort').value)rows.sort((a,b)=>(a.rate-b.rate)*(get('sort').value==='asc'?1:-1));
  get('count').textContent=rows.length+' vehicle'+(rows.length===1?'':'s');
  get('cars').innerHTML=rows.map(c=>`<article class="car"><img src="${esc(photo(c.image))}" alt="${esc(c.name)}"><div><h3>${esc(c.name)}</h3><p>${esc(c.make+' '+c.model+' · '+c.city)}</p><p class="tag ${c.next===start?'now':''}">${c.next===start?(trip.start?'Available for your dates':'Available now'):'Next available '+c.next}</p></div><div class="rate"><strong>${dollars(c.rate)} / day</strong><button class="button" data-car="${esc(c.id)}">${c.next===start?'View details':'See available dates'} →</button></div></article>`).join('')||'<p>No matching vehicles.</p>';
}
function detail(id){
  const data=read(), c=data.fleet.find(x=>x.id===id&&!x.archived);if(!c)return;
  bookingCar=id;
  const start=trip.start||day(), end=trip.end||shift(start,3), next=nextDate(data,c,start,end);
  open(c.name,`<div class="vehicle-gallery">${gallery(c).map((src,i)=>`<img src="${esc(src)}" alt="${esc(c.name)} · Photo ${i+1}">`).join('')}</div><p>${esc(c.description)}</p><p>${esc(c.make+' '+c.model+' · '+c.city)} · ${dollars(c.rate)} per day</p>
  <form id="reserve"><div class="fields">${control('Pickup date','start','date','value="'+next+'"')}${control('Return date','end','date','value="'+shift(next,duration(start,end))+'"')}
  ${control('Full name','name','text','maxlength="100"')}${control('Email','email','email')}${control('Phone','phone','tel')}${control('Street address','address')}${control('Birth date (21+)','dob','date')}
  <label>Use<select name="use"><option>Daily commute</option><option>Gig work</option><option>Other</option></select></label>
  <label>Coverage<select name="insurance"><option value="add">Demo add-on · $8/day</option><option value="own">Provide sample coverage proof</option></select></label>
  <label>Sample ID<input type="file" name="id" accept="application/pdf,image/png,image/jpeg" required></label>
  <label>Sample coverage proof<input type="file" name="proof" accept="application/pdf,image/png,image/jpeg"></label>
  <label class="check"><input type="checkbox" name="delivery"> Vehicle delivery · $30</label></div>
  <p class="sample">Choose fictional files only. Files are checked in this form and discarded.</p><div id="quote"></div><button class="button">Reserve · $100 demo deposit</button></form>`);
  if(account)body.querySelector('[name=email]').value=account;
  updateQuote();
}
const breakdown=q=>`<dl class="totals"><dt>Rental · ${q.days} days</dt><dd>${dollars(q.rent)}</dd><dt>Coverage</dt><dd>${dollars(q.coverage)}</dd><dt>Delivery</dt><dd>${dollars(q.delivery)}</dd><dt>Tax</dt><dd>${dollars(q.tax)}</dd><dt>Total</dt><dd>${dollars(q.total)}</dd><dt>Deposit</dt><dd>${dollars(q.deposit)}</dd><dt>Balance at handoff</dt><dd>${dollars(q.balance)}</dd></dl>`;
function updateQuote(){
  const form=get('reserve');if(!form)return;
  const data=new FormData(form), state=read(), car=state.fleet.find(c=>c.id===bookingCar);
  try{terms(data.get('start'),data.get('end'));get('quote').innerHTML=breakdown(quote(state,car,data.get('start'),data.get('end'),data.get('insurance'),data.has('delivery')));}
  catch{get('quote').textContent='Choose dates to see the estimate.';}
  form.elements.proof.required=data.get('insurance')==='own';
}
function bookings(message=''){
  const rows=account?read().bookings.filter(b=>b.email===account):[];
  open('My booking',`<p>${esc(message)}</p><form id="lookup">${control('Confirmation code','code')}${control('Renter name','name')}<button class="button">Find booking</button></form>
  ${rows.map(b=>`<p><button class="plain" data-record="${esc(b.code)}">${esc(b.code+' · '+b.name+' · '+b.status)}</button></p>`).join('')}`);
}
let viewed='';
function showBooking(b){
  viewed=b.code;
  open(b.code,`<p>${esc(b.vehicle)} · ${esc(b.start)} to ${esc(b.end)} · ${esc(b.status)}</p>
    <p>Agreement: ${esc(b.agreement)} · ID review: ${esc(b.review)}</p>${breakdown(b.quote)}
    ${b.status==='confirmed'&&b.agreement==='Awaiting signature'&&docusignLink(b.signingUrl)?`<p><a class="button" href="${esc(docusignLink(b.signingUrl))}" target="_blank" rel="noopener noreferrer">Sign rental agreement in DocuSign</a></p>`:''}
    <p>Pickup is at 9 a.m. Eastern. Demo payment recorded: ${dollars(b.paid)}${b.refund?' · Simulated refund '+dollars(b.refund):''}</p>
    ${b.status==='confirmed'?'<button class="plain" data-cancel>Review cancellation</button>':''}`);
}
function accountForm(mode='signin'){
  open(mode==='signup'?'Create demo account':'Sign in',`<form id="account-form" data-mode="${mode}">${mode==='signup'?control('Full name','name')+control('Phone','phone','tel')+control('Birth date (21+)','dob','date'):''}
    ${control('Email','email','email')}${control('Demo password','password','password','minlength="8" maxlength="128"')}<button class="button">${mode==='signup'?'Create account':'Sign in'}</button></form>
    <button class="footer-link local-link" data-account="${mode==='signup'?'signin':'signup'}">${mode==='signup'?'Sign in':'Create account'}</button>
    <button class="plain" data-reset-account>Forgot password</button>`);
}
const hashPassword=async(password,salt)=>{
  const encoder=new TextEncoder(), key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode(salt),iterations:210000},key,256);
  return Array.from(new Uint8Array(bits),x=>x.toString(16).padStart(2,'0')).join('');
};
search.addEventListener('submit',e=>{
  e.preventDefault();const data=Object.fromEntries(new FormData(search));
  try{if(data.start||data.end)terms(data.start,data.end);trip=data;render();get('fleet').scrollIntoView();}
  catch(error){get('search-status').textContent=error.message;}
});
for(const id of ['type','available','sort'])get(id).addEventListener('change',render);
get('reset').onclick=()=>{search.reset();trip={location:'',start:'',end:''};for(const id of ['type','available','sort'])get(id).value='';render();};
body.addEventListener('change',updateQuote);
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.car)detail(b.dataset.car);
  if(b.hasAttribute('data-bookings')) publishedFleet ? void showLiveBookings().catch(error => note(error.message)) : bookings();
  if(b.hasAttribute('data-account')) publishedFleet ? customerAuth('signin') : accountForm(b.dataset.account);
  if(b.hasAttribute('data-reset-account'))note('Password recovery requires a connected email service. Use a separate fictional email to try a new demo account.');
  if(b.dataset.record){const record=read().bookings.find(r=>r.code===b.dataset.record&&account&&r.email===account);if(record)showBooking(record);}
  if(b.hasAttribute('data-cancel'))open('Cancel reservation?', '<p>At least 36 hours’ notice is required for a demo refund. Contact Prestige directly for late changes. A 30-minute no-show grace period applies. Early returns do not automatically qualify for a refund.</p><button class="button" data-confirm-cancel>Confirm cancellation</button>');
  if(b.hasAttribute('data-confirm-cancel'))try{
    const record=await change(data=>{const r=data.bookings.find(x=>x.code===viewed);cancelBooking(r);return r;});showBooking(record);render();
  }catch(error){note(error.message);}
});
body.addEventListener('submit',async e=>{
  e.preventDefault();const form=e.target, button=e.submitter;
  if(button?.disabled)return;if(button)button.disabled=true;
  const fields=new FormData(form);
  try{
    if(form.id==='reserve'){
      const {start,end,name,email,dob,insurance}=Object.fromEntries(fields);
      terms(start,end);if(!eligible(dob))throw Error('The renter must be at least 21.');
      if(!name.trim()||!fields.get('address').trim()||!fields.get('phone').trim())throw Error('Enter the renter’s name, address, and phone.');
      if(!fields.get('id').size||insurance==='own'&&!fields.get('proof').size)throw Error('Attach the requested sample documents.');
      const carId=bookingCar;
      const b=await change(data=>{
        const car=data.fleet.find(c=>c.id===carId&&!c.archived);
        if(!car||nextDate(data,car,start,end)!==start)throw Error('The vehicle is unavailable for these dates.');
        const estimate=quote(data,car,start,end,insurance,fields.has('delivery'));
        if(estimate.total<10000)throw Error('The rental total is below the required deposit.');
        const record={code:'PE-'+randomId(),carId,vehicle:car.name,start,end,name:name.trim(),email:email.toLowerCase(),
          use:fields.get('use'),insurance,rate:car.rate,taxRate:data.branding.tax,quote:estimate,paid:estimate.deposit,status:'confirmed',agreement:'Awaiting signature',review:'Pending sample review',ledger:[{at:new Date().toISOString(),amount:estimate.deposit}],created:new Date().toISOString()};
        data.bookings.push(record);return record;
      });showBooking(b);note('Demo reservation saved. No payment was charged or email sent.');render();
    }
    if(form.id==='lookup'){
      const b=read().bookings.find(r=>r.code===fields.get('code').trim().toUpperCase()&&r.name.toLowerCase()===fields.get('name').trim().toLowerCase());
      if(!b)throw Error('No matching reservation.');showBooking(b);
    }
    if(form.id==='account-form'){
      const email=fields.get('email').trim().toLowerCase(), password=fields.get('password');
      if(form.dataset.mode==='signup'){
        if(!eligible(fields.get('dob')))throw Error('Account holders must be at least 21.');
        const salt=randomId(),hash=await hashPassword(password,salt);
        await change(data=>{if(data.accounts.some(a=>a.email===email))throw Error('This account exists.');data.accounts.push({email,salt,hash});});
      }else{
        const saved=read().accounts.find(a=>a.email===email);
        if(!saved||await hashPassword(password,saved.salt)!==saved.hash)throw Error('Email or password is incorrect.');
      }
      account=email;bookings('Signed in for this page session.');
    }
  }catch(error){note(error.message);}finally{if(button)button.disabled=false;}
});
window.addEventListener('storage',e=>{if(e.key===KEY)render();});
for(const name of ['start','end'])search.elements[name].min=day();
render();

function renderPublishedContent(content) {
  document.title = content.pageTitle || siteDefaults.pageTitle;
  document.querySelector('.brand span').textContent = content.brandName;
  search.querySelector('button').textContent = content.searchLabel || siteDefaults.searchLabel;
  for (const [id, field] of Object.entries({
    'fleet-title': 'fleetTitle', 'about-title': 'aboutTitle',
    'explore-title': 'exploreTitle', 'contact-title': 'contactTitle'
  })) get(id).textContent = content[field];
  for (const [id, records] of [['custom-nav', content.nav], ['custom-footer', content.footer]]) {
    get(id).replaceChildren(...(Array.isArray(records) ? records : []).flatMap(record => {
      const url = safeSiteLink(record.url);
      if (!url) return [];
      const link = document.createElement('a');
      link.href = url;
      link.textContent = record.title;
      return [link];
    }));
  }
  get('custom-sections').replaceChildren(...(Array.isArray(content.sections) ? content.sections : []).map(record => {
    const section = document.createElement('section');
    section.className = 'fleet';
    const title = document.createElement('h2');
    const text = document.createElement('p');
    title.textContent = record.title;
    text.textContent = record.body;
    text.style.whiteSpace = 'pre-line';
    section.append(title, text);
    if (safeImage(record.image)) {
      const image = document.createElement('img');
      image.src = safeImage(record.image);
      image.alt = '';
      image.loading = 'lazy';
      section.append(image);
    }
    return section;
  }));
}

function renderPublishedFleet(vehicles) {
  shownVehicles.clear();
  for (const vehicle of vehicles) shownVehicles.set(vehicle.id, vehicle);
  const typeFilter = get('type');
  const selectedType = typeFilter.value;
  const categories = new Set(['Sedan', 'SUV', ...vehicles.map(vehicle => vehicle.details?.type).filter(Boolean)]);
  typeFilter.replaceChildren(new Option('All types', ''), ...[...categories].map(type => new Option(type)));
  if (categories.has(selectedType)) typeFilter.value = selectedType;

  const pickup = trip.start || day();
  const place = trip.location.trim().toLowerCase();
  const matchingCity = Object.entries(LOCATIONS).find(([city, zips]) => city.toLowerCase() === place || zips.includes(place))?.[0].toLowerCase();
  const outsideServiceArea = Boolean(place && !matchingCity);
  const availability = get('available');
  availability.options[1].text = 'Listing opens by pickup date';
  availability.options[2].text = 'Listing opens after pickup date';
  const matches = vehicles.filter(vehicle => {
    const location = vehicle.details?.location?.toLowerCase() ?? '';
    const opensByPickup = !vehicle.details?.availableFrom || vehicle.details.availableFrom <= pickup;
    return !outsideServiceArea && (!place || location.includes(place) || location.includes(matchingCity))
      && (!typeFilter.value || vehicle.details?.type === typeFilter.value)
      && (!availability.value || (availability.value === 'yes') === opensByPickup);
  });
  const sort = get('sort').value;
  if (sort) matches.sort((a, b) => (a.daily_rate_cents - b.daily_rate_cents) * (sort === 'asc' ? 1 : -1));
  get('search-status').textContent = outsideServiceArea ? 'Not available in this location.' : place && !matches.length ? 'No listings match these filters.' : '';
  get('fleet').querySelector('.sample').textContent = 'Reservation dates are checked when you submit.';
  get('count').textContent = matches.length + (matches.length === 1 ? ' vehicle' : ' vehicles');
  get('cars').innerHTML = matches.map(vehicle => {
    const specs = Object.entries(fleetFields).flatMap(([key, [label]]) => {
      const value = vehicle.details?.[key];
      return value ? [`<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`] : [];
    });
    const images = (vehicle.photos ?? []).map(safeImage).filter(Boolean);
    return `<article class="car">${images.length ? `<img src="${esc(images[0])}" alt="${esc(vehicle.name)}">` : ''}<div><h3>${esc(vehicle.name)}</h3><p>${esc(vehicle.description)}</p>${vehicle.details?.availableFrom > pickup ? `<p class="tag">Listing opens ${esc(vehicle.details.availableFrom)}</p>` : ''}${specs.length ? `<details><summary>Vehicle specifications</summary><dl class="public-specifications">${specs.join('')}</dl></details>` : ''}${images.length > 1 ? `<details><summary>More photos</summary><div class="vehicle-gallery">${images.slice(1).map(url => `<img src="${esc(url)}" alt="${esc(vehicle.name)}" loading="lazy">`).join('')}</div></details>` : ''}</div><div class="rate"><strong>${dollars(vehicle.daily_rate_cents)} / day</strong><button class="button" data-live-reserve="${esc(vehicle.id)}">Reserve vehicle</button><p><a href="#contact">Contact us</a></p></div></article>`;
  }).join('') || (vehicles.length ? '<p>No vehicles match these filters.</p>' : '<p>No vehicles are currently listed.</p>');
}

(async function loadPublishedSite() {
  try {
    const [content, fleet] = await Promise.allSettled([
      readSiteContent(),
      client.from('prestige_vehicles').select('id,name,description,daily_rate_cents,photos,details')
        .eq('published', true).order('name')
    ]);
    if (content.status === 'fulfilled' && content.value) publishedSite = { ...siteDefaults, ...content.value };
    if (fleet.status === 'fulfilled' && !fleet.value.error) {
      publishedFleet = fleet.value.data ?? [];
    } else {
      publishedFleet = [];
    }
    render();
    const requested = new URL(location.href).searchParams.get('vehicle');
    if (requested && shownVehicles.has(requested)) {
      await reserveVehicle(requested).catch(error => note(error.message));
    }
    if (fleet.status === 'rejected' || fleet.value.error) get('count').textContent = 'The fleet is temporarily unavailable.';
  } catch {
    // Keep the original site available if the content endpoint is unavailable.
  }
})();
