'use strict';
all('[data-i]').forEach((n) => (n.outerHTML = icon(n.dataset.i)));
for (let k of ['x', 'y', 'w', 'h']) {
  let label = node('label', '', k.toUpperCase()),
    e = node('input');
  e.type = 'number';
  e.min = 'xy'.includes(k) ? 0 : 1;
  e.id = 'bound' + k;
  label.append(e);
  $('bounds').append(label);
  e.onchange = () => {
    if (current()) {
      let val = int(e.value, +e.min, +e.max);
      edit({ [k]: val });
    }
  };
}
for (let [type, name, glyph, letter, description] of toolDefs) {
  if (type === 'box' || type === 'guide' || type === 'sample') $('tools').append(node('div', 'toolrule'));
  let b = node('button', 'tool');
  b.dataset.tool = type;
  b.innerHTML = icon(glyph) + '<span>' + name + '</span>';
  b.title = name + ' (' + letter.toUpperCase() + ')  ' + description;
  b.onclick = () => selectTool(type);
  $('tools').append(b);
}
slider('keySliders', 'tol', 'Tolerance', 0, 180);
slider('keySliders', 'soft', 'Transition', 0, 100);
slider('edgeSliders', 'shift', 'Shrink / expand', -6, 6, ' px');
slider('edgeSliders', 'feather', 'Feather', 0, 8, ' px');
for (let [k, key, name, min, max, suffix] of [
  ['diff', 'tol', 'Colour tolerance', 0, 180, ''],
  ['gap', 'gap', 'Group nearby details', 0, 80, ' px'],
  ['area', 'area', 'Minimum area', 1, 2000, ' px²'],
]) {
  slider('splitSliders', k, name, min, max, suffix, (v) => {
    splitConfig[key] = v;
    requestSplit();
  });
  setSlide(k, splitConfig[key]);
}
$('layerName').onchange = (e) => {
  if (current() && current().name !== e.target.value)
    edit({ name: e.target.value.trim() || 'Layer ' + id });
};
$('layerName').onkeydown = (e) => {
  if (e.key === 'Enter') e.target.blur();
};
$('mode').onchange = (e) => edit({ mode: e.target.value });
$('guess').onclick = () => {
  let b = border(current(), context(originalFor(current())));
  edit({ shades: [], color: b.color, mode: current().mode === 'none' ? 'edge' : current().mode });
};
$('key').onchange = (e) => edit({ color: rgb(e.target.value) });
$('hex').onclick = () => copyHex(hex(current().color));
$('pick').onclick = () => selectTool('sample');
$('fringe').onchange = (e) => edit({ clean: e.target.checked });
$('resetEdges').onclick = () => edit({ shift: 0, feather: 0, debris: 0, hardEdge: 0, inverse: false });
$('clearStrokes').onclick = () => edit({ ops: [] });
$('inspect').onclick = () => setView('cutout');
function atImage(e, el, r) {
  let b = el.getBoundingClientRect();
  return [
    r.x + clamp(Math.floor(((e.clientX - b.left) * r.w) / b.width), 0, r.w - 1),
    r.y + clamp(Math.floor(((e.clientY - b.top) * r.h) / b.height), 0, r.h - 1),
  ];
}
$('preview').onclick = (e) =>
  canMask(current()) ? sampleColor(...atImage(e, $('preview'), current()), true) : setView('cutout');
$('map').onclick = (e) => {
  $('splitMode').value = 'colour';
  $('splitKey').value = hex(pixel(...atImage(e, $('map'), fullRect())));
  requestSplit();
};
$('split').onclick = openSplit;
$('splitMode').onchange =
  $('splitKey').onchange =
  $('replace').onchange =
  $('byRow').onchange =
    requestSplit;
$('runSplit').onclick = runSplit;
$('splitDlg').onclose = () => {
  clearTimeout(splitTimer);
  autoResult = [];
};
$('saveProject').onclick = () =>
  work('Saving project…', async () => {
    saveBlob(await projectFile(), stem() + '.layercut');
    dirty = false;
    reflectState();
    notify('Project prepared. Use Open to resume later.');
  });
$('open').onclick = () => $('input').click();
$('input').onchange = (e) => {
  openFile(e.target.files[0]);
  e.target.value = '';
};
$('undo').onclick = () => travel(true);
$('redo').onclick = () => travel(false);
$('help').onclick = () => $('guide').showModal();
$('example').onclick = () => {
  if (confirmReplace()) {
    $('guide').close();
    sample();
  }
};
$('full').onclick = $('first').onclick = () => {
  cancelGesture();
  tool = 'move';
  addLayer(fullRect());
  fitView();
};
all('.closer').forEach((e) => (e.onclick = () => e.closest('dialog').close()));
all('[data-v]').forEach((e) => (e.onclick = () => setView(e.dataset.v)));
all('[data-f]').forEach(
  (e) =>
    (e.onclick = () => {
      format = e.dataset.f;
      showExport();
    })
);
for (let k of ['up', 'down', 'dup', 'del']) $(k).onclick = () => layerAction(k);
$('smaller').onclick = () => zoomTo(zoom * 0.8);
$('bigger').onclick = () => zoomTo(zoom * 1.25);
$('real').onclick = () => zoomTo(1);
$('fit').onclick = () => fitView();
$('export').onclick = () => {
  if (view === 'all' && !['psd', 'stack', 'jpg', 'webp', 'pdf', 'layoutsvg'].includes(format))
    format = 'stack';
  if (view !== 'all' && ['stack', 'jpg', 'webp', 'pdf', 'layoutsvg'].includes(format)) format = 'png';
  showExport();
  $('exportDlg').showModal();
};
for (let k of ['pad', 'trim', 'factor', 'ppi', 'refPSD', 'asMasks', 'aligned', 'manifest']) {
  $(k).oninput = showExport;
  $(k).onchange = showExport;
}
$('doExport').onclick = () => {
  let o = exportSettings();
  $('exportDlg').close();
  const target = format;
  work('Preparing export…', () => exportWork(target, o));
};
$('quick').onclick = () =>
  work('Preparing PNG…', () => exportWork('png', { f: 1, trim: 'crop', pad: 0, ppi: +$('ppi').value }));
paper.onpointerdown = dragStart;
paper.onpointermove = dragMove;
paper.onpointerup = dragEnd;
paper.onpointercancel = cancelGesture;
paper.onpointerleave = () => {
  mouse = null;
  $('coords').textContent = '';
  redraw();
};
paper.ondblclick = () => {
  if (tool === 'polygon') closePolygon();
  if (view === 'all' && current() && current().type === 'text') {
    tab = 'place';
    inspector();
    $('copyText').focus();
    $('copyText').select();
  }
};
paper.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    let p = displayPoint(e);
    zoomTo(zoom * Math.exp(clamp(-e.deltaY * 0.0017, -0.6, 0.6)), p.x, p.y);
  },
  { passive: false }
);
window.onkeydown = hotkey;
window.onkeyup = (e) => {
  if (e.key.toLowerCase() === 'm') {
    loupe = false;
    redraw();
  }
  if (e.key === ' ') {
    space = false;
    cursor(mouse);
  }
};
window.onblur = () => {
  loupe = false;
  space = false;
  activeDrag = null;
  cursor(mouse);
  redraw();
};
window.ondragover = (e) => {
  if (movingRow || busy || document.querySelector('dialog[open]')) {
    e.preventDefault();
    return;
  }
  e.preventDefault();
  document.body.classList.add('dropping');
};
window.ondragleave = (e) => {
  if (!e.relatedTarget) document.body.classList.remove('dropping');
};
window.ondrop = (e) => {
  movingRow = null;
  e.preventDefault();
  document.body.classList.remove('dropping');
  if (!document.querySelector('dialog[open]')) openFile(e.dataTransfer.files[0]);
};
window.onpaste = (e) => {
  if (['TEXTAREA', 'INPUT'].includes(e.target.tagName)) return;
  if (e.clipboardData.files.length && !document.querySelector('dialog[open]')) {
    e.preventDefault();
    openFile(e.clipboardData.files[0]);
  }
};
window.onbeforeunload = (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = '';
  }
};
setupStudio();
setupMasking();
setupEffects();
productionSetup();
setupInterface();
sample();
new ResizeObserver(() => resize()).observe($('stage'));
