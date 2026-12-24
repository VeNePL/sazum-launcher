// Zakładka Mody: wyszukiwanie w Modrinth i zarządzanie folderem mods.
let installedMods = [];
let results = [];
let nextOffset = 0;
let searchId = 0;
let listId = 0;
let stale = true; // filtry zmieniły się od ostatniego wyszukiwania
const installing = new Map(); // projectId -> postęp 0..1

const modsVisible = () => !$('view-mods').hidden;
const modFilters = () => ({ gameVersion: $('mod-version').value, loader: document.querySelector('[name=mod-loader]:checked').value });
const loaderName = () => document.querySelector('[name=mod-loader]:checked + span').textContent;

function create(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text != null) element.textContent = text;
  return element;
}

function showModMessage(key, params, isError = false) {
  setText($('mods-message'), key, params);
  $('mods-message').classList.toggle('error', isError);
}

/** Wywołuje IPC i zwraca wynik; błąd pokazuje i zwraca undefined. */
async function callMods(name, options) {
  const { value, error } = await launcher.mods[name]({ ...modFilters(), ...options });
  if (error) {
    showModMessage(error.key, error.params, true);
    return undefined;
  }
  return value ?? null;
}

function modIcon(url) {
  const box = create('span', 'mod-icon');
  if (url) {
    const img = create('img');
    img.alt = '';
    img.loading = 'lazy';
    img.addEventListener('error', () => img.remove());
    img.src = url;
    box.append(img);
  }
  return box;
}

// --- Wyniki wyszukiwania ---
function updateInstallButton(button) {
  const id = button.dataset.project;
  const progress = installing.get(id);
  const done = installedMods.some((mod) => mod.projectId === id && mod.matches);
  button.disabled = progress != null || done;
  button.classList.toggle('installing', progress != null);
  button.classList.toggle('done', progress == null && done);
  if (progress != null) {
    button.style.setProperty('--progress', `${progress * 100}%`);
    setText(button, 'mods.installing', { percent: Math.round(progress * 100) });
  } else {
    setText(button, done ? 'mods.installed' : 'mods.install');
  }
}
const updateInstallButtons = () => document.querySelectorAll('[data-project]').forEach(updateInstallButton);

function modCard(mod) {
  const card = create('article', 'mod-card');
  const body = create('div', 'mod-body');
  const author = create('p', 'mod-author');
  setText(author, 'mods.author', { author: mod.author });
  body.append(create('h3', '', mod.title), author, create('p', 'mod-description', mod.description));
  const downloads = create('span', 'mod-downloads');
  setText(downloads, 'mods.downloads', { count: { number: mod.downloads, notation: 'compact', maximumFractionDigits: 1 } });
  const button = create('button');
  button.type = 'button';
  button.dataset.project = mod.id;
  updateInstallButton(button);
  button.addEventListener('click', () => installMod(mod.id));
  const foot = create('div', 'mod-foot');
  foot.append(downloads, button);
  card.append(modIcon(mod.icon), body, foot);
  return card;
}

function showSearchInfo(key, params, action, isError = false) {
  $('mods-info').hidden = !key;
  $('mods-info').classList.toggle('error', isError);
  if (key) setText($('mods-info'), key, params);
  $('mods-more').hidden = !action;
  if (action) setText($('mods-more'), action);
}

async function searchMods(more = false) {
  if (!$('mod-version').value) return;
  // Odpowiedzi mogą wrócić w innej kolejności; liczy się tylko ostatnie zapytanie.
  const id = ++searchId;
  stale = false;
  if (!more) $('mods-results').classList.add('loading');
  showSearchInfo('mods.loading');
  const { value, error } = await launcher.mods.search({
    ...modFilters(), query: $('mod-search').value.trim(), offset: more ? nextOffset : 0,
  });
  if (id !== searchId) return;
  $('mods-results').classList.remove('loading');
  if (!more) {
    results = [];
    $('mods-results').replaceChildren();
  }
  if (error) {
    stale = !more;
    showSearchInfo(error.key, error.params, 'mods.retry', true);
    return;
  }
  // Ranking może się przesunąć między stronami, więc pomijamy powtórki.
  const fresh = value.hits.filter((hit) => !results.some((mod) => mod.id === hit.id));
  results.push(...fresh);
  nextOffset = value.nextOffset;
  $('mods-results').append(...fresh.map(modCard));
  if (!results.length) showSearchInfo('mods.noResults', { version: modFilters().gameVersion, loader: loaderName() });
  else showSearchInfo(null, null, value.hits.length && nextOffset < value.total ? 'mods.more' : null);
}

async function installMod(projectId) {
  installing.set(projectId, 0);
  updateInstallButtons();
  const titles = await callMods('install', { projectId });
  installing.delete(projectId);
  if (titles) showModMessage('mods.installedList', { mods: titles.join(', ') });
  await refreshInstalled();
}
launcher.mods.onProgress(({ projectId, fraction }) => {
  if (!installing.has(projectId)) return;
  installing.set(projectId, fraction);
  updateInstallButtons();
});

// --- Zainstalowane ---
function installedRow(mod) {
  const row = create('div', `mod-row${mod.enabled ? '' : ' off'}`);
  const name = mod.title || mod.file.replace(/\.jar(\.disabled)?$/i, '');
  const body = create('div', 'mod-body');
  body.append(create('h3', '', name), create('p', 'mod-author', mod.file));
  const size = create('span', 'mod-downloads');
  setText(size, 'mods.size', { size: { number: mod.size / 1e6, maximumFractionDigits: 1, minimumFractionDigits: 1 } });

  const label = create('label', 'check');
  const toggle = create('input');
  toggle.type = 'checkbox';
  toggle.checked = mod.enabled;
  toggle.dataset.i18nLabel = 'mods.enabled';
  textParams.set(toggle, { mod: name });
  toggle.setAttribute('aria-label', t('mods.enabled', { mod: name }));
  toggle.addEventListener('change', async () => {
    toggle.disabled = true;
    await callMods('toggle', { file: mod.file, enabled: toggle.checked });
    await refreshInstalled();
  });
  label.append(toggle);

  const remove = create('button');
  remove.type = 'button';
  setText(remove, 'mods.remove');
  remove.addEventListener('click', async () => {
    remove.disabled = true;
    if ((await callMods('remove', { file: mod.file })) !== undefined) showModMessage('mods.removed', { mod: name });
    await refreshInstalled();
  });
  row.append(modIcon(mod.icon), body, size, label, remove);
  return row;
}

async function refreshInstalled() {
  if (!$('mod-version').value) return;
  const id = ++listId;
  const list = await callMods('list');
  if (id !== listId || !list) return;
  installedMods = list;
  setText($('mods-count'), 'mods.installedTab', { count: list.length });
  if (list.length) {
    $('mods-installed').replaceChildren(...list.map(installedRow));
  } else {
    const empty = create('p', 'empty');
    setText(empty, 'mods.none');
    $('mods-installed').replaceChildren(empty);
  }
  updateInstallButtons();
}

// --- Filtry i widoki ---
function renderModsNote() {
  const { loader } = modFilters();
  const ready = loader === 'fabric' && activeLoader() === 'fabric';
  $('mods-note').hidden = ready;
  if (ready) return;
  if (loader === 'fabric') setText($('mods-note'), 'mods.fabricOff');
  else setText($('mods-note'), 'mods.loaderNote', { loader: loaderName() });
}
document.addEventListener('loaderchange', renderModsNote);

function filtersChanged() {
  stale = true;
  if (!modsVisible()) return;
  refreshInstalled();
  searchMods();
}

let searchTimer;
$('mod-search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => searchMods(), 350);
  document.querySelector('[name=mod-view][value=browse]').click();
});
$('mod-version').addEventListener('change', filtersChanged);
document.querySelectorAll('[name=mod-loader]').forEach((radio) => radio.addEventListener('change', () => {
  save({ modLoader: radio.value });
  renderModsNote();
  filtersChanged();
}));
document.querySelectorAll('[name=mod-view]').forEach((radio) => radio.addEventListener('change', () => {
  const browse = radio.value === 'browse';
  $('mods-results').hidden = !browse;
  document.querySelector('.mods-foot').hidden = !browse;
  $('mods-installed').hidden = browse;
}));
$('mods-more').addEventListener('click', () => searchMods(!stale));
$('open-mods').addEventListener('click', () => callMods('openFolder'));
$('tab-mods').addEventListener('click', () => {
  // Pliki mogły się zmienić poza launcherem, więc listę odświeżamy przy każdym wejściu.
  refreshInstalled();
  if (stale) searchMods();
});

// Filtr wersji podąża za wersją wybraną w zakładce Graj.
document.addEventListener('versionchange', () => {
  const ids = versions.filter((v) => v.type === 'release' || v.id === settings.selectedVersion).map((v) => v.id);
  $('mod-version').replaceChildren(...ids.map((id) => new Option(id, id)));
  $('mod-version').value = settings.selectedVersion;
  document.querySelector(`[name=mod-loader][value=${settings.modLoader}]`).checked = true;
  renderModsNote();
  filtersChanged();
});
setText($('mods-count'), 'mods.installedTab', { count: 0 });
