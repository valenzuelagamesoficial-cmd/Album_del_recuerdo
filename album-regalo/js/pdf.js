// Genera un PDF real en el navegador: cada página A4 se dibuja en un lienzo y se guarda como imagen.
// Así acentos, emojis y decoraciones salen igual que en pantalla, sin librerías externas.
import { state, formatDate, loading, saveBlob } from './core.js';

const W = 1240;
const H = 1754; // A4 a 150 ppp
const M = 100;
const SERIF = 'Georgia, "Palatino Linotype", serif';
const SANS = '"Segoe UI", Roboto, system-ui, sans-serif';

const loadImage = (url) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('No se pudo leer una fotografía para el PDF.'));
  img.src = url;
});

function wrap(ctx, text, width) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= width) { line = candidate; continue; }
      if (line) lines.push(line);
      line = '';
      // Palabras más largas que la línea: se parten por caracteres.
      for (const char of word) {
        if (ctx.measureText(line + char).width > width) { lines.push(line); line = ''; }
        line += char;
      }
    }
    lines.push(line);
  }
  return lines;
}

class Book {
  constructor() {
    this.pages = [];
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');
    this.open = false;
  }

  async newPage() {
    await this.flush();
    const { ctx } = this;
    const gradient = ctx.createLinearGradient(0, 0, W, H);
    gradient.addColorStop(0, '#eaf6ff');
    gradient.addColorStop(0.5, '#ffffff');
    gradient.addColorStop(1, '#e9fbf4');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#9fd0f2';
    ctx.lineWidth = 4;
    ctx.strokeRect(40, 40, W - 80, H - 80);
    ctx.textAlign = 'center';
    ctx.font = `38px ${SANS}`;
    for (const [icon, x, y] of [['✚', 80, 95], ['♥', W - 80, 95], ['❀', 80, H - 65], ['✚', W - 80, H - 65]]) {
      ctx.fillStyle = icon === '♥' || icon === '❀' ? '#ee9ab9' : '#72b7e8';
      ctx.fillText(icon, x, y);
    }
    ctx.strokeStyle = '#7fcfb4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    const base = H - 75;
    [[M + 60, base], [520, base], [545, base - 12], [570, base], [600, base + 10], [620, base - 38], [645, base + 25], [665, base], [W - M - 60, base]]
      .forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    this.y = 140;
    this.open = true;
  }

  async flush() {
    if (!this.open) return;
    const blob = await new Promise((resolve) => this.canvas.toBlob(resolve, 'image/jpeg', 0.85));
    this.pages.push(new Uint8Array(await blob.arrayBuffer()));
    this.open = false;
  }

  async ensure(height) {
    if (this.y + height > H - 130) await this.newPage();
  }

  async write(text, { size = 30, font = SANS, color = '#1d3148', style = '', align = 'left', gap = 18 } = {}) {
    if (!text) return;
    const { ctx } = this;
    const setFont = () => { ctx.font = `${style} ${size}px ${font}`; ctx.fillStyle = color; ctx.textAlign = align; };
    setFont();
    const lineHeight = size * 1.45;
    for (const line of wrap(ctx, text, W - M * 2)) {
      await this.ensure(lineHeight);
      setFont();
      this.y += lineHeight;
      ctx.fillText(line, align === 'center' ? W / 2 : M, this.y - size * 0.3);
    }
    this.y += gap;
  }

  image(img, x, y, boxW, boxH) {
    const scale = Math.min(boxW / img.width, boxH / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    const left = x + (boxW - w) / 2;
    const top = y + (boxH - h) / 2;
    const { ctx } = this;
    ctx.save();
    ctx.shadowColor = 'rgba(20,70,120,.25)';
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#fff';
    ctx.fillRect(left - 10, top - 10, w + 20, h + 20);
    ctx.restore();
    ctx.drawImage(img, left, top, w, h);
  }

  /** Ensambla el archivo PDF: catálogo, páginas e imágenes JPEG. */
  async build() {
    await this.flush();
    const encoder = new TextEncoder();
    const parts = [];
    const offsets = [];
    let length = 0;
    const push = (data) => {
      const bytes = typeof data === 'string' ? encoder.encode(data) : data;
      parts.push(bytes);
      length += bytes.length;
    };
    const object = (id, dictionary, stream) => {
      offsets[id] = length;
      push(`${id} 0 obj\n${dictionary}\n`);
      if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); }
      push('endobj\n');
    };
    push('%PDF-1.4\n');
    push(new Uint8Array([37, 226, 227, 207, 211, 10]));
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    object(2, `<< /Type /Pages /Count ${this.pages.length} /Kids [${this.pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
    this.pages.forEach((jpeg, i) => {
      const id = 3 + i * 3;
      const content = 'q 595.28 0 0 841.89 0 0 cm /P Do Q';
      object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /P ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
      object(id + 1, `<< /Length ${content.length} >>`, content);
      object(id + 2, `<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
    });
    const xref = length;
    const total = 3 + this.pages.length * 3;
    push(`xref\n0 ${total}\n0000000000 65535 f \n`);
    for (let id = 1; id < total; id++) push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
    push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }
}

export async function downloadPdf() {
  const { title, subtitle, cover, memories, messages } = state.album;
  const book = new Book();

  await book.newPage();
  book.y = 190;
  await book.write('🩺', { size: 100, align: 'center' });
  await book.write(title, { size: 70, font: SERIF, color: '#113f6e', style: 'bold', align: 'center', gap: 30 });
  await book.write(subtitle, { size: 34, font: SERIF, color: '#56708a', style: 'italic', align: 'center', gap: 50 });
  const coverPhoto = cover || memories.find((m) => m.photos.length)?.photos[0];
  if (coverPhoto) {
    const room = Math.min(760, H - 170 - book.y);
    if (room > 200) book.image(await loadImage(coverPhoto.url), M, book.y, W - M * 2, room);
  }

  for (const [n, memory] of memories.entries()) {
    loading(`Creando PDF… recuerdo ${n + 1} de ${memories.length}`);
    await book.newPage();
    await book.write(formatDate(memory.date), { size: 28, color: '#2b8f72', style: 'bold' });
    await book.write(memory.title, { size: 54, font: SERIF, color: '#113f6e', style: 'bold' });
    await book.write(memory.description, { size: 30 });
    await book.write(memory.special && `♥ ${memory.special}`, { size: 32, font: SERIF, color: '#b33663', style: 'italic', gap: 30 });
    for (let i = 0; i < memory.photos.length; i += 2) {
      const pair = await Promise.all(memory.photos.slice(i, i + 2).map((p) => loadImage(p.url)));
      const height = pair.length === 1 ? 700 : 470;
      await book.ensure(height + 40);
      const boxW = pair.length === 1 ? W - M * 2 : (W - M * 2 - 40) / 2;
      pair.forEach((img, j) => book.image(img, M + j * (boxW + 40), book.y + 10, boxW, height));
      book.y += height + 50;
    }
  }

  const approved = messages.filter((m) => m.approved);
  if (approved.length) {
    loading('Creando PDF… mensajes');
    await book.newPage();
    await book.write('Palabras que quedan en el corazón 💙', { size: 46, font: SERIF, color: '#113f6e', style: 'bold', align: 'center', gap: 40 });
    for (const message of [...approved].reverse()) {
      await book.ensure(170);
      await book.write(`«${message.body}»`, { size: 30, font: SERIF, style: 'italic', gap: 4 });
      await book.write(`${message.name} · ${formatDate(message.createdAt)}`, { size: 25, color: '#56708a', gap: 34 });
    }
  }
  saveBlob(await book.build(), 'album-de-recuerdos.pdf');
}
