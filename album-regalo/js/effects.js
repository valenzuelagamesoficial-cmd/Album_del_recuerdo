import { $, el } from './core.js';

const root = document.documentElement;
const systemCalm = matchMedia('(prefers-reduced-motion: reduce)');
const readPreference = () => { try { return localStorage.getItem('calm'); } catch { return null; } };
export const isCalm = () => root.classList.contains('calm');

const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add('visible');
    observer.unobserve(entry.target);
  }
}, { threshold: 0.08 });
export function reveal(node) {
  node.classList.add('reveal');
  observer.observe(node);
  return node;
}

export function burstHearts(x = innerWidth / 2, y = innerHeight * 0.7) {
  if (isCalm()) return;
  for (let i = 0; i < 10; i++) {
    const heart = el('span', { className: 'floating-heart', textContent: i % 3 ? '♥' : '✦' });
    heart.style.left = `${x + (Math.random() - 0.5) * 90}px`;
    heart.style.top = `${y + (Math.random() - 0.5) * 30}px`;
    heart.style.setProperty('--dx', `${(Math.random() - 0.5) * 120}px`);
    document.body.append(heart);
    setTimeout(() => heart.remove(), 1400);
  }
}

const canvas = $('#particles');
const ctx = canvas.getContext('2d');
const SHAPES = ['♥', '✚', '✦', '❀', '•'];
const COLORS = ['#f29bbb', '#62aee6', '#7fd1b5', '#f6c95d', '#b7a6f0'];
let particles = [];
let frame = 0;
let last = 0;

function resize() {
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  const count = Math.min(36, Math.round(innerWidth / 36));
  particles = Array.from({ length: count }, (_, i) => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    size: 10 + Math.random() * 12,
    speed: 6 + Math.random() * 14,
    phase: Math.random() * 6,
    shape: SHAPES[i % SHAPES.length],
    color: COLORS[i % COLORS.length],
  }));
}

function draw(time) {
  frame = requestAnimationFrame(draw);
  if (time - last < 33) return; // ~30 fps: suficiente y ahorra batería
  const delta = Math.min((time - last) / 1000, 0.1);
  last = time;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const p of particles) {
    p.y -= p.speed * delta;
    if (p.y < -20) { p.y = canvas.height + 20; p.x = Math.random() * canvas.width; }
    ctx.globalAlpha = 0.2 + 0.2 * Math.abs(Math.sin(time / 1400 + p.phase));
    ctx.fillStyle = p.color;
    ctx.font = `${p.size}px sans-serif`;
    ctx.fillText(p.shape, p.x + Math.sin(time / 2500 + p.phase) * 18, p.y);
  }
}

function setCalm(calm) {
  root.classList.toggle('calm', calm);
  $('#motion-btn').setAttribute('aria-pressed', String(calm));
  cancelAnimationFrame(frame);
  if (!calm) frame = requestAnimationFrame(draw);
}

export function initEffects() {
  resize();
  addEventListener('resize', resize);
  const saved = readPreference();
  setCalm(saved === null ? systemCalm.matches : saved === '1');
  systemCalm.addEventListener('change', () => setCalm(systemCalm.matches));
  $('#motion-btn').addEventListener('click', () => {
    const calm = !isCalm();
    try { localStorage.setItem('calm', calm ? '1' : '0'); } catch { /* sin almacenamiento */ }
    setCalm(calm);
  });
}
