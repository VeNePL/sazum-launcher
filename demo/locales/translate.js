// Wspólne tłumaczenie dla GUI i procesu głównego. Parametr może być tekstem albo obiektem:
// { key, params } to inny wpis słownika, { date, month } to data, { number, ...opcje Intl } to liczba.
globalThis.translate = (language, key, params = {}) => {
  const template = LOCALES[language]?.[key] ?? LOCALES.en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (whole, name) => {
    const value = params[name];
    if (value == null) return whole;
    if (typeof value !== 'object') return String(value);
    if (value.key) return translate(language, value.key, value.params);
    if (value.date) {
      return new Date(value.date).toLocaleDateString(language, { day: 'numeric', month: value.month || 'short', year: 'numeric' });
    }
    const { number, ...options } = value;
    return number.toLocaleString(language, options);
  });
};
