import { $, el, api, busy, toast, state, openModal, closeModal, confirmAction, formatDate, saveBlob } from './core.js';
import { editMemory, deleteMemory } from './timeline.js';
import { deleteMessage } from './messages.js';
import { preparePhoto, upload } from './upload.js';
import { backupZip, makeGift, mergeShared } from './local.js';

const small = (textContent, onclick, kind = 'soft') => el('button', { type: 'button', className: `btn btn-${kind} btn-small`, textContent, onclick });
const section = (title, ...children) => el('section', { className: 'panel-section' }, el('h3', { textContent: title }), ...children);
const items = (list, empty, render) => (list.length ? el('ul', { className: 'list' }, list.map(render)) : el('p', { textContent: empty }));

const saveSettings = (json, message) => busy('Guardando…', async () => {
  await api('/api/settings', { method: 'PUT', json });
  await state.reload();
  toast(message);
  openPanel();
});

export function openPanel() {
  const { album } = state;
  const title = el('input', { name: 'title', required: true, maxLength: 80, value: album.title });
  const subtitle = el('textarea', { name: 'subtitle', maxLength: 220, value: album.subtitle });

  const coverInput = el('input', {
    type: 'file', accept: 'image/*', name: 'cover',
    onchange: () => busy('Subiendo portada…', async () => {
      const file = coverInput.files[0];
      if (!file) return;
      const saved = await upload(await preparePhoto(file), 'photo', file.name);
      await saveSettings({ coverId: saved.id }, 'Portada actualizada.');
    }),
  });

  const trackInput = el('input', {
    type: 'file', accept: 'audio/*', multiple: true, name: 'library',
    onchange: () => busy('Subiendo música…', async () => {
      for (const file of trackInput.files) await upload(file, 'audio', file.name);
      await state.reload();
      toast('Música añadida 🎵');
      openPanel();
    }),
  });

  const welcome = el('select', { name: 'welcomeTrack', onchange: () => saveSettings({ welcomeTrackId: welcome.value || null }, 'Música de bienvenida guardada.') },
    el('option', { value: '', textContent: 'Ninguna' }), album.tracks.map((t) => el('option', { value: t.id, textContent: t.name })));
  welcome.value = album.welcomeTrack?.id || '';

  const word = el('input', { name: 'word', required: true, minLength: 8, autocomplete: 'off' });

  const restore = el('input', {
    type: 'file', accept: '.zip', name: 'restore',
    onchange: async () => {
      const file = restore.files[0];
      if (!file) return;
      if (await confirmAction('Se REEMPLAZARÁ todo el contenido actual por el de la copia. ¿Continuar?')) {
        await busy('Restaurando…', async () => {
          await api('/api/restore', { method: 'POST', body: file });
          await state.reload();
          toast('Copia restaurada.');
          openPanel();
        });
      }
      restore.value = '';
    },
  });

  const shared = el('input', {
    type: 'file', accept: '.zip', name: 'shared',
    onchange: () => busy('Agregando sus recuerdos…', async () => {
      if (!shared.files[0]) return;
      const added = await mergeShared(shared.files[0]);
      await state.reload();
      openPanel();
      toast(`Listo 💙 Recuerdos nuevos: ${added}`);
    }),
  });

  const remove = async (action) => { if (await action) openPanel(); };

  openModal('Editar el álbum', el('div', {},
    el('div', { className: 'actions' },
      small('＋ Agregar recuerdo', () => editMemory(), 'primary')),
    section('Recuerdos', items(album.memories, 'Aún no hay recuerdos.', (m) => el('li', {},
      el('span', { textContent: `${formatDate(m.date)} · ${m.title}` }),
      el('div', {}, small('Editar', () => editMemory(m)), small('Eliminar', () => remove(deleteMemory(m)), 'danger'))))),
    section('Mensajes', items(album.messages, 'No hay mensajes.', (m) => el('li', {},
      el('span', { textContent: `${m.name}: ${m.body}` }),
      el('div', {}, small('Eliminar', () => remove(deleteMessage(m)), 'danger'))))),
    section('Música',
      items(album.tracks, 'No hay canciones.', (t) => el('li', {}, el('span', { textContent: t.name }),
        el('div', {}, small('Eliminar', async () => {
          if (!await confirmAction(`¿Eliminar la canción «${t.name}»?`)) return;
          await busy('Eliminando…', async () => {
            await api(`/api/tracks/${t.id}`, { method: 'DELETE' });
            await state.reload();
            openPanel();
          });
        }, 'danger')))),
      el('form', { className: 'stack' }, el('label', {}, 'Subir canciones (MP3, M4A, WAV, OGG)', trackInput), el('label', {}, 'Música de bienvenida', welcome))),
    section('Personalizar',
      el('form', {
        className: 'stack',
        onsubmit: (event) => {
          event.preventDefault();
          saveSettings({ title: title.value, subtitle: subtitle.value }, 'Cambios guardados.');
        },
      },
      el('label', {}, 'Título', title),
      el('label', {}, 'Subtítulo', subtitle),
      el('div', { className: 'actions' }, el('button', { className: 'btn btn-primary', textContent: 'Guardar textos' }))),
      el('form', { className: 'stack' }, el('label', {}, 'Imagen de portada', coverInput)),
      album.cover && small('Quitar portada', () => saveSettings({ coverId: null }, 'Portada quitada.'))),
    section('📥 Lo que ella agregó', el('form', { className: 'stack' }, el('label', {}, 'Elige el archivo mis-recuerdos.zip que te envió', shared))),
    section('🎁 Crear el regalo',
      el('p', { textContent: 'Elige una palabra secreta que solo ustedes sepan. Se descargará el archivo regalo.album.' }),
      el('form', {
        className: 'stack',
        onsubmit: (event) => {
          event.preventDefault();
          busy('Preparando el regalo…', async () => {
            const gift = await makeGift(word.value);
            saveBlob(gift, 'regalo.album');
            toast(`Regalo creado (${(gift.size / 1048576).toFixed(1)} MB) 🎁`);
          });
        },
      },
      el('label', {}, 'Palabra secreta (mínimo 8 caracteres)', word),
      el('div', { className: 'actions' }, el('button', { className: 'btn btn-primary', textContent: 'Crear regalo' })))),
    section('Copia de seguridad',
      small('💾 Exportar copia', () => busy('Creando copia…', async () => saveBlob(await backupZip(), 'copia-album.zip'))),
      el('form', { className: 'stack' }, el('label', {}, 'Restaurar desde una copia (.zip)', restore)))));
}

export function initAdmin() {
  $('#admin-btn').addEventListener('click', openPanel);
  $('#add-memory-btn').addEventListener('click', () => editMemory());
}
