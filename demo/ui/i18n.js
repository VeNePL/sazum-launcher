// Język interfejsu. Elementy z data-i18n (oraz -placeholder i -label) tłumaczą się same,
// a teksty ustawione przez setText() pamiętają parametry i zmieniają się razem z językiem.
let language = new URLSearchParams(location.search).get('lang') || 'en';
const textParams = new WeakMap();

const t = (key, params) => translate(language, key, params);

function setText(element, key, params) {
  element.dataset.i18n = key;
  textParams.set(element, params);
  element.textContent = t(key, params);
}

function applyLanguage() {
  document.documentElement.lang = language;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n, textParams.get(el));
  for (const el of document.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
  for (const el of document.querySelectorAll('[data-i18n-label]')) el.setAttribute('aria-label', t(el.dataset.i18nLabel, textParams.get(el)));
}

function setLanguage(next) {
  language = next;
  applyLanguage();
  document.dispatchEvent(new Event('localechange'));
}

applyLanguage();
