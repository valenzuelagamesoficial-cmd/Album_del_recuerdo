import { $, el, api, busy, loading, toast, state, saveBlob, openModal, closeModal } from './core.js';
import { initEffects, burstHearts } from './effects.js';
import { initPlayer, setTracks, playTrack } from './player.js';
import { initGallery, renderGallery, allPhotos } from './gallery.js';
import { renderTimeline } from './timeline.js';
import { initMessages, renderMessages } from './messages.js';
import { initAdmin } from './admin.js';
import { downloadPdf } from './pdf.js';
import { photosZip, backupZip, shareZip } from './local.js';

function render() {
  const { album } = state;
  document.title = album.title;
  $('#welcome-title').textContent = album.title;
  $('#welcome-subtitle').textContent = album.subtitle;
  $('#unlock-form').hidden = !album.locked;
  $('#welcome-music').hidden = !album.welcomeTrack;
  $('#start-btn').disabled = false;
  if (album.locked) return;

  $('#hero-title').textContent = album.title;
  $('#hero-subtitle').textContent = album.subtitle;
  const cover = $('#cover-img');
  cover.hidden = !album.cover;
  if (album.cover) cover.src = album.cover.url;
  else cover.removeAttribute('src');
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  $('#stats').textContent = [
    plural(album.memories.length, 'recuerdo', 'recuerdos'),
    plural(allPhotos().length, 'fotografía', 'fotografías'),
    plural(album.messages.filter((m) => m.approved).length, 'mensaje', 'mensajes'),
  ].join(' · ');
  for (const node of document.querySelectorAll('.admin-only')) node.hidden = !album.admin;
  $('#admin-btn').hidden = !album.admin;
  $('#update-btn').hidden = !album.recipient;
  $('#share-btn').hidden = !album.recipient;
  setTracks();
  renderTimeline();
  renderGallery();
  renderMessages();
}

state.reload = async () => {
  state.album = await api('/api/album');
  render();
};

function enter() {
  $('#app').hidden = false;
  document.body.classList.remove('is-welcome');
  $('#welcome').classList.add('leaving');
  setTimeout(() => { $('#welcome').hidden = true; }, 850);
}

async function start(event) {
  event?.preventDefault();
  $('#welcome-error').textContent = '';
  if (!state.album) {
    await busy('Cargando…', state.reload);
    if (!state.album) return;
  }
  if (state.album.locked) {
    const code = $('#unlock-code').value;
    if (!code) { $('#welcome-error').textContent = 'Escribe el código de acceso.'; return; }
    try {
      loading('Abriendo tu regalo…');
      await api('/api/unlock', { method: 'POST', json: { code } });
      await state.reload();
    } catch (error) {
      $('#welcome-error').textContent = error.message;
      return;
    } finally {
      loading('');
    }
  }
  // La música solo arranca porque la persona lo pidió con este clic.
  if ($('#welcome-music-check').checked && state.album.welcomeTrack) playTrack(state.album.welcomeTrack.id);
  burstHearts();
  enter();
}

function updateForm() {
  const word = el('input', { type: 'password', name: 'word', required: true, autocomplete: 'off' });
  const error = el('p', { className: 'form-error', role: 'alert' });
  const submit = el('button', { className: 'btn btn-primary', textContent: 'Actualizar álbum' });
  openModal('Buscar recuerdos nuevos', el('form', {
    className: 'stack',
    onsubmit: async (event) => {
      event.preventDefault();
      error.textContent = '';
      submit.disabled = true;
      try {
        loading('Buscando recuerdos…');
        await api('/api/update', { method: 'POST', json: { code: word.value } });
        await state.reload();
        closeModal();
        toast('Álbum actualizado 💙');
        burstHearts();
      } catch (problem) {
        error.textContent = problem.message;
      } finally {
        loading('');
        submit.disabled = false;
      }
    },
  },
  el('label', {}, 'Nuestra palabra secreta', word),
  error,
  el('div', { className: 'actions' }, submit)));
}

initEffects();
initPlayer();
initGallery();
initMessages();
initAdmin();

$('#start-btn').addEventListener('click', start);
$('#update-btn').addEventListener('click', updateForm);
$('#share-btn').addEventListener('click', () => busy('Preparando tus recuerdos…', async () => {
  saveBlob(await shareZip(), 'mis-recuerdos.zip');
  toast('Archivo guardado en Descargas. Envíalo por WhatsApp como documento 📎');
}));
$('#unlock-form').addEventListener('submit', start);
$('#pdf-btn').addEventListener('click', () => {
  if (!state.album.memories.length) return toast('Agrega al menos un recuerdo para crear el PDF.', 'error');
  busy('Creando PDF…', async () => {
    await downloadPdf();
    toast('PDF descargado 📘');
  });
});
$('#zip-btn').addEventListener('click', () => {
  if (!allPhotos().length) return toast('Todavía no hay fotografías.', 'error');
  busy('Preparando ZIP…', async () => {
    saveBlob(await photosZip(), 'fotografias-del-album.zip');
    toast('ZIP descargado 🗂️');
  });
});
$('#backup-btn').addEventListener('click', () => busy('Creando copia…', async () => saveBlob(await backupZip(), 'copia-album.zip')));
// Aviso genérico para cualquier error no previsto.
addEventListener('unhandledrejection', () => toast('Algo salió mal. Recarga la página.', 'error'));

busy('', state.reload);
navigator.serviceWorker?.register('sw.js').catch(() => {});
