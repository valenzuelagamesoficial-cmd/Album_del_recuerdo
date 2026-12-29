import { $, el, api, busy, toast, state, openModal, closeModal, confirmAction, formatDate } from './core.js';
import { reveal, burstHearts } from './effects.js';
import { photoButton } from './gallery.js';
import { playTrack } from './player.js';
import { preparePhoto, upload } from './upload.js';

const DECORATIONS = {
  hearts: ['Corazones', ['💙', '💗', '💚']],
  stars: ['Estrellas', ['✨', '⭐', '✨']],
  flowers: ['Flores', ['🌸', '🌼', '🌷']],
  pulse: ['Enfermería', ['🩺', '💉', '🏥']],
  none: ['Sin decoración', []],
};

function memoryCard(memory) {
  const photos = memory.photos.map((p) => ({ ...p, date: memory.date, title: memory.title }));
  return el('article', { className: 'memory card', 'data-id': memory.id },
    el('div', { className: 'decoration', 'aria-hidden': 'true' }, DECORATIONS[memory.decoration][1].map((icon) => el('span', { textContent: icon }))),
    el('time', { dateTime: memory.date, textContent: formatDate(memory.date) }),
    el('h3', { textContent: memory.title }),
    photos.length > 0 && el('div', { className: 'photo-strip' }, photos.map((_, i) => photoButton(photos, i))),
    memory.description && el('p', { className: 'story', textContent: memory.description }),
    memory.special && el('p', { className: 'special', textContent: `❤️ ${memory.special}` }),
    el('div', { className: 'card-actions' },
      memory.track && el('button', { className: 'btn btn-soft btn-small', textContent: `🎵 ${memory.track.name}`, onclick: () => playTrack(memory.track.id) }),
      (state.album.admin || memory.mine) && el('button', { className: 'btn btn-soft btn-small', textContent: '✏️ Editar', onclick: () => editMemory(memory) }),
      (state.album.admin || memory.mine) && el('button', { className: 'btn btn-danger btn-small', textContent: '🗑 Eliminar', onclick: () => deleteMemory(memory) })));
}

export function renderTimeline() {
  const { memories, admin } = state.album;
  $('#timeline-list').replaceChildren(...(memories.length
    ? memories.map((m) => reveal(memoryCard(m)))
    : [el('p', { className: 'empty', textContent: admin
      ? 'Nuestra historia empieza aquí. Pulsa «Agregar recuerdo» 💙'
      : 'Muy pronto aparecerán aquí nuestros recuerdos 💙' })]));
}

export async function deleteMemory(memory) {
  if (!await confirmAction(`¿Eliminar «${memory.title}» y sus fotografías? No se puede deshacer.`)) return false;
  return busy('Eliminando…', async () => {
    await api(`/api/memories/${memory.id}`, { method: 'DELETE' });
    await state.reload();
    toast('Recuerdo eliminado.');
    return true;
  });
}

export function editMemory(memory) {
  const isNew = !memory;
  // Cada elemento es una foto ya guardada ({id,url}) o un archivo pendiente ({file,url}).
  const photos = memory ? memory.photos.map((p) => ({ ...p })) : [];
  const thumbs = el('div', { className: 'thumbs' });
  const paintThumbs = () => thumbs.replaceChildren(...photos.map((photo, i) => el('div', { className: 'thumb' },
    el('img', { src: photo.url, alt: `Foto ${i + 1}` }),
    el('button', { type: 'button', className: 'icon-btn', textContent: '✕', 'aria-label': `Quitar foto ${i + 1}`, onclick: () => { photos.splice(i, 1); paintThumbs(); } }))));

  const field = (label, control) => el('label', {}, label, control);
  const date = el('input', { type: 'date', name: 'date', required: true, min: '1900-01-01', max: '2100-12-31', value: memory?.date || '' });
  const title = el('input', { name: 'title', required: true, maxLength: 120, value: memory?.title || '' });
  const description = el('textarea', { name: 'description', maxLength: 4000, value: memory?.description || '' });
  const special = el('textarea', { name: 'special', maxLength: 500, value: memory?.special || '' });
  const decoration = el('select', { name: 'decoration' }, Object.entries(DECORATIONS).map(([value, [label]]) => el('option', { value, textContent: label })));
  decoration.value = memory?.decoration || 'hearts';
  const track = el('select', { name: 'track' }, el('option', { value: '', textContent: 'Sin música' }),
    state.album.tracks.map((t) => el('option', { value: t.id, textContent: t.name })));
  track.value = memory?.track?.id || '';
  const newTrack = el('input', { type: 'file', name: 'newTrack', accept: 'audio/*' });
  const picker = el('input', {
    type: 'file', name: 'photos', accept: 'image/*', multiple: true,
    onchange: async () => {
      await busy('Preparando fotografías…', async () => {
        for (const file of picker.files) {
          if (photos.length >= 30) throw new Error('Máximo 30 fotos por recuerdo.');
          const blob = await preparePhoto(file);
          photos.push({ file: blob, name: file.name, url: URL.createObjectURL(blob) });
          paintThumbs();
        }
      });
      picker.value = '';
    },
  });
  const error = el('p', { className: 'form-error', role: 'alert' });
  const submit = el('button', { className: 'btn btn-primary', textContent: isNew ? 'Guardar recuerdo 💙' : 'Guardar cambios' });

  const form = el('form', {
    className: 'stack',
    onsubmit: async (event) => {
      event.preventDefault();
      error.textContent = '';
      if (!title.value.trim()) { error.textContent = 'El título es obligatorio.'; return; }
      submit.disabled = true;
      await busy('Guardando recuerdo…', async () => {
        for (const photo of photos) {
          if (photo.id) continue;
          Object.assign(photo, await upload(photo.file, 'photo', photo.name));
        }
        let trackId = track.value;
        if (newTrack.files[0]) {
          const saved = await upload(newTrack.files[0], 'audio', newTrack.files[0].name);
          trackId = saved.id;
          state.album.tracks.push(saved);
          track.append(el('option', { value: saved.id, textContent: saved.name }));
          track.value = saved.id;
          newTrack.value = '';
        }
        await api(isNew ? '/api/memories' : `/api/memories/${memory.id}`, {
          method: isNew ? 'POST' : 'PUT',
          json: {
            date: date.value, title: title.value, description: description.value, special: special.value,
            decoration: decoration.value, trackId: trackId || null, photos: photos.map((p) => p.id),
          },
        });
        closeModal();
        await state.reload();
        toast(isNew ? '¡Recuerdo guardado! 💙' : 'Cambios guardados.');
        burstHearts();
      });
      submit.disabled = false;
    },
  },
  field('📅 Fecha del recuerdo', date),
  field('💙 Título', title),
  field('📝 Descripción o historia', description),
  field('❤️ Mensaje especial', special),
  field('📸 Fotografías (puedes elegir varias)', picker),
  thumbs,
  field('🎵 Música (opcional)', track),
  field('o sube una canción nueva', newTrack),
  field('✨ Decoración animada', decoration),
  error,
  el('div', { className: 'actions' }, el('button', { type: 'button', className: 'btn btn-soft', textContent: 'Cancelar', onclick: closeModal }), submit));

  paintThumbs();
  openModal(isNew ? 'Nuevo recuerdo' : 'Editar recuerdo', form);
}
