import { $, el, api, busy, toast, state, openModal, closeModal, confirmAction, formatDate } from './core.js';
import { reveal, burstHearts } from './effects.js';

export async function deleteMessage(message) {
  if (!await confirmAction(`¿Eliminar el mensaje de ${message.name}?`)) return false;
  return busy('Eliminando…', async () => {
    await api(`/api/messages/${message.id}`, { method: 'DELETE' });
    await state.reload();
    toast('Mensaje eliminado.');
    return true;
  });
}

export const approveMessage = (message) => busy('Publicando…', async () => {
  await api(`/api/messages/${message.id}`, { method: 'PUT' });
  await state.reload();
  toast('Mensaje aprobado.');
  return true;
});

export function renderMessages() {
  const { messages, admin } = state.album;
  $('#messages').replaceChildren(...(messages.length
    ? messages.map((message) => reveal(el('article', { className: 'note card' },
      !message.approved && el('span', { className: 'badge', textContent: 'Pendiente de aprobación' }),
      el('p', { textContent: message.body }),
      el('footer', {}, el('strong', { textContent: `💌 ${message.name}` }), el('time', { dateTime: message.createdAt, textContent: formatDate(message.createdAt) })),
      el('div', { className: 'card-actions' }, el('a', {
        className: 'btn btn-soft btn-small', target: '_blank', rel: 'noopener', textContent: '📲 Enviar por WhatsApp',
        href: `https://wa.me/?text=${encodeURIComponent(`💌 Mensaje de ${message.name} en nuestro álbum:\n\n${message.body}`)}`,
      })),
      admin && el('div', { className: 'card-actions' },
        !message.approved && el('button', { className: 'btn btn-soft btn-small', textContent: 'Aprobar', onclick: () => approveMessage(message) }),
        el('button', { className: 'btn btn-danger btn-small', textContent: 'Eliminar', onclick: () => deleteMessage(message) })))))
    : [el('p', { className: 'empty', textContent: 'Sé la primera persona en dejar unas palabras 💙' })]));
}

function messageForm() {
  const name = el('input', { name: 'name', required: true, minLength: 2, maxLength: 50, autocomplete: 'name' });
  const body = el('textarea', { name: 'body', required: true, minLength: 3, maxLength: 600 });
  const website = el('input', { name: 'website', tabIndex: -1, autocomplete: 'off' });
  const counter = el('small', { textContent: '0 / 600' });
  body.addEventListener('input', () => { counter.textContent = `${body.value.length} / 600`; });
  const error = el('p', { className: 'form-error', role: 'alert' });
  const submit = el('button', { className: 'btn btn-primary', textContent: 'Publicar mensaje 💙' });
  openModal('Dejar un mensaje', el('form', {
    className: 'stack',
    onsubmit: async (event) => {
      event.preventDefault();
      error.textContent = '';
      submit.disabled = true;
      try {
        const result = await api('/api/messages', { method: 'POST', json: { name: name.value, body: body.value, website: website.value } });
        closeModal();
        await state.reload();
        toast(result.pending ? 'Gracias. Tu mensaje aparecerá cuando sea aprobado.' : '¡Mensaje publicado! 💙');
        burstHearts();
      } catch (problem) {
        error.textContent = problem.message;
      }
      submit.disabled = false;
    },
  },
  el('label', {}, 'Tu nombre', name),
  el('label', {}, 'Tu mensaje', body, counter),
  el('div', { className: 'trap', 'aria-hidden': 'true' }, el('label', {}, 'No rellenar', website)),
  error,
  el('div', { className: 'actions' }, submit)));
}

export function initMessages() {
  $('#add-message-btn').addEventListener('click', messageForm);
}
