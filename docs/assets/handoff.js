'use strict';
// Layout effects are separate from source masks, so brush corrections stay editable.
const shadowDefaults = {
  drop: false,
  dropX: 4,
  dropY: 10,
  dropBlur: 12,
  dropAlpha: 35,
  dropColour: '#132235',
};
const fxValue = (l, k) => l[k] ?? shadowDefaults[k];
let fxPool = new WeakMap();
function shadowSpec(l) {
  const pad = 2 * fxValue(l, 'dropBlur') + 1;
  return {
    type: 'shadow',
    name: ('Shadow · ' + l.name).slice(0, 80),
    owner: l,
    visible: l.visible,
    x: l.x - pad,
    y: l.y - pad,
    w: l.w + 2 * pad,
    h: l.h + 2 * pad,
    rot: val(l, 'rot'),
    scale: val(l, 'scale'),
    mirrorX: !!l.mirrorX,
    mirrorY: !!l.mirrorY,
    tx: val(l, 'tx') + fxValue(l, 'dropX'),
    ty: val(l, 'ty') + fxValue(l, 'dropY'),
    opacity: (val(l, 'opacity') * fxValue(l, 'dropAlpha')) / 100,
    blend: 'source-over',
    pad,
  };
}
function shadowBitmap(spec, img) {
  const l = spec.owner,
    { w, h, pad } = spec,
    blur = fxValue(l, 'dropBlur'),
    colour = fxValue(l, 'dropColour');
  let known = fxPool.get(img);
  if (known && known.blur === blur && known.colour === colour) return known.canvas;
  // Render a shadow only, keeping the caster to the left of this local surface.
  const c = cv(w, h),
    q = context(c);
  q.shadowColor = colour;
  q.shadowBlur = blur;
  q.shadowOffsetX = w + pad;
  q.shadowOffsetY = 0;
  q.drawImage(img, -w, pad);
  fxPool.set(img, { blur, colour, canvas: c });
  return c;
}
function layoutPaint(q, l, img) {
  if (l.drop && fxValue(l, 'dropAlpha') > 0) {
    let shadow = shadowSpec(l);
    place(q, shadow, shadowBitmap(shadow, img));
  }
  place(q, l, img);
}
function layersForExport() {
  return layers.flatMap((l) => (l.drop && fxValue(l, 'dropAlpha') > 0 ? [shadowSpec(l), l] : [l]));
}
function setupEffects() {
  $('enableDrop').onchange = (e) => edit({ drop: e.target.checked });
  $('dropColour').onchange = (e) => edit({ dropColour: e.target.value });
  for (let k of ['dropX', 'dropY'])
    $(k).onchange = (e) => edit({ [k]: int(e.target.value, -2000, 2000) });
  slider('dropSliders', 'dropBlur', 'Blur', 0, 80, ' px');
  slider('dropSliders', 'dropAlpha', 'Shadow opacity', 0, 100, '%');
  $('resetDrop').onclick = () => edit({ ...shadowDefaults, drop: true });
}
function effectsUI(l) {
  $('enableDrop').checked = !!l.drop;
  $('effectOptions').hidden = !l.drop;
  for (let k of ['dropColour', 'dropX', 'dropY']) $(k).value = fxValue(l, k);
  for (let k of ['dropBlur', 'dropAlpha']) setSlide(k, fxValue(l, k));
}
function psdTransformed(l, r, mask) {
  const { x, y, w, h } = r,
    c = cv(w, h),
    q = context(c, { willReadFrequently: true });
  q.imageSmoothingQuality = 'high';
  q.translate(-x, -y);
  const placed = l.type === 'shadow' ? shadowBitmap(l, raster(l.owner)) : raster(l);
  place(q, l, placed, true);
  const img = q.getImageData(0, 0, w, h);
  if (!mask) {
    c.width = 1;
    return { img };
  }
  // Recover the transformed source for fully hidden areas. Project visible
  // alpha relative to its transformed source alpha to avoid softening twice.
  const raw = processLayer(l, true);
  for (let i = 0; i < raw.rawAlpha.length; i++) raw.img.data[i * 4 + 3] = raw.rawAlpha[i];
  const original = asCanvas(raw.img);
  q.clearRect(x, y, w, h);
  place(q, l, original, true);
  original.width = 1;
  const all = q.getImageData(0, 0, w, h).data;
  c.width = 1;
  const rawAlpha = new Uint8Array(w * h),
    matte = new Uint8Array(w * h),
    d = img.data;
  for (let i = 0, p = 0; i < rawAlpha.length; i++, p += 4) {
    let opacity = (rawAlpha[i] = Math.max(all[p + 3], d[p + 3]));
    matte[i] = opacity ? Math.round((255 * d[p + 3]) / opacity) : 0;
    if (!d[p + 3] && opacity) {
      d[p] = all[p];
      d[p + 1] = all[p + 1];
      d[p + 2] = all[p + 2];
    }
  }
  return { img, rawAlpha, mask: matte };
}
function xmlValue(v) {
  return String(v)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]
    );
}
function paintedColour(l, v) {
  const d = new Uint8ClampedArray([...rgb(v), 255]);
  grade(l, d);
  return hex(Array.from(d).slice(0, 3));
}
function vectorShape(l) {
  const { w, h } = l,
    a = Math.min(l.linewidth / 2, w / 2 - 0.1, h / 2 - 0.1),
    r = Math.min(l.radius, w / 2 - a, h / 2 - a);
  let style =
    ' fill="' +
    (l.outlineOnly ? 'none' : paintedColour(l, l.fill)) +
    '" stroke="' +
    (l.linewidth ? paintedColour(l, l.line) : 'none') +
    '" stroke-width="' +
    l.linewidth +
    '" stroke-linejoin="round"';
  if (l.form === 'rect')
    return (
      '<rect x="' +
      a +
      '" y="' +
      a +
      '" width="' +
      (w - 2 * a) +
      '" height="' +
      (h - 2 * a) +
      '" rx="' +
      r +
      '"' +
      style +
      '/>'
    );
  if (l.form === 'ellipse')
    return (
      '<ellipse cx="' +
      w / 2 +
      '" cy="' +
      h / 2 +
      '" rx="' +
      (w / 2 - a) +
      '" ry="' +
      (h / 2 - a) +
      '"' +
      style +
      '/>'
    );
  const n = l.form === 'diamond' ? 4 : l.form === 'seal' ? 48 : 10,
    points = [];
  for (let i = 0; i < n; i++) {
    let theta = (2 * Math.PI * i) / n,
      z = i % 2 && n > 4 ? (n === 10 ? 0.48 : 0.87) : 1;
    points.push(
      [w / 2 + (w / 2 - a) * Math.sin(theta) * z, h / 2 - (h / 2 - a) * Math.cos(theta) * z]
        .map((x) => +x.toFixed(4))
        .join(',')
    );
  }
  return '<polygon points="' + points.join(' ') + '"' + style + '/>';
}
function vectorText(l) {
  const { w, h } = l,
    lines = l.text.split('\n'),
    x = l.justify === 'center' ? w / 2 : l.justify === 'left' ? l.size * 0.225 : w - l.size * 0.225;
  let q = context(cv());
  q.font = fontSpec(l);
  q.textBaseline = 'alphabetic';
  let base = q.measureText('Hg');
  q.textBaseline = 'middle';
  let shift = base.actualBoundingBoxAscent - q.measureText('Hg').actualBoundingBoxAscent;
  if (!Number.isFinite(shift)) shift = 0.34 * l.size;
  const anchor = { left: 'start', center: 'middle', right: 'end' }[l.justify];
  const spans = lines
    .map((s, i) => {
      let y = h / 2 + ((i - (lines.length - 1) / 2) * l.size * l.leading) / 100 + shift;
      return '<tspan x="' + x + '" y="' + y + '">' + xmlValue(s) + '</tspan>';
    })
    .join('');
  return (
    '<text xml:space="preserve" text-anchor="' +
    anchor +
    '" fill="' +
    paintedColour(l, l.fill) +
    '" font-family="' +
    xmlValue(l.face) +
    ', sans-serif" font-size="' +
    l.size +
    '" font-style="' +
    (l.italic ? 'italic' : 'normal') +
    '" font-weight="' +
    (l.bold ? 700 : 400) +
    '">' +
    spans +
    '</text>'
  );
}
async function layoutSVG() {
  const { w, h } = scene,
    visible = layersForExport().filter((l) => l.visible && val(l, 'opacity') > 0);
  const parts = [
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' +
      w +
      '" height="' +
      h +
      '" viewBox="0 0 ' +
      w +
      ' ' +
      h +
      '" style="isolation:isolate"><title>' +
      xmlValue(stem()) +
      '</title>',
  ];
  if (!scene.clear) parts.push('<rect width="100%" height="100%" fill="' + scene.bg + '"/>');
  let size = 0;
  for (let i = 0; i < visible.length; i++) {
    const l = visible[i],
      p = elementCenter(l),
      sx = val(l, 'scale') / 100,
      mode = val(l, 'blend');
    let tx =
      'translate(' +
      p.x +
      ' ' +
      p.y +
      ') rotate(' +
      val(l, 'rot') +
      ') scale(' +
      (l.mirrorX ? -sx : sx) +
      ' ' +
      (l.mirrorY ? -sx : sx) +
      ') translate(' +
      -l.w / 2 +
      ' ' +
      -l.h / 2 +
      ')';
    parts.push(
      '<g id="layer-' +
        (i + 1) +
        '" opacity="' +
        val(l, 'opacity') / 100 +
        '" transform="' +
        tx +
        '" style="mix-blend-mode:' +
        (mode === 'source-over' ? 'normal' : mode) +
        '"><title>' +
        xmlValue(l.name) +
        '</title>'
    );
    if (l.type === 'text') parts.push(vectorText(l));
    else if (l.type === 'shape') parts.push(vectorShape(l));
    else {
      status('Embedding image ' + (i + 1) + ' of ' + visible.length);
      await waitFrame();
      const c = l.type === 'shadow' ? shadowBitmap(l, raster(l.owner)) : raster(l);
      const url = c.toDataURL('image/png');
      if (!url.startsWith('data:image/png;')) fail('Image encoding failed.');
      size += url.length;
      if (size > 180000000) fail('SVG exceeds 180 MB. Hide large photos or export a layout PNG.');
      parts.push('<image width="' + l.w + '" height="' + l.h + '" xlink:href="' + url + '"/>');
    }
    parts.push('</g>');
  }
  parts.push('</svg>');
  return new Blob(parts, { type: 'image/svg+xml;charset=utf-8' });
}
// PNG cutouts represent source layers. Surface layout-only differences before download.
function exportCheck(f, l, o) {
  const notes = [],
    live = layers.filter((v) => v.visible),
    one = ['png', 'mask', 'svg'].includes(f),
    layout = ['stack', 'pdf', 'jpg', 'webp', 'layoutsvg', 'psd'].includes(f);
  if (one && !activeImage().bounds) {
    $('doExport').disabled = true;
    notes.push('Empty layer. Restore pixels or choose another layer.');
  }
  if (
    one &&
    (l.drop ||
      l.rot ||
      l.mirrorX ||
      l.mirrorY ||
      val(l, 'opacity') !== 100 ||
      val(l, 'scale') !== 100 ||
      val(l, 'blend') !== 'source-over')
  ) {
    notes.push(
      'The selected export skips layout effects and transforms. Choose Layout PNG to keep them.'
    );
  }
  if (layout) {
    let outside = live.filter((v) => {
      const r = extent(v);
      return r.x + r.w <= 0 || r.y + r.h <= 0 || r.x >= scene.w || r.y >= scene.h;
    });
    if (outside.length)
      notes.push(outside.length + ' visible layer(s) sit completely outside the artboard.');
    if (live.some((v) => !val(v, 'opacity'))) notes.push('A visible layer has 0% opacity.');
    if (f === 'psd') {
      let sizes = layersForExport().map(extent);
      if (o.ref) sizes.push(fullRect());
      if (!scene.clear) sizes.push(boardRect());
      if (
        sizes.some((b) => b.w > 16000 || b.h > 16000 || b.w * b.h > 36000000) ||
        sizes.reduce((n, b) => n + b.w * b.h, 0) > 82000000
      ) {
        notes.push('PSD exceeds the layer pixel budget. Remove large layers or turn off the reference.');
        $('doExport').disabled = true;
      }
    }
  }
  if (f === 'layoutsvg') {
    $('dimensions').textContent = sz(scene.w, scene.h) + ' viewBox · ' + live.length + ' visible layers';
    $('exportNote').textContent =
      'Editable text and shapes with embedded photo cutouts. Fonts, blends and alignment can vary between SVG editors. Off-canvas portions remain in the file.';
  }
  if (
    f === 'zip' &&
    !o.aligned &&
    live.some(
      (v) =>
        v.drop || v.rot || v.mirrorX || v.mirrorY || val(v, 'scale') !== 100 || val(v, 'opacity') !== 100
    )
  )
    notes.push('The ZIP contains separate native layers without layout transforms or shadows.');
  if (!live.length && !one && f !== 'psd') notes.push('Show at least one layer to export.');
  $('exportWarning').textContent = notes.join(' ');
  $('exportWarning').hidden = !notes.length;
}

// Isolate every element on the same transparent canvas so PNGs align on import.
async function positionedPNG(l, o) {
  const { w, h } = scene;
  guard(w * o.f, h * o.f);
  const c = outputBoard(o.f, l),
    q = context(c);
  const frame = q.getImageData(0, 0, c.width, c.height);
  c.width = 1;
  let ink = false;
  for (let i = 3; i < frame.data.length; i += 4)
    if (frame.data[i]) {
      ink = true;
      break;
    }
  if (!ink) fail('“' + l.name + '” is empty. Check its position.');
  return png(frame, o.ppi);
}
function handoffInfo(l, file, r, aligned) {
  const kind = val(l, 'type'),
    item = {
      name: l.name,
      file,
      kind,
      blend: val(l, 'blend'),
      opacityPercent: val(l, 'opacity'),
      sourceBounds: { x: l.x, y: l.y, w: l.w, h: l.h },
      outputRect: aligned ? boardRect() : { ...r, x: l.x + r.x, y: l.y + r.y },
      layoutCenter: elementCenter(l),
      scalePercent: val(l, 'scale'),
      rotationDegrees: val(l, 'rot'),
      flipX: !!l.mirrorX,
      flipY: !!l.mirrorY,
      shadow: l.drop
        ? Object.fromEntries(Object.keys(shadowDefaults).map((k) => [k, fxValue(l, k)]))
        : null,
    };
  if (kind === 'text') Object.assign(item, { text: l.text, font: l.face, size: l.size, fill: l.fill });
  if (kind === 'shape') Object.assign(item, { shape: l.form, fill: l.fill, stroke: l.line });
  if (canMask(l) && l.mode !== 'none')
    Object.assign(item, {
      background: hex(l.color),
      foreground: l.mode === 'ink' ? l.foreground : undefined,
    });
  return item;
}
