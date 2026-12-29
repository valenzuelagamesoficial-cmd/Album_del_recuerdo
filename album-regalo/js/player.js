import { $, el, toast, state } from './core.js';

const audio = $('#audio');
const select = $('#track-select');
const seek = $('#seek');
let localTracks = []; // archivos del visitante: solo en su dispositivo
let tracks = [];
let index = 0;

const clock = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

function load(i) {
  if (!tracks.length) return;
  index = (i + tracks.length) % tracks.length;
  select.value = tracks[index].id;
  audio.src = tracks[index].url;
  seek.value = 0;
  $('#time-now').textContent = '0:00';
  $('#time-total').textContent = '0:00';
}

export async function play() {
  if (!tracks.length) return toast('Todavía no hay canciones. Pulsa ＋ para añadir un audio.', 'error');
  try {
    await audio.play();
  } catch (error) {
    if (error.name !== 'AbortError') toast('No se pudo reproducir este audio en tu navegador.', 'error');
  }
}

export function playTrack(id) {
  const found = tracks.findIndex((t) => t.id === id);
  if (found < 0) return;
  load(found);
  play();
}

export function setTracks() {
  const current = tracks[index]?.id;
  tracks = [...(state.album.tracks || []), ...localTracks];
  select.replaceChildren(...(tracks.length
    ? tracks.map((t) => el('option', { value: t.id, textContent: t.name }))
    : [el('option', { textContent: 'Sin canciones todavía' })]));
  const found = tracks.findIndex((t) => t.id === current);
  if (found >= 0) { index = found; select.value = current; return; }
  audio.pause();
  if (tracks.length) load(0);
  else { audio.removeAttribute('src'); audio.load(); }
}

export function initPlayer() {
  const playButton = $('#play-btn');
  const paint = () => {
    playButton.textContent = audio.paused ? '▶' : '⏸';
    playButton.setAttribute('aria-label', audio.paused ? 'Reproducir' : 'Pausar');
  };
  playButton.addEventListener('click', () => (audio.paused ? play() : audio.pause()));
  audio.addEventListener('play', paint);
  audio.addEventListener('pause', paint);
  audio.addEventListener('emptied', paint);
  const skip = (step) => { const playing = !audio.paused; load(index + step); if (playing) play(); };
  $('#prev-btn').addEventListener('click', () => skip(-1));
  $('#next-btn').addEventListener('click', () => skip(1));
  audio.addEventListener('ended', () => { load(index + 1); play(); });
  select.addEventListener('change', () => { load(tracks.findIndex((t) => t.id === select.value)); play(); });
  audio.addEventListener('loadedmetadata', () => { $('#time-total').textContent = clock(audio.duration); });
  audio.addEventListener('timeupdate', () => {
    $('#time-now').textContent = clock(audio.currentTime);
    if (audio.duration) seek.value = Math.round((audio.currentTime / audio.duration) * 1000);
  });
  seek.addEventListener('input', () => { if (audio.duration) audio.currentTime = (seek.value / 1000) * audio.duration; });
  const volume = $('#volume');
  // En iPhone y iPad el volumen solo se cambia con los botones del equipo.
  const probe = new Audio();
  probe.volume = 0.5;
  if (probe.volume !== 0.5) $('.volume').hidden = true;
  const applyVolume = () => { audio.volume = volume.value / 100; };
  volume.addEventListener('input', applyVolume);
  applyVolume();
  $('#local-audio').addEventListener('change', (event) => {
    const added = [...event.target.files].filter((f) => f.type.startsWith('audio/')).map((file, i) => ({
      id: `local-${Date.now()}-${i}`,
      name: `${file.name.replace(/\.[^.]+$/, '')} (en tu dispositivo)`,
      url: URL.createObjectURL(file),
    }));
    event.target.value = '';
    if (!added.length) return toast('Elige un archivo de audio.', 'error');
    localTracks.push(...added);
    setTracks();
    playTrack(added[0].id);
  });
}
