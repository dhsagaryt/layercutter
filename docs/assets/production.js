// Single-page RGB PDF. White paper, lossless pixels, precise MediaBox.
async function printPDF(c, ppi) {
  const w = c.width,
    h = c.height,
    pw = +((72 * w) / ppi).toFixed(5),
    ph = +((72 * h) / ppi).toFixed(5);
  let q = context(c);
  q.save();
  q.globalCompositeOperation = 'destination-over';
  q.fillStyle = '#ffffff';
  q.fillRect(0, 0, w, h);
  q.restore();
  let pix = q.getImageData(0, 0, w, h).data,
    bytes = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; i < pix.length; i += 4) {
    bytes[j++] = pix[i];
    bytes[j++] = pix[i + 1];
    bytes[j++] = pix[i + 2];
  }
  let stream = await deflate(bytes);
  const commands = 'q\n' + pw + ' 0 0 ' + ph + ' 0 0 cm\n/Art Do\nQ\n';
  let pieces = [],
    offset = [0],
    at = 0;
  function push(v) {
    let d = typeof v === 'string' ? enc.encode(v) : v;
    pieces.push(d);
    at += d.length;
  }
  function object(i, ...parts) {
    offset[i] = at;
    push(i + ' 0 obj\n');
    parts.forEach(push);
    push('\nendobj\n');
  }
  push('%PDF-1.4\n%');
  push(new Uint8Array([200, 201, 202, 203, 10]));
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(
    3,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
      pw +
      ' ' +
      ph +
      '] /Resources << /XObject << /Art 4 0 R >> >> /Contents 5 0 R >>'
  );
  object(
    4,
    '<< /Type /XObject /Subtype /Image /Width ' +
      w +
      ' /Height ' +
      h +
      ' /BitsPerComponent 8 /ColorSpace /DeviceRGB /Filter /FlateDecode /Length ' +
      stream.length +
      ' >>\nstream\n',
    stream,
    '\nendstream'
  );
  object(5, '<< /Length ' + commands.length + ' >>\nstream\n', commands, 'endstream');
  const xref = at;
  push('xref\n0 6\n0000000000 65535 f \n');
  for (let i = 1; i <= 5; i++) push(String(offset[i]).padStart(10, '0') + ' 00000 n \n');
  push('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return new Blob(pieces, { type: 'application/pdf' });
}
let compare = false,
  divider = 50,
  queueFiles = [],
  batchSample = null,
  stopBatch = false;
function compareUI(c) {
  if (view !== 'cutout' || !canMask(current())) return;
  let b = node('button', compare ? 'activeMode' : '', 'Compare');
  b.title = 'Compare with source pixels';
  b.onclick = () => {
    compare = !compare;
    toolUI();
    redraw();
  };
  c.append(b);
  if (!compare) return;
  let r = node('input');
  r.type = 'range';
  r.min = 0;
  r.max = 100;
  r.value = divider;
  r.setAttribute('aria-label', 'Before and after divider');
  r.oninput = () => {
    divider = +r.value;
    redraw();
  };
  c.append(r);
}
function paintCompare(l, b) {
  if (!compare || view !== 'cutout' || !canMask(l)) return;
  g.save();
  let width = (b.w * divider) / 100;
  g.beginPath();
  g.rect(b.x, b.y, width, b.h);
  g.clip();
  g.drawImage(originalFor(l), l.x, l.y, l.w, l.h, b.x, b.y, b.w, b.h);
  g.restore();
  g.save();
  g.fillStyle = '#2e57e6';
  g.fillRect(b.x + width - 1, b.y, 2, b.h);
  g.restore();
}
function batchOptions() {
  return {
    canvas: $('batchCanvas').value ? $('batchCanvas').value.split(',').map(Number) : null,
    background: $('batchBack').value === 'custom' ? $('batchBg').value : $('batchBack').value,
    guess: $('batchGuess').checked,
    colour: rgb($('batchColour').value),
    mode: $('batchMode').value,
    tol: +$('batchTolerance').value,
    soft: +$('batchSoft').value,
    trim: $('batchTrim').checked,
    pad: int($('batchPad').value, 0, 500),
    ppi: +$('ppi').value,
    fringe: $('batchFringe').checked,
  };
}
function extractBatchItem(c, o, ai = null) {
  let w = c.width,
    h = c.height,
    q = context(c, { willReadFrequently: true }),
    img = q.getImageData(0, 0, w, h),
    d = img.data;
  let guess = border({ x: 0, y: 0, w, h }, q),
    key = o.guess ? guess.color : o.colour;
  if (ai) {
    let a = new Uint8Array(w * h).fill(255);
    applyAI({ ai, x: 0, y: 0, w, h }, a, d, c);
    for (let i = 0; i < a.length; i++) d[i * 4 + 3] = Math.round((d[i * 4 + 3] * a[i]) / 255);
  } else if (o.mode !== 'none' && o.mode !== 'ai' && (!o.guess || guess.alpha < 0.75)) {
    let m = colourMask(d, w, h, key, o.tol, o.soft, o.mode === 'edge');
    if (o.fringe) decontaminate(d, m, w, h, key);
    for (let i = 0; i < m.length; i++) d[i * 4 + 3] = Math.round((d[i * 4 + 3] * m[i]) / 255);
  }
  let r = 0,
    b = 0,
    x = w,
    y = h;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      if (d[4 * (j * w + i) + 3]) {
        x = Math.min(i, x);
        y = Math.min(j, y);
        r = Math.max(r, i + 1);
        b = Math.max(b, j + 1);
      }
  if (r === 0) return null;
  if (!o.trim) {
    x = y = 0;
    r = w;
    b = h;
  }
  const sw = r - x,
    sh = b - y;
  if (!o.canvas && !o.background) {
    const rect = { x: x - o.pad, y: y - o.pad, w: sw + 2 * o.pad, h: sh + 2 * o.pad };
    guard(rect.w, rect.h);
    return cropOut(img, rect);
  }
  const [width, height] = o.canvas || [sw + 2 * o.pad, sh + 2 * o.pad];
  guard(width, height);
  const ratio = Math.min((width - 2 * o.pad) / sw, (height - 2 * o.pad) / sh);
  if (!(ratio > 0)) fail('Reduce the padding to fit this canvas.');
  const dw = Math.max(1, Math.round(sw * ratio)),
    dh = Math.max(1, Math.round(sh * ratio));
  const sprite = asCanvas(cropOut(img, { x, y, w: sw, h: sh })),
    dest = cv(width, height),
    out = context(dest, { willReadFrequently: true });
  if (o.background) {
    out.fillStyle = o.background;
    out.fillRect(0, 0, width, height);
  }
  out.imageSmoothingEnabled = true;
  out.imageSmoothingQuality = 'high';
  out.drawImage(sprite, Math.floor((width - dw) / 2), Math.floor((height - dh) / 2), dw, dh);
  const framed = out.getImageData(0, 0, width, height);
  sprite.width = dest.width = 1;
  return framed;
}
let previewScale = 1;
function batchMessage(msg = '') {
  $('batchError').hidden = !msg;
  $('batchError').textContent = msg;
  if (msg) $('batchError').scrollIntoView({ block: 'nearest' });
}
function showBatch(img, caption) {
  const c = $('batchPreview');
  c.width = c.height = 1;
  if (img) {
    let ratio = Math.min(1, 880 / img.width, 540 / img.height);
    c.width = Math.max(1, Math.round(img.width * ratio));
    c.height = Math.max(1, Math.round(img.height * ratio));
    let src = asCanvas(img),
      q = context(c);
    q.imageSmoothingQuality = 'high';
    q.drawImage(src, 0, 0, c.width, c.height);
    src.width = 1;
  }
  $('batchPreviewLabel').textContent = img
    ? caption
    : 'The first cutout is empty. Check the removal settings.';
}
function previewBatch() {
  const o = batchOptions();
  const managed = ['ai', 'none'].includes(o.mode);
  for (let k of ['batchColour', 'batchGuess', 'batchTolerance', 'batchSoft', 'batchFringe'])
    $(k).disabled = managed;
  $('batchColour').disabled = o.guess || managed;
  $('batchBg').hidden = $('batchBack').value !== 'custom';
  $('batchTolLabel').textContent = 'Tolerance · ' + o.tol;
  $('batchSoftLabel').textContent = 'Transition · ' + o.soft;
  $('batchFitHelp').textContent = o.canvas
    ? 'Centres each cutout within the padding. Small images may be enlarged.'
    : 'Native size keeps the original pixels and adds padding outside the cutout.';
  if (!batchSample) return;
  batchMessage();
  let factor = o.canvas ? Math.min(1, 540 / Math.max(...o.canvas)) : previewScale;
  let cfg = {
    ...o,
    pad: Math.round(o.pad * factor),
    canvas: o.canvas ? o.canvas.map((v) => Math.round(v * factor)) : null,
  };
  let img = extractBatchItem(batchSample, cfg);
  showBatch(
    img,
    o.mode === 'ai'
      ? 'Before AI removal. Check the first cutout to run the model.'
      : 'Quick preview · scaled. Check the first cutout for the final crop.'
  );
}
async function batchTask(stage, fn) {
  if (busy) return;
  let controls = all('#batchDlg button,#batchDlg input,#batchDlg select').filter((el) => !el.disabled);
  controls.forEach((el) => (el.disabled = true));
  $('batchDlg').oncancel = (e) => e.preventDefault();
  batchMessage();
  $('batchPreviewLabel').textContent = stage;
  try {
    await work(stage, async () => {
      try {
        await fn();
      } catch (e) {
        batchMessage(e.message || 'Could not preview this file.');
        $('batchPreviewLabel').textContent = 'Preview unavailable.';
      }
    });
  } finally {
    controls.forEach((el) => (el.disabled = false));
    $('batchDlg').oncancel = null;
    $('runBatch').disabled = !queueFiles.length;
  }
}
async function checkFirst() {
  if (!queueFiles.length) return;
  const opt = batchOptions();
  await batchTask('Processing the first image…', async () => {
    let c = await bitmapCanvas(queueFiles[0]);
    try {
      let m = null;
      if (opt.mode === 'ai') {
        await initModel();
        m = await estimateSubject(c, { x: 0, y: 0, w: c.width, h: c.height });
      }
      const result = extractBatchItem(c, opt, m);
      showBatch(
        result,
        result ? 'Export preview · ' + sz(result.width, result.height) + ' · first file' : ''
      );
    } finally {
      c.width = 1;
    }
  });
}
function resetBatch() {
  queueFiles = [];
  if (batchSample) batchSample.width = 1;
  batchSample = null;
  $('batchPeek').hidden = true;
  $('batchTitle').textContent = 'No files selected';
  $('runBatch').disabled = true;
  $('batchPreview').width = 1;
  batchMessage();
}
async function chooseBatch(e) {
  const files = Array.from(e.target.files);
  e.target.value = '';
  if (!files.length || busy) return;
  resetBatch();
  if (files.length > 50 || files.some((f) => !/^image\/(jpeg|png|webp)$/.test(f.type)))
    return batchMessage('Select up to 50 PNG, JPG or WebP files.');
  await batchTask('Reading first image…', async () => {
    const first = await bitmapCanvas(files[0]);
    const z = (previewScale = Math.min(1, 600 / first.width, 360 / first.height));
    batchSample = cv(Math.max(1, Math.round(first.width * z)), Math.max(1, Math.round(first.height * z)));
    context(batchSample, { willReadFrequently: true }).drawImage(
      first,
      0,
      0,
      batchSample.width,
      batchSample.height
    );
    first.width = 1;
    queueFiles = files;
    $('batchTitle').textContent = files.length + ' file' + (files.length === 1 ? '' : 's') + ' selected';
    $('batchPeek').hidden = false;
  });
  if (queueFiles === files) previewBatch();
}
async function batchJob() {
  let files = queueFiles.slice(),
    o = batchOptions();
  if (!files.length || busy) return;
  $('batchDlg').close();
  stopBatch = false;
  $('stopBatch').hidden = false;
  await work('Preparing batch…', async () => {
    let items = [],
      notes = [],
      size = 0;
    if (o.mode === 'ai') {
      status('Loading local subject model…');
      await initModel();
    }
    for (let i = 0; i < files.length; i++) {
      if (stopBatch) break;
      let f = files[i];
      status('Processing ' + (i + 1) + ' of ' + files.length);
      await waitFrame();
      if (stopBatch) break;
      try {
        let c = await bitmapCanvas(f),
          mask =
            o.mode === 'ai' ? await estimateSubject(c, { x: 0, y: 0, w: c.width, h: c.height }) : null,
          image = extractBatchItem(c, o, mask);
        c.width = 1;
        if (!image) throw Error('Empty cutout');
        let blob = await png(image, o.ppi);
        size += blob.size;
        if (size > 400000000) fail('Batch exceeds 400 MB. Choose fewer images.');
        items.push([
          String(i + 1).padStart(2, '0') + '-' + safeFile(f.name.replace(/\.[^.]+$/, '')) + '.png',
          blob,
        ]);
      } catch (e) {
        if (size > 400000000) throw e;
        notes.push(f.name + ' — ' + e.message);
      }
    }
    if (stopBatch) {
      notify('Batch cancelled. Your open design is unchanged.');
      return;
    }
    if (!items.length) fail('No cutouts exported. ' + (notes[0] || 'Try reducing the tolerance.'));
    let total = items.length;
    if (notes.length) items.push(['Skipped.txt', new Blob([notes.join('\n')], { type: 'text/plain' })]);
    status('Packing batch…');
    let result = await zip(items);
    if (!stopBatch) {
      saveBlob(result, 'Cutouts-' + total + '.zip');
      notify(
        total +
          ' cutouts prepared. ' +
          (notes.length ? notes.length + ' skipped. See Skipped.txt inside the ZIP.' : '')
      );
    }
  });
  $('stopBatch').hidden = true;
}
function productionSetup() {
  if (canUseAI()) $('batchMode').add(new Option('AI subject · on device', 'ai'));
  $('batch').onclick = () => {
    batchMessage();
    $('batchDlg').showModal();
    $('batchDlg').scrollTop = 0;
  };
  $('batchSee').onclick = checkFirst;
  $('addBatch').onclick = () => $('batchFiles').click();
  $('batchFiles').onchange = chooseBatch;
  $('stopBatch').onclick = () => {
    stopBatch = true;
    status('Stopping after this file…');
  };
  $('runBatch').onclick = batchJob;
  $('batchDlg').onclose = resetBatch;
  all('#batchDlg input:not([type=file]),#batchDlg select').forEach((e) => (e.oninput = previewBatch));
  previewBatch();
}
