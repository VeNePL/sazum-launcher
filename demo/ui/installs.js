// Zakładka Instalacje: lista wersji oraz światy, resourcepacki i shadery wybranej z nich.
let installs = null;
let openInstall = null; // id wersji otwartej w szczegółach
let content = null;
let installsRequest = 0;

const installsVisible = () => !$('view-installs').hidden;
const section = () => document.querySelector('[name=install-section]:checked').value;
const installName = (id) => `Minecraft ${id}`;

function sizeText(bytes) {
  const [key, unit] = bytes >= 1e9 ? ['size.gb', 1e9] : bytes >= 1e6 ? ['size.mb', 1e6] : ['size.kb', 1e3];
  return { key, params: { size: { number: bytes / unit, maximumFractionDigits: bytes >= 1e6 ? 1 : 0 } } };
}

function textElement(tag, className, key, params) {
  const element = create(tag, className);
  setText(element, key, params);
  return element;
}

/** label dopowiada czytnikom ekranu, czego dotyczy powtarzający się przycisk. */
function actionButton(key, label, onClick, className) {
  const button = textElement('button', className, key);
  button.type = 'button';
  button.setAttribute('aria-describedby', label);
  button.addEventListener('click', onClick);
  return button;
}

function showInstallsMessage(key, params, isError = false) {
  setText($('installs-message'), key, params);
  $('installs-message').classList.toggle('error', isError);
}
function clearInstallsMessage() {
  delete $('installs-message').dataset.i18n;
  $('installs-message').textContent = '';
}

async function callInstalls(name, options) {
  const { value, error } = await launcher.installs[name](options);
  if (error) {
    showInstallsMessage(error.key, error.params, true);
    return undefined;
  }
  return value ?? null;
}

// --- Okno potwierdzenia ---
let confirmAction = null;

/** run(checked) wykonuje się przy otwartym oknie, więc nie da się w tym czasie kliknąć nic innego. */
function askConfirm({ title, text, params, option, run }) {
  setText($('confirm-title'), title, params);
  setText($('confirm-text'), text, params);
  $('confirm-option').hidden = !option;
  $('confirm-check').checked = false;
  if (option) setText($('confirm-option-text'), option.key, option.params);
  confirmAction = run;
  $('confirm').showModal();
  $('confirm-cancel').focus();
}
const confirmBusy = (busy) => {
  for (const id of ['confirm-ok', 'confirm-cancel', 'confirm-check']) $(id).disabled = busy;
  setText($('confirm-ok'), busy ? 'installs.removing' : 'installs.remove');
};
$('confirm-cancel').addEventListener('click', () => $('confirm').close());
$('confirm').addEventListener('cancel', (e) => { if ($('confirm-ok').disabled) e.preventDefault(); });
// Kliknięcie w tło trafia w sam <dialog>, a w treść okna w jego wnętrze.
$('confirm').addEventListener('mousedown', (e) => { if (e.target === $('confirm') && !$('confirm-ok').disabled) $('confirm').close(); });
$('confirm-ok').addEventListener('click', async () => {
  confirmBusy(true);
  try {
    await confirmAction($('confirm-check').checked);
  } finally {
    confirmBusy(false);
    $('confirm').close();
  }
});

// --- Lista instalacji ---
function installMeta(install) {
  const version = versions.find((v) => v.id === install.id);
  const parts = [];
  if (version) parts.push(textElement('span', 'tag', `type.${version.type}`));
  if (install.loader) parts.push(create('span', 'tag', install.loader === 'fabric' ? 'Fabric' : 'Vanilla'));
  if (!install.downloaded) parts.push(textElement('span', 'tag', 'installs.onlyData'));
  return parts;
}
const playedText = ({ lastPlayed, added }) => (lastPlayed
  ? ['installs.lastPlayed', { date: { date: lastPlayed } }] : ['installs.added', { date: { date: added } }]);

function removeInstall(install) {
  const name = installName(install.id);
  let text = 'installs.confirmText';
  if (!install.downloaded) text = 'installs.confirmDataText';
  askConfirm({
    title: 'installs.confirmTitle',
    text,
    params: { name },
    option: install.downloaded && install.ownRemovable && { key: 'installs.confirmOwn', params: { size: sizeText(install.ownSize) } },
    run: async (withData) => {
      const done = await callInstalls('remove', { id: install.id, withData });
      if (done === undefined) return;
      showInstallsMessage('installs.removed', { name });
      openInstall = null;
      const version = versions.find((v) => v.id === install.id);
      if (version) version.installed = false;
      renderVersions();
      await loadInstalls();
    },
  });
}

function installActions(install, label) {
  return [
    actionButton('installs.openFolder', label, () => callInstalls('open', { id: install.id })),
    actionButton('installs.remove', label, () => removeInstall(install), 'danger'),
  ];
}

function installCard(install, index) {
  const card = create('article', 'install-card');
  const title = create('h3', '', installName(install.id));
  title.id = `install-${index}`;
  const tags = create('div', 'tags');
  tags.append(...installMeta(install));
  const info = create('p', 'install-info');
  info.append(textElement('span', '', ...playedText(install)), textElement('span', '', 'installs.size', { size: sizeText(install.size) }));
  const foot = create('div', 'install-actions');
  foot.append(actionButton('installs.manage', title.id, () => showInstall(install.id), 'primary'), ...installActions(install, title.id));
  card.append(title, tags, info, foot);
  return card;
}

function renderInstalls() {
  const install = installs?.find((i) => i.id === openInstall);
  $('installs-list').hidden = Boolean(install);
  $('install-detail').hidden = !install;
  if (install) {
    $('install-title').textContent = installName(install.id);
    $('install-tags').replaceChildren(...installMeta(install));
    $('install-buttons').replaceChildren(...installActions(install, 'install-title'));
    renderContent();
    return;
  }
  openInstall = null;
  $('installs-grid').replaceChildren(...(installs || []).map(installCard));
  $('installs-note').hidden = !installs?.length;
  $('installs-empty').hidden = !installs || installs.length > 0;
}

/** Ponowne wczytanie bez zmian na dysku nie przerysowuje listy, żeby nie gubić fokusu i przewinięcia. */
async function loadInstalls() {
  const request = ++installsRequest;
  const id = openInstall;
  const [list, details] = await Promise.all([
    callInstalls('list'), id ? launcher.installs.content({ id }) : null,
  ]);
  if (request !== installsRequest || !list) return;
  // Wersja mogła zniknąć z dysku; wtedy renderInstalls() wraca do listy.
  const next = JSON.stringify([list, details?.value]);
  if (next === loadInstalls.shown && id === loadInstalls.id) return;
  Object.assign(loadInstalls, { shown: next, id });
  installs = list;
  content = details?.value ?? null;
  renderInstalls();
}

function showInstall(id) {
  openInstall = id;
  content = null;
  clearInstallsMessage();
  $('view-installs').scrollTop = 0;
  renderInstalls();
  loadInstalls();
  if (id) $('install-back').focus();
}

// --- Światy i paczki ---
function removeItem(kind, item) {
  const id = openInstall;
  askConfirm({
    title: 'installs.confirmTitle',
    text: content.shared ? 'installs.confirmSharedText' : 'installs.confirmItemText',
    params: { name: item.title },
    run: async () => {
      const done = await callInstalls('removeItem', { id, section: kind, name: item.name });
      if (done !== undefined) showInstallsMessage('installs.removed', { name: item.title });
      await loadInstalls();
    },
  });
}

const GLYPHS = {
  saves: 'M8 1.8 14 5v6l-6 3.2L2 11V5zM2 5l6 3.2L14 5M8 8.2v6',
  resourcepacks: 'M2.5 2.5h11v11h-11zM2.5 10l3-3 3 3 2-2 3 3M10.4 5.4h.1',
  shaderpacks: 'M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6M8 1.2v1.3M8 13.5v1.3M1.2 8h1.3M13.5 8h1.3M3.2 3.2l.9.9M11.9 11.9l.9.9M3.2 12.8l.9-.9M11.9 4.1l.9-.9',
};
function glyph(kind) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS(svg.namespaceURI, 'path');
  shape.setAttribute('d', GLYPHS[kind]);
  svg.append(shape);
  return svg;
}

function contentRow(kind, item, index) {
  const row = create('div', 'content-row');
  const icon = item.icon ? modIcon(item.icon) : create('span', 'mod-icon');
  if (!item.icon) icon.append(glyph(kind));
  const body = create('div', 'mod-body');
  const title = create('h3', '', item.title);
  title.id = `item-${index}`;
  const detail = create('p', 'mod-author');
  // Nazwa folderu bywa inna niż nazwa świata, a to po niej szuka się plików.
  if (item.title !== item.name) detail.append(create('span', '', item.name));
  detail.append(textElement('span', '', 'installs.modified', { date: { date: item.modified } }));
  body.append(title, detail);
  const target = { id: openInstall, section: kind, name: item.name };
  row.append(icon, body, textElement('span', 'mod-downloads', 'installs.plainSize', { size: sizeText(item.size) }),
    actionButton('installs.openFolder', title.id, () => callInstalls('open', target)));
  if (content.removable) row.append(actionButton('installs.remove', title.id, () => removeItem(kind, item), 'danger'));
  return row;
}

function renderContent() {
  for (const el of document.querySelectorAll('[data-section]')) {
    setText(el, `installs.${el.dataset.section}`, { count: content?.sections[el.dataset.section].length ?? 0 });
  }
  $('content-rows').hidden = !content;
  $('content-empty').hidden = true;
  $('content-note').hidden = !content || (!content.shared && content.removable);
  if (!content) return;
  setText($('content-note'), content.removable ? 'installs.sharedNote' : 'installs.outsideNote');
  const kind = section();
  const items = content.sections[kind];
  $('content-rows').replaceChildren(...items.map((item, i) => contentRow(kind, item, i)));
  $('content-empty').hidden = items.length > 0;
  $('open-section').hidden = !items.length; // pusty stan ma własny przycisk
  $('content-empty-icon').replaceChildren(glyph(kind));
  setText($('content-empty-title'), `installs.${kind}Empty`);
  setText($('content-empty-text'), `installs.${kind}Hint`);
}

document.querySelectorAll('[name=install-section]').forEach((radio) => radio.addEventListener('change', renderContent));
$('open-section').addEventListener('click', () => callInstalls('open', { id: openInstall, section: section() }));
$('open-empty').addEventListener('click', () => callInstalls('open', { id: openInstall, section: section() }));
$('install-back').addEventListener('click', () => showInstall(null));
$('installs-play').addEventListener('click', () => openTab($('tab-play')));

// Pliki zmieniają się też poza launcherem, więc odświeżamy przy wejściu, powrocie do okna i po grze.
$('tab-installs').addEventListener('click', () => { clearInstallsMessage(); loadInstalls(); });
window.addEventListener('focus', () => refreshInstalls());
const refreshInstalls = () => { if (installsVisible() && !$('confirm').open) loadInstalls(); };
launcher.onStatus((s) => { if (s.state === 'idle') refreshInstalls(); });
launcher.installs.onChange(refreshInstalls);
renderContent();
