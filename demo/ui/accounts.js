// Konta w dolnym pasku: nick offline albo aktywne konto Microsoft, menu przełączania i przycisk +.
let accountView = { active: null, accounts: [] };
let signingIn = false;

/** Głowa gracza wycięta ze skina, a bez skina zwykła sylwetka. */
function playerHead(skin) {
  const canvas = document.createElement('canvas');
  canvas.className = 'head';
  canvas.width = canvas.height = 8;
  canvas.setAttribute('aria-hidden', 'true');
  if (!skin) {
    canvas.classList.add('blank');
    return canvas;
  }
  const image = new Image();
  image.onload = () => {
    const ctx = canvas.getContext('2d');
    const unit = image.width / 64;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(image, 8 * unit, 8 * unit, 8 * unit, 8 * unit, 0, 0, 8, 8);
    // Druga warstwa (włosy, czapka); w starych skinach 64x32 bywa zamalowana na jednolity kolor.
    if (image.height === image.width) ctx.drawImage(image, 40 * unit, 8 * unit, 8 * unit, 8 * unit, 0, 0, 8, 8);
  };
  image.src = skin;
  return canvas;
}

function accountRow(account) {
  const id = account?.id ?? null;
  const row = document.createElement('div');
  row.className = 'account-item';
  const choose = document.createElement('button');
  choose.type = 'button';
  choose.setAttribute('aria-pressed', id === accountView.active);
  const name = document.createElement('span');
  if (account) name.textContent = account.name; else setText(name, 'account.offlineMode');
  choose.append(playerHead(account?.skin), name);
  choose.addEventListener('click', async () => {
    $('account-menu').hidePopover();
    if (!await changeAccounts(launcher.accounts.select(id))) return;
    if (account) accountStatus('account.welcome', { name: account.name }); else accountStatus('account.offlineMode');
  });
  row.append(choose);
  if (account) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'account-remove';
    remove.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
    remove.setAttribute('aria-label', t('account.remove', { name: account.name }));
    remove.title = t('account.remove', { name: account.name });
    remove.addEventListener('click', async () => {
      if (await changeAccounts(launcher.accounts.remove(id))) accountStatus('account.removed', { name: account.name });
    });
    row.append(remove);
  }
  return row;
}

function showAccounts(view) {
  accountView = view;
  const active = view.accounts.find((a) => a.id === view.active);
  const button = $('account-switch');
  button.hidden = !view.accounts.length;
  button.classList.toggle('named', Boolean(active));
  button.replaceChildren(playerHead(active?.skin));
  if (active) {
    const name = document.createElement('span');
    name.textContent = active.name;
    button.append(name);
  }
  $('username').hidden = Boolean(active);
  setText($('account-label'), active ? 'account.microsoft' : 'account.offline');
  $('account-menu').replaceChildren(...view.accounts.map(accountRow), accountRow(null));
  if (!view.accounts.length && $('account-menu').matches(':popover-open')) $('account-menu').hidePopover();
}

/** Komunikaty o kontach nie zasłaniają postępu uruchamiania gry. */
function accountStatus(key, params, isError) {
  if (state === 'idle') showStatus(key, params, isError);
}

async function changeAccounts(request) {
  const { value, error } = await request;
  if (error) accountStatus(error.key, error.params, true);
  if (value) showAccounts(value);
  return value;
}

function setSigningIn(active) {
  signingIn = active;
  const button = $('account-add');
  button.classList.toggle('waiting', active);
  button.dataset.i18nLabel = active ? 'account.cancelAdd' : 'account.add';
  button.title = t(button.dataset.i18nLabel);
  button.setAttribute('aria-label', button.title);
}

$('account-add').addEventListener('click', async () => {
  if (signingIn) return launcher.accounts.cancel();
  setSigningIn(true);
  accountStatus('account.waiting');
  const { value, error } = await launcher.accounts.add();
  setSigningIn(false);
  if (value) {
    showAccounts(value);
    accountStatus('account.welcome', { name: value.accounts.find((a) => a.id === value.active).name });
  } else if (error) {
    accountStatus(error.key, error.params, true);
  } else {
    accountStatus('status.cancelled');
  }
});

launcher.accounts.onChange(showAccounts);
document.addEventListener('localechange', () => {
  showAccounts(accountView);
  setSigningIn(signingIn);
});
setSigningIn(false);
