import { $, el, state, formatDate } from './core.js';
import { reveal } from './effects.js';

const lightbox = $('#lightbox');
let list = [];
let current = 0;

export const allPhotos = () => state.album.memories.flatMap((m) => m.photos.map((p) => ({ ...p, date: m.date, title: m.title })));

function show(i) {
  current = (i + list.length) % list.length;
  const photo = list[current];
  const img = $('#lb-img');
  img.src = photo.url;
  img.alt = photo.title;
  $('#lb-caption').textContent = `${photo.title} · ${formatDate(photo.date)} · ${current + 1} de ${list.length}`;
  $('#lb-download').href = photo.url;
  $('#lb-download').download = `${photo.title} - ${current + 1}.jpg`;
}

export function openLightbox(photos, i) {
  list = photos;
  show(i);
  lightbox.showModal();
}

export function photoButton(photos, i) {
  const photo = photos[i];
  return el('button', { type: 'button', className: 'photo', 'aria-label': `Ampliar foto de ${photo.title}`, onclick: () => openLightbox(photos, i) },
    el('img', { src: photo.url, alt: photo.title, loading: 'lazy' }));
}

export function renderGallery() {
  const yearSelect = $('#year-filter');
  const chosen = yearSelect.value;
  const photos = allPhotos();
  const years = [...new Set(photos.map((p) => p.date.slice(0, 4)))].sort();
  yearSelect.replaceChildren(el('option', { value: '', textContent: 'Todos' }), ...years.map((y) => el('option', { value: y, textContent: y })));
  yearSelect.value = years.includes(chosen) ? chosen : '';

  const filtered = photos.filter((p) => !yearSelect.value || p.date.startsWith(yearSelect.value));
  if ($('#order-filter').value === 'desc') filtered.reverse();

  const grid = $('#gallery-grid');
  if (!filtered.length) {
    grid.replaceChildren(el('p', { className: 'empty', textContent: 'Aquí aparecerán las fotografías de cada recuerdo.' }));
    return;
  }
  const months = new Map();
  filtered.forEach((photo, i) => {
    const key = photo.date.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(i);
  });
  grid.replaceChildren(...[...months].flatMap(([month, indexes]) => [
    el('h3', { className: 'month', textContent: formatDate(`${month}-01`, { month: 'long', year: 'numeric' }) }),
    el('div', { className: 'grid' }, indexes.map((i) => reveal(photoButton(filtered, i)))),
  ]));
}

export function initGallery() {
  $('#year-filter').addEventListener('change', renderGallery);
  $('#order-filter').addEventListener('change', renderGallery);
  $('.lb-close').addEventListener('click', () => lightbox.close());
  $('.lb-prev').addEventListener('click', () => show(current - 1));
  $('.lb-next').addEventListener('click', () => show(current + 1));
  lightbox.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') show(current - 1);
    if (event.key === 'ArrowRight') show(current + 1);
  });
  lightbox.addEventListener('click', (event) => { if (event.target === lightbox) lightbox.close(); });
  let startX = null;
  lightbox.addEventListener('touchstart', (e) => { startX = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  lightbox.addEventListener('touchend', (e) => {
    if (startX === null) return;
    const moved = e.changedTouches[0].clientX - startX;
    if (Math.abs(moved) > 50) show(current + (moved < 0 ? 1 : -1));
    startX = null;
  }, { passive: true });
}
