// Motywy to wyłącznie warstwa wizualna: wybór trafia do localStorage, a kolory są w themes.css.
// Skrypt ładuje się w <head>, żeby okno od razu miało właściwe kolory.
(() => {
  const KEY = 'sazum-theme';
  const THEMES = ['black', 'pink', 'green', 'warm', 'cold'];
  const root = document.documentElement;
  const saved = localStorage.getItem(KEY);
  root.dataset.theme = THEMES.includes(saved) ? saved : 'black';

  document.addEventListener('DOMContentLoaded', () => {
    let timer;
    for (const radio of document.querySelectorAll('input[name=theme]')) {
      radio.checked = radio.value === root.dataset.theme;
      radio.addEventListener('change', () => {
        // Kolory płynnie zmieniają zmienne na :root, więc przejścia elementów na ten czas wyłączamy.
        root.classList.add('theme-switching');
        root.dataset.theme = radio.value;
        localStorage.setItem(KEY, radio.value);
        document.dispatchEvent(new Event('themechange'));
        clearTimeout(timer);
        timer = setTimeout(() => root.classList.remove('theme-switching'), 450);
      });
    }
  });
})();
