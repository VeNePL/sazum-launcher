// Skalowanie podglądu do szerokości strony i przyciski, które nim sterują.
(() => {
  const box = document.getElementById('demo');
  const frame = document.getElementById('demo-frame');
  const [WIDTH, HEIGHT] = [1080, 700];
  new ResizeObserver(() => {
    const scale = Math.min(box.clientWidth / WIDTH, 1.12);
    frame.style.transform = `scale(${scale})`;
    box.style.height = `${HEIGHT * scale}px`;
  }).observe(box);

  const post = (message) => frame.contentWindow.postMessage(message, '*');
  const themes = [...document.querySelectorAll('[data-pick]')];
  themes.forEach((button) => button.addEventListener('click', () => post({ theme: button.dataset.pick })));
  window.addEventListener('message', ({ source, data }) => {
    if (source !== frame.contentWindow || !data?.theme) return;
    themes.forEach((button) => button.setAttribute('aria-pressed', button.dataset.pick === data.theme));
  });
  document.querySelectorAll('[data-tab]').forEach((link) => link.addEventListener('click', () => post({ tab: link.dataset.tab })));
})();
