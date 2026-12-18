'use strict';
const $ = (id) => document.getElementById(id),
  all = (q) => Array.from(document.querySelectorAll(q));
const clamp = (x, a, b) => Math.max(a, Math.min(x, b)),
  int = (v, min, max, def = min) => (Number.isFinite(+v) ? clamp(Math.round(+v), min, max) : def);
const icon = (k) =>
  '<svg class="svg" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  (glyphs[k] || glyphs.Scan) +
  '</svg>';
function node(type, cls, txt) {
  let x = document.createElement(type);
  if (cls) x.className = cls;
  if (txt !== undefined) x.textContent = txt;
  return x;
}
function cv(w = 1, h = 1) {
  const c = node('canvas');
  c.width = w;
  c.height = h;
  return c;
}
function context(c, options) {
  return c.getContext('2d', options);
}
const source = cv(),
  ctx = context(source, { willReadFrequently: true }),
  paper = $('screen'),
  g = context(paper);
const hex = (a) =>
    '#' +
    a
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase(),
  rgb = (s) => [1, 3, 5].map((n) => parseInt(s.slice(n, n + 2), 16));
const nfmt = (n) => n.toLocaleString('en-IN'),
  sz = (w, h) => w + ' × ' + h,
  waitFrame = () => new Promise((resolve) => setTimeout(resolve, 25));
let W = 1,
  H = 1,
  filename = '',
  layers = [],
  id = null,
  nextId = 1,
  dirty = false,
  historyBack = [],
  historyForward = [],
  busy = false,
  toastTimer;
let view = 'original',
  tool = 'box',
  mat = 0,
  activeDrag = null,
  polygon = [],
  space = false,
  brSize = 26,
  brHard = 80,
  wandTol = 24,
  wandMode = 'remove',
  mouse = null,
  frame = 0,
  renderTimer,
  splitTimer;
let zoom = 1,
  ox = 0,
  oy = 0,
  sw = 0,
  sh = 0,
  dpr = 1,
  format = 'png',
  autoResult = [],
  splitConfig = { tol: 22, gap: 10, area: 70 },
  tempEdit = null;
let appendShade = false,
  brStrength = 100;
let cache = { id: null },
  thumbCache = new WeakMap(),
  stackCanvas = null,
  hovered = null;
const mattes = ['', '#ffffff', '#171c27', '#727b8b', '#ff589b'],
  matLabels = ['Transparency', 'White', 'Black', 'Grey', 'Pink'];
const current = () => layers.find((l) => l.id === id),
  fullRect = () => ({ x: 0, y: 0, w: W, h: H }),
  pixel = (x, y) =>
    Array.from(
      ctx.getImageData(int(Math.floor(x), 0, W - 1), int(Math.floor(y), 0, H - 1), 1, 1).data
    ).slice(0, 3);
function notify(s) {
  clearTimeout(toastTimer);
  let e = $('notice');
  e.hidden = false;
  e.textContent = s;
  toastTimer = setTimeout(() => (e.hidden = true), 3700);
}
function fail(s) {
  throw new Error(s);
}
function requireSize(w, h) {
  if (w < 1 || h < 1 || w > 12000 || h > 12000 || w * h > 32000000)
    fail('Choose an image up to 32 MP and 12,000 pixels per side.');
}
function swatchButton(label, idx) {
  let b = node('button', 'dot' + (idx === mat ? ' chosen' : '') + (idx ? '' : ' check'));
  b.title = label;
  b.setAttribute('aria-label', label);
  if (idx) b.style.background = mattes[idx];
  b.onclick = () => {
    mat = idx;
    updateMats();
    redraw();
  };
  return b;
}
function updateMats() {
  for (let p of ['swatches', 'mats']) {
    let c = $(p);
    c.textContent = '';
    if (p === 'mats' && (view === 'original' || view === 'mask' || (view === 'all' && !scene.clear)))
      continue;
    matLabels.forEach((n, i) => c.append(swatchButton(n, i)));
  }
  $('previewMat').style.background = mat ? mattes[mat] : '';
}
async function copyHex(v) {
  try {
    await navigator.clipboard.writeText(v);
    notify('Copied ' + v);
  } catch (e) {
    window.prompt('Copy the HEX colour', v);
  }
}
function status(s) {
  $('busyLabel').textContent = s;
}
async function work(s, fn) {
  if (busy) return;
  busy = true;
  $('busy').hidden = false;
  status(s);
  await waitFrame();
  try {
    await fn();
  } catch (e) {
    console.error(e);
    notify(e.message || 'Could not complete this action. Try a smaller selection.');
  } finally {
    busy = false;
    $('busy').hidden = true;
  }
}
function snapshot() {
  return { layers: layers.slice(), id, scene };
}
function historyUI() {
  $('undo').disabled = !historyBack.length;
  $('redo').disabled = !historyForward.length;
}
function record(state = snapshot()) {
  historyBack.push(state);
  if (historyBack.length > 50) historyBack.shift();
  historyForward = [];
  dirty = true;
  historyUI();
  queueDraft();
}
function travel(back) {
  let from = back ? historyBack : historyForward,
    to = back ? historyForward : historyBack;
  if (!from.length) return;
  cancelGesture();
  to.push(snapshot());
  let prev = scene;
  ({ layers, id, scene } = from.pop());
  dirty = true;
  tempEdit = null;
  historyUI();
  refresh();
  if ((scene !== prev && view === 'all') || view === 'cutout' || view === 'mask') fitView();
  queueDraft();
}
function makeLayer(r, params = {}) {
  const number = nextId++;
  return Object.assign(
    {
      id: number,
      name: 'Layer ' + number,
      visible: true,
      kind: 'box',
      pts: [],
      mode: 'none',
      color: params.type && params.type !== 'cut' ? [255, 255, 255] : border(r).color,
      tol: 18,
      soft: 22,
      clean: true,
      shift: 0,
      feather: 0,
      guides: [],
      ops: [],
      region: null,
    },
    r,
    params
  );
}
function addLayer(r, params = {}) {
  if (layers.length >= 100) return notify('This project already has 100 layers.');
  record();
  $('findLayer').value = '';
  const l = makeLayer(r, params);
  layers.push(l);
  id = l.id;
  if (view !== 'original') {
    view = 'original';
    fitView();
  }
  tab = 'extract';
  refresh();
  $('stack').scrollTop = 0;
}
function edit(params, part = false) {
  if (!current()) return;
  if (current().locked && !('locked' in params)) {
    notify('Unlock this layer first.');
    inspector();
    return;
  }
  if (['x', 'y', 'w', 'h'].some((k) => k in params)) params = reshape(current(), params);
  if ('tx' in params) params.tx = int(params.tx, -50000, 50000);
  if ('ty' in params) params.ty = int(params.ty, -50000, 50000);
  if (!part) record();
  let preserve = Object.keys(params).every((k) =>
    [
      'name',
      'visible',
      'locked',
      'opacity',
      'blend',
      'scale',
      'rot',
      'drop',
      'dropX',
      'dropY',
      'dropColour',
      'dropBlur',
      'dropAlpha',
      'mirrorX',
      'mirrorY',
      'tx',
      'ty',
    ].includes(k)
  );
  layers = layers.map((l) => {
    if (l.id !== id) return l;
    let updated = Object.assign({}, l, params);
    if (preserve) carryRaster(l, updated);
    return updated;
  });
  if (part) {
    dirty = true;
    queueRefresh();
  } else refresh();
}
function choose(n) {
  cancelGesture();
  id = n;
  if (!isCut(current()) && view !== 'all' && !editingPhoto()) {
    view = 'all';
    tool = 'move';
    fitView();
  }
  if (view === 'all') tab = 'place';
  else if (tab === 'place' && isCut(current())) tab = 'extract';
  if (tool === 'guide') smartMode = 'keep';

  if (view === 'cutout' || view === 'mask') fitView();
  refresh();
}
function layerAction(kind) {
  const l = current(),
    i = layers.indexOf(l);
  if (i < 0) return;
  if (l.locked && kind !== 'dup') return notify('Unlock the layer first.');
  if (kind === 'dup' && layers.length >= 100) return notify('Limit of 100 layers reached.');
  if ((kind === 'up' && i === layers.length - 1) || (kind === 'down' && i === 0)) return;
  record();
  if (kind === 'del') {
    layers.splice(i, 1);
    id = layers.length ? layers[Math.min(i, layers.length - 1)].id : null;
  }
  if (kind === 'dup') {
    let k = Object.assign({}, l, { locked: false, name: (l.name + ' copy').slice(0, 80), id: nextId++ });
    layers.splice(i + 1, 0, k);
    id = k.id;
    $('findLayer').value = '';
  }
  if (kind === 'up' || kind === 'down') {
    layers.splice(i, 1);
    layers.splice(i + (kind === 'up' ? 1 : -1), 0, l);
  }
  refresh();
}
function fresh(
  name,
  arr = [],
  selected = null,
  board = null,
  assets = new Map(),
  workspace = 'original'
) {
  resetSession();
  maskOverlay = false;
  format = 'png';
  pickInk = false;
  compare = false;
  media = assets;
  scene = board || freshBoard(source.width, source.height);
  renderPool.clear();
  tab = 'extract';
  hideHandles = false;
  W = source.width;
  H = source.height;
  filename = name;
  layers = arr;
  id = selected;
  guidedCache = null;
  nextId = 1 + Math.max(0, ...arr.map((l) => l.id));
  cancelGesture();
  view = workspace;
  tool = view === 'all' ? 'move' : view === 'original' ? 'box' : 'pan';
  if (view === 'all') tab = 'place';
  mat = 0;
  historyBack = [];
  historyForward = [];
  dirty = false;
  smartMode = 'keep';
  cache = {};
  thumbCache = new WeakMap();
  tempEdit = null;
  $('docName').textContent = name;
  $('docName').title = name;
  $('docInfo').textContent = sz(W, H) + ' px';
  $('miniSource').src = thumb(source, 88);
  palette();
  historyUI();
  resize(true);
  refresh();
}
function thumb(image, n = 82) {
  let sc = Math.min(1, n / Math.max(image.width, image.height)),
    t = cv(Math.max(1, Math.round(image.width * sc)), Math.max(1, Math.round(image.height * sc)));
  context(t).drawImage(image, 0, 0, t.width, t.height);
  return t.toDataURL();
}
function palette() {
  let c = cv(180, 180),
    cc = context(c);
  cc.drawImage(source, 0, 0, 180, 180);
  let d = cc.getImageData(0, 0, 180, 180).data,
    bins = {};
  for (let p = 0; p < d.length; p += 4)
    if (d[p + 3] > 120) {
      let k = (d[p] >> 4) * 256 + (d[p + 1] >> 4) * 16 + (d[p + 2] >> 4);
      let a = bins[k] || (bins[k] = [0, 0, 0, 0]);
      for (let j = 0; j < 3; j++) a[j] += d[p + j];
      a[3]++;
    }
  let res = [];
  $('colors').textContent = '';
  for (let a of Object.values(bins).sort((u, v) => v[3] - u[3])) {
    let color = a.slice(0, 3).map((n) => Math.round(n / a[3]));
    if (res.some((v) => Math.hypot(...v.map((n, i) => color[i] - n)) < 46)) continue;
    res.push(color);
    let b = node('button');
    b.title = hex(color);
    b.setAttribute('aria-label', 'Copy ' + b.title);
    b.style.background = b.title;
    b.onclick = () => copyHex(b.title);
    $('colors').append(b);
    if (res.length >= 6) break;
  }
}
function border(r, read = ctx) {
  const { x, y, w, h } = r;
  let bins = {},
    alpha = 0,
    total = 0,
    best = [0, 0, 0, 0];
  function scan(x1, y1, ww, hh) {
    let a = read.getImageData(x1, y1, ww, hh).data;
    for (let i = 0; i < a.length; i += 4) {
      total++;
      if (a[i + 3] < 24) {
        alpha++;
        continue;
      }
      let k = (a[i] >> 3) * 1024 + (a[i + 1] >> 3) * 32 + (a[i + 2] >> 3),
        b = bins[k] || (bins[k] = [0, 0, 0, 0]);
      b[0] += a[i];
      b[1] += a[i + 1];
      b[2] += a[i + 2];
      b[3]++;
      if (b[3] > best[3]) best = b;
    }
  }
  scan(x, y, w, 1);
  scan(x, y + h - 1, w, 1);
  scan(x, y, 1, h);
  scan(x + w - 1, y, 1, h);
  return {
    color: best[3] ? best.slice(0, 3).map((v) => Math.round(v / best[3])) : [255, 255, 255],
    alpha: alpha / total,
    confidence: best[3] / total,
  };
}
