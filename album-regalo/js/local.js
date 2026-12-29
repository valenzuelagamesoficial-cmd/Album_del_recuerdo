// Sustituye al servidor: todo se guarda en el propio dispositivo (IndexedDB).
import { makeZip, readZip } from './zip.js';

const DEFAULTS = {
  title: 'Nuestras aventuras juntos 🩺💙',
  subtitle: 'Cada fotografía guarda una historia, cada recuerdo una sonrisa y cada momento una parte de nuestro camino.',
};
const GIFT_URL = 'regalo.album';
const MIME = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', aac: 'audio/aac' };
const urls = new Map();
let database;

function open() {
  database ||= new Promise((resolve, reject) => {
    const request = indexedDB.open('album-regalo', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('state');
      request.result.createObjectStore('files', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Este navegador no permite guardar datos. No uses modo incógnito.'));
  });
  return database;
}

async function transaction(stores, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const request = work(tx);
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = tx.onabort = () => reject(new Error('No se pudo guardar. Puede que no quede espacio en el dispositivo.'));
  });
}

const emptyState = () => ({ recipient: false, settings: {}, memories: [], messages: [], nextId: 1 });
const readState = () => transaction(['state'], 'readonly', (tx) => tx.objectStore('state').get('album'));
const writeState = (state) => transaction(['state'], 'readwrite', (tx) => tx.objectStore('state').put(state, 'album'));
const allFiles = () => transaction(['files'], 'readonly', (tx) => tx.objectStore('files').getAll());

const extension = (blob, name) => Object.keys(MIME).find((key) => MIME[key] === blob.type)
  || (name.match(/\.([a-z0-9]{3,4})$/i)?.[1] || '').toLowerCase();

function ref(file) {
  if (!file) return null;
  if (!urls.has(file.id)) urls.set(file.id, URL.createObjectURL(file.blob));
  return { id: file.id, name: file.name, url: urls.get(file.id) };
}

async function giftAvailable() {
  try {
    const response = await fetch(GIFT_URL, { method: 'HEAD', cache: 'no-store' });
    return response.ok && !response.headers.get('content-type')?.includes('text/html');
  } catch {
    return false;
  }
}

async function album() {
  let state = await readState();
  if (!state) {
    if (await giftAvailable()) return { ...DEFAULTS, admin: false, locked: true };
    state = emptyState();
  }
  const files = new Map((await allFiles()).map((f) => [f.id, f]));
  return {
    title: state.settings.title || DEFAULTS.title,
    subtitle: state.settings.subtitle || DEFAULTS.subtitle,
    admin: !state.recipient,
    recipient: state.recipient,
    locked: false,
    cover: ref(files.get(state.settings.cover_id)),
    welcomeTrack: ref(files.get(state.settings.welcome_track_id)),
    memories: [...state.memories].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id).map((m) => ({
      ...m,
      track: ref(files.get(m.track_id)),
      photos: m.photos.map((id) => ref(files.get(id))).filter(Boolean),
    })),
    messages: [...state.messages].reverse().map((m) => ({ ...m, createdAt: m.created_at })),
    tracks: [...files.values()].filter((f) => f.kind === 'audio').map(ref),
  };
}

const required = (value, label, min = 1) => {
  const clean = String(value || '').trim();
  if (clean.length < min) throw new Error(`${label}: escribe al menos ${min} caracteres.`);
  return clean;
};

/** Borra fotos que ya no usa nadie. */
async function cleanPhotos(state) {
  const used = new Set([state.settings.cover_id, ...state.memories.flatMap((m) => m.photos)]);
  const unused = (await allFiles()).filter((f) => f.kind === 'photo' && !used.has(f.id));
  await transaction(['files'], 'readwrite', (tx) => unused.forEach((f) => tx.objectStore('files').delete(f.id)));
}

/** Mismas rutas que usa la interfaz, resueltas en el dispositivo. */
export async function api(path, { method = 'GET', json, body } = {}) {
  const url = new URL(path, 'http://local');
  if (url.pathname === '/api/album') return album();
  if (url.pathname === '/api/unlock') return openGift(json.code);
  if (url.pathname === '/api/update') return openGift(json.code);
  if (url.pathname === '/api/restore') {
    if ((await readState())?.recipient) throw new Error('Esta acción es solo para quien creó el álbum.');
    return restore(await body.arrayBuffer(), false);
  }

  const state = (await readState()) || emptyState();
  const [, , resource, id] = url.pathname.split('/');
  navigator.storage?.persist?.().catch(() => {});

  // En el regalo, ella puede agregar recuerdos y cambiar los suyos; los demás quedan protegidos.
  if (state.recipient) {
    const own = state.memories.find((m) => m.id === Number(id))?.mine;
    if (resource === 'settings' || resource === 'tracks' || (resource === 'memories' && id && !own)) {
      throw new Error('Esta parte del regalo no se puede modificar.');
    }
  }

  if (resource === 'files') {
    const kind = url.searchParams.get('kind');
    const original = url.searchParams.get('name') || (kind === 'photo' ? 'foto' : 'canción');
    const ext = extension(body, original);
    if (!MIME[ext]?.startsWith(kind === 'photo' ? 'image/' : 'audio/')) throw new Error('Formato de archivo no admitido.');
    const file = { id: crypto.randomUUID(), mine: state.recipient, kind, ext, name: original.replace(/\.[a-z0-9]{2,4}$/i, ''), blob: new Blob([body], { type: MIME[ext] }) };
    await transaction(['files'], 'readwrite', (tx) => tx.objectStore('files').put(file));
    return ref(file);
  }
  if (resource === 'memories') {
    if (method === 'DELETE') {
      state.memories = state.memories.filter((m) => m.id !== Number(id));
    } else {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(json.date)) throw new Error('Selecciona una fecha válida.');
      const memory = {
        id: id ? Number(id) : state.nextId++,
        date: json.date,
        title: required(json.title, 'El título'),
        description: json.description.trim(),
        special: json.special.trim(),
        decoration: json.decoration,
        track_id: json.trackId,
        photos: json.photos,
        mine: state.recipient,
        uid: state.memories.find((m) => m.id === Number(id))?.uid || crypto.randomUUID(),
      };
      state.memories = [...state.memories.filter((m) => m.id !== memory.id), memory];
    }
  } else if (resource === 'messages') {
    if (method === 'POST') {
      state.messages.push({ id: state.nextId++, name: required(json.name, 'Tu nombre', 2), body: required(json.body, 'El mensaje', 3), approved: 1, created_at: new Date().toISOString() });
    } else if (method === 'DELETE') {
      state.messages = state.messages.filter((m) => m.id !== Number(id));
    }
  } else if (resource === 'settings') {
    const keys = { title: 'title', subtitle: 'subtitle', coverId: 'cover_id', welcomeTrackId: 'welcome_track_id' };
    for (const [field, key] of Object.entries(keys)) if (field in json) state.settings[key] = json[field] || '';
  } else if (resource === 'tracks') {
    if (state.settings.welcome_track_id === id) state.settings.welcome_track_id = '';
    for (const memory of state.memories) if (memory.track_id === id) memory.track_id = null;
    await transaction(['files'], 'readwrite', (tx) => tx.objectStore('files').delete(id));
  }
  await writeState(state);
  if (resource === 'memories' || resource === 'settings') await cleanPhotos(state);
  return { ok: true };
}

export async function backupZip() {
  const state = (await readState()) || emptyState();
  const files = await allFiles();
  const manifest = {
    format: 'album-enfermeria', version: 1,
    settings: state.settings, memories: state.memories, messages: state.messages,
    files: files.map(({ id, kind, ext, name }) => ({ id, kind, name, filename: `${id}.${ext}` })),
  };
  return makeZip([
    { name: 'album.json', blob: new Blob([JSON.stringify(manifest)]) },
    ...files.map((f) => ({ name: `archivos/${f.id}.${f.ext}`, blob: f.blob })),
  ]);
}

/** Ella: empaqueta solo lo que agregó, para enviárselo a quien creó el álbum. */
export async function shareZip() {
  const state = await readState();
  const memories = state.memories.filter((m) => m.mine);
  if (!memories.length && !state.messages.length) throw new Error('Todavía no has agregado recuerdos ni mensajes.');
  for (const memory of memories) memory.uid ||= crypto.randomUUID();
  await writeState(state);
  const used = new Set(memories.flatMap((m) => [...m.photos, m.track_id]));
  const files = (await allFiles()).filter((f) => used.has(f.id));
  const manifest = {
    format: 'album-enfermeria-aportes', memories, messages: state.messages,
    files: files.map(({ id, kind, ext, name }) => ({ id, kind, name, filename: `${id}.${ext}` })),
  };
  return makeZip([
    { name: 'album.json', blob: new Blob([JSON.stringify(manifest)]) },
    ...files.map((f) => ({ name: `archivos/${f.id}.${f.ext}`, blob: f.blob })),
  ]);
}

/** Quien creó el álbum: suma lo que ella envió, sin borrar nada. */
export async function mergeShared(blob) {
  const zip = readZip(await blob.arrayBuffer());
  const manifest = zip.has('album.json') && JSON.parse(new TextDecoder().decode(zip.get('album.json')));
  if (manifest?.format !== 'album-enfermeria-aportes') throw new Error('Ese no es el archivo que ella envía.');
  const state = (await readState()) || emptyState();
  if (state.recipient) throw new Error('Esta acción es solo para quien creó el álbum.');
  const files = manifest.files.map((f) => {
    const data = zip.get(`archivos/${f.filename}`);
    if (!data) throw new Error('Al archivo le faltan fotografías.');
    const ext = f.filename.split('.').pop();
    return { id: f.id, kind: f.kind, name: f.name, ext, blob: new Blob([data], { type: MIME[ext] }) };
  });
  let added = 0;
  for (const memory of manifest.memories) {
    const index = state.memories.findIndex((m) => m.uid === memory.uid);
    if (index >= 0) state.memories[index] = { ...memory, id: state.memories[index].id, mine: false };
    else { state.memories.push({ ...memory, id: state.nextId++, mine: false }); added++; }
  }
  for (const message of manifest.messages) {
    if (!state.messages.some((m) => m.name === message.name && m.body === message.body && m.created_at === message.created_at)) {
      state.messages.push({ ...message, id: state.nextId++ });
    }
  }
  await transaction(['files', 'state'], 'readwrite', (tx) => {
    files.forEach((f) => tx.objectStore('files').put(f));
    tx.objectStore('state').put(state, 'album');
  });
  await cleanPhotos(state);
  return added;
}

export async function photosZip() {
  const { memories } = await album();
  let n = 0;
  const entries = [];
  for (const memory of memories) {
    for (const photo of memory.photos) {
      const blob = await (await fetch(photo.url)).blob();
      entries.push({ name: `${memory.date}/${String(++n).padStart(3, '0')} - ${memory.title.replace(/[\\/:*?"<>|]/g, '')}.${extension(blob, '') || 'jpg'}`, blob });
    }
  }
  return makeZip(entries);
}

/** Reemplaza el contenido por el de una copia. Se valida todo antes de borrar nada. */
async function restore(buffer, recipient) {
  const zip = readZip(buffer);
  let manifest;
  try {
    manifest = JSON.parse(new TextDecoder().decode(zip.get('album.json')));
  } catch {
    throw new Error('El archivo no es una copia válida.');
  }
  if (manifest.format !== 'album-enfermeria') throw new Error('El archivo no es de este álbum.');
  const files = manifest.files.map((f) => {
    const data = zip.get(`archivos/${f.filename}`);
    if (!data) throw new Error('A la copia le faltan archivos.');
    const ext = f.filename.split('.').pop();
    return { id: f.id, kind: f.kind, name: f.name, ext, blob: new Blob([data], { type: MIME[ext] }) };
  });
  const messages = [...manifest.messages];
  let nextId = Math.max(0, ...[...manifest.memories, ...messages].map((item) => item.id)) + 1;
  // Al actualizar un regalo se conservan los mensajes escritos en este teléfono.
  const previous = recipient ? await readState() : null;
  const same = (a, b) => a.name === b.name && a.body === b.body && a.created_at === b.created_at;
  for (const message of previous?.messages || []) {
    if (!messages.some((other) => same(other, message))) messages.push({ ...message, id: nextId++ });
  }
  messages.sort((a, b) => a.created_at.localeCompare(b.created_at));
  // También se conservan sus propios recuerdos, con sus fotos y canciones.
  const sent = new Set((previous?.memories || []).filter((m) => m.mine && m.uid).map((m) => m.uid));
  const memories = manifest.memories.filter((m) => !sent.has(m.uid)); // evita duplicar los que ella envió
  for (const memory of previous?.memories || []) {
    if (memory.mine) memories.push({ ...memory, id: nextId++ });
  }
  if (previous) files.push(...(await allFiles()).filter((f) => f.mine));
  const state = { recipient, settings: manifest.settings, memories, messages, nextId };
  await transaction(['files', 'state'], 'readwrite', (tx) => {
    const store = tx.objectStore('files');
    store.clear();
    files.forEach((f) => store.put(f));
    tx.objectStore('state').put(state, 'album');
  });
  urls.clear();
  return { ok: true };
}

// ---- Regalo cifrado: "ALB1" + sal + vector + datos (AES-GCM) ----
async function keyFrom(word, salt) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(word.trim().toLowerCase()), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600_000 }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function makeGift(word) {
  if (word.trim().length < 8) throw new Error('La palabra secreta debe tener al menos 8 caracteres.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await (await backupZip()).arrayBuffer();
  const secret = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(word, salt), data);
  return new Blob(['ALB1', salt, iv, secret]);
}

async function openGift(word) {
  const response = await fetch(GIFT_URL, { cache: 'no-store' }).catch(() => null);
  if (!response?.ok) throw new Error('No se pudo descargar el regalo. Revisa tu internet.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  let data;
  try {
    data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(20, 32) }, await keyFrom(word, bytes.slice(4, 20)), bytes.slice(32));
  } catch {
    throw new Error('Esa no es la palabra secreta 💙');
  }
  await restore(data, true);
  navigator.storage?.persist?.().catch(() => {});
  return { ok: true };
}
