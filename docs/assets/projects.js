// LCT4 stores a UTF-8 header and individual lossless PNG streams.
function validateStudio(doc, ok, integer) {
  const colour = (s) => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);
  const within = (k, a, b, l) => l[k] === undefined || integer(l[k], a, b);
  const keys = new Map();
  let pixels = 0;
  if (doc.v >= 3) {
    const s = doc.scene;
    ok(
      s &&
        integer(s.w, 1, 12000) &&
        integer(s.h, 1, 12000) &&
        colour(s.bg) &&
        typeof s.clear === 'boolean'
    );
    requireSize(s.w, s.h);
    ok(['original', 'cutout', 'mask', 'all'].includes(doc.view));
    ok(
      Array.isArray(doc.images) &&
        doc.images.length <= 100 &&
        Array.isArray(doc.sizes) &&
        doc.sizes.length === doc.images.length + 1 &&
        doc.sizes.every((n) => integer(n, 1, 200000000))
    );
    for (let item of doc.images) {
      ok(
        integer(item.key, 1, 1e9) &&
          !keys.has(item.key) &&
          integer(item.w, 1, 12000) &&
          integer(item.h, 1, 12000)
      );
      requireSize(item.w, item.h);
      pixels += item.w * item.h;
      keys.set(item.key, item);
    }
    ok(pixels <= 48000000);
  } else {
    ok(!doc.scene && !doc.images && doc.view === undefined);
  }

  for (let l of doc.layers) {
    ok(
      l &&
        typeof l === 'object' &&
        ['cut', 'shape', 'text', 'image'].includes(val(l, 'type')) &&
        !l.matte &&
        (!l.type || doc.v >= 3)
    );
    for (let [k, a, b] of [
      ['guidance', 0, 100],
      ['rot', -360, 360],
      ['tx', -50000, 50000],
      ['ty', -50000, 50000],
      ['scale', 1, 2000],
      ['opacity', 0, 100],
      ['bright', -100, 100],
      ['contrast', -100, 100],
      ['saturate', -100, 200],
      ['tint', 0, 100],
      ['debris', 0, 1000],
      ['hardEdge', 0, 100],
    ])
      ok(within(k, a, b, l));
    ok(
      typeof val(l, 'blend') === 'string' &&
        Object.prototype.hasOwnProperty.call(mixModes, val(l, 'blend')) &&
        colour(val(l, 'ink'))
    );
    for (let k of ['mirrorX', 'mirrorY', 'locked', 'inverse', 'outlineOnly'])
      ok(l[k] === undefined || typeof l[k] === 'boolean');
    ok(l.drop === undefined || typeof l.drop === 'boolean');
    ok(
      within('dropX', -2000, 2000, l) &&
        within('dropY', -2000, 2000, l) &&
        within('dropBlur', 0, 80, l) &&
        within('dropAlpha', 0, 100, l)
    );
    ok(l.dropColour === undefined || colour(l.dropColour));
    if (l.foreground !== undefined) ok(colour(l.foreground));
    if (l.ai) {
      let refW = l.type === 'image' ? l.w : doc.W,
        refH = l.type === 'image' ? l.h : doc.H;
      let a = l.ai;
      ok(
        integer(a.x, 0, refW) &&
          integer(a.y, 0, refH) &&
          integer(a.w, 1, refW - a.x) &&
          integer(a.h, 1, refH - a.y) &&
          typeof a.data === 'string' &&
          a.data.length === 136536 &&
          atob(a.data).length === 102400
      );
    }
    if (isCut(l)) continue;
    ok(
      l.x === 0 &&
        l.y === 0 &&
        integer(l.w, 1, 12000) &&
        integer(l.h, 1, 12000) &&
        colour(l.fill) &&
        (!l.ai || l.type === 'image')
    );
    requireSize(l.w, l.h);
    if (l.type === 'image') {
      let i = keys.get(l.asset);
      ok(i && i.w === l.w && i.h === l.h);
    }
    if (l.type === 'shape')
      ok(
        ['star', 'ellipse', 'rect', 'seal', 'diamond'].includes(l.form) &&
          colour(l.line) &&
          integer(l.linewidth, 0, 500) &&
          integer(l.radius, 0, 6000)
      );
    if (l.type === 'text')
      ok(
        fonts.includes(l.face) &&
          typeof l.text === 'string' &&
          l.text.length <= 2000 &&
          integer(l.size, 1, 1200) &&
          integer(l.leading, 50, 300) &&
          ['left', 'center', 'right'].includes(l.justify)
      );
  }
}
async function checkPNG(blob, w, h) {
  const bytes = await blob.slice(0, 24).arrayBuffer(),
    view = new DataView(bytes);
  if (
    bytes.byteLength !== 24 ||
    view.getUint32(0) !== 0x89504e47 ||
    view.getUint32(4) !== 0x0d0a1a0a ||
    view.getUint32(12) !== 0x49484452 ||
    view.getUint32(16) !== w ||
    view.getUint32(20) !== h
  )
    fail('Source dimensions do not match the project.');
}
async function bitmapCanvas(file) {
  let bitmap = await createImageBitmap(file);
  try {
    requireSize(bitmap.width, bitmap.height);
    let c = cv(bitmap.width, bitmap.height);
    context(c, { willReadFrequently: true }).drawImage(bitmap, 0, 0);
    return c;
  } finally {
    bitmap.close();
  }
}
function freeUnusedPhotos() {
  const keys = new Set();
  for (let s of [snapshot(), ...historyBack, ...historyForward])
    for (let l of s.layers) if (l.asset) keys.add(l.asset);
  for (let k of media.keys()) if (!keys.has(k)) media.delete(k);
}
async function placePhotos(files) {
  if (!files.length) return;
  await work('Placing images…', async () => {
    if (layers.length + files.length > 100) fail('Select fewer images. The layer limit is 100.');
    freeUnusedPhotos();
    let count = 0,
      items = [],
      key = 1;
    for (let [k, c] of media) {
      count += c.width * c.height;
      key = Math.max(k + 1, key);
    }
    for (let file of files) {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) fail('Place PNG, JPG or WebP images.');
      let c = await bitmapCanvas(file);
      count += c.width * c.height;
      if (count > 48000000)
        fail(
          'The total size of placed pictures and undo copies exceeds 48 MP. Save, reopen or reduce the size.'
        );
      items.push({ c, name: file.name.slice(0, 78) });
    }
    for (let { c, name } of items) {
      let scale = int(Math.min(1, (0.85 * scene.w) / c.width, (0.85 * scene.h) / c.height) * 100, 1, 100);
      media.set(key, c);
      addArtwork({ type: 'image', asset: key++, w: c.width, h: c.height, name, scale });
    }
  });
}
// One opt-in recovery slot per project URL. Explicit downloads are independent.
let pendingSave = 0,
  revision = 0,
  recoverEnabled = false,
  dbLink = null,
  movingRow = null;
function draftKey() {
  return location.pathname.replace(/index\.html$/, '');
}
function db() {
  if (!dbLink)
    dbLink = new Promise((resolve, reject) => {
      let req = indexedDB.open('LayerCutter-3', 1);
      req.onerror = () => reject(req.error);
      req.onupgradeneeded = () => req.result.createObjectStore('drafts');
      req.onsuccess = () => resolve(req.result);
    });
  return dbLink;
}
async function draftOp(method, entry) {
  let data = await db();
  return new Promise((resolve, reject) => {
    let tx = data.transaction('drafts', method === 'get' ? 'readonly' : 'readwrite'),
      store = tx.objectStore('drafts');
    let result = method === 'put' ? store.put(entry, draftKey()) : store[method](draftKey());
    tx.oncomplete = () => resolve(result.result);
    tx.onabort = tx.onerror = () => reject(tx.error || new Error('Storage is unavailable'));
  });
}
function updateRecovery(msg) {
  $('recoveryStatus').textContent = msg;
  $('recovery').title = msg + ' · Local recovery';
  $('recovery').classList.toggle('savingOn', recoverEnabled);
}
function resetSession() {
  clearTimeout(pendingSave);
  revision++;
  $('findLayer').value = '';
  movingRow = null;
}
function queueDraft() {
  if (!recoverEnabled) return;
  let n = ++revision;
  clearTimeout(pendingSave);
  updateRecovery('Waiting for a pause in edits…');
  pendingSave = setTimeout(async () => {
    if (n !== revision || !recoverEnabled) return;
    if (activeDrag || busy || tempEdit) {
      queueDraft();
      return;
    }
    try {
      let blob = await projectFile();
      if (n !== revision || !recoverEnabled) return;
      let time = Date.now();
      await draftOp('put', { blob, name: filename, time });
      updateRecovery('Last recovery copy saved at ' + new Date(time).toLocaleTimeString());
    } catch (e) {
      updateRecovery('Recovery failed. Save a project to disk.');
      notify('Recovery storage unavailable. Use Save project.');
    }
  }, 1700);
}
async function showRecovery() {
  $('autoSave').checked = recoverEnabled;
  $('recoverOpen').disabled = $('recoverClear').disabled = true;
  $('draftDetail').textContent = 'Checking this browser…';
  $('draftDlg').showModal();
  try {
    let state = await draftOp('get');
    $('draftDetail').textContent = state
      ? state.name +
        ' · ' +
        new Date(state.time).toLocaleString() +
        ' · ' +
        (state.blob.size / 1048576).toFixed(1) +
        ' MB'
      : 'No recovery copy saved on this device.';
    $('recoverOpen').disabled = $('recoverClear').disabled = !state;
    $('recoverOpen').onclick = () => {
      $('draftDlg').close();
      openFile(new File([state.blob], 'Recovery.layercut'));
    };
  } catch (e) {
    $('draftDetail').textContent = 'Storage unavailable. Use Save project instead.';
    $('autoSave').disabled = true;
  }
}
async function setAuto(on) {
  recoverEnabled = on;
  $('autoSave').checked = on;
  try {
    localStorage.setItem('layercut.recovery' + draftKey(), on ? 'on' : 'off');
  } catch (e) {}
  updateRecovery(on ? 'Recovery enabled on this browser' : 'Automatic recovery is off');
  if (on && dirty) queueDraft();
  if (!on) {
    clearTimeout(pendingSave);
    revision++;
  }
}
function setupRecovery() {
  let on = false;
  try {
    on = localStorage.getItem('layercut.recovery' + draftKey()) === 'on';
  } catch (e) {}
  recoverEnabled = on;
  updateRecovery(on ? 'Recovery enabled on this browser' : 'Automatic recovery is off');
  $('recovery').onclick = showRecovery;
  $('autoSave').onchange = (e) => setAuto(e.target.checked);
  $('recoverClear').onclick = async () => {
    if (!confirm('Delete the recovery copy in this browser and turn recovery off?')) return;
    try {
      await setAuto(false);
      await draftOp('delete');
      $('recoverClear').disabled = $('recoverOpen').disabled = true;
      $('draftDetail').textContent = 'Recovery copy deleted.';
    } catch (e) {
      notify('Could not clear recovery.');
    }
  };
  // Qt WebEngine 5.x can terminate during service-worker installation in embedded previews.
  const oldQt = /QtWebEngine\/5\./.test(navigator.userAgent);
  if (
    !oldQt &&
    location.protocol !== 'file:' &&
    'serviceWorker' in navigator &&
    APP.cache &&
    window.isSecureContext
  ) {
    navigator.serviceWorker
      .register('./sw.js')
      .catch(() => notify('Offline caching is unavailable. The editor still works online.'));
  }
}
