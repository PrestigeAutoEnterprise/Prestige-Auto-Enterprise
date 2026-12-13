'use strict';
const KEY='prestige-rental-demo-1';
const LOCATIONS={Savannah:['31401','31404','31405','31406','31407','31408','31410','31419'],Hinesville:['31313'],Ludowici:['31316'],Midway:['31320'],Statesboro:['30458','30461'],Jesup:['31545','31546'],Brunswick:['31520','31523','31525']};
const day=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date());
const shift=(date,n)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const dollars=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const validDate=x=>/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&shift(x,0)===x;
const duration=(start,end)=>(Date.parse(end)-Date.parse(start))/86400000;
const photo=x=>/^(?:logo|hero|sedan|luxury|midsize)\.webp$/.test(x)||/^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(x)?x:'';
const webLink=x=>/^https:\/\//i.test(x)?x:'';
function read(){
  return JSON.parse(localStorage.getItem(KEY)||'null')||{
    branding:{slogan:'Coastal Georgia. Your way.',intro:'Premium rentals in Savannah and Hinesville.',about:'Car rentals across Coastal Georgia.',logo:'logo.webp',hero:'hero.webp',phone:'',whatsapp:'',email:'',instagram:'',facebook:'',tax:0},
    fleet:[
      {id:'sedan',name:'Premium Sedan',make:'Toyota',model:'Camry',type:'Sedan',city:'Savannah',rate:5900,image:'sedan.webp',description:'An automatic five-seat sedan for city trips and coastal drives.'},
      {id:'luxury',name:'Luxury SUV',make:'Cadillac',model:'Escalade',type:'SUV',city:'Hinesville',rate:10900,image:'luxury.webp',from:shift(day(),6),description:'Three rows of seating with space for luggage.'},
      {id:'midsize',name:'Midsize SUV',make:'Honda',model:'CR-V',type:'SUV',city:'Savannah',rate:7900,image:'midsize.webp',description:'Flexible cargo space and automatic transmission.'}
    ], bookings:[],accounts:[]
  };
}
async function change(apply){
  const save=()=>{const data=read();const result=apply(data);localStorage.setItem(KEY,JSON.stringify(data));return result;};
  return navigator.locks?navigator.locks.request(KEY,save):save();
}
function eligible(dob){
  if(!validDate(dob))return false;
  const today=day(), [year,month,date]=dob.split('-');
  const age=Number(today.slice(0,4))-Number(year);
  return age>21||age===21&&today.slice(5)>=month+'-'+date;
}
function terms(start,end){
  if(!validDate(start)||!validDate(end)||start<day()||duration(start,end)<3)throw Error('Select a future or current pickup date and a rental of at least 3 days.');
}
function nextDate(data,car,start,end,exclude){
  let next=start< (car.from||'')?car.from:start;
  const days=duration(start,end);
  const blocks=data.bookings.filter(b=>b.carId===car.id&&b.status==='confirmed'&&(exclude==null||b.code!==exclude)) .concat((data.blocks||[]).filter(b=>b.carId===car.id)).sort((a,b)=>a.start.localeCompare(b.start));
  for(const block of blocks){if(next<block.end&&block.start<shift(next,days))next=block.end;}
  return next;
}
function quote(data,car,start,end,insurance,delivery){
  const days=duration(start,end), rent=days*car.rate, coverage=insurance==='add'?days*800:0, deliveryFee=delivery?3000:0;
  const tax=Math.round((rent+coverage+deliveryFee)*data.branding.tax/100);
  const total=rent+coverage+deliveryFee+tax;
  return {days,rent,coverage,delivery:deliveryFee,tax,total,deposit:10000,balance:total-10000};
}
function cancelBooking(b,now=new Date()){
  if(b.status!=='confirmed')throw Error('This booking is already closed.');
  const reference=new Date(b.start+'T09:00:00Z');
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hour:'2-digit',hourCycle:'h23'}).format(reference));
  const pickup=new Date(+reference+(9-hour)*3600000);
  if(now>=pickup||pickup-now<36*3600000)throw Error('Please contact Prestige directly for changes within 36 hours of pickup.');
  b.status='cancelled';b.refund=b.paid;
  (b.ledger??=[{at:b.created,amount:b.paid}]).push({at:now.toISOString(),amount:-b.paid});
}
const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),x=>x.toString(16).padStart(2,'0')).join('').toUpperCase();

const gallery=car=>(car.images?.length?car.images:[car.image]).map(photo).filter(Boolean);
function docusignLink(value){
  try{
    const url=new URL(value);
    if(url.protocol==='https:'&&!url.username&&!url.password&&/(^|\.)docusign\.(net|com)$/.test(url.hostname))return url.href;
  }catch{}
  return '';
}
