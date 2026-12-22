/** Shows a short message at the bottom of the screen. */
export function toast(message: string, ms = 1600): void {
  const region = document.querySelector('.toast-region');
  if (!region) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  region.append(el);
  setTimeout(() => el.remove(), ms);
}
