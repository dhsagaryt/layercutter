'use strict';
const toolDefs = [
  [
    'move',
    'Adjust',
    'MousePointer2',
    'v',
    'Drag a crop, handle or polygon point. Hold M for a magnifier.',
  ],
  ['box', 'Box', 'SquareDashed', 'b', 'Drag around an element to add a layer. Shift makes a square.'],
  ['ellipse', 'Oval', 'CircleDashed', 'o', 'Drag to draw an oval. Hold Shift for a circle.'],
  [
    'polygon',
    'Polygon',
    'Pentagon',
    'p',
    'Click to place points. Press Enter or click the first point to close.',
  ],
  [
    'lasso',
    'Lasso',
    'Lasso',
    'l',
    'Draw a freehand outline. Release to close it and use Adjust to refine its points.',
  ],
  [
    'guide',
    'Guided',
    'ScanEye',
    'g',
    'Mark the subject in green and the background in red. Add marks until the preview looks right.',
  ],
  ['wand', 'Wand', 'WandSparkles', 'w', 'Click a connected colour area inside the current selection.'],
  ['erase', 'Erase', 'Eraser', 'e', 'Paint out unwanted pixels. Use [ and ] to resize.'],
  ['restore', 'Restore', 'Paintbrush', 'r', 'Paint back original pixels within this crop.'],
  [
    'sample',
    'Sample',
    'Pipette',
    'i',
    'Click the background to sample it. The preview updates automatically.',
  ],
  ['pan', 'Pan', 'Hand', 'h', 'Drag the canvas. Scroll to zoom under the pointer.'],
];
function redraw() {
  if (!frame)
    frame = requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
}
function resize(reset = false) {
  let oldW = sw,
    oldH = sh;
  sw = $('stage').clientWidth;
  sh = $('stage').clientHeight;
  dpr = clamp(window.devicePixelRatio || 1, 1, 3);
  paper.width = Math.round(sw * dpr);
  paper.height = Math.round(sh * dpr);
  if (reset || !oldW || !oldH || sw < oldW * 0.72 || sw > oldW * 1.4) fitView();
  else {
    ox += (sw - oldW) / 2;
    oy += (sh - oldH) / 2;
    redraw();
  }
}
function fitView(forceFull = false) {
  let part = !forceFull && current() && ['mask', 'cutout'].includes(view),
    r = view === 'all' ? boardRect() : part ? current() : fullRect(),
    reserve = view === 'all' ? 136 : part ? 110 : 50;
  zoom = clamp(Math.min(Math.max(1, sw - 58) / r.w, Math.max(sh * 0.5, sh - reserve) / r.h), 0.001, 20);
  ox = (sw - r.w * zoom) / 2 - r.x * zoom;
  oy = (sh - r.h * zoom) / 2 - r.y * zoom;
  redraw();
}
function zoomTo(sc, x = sw / 2, y = sh / 2) {
  let t = clamp(
    sc,
    Math.max(0.001, Math.min(0.03, (sw - 44) / Math.max(W, scene.w), (sh - 44) / Math.max(H, scene.h))),
    40
  );
  ox = x - ((x - ox) * t) / zoom;
  oy = y - ((y - oy) * t) / zoom;
  zoom = t;
  redraw();
}
function displayPoint(e) {
  let r = paper.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
function sourcePoint(p, clip = true) {
  let x = (p.x - ox) / zoom,
    y = (p.y - oy) / zoom;
  const r = workingRect();
  return clip ? { x: clamp(x, 0, r.w), y: clamp(y, 0, r.h) } : { x, y };
}
function toScreen(p) {
  return { x: ox + p.x * zoom, y: oy + p.y * zoom };
}
function screenBox(l) {
  return { x: ox + l.x * zoom, y: oy + l.y * zoom, w: l.w * zoom, h: l.h * zoom };
}
function boxPoints(l) {
  let { x, y, w, h } = screenBox(l);
  return [
    [x, y],
    [x + w / 2, y],
    [x + w, y],
    [x + w, y + h / 2],
    [x + w, y + h],
    [x + w / 2, y + h],
    [x, y + h],
    [x, y + h / 2],
  ];
}
function inRect(p, l) {
  return p.x >= l.x && p.y >= l.y && p.x < l.x + l.w && p.y < l.y + l.h;
}
function handle(p, l) {
  if (!l) return -1;
  if (l.kind === 'polygon') {
    let j = polyPoints(l).findIndex((a) => Math.hypot(a[0] - p.x, a[1] - p.y) < 8);
    return j >= 0 ? 10 + j : inRect(p, screenBox(l)) ? 8 : -1;
  }
  let k = boxPoints(l).findIndex((a) => Math.abs(p.x - a[0]) < 7 && Math.abs(p.y - a[1]) < 7);
  return k >= 0 ? k : inRect(p, screenBox(l)) ? 8 : -1;
}
function cancelGesture() {
  appendShade = false;
  pickInk = false;
  activeDrag = null;
  polygon = [];
  space = false;
  mouse = null;
  redraw();
}
function matFill(r) {
  let { x, y, w, h } = screenBox(r);
  g.save();
  g.shadowColor = 'rgba(11,27,52,.25)';
  g.shadowBlur = 16;
  g.shadowOffsetY = 4;
  g.fillStyle = view === 'mask' ? '#000' : mattes[mat] || '#fff';
  g.fillRect(x, y, w, h);
  g.restore();
  if (!mat && view !== 'mask') {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.fillStyle = '#e3e7ee';
    for (let yy = 0; yy < sh; yy += 10)
      for (let xx = yy % 20 === 0 ? 0 : 10; xx < sw; xx += 20) g.fillRect(xx, yy, 10, 10);
    g.restore();
  }
}
function outline(l, handles = false) {
  let b = screenBox(l);
  g.save();
  g.beginPath();
  if (l.kind === 'ellipse') g.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
  else if (l.kind === 'polygon') {
    for (let i = 0; i < l.pts.length; i += 2) g.lineTo(ox + l.pts[i] * zoom, oy + l.pts[i + 1] * zoom);
    g.closePath();
  } else g.rect(b.x, b.y, b.w, b.h);
  g.lineWidth = 3;
  g.strokeStyle = '#fff';
  g.stroke();
  g.lineWidth = 1.5;
  g.strokeStyle = '#335df2';
  g.stroke();
  if (handles)
    for (let [x, y] of l.kind === 'polygon' ? polyPoints(l) : boxPoints(l)) {
      g.fillStyle = '#fff';
      g.fillRect(x - 3.5, y - 3.5, 7, 7);
      g.strokeRect(x - 3.5, y - 3.5, 7, 7);
    }
  if (handles || tool === 'box' || tool === 'ellipse') {
    let s = sz(l.w, l.h) + ' px';
    g.font = 'bold 11px Arial';
    let tw = g.measureText(s).width + 15;
    let x = clamp(b.x - 1, 0, sw - tw),
      y = b.y >= 23 ? b.y - 22 : b.y + 2;
    if (y < sh && b.x + b.w >= 0 && b.x < sw) {
      g.fillStyle = '#3359db';
      g.fillRect(x, y, tw, 20);
      g.fillStyle = '#fff';
      g.fillText(s, x + 7, y + 14);
    }
  }
  g.restore();
}
function draw() {
  if (!sw || !sh) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, sw, sh);
  let l = current(),
    drag = activeDrag,
    crop = drag && drag.rect ? drag.rect : l;
  $('real').textContent = (zoom < 0.1 ? (zoom * 100).toFixed(1) : Math.round(zoom * 100)) + '%';
  g.imageSmoothingEnabled = zoom < 3;
  g.imageSmoothingQuality = 'high';
  if (view === 'all') {
    drawLayout();
    return;
  }
  if (view === 'original') {
    matFill(fullRect());
    g.drawImage(source, ox, oy, W * zoom, H * zoom);
    if (isCut(crop) && !polygon.length && tool !== 'pan') outline(crop, tool === 'move');
  } else if (l) {
    let area = activeImage(),
      b = screenBox(l);
    matFill(l);
    if (view === 'mask' && !maskOverlay && !area.grey)
      area.grey = asCanvas(alphaImage(context(area.c).getImageData(0, 0, l.w, l.h)));
    if (editingPhoto(l) && ['guide', 'sample'].includes(tool))
      g.drawImage(originalFor(l), b.x, b.y, b.w, b.h);
    else if (view === 'mask' && maskOverlay && canMask(l)) drawMaskOverlay(l, area, b);
    else {
      if (view === 'mask' && !area.grey)
        area.grey = asCanvas(alphaImage(context(area.c).getImageData(0, 0, l.w, l.h)));
      g.drawImage(view === 'mask' ? area.grey : area.c, b.x, b.y, b.w, b.h);
      paintCompare(l, b);
    }
    if (tool === 'move') outline(crop, true);
  }
  if (polygon.length) {
    g.save();
    g.beginPath();
    for (let i = 0; i < polygon.length; i += 2)
      g.lineTo(ox + polygon[i] * zoom, oy + polygon[i + 1] * zoom);
    if (mouse) g.lineTo(mouse.x, mouse.y);
    g.fillStyle = '#4b6aff30';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = '#fff';
    g.stroke();
    g.lineWidth = 1.6;
    g.strokeStyle = '#3556d6';
    g.stroke();
    if (tool !== 'lasso')
      for (let i = 0; i < polygon.length; i += 2) {
        g.beginPath();
        g.arc(ox + polygon[i] * zoom, oy + polygon[i + 1] * zoom, i ? 3.5 : 5, 0, Math.PI * 2);
        g.fillStyle = 'white';
        g.fill();
        g.stroke();
      }
    g.restore();
  }
  if (tool === 'guide' && l && (view === 'original' || editingPhoto(l))) {
    g.save();
    let b = screenBox(l);
    g.beginPath();
    g.rect(b.x, b.y, b.w, b.h);
    g.clip();
    for (let op of l.guides) {
      let a = op.pts;
      g.beginPath();
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.lineWidth = Math.max(1, op.size * zoom);
      g.strokeStyle = op.type === 'keep' ? 'rgba(10,247,154,.85)' : 'rgba(255,48,89,.83)';
      for (let i = 0; i < a.length; i += 2) g.lineTo(ox + a[i] * zoom, oy + a[i + 1] * zoom);
      if (a.length === 2) g.lineTo(ox + a[0] * zoom + 0.01, oy + a[1] * zoom);
      g.stroke();
    }
    g.restore();
  }
  if (drag && drag.op) {
    let a = drag.op.pts,
      op = drag.op;
    g.save();
    let b = screenBox(l);
    g.beginPath();
    g.rect(b.x, b.y, b.w, b.h);
    g.clip();
    g.beginPath();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = Math.max(1, op.size * zoom);
    g.strokeStyle = op.type === 'restore' || op.type === 'keep' ? '#29ce9b9a' : '#ff4667a5';
    for (let i = 0; i < a.length; i += 2) g.lineTo(ox + a[i] * zoom, oy + a[i + 1] * zoom);
    if (a.length === 2) g.lineTo(ox + a[0] * zoom + 0.01, oy + a[1] * zoom);
    g.stroke();
    g.restore();
  }
  if (mouse && ['erase', 'restore', 'guide'].includes(tool) && !space) {
    g.beginPath();
    g.arc(
      mouse.x,
      mouse.y,
      Math.max(1, ((tool === 'guide' ? smartSize : brSize) * zoom) / 2),
      0,
      Math.PI * 2
    );
    g.lineWidth = 3;
    g.strokeStyle = '#1c2639';
    g.stroke();
    g.strokeStyle = 'white';
    g.lineWidth = 1.5;
    g.stroke();
  }
  magnify();
}
function setView(v, fit = true) {
  if (!current() && v !== 'original' && v !== 'all') return;
  cancelGesture();
  view = v;
  if (v === 'all') {
    tool = 'move';
    tab = 'place';
    hideHandles = false;
  } else {
    if (v === 'original' && ['restore', 'erase'].includes(tool)) tool = 'pan';
    if (v === 'original' && !isCut(current())) tool = 'box';
    if (!canMask(current()) && v !== 'original') tool = 'pan';
    if (
      ['mask', 'cutout'].includes(v) &&
      ['box', 'ellipse', 'lasso', 'polygon', 'guide', 'move'].includes(tool)
    )
      tool = 'pan';
    if (tab === 'place') tab = canMask(current()) ? 'extract' : 'looks';
  }
  if (fit) fitView();
  toolUI();
  inspector();
  redraw();
}
function selectTool(t) {
  if (t === 'move' && view === 'all') {
    tool = 'move';
    hideHandles = false;
    toolUI();
    redraw();
    return;
  }
  if (
    (!isCut(current()) && t === 'move') ||
    (!canMask(current()) && ['wand', 'erase', 'restore', 'guide'].includes(t))
  )
    return notify('Choose a source cutout or draw a new selection.');
  cancelGesture();
  tool = t;
  if (t === 'guide') smartMode = 'keep';
  if (['erase', 'restore', 'wand', 'guide', 'sample'].includes(t)) compare = false;
  if (current()?.type === 'image' && ['wand', 'erase', 'restore', 'guide', 'sample'].includes(t)) {
    if (!editingPhoto() || ['sample', 'guide'].includes(t)) {
      view = 'cutout';
      fitView();
    }
    tab = 'extract';
    toolUI();
    inspector();
    redraw();
    return;
  }
  if (
    (['box', 'ellipse', 'polygon', 'lasso', 'move', 'guide'].includes(t) && view !== 'original') ||
    (view === 'all' && t !== 'pan')
  ) {
    view = 'original';
    fitView();
  }
  if (['erase', 'restore'].includes(t) && view === 'original') {
    view = 'cutout';
    fitView();
  }
  if (view !== 'all' && t !== 'pan') tab = isCut(current()) ? 'extract' : 'looks';
  toolUI();
  inspector();
  redraw();
}
function cursor(p) {
  if (view === 'all' && tool !== 'pan' && !space) {
    paper.style.cursor = activeDrag ? 'grabbing' : 'move';
    return;
  }
  let k = tool === 'move' && p ? handle(p, current()) : -1;
  paper.style.cursor =
    space || tool === 'pan'
      ? activeDrag
        ? 'grabbing'
        : 'grab'
      : k >= 10
        ? 'crosshair'
        : k >= 0
          ? [
              'nwse-resize',
              'ns-resize',
              'nesw-resize',
              'ew-resize',
              'nwse-resize',
              'ns-resize',
              'nesw-resize',
              'ew-resize',
              'move',
            ][k]
          : 'crosshair';
}
function toolUI() {
  reflectState();
  all('[data-tool]').forEach((e) => e.classList.toggle('on', tool === e.dataset.tool));
  all('[data-v]').forEach((e) => {
    e.classList.toggle('on', view === e.dataset.v);
    e.disabled = !current() && !['original', 'all'].includes(e.dataset.v);
  });
  updateMats();
  cursor(mouse);
  $('hint').textContent = toolDefs.find((t) => t[0] === tool)[4];
  let c = $('context');
  c.textContent = '';
  if (view === 'all') {
    $('hint').textContent =
      'Drag a layer, scale from a corner or rotate with the circle. Alt bypasses snap. Shift rotates by 15°.';
    for (let [title, value, fn] of [
      ['Snap', snap, () => (snap = !snap)],
      ['Thirds', grid, () => (grid = !grid)],
      ['Safe 5%', safeArea, () => (safeArea = !safeArea)],
      ['Preview', hideHandles, () => (hideHandles = !hideHandles)],
    ]) {
      let b = node('button', value ? 'activeMode' : '', title);
      b.setAttribute('aria-pressed', value);
      b.onclick = () => {
        fn();
        toolUI();
        redraw();
      };
      c.append(b);
    }
    return;
  }
  if (tool !== 'sample' && tool !== 'guide') compareUI(c);
  overlayControls(c);
  function localSlider(n, val, min, max, fn) {
    let label = node('b', '', n + ' ' + val),
      r = node('input');
    r.type = 'range';
    r.min = min;
    r.max = max;
    r.value = val;
    r.setAttribute('aria-label', n);
    r.oninput = () => {
      label.textContent = n + ' ' + r.value;
      fn(+r.value);
      redraw();
    };
    c.append(label, r);
  }
  if (tool === 'erase' || tool === 'restore') {
    localSlider('Size', brSize, 1, 320, (v) => (brSize = v));
    localSlider('Hardness', brHard, 0, 100, (v) => (brHard = v));
    localSlider('Strength', brStrength, 1, 100, (v) => (brStrength = v));
  }
  if (tool === 'guide') {
    for (let [v, title] of [
      ['keep', 'Keep'],
      ['drop', 'Remove'],
    ]) {
      let b = node('button', smartMode === v ? 'm-' + v : '', title);
      b.onclick = () => {
        smartMode = v;
        toolUI();
      };
      c.append(b);
    }
    localSlider('Size', smartSize, 1, 230, (v) => (smartSize = v));
    let done = node('button', 'primary', 'Done'),
      clear = node('button', '', 'Clear');
    done.onclick = () => setView('cutout');
    clear.onclick = () => edit({ guides: [] });
    c.append(clear, done);
  }
  if (tool === 'wand') {
    let select = node('select');
    select.setAttribute('aria-label', 'Wand operation');
    for (let a of [
      ['remove', 'Remove'],
      ['keep', 'Keep only'],
      ['add', 'Restore'],
    ])
      select.add(new Option(a[1], a[0]));
    select.value = wandMode;
    select.onchange = () => (wandMode = select.value);
    c.append(select);
    localSlider('Tolerance', wandTol, 0, 160, (v) => (wandTol = v));
  }
  if (tool === 'polygon') {
    let b = node('button', 'primary', 'Finish path'),
      undo = node('button', '', 'Undo point');
    b.onclick = closePolygon;
    undo.onclick = undoPoint;
    c.append(undo, b);
  }
}
function undoPoint() {
  polygon.splice(-2, 2);
  redraw();
}
function closePolygon() {
  if (polygon.length < 6) return notify('Choose at least three points.');
  let x = W,
    y = H,
    bx = 0,
    by = 0;
  for (let i = 0; i < polygon.length; i += 2) {
    x = Math.min(x, polygon[i]);
    bx = Math.max(bx, polygon[i]);
    y = Math.min(y, polygon[i + 1]);
    by = Math.max(by, polygon[i + 1]);
  }
  x = Math.floor(x);
  y = Math.floor(y);
  let pts = polygon.slice();
  polygon = [];
  if (bx - x >= 1 && by - y >= 1) {
    tool = 'move';
    addLayer({ x, y, w: Math.ceil(bx) - x, h: Math.ceil(by) - y }, { kind: 'polygon', pts });
  } else redraw();
}
function sampleColor(x, y, fromPreview = false) {
  let l = current(),
    color = fromPreview ? readPixel(l, x, y) : sourcePixel(x, y);
  if (!canMask(l)) return copyHex(hex(color));
  if (pickInk) {
    pickInk = false;
    tool = 'pan';
    edit({ foreground: hex(color), mode: 'ink' });
    setView('cutout');
    return;
  }
  if (editingPhoto() && tool === 'sample') tool = 'pan';
  if (appendShade) {
    appendShade = false;
    let keys = current().shades || [];
    if (keys.length >= 4) return notify('Remove an extra shade to sample another.');
    edit({ shades: keys.concat([color]) });
    return;
  }
  edit({ color, mode: current().mode === 'none' ? 'edge' : current().mode });
}
function dragStart(e) {
  if ((e.button !== 0 && e.button !== 1) || activeDrag || busy) return;
  e.preventDefault();
  $('stage').focus({ preventScroll: true });
  let p = displayPoint(e),
    s = sourcePoint(p, false),
    l = current();
  let type = space || e.button === 1 ? 'pan' : tool;
  let a = { type, uid: e.pointerId, start: s, p, ox, oy, l };
  if (view === 'all' && type !== 'pan') {
    if (hideHandles) {
      hideHandles = false;
      toolUI();
      redraw();
      return;
    }
    return layoutStart(a, e);
  }
  if (l && l.locked && ['move', 'restore', 'erase', 'guide', 'sample', 'wand'].includes(type))
    return notify('Unlock this layer first.');
  if (type === 'lasso' && inRect(s, fullRect())) polygon = [s.x, s.y];
  if (type !== 'pan' && type !== 'move' && !inRect(s, workingRect())) return;
  if (type === 'sample') {
    sampleColor(s.x, s.y);
    notify('Sampled ' + hex(sourcePixel(s.x, s.y)));
    return;
  }
  if (type === 'polygon') {
    if (polygon.length >= 6 && Math.hypot(ox + polygon[0] * zoom - p.x, oy + polygon[1] * zoom - p.y) < 9)
      return closePolygon();
    if (e.detail > 1) return;
    polygon.push(s.x, s.y);
    redraw();
    return;
  }
  if (type === 'move') {
    if (!isCut(l)) return;
    a.handle = handle(p, l);
    if (a.handle < 0) {
      let found = [...layers].reverse().find((k) => isCut(k) && k.visible && inRect(s, k));
      if (found) choose(found.id);
      return;
    }
  }
  if (type === 'wand' || type === 'restore' || type === 'erase' || type === 'guide') {
    if (!canMask(l) || !inRect(s, l)) return notify('Start inside the selected crop.');
    if (type === 'wand') {
      let op = {
        type: 'wand',
        x: Math.floor(s.x),
        y: Math.floor(s.y),
        tol: wandTol,
        color: sourcePixel(s.x, s.y),
        action: wandMode,
      };
      if (view === 'original') {
        view = 'cutout';
        fitView();
      }
      return edit({ ops: l.ops.concat(op) });
    }
    a.op =
      type === 'guide'
        ? { type: smartMode, size: smartSize, pts: [s.x, s.y] }
        : { type, size: brSize, hard: brHard, strength: brStrength, build: true, pts: [s.x, s.y] };
  }
  activeDrag = a;
  paper.setPointerCapture(e.pointerId);
  cursor(p);
  redraw();
}
function dragMove(e) {
  let p = displayPoint(e),
    s = sourcePoint(p, view !== 'all'),
    a = activeDrag;
  mouse = p;
  $('coords').textContent = 'X ' + Math.floor(s.x) + '  Y ' + Math.floor(s.y);
  if (!a) {
    cursor(p);
    if (loupe || polygon.length || ['restore', 'erase', 'guide', 'sample', 'polygon'].includes(tool))
      redraw();
    return;
  }
  if (a.uid !== e.pointerId) return;
  if (a.layout) return layoutMove(a, e, p);
  if (a.type === 'lasso') {
    if (Math.hypot(s.x - polygon[polygon.length - 2], s.y - polygon[polygon.length - 1]) * zoom > 1.7)
      polygon.push(s.x, s.y);
    redraw();
    return;
  }
  let start = a.start,
    X = Math.round(start.x),
    Y = Math.round(start.y),
    x = Math.round(s.x),
    y = Math.round(s.y);
  if (a.type === 'pan') {
    ox = a.ox + p.x - a.p.x;
    oy = a.oy + p.y - a.p.y;
  } else if (a.op) {
    let pts = a.op.pts;
    if (Math.hypot(s.x - pts[pts.length - 2], s.y - pts[pts.length - 1]) > 0.16) pts.push(s.x, s.y);
  } else if (a.type === 'move') {
    let l = a.l,
      k = a.handle,
      L = l.x,
      T = l.y,
      R = L + l.w,
      B = T + l.h;
    if (k >= 10) {
      a.rect = pointDrag(l, k - 10, s);
      redraw();
      return;
    }
    if (k === 8) {
      L = clamp(L + x - X, 0, W - l.w);
      T = clamp(T + y - Y, 0, H - l.h);
      R = L + l.w;
      B = T + l.h;
    } else {
      if ([0, 6, 7].includes(k)) L = clamp(x, 0, R - 1);
      if ([2, 3, 4].includes(k)) R = clamp(x, L + 1, W);
      if ([0, 1, 2].includes(k)) T = clamp(y, 0, B - 1);
      if ([4, 5, 6].includes(k)) B = clamp(y, T + 1, H);
    }
    a.rect = reshape(l, { x: L, y: T, w: R - L, h: B - T, kind: l.kind });
  } else {
    if (e.shiftKey) {
      let n = Math.min(Math.abs(x - X), Math.abs(y - Y));
      x = X + Math.sign(x - X) * n;
      y = Y + Math.sign(y - Y) * n;
    }
    a.rect = {
      x: Math.min(X, x),
      y: Math.min(Y, y),
      w: Math.abs(X - x),
      h: Math.abs(Y - y),
      kind: a.type,
    };
  }
  if (a.rect) $('coords').textContent = sz(a.rect.w, a.rect.h) + ' px';
  redraw();
}
function dragEnd(e) {
  let a = activeDrag;
  if (!a || a.uid !== e.pointerId) return;
  dragMove(e);
  activeDrag = null;
  if (a.layout) return finishLayout(a);
  if (a.type === 'lasso') {
    polygon = simplify(polygon, Math.max(0.45, 1.2 / zoom));
    if (polygon.length < 6) {
      polygon = [];
      redraw();
      return;
    }
    return closePolygon();
  }
  if (a.op && a.type === 'guide') {
    let first = a.l.guides.length === 0;
    edit({ guides: a.l.guides.concat(a.op) });
    if (first) {
      smartMode = smartMode === 'keep' ? 'drop' : 'keep';
      toolUI();
    }
  } else if (a.op) {
    edit({ ops: a.l.ops.concat(a.op) });
  } else if (a.rect && a.rect.w && a.rect.h) {
    if (a.type === 'move') {
      if (a.handle >= 10 || ['x', 'y', 'w', 'h'].some((k) => a.rect[k] !== a.l[k])) edit(a.rect);
    } else addLayer(a.rect);
  } else if (a.type === 'box' || a.type === 'ellipse') {
    let l = [...layers].reverse().find((l) => isCut(l) && inRect(a.start, l));
    if (l) choose(l.id);
  }
  cursor(mouse);
  redraw();
}
