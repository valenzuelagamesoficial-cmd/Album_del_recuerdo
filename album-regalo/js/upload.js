import { api } from './core.js';

const MAX_SIDE = 2200;

/** Reduce la foto antes de subirla. De paso elimina los metadatos (incluida la ubicación GPS). */
export async function preparePhoto(file) {
  if (file.type === 'image/gif') return file;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`No se pudo abrir «${file.name}». Usa JPG, PNG, WEBP o GIF.`);
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
  if (!blob) throw new Error(`No se pudo procesar «${file.name}».`);
  return blob;
}

export const upload = (blob, kind, name) => {
  const limit = kind === 'audio' ? 25 : 12;
  if (blob.size > limit * 1024 * 1024) return Promise.reject(new Error(`«${name}» supera el máximo de ${limit} MB.`));
  return api(`/api/files?kind=${kind}&name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
};
