// Inspector, artboard and export controls
function inspector() {
  const l = current(),
    cut = canMask(l);
  $('docInfo').textContent =
    (view === 'all' ? sz(scene.w, scene.h) : editingPhoto() ? sz(l.w, l.h) : sz(W, H)) + ' px';
  if (!l) return;
  if (!cut && tab === 'extract') tab = 'place';
  maskInspector(l);
  effectsUI(l);
  for (let b of all('[data-tab]')) {
    b.disabled = b.dataset.tab === 'extract' && !cut;
    b.classList.toggle('on', tab === b.dataset.tab);
    b.setAttribute('aria-pressed', tab === b.dataset.tab);
    $(b.dataset.tab).hidden = tab !== b.dataset.tab;
  }
  $('locked').hidden = !l.locked;
  $('layerName').disabled = !!l.locked;
  all('#controls input,#controls button,#controls textarea,#controls select').forEach(
    (e) => (e.disabled = !!l.locked)
  );
  $('board2').disabled = false;
  $('extraKeys').textContent = '';
  (l.shades || []).forEach((c, i) => {
    let b = node('button', 'dot');
    b.title = 'Remove ' + hex(c);
    b.setAttribute('aria-label', b.title);
    b.style.background = hex(c);
    b.disabled = !!l.locked;
    b.onclick = () => edit({ shades: l.shades.filter((_, j) => i !== j) });
    $('extraKeys').append(b);
  });
  $('anotherKey').disabled = !!l.locked || (l.shades || []).length >= 4;
  $('clearStrokes').disabled = !!l.locked || !l.ops.length;
  $('typography').hidden = l.type !== 'text';
  $('shapeProps').hidden = l.type !== 'shape';
  $('fillRow').hidden = !['text', 'shape'].includes(l.type);
  $('aiRow').hidden = !canUseAI();
  $('clearAI').hidden = $('aiTune').hidden = !l.ai;
  setSlide('guidance', l.guidance ?? 75);
  for (let key of ['inverse', 'bold', 'italic', 'outlineOnly']) $(key).checked = !!l[key];
  for (let key of [
    'ink',
    'fill',
    'line',
    'linewidth',
    'radius',
    'size',
    'face',
    'form',
    'justify',
    'leading',
    'scale',
    'rot',
    'blend',
  ])
    $(key).value = val(l, key) ?? '';
  for (let key of ['mirrorX', 'mirrorY']) $(key).classList.toggle('on', !!l[key]);
  $('leftPos').value = l.x + val(l, 'tx');
  $('topPos').value = l.y + val(l, 'ty');
  $('boardMetrics').textContent =
    sz(scene.w, scene.h) + ' px · ' + (scene.clear ? 'Transparent' : scene.bg);
  $('shapeW').value = l.w;
  $('shapeH').value = l.h;
  $('copyText').value = l.text || '';
  for (let k of ['hardEdge', 'debris', 'bright', 'contrast', 'saturate', 'tint', 'opacity'])
    setSlide(k, val(l, k));
  $('preview').title = cut ? 'Click to sample the background' : 'Inspect at full size';
  $('quick').lastChild.textContent = cut ? 'Cutout PNG' : 'Layer PNG';
}
function openBoard() {
  $('boardW').value = scene.w;
  $('boardH').value = scene.h;
  $('boardBg').value = scene.bg;
  $('transparent').checked = scene.clear;
  $('adapt').checked = false;
  $('paperSize').value = '';
  $('boardError').textContent = '';
  $('boardDlg').showModal();
}
function changeBoard(blank) {
  let w = int($('boardW').value, 0, 100000),
    h = int($('boardH').value, 0, 100000),
    bg = $('boardBg').value,
    clear = $('transparent').checked;
  try {
    requireSize(w, h);
  } catch (e) {
    $('boardError').textContent = e.message;
    return;
  }
  if (blank) {
    if (!confirmReplace()) return;
    source.width = w;
    source.height = h;
    fresh('Untitled', [], null, { w, h, bg, clear }, new Map(), 'all');
  } else {
    let scale = Math.min(w / scene.w, h / scene.h);
    let updated = layers;
    if ($('adapt').checked) {
      updated = layers.map((l) => {
        let p = elementCenter(l),
          tx = Math.round(w / 2 + (p.x - scene.w / 2) * scale - l.x - l.w / 2),
          ty = Math.round(h / 2 + (p.y - scene.h / 2) * scale - l.y - l.h / 2);
        return {
          ...l,
          tx,
          ty,
          scale: Math.round(val(l, 'scale') * scale),
          ...(l.dropX !== undefined || l.drop
            ? {
                dropX: int(fxValue(l, 'dropX') * scale, -2000, 2000),
                dropY: int(fxValue(l, 'dropY') * scale, -2000, 2000),
              }
            : {}),
        };
      });
      if (
        updated.some(
          (l) => l.scale < 1 || l.scale > 2000 || Math.max(Math.abs(l.tx), Math.abs(l.ty)) > 50000
        )
      ) {
        $('boardError').textContent = 'Outside the transform limits. Turn off proportional fit.';
        return;
      }
    }
    record();
    scene = { w, h, bg, clear };
    layers = updated;
    setView('all');
    refresh();
  }
  $('boardDlg').close();
}
function showExport() {
  let l = current();
  if (!l) return;
  let f = format,
    o = exportSettings(),
    n = layers.filter((l) => l.visible).length,
    svg = f === 'svg',
    lossy = ['jpg', 'webp'].includes(f),
    board = lossy || f === 'layoutsvg' || f === 'stack' || f === 'psd' || f === 'pdf';
  all('[data-f]').forEach((b) => {
    b.classList.toggle('on', b.dataset.f === f);
    b.setAttribute('aria-pressed', b.dataset.f === f);
  });
  const resample = lossy || f === 'stack' || o.aligned;
  for (const opt of $('factor').options)
    if (+opt.value > 1) opt.textContent = opt.value + '× · ' + (resample ? 'Render layout' : 'Lanczos');
  $('formatHelp').textContent = {
    png: 'Selected layer as a transparent PNG at its native size, before layout transforms.',
    zip: 'Separate PNGs of all visible layers in stacking order, before layout transforms.',
    psd: 'Artboard with separate pixel layers, positions, opacity, blend modes and visibility.',
    mask: 'Selected layer’s opacity as a greyscale PNG. White keeps pixels. Black hides them.',
    svg: 'Trace the selected layer’s alpha as one editable vector path. Use a transparent cutout for best results.',
    layoutsvg: 'Full layout with live text, vector shapes, named groups and embedded PNG images.',
    pdf: 'One RGB page at the selected print resolution. Transparent areas print white.',
    stack: 'Finished artboard with its visible layers and chosen background.',
    jpg: 'Finished artboard. Transparent areas are filled with white.',
    webp: 'Finished artboard in WebP with transparency where available.',
  }[f];
  $('zipOptions').hidden = f !== 'zip';
  $('cropOptions').hidden = board || svg || o.aligned;
  $('scaleRow').hidden = f === 'layoutsvg' || f === 'psd' || svg || f === 'pdf';
  $('padRow').hidden = o.trim === 'full';
  $('psdOptions').hidden = f !== 'psd';
  $('ppiRow').hidden = lossy || svg || f === 'layoutsvg';
  $('qualityRow').hidden = !lossy;
  $('vectorOpts').hidden = !svg;
  $('qualityLabel').textContent = 'Quality · ' + $('quality').value + '%';
  let dims = board ? boardRect() : svg ? l : outputSize(l, activeImage().bounds, o);
  let w = dims.w * o.f,
    h = dims.h * o.f;
  $('dimensions').textContent =
    f === 'zip'
      ? n + ' visible layers · ' + o.f + '× · ' + o.ppi + ' ppi'
      : sz(w, h) +
        (svg
          ? ' viewBox'
          : lossy
            ? ' px'
            : ' px  ·  ' +
              (w / o.ppi).toFixed(2) +
              ' × ' +
              (h / o.ppi).toFixed(2) +
              ' in at ' +
              o.ppi +
              ' ppi');
  $('exportNote').textContent =
    f === 'pdf'
      ? 'Lossless, flattened raster artwork. No bleed, trim marks, embedded ICC profile or CMYK conversion. Confirm colour and bleed with your printer.'
      : f === 'psd'
        ? 'Cutouts and photos retain editable masks after transforms. Text, shapes and shadows export as pixel layers. Masks and hidden layers can reveal original pixels.'
        : svg
          ? 'Single-colour silhouette with holes. Photographs and shaded details lose their colours.'
          : o.f === 1
            ? 'Individual layers retain source pixels. Use Layout PNG, JPEG, WebP or PSD for the arranged design.'
            : 'Enlargement interpolates pixels. Start with a high-resolution source for print.';
  if (resample)
    $('exportNote').textContent =
      o.f === 1
        ? 'Rendered at the artboard dimensions.'
        : 'Type and shapes are redrawn for this size. Photo detail depends on the source resolution.';
  $('doExport').disabled = ((board && f !== 'psd') || f === 'zip') && !n;
  if (o.aligned) {
    w = scene.w * o.f;
    h = scene.h * o.f;
    $('formatHelp').textContent =
      'One transparent artboard per visible layer, including its position, transforms, opacity and shadow.';
    $('exportNote').textContent =
      'Stack the files in number order. The board background is omitted. Off-canvas artwork is clipped. Reapply non-normal layer blends in your editor.';
    $('dimensions').textContent = n + ' layers · ' + sz(w, h) + ' px each · ' + o.ppi + ' ppi';
  }
  if ((f !== 'zip' || o.aligned) && (w * h > 36000000 || Math.max(w, h) > 16000)) {
    $('exportNote').textContent = 'Over the 36 MP or 16,000 px export limit. Choose a lower scale.';
    $('doExport').disabled = true;
  }
  exportCheck(f, l, o);
}
function setupStudio() {
  $('product').textContent = APP.name;
  document.title = APP.name + ' Studio 4 · Extract & arrange';
  if ([72, 96, 150, 300, 600].includes(APP.printPpi)) $('ppi').value = APP.printPpi;
  $('findLayer').oninput = rows;
  $('lock').onclick = $('unlock').onclick = () => {
    if (current()) edit({ locked: !current().locked });
  };
  $('typeBtn').onclick = () => {
    if (layers.length >= 100) return notify('Maximum 100 layers.');
    addType();
    $('copyText').focus();
    $('copyText').select();
  };
  $('shapeBtn').onclick = addShape;
  $('photoBtn').onclick = () => $('photos').click();
  $('photos').onchange = (e) => {
    placePhotos(Array.from(e.target.files));
    e.target.value = '';
  };
  for (let b of all('[data-tab]'))
    b.onclick = () => {
      tab = b.dataset.tab;
      if (tab === 'place' && view !== 'all') setView('all');
      else if (tab === 'extract' && (view === 'all' || (!isCut(current()) && view === 'original')))
        setView('cutout');
      else inspector();
    };
  $('anotherKey').onclick = () => {
    selectTool('sample');
    appendShade = true;
    $('hint').textContent = 'Click one additional background shade. Choose another tool to cancel.';
    notify('Click a background shade to add it to this mask.');
  };
  $('subject').onclick = quickSubject;
  $('aiCut').onclick = machineCut;
  $('clearAI').onclick = () => edit({ ai: null });
  $('savePalette').onclick = () => {
    let vars = all('#colors button').map((el, i) => '  --swatch-' + (i + 1) + ': ' + el.title + ';');
    if (!vars.length) return notify('This source has no opaque colours.');
    saveBlob(
      new Blob([':root {\n' + vars.join('\n') + '\n}\n'], { type: 'text/css' }),
      stem() + '-palette.css'
    );
  };
  $('copyPNG').onclick = async () => {
    try {
      if (!window.ClipboardItem || !navigator.clipboard) throw Error();
      let blob = layerPNG(current(), { trim: 'crop', pad: 0, f: 1, ppi: APP.printPpi });
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      notify('Copied active layer as PNG.');
    } catch (e) {
      notify('Clipboard unavailable. Use the PNG button or open this site over HTTPS.');
    }
  };
  $('quality').oninput = showExport;
  slider('aiTune', 'guidance', 'Follow source edges', 0, 100, '%');
  slider('edgeSliders', 'hardEdge', 'Edge contrast', 0, 100, '%');
  slider('edgeSliders', 'debris', 'Remove specks', 0, 400, ' px²');
  slider('toneSliders', 'bright', 'Brightness', -100, 100, '%');
  slider('toneSliders', 'contrast', 'Contrast', -100, 100, '%');
  slider('toneSliders', 'saturate', 'Saturation', -100, 200, '%');
  slider('toneSliders', 'tint', 'Tint amount', 0, 100, '%');
  slider('alphaSlider', 'opacity', 'Opacity', 0, 100, '%');
  for (let k of Object.keys(mixModes))
    $('blend').add(
      new Option(
        k === 'source-over' ? 'Normal' : k.charAt(0).toUpperCase() + k.slice(1).replace('-', ' '),
        k
      )
    );
  for (let f of fonts) $('face').add(new Option(f, f));
  $('inverse').onchange = (e) => edit({ inverse: e.target.checked });
  $('resetLooks').onclick = () => edit({ ...normalLooks });
  $('mono').onclick = () => edit({ saturate: -100, tint: 0 });
  $('solidInk').onclick = () => edit({ tint: 100 });
  for (let k of ['blend', 'ink']) $(k).onchange = (e) => edit({ [k]: e.target.value });
  for (let k of ['mirrorX', 'mirrorY']) $(k).onclick = () => edit({ [k]: !val(current(), k) });
  for (let k of ['rot', 'scale', 'leftPos', 'topPos'])
    $(k).onchange = (e) => {
      let v = int(e.target.value, +e.target.min, +e.target.max);
      edit(
        k === 'leftPos' ? { tx: v - current().x } : k === 'topPos' ? { ty: v - current().y } : { [k]: v }
      );
    };
  for (let k of [
    'size',
    'leading',
    'bold',
    'italic',
    'copyText',
    'shapeW',
    'shapeH',
    'fill',
    'line',
    'radius',
    'linewidth',
    'outlineOnly',
    'face',
    'form',
    'justify',
  ])
    $(k).onchange = (e) => {
      let t = e.target,
        v =
          t.type === 'number'
            ? int(t.value, +t.min, +t.max)
            : t.type === 'checkbox'
              ? t.checked
              : t.value;
      let d = { [{ copyText: 'text', shapeW: 'w', shapeH: 'h' }[k] || k]: v };
      if (k === 'outlineOnly' && v && !current().linewidth) d.linewidth = 3;
      if (k === 'linewidth' && !v) d.outlineOnly = false;
      updateArt(d);
    };
  $('resetPlace').onclick = () => {
    let l = current();
    edit({
      ...normalMotion,
      ...(isCut(l) ? {} : { tx: Math.round((scene.w - l.w) / 2), ty: Math.round((scene.h - l.h) / 2) }),
      blend: 'source-over',
      opacity: 100,
    });
  };
  ['Left', 'Horizontal centre', 'Right', 'Top', 'Vertical centre', 'Bottom'].forEach((name, i) => {
    let b = node('button', 'icon');
    b.title = 'Align ' + name.toLowerCase();
    b.setAttribute('aria-label', b.title);
    b.innerHTML = icon(
      'Align' + (i < 3 ? 'Horizontal' : 'Vertical') + 'Justify' + ['Start', 'Center', 'End'][i % 3]
    );
    b.onclick = () => alignActive(i);
    $('alignment').append(b);
  });
  $('board').onclick = $('board2').onclick = openBoard;
  $('paperSize').onchange = (e) => {
    let v = e.target.value;
    if (v) {
      let [w, h] = v === 'source' ? [W, H] : v.split(',');
      $('boardW').value = w;
      $('boardH').value = h;
    }
  };
  for (let k of ['boardW', 'boardH']) $(k).oninput = () => ($('paperSize').value = '');
  $('boardBg').oninput = () => ($('transparent').checked = false);
  $('applyBoard').onclick = () => changeBoard(false);
  $('blank').onclick = () => changeBoard(true);
  setupRecovery();
}
