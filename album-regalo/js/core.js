// Utilidades compartidas: estado, llamadas al servidor y ventanas.
export { api } from './local.js';
export const $ = (selector, root = document) => root.querySelector(selector);
export const state = { album: null, reload: async () => {} };

/** Crea elementos de forma segura: el texto del usuario nunca se interpreta como HTML. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

export function toast(message, type = 'ok') {
  const node = el('div', { className: `toast ${type}`, textContent: message });
  const openDialog = [...document.querySelectorAll('dialog[open]')].pop();
  // Los <dialog> modales tapan el resto de la página: el aviso va dentro del que esté abierto.
  const box = $('#toasts');
  (openDialog || document.body).append(box);
  box.append(node);
  setTimeout(() => node.remove(), 4500);
}

export function loading(text) {
  $('#loader-text').textContent = text || '';
  const openDialog = [...document.querySelectorAll('dialog[open]')].pop();
  (openDialog || document.body).append($('#loader'));
  $('#loader').hidden = !text;
}

/** Ejecuta una acción mostrando carga y capturando errores. */
export async function busy(text, action) {
  loading(text);
  try {
    return await action();
  } catch (error) {
    loading('');
    toast(error.message, 'error');
    return undefined;
  } finally {
    loading('');
  }
}

const modal = $('#modal');
let onModalClose = null;
export function openModal(title, content, onClose) {
  $('#modal-title').textContent = title;
  $('#modal-body').replaceChildren(content);
  onModalClose = onClose || null;
  if (!modal.open) modal.showModal();
}
export function closeModal() {
  if (modal.open) modal.close();
}
$('#modal-close').addEventListener('click', closeModal);
modal.addEventListener('close', () => {
  document.body.append($('#toasts'), $('#loader'));
  onModalClose?.();
  onModalClose = null;
});

export function confirmAction(message) {
  const dialog = $('#confirm');
  $('#confirm-text').textContent = message;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    $('#confirm-yes').onclick = () => dialog.close('yes');
    $('#confirm-no').onclick = () => dialog.close('no');
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
  });
}

export function formatDate(value, options = { day: 'numeric', month: 'long', year: 'numeric' }) {
  // Una fecha sin hora se muestra tal cual, sin que la zona horaria la cambie de día.
  const dateOnly = value.length === 10;
  return new Intl.DateTimeFormat('es', { ...options, ...(dateOnly && { timeZone: 'UTC' }) })
    .format(new Date(dateOnly ? `${value}T00:00:00Z` : value));
}

export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = el('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
