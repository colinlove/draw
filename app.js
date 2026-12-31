'use strict';

const STORE_KEY = 'draw-state';
const SIZES = [2, 4, 8, 16, 32];
// 'ink' follows the background (white on black, black on white) so it never disappears.
const COLOURS = ['ink', '#ef4444', '#f97316', '#facc15', '#22c55e', '#06b6d4', '#3b82f6', '#a855f7'];
const COLOUR_NAMES = ['Black or white', 'Red', 'Orange', 'Yellow', 'Green', 'Cyan', 'Blue', 'Purple'];
const HISTORY_LIMIT = 100;

const $ = (id) => document.getElementById(id);
const pad = $('pad');
const ctx = pad.getContext('2d');
const menu = $('menu');

// A scene is never mutated; each change makes a new one, so undo covers wipes too.
let scene = { board: [], strokes: [] };
let past = [];
let future = [];
let size = SIZES[1];
let colour = 'ink';
let theme = 'dark';
let active = null; // the stroke being drawn: { id, stroke }

const paint = (c) => (c === 'ink' ? (theme === 'dark' ? '#ffffff' : '#000000') : c);

/* ---------- Rendering. Points are stored relative to the screen centre. ---------- */

function drawStroke(stroke, from = 0) {
  const { points, size: width, colour: c } = stroke;
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight / 2;
  ctx.strokeStyle = ctx.fillStyle = paint(c);
  ctx.lineWidth = width;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  if (points.length === 1) {
    ctx.arc(points[0][0] + cx, points[0][1] + cy, width / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.moveTo(points[from][0] + cx, points[from][1] + cy);
  for (let i = from + 1; i < points.length; i++) ctx.lineTo(points[i][0] + cx, points[i][1] + cy);
  ctx.stroke();
}

function render() {
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  scene.board.forEach((s) => drawStroke(s));
  scene.strokes.forEach((s) => drawStroke(s));
  if (active) drawStroke(active.stroke);
}

function resize() {
  const ratio = window.devicePixelRatio || 1;
  pad.width = Math.round(window.innerWidth * ratio);
  pad.height = Math.round(window.innerHeight * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  render();
}

/* ---------- History and storage ---------- */

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ scene, size, colour, theme }));
  } catch (error) {
    console.warn('Could not save the sketch', error);
  }
}

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(STORE_KEY));
    if (!data) return;
    if (Array.isArray(data.scene?.board) && Array.isArray(data.scene?.strokes)) scene = data.scene;
    if (SIZES.includes(data.size)) size = data.size;
    if (typeof data.colour === 'string') colour = data.colour;
    if (data.theme === 'light') theme = 'light';
  } catch (error) {
    console.warn('Could not load the saved sketch', error);
  }
}

function commit(next) {
  past.push(scene);
  if (past.length > HISTORY_LIMIT) past.shift();
  future = [];
  scene = next;
  update();
}

function undo() {
  if (active || !past.length) return;
  future.push(scene);
  scene = past.pop();
  update();
}

function redo() {
  if (active || !future.length) return;
  past.push(scene);
  scene = future.pop();
  update();
}

function update() {
  render();
  syncControls();
  save();
}

/* ---------- Drawing ---------- */

function point(event) {
  const round = (n) => Math.round(n * 10) / 10;
  return [round(event.clientX - window.innerWidth / 2), round(event.clientY - window.innerHeight / 2)];
}

pad.addEventListener('pointerdown', (event) => {
  // A tap outside the open menu only closes it, so it does not leave a stray dot.
  if (!menu.hidden) return showMenu(false);
  if (active || event.button !== 0) return;
  try { pad.setPointerCapture(event.pointerId); } catch { /* pointer already gone */ }
  active = { id: event.pointerId, stroke: { size, colour, points: [point(event)] } };
  drawStroke(active.stroke);
});

pad.addEventListener('pointermove', (event) => {
  if (!active || event.pointerId !== active.id) return;
  const { points } = active.stroke;
  const from = points.length - 1;
  const events = event.getCoalescedEvents?.() ?? [];
  (events.length ? events : [event]).forEach((e) => points.push(point(e)));
  drawStroke(active.stroke, from);
});

function finish(event) {
  if (!active || event.pointerId !== active.id) return;
  const { stroke } = active;
  active = null;
  commit({ board: scene.board, strokes: [...scene.strokes, stroke] });
}
pad.addEventListener('pointerup', finish);
pad.addEventListener('pointercancel', finish);

/* ---------- Menu ---------- */

function showMenu(open) {
  menu.hidden = !open;
  $('pen').setAttribute('aria-expanded', String(open));
}

function syncControls() {
  document.body.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#000000' : '#ffffff';
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
  $('keep').disabled = !scene.strokes.length;
  $('clear').disabled = !scene.strokes.length;
  $('wipe').disabled = !scene.strokes.length && !scene.board.length;
  $('pen-colour').style.background = paint(colour);
  document.querySelectorAll('[data-size]').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.size) === size));
  document.querySelectorAll('[data-colour]').forEach((b) => {
    b.setAttribute('aria-pressed', b.dataset.colour === colour);
    b.style.background = paint(b.dataset.colour);
  });
  document.querySelectorAll('[data-bg]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.bg === theme));
}

function choose(change) {
  change();
  syncControls();
  save();
}

SIZES.forEach((value, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.size = value;
  button.setAttribute('aria-label', `Pen size ${i + 1}`);
  const dot = document.createElement('span');
  dot.style.width = dot.style.height = `${Math.min(value, 28)}px`;
  button.append(dot);
  button.addEventListener('click', () => choose(() => { size = value; }));
  $('sizes').append(button);
});

COLOURS.forEach((value, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.colour = value;
  button.setAttribute('aria-label', COLOUR_NAMES[i]);
  button.addEventListener('click', () => choose(() => { colour = value; }));
  $('colours').append(button);
});

/* ---------- Colour wheel: angle is hue, distance from the centre is saturation ---------- */

const wheel = $('wheel');
const WHEEL = 320;

function hsvToHex(hue, saturation) {
  const channel = (n) => {
    const k = (n + hue / 60) % 6;
    const value = 1 - saturation * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

function paintWheel() {
  wheel.width = wheel.height = WHEEL;
  const wctx = wheel.getContext('2d');
  const image = wctx.createImageData(WHEEL, WHEEL);
  const r = WHEEL / 2;
  for (let y = 0; y < WHEEL; y++) {
    for (let x = 0; x < WHEEL; x++) {
      const distance = Math.hypot(x - r, y - r);
      if (distance > r) continue;
      const hue = (Math.atan2(y - r, x - r) * 180 / Math.PI + 360) % 360;
      const hex = hsvToHex(hue, distance / r);
      const i = (y * WHEEL + x) * 4;
      image.data[i] = parseInt(hex.slice(1, 3), 16);
      image.data[i + 1] = parseInt(hex.slice(3, 5), 16);
      image.data[i + 2] = parseInt(hex.slice(5, 7), 16);
      image.data[i + 3] = 255;
    }
  }
  wctx.putImageData(image, 0, 0);
}

function pickFromWheel(event) {
  const box = wheel.getBoundingClientRect();
  const x = event.clientX - box.left - box.width / 2;
  const y = event.clientY - box.top - box.height / 2;
  const hue = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  choose(() => { colour = hsvToHex(hue, Math.min(1, Math.hypot(x, y) / (box.width / 2))); });
}

wheel.addEventListener('pointerdown', (event) => {
  try { wheel.setPointerCapture(event.pointerId); } catch { /* pointer already gone */ }
  pickFromWheel(event);
});
wheel.addEventListener('pointermove', (event) => {
  if (event.buttons) pickFromWheel(event);
});

/* ---------- Buttons ---------- */

$('pen').addEventListener('click', () => showMenu(menu.hidden));
$('undo').addEventListener('click', undo);
$('redo').addEventListener('click', redo);
document.querySelectorAll('[data-bg]').forEach((b) => b.addEventListener('click', () => {
  choose(() => { theme = b.dataset.bg; });
  render();
}));

const act = (next) => { commit(next); showMenu(false); };
$('keep').addEventListener('click', () => act({ board: [...scene.board, ...scene.strokes], strokes: [] }));
$('clear').addEventListener('click', () => act({ board: scene.board, strokes: [] }));
$('wipe').addEventListener('click', () => act({ board: [], strokes: [] }));

/* ---------- QR code linking to this app ---------- */

const qr = $('qr');

function showQR() {
  // A file:// address is no use to another device, so fall back to the published one.
  const url = location.protocol === 'file:' ? 'https://colinlove.github.io/draw/' : location.href.split(/[?#]/)[0];
  const code = qrcode(0, 'M');
  code.addData(url);
  code.make();
  $('qr-code').innerHTML = code.createSvgTag({ scalable: true, margin: 0 });
  $('qr-url').textContent = url;
  showMenu(false);
  qr.showModal();
}

$('share').addEventListener('click', showQR);
// A tap on the dimmed area around the card closes it.
qr.addEventListener('click', (event) => { if (event.target === qr) qr.close(); });

window.addEventListener('keydown', (event) => {
  if (qr.open) return;
  if (event.key === 'Escape') return showMenu(false);
  if (!(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  if (key === 'z' && !event.shiftKey) { event.preventDefault(); undo(); }
  else if (key === 'y' || (key === 'z' && event.shiftKey)) { event.preventDefault(); redo(); }
});

window.addEventListener('resize', resize);

load();
paintWheel();
syncControls();
resize();
