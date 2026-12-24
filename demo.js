// Udawane window.launcher dla podglądu na stronie. Niczego nie pobiera, nie zapisuje i nie uruchamia.
(() => {
  const data = window.DEMO_DATA;
  const TEXT = {
    en: { files: 'This is a preview, so there are no real files to open.', account: 'Sign-in is turned off in this preview.', log: 'This is a preview. The real launcher shows the game log here.' },
    pl: { files: 'To tylko podgląd, więc nie ma prawdziwych plików do otwarcia.', account: 'W tym podglądzie logowanie jest wyłączone.', log: 'To tylko podgląd. Prawdziwy launcher pokazuje tu log gry.' },
    es: { files: 'Esto es una vista previa, así que no hay archivos reales que abrir.', account: 'El inicio de sesión está desactivado en esta vista previa.', log: 'Esto es una vista previa. El launcher real muestra aquí el registro del juego.' },
  };
  try { localStorage.getItem('sazum-theme') ?? localStorage.setItem('sazum-theme', 'cold'); } catch { /* pamięć zablokowana */ }

  const GAME = '1.21.4';
  const DAY = 86400e3;
  const MB = 1e6;
  const listeners = {};
  const on = (name) => (callback) => { (listeners[name] ??= []).push(callback); };
  const send = (name, value) => (listeners[name] || []).forEach((callback) => callback(value));
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const copy = (value) => structuredClone(value);
  const ok = async (value = null) => ({ value: copy(value) });
  const fail = async (key) => ({ error: { key } });

  const settings = { ...data.settings, language: 'en', selectedVersion: GAME, gameLoader: 'fabric' };
  const installed = new Map([
    [GAME, { size: 29 * MB, lastPlayed: Date.now() - DAY, loader: 'fabric' }],
    [data.latest.release, { size: 34 * MB, lastPlayed: Date.now() - 6 * DAY, loader: 'vanilla' }],
    ['1.8.9', { size: 17 * MB, lastPlayed: Date.now() - 40 * DAY, loader: 'vanilla' }],
  ]);
  const item = (name, size, days) => ({ name, title: name, icon: null, size: size * MB, modified: Date.now() - days * DAY, directory: !name.endsWith('.zip') });
  const sections = {
    saves: [item('Harbour town', 214, 1), item('Redstone tests', 38, 9), item('Survival with friends', 640, 21)],
    resourcepacks: [item('Soft textures.zip', 12.4, 14)],
    shaderpacks: [],
  };
  // Przykładowe konto. Prawdziwego logowania podgląd nie udaje.
  let accounts = { active: 'sample', accounts: [{ id: 'sample', name: 'SamplePlayer', skin: null }] };
  const files = new Map(); // projectId -> wpis listy zainstalowanych modów
  const addMod = (mod) => files.set(mod.id, {
    projectId: mod.id, title: mod.title, file: `${mod.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.jar`,
    size: 0.4 * MB + (mod.downloads % 23) * 1e5, enabled: true, icon: mod.icon, matches: true,
  });
  data.mods.slice(0, 2).forEach(addMod);

  let run = 0; // zmiana numeru przerywa trwającą symulację
  async function play(versionId, verify, loader) {
    const id = ++run;
    const step = async (status, ms) => {
      if (id !== run) return false;
      send('status', status);
      await wait(ms);
      return id === run;
    };
    if (!await step({ state: 'preparing', stage: 'stage.version' }, 350)) return;
    if (!await step({ state: 'preparing', stage: verify ? 'stage.verify' : 'stage.check' }, 450)) return;
    const [totalFiles, totalBytes] = [3870, 482 * MB];
    if (!installed.has(versionId)) {
      for (let i = 1; i <= 30; i++) {
        const progress = { files: Math.round((totalFiles * i) / 30), totalFiles, bytes: (totalBytes * i) / 30, totalBytes };
        if (!await step({ state: 'preparing', stage: 'stage.download', progress }, 80)) return;
      }
    }
    if (!await step({ state: 'preparing', stage: 'stage.launch' }, 600)) return;
    installed.set(versionId, { size: 30 * MB, ...installed.get(versionId), lastPlayed: Date.now(), loader });
    send('status', { state: 'running', versionId });
    send('log', { level: 'INFO', key: 'demo.log' });
    send('installs');
  }

  window.launcher = {
    init: async () => ({
      settings: copy(settings), totalMemory: 16384, gameFolder: 'C:\\Users\\Player\\AppData\\Roaming\\.sazum\\game',
      accounts: copy(accounts), discordConfigured: true,
    }),
    versions: async () => ({
      latest: data.latest, versions: data.versions.map(([id, type, releaseTime]) => ({ id, type, releaseTime, installed: installed.has(id) })),
    }),
    saveSettings: async (patch) => {
      Object.assign(settings, copy(patch));
      return { settings: copy(settings), gameFolder: settings.gameDir || 'C:\\Users\\Player\\AppData\\Roaming\\.sazum\\game' };
    },
    fabricVersions: async () => data.fabric,
    play: async (versionId, verify = false, loader = 'vanilla') => play(versionId, verify, loader),
    stop: async () => { run++; send('status', { state: 'idle', exitCode: 0 }); },
    openFolder: async () => '',
    pick: async () => null,
    mods: {
      search: async ({ query, offset }) => {
        await wait(150);
        const words = query.toLowerCase();
        const hits = data.mods.filter((m) => `${m.title} ${m.description} ${m.author}`.toLowerCase().includes(words));
        return ok({ total: hits.length, nextOffset: offset + 12, hits: hits.slice(offset, offset + 12) });
      },
      list: async () => ok([...files.values()]),
      install: async ({ projectId }) => {
        for (let i = 1; i <= 12; i++) {
          await wait(70);
          send('modProgress', { projectId, fraction: i / 12 });
        }
        const mod = data.mods.find((m) => m.id === projectId);
        addMod(mod);
        return ok([mod.title]);
      },
      toggle: async ({ file, enabled }) => {
        const mod = [...files.values()].find((m) => m.file === file);
        mod.enabled = enabled;
        mod.file = enabled ? file.replace(/\.disabled$/, '') : `${file}.disabled`;
        return ok();
      },
      remove: async ({ file }) => {
        for (const [id, mod] of files) if (mod.file === file) files.delete(id);
        return ok();
      },
      openFolder: () => fail('demo.files'),
      onProgress: on('modProgress'),
    },
    installs: {
      list: async () => ok([...installed].map(([id, i]) => ({
        id, downloaded: true, size: i.size, ownSize: null, ownRemovable: false, added: i.lastPlayed, lastPlayed: i.lastPlayed, loader: i.loader,
      })).sort((a, b) => b.lastPlayed - a.lastPlayed)),
      content: async () => ok({ shared: true, removable: true, sections }),
      open: () => fail('demo.files'),
      remove: async ({ id }) => { await wait(300); installed.delete(id); return ok(); },
      removeItem: async ({ section, name }) => {
        await wait(300);
        sections[section] = sections[section].filter((i) => i.name !== name);
        return ok();
      },
      onChange: on('installs'),
    },
    accounts: {
      add: () => fail('demo.account'), cancel: () => ok(), select: () => ok(accounts),
      remove: () => { accounts = { active: null, accounts: [] }; return ok(accounts); },
      onChange: on('accounts'),
    },
    onStatus: on('status'),
    onLog: on('log'),
  };

  document.addEventListener('DOMContentLoaded', () => {
    for (const [language, texts] of Object.entries(TEXT)) {
      for (const [key, text] of Object.entries(texts)) globalThis.LOCALES[language][`demo.${key}`] = text;
    }
    // Strona może przełączyć motyw albo zakładkę; nic więcej nie przyjmujemy.
    window.addEventListener('message', ({ source, data: message }) => {
      if (source !== window.parent || !message) return;
      if (/^[a-z]+$/.test(message.theme)) document.querySelector(`[name=theme][value=${message.theme}]`)?.click();
      if (/^tab-[a-z]+$/.test(message.tab)) document.getElementById(message.tab)?.click();
    });
    const report = () => window.parent.postMessage({ theme: document.documentElement.dataset.theme }, '*');
    document.addEventListener('themechange', report);
    report();
  });
})();
