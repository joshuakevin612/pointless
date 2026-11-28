// Screen reader announcements through two live regions that exist in index.html.
// The text is cleared and re-set so repeating the same message is still announced.

let timer = 0;

export function announce(message, { assertive = false } = {}) {
  const el = document.getElementById(assertive ? 'live-assertive' : 'live-polite');
  if (!el) return;
  el.textContent = '';
  clearTimeout(timer);
  timer = setTimeout(() => { el.textContent = message; }, 60);
}
