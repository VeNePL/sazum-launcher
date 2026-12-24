const $ = (id) => document.getElementById(id);
const LOG_LIMIT = 3000;
const DATE = { day: 'numeric', month: 'short', year: 'numeric' };

let settings;
let latest = {};
let versions = [];
let visible = [];
let state = 'idle';
let fabricVersions = null; // null: lista niedostępna, o zgodności rozstrzygnie próba startu

const megabytes = (n) => ({ number: Math.round(n / 1e6) });

function showStatus(key, params, isError = false) {
  setText($('status'), key, params);
  $('status').classList.toggle('error', isError);
}

async function save(patch) {
  const result = await launcher.saveSettings(patch);
  settings = result.settings;
  $('gameDir').placeholder = result.gameFolder;
}

// --- Zakładki ---
const tabs = [...document.querySelectorAll('[role=tab]')];
function openTab(tab) {
  for (const t of tabs) {
    t.setAttribute('aria-selected', t === tab);
    $(t.getAttribute('aria-controls')).hidden = t !== tab;
  }
  if (tab.id === 'tab-log') $('log').scrollTop = $('log').scrollHeight;
}
tabs.forEach((t) => t.addEventListener('click', () => openTab(t)));

// --- Lista wersji ---
function renderVersions() {
  const query = $('search').value.trim().toLowerCase();
  // Wyszukiwanie obejmuje tylko włączone rodzaje, tak jak widać na liście.
  visible = versions.filter((v) => settings.filters[v.type] && v.id.toLowerCase().includes(query));
  $('versions').replaceChildren(...visible.map((v) => {
    const row = document.createElement('div');
    row.className = `version${v.installed ? ' installed' : ''}`;
    row.id = `v-${v.id}`;
    row.dataset.id = v.id;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', v.id === settings.selectedVersion);
    const name = document.createElement('b');
    name.textContent = v.id;
    const info = document.createElement('small');
    info.textContent = v.installed ? t('versions.installed') : new Date(v.releaseTime).toLocaleDateString(language, DATE);
    row.append(name, info);
    return row;
  }));
  if (!visible.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    setText(p, 'versions.empty');
    $('versions').append(p);
  }
}

function renderSelected() {
  const v = versions.find((x) => x.id === settings.selectedVersion);
  if (!v) return;
  const meta = v.id === latest.release ? 'version.metaRelease' : v.id === latest.snapshot ? 'version.metaSnapshot' : 'version.meta';
  $('version-name').textContent = v.id;
  setText($('version-meta'), meta, { type: { key: `type.${v.type}` }, date: { date: v.releaseTime, month: 'long' } });
  setText($('repair-note'), 'settings.repairNote', { version: v.id });
  drawTerrain(v.id);
  renderLoader();
  document.dispatchEvent(new Event('versionchange'));
}

// --- Modloader ---
const fabricSupported = () => !fabricVersions || fabricVersions.has(settings.selectedVersion);
/** Wybór Fabric zostaje zapamiętany, ale wersje bez jego wsparcia startują jako Vanilla. */
const activeLoader = () => (settings.gameLoader === 'fabric' && fabricSupported() ? 'fabric' : 'vanilla');

function renderLoader() {
  for (const radio of document.querySelectorAll('[name=game-loader]')) {
    radio.checked = radio.value === activeLoader();
    radio.disabled = radio.value === 'fabric' && !fabricSupported();
  }
  $('loader-note').hidden = fabricSupported();
  document.dispatchEvent(new Event('loaderchange'));
}
document.querySelectorAll('[name=game-loader]').forEach((radio) => radio.addEventListener('change', () => {
  settings.gameLoader = radio.value;
  save({ gameLoader: radio.value });
  renderLoader();
}));

function select(id) {
  if (!id || id === settings.selectedVersion) return;
  settings.selectedVersion = id;
  for (const row of $('versions').querySelectorAll('.version')) row.setAttribute('aria-selected', row.dataset.id === id);
  $('versions').setAttribute('aria-activedescendant', `v-${id}`);
  renderSelected();
  save({ selectedVersion: id });
}

$('versions').addEventListener('click', (e) => select(e.target.closest('.version')?.dataset.id));
$('versions').addEventListener('dblclick', (e) => { if (e.target.closest('.version') && state === 'idle') play(); });
$('versions').addEventListener('keydown', (e) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!step || !visible.length) return;
  e.preventDefault();
  const index = visible.findIndex((v) => v.id === settings.selectedVersion);
  const next = visible[Math.min(Math.max(index + step, 0), visible.length - 1)];
  select(next.id);
  $(`v-${next.id}`).scrollIntoView({ block: 'nearest' });
});
$('search').addEventListener('input', renderVersions);
document.querySelectorAll('[data-filter]').forEach((box) => box.addEventListener('change', () => {
  settings.filters[box.dataset.filter] = box.checked;
  save({ filters: settings.filters });
  renderVersions();
}));

async function loadVersions() {
  try {
    ({ latest, versions } = await launcher.versions());
  } catch {
    showStatus('error.versionList', {}, true);
    return;
  }
  if (!versions.some((v) => v.id === settings.selectedVersion)) {
    settings.selectedVersion = latest.release;
    await save({ selectedVersion: latest.release });
  }
  renderVersions();
  renderSelected();
  $('play').disabled = false;
  try {
    fabricVersions = new Set(await launcher.fabricVersions());
    renderLoader();
  } catch { /* bez listy wybór zostaje dostępny */ }
}

// Każda wersja dostaje własny krajobraz wyliczony z jej nazwy, w kolorach bieżącego motywu.
function drawTerrain(seedText) {
  let seed = 2166136261;
  for (const ch of seedText) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
  const random = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const canvas = $('terrain');
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const block = 4;
  const theme = getComputedStyle(document.documentElement);
  const colors = Object.fromEntries(['sky', 'cloud', 'grass', 'leaf', 'trunk', 'soil', 'stone', 'ore']
    .map((name) => [name, theme.getPropertyValue(`--${name}`)]));
  const fill = (name, x, y, w = 1, h = 1) => {
    ctx.fillStyle = colors[name];
    ctx.fillRect(x * block, y * block, w * block, h * block);
  };
  // Delikatne przyciemnienie części bloków zastępuje osobne odcienie dla każdego motywu.
  const textured = (name, x, y) => {
    fill(name, x, y);
    ctx.fillStyle = `rgb(0 0 0 / ${Math.floor(random() * 3) * 0.035})`;
    ctx.fillRect(x * block, y * block, block, block);
  };
  const cols = width / block;
  const rows = height / block;

  ctx.fillStyle = colors.sky;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 4; i++) fill('cloud', Math.floor(random() * cols), 10 + Math.floor(random() * 4), 5 + Math.floor(random() * 6), 1);

  const phase = random() * 9;
  const rough = 1 + random() * 2;
  const top = Array.from({ length: cols }, (_, x) =>
    Math.round(rows * 0.63 + Math.sin(x / 7 + phase) * 2 * rough + Math.sin(x / 3 + phase * 2) * 0.8));
  for (let x = 0; x < cols; x++) {
    for (let y = top[x]; y < rows; y++) {
      const depth = y - top[x];
      if (depth === 0) textured('grass', x, y);
      else if (depth < 3) textured('soil', x, y);
      else textured(random() < 0.03 ? 'ore' : 'stone', x, y);
    }
  }
  for (let x = 3; x < cols - 3; x += 5 + Math.floor(random() * 9)) {
    const trunk = 3 + Math.floor(random() * 2);
    const y = top[x] - trunk;
    fill('trunk', x, y, 1, trunk);
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 0; dy++) {
      if (Math.abs(dx) === 2 && dy === -2) continue;
      textured('leaf', x + dx, y + dy);
    }
  }
}

// Podczas zmiany motywu kolory płyną w zmiennych CSS, więc krajobraz przerysowujemy razem z nimi.
document.addEventListener('themechange', () => {
  const end = performance.now() + 450;
  const frame = () => {
    drawTerrain(settings.selectedVersion);
    if (performance.now() < end) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
});

// --- Język ---
document.querySelectorAll('[name=language]').forEach((radio) => {
  radio.checked = radio.value === language;
  radio.addEventListener('change', () => {
    setLanguage(radio.value);
    save({ language: radio.value });
  });
});
document.addEventListener('localechange', () => {
  renderVersions();
  showMemory();
});

// --- Ustawienia ---
const FIELDS = ['maxMemory', 'minMemory', 'jvmArgs', 'recommendedJvmArgs', 'javaPath', 'width', 'height',
  'fullscreen', 'hideOnLaunch', 'gameArgs', 'gameDir', 'isolateVersions', 'discordRpc'];

const showMemory = () => {
  $('memory-value').textContent = `${(Number($('maxMemory').value) / 1024).toLocaleString(language, { maximumFractionDigits: 2 })} GB`;
  const { min, max, value } = $('maxMemory');
  $('maxMemory').style.setProperty('--fill', `${((value - min) / (max - min)) * 100}%`);
};
function fillField(key) {
  const input = $(key);
  if (input.type === 'checkbox') input.checked = settings[key]; else input.value = settings[key];
}
const readField = (input) => {
  if (input.type === 'checkbox') return input.checked;
  if (input.type === 'number' || input.type === 'range') return Number(input.value);
  return input.value.trim();
};
async function saveField(key) {
  await save({ [key]: readField($(key)) });
  // Zapis mógł skorygować wartości, np. pamięć startową do maksymalnej.
  ['maxMemory', 'minMemory', key].forEach(fillField);
  showMemory();
}
FIELDS.forEach((key) => $(key).addEventListener('change', () => saveField(key)));
$('maxMemory').addEventListener('input', showMemory);
$('settings').addEventListener('submit', (e) => e.preventDefault());
document.querySelectorAll('[data-pick]').forEach((button) => button.addEventListener('click', async () => {
  const key = button.dataset.pick === 'java' ? 'javaPath' : 'gameDir';
  const chosen = await launcher.pick(button.dataset.pick);
  if (!chosen) return;
  $(key).value = chosen;
  saveField(key);
}));
$('open-folder').addEventListener('click', () => launcher.openFolder());
$('repair').addEventListener('click', () => play(true));

// --- Uruchamianie ---
async function play(verify = false) {
  if (state !== 'idle' || !settings.selectedVersion) return;
  if (!accountView.active) return showStatus('error.signInRequired', {}, true);
  setState('preparing');
  showStatus('stage.preparing');
  $('log').replaceChildren();
  await save(Object.fromEntries(FIELDS.map((key) => [key, readField($(key))])));
  launcher.play(settings.selectedVersion, verify === true, activeLoader());
}

function setState(next) {
  state = next;
  const button = $('play');
  setText(button, { idle: 'play.start', preparing: 'play.cancel', running: 'play.stop' }[next]);
  button.classList.toggle('busy', next !== 'idle');
  $('repair').disabled = next !== 'idle';
  if (next !== 'preparing') $('progress').hidden = true;
}

$('play').addEventListener('click', () => (state === 'idle' ? play() : launcher.stop()));

launcher.onStatus((s) => {
  const wasRunning = state === 'running';
  setState(s.state);
  if (s.state === 'preparing') {
    const p = s.progress;
    $('progress').hidden = !p;
    if (p) $('progress').value = p.totalBytes ? p.bytes / p.totalBytes : 0;
    if (p) {
      showStatus('status.progress', {
        stage: { key: s.stage }, done: megabytes(p.bytes), total: megabytes(p.totalBytes), file: p.files, files: p.totalFiles,
      });
    } else {
      showStatus(s.stage);
    }
  } else if (s.state === 'running') {
    showStatus('status.running', { version: s.versionId });
    const v = versions.find((x) => x.id === s.versionId);
    if (v && !v.installed) { v.installed = true; renderVersions(); }
  } else if (s.error) {
    showStatus(s.error.key, s.error.params, true);
  } else if (wasRunning && s.exitCode !== 0) {
    showStatus('status.crashed', { code: s.exitCode ?? { key: 'status.unknownCode' } }, true);
    openTab($('tab-log'));
  } else {
    showStatus(wasRunning ? 'status.closed' : 'status.cancelled');
  }
});

// --- Log ---
let pending = [];
launcher.onLog((line) => {
  pending.push(line);
  if (pending.length === 1) setTimeout(flushLog, 80);
});
function flushLog() {
  const log = $('log');
  const follow = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  log.append(...pending.slice(-LOG_LIMIT).map(({ level, text, key, params }) => {
    const span = document.createElement('span');
    span.className = level;
    if (key) setText(span, key, params); else span.textContent = text;
    return span;
  }));
  pending = [];
  while (log.childElementCount > LOG_LIMIT) log.firstElementChild.remove();
  if (follow) log.scrollTop = log.scrollHeight;
}
$('clear-log').addEventListener('click', () => $('log').replaceChildren());
$('copy-log').addEventListener('click', async () => {
  await navigator.clipboard.writeText([...$('log').children].map((line) => line.textContent).join('\n'));
  setText($('copy-log'), 'log.copied');
  setTimeout(() => { setText($('copy-log'), 'log.copy'); }, 1500);
});

// Dopiero po wczytaniu wszystkich skryptów, bo korzystamy też z accounts.js i mods.js.
document.addEventListener('DOMContentLoaded', async () => {
  const init = await launcher.init();
  settings = init.settings;
  $('maxMemory').max = Math.floor(init.totalMemory / 256) * 256;
  $('gameDir').placeholder = init.gameFolder;
  FIELDS.forEach(fillField);
  showMemory();
  showAccounts(init.accounts);
  if (!init.discordConfigured) setText($('discord-note'), 'settings.discordMissing');
  document.querySelectorAll('[data-filter]').forEach((box) => { box.checked = settings.filters[box.dataset.filter]; });
  await loadVersions();
});
