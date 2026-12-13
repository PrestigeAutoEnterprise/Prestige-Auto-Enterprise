'use strict';

const siteFields = {
  'Brand and homepage': {
    brandName: ['Business name', 'Prestige Enterprise'],
    pageTitle: ['Browser tab title', 'Prestige Enterprise | Coastal Georgia Car Rentals'],
    slogan: ['Hero headline', 'Coastal Georgia. Your way.'],
    intro: ['Hero introduction', 'Premium rentals in Savannah and Hinesville.', 'textarea'],
    logo: ['Logo image URL', 'logo.webp'],
    hero: ['Hero image URL', 'hero.webp'],
    searchLabel: ['Search button label', 'Find a vehicle →'],
    fleetTitle: ['Fleet heading', 'Choose your vehicle']
  },
  'Footer and contact': {
    aboutTitle: ['About heading', 'Prestige Enterprise'],
    about: ['About text', 'Car rentals across Coastal Georgia.', 'textarea'],
    exploreTitle: ['Explore heading', 'Explore'],
    contactTitle: ['Contact heading', 'Contact us'],
    phone: ['Public call and text number', '', 'tel'],
    smsMessage: ['Contact message', 'Hi Prestige, I have a rental question.'],
    whatsapp: ['WhatsApp number with country code', '', 'tel'],
    email: ['Contact email', '', 'email'],
    instagram: ['Instagram URL', '', 'url'],
    facebook: ['Facebook URL', '', 'url']
  }
};
const siteDefaults = Object.fromEntries(Object.values(siteFields).flatMap(group =>
  Object.entries(group).map(([key, [, value]]) => [key, value])));

function safeImage(value) {
  const url = String(value ?? '').trim();
  return /^(logo|hero|sedan|luxury|midsize)\.webp$/.test(url)
    || /^https:\/\/[^\s]+$/i.test(url)
    || /^data:image\/(png|jpeg|webp);base64,[a-z\d+/=]+$/i.test(url) ? url : '';
}

function safeSiteLink(value) {
  const url = String(value ?? '').trim();
  return /^#[a-z][\w-]*$/i.test(url) || /^https:\/\/[^\s]+$/i.test(url) ? url : '';
}

async function readSiteContent() {
  const { data, error } = await client.from('prestige_site_content')
    .select('content').eq('id', true).maybeSingle();
  if (error) throw error;
  return data?.content ?? null;
}
