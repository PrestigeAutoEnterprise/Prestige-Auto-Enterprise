'use strict';

const siteForm = document.querySelector('#site-content-form');
const siteStatus = document.querySelector('#site-editor-status');
const repeaters = {
  nav: ['Extra navigation links', 'link'],
  footer: ['Extra footer links', 'link'],
  sections: ['Homepage sections', 'section']
};
let editorLoaded = false;

function makeSiteField(name, label, value, type = 'text') {
  const wrapper = document.createElement('label');
  const field = document.createElement(type === 'textarea' ? 'textarea' : 'input');
  if (field.tagName === 'INPUT') field.type = type;
  field.name = name;
  field.value = value ?? '';
  field.maxLength = type === 'textarea' ? 3000 : 2048;
  wrapper.append(label, field);
  return wrapper;
}

function siteRow(kind, record = {}) {
  const row = document.createElement('div');
  row.className = 'admin-form';
  row.dataset.siteRow = '';
  row.append(makeSiteField('title', 'Title', record.title));
  if (kind === 'section') {
    row.append(makeSiteField('body', 'Section text', record.body, 'textarea'),
      makeSiteField('image', 'Image URL', record.image));
  } else {
    row.append(makeSiteField('url', 'HTTPS link or page anchor', record.url));
  }
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'plain';
  remove.textContent = 'Remove';
  remove.onclick = () => row.remove();
  row.append(remove);
  return row;
}

async function refreshSiteEditor() {
  if (editorLoaded) return;
  editorLoaded = true;
  try {
    const saved = await readSiteContent();
    const content = { ...siteDefaults, ...saved };
    for (const [title, fields] of Object.entries(siteFields)) {
      const group = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = title;
      group.append(legend);
      for (const [name, [label,, type]] of Object.entries(fields)) {
        group.append(makeSiteField(name, label, content[name], type));
      }
      siteForm.append(group);
    }
    for (const [name, [label, kind]] of Object.entries(repeaters)) {
      const group = document.createElement('fieldset');
      group.dataset.siteGroup = name;
      const legend = document.createElement('legend');
      legend.textContent = label;
      group.append(legend);
      const add = document.createElement('button');
      add.type = 'button';
      add.className = 'plain';
      add.textContent = kind === 'section' ? 'Add section' : 'Add link';
      add.onclick = () => group.insertBefore(siteRow(kind), add);
      for (const item of Array.isArray(content[name]) ? content[name] : []) group.append(siteRow(kind, item));
      group.append(add);
      siteForm.append(group);
    }
    const save = document.createElement('button');
    save.className = 'button';
    save.textContent = 'Publish website changes';
    siteForm.append(save);
  } catch (error) {
    editorLoaded = false;
    siteStatus.textContent = error.message;
  }
}

siteForm.addEventListener('submit', async event => {
  event.preventDefault();
  const fields = new FormData(siteForm);
  const content = Object.fromEntries(Object.keys(siteDefaults).map(key => [key, fields.get(key).trim()]));
  const button = event.submitter;
  button.disabled = true;
  try {
    for (const [name, [, kind]] of Object.entries(repeaters)) {
      content[name] = [...siteForm.querySelectorAll('[data-site-group="' + name + '"] [data-site-row]')].map(row => {
        const read = field => row.querySelector('[name="' + field + '"]').value.trim();
        const title = read('title');
        if (!title) throw new Error('Give each added item a title, or remove it before publishing.');
        if (kind === 'section') {
          const image = read('image');
          if (image && !safeImage(image)) throw new Error('Use an HTTPS section image URL.');
          return { title, body: read('body'), image };
        }
        const url = safeSiteLink(read('url'));
        if (!url) throw new Error('Use an HTTPS link or a page anchor such as #fleet.');
        return { title, url };
      });
    }
    if ([content.logo, content.hero].some(url => url && !safeImage(url))) throw new Error('Use an HTTPS image URL or a bundled image filename.');
    const { error } = await client.from('prestige_site_content').upsert({ id: true, content }).select('id').single();
    if (error) throw error;
    siteStatus.textContent = 'Website changes published.';
  } catch (error) {
    siteStatus.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
