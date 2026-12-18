'use strict';
function slider(parent, key, label, min, max, suffix = '', onSet = null) {
  let wrap = node('label', 'slider'),
    line = node('div'),
    output = node('output'),
    range = node('input');
  range.type = 'range';
  range.min = min;
  range.max = max;
  range.id = 'sl' + key;
  range.setAttribute('aria-label', label);
  output.id = 'val' + key;
  output.dataset.unit = suffix;
  line.append(node('span', '', label), output);
  wrap.append(line, range);
  $(parent).append(wrap);
  range.oninput = () => {
    let v = +range.value;
    output.textContent = v + suffix;
    if (onSet) return onSet(v);
    if (!current() || current().locked) return;
    if (tempEdit !== key) {
      record();
      tempEdit = key;
    }
    edit({ [key]: v }, true);
  };
  range.onchange = range.onblur = () => {
    if (tempEdit === key) {
      tempEdit = null;
      refresh();
    }
  };
}
function setSlide(key, v) {
  $('sl' + key).value = v;
  $('val' + key).textContent = v + $('val' + key).dataset.unit;
}
function rows() {
  $('total').textContent = layers.length;
  let n = $('stack'),
    pos = n.scrollTop;
  n.textContent = '';
  if (!layers.length) n.append(node('p', 'muted', 'Drag a box on your image to create the first layer.'));
  for (let l of [...layers].reverse()) {
    if (!l.name.toLowerCase().includes($('findLayer').value.toLowerCase())) continue;
    let r = node('div', 'layer' + (l.id === id ? ' chosen' : '') + (l.visible ? '' : ' hiddenLayer'));
    r.tabIndex = 0;
    r.title = l.name;
    r.setAttribute('role', 'button');
    r.setAttribute('aria-label', l.name);
    let image = node('img', 'check'),
      txt = node('div'),
      b = node('button', 'icon');
    image.alt = '';
    if (!thumbCache.has(l)) {
      let img;
      if (l === cache.layer) img = cache.c;
      else if (!isCut(l) || l.w * l.h < 4000000) img = asCanvas(processLayer(l).img);
      else {
        img = cv(78, 78);
        let sc = Math.min(78 / l.w, 78 / l.h);
        context(img).drawImage(
          source,
          l.x,
          l.y,
          l.w,
          l.h,
          (78 - l.w * sc) / 2,
          (78 - l.h * sc) / 2,
          l.w * sc,
          l.h * sc
        );
      }
      thumbCache.set(l, thumb(img));
      if (img !== cache.c) img.width = 1;
    }
    image.src = thumbCache.get(l);
    txt.append(
      node('b', '', l.name || 'Untitled'),
      node('small', '', sz(l.w, l.h) + ' · ' + (l.locked ? 'Locked' : isCut(l) ? 'Cut' : l.type))
    );
    b.innerHTML = icon(l.visible ? 'Eye' : 'EyeOff');
    b.title = l.visible ? 'Hide in composite and ZIP' : 'Show in composite and ZIP';
    b.setAttribute('aria-label', b.title);
    b.onclick = (e) => {
      e.stopPropagation();
      record();
      layers = layers.map((k) => (k === l ? Object.assign({}, k, { visible: !k.visible }) : k));
      refresh();
    };
    r.onclick = () => choose(l.id);
    r.onkeydown = (e) => {
      if (e.key === 'Enter' && e.target === r) {
        e.preventDefault();
        choose(l.id);
      }
    };
    r.draggable = !l.locked;
    r.ondragstart = (e) => {
      e.dataTransfer.setData('text/plain', String(l.id));
      movingRow = l.id;
    };
    r.ondragend = () => {
      movingRow = null;
      r.classList.remove('insert');
    };
    r.ondragover = (e) => {
      if (movingRow) {
        e.preventDefault();
        e.stopPropagation();
        r.classList.add('insert');
      }
    };
    r.ondragleave = () => r.classList.remove('insert');
    r.ondrop = (e) => {
      if (!movingRow) return;
      e.preventDefault();
      e.stopPropagation();
      r.classList.remove('insert');
      let from = layers.findIndex((k) => k.id === movingRow),
        to = layers.indexOf(l);
      movingRow = null;
      if (from < 0 || from === to) return;
      record();
      let m = layers.splice(from, 1)[0];
      layers.splice(to, 0, m);
      choose(m.id);
    };
    r.append(image, txt, b);
    n.append(r);
  }
  if (layers.length && !n.childElementCount)
    n.append(node('p', 'muted', 'No matching layers. Clear the search to see all layers.'));
  n.scrollTop = pos;
  let l = current();
  $('up').disabled = !l || l.locked || layers.indexOf(l) === layers.length - 1;
  $('down').disabled = !l || l.locked || !layers.indexOf(l);
  $('del').disabled = !l || l.locked;
  $('dup').disabled = $('export').disabled = !l;
  $('lock').disabled = !l;
  $('lock').innerHTML = icon(l && l.locked ? 'Lock' : 'LockOpen');
  $('lock').title = l && l.locked ? 'Unlock layer' : 'Lock layer';
  $('lock').classList.toggle('on', !!(l && l.locked));
}
function preview() {
  let l = current();
  if (!l) return;
  let a = activeImage(),
    p = $('preview'),
    f = Math.min(1, 760 / l.w, 500 / l.h);
  p.width = Math.max(1, Math.round(l.w * f));
  p.height = Math.max(1, Math.round(l.h * f));
  let t = context(p);
  t.imageSmoothingQuality = 'high';
  t.drawImage(a.c, 0, 0, p.width, p.height);
  $('pixels').textContent = a.bounds ? sz(l.w, l.h) + ' px' : 'Empty mask';
  $('pixels').style.color = a.bounds ? '' : '#bb2737';
}
function queueRefresh() {
  clearTimeout(renderTimer);
  stackCanvas = null;
  renderTimer = setTimeout(
    () => {
      preview();
      redraw();
    },
    current().w * current().h > 2500000 ? 140 : 32
  );
}
function refresh() {
  clearTimeout(renderTimer);
  stackCanvas = null;
  let l = current();
  if (
    l &&
    !canMask(l) &&
    view !== 'all' &&
    ['erase', 'restore', 'wand', 'guide', 'sample'].includes(tool)
  )
    tool = 'pan';
  if (l?.type === 'image' && view !== 'all' && view !== 'original' && tab === 'place') tab = 'extract';
  $('none').hidden = !!l;
  $('editor').hidden = !l;
  if (l) {
    if (!isCut(l) && view === 'original' && !['box', 'ellipse', 'lasso', 'polygon'].includes(tool)) {
      view = 'all';
      tool = 'move';
      tab = 'place';
      fitView();
    }
    $('layerName').value = l.name;
    $('mode').value = l.mode;
    $('keyOptions').hidden = l.mode === 'none';
    $('key').value = hex(l.color);
    $('hex').textContent = hex(l.color);
    $('fringe').checked = l.clean;
    for (let k of ['tol', 'soft', 'shift', 'feather']) setSlide(k, l[k]);
    for (let k of ['x', 'y', 'w', 'h']) {
      let e = $('bound' + k);
      e.value = l[k];
      e.max = { x: W - l.w, y: H - l.h, w: W - l.x, h: H - l.y }[k];
    }
    $('strokeInfo').textContent = l.ops.length + ' local edit' + (l.ops.length === 1 ? '' : 's');
    $('clearStrokes').disabled = !l.ops.length;
    preview();
    $('markInfo').hidden = !l.guides.length;
    $('markInfo').textContent = guided(l)
      ? guidedCache && guidedCache.missing
        ? 'Add both green and red marks inside the crop.'
        : 'Guided mask active · ' + l.guides.length + ' marks. Use Guided → Clear to reset.'
      : 'Mark ' + (marked(l, 'keep') ? 'the background in red.' : 'the subject in green.');
  } else {
    cache = {};
    if (view !== 'all') {
      view = 'original';
      tool = 'box';
    }
  }
  rows();
  toolUI();
  inspector();
  redraw();
}
function configureSplit() {
  clearTimeout(splitTimer);
  let cfg = splitConfig;
  cfg.byRow = $('byRow').checked;
  cfg.alpha = $('splitMode').value === 'alpha';
  cfg.key = rgb($('splitKey').value);
  $('splitKey').disabled = cfg.alpha;
  $('sldiff').disabled = cfg.alpha;
  let out = groups(cfg);
  autoResult = out.found;
  let p = $('map'),
    zoom = Math.min(840 / W, 650 / H);
  p.width = Math.max(1, Math.round(W * zoom));
  p.height = Math.max(1, Math.round(H * zoom));
  let c = context(p);
  c.drawImage(source, 0, 0, p.width, p.height);
  c.lineWidth = 2;
  for (let i of autoResult) {
    let r = [i.x * zoom, i.y * zoom, i.w * zoom, i.h * zoom];
    c.fillStyle = '#2f62ff26';
    c.fillRect(...r);
    c.strokeStyle = '#3c6dff';
    c.strokeRect(...r);
  }
  let cap = 100 - ($('replace').checked ? 0 : layers.length),
    n = Math.min(cap, autoResult.length);
  $('summary').textContent =
    out.total + ' group' + (out.total === 1 ? '' : 's') + ' detected · ' + n + ' selected';
  $('splitNote').textContent =
    out.total > cap
      ? 'Only ' +
        cap +
        ' layer slots are available. Increase the gap to join close groups or filter small details.'
      : out.total < 2
        ? 'For complex photographs, draw a box and use the wand or brushes.'
        : 'Increase the gap to group nearby letters. Lower the minimum area to retain small accents.';
  $('runSplit').disabled = !n;
  $('runSplit').textContent =
    ($('replace').checked ? 'Use ' : 'Add ') + n + ' layer' + (n === 1 ? '' : 's');
}
function requestSplit() {
  clearTimeout(splitTimer);
  $('runSplit').disabled = true;
  $('summary').textContent = 'Finding groups…';
  splitTimer = setTimeout(() => {
    if ($('splitDlg').open) configureSplit();
  }, 130);
}
function openSplit() {
  let b = border(fullRect());
  $('splitMode').value = b.alpha > 0.55 ? 'alpha' : 'colour';
  $('splitKey').value = hex(b.color);
  $('replace').checked = false;
  $('byRow').checked = false;
  $('splitDlg').showModal();
  requestSplit();
}
function runSplit() {
  if (!autoResult.length) return;
  let cfg = splitConfig;
  record();
  cancelGesture();
  $('findLayer').value = '';
  if ($('replace').checked) layers = [];
  const cap = 100 - layers.length,
    group = autoResult.slice(0, cap).map((i, n) => {
      let { x, y, w, h, region } = i;
      return makeLayer(
        { x, y, w, h },
        {
          region,
          color: cfg.key,
          mode: cfg.alpha ? 'none' : 'all',
          tol: cfg.tol,
          soft: 12,
          name: 'Element ' + String(n + 1).padStart(2, '0'),
        }
      );
    });
  layers.push(...group);
  id = group[0].id;
  view = 'all';
  tool = 'move';
  tab = 'place';
  fitView();
  $('splitDlg').close();
  refresh();
  $('stack').scrollTop = 0;
  notify(group.length + ' layers created. Click a layer and choose Cutout to inspect it.');
}
function sample() {
  drawSample();
  W = source.width;
  H = source.height;
  nextId = 1;
  let layer = (x, y, w, h, name) =>
    makeLayer({ x, y, w, h }, { name, mode: 'all', color: [16, 63, 56], tol: 7, soft: 19 });
  let arr = [
    layer(125, 100, 830, 100, 'Top caption'),
    layer(104, 640, 870, 250, 'Saffron'),
    layer(220, 896, 640, 61, 'House blend'),
    layer(156, 967, 768, 65, 'Gold divider'),
    layer(174, 223, 732, 410, 'Lotus ornament'),
  ];
  fresh('Practice label', arr, arr[arr.length - 1].id, { w: W, h: H, clear: false, bg: '#103f38' });
}
function hotkey(e) {
  if (busy || document.querySelector('dialog[open]') || e.isComposing || !e.key) return;
  let k = e.key.toLowerCase(),
    mod = e.ctrlKey || e.metaKey,
    l = current();
  if (mod && ['s', 'enter'].includes(k)) {
    e.preventDefault();
    if (e.target.matches('input,textarea,select')) e.target.blur();
    $(k === 's' ? 'saveProject' : 'export').click();
    return;
  }
  if (
    e.target.tagName === 'TEXTAREA' ||
    (e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') ||
    e.target.tagName === 'SELECT'
  )
    return;
  if (mod) {
    let key = {
      z: e.shiftKey ? 'redo' : 'undo',
      y: 'redo',
      o: 'open',
      s: 'saveProject',
      d: 'dup',
      enter: 'export',
    }[k];
    if (key) {
      e.preventDefault();
      if (polygon.length && key === 'undo') undoPoint();
      else $(key).click();
    }
    return;
  }
  if (k === 'a' && !e.altKey) {
    setView('all');
    return;
  }
  if (k === 't') {
    addType();
    return;
  }
  if (k === 'm') {
    loupe = true;
    redraw();
    return;
  }
  if (k === ' ' && e.target.matches('button,[type=checkbox]')) return;
  if (k === ' ') {
    e.preventDefault();
    space = true;
    cursor(mouse);
    return;
  }
  if (k === 'escape') {
    cancelGesture();
    return;
  }
  if (k === '?' || k === 'f1') {
    e.preventDefault();
    $('help').click();
    return;
  }
  if (k === 'enter' && polygon.length) {
    e.preventDefault();
    return closePolygon();
  }
  if (k === 'backspace' && polygon.length) {
    e.preventDefault();
    return undoPoint();
  }
  if (k === 'delete' && l) {
    e.preventDefault();
    layerAction('del');
    return;
  }
  let found = toolDefs.find((t) => t[3] === k);
  if (found) {
    e.preventDefault();
    return selectTool(found[0]);
  }
  if ((k === '[' || k === ']') && tool === 'guide') {
    smartSize = clamp(smartSize + (k === '[' ? -4 : 4), 1, 230);
    toolUI();
    redraw();
    return;
  }
  if (k === '[' || k === ']') {
    brSize = clamp(brSize + (k === '[' ? -1 : 1) * (brSize <= 12 ? 1 : 5), 1, 320);
    toolUI();
    redraw();
    return;
  }
  if (['0', '1', '-', '+', '='].includes(k)) {
    e.preventDefault();
    if (k === '0') fitView();
    else zoomTo(k === '1' ? 1 : zoom * (k === '-' ? 0.8 : 1.25));
    return;
  }
  if (l && k.startsWith('arrow') && e.target.type !== 'range') {
    e.preventDefault();
    let step = e.shiftKey ? 10 : 1;
    if (view === 'all') {
      edit({
        tx: val(l, 'tx') + (k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0),
        ty: val(l, 'ty') + (k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0),
      });
      return;
    }
    if (!isCut(l)) return;
    let x = clamp(l.x + (k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0), 0, W - l.w);
    let y = clamp(l.y + (k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0), 0, H - l.h);
    if (l.x !== x || l.y !== y) edit({ x, y });
  }
}
