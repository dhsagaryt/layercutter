'use strict';
// Selection coordinates stay in the pixels of the image they belong to.
const canMask = (l) => !!l && (isCut(l) || l.type === 'image');
const originalFor = (l) => (l && l.type === 'image' ? media.get(l.asset) : source);
const editingPhoto = (l = current()) => l && l.type === 'image' && ['cutout', 'mask'].includes(view);
const workingRect = () => (editingPhoto() ? current() : fullRect());
function readPixel(l, x, y) {
  const c = originalFor(l);
  return Array.from(
    context(c).getImageData(int(Math.floor(x), 0, c.width - 1), int(Math.floor(y), 0, c.height - 1), 1, 1)
      .data
  ).slice(0, 3);
}
let maskOverlay = false,
  overlayStrength = 60,
  pickInk = false;
function sourcePixel(x, y) {
  return editingPhoto() ? readPixel(current(), x, y) : pixel(x, y);
}
function drawMaskOverlay(l, area, b) {
  if (!area.tinted) {
    let c = cv(l.w, l.h),
      q = context(c);
    q.fillStyle = '#ff255d';
    q.fillRect(0, 0, l.w, l.h);
    q.globalCompositeOperation = 'destination-out';
    q.drawImage(area.c, 0, 0);
    area.tinted = c;
  }
  g.save();
  g.drawImage(originalFor(l), l.x, l.y, l.w, l.h, b.x, b.y, b.w, b.h);
  g.globalAlpha = overlayStrength / 100;
  g.drawImage(area.tinted, b.x, b.y, b.w, b.h);
  g.restore();
}
function overlayControls(c) {
  if (view !== 'mask' || !canMask(current())) return;
  let b = node('button', maskOverlay ? 'activeMode' : '', maskOverlay ? 'Overlay' : 'B&W');
  b.title = 'Toggle red overlay on removed areas';
  b.setAttribute('aria-pressed', maskOverlay);
  b.onclick = () => {
    maskOverlay = !maskOverlay;
    toolUI();
    redraw();
  };
  c.append(b);
  if (maskOverlay) {
    let bar = node('input');
    bar.type = 'range';
    bar.value = overlayStrength;
    bar.min = '10';
    bar.max = '95';
    bar.setAttribute('aria-label', 'Overlay strength');
    bar.oninput = () => {
      overlayStrength = +bar.value;
      redraw();
    };
    c.append(bar);
  }
}
// Least-squares fit of source RGB = coverage * foreground + (1 - coverage) * background.
// Only appropriate for a single solid ink on a known flat backdrop.
function separateInk(d, bg, ink) {
  let m = new Uint8Array(d.length / 4),
    v = ink.map((x, i) => x - bg[i]);
  let len = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  if (!len) return m;
  for (let p = 0, i = 0; p < d.length; p += 4, i++) {
    let contribution = (d[p] - bg[0]) * v[0] + (d[p + 1] - bg[1]) * v[1] + (d[p + 2] - bg[2]) * v[2];
    m[i] = Math.round(255 * clamp(contribution / len, 0, 1));
    d[p] = ink[0];
    d[p + 1] = ink[1];
    d[p + 2] = ink[2];
  }
  return m;
}
function suggestedInk(l, bg) {
  const ratio = Math.min(1, 420 / Math.max(l.w, l.h)),
    c = cv(Math.max(1, Math.round(l.w * ratio)), Math.max(1, Math.round(l.h * ratio)));
  let q = context(c);
  q.drawImage(originalFor(l), l.x, l.y, l.w, l.h, 0, 0, c.width, c.height);
  let d = q.getImageData(0, 0, c.width, c.height).data,
    keys = new Map(),
    top = 0,
    best = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 192) continue;
    let dist2 = (d[i] - bg[0]) ** 2 + (d[i + 1] - bg[1]) ** 2 + (d[i + 2] - bg[2]) ** 2;
    let k = (d[i] >> 3) * 1024 + (d[i + 1] >> 3) * 32 + (d[i + 2] >> 3);
    let entry = keys.get(k) || { n: 0, dist2: 0 };
    if (dist2 > entry.dist2) {
      entry.dist2 = dist2;
      entry.rgb = [d[i], d[i + 1], d[i + 2]];
    }
    keys.set(k, entry);
    let score = ++entry.n * entry.dist2;
    if (score > top) {
      top = score;
      best = entry.rgb;
    }
  }
  return best;
}
function maskInspector(l) {
  let photo = l.type === 'image',
    ink = l.mode === 'ink';
  $('cropName').textContent = photo ? 'Placed photo' : 'Source crop';
  $('bounds').hidden = photo;
  $('inkBox').hidden = !ink;
  $('ordinaryKey').hidden = ink;
  $('extraControl').hidden = ink;
  $('foreground').value = l.foreground || '#15192a';
  $('lowInk').hidden = !ink || l.foreground?.toLowerCase() !== hex(l.color).toLowerCase();
  $('maskState').textContent =
    [
      l.ai ? 'AI' : '',
      l.guides.length ? 'Guided' : '',
      l.mode === 'none' ? '' : ink ? 'Ink separation' : 'Colour key',
      l.region ? 'Split region' : '',
      l.ops.length ? 'Local edits' : '',
      l.inverse ? 'Inverted' : '',
    ]
      .filter(Boolean)
      .join(' + ') || 'No removal mask';
  $('maskState').title = 'Active masks intersect. Erase and Restore run afterward.';
  $('resetMask').title = 'Remove masks and local strokes. Keep crop geometry and colour adjustments.';
  $('quick').title = 'Download active layer at native resolution';
  $('photoHint').hidden = !photo;
}
function setupMasking() {
  $('mode').onchange = (e) => {
    const mode = e.target.value,
      l = current();
    if (mode === 'ink') {
      let color = l.mode === 'none' ? border(l, context(originalFor(l))).color : l.color;
      edit({ mode, color, foreground: l.foreground || hex(suggestedInk(l, color)) });
      if (view === 'original') setView('cutout');
    } else edit({ mode });
  };
  $('foreground').onchange = (e) => edit({ foreground: e.target.value });
  $('pickInk').onclick = () => {
    selectTool('sample');
    pickInk = true;
    notify('Click a solid interior pixel of the lettering or logo.');
  };
  $('resetMask').onclick = () => {
    if (!canMask(current()) || current().locked) return;
    edit({
      ai: null,
      mode: 'none',
      shades: [],
      guides: [],
      ops: [],
      inverse: false,
      feather: 0,
      shift: 0,
      debris: 0,
      hardEdge: 0,
      clean: true,
      region: null,
    });
    notify('Mask cleared. Crop and colour adjustments kept. Undo to restore.');
  };
  $('cutWhole').onclick = () => {
    $('first').click();
    if (canMask(current())) machineCut();
  };
  $('cutWhole').hidden = !canUseAI();
  $('showMaskOverlay').onclick = () => {
    maskOverlay = true;
    setView('mask');
  };
  $('addPhotoEmpty').onclick = () => $('photos').click();
}
