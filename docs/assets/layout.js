// Artboard coordinates are independent of the immutable source pixels.
const freshBoard = (w, h) => ({ w, h, bg: '#ffffff', clear: true });
let scene = freshBoard(1, 1),
  media = new Map(),
  snap = true,
  grid = false,
  safeArea = false,
  hideHandles = false,
  tab = 'extract';
const boardRect = () => ({ x: 0, y: 0, w: scene.w, h: scene.h }),
  isCut = (l) => l && (!l.type || l.type === 'cut');
const mixModes = {
  'source-over': 'norm',
  multiply: 'mul ',
  screen: 'scrn',
  overlay: 'over',
  darken: 'dark',
  lighten: 'lite',
  'color-dodge': 'div ',
  'color-burn': 'idiv',
  'hard-light': 'hLit',
  'soft-light': 'sLit',
  difference: 'diff',
  exclusion: 'smud',
};
const fonts = [
  'Arial',
  'Georgia',
  'Times New Roman',
  'Trebuchet MS',
  'Courier New',
  'Verdana',
  'Impact',
  'Nirmala UI',
  'Noto Sans Bengali',
  'Segoe UI',
  'Tahoma',
  'system-ui',
  'serif',
  'sans-serif',
  'monospace',
];
const normalMotion = { tx: 0, ty: 0, rot: 0, scale: 100, mirrorX: false, mirrorY: false };
const normalLooks = { bright: 0, contrast: 0, saturate: 0, tint: 0, ink: '#315fea' };
const settings = {
  ...normalMotion,
  ...normalLooks,
  opacity: 100,
  blend: 'source-over',
  locked: false,
  type: 'cut',
  debris: 0,
  hardEdge: 0,
  inverse: false,
  fill: '#2443be',
  line: '#ffffff',
  linewidth: 0,
  radius: 24,
};
const val = (l, k) => (l[k] === undefined ? settings[k] : l[k]);
const DEG = Math.PI / 180;
const elementCenter = (l) => ({ x: l.x + l.w / 2 + val(l, 'tx'), y: l.y + l.h / 2 + val(l, 'ty') });
function localPoint(l, u, v) {
  const t = val(l, 'rot') * DEG,
    z = val(l, 'scale') / 100,
    c = Math.cos(t) * z,
    s = Math.sin(t) * z,
    p = elementCenter(l);
  return { x: p.x + c * u - s * v, y: p.y + s * u + c * v };
}
function corners(l) {
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([u, v]) => localPoint(l, (u * l.w) / 2, (v * l.h) / 2));
}
function extent(l) {
  const pts = corners(l),
    x = pts.map((p) => p.x),
    y = pts.map((p) => p.y);
  const x0 = Math.floor(Math.min(...x) + 1e-7),
    y0 = Math.floor(Math.min(...y) + 1e-7);
  return {
    x: x0,
    y: y0,
    w: Math.ceil(Math.max(...x) - 1e-7) - x0,
    h: Math.ceil(Math.max(...y) - 1e-7) - y0,
  };
}
function decorate(q, l) {
  q.globalAlpha = val(l, 'opacity') / 100;
  q.globalCompositeOperation = val(l, 'blend');
}
function place(q, l, img, flat = false) {
  const p = elementCenter(l),
    z = val(l, 'scale') / 100;
  q.save();
  q.translate(p.x, p.y);
  q.rotate(val(l, 'rot') * DEG);
  q.scale(l.mirrorX ? -z : z, l.mirrorY ? -z : z);
  if (!flat) decorate(q, l);
  if (img) q.drawImage(img, -l.w / 2, -l.h / 2, l.w, l.h);
  else {
    q.translate(-l.w / 2, -l.h / 2);
    q.beginPath();
    q.rect(0, 0, l.w, l.h);
    q.clip();
    drawArtwork(q, {
      ...l,
      fill: paintedColour(l, l.fill),
      line: l.line ? paintedColour(l, l.line) : '#000000',
    });
  }
  q.restore();
}
function paintBoard(q) {
  if (!scene.clear) {
    q.fillStyle = scene.bg;
    q.fillRect(0, 0, scene.w, scene.h);
  }
}
const renderPool = new Map();
function raster(l) {
  if (l === cache.layer) return cache.c;
  if (renderPool.has(l)) return renderPool.get(l);
  const img = asCanvas(processLayer(l).img);
  let area = l.w * l.h;
  for (let c of renderPool.values()) area += c.width * c.height;
  while (area > 16000000 && renderPool.size) {
    let key = renderPool.keys().next().value;
    area -= key.w * key.h;
    renderPool.delete(key);
  }
  if (area <= 16000000) renderPool.set(l, img);
  return img;
}
function renderBoard(q) {
  q.imageSmoothingEnabled = true;
  q.imageSmoothingQuality = 'high';
  paintBoard(q);
  for (let l of layers) if (l.visible && val(l, 'opacity')) layoutPaint(q, l, raster(l));
}
// Larger layout exports sample each photo from its original cutout and
// redraw type and geometric artwork at the requested output resolution.
function outputBoard(f, isolated = null) {
  if (f === 1 && !isolated) return composite();
  const width = scene.w * f,
    height = scene.h * f;
  guard(width, height);
  const c = cv(width, height),
    q = context(c, { willReadFrequently: true });
  q.imageSmoothingEnabled = true;
  q.imageSmoothingQuality = 'high';
  q.scale(f, f);
  if (!isolated) paintBoard(q);
  const stack = isolated ? [{ ...isolated, blend: 'source-over' }] : layers;
  for (const l of stack) {
    if (!l.visible || !val(l, 'opacity')) continue;
    if (f === 1 || canMask(l)) {
      layoutPaint(q, l, raster(l));
      continue;
    }
    if (l.drop && fxValue(l, 'dropAlpha') > 0) {
      const shadow = shadowSpec(l);
      place(q, shadow, shadowBitmap(shadow, raster(l)));
    }
    // Keep fill and stroke in one compositing group for translucent or blended artwork.
    if (
      l.type === 'shape' &&
      l.linewidth &&
      !l.outlineOnly &&
      (val(l, 'opacity') < 100 || val(l, 'blend') !== 'source-over')
    ) {
      const z = Math.min(
        Math.max(1, (f * val(l, 'scale')) / 100),
        16000 / l.w,
        16000 / l.h,
        Math.sqrt(32000000 / (l.w * l.h))
      );
      const hi = cv(Math.ceil(l.w * z), Math.ceil(l.h * z)),
        stage = context(hi);
      stage.scale(hi.width / l.w, hi.height / l.h);
      drawArtwork(stage, { ...l, fill: paintedColour(l, l.fill), line: paintedColour(l, l.line) });
      place(q, l, hi);
      hi.width = 1;
    } else place(q, l, null);
  }
  return c;
}
function composite() {
  const c = cv(scene.w, scene.h);
  renderBoard(context(c));
  return c;
}
function drawLayout() {
  let r = screenBox(boardRect()),
    a = activeDrag,
    l = current(),
    moving = a && a.layout && a.preview;
  matFill(boardRect());
  g.save();
  g.beginPath();
  g.rect(r.x, r.y, r.w, r.h);
  g.clip();
  if (moving) {
    // Isolated surface keeps blend modes independent of the transparency checkerboard.
    let tmp = cv(paper.width, paper.height),
      q = context(tmp);
    q.setTransform(zoom * dpr, 0, 0, zoom * dpr, ox * dpr, oy * dpr);
    paintBoard(q);
    for (let item of layers) if (item.visible) layoutPaint(q, item === l ? moving : item, raster(item));
    g.drawImage(tmp, 0, 0, sw, sh);
    tmp.width = 1;
  } else {
    if (!stackCanvas) stackCanvas = composite();
    g.drawImage(stackCanvas, r.x, r.y, r.w, r.h);
  }
  if (!hideHandles && (grid || safeArea)) {
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(45,98,245,.55)';
    g.setLineDash([4, 3]);
    if (grid)
      for (let i of [1 / 3, 2 / 3]) {
        g.beginPath();
        g.moveTo(r.x + i * r.w, r.y);
        g.lineTo(r.x + i * r.w, r.y + r.h);
        g.moveTo(r.x, r.y + i * r.h);
        g.lineTo(r.x + r.w, r.y + i * r.h);
        g.stroke();
      }
    if (safeArea) {
      g.strokeStyle = '#fa366e';
      g.strokeRect(r.x + r.w * 0.05, r.y + r.h * 0.05, r.w * 0.9, r.h * 0.9);
    }
  }
  g.restore();
  if (!l || !l.visible || hideHandles || tool === 'pan') return;
  let obj = moving || l,
    pts = corners(obj).map(toScreen),
    rot = rotationHandle(obj),
    top = toScreen(localPoint(obj, 0, -obj.h / 2));
  g.save();
  g.beginPath();
  for (let p of pts) g.lineTo(p.x, p.y);
  g.closePath();
  if (!l.locked) {
    g.moveTo(top.x, top.y);
    g.lineTo(rot.x, rot.y);
  }
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(255,255,255,.9)';
  g.stroke();
  g.lineWidth = 1.4;
  g.strokeStyle = l.locked ? '#697487' : '#275ef5';
  g.stroke();
  if (!l.locked) {
    g.fillStyle = 'white';
    for (let p of pts) {
      g.fillRect(p.x - 4, p.y - 4, 8, 8);
      g.strokeRect(p.x - 4, p.y - 4, 8, 8);
    }
    g.beginPath();
    g.arc(rot.x, rot.y, 5, 0, 2 * Math.PI);
    g.fill();
    g.stroke();
  }
  if (moving) {
    g.strokeStyle = '#f42e99';
    g.lineWidth = 1;
    g.beginPath();
    if (a.gx != null) {
      g.moveTo(ox + a.gx * zoom, oy);
      g.lineTo(ox + a.gx * zoom, oy + r.h);
    }
    if (a.gy != null) {
      g.moveTo(ox, oy + a.gy * zoom);
      g.lineTo(ox + r.w, oy + a.gy * zoom);
    }
    g.stroke();
  }
  g.restore();
}
function rotationHandle(l) {
  return toScreen(localPoint(l, 0, -l.h / 2 - ((24 / zoom) * 100) / val(l, 'scale')));
}
function layoutHit(p) {
  let l = current(),
    near = (q) => Math.hypot(p.x - q.x, p.y - q.y) < 10;
  if (l && l.visible && !l.locked && !hideHandles) {
    if (near(rotationHandle(l))) return { l, how: 'turn' };
    if (corners(l).map(toScreen).some(near)) return { l, how: 'scale' };
  }
  let s = sourcePoint(p, false),
    fallback;
  for (let i = layers.length - 1; i >= 0; i--) {
    l = layers[i];
    if (!l.visible || l.locked || !val(l, 'opacity')) continue;
    let c = elementCenter(l),
      t = val(l, 'rot') * DEG,
      z = val(l, 'scale') / 100,
      dx = s.x - c.x,
      dy = s.y - c.y;
    let x = ((dx * Math.cos(t) + dy * Math.sin(t)) / z) * (l.mirrorX ? -1 : 1) + l.w / 2,
      y = ((-dx * Math.sin(t) + dy * Math.cos(t)) / z) * (l.mirrorY ? -1 : 1) + l.h / 2;
    if (x < 0 || x >= l.w || y < 0 || y >= l.h) continue;
    if (context(raster(l)).getImageData(Math.floor(x), Math.floor(y), 1, 1).data[3] > 8)
      return { l, how: 'position' };
    if (l.id === id) fallback = { l, how: 'position' };
  }
  return fallback;
}
function layoutStart(a, e) {
  let hit = layoutHit(a.p);
  if (!hit) return;
  if (hit.l.id !== id) choose(hit.l.id);
  activeDrag = Object.assign(a, hit, { layout: true });
  paper.setPointerCapture(e.pointerId);
  redraw();
}
function nearestGuide(anchors, lines) {
  let best = 6 / zoom,
    delta = 0,
    line = null;
  for (let pos of anchors)
    for (let v of lines) {
      let dist = Math.abs(pos - v);
      if (dist < best) {
        best = dist;
        delta = v - pos;
        line = v;
      }
    }
  return [Math.round(delta), line];
}
function layoutMove(a, e, p) {
  const { l, start, how } = a,
    s = sourcePoint(p, false),
    c = elementCenter(l),
    obj = { ...l };
  if (how === 'position') {
    obj.tx = val(l, 'tx') + Math.round(s.x - start.x);
    obj.ty = val(l, 'ty') + Math.round(s.y - start.y);
    a.gx = a.gy = null;
    if (snap && !e.altKey && Math.hypot(p.x - a.p.x, p.y - a.p.y) > 2) {
      let h = [0, scene.w / 2, scene.w],
        v = [0, scene.h / 2, scene.h];
      if (safeArea) {
        h.push(scene.w * 0.05, scene.w * 0.95);
        v.push(scene.h * 0.05, scene.h * 0.95);
      }
      for (let f of layers)
        if (f.visible && f !== l) {
          let r = extent(f);
          h.push(r.x, r.x + r.w / 2, r.x + r.w);
          v.push(r.y, r.y + r.h / 2, r.y + r.h);
        }
      let r = extent(obj),
        [dx, x] = nearestGuide([r.x, r.x + r.w / 2, r.x + r.w], h),
        [dy, y] = nearestGuide([r.y, r.y + r.h / 2, r.y + r.h], v);
      obj.tx += dx;
      obj.ty += dy;
      a.gx = x;
      a.gy = y;
    }
    obj.tx = clamp(obj.tx, -50000, 50000);
    obj.ty = clamp(obj.ty, -50000, 50000);
  } else if (how === 'turn') {
    let angle =
      val(l, 'rot') + (Math.atan2(s.y - c.y, s.x - c.x) - Math.atan2(start.y - c.y, start.x - c.x)) / DEG;
    obj.rot = ((Math.round(angle / (e.shiftKey ? 15 : 1)) * (e.shiftKey ? 15 : 1) + 900) % 360) - 180;
  } else {
    obj.scale = int(
      (val(l, 'scale') * Math.hypot(s.x - c.x, s.y - c.y)) /
        Math.max(0.001, Math.hypot(start.x - c.x, start.y - c.y)),
      1,
      2000
    );
  }
  a.preview = obj;
  $('coords').textContent = val(obj, 'scale') + '%  ' + val(obj, 'rot') + '°';
  redraw();
}
function finishLayout(a) {
  if (a.preview && Object.keys(normalMotion).some((k) => val(a.preview, k) !== val(a.l, k))) {
    record();
    carryRaster(a.l, a.preview);
    layers = layers.map((l) => (l === a.l ? a.preview : l));
    refresh();
  } else redraw();
}
function alignActive(i) {
  const l = current();
  if (!l) return;
  let r = extent(l),
    k = (i % 3) / 2;
  if (i < 3) edit({ tx: Math.round(val(l, 'tx') - r.x + (scene.w - r.w) * k) });
  else edit({ ty: Math.round(val(l, 'ty') - r.y + (scene.h - r.h) * k) });
}
function fontSpec(l) {
  let face = ['system-ui', 'serif', 'sans-serif', 'monospace'].includes(l.face)
    ? l.face
    : '"' + l.face + '"';
  return (l.italic ? 'italic ' : '') + (l.bold ? '700 ' : '400 ') + l.size + 'px ' + face + ',sans-serif';
}
function textSize(l) {
  let q = context(cv());
  q.font = fontSpec(l);
  let m = 0,
    lines = l.text.split('\n');
  for (let s of lines) m = Math.max(m, q.measureText(s).width);
  let w = Math.ceil(m + l.size * 0.45),
    h = Math.ceil((lines.length * l.size * l.leading) / 100 + l.size * 0.4);
  requireSize(w, h);
  return { w, h };
}
function makeArtwork(l) {
  const { w, h } = l,
    c = cv(w, h),
    q = context(c);
  drawArtwork(q, l);
  const im = q.getImageData(0, 0, w, h);
  c.width = 1;
  return im;
}
function drawArtwork(q, l) {
  const { w, h } = l;
  q.fillStyle = l.fill;
  if (l.type === 'image') q.drawImage(media.get(l.asset), 0, 0, w, h);
  else if (l.type === 'text') {
    q.font = fontSpec(l);
    q.textAlign = l.justify;
    q.textBaseline = 'middle';
    let lines = l.text.split('\n'),
      x = l.justify === 'center' ? w / 2 : l.justify === 'left' ? l.size * 0.225 : w - l.size * 0.225;
    lines.forEach((s, i) =>
      q.fillText(s, x, h / 2 + ((i - (lines.length - 1) / 2) * l.size * l.leading) / 100)
    );
  } else {
    let a = Math.min(l.linewidth / 2, w / 2 - 0.1, h / 2 - 0.1),
      b = w - a,
      d = h - a,
      r = Math.min(l.radius, w / 2 - a, h / 2 - a);
    q.beginPath();
    if (l.form === 'ellipse') q.ellipse(w / 2, h / 2, w / 2 - a, h / 2 - a, 0, 0, Math.PI * 2);
    else if (l.form === 'star' || l.form === 'seal') {
      let n = l.form === 'star' ? 10 : 48;
      for (let i = 0; i < n; i++) {
        let ang = (2 * Math.PI * i) / n,
          r = i % 2 ? (n === 10 ? 0.48 : 0.87) : 1;
        q.lineTo(w / 2 + (w / 2 - a) * Math.sin(ang) * r, h / 2 - (h / 2 - a) * Math.cos(ang) * r);
      }
    } else if (l.form === 'diamond') {
      q.moveTo(w / 2, a);
      q.lineTo(b, h / 2);
      q.lineTo(w / 2, d);
      q.lineTo(a, h / 2);
    } else {
      q.moveTo(a + r, a);
      q.arcTo(b, a, b, d, r);
      q.arcTo(b, d, a, d, r);
      q.arcTo(a, d, a, a, r);
      q.arcTo(a, a, b, a, r);
    }
    q.closePath();
    if (!l.outlineOnly) q.fill();
    if (l.linewidth) {
      q.lineJoin = 'round';
      q.strokeStyle = l.line;
      q.lineWidth = l.linewidth;
      q.stroke();
    }
  }
}
function addArtwork(params) {
  if (layers.length >= 100) return notify('Maximum 100 layers.');
  const { w, h } = params;
  requireSize(w, h);
  record();
  $('findLayer').value = '';
  let l = makeLayer(
    { x: 0, y: 0, w, h },
    { ...settings, tx: Math.round((scene.w - w) / 2), ty: Math.round((scene.h - h) / 2), ...params }
  );
  layers.push(l);
  id = l.id;
  setView('all', view !== 'all');
  refresh();
  $('stack').scrollTop = 0;
}
function addType() {
  let size = int(Math.min(scene.w, scene.h) / 10, 8, 400);
  let data = {
    type: 'text',
    name: 'Headline',
    text: 'Your text',
    face: 'Georgia',
    size,
    bold: true,
    italic: false,
    justify: 'center',
    leading: 120,
    fill: scene.clear ? '#143e37' : lightInk(scene.bg),
  };
  addArtwork({ ...data, ...textSize(data) });
}
function lightInk(hexCode) {
  let [r, g, b] = rgb(hexCode);
  return r * 0.3 + g * 0.6 + b * 0.1 > 138 ? '#182439' : '#ffffff';
}
function addShape() {
  let n = Math.max(16, Math.round(Math.min(scene.w, scene.h) * 0.36));
  addArtwork({
    type: 'shape',
    form: 'rect',
    w: n,
    h: Math.round(n * 0.7),
    name: 'Shape',
    fill: '#f19946',
    radius: Math.round(n * 0.09),
  });
}
function updateArt(params) {
  let l = current();
  if (!l || isCut(l)) return;
  try {
    let obj = Object.assign({}, l, params);
    let { w, h } = l.type === 'text' ? textSize(obj) : obj;
    requireSize(w, h);
    edit({
      ...params,
      w,
      h,
      tx: val(l, 'tx') + Math.round((l.w - w) / 2),
      ty: val(l, 'ty') + Math.round((l.h - h) / 2),
    });
  } catch (e) {
    notify(e.message);
    inspector();
  }
}

function carryRaster(l, updated) {
  if (cache.layer === l) cache.layer = updated;
  if (thumbCache.has(l)) thumbCache.set(updated, thumbCache.get(l));
  if (renderPool.has(l)) {
    let c = renderPool.get(l);
    renderPool.delete(l);
    renderPool.set(updated, c);
  }
}
