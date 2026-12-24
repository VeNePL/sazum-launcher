// Wejście dla Node; GUI wczytuje te same pliki znacznikami <script>.
require('./en');
require('./pl');
require('./es');
require('./translate');

module.exports = { LOCALES: globalThis.LOCALES, translate: globalThis.translate };
