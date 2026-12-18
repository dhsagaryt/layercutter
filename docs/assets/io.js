'use strict';
const enc = new TextEncoder(),
  byte = (v) => Uint8Array.of(v),
  be16 = (v) => Uint8Array.of(v >> 8, v),
  be32 = (v) => Uint8Array.of(v >>> 24, v >>> 16, v >>> 8, v),
  le16 = (v) => be16(v).reverse(),
  le32 = (v) => be32(v).reverse();
function cat(arr) {
  let b = new Uint8Array(arr.reduce((n, v) => n + v.length, 0)),
    j = 0;
  for (let v of arr) {
    b.set(v, j);
    j += v.length;
  }
  return b;
}
function safeFile(s) {
  return (
    s
      .replace(/[\x00-\x1F\\/:*?"<>|]/g, '_')
      .trim()
      .slice(0, 120)
      .replace(/[. ]+$/, '') || 'Artwork'
  );
}
function stem() {
  return safeFile(filename.replace(/\.[^.]+$/, ''));
}
function saveBlob(blob, name) {
  if (!blob || !blob.size) fail('No data to save.');
  let a = node('a'),
    url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let a = i;
  for (let k = 0; k < 8; k++) a = a & 1 ? 0xedb88320 ^ (a >>> 1) : a >>> 1;
  return a >>> 0;
});
function crc(parts) {
  let c = -1;
  for (let arr of parts)
    for (let p = 0; p < arr.length; p++) c = crcTable[(c ^ arr[p]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
async function deflate(bytes) {
  if (typeof CompressionStream === 'function') {
    let stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  let parts = [Uint8Array.of(120, 1)],
    a = 1,
    b = 0;
  for (let j = 0; j < bytes.length; j += 65535) {
    let row = bytes.subarray(j, j + 65535),
      l = row.length;
    parts.push(byte(j + l === bytes.length ? 1 : 0), le16(l), le16(65535 - l), row);
    for (let v of row) {
      a = (a + v) % 65521;
      b = (b + a) % 65521;
    }
  }
  parts.push(be32((b << 16) | a));
  return cat(parts);
}
function chunk(tag, d) {
  let t = enc.encode(tag);
  return [be32(d.length), t, d, be32(crc([t, d]))];
}
async function png(pic, ppi) {
  let { data, width: w, height: h } = pic;
  for (let k = 0; k < data.length; k += 4) if (!data[k + 3]) data[k] = data[k + 1] = data[k + 2] = 0;
  let buf = new Uint8Array((w * 4 + 1) * h),
    ppm = Math.round(ppi / 0.0254);
  for (let y = 0; y < h; y++) {
    let p = y * (4 * w + 1),
      i = y * w * 4;
    buf[p++] = 1;
    for (let j = 0; j < 4 * w; j++) buf[p++] = data[i + j] - (j >= 4 ? data[i + j - 4] : 0);
  }
  let z = await deflate(buf);
  return new Blob(
    [
      Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
      ...chunk('IHDR', cat([be32(w), be32(h), Uint8Array.of(8, 6, 0, 0, 0)])),
      ...chunk('sRGB', byte(0)),
      ...chunk('pHYs', cat([be32(ppm), be32(ppm), byte(1)])),
      ...chunk('IDAT', z),
      ...chunk('IEND', new Uint8Array()),
    ],
    { type: 'image/png' }
  );
}
async function zip(entries) {
  let out = [],
    dir = [],
    offset = 0,
    len = 0;
  for (let [name, blob] of entries) {
    let b = new Uint8Array(await blob.arrayBuffer()),
      s = enc.encode(name),
      flags = [
        le16(20),
        le16(2048),
        le16(0),
        le16(0),
        le16(33),
        le32(crc([b])),
        le32(b.length),
        le32(b.length),
        le16(s.length),
        le16(0),
      ];
    out.push(le32(0x04034b50), ...flags, s, blob);
    dir.push(le32(0x02014b50), le16(20), ...flags, new Uint8Array(10), le32(offset), s);
    offset += 30 + s.length + b.length;
    len += 46 + s.length;
  }
  return new Blob(
    [
      ...out,
      ...dir,
      le32(0x06054b50),
      le32(0),
      le16(entries.length),
      le16(entries.length),
      le32(len),
      le32(offset),
      le16(0),
    ],
    { type: 'application/zip' }
  );
}
function outputSize(l, b, opt) {
  let r =
    opt.trim === 'full' && isCut(l)
      ? { x: -l.x, y: -l.y, w: W, h: H }
      : opt.trim === 'trim' && b
        ? b
        : { x: 0, y: 0, w: l.w, h: l.h };
  return { x: r.x - opt.pad, y: r.y - opt.pad, w: r.w + 2 * opt.pad, h: r.h + 2 * opt.pad };
}
function cropOut(pic, r) {
  let { x, y, w, h } = r;
  if (!x && !y && w === pic.width && h === pic.height) return pic;
  let dst = new ImageData(w, h),
    a = pic.data;
  let x0 = Math.max(0, x),
    x1 = Math.min(pic.width, x + w);
  for (let v = Math.max(0, y); v < Math.min(pic.height, y + h); v++)
    dst.data.set(
      a.subarray(4 * (v * pic.width + x0), 4 * (v * pic.width + x1)),
      4 * ((v - y) * w + x0 - x)
    );
  return dst;
}
// Separable Lanczos-3 interpolation in premultiplied alpha. Native size bypasses it.
function enlarge(pic, f) {
  if (f === 1) return pic;
  const { width: w, height: h, data: d } = pic,
    W2 = w * f,
    H2 = h * f,
    out = new ImageData(W2, H2),
    o = out.data;
  const sinc = (z) => (z === 0 ? 1 : Math.sin(Math.PI * z) / (Math.PI * z));
  function coeff(n) {
    let u = new Int32Array(n * f * 6),
      k = new Float32Array(u.length);
    for (let v = 0; v < n * f; v++) {
      let t = (v + 0.5) / f - 0.5,
        a = Math.floor(t) - 2,
        total = 0;
      for (let i = 0; i < 6; i++) {
        let j = v * 6 + i,
          dist = t - a - i;
        u[j] = clamp(a + i, 0, n - 1);
        k[j] = sinc(dist) * sinc(dist / 3);
        total += k[j];
      }
      for (let i = 0; i < 6; i++) k[v * 6 + i] /= total;
    }
    return { u, k };
  }
  let X = coeff(w),
    Y = coeff(h);
  const ring = new Map();
  function row(y) {
    if (ring.has(y)) return ring.get(y);
    let r = new Float32Array(W2 * 4);
    for (let x = 0; x < W2; x++) {
      let p = x * 4;
      for (let j = x * 6; j < x * 6 + 6; j++) {
        let q = 4 * (y * w + X.u[j]),
          a = X.k[j] * d[q + 3];
        r[p] += a * d[q];
        r[p + 1] += a * d[q + 1];
        r[p + 2] += a * d[q + 2];
        r[p + 3] += a;
      }
    }
    ring.set(y, r);
    if (ring.size > 8) ring.delete(ring.keys().next().value);
    return r;
  }
  for (let y = 0; y < H2; y++) {
    let lines = [];
    for (let j = 0; j < 6; j++) lines.push(row(Y.u[y * 6 + j]));
    for (let x = 0; x < W2; x++) {
      let i = x * 4,
        q = (y * W2 + x) * 4,
        r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let j = 0; j < 6; j++) {
        let m = lines[j],
          wt = Y.k[y * 6 + j];
        r += m[i] * wt;
        g += m[i + 1] * wt;
        b += m[i + 2] * wt;
        a += m[i + 3] * wt;
      }
      if (a > 0.5) {
        o[q] = r / a;
        o[q + 1] = g / a;
        o[q + 2] = b / a;
        o[q + 3] = a;
      }
    }
  }
  return out;
}
function guard(w, h) {
  if (w * h > 36000000 || w > 16000 || h > 16000)
    fail('This export exceeds 36 MP or 16,000 px per side. Reduce the scale or padding.');
}
async function layerPNG(l, o, mask = false, placement = null) {
  let { img, bounds } = processLayer(l);
  if (!bounds) fail('“' + l.name + '” is empty. Lower the tolerance or restore areas first.');
  let r = outputSize(l, bounds, o);
  if (placement) Object.assign(placement, r);
  guard(r.w * o.f, r.h * o.f);
  let pic = enlarge(cropOut(img, r), o.f);
  return png(mask ? alphaImage(pic) : pic, o.ppi);
}
function psdChannel(w, h, d, channel, matte = false) {
  let line = new Uint8Array(w),
    lengths = new Uint8Array(h * 2),
    buf = new Uint8Array((2 * w + 1) * h),
    ptr = 0;
  for (let y = 0; y < h; y++) {
    let start = ptr;
    if (channel < 0) line.set(d.subarray(y * w, (y + 1) * w));
    else
      for (let x = 0, i = y * w * 4; x < w; x++, i += 4)
        line[x] =
          matte && channel !== 3
            ? 255 - Math.round(((255 - d[i + channel]) * d[i + 3]) / 255)
            : d[i + channel];
    let x = 0;
    while (x < w) {
      if (x + 2 < w && line[x] === line[x + 1] && line[x] === line[x + 2]) {
        let j = x + 3;
        while (j < w && j < x + 128 && line[j] === line[x]) j++;
        buf[ptr++] = 257 - (j - x);
        buf[ptr++] = line[x];
        x = j;
      } else {
        let j = x + 1;
        while (j < w && j < x + 128 && !(j + 2 < w && line[j] === line[j + 1] && line[j] === line[j + 2]))
          j++;
        buf[ptr++] = j - x - 1;
        buf.set(line.subarray(x, j), ptr);
        ptr += j - x;
        x = j;
      }
    }
    lengths[2 * y] = (ptr - start) >> 8;
    lengths[2 * y + 1] = ptr - start;
  }
  return { lengths, bytes: new Blob([buf.subarray(0, ptr)]), size: 2 + h * 2 + ptr };
}
async function psd(o) {
  const W = scene.w,
    H = scene.h;
  let list = layersForExport();
  if (!scene.clear) list.unshift({ ...boardRect(), matte: true, visible: true, name: 'Artboard colour' });
  if (o.ref)
    list.unshift(
      Object.assign(fullRect(), { original: true, visible: false, name: 'Original reference' })
    );
  let area = list.reduce((t, l) => {
    const b = extent(l);
    guard(b.w, b.h);
    return t + b.w * b.h;
  }, 0);
  if (area > 82000000)
    fail('PSD total exceeds 82 MP. Remove large duplicate layers or untick the hidden original.');
  let merged = cv(W, H),
    mc = context(merged, { willReadFrequently: true }),
    recs = [],
    parts = [],
    length = 2;
  for (let i = 0; i < list.length; i++) {
    let l = list[i],
      { w, h, x, y } = extent(l),
      transformed = !!(l.rot || l.mirrorX || l.mirrorY || val(l, 'scale') !== 100),
      mask = o.masks && !l.original && !l.matte && canMask(l);
    status('Writing PSD layer ' + (i + 1) + ' of ' + list.length);
    await waitFrame();
    let result;
    if (l.original) result = { img: ctx.getImageData(0, 0, l.w, l.h) };
    else if (l.matte) {
      let c = cv(w, h),
        q = context(c);
      paintBoard(q);
      result = { img: q.getImageData(0, 0, w, h) };
      c.width = 1;
    } else if (transformed || l.type === 'shadow') result = psdTransformed(l, { x, y, w, h }, mask);
    else result = processLayer(l, mask);
    let d = result.img.data;

    let rect = [be32(y), be32(x), be32(y + h), be32(x + w)];
    let ch = [-1, 0, 1, 2];
    if (mask) ch.push(-2);
    let rec = [...rect, be16(ch.length)];
    for (let k of ch) {
      let a =
        k === -2
          ? psdChannel(w, h, result.mask, -1)
          : k === -1 && mask
            ? psdChannel(w, h, result.rawAlpha, -1)
            : psdChannel(w, h, d, k === -1 ? 3 : k);
      rec.push(be16(k), be32(a.size));
      parts.push(be16(1), a.lengths, a.bytes);
      length += a.size;
    }
    let title = l.name || 'Layer ' + (i + 1),
      latin = enc.encode(title.replace(/[^\x20-\x7E]/g, '_')),
      utf16 = [];
    for (let j = 0; j < title.length; j++) utf16.push(be16(title.charCodeAt(j)));
    let unicode = cat([be32(title.length), ...utf16, new Uint8Array(title.length % 2 ? 2 : 0)]);
    let extra = cat([
      ...(mask ? [be32(20), ...rect, new Uint8Array(4)] : [be32(0)]),
      be32(0),
      byte(latin.length),
      latin,
      new Uint8Array((3 - (latin.length % 4) + 4) % 4),
      enc.encode('8BIMluni'),
      be32(unicode.length),
      unicode,
      enc.encode('8BIMlyid'),
      be32(4),
      be32(i + 1),
    ]);
    let record = cat([
      ...rec,
      enc.encode('8BIM' + mixModes[val(l, 'blend')]),
      Uint8Array.of(Math.round((val(l, 'opacity') * 255) / 100), 0, l.visible ? 0 : 2, 0),
      be32(extra.length),
      extra,
    ]);
    recs.push(record);
    length += record.length;
  }
  const res = cat([
    enc.encode('8BIM'),
    be16(1005),
    be16(0),
    be32(16),
    be32(o.ppi * 65536),
    be16(1),
    be16(1),
    be32(o.ppi * 65536),
    be16(1),
    be16(1),
  ]);
  let pad = length % 2;
  length += pad;
  renderBoard(mc);
  let data = mc.getImageData(0, 0, W, H).data;
  merged.width = 1;
  let channels = [0, 1, 2, 3].map((k) => psdChannel(W, H, data, k, true));
  return new Blob(
    [
      enc.encode('8BPS'),
      be16(1),
      new Uint8Array(6),
      be16(4),
      be32(H),
      be32(W),
      be16(8),
      be16(3),
      be32(0),
      be32(res.length),
      res,
      be32(length + 8),
      be32(length),
      be16(-list.length),
      ...recs,
      ...parts,
      new Uint8Array(pad),
      be32(0),
      be16(1),
      ...channels.map((a) => a.lengths),
      ...channels.map((a) => a.bytes),
    ],
    { type: 'image/vnd.adobe.photoshop' }
  );
}
function exportSettings() {
  return {
    f: ['psd', 'svg', 'pdf', 'layoutsvg'].includes(format) ? 1 : +$('factor').value,
    aligned: format === 'zip' && $('aligned').checked,
    manifest: format === 'zip' && $('manifest').checked,
    trim: $('trim').value,
    pad: $('trim').value === 'full' ? 0 : int($('pad').value, 0, 500),
    ppi: +$('ppi').value,
    masks: $('asMasks').checked,
    ref: $('refPSD').checked,
  };
}
async function exportWork(fmt, o) {
  let l = current(),
    visible = layers.filter((x) => x.visible);
  if (!l) fail('Add a layer first.');
  if (fmt === 'svg') {
    let ink = $('svgInk').value;
    let text = silhouette(processLayer(l).img, +$('threshold').value, +$('simplify').value, ink);
    saveBlob(new Blob([text], { type: 'image/svg+xml' }), safeFile(l.name) + '.svg');
    return;
  }
  if (fmt === 'psd') {
    saveBlob(await psd(o), stem() + '.psd');
    return;
  }
  if (fmt === 'png' || fmt === 'mask') {
    saveBlob(
      await layerPNG(l, o, fmt === 'mask'),
      safeFile(l.name) + (fmt === 'mask' ? '-mask' : '') + '.png'
    );
    return;
  }
  if (!visible.length) fail('Show at least one layer first.');
  if (fmt === 'layoutsvg') {
    saveBlob(await layoutSVG(), stem() + '-layout.svg');
    return;
  }
  if (fmt === 'pdf') {
    saveBlob(await printPDF(composite(), o.ppi), stem() + '-print.pdf');
    return;
  }
  if (fmt === 'jpg' || fmt === 'webp') {
    let { w, h } = scene;
    guard(w * o.f, h * o.f);
    let c = outputBoard(o.f);
    if (fmt === 'jpg' && scene.clear) {
      let q = context(c);
      q.globalCompositeOperation = 'destination-over';
      q.fillStyle = '#ffffff';
      q.resetTransform();
      q.fillRect(0, 0, c.width, c.height);
    }
    let type = fmt === 'jpg' ? 'image/jpeg' : 'image/webp';
    let blob = await new Promise((done) => c.toBlob(done, type, +$('quality').value / 100));
    c.width = 1;
    if (!blob || blob.type !== type) fail('This browser cannot encode that format. Try PNG.');
    saveBlob(blob, stem() + '-layout.' + fmt);
    return;
  }
  if (fmt === 'stack') {
    let { w, h } = scene;
    guard(w * o.f, h * o.f);
    let c = outputBoard(o.f),
      im = context(c).getImageData(0, 0, c.width, c.height);
    c.width = 1;
    saveBlob(await png(im, o.ppi), stem() + '-composite.png');
    return;
  }
  let entries = [],
    skipped = [],
    total = 0,
    manifest = [];
  const aligned = o.aligned;
  for (let i = 0; i < visible.length; i++) {
    status('Rendering PNG ' + (i + 1) + ' of ' + visible.length);
    await waitFrame();
    let l = visible[i],
      blob;
    let placement = {};
    try {
      blob = aligned ? await positionedPNG(l, o) : await layerPNG(l, o, false, placement);
    } catch (e) {
      if (e.message.includes('is empty.')) {
        skipped.push(l.name);
        continue;
      }
      throw e;
    }
    total += blob.size;
    if (total > 400000000) fail('ZIP exceeds 400 MB. Export a smaller batch.');
    const name = String(i + 1).padStart(2, '0') + '-' + safeFile(l.name) + '.png';
    entries.push([name, blob]);
    if (o.manifest) manifest.push(handoffInfo(l, name, placement, aligned));
  }
  if (!entries.length) fail('All visible layers are empty. Restore some pixels.');
  if (skipped.length) {
    entries.push(['Skipped.txt', new Blob(['Empty layers omitted.\n' + skipped.join('\n')])]);
    notify(skipped.length + ' empty layers skipped. See Skipped.txt in the ZIP.');
  }
  if (o.manifest) {
    const info = {
      version: 1,
      unit: 'px',
      order: 'bottom to top',
      scale: o.f,
      artboard: scene,
      referenceSize: { width: W, height: H },
      mode: aligned ? 'artboard' : 'source',
      layers: manifest,
    };
    entries.push([
      'Layers.json',
      new Blob([JSON.stringify(info, null, 2)], { type: 'application/json' }),
    ]);
  }
  status('Packing ' + entries.length + ' files');
  saveBlob(await zip(entries), stem() + '-layers.zip');
}
async function projectFile() {
  let keys = Array.from(new Set(layers.filter((l) => l.type === 'image').map((l) => l.asset)));
  let bins = keys.map((k) => media.get(k));
  let doc = {
    v: 4,
    filename,
    layers: layers.slice(),
    id,
    W,
    H,
    scene,
    view,
    images: keys.map((key, i) => ({ key, w: bins[i].width, h: bins[i].height })),
  };
  let pics = await Promise.all(
    [source, ...bins].map((c) => new Promise((done) => c.toBlob(done, 'image/png')))
  );
  if (pics.some((p) => !p)) fail('Image encoding failed. Try a smaller project.');
  doc.sizes = pics.map((p) => p.size);
  validateProject(doc);
  let header = enc.encode(JSON.stringify(doc));
  if (header.length > 40000000) fail('Project metadata exceeds 40 MB. Save a smaller project.');
  return new Blob([enc.encode('LCT4'), be32(header.length), header, ...pics], {
    type: 'application/octet-stream',
  });
}
function validateProject(doc) {
  const assert = (test) => {
    if (!test) fail('Invalid or unsupported Layer Cutter project.');
  };
  const nums = (v, n) =>
    Array.isArray(v) && v.length % n === 0 && v.every((x) => Number.isFinite(x) && x >= 0 && x <= 12000);
  const color = (c) => nums(c, 3) && c.length === 3 && c.every((x) => Number.isInteger(x) && x <= 255);
  const boundInt = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  assert(
    [2, 3, 4].includes(doc.v) &&
      typeof doc.filename === 'string' &&
      doc.filename.length < 500 &&
      Array.isArray(doc.layers) &&
      doc.layers.length <= 100
  );
  assert(boundInt(doc.W, 1, 12000) && boundInt(doc.H, 1, 12000));
  requireSize(doc.W, doc.H);
  let ids = new Set();
  validateStudio(doc, assert, boundInt);
  for (let l of doc.layers) {
    assert(!Object.prototype.hasOwnProperty.call(l, '__proto__'));
    assert(
      typeof l.name === 'string' &&
        l.name.length <= 80 &&
        boundInt(l.id, 1, 1e9) &&
        !ids.has(l.id) &&
        typeof l.visible === 'boolean'
    );
    ids.add(l.id);
    if (isCut(l))
      assert(
        boundInt(l.w, 1, doc.W) &&
          boundInt(l.h, 1, doc.H) &&
          boundInt(l.x, 0, doc.W - l.w) &&
          boundInt(l.y, 0, doc.H - l.h)
      );
    assert(
      ['box', 'ellipse', 'polygon'].includes(l.kind) &&
        nums(l.pts, 2) &&
        (['edge', 'none', 'all'].includes(l.mode) ||
          (doc.v === 4 &&
            l.mode === 'ink' &&
            typeof l.foreground === 'string' &&
            /^#[a-f0-9]{6}$/i.test(l.foreground)))
    );
    if (l.shades !== undefined)
      assert(Array.isArray(l.shades) && l.shades.length <= 4 && l.shades.every(color));
    assert(
      color(l.color) &&
        boundInt(l.tol, 0, 255) &&
        boundInt(l.soft, 0, 100) &&
        boundInt(l.shift, -8, 8) &&
        boundInt(l.feather, 0, 8)
    );
    if (l.region)
      assert(
        boundInt(l.region.step, 1, 200) && nums(l.region.runs, 3) && l.region.runs.every(Number.isInteger)
      );
    assert(Array.isArray(l.ops) && !l.original && Array.isArray(l.guides));
    for (let op of l.guides)
      assert(
        ['drop', 'keep'].includes(op.type) &&
          nums(op.pts, 2) &&
          op.pts.length >= 2 &&
          boundInt(op.size, 1, 500)
      );
    for (let op of l.ops) {
      if (doc.v < 4 && op.type !== 'wand') op.build = false;
      assert(op.build === undefined || typeof op.build === 'boolean');
      if (op.type === 'wand')
        assert(
          ['add', 'remove', 'keep'].includes(op.action) &&
            boundInt(op.x, 0, (l.type === 'image' ? l.w : doc.W) - 1) &&
            boundInt(op.y, 0, (l.type === 'image' ? l.h : doc.H) - 1) &&
            boundInt(op.tol, 0, 255) &&
            color(op.color)
        );
      else
        assert(
          ['erase', 'restore'].includes(op.type) &&
            nums(op.pts, 2) &&
            boundInt(op.size, 1, 500) &&
            boundInt(op.hard, 0, 100) &&
            (op.strength === undefined || boundInt(op.strength, 1, 100))
        );
    }
  }
  assert(doc.layers.length ? ids.has(doc.id) : doc.id === null);
}
async function readProject(file) {
  let h = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (h.length !== 8 || !['LCT2', 'LCT3', 'LCT4'].includes(new TextDecoder().decode(h.slice(0, 4))))
    fail('Choose a valid Layer Cutter 2, 3 or 4 project.');
  let size = new DataView(h.buffer).getUint32(4);
  if (size > 40000000 || size + 8 >= file.size) fail('This project is damaged or too large.');
  let doc = JSON.parse(await file.slice(8, 8 + size).text());
  validateProject(doc);
  if (h[3] !== 48 + doc.v) fail('Project version mismatch.');
  if (doc.v === 2) return { doc, image: file.slice(size + 8, file.size, 'image/png') };
  let off = 8 + size,
    assets = new Map();
  let chunks = doc.sizes.map((n) => {
    let start = off;
    off += n;
    return file.slice(start, off, 'image/png');
  });
  if (off !== file.size) fail('Incomplete image data.');
  for (let i = 0; i < doc.images.length; i++) {
    let item = doc.images[i];
    await checkPNG(chunks[i + 1], item.w, item.h);
    let c = await bitmapCanvas(chunks[i + 1]);
    assets.set(item.key, c);
  }
  return { doc, image: chunks[0], assets };
}
function confirmReplace() {
  return !dirty || confirm('Replace the current image and edits? Cancel to save a project first.');
}
async function openFile(file) {
  if (!file || busy) return;
  if (!/\.layercut$/i.test(file.name) && !/^image\/(png|jpeg|webp)$/.test(file.type))
    return notify('Open a PNG, JPG, WebP or .layercut project.');
  if (!confirmReplace()) return;
  await work('Opening artwork…', async () => {
    let { doc, image, assets } = /\.layercut$/i.test(file.name)
      ? await readProject(file)
      : { doc: null, image: file };
    if (doc) await checkPNG(image, doc.W, doc.H);
    let im;
    try {
      im = await createImageBitmap(image);
    } catch (e) {
      fail('Unable to decode the image. Try another PNG or JPG.');
    }
    try {
      requireSize(im.width, im.height);
      if (doc && (im.width !== doc.W || im.height !== doc.H))
        fail('Project dimensions do not match its image.');
      source.width = im.width;
      source.height = im.height;
      ctx.drawImage(im, 0, 0);
      if (doc) fresh(doc.filename, doc.layers, doc.id, doc.scene, assets, doc.view);
      else fresh((file.name || 'Pasted image').slice(0, 490));
    } finally {
      im.close();
    }
  });
}
