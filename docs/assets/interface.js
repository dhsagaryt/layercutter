'use strict';
const compactUI = () => window.matchMedia('(max-width:935px)').matches;
const themeKey = 'layercut-ui-theme';
function reflectState() {
  let photo = current()?.type === 'image';
  $('docName').classList.toggle('modified', dirty);
  $('docName').title = filename + (dirty ? ' · Unsaved edits' : '');
  $('saveProject').classList.toggle('changed', dirty);
  document
    .querySelectorAll('[data-v]')
    .forEach((el) => el.setAttribute('aria-pressed', el.dataset.v === view));
  document
    .querySelectorAll('[data-tool]')
    .forEach((el) => el.setAttribute('aria-pressed', el.dataset.tool === tool));
  let cursor = document.querySelector('[data-tool="move"]');
  if (cursor) {
    cursor.querySelector('span').textContent = view === 'all' ? 'Move' : 'Adjust';
    cursor.title =
      view === 'all'
        ? 'Move the layer, resize from a corner or rotate with the circle (V)'
        : 'Adjust the source crop (V)';
  }
  $('previewCaption').textContent = photo
    ? 'Photo preview'
    : current()?.type === 'text'
      ? 'Text preview'
      : current()?.type === 'shape'
        ? 'Shape preview'
        : 'Layer preview';
  $('mobileProperties').lastElementChild.textContent =
    view === 'all' ? 'Arrange' : view === 'original' && !current() ? 'Start' : 'Edit';
  $('mobileAI').hidden = !canUseAI() || (current() && !canMask(current()));
  $('mobileAI').disabled = !!current()?.locked;
  $('docStatus').textContent = dirty ? 'Unsaved changes' : '';
}
function theme(dark) {
  document.documentElement.classList.toggle('night', dark);
  $('theme').setAttribute('aria-pressed', dark);
  $('theme').title = dark ? 'Use light appearance' : 'Use dark appearance';
  $('theme').setAttribute('aria-label', $('theme').title);
  try {
    localStorage.setItem(themeKey, dark ? 'dark' : 'light');
  } catch (e) {}
}
function openDrawer(which) {
  if (!compactUI()) return;
  const body = document.body;
  if (which) body.dataset.drawer = which;
  else delete body.dataset.drawer;
  for (let key of ['layers', 'properties']) {
    $(key === 'layers' ? 'mobileLayers' : 'mobileProperties').setAttribute(
      'aria-expanded',
      which === key
    );
  }
  $('mobileCanvas').setAttribute('aria-pressed', !which);
  requestAnimationFrame(() => {
    resize(true);
    if (which === 'properties') $('properties').scrollTop = 0;
  });
}
function focusMode() {
  if (compactUI()) {
    openDrawer(null);
    return;
  }
  const on = document.body.classList.toggle('focus-mode');
  $('focusMode').setAttribute('aria-label', on ? 'Show side panels' : 'Hide side panels');
  $('focusMode').setAttribute('aria-pressed', on);
  requestAnimationFrame(() => resize(true));
}
function editLiveText() {
  const box = $('copyText');
  let pending = false,
    changed = false;
  const original = box.onchange;
  box.onchange = null;
  function write() {
    const l = current();
    if (!l || l.type !== 'text' || l.locked || l.text === box.value) return;
    const next = { ...l, text: box.value };
    try {
      let { w, h } = textSize(next);
      if (!pending) {
        record();
        pending = true;
      }
      edit(
        {
          text: next.text,
          w,
          h,
          tx: val(l, 'tx') + Math.floor(l.w / 2) - Math.floor(w / 2),
          ty: val(l, 'ty') + Math.floor(l.h / 2) - Math.floor(h / 2),
        },
        true
      );
      changed = true;
      queueDraft();
      reflectState();
    } catch (e) {
      notify('Text exceeds the artboard limits. Reduce the font size or use more lines.');
    }
  }
  box.addEventListener('input', (e) => {
    if (!e.isComposing) write();
  });
  box.addEventListener('compositionend', write);
  box.onblur = () => {
    let l = current();
    if (l?.type === 'text' && l.text !== box.value) write();
    if (current()?.type === 'text' && !current().locked && current().text !== box.value)
      original({ target: box });
    if (pending || changed) {
      pending = changed = false;
      // Keep the current row and toolbar nodes alive during a pointer click.
      preview();
      redraw();
      inspector();
      const l = current(),
        row = document.querySelector('.layer.chosen');
      if (row && l?.type === 'text') {
        row.querySelector('img').src = thumb(activeImage().c);
        row.querySelector('small').textContent = sz(l.w, l.h) + ' · text';
      }
    }
  };
}
function enableTouch() {
  let points = new Map(),
    pinch = null,
    settling = false,
    delayedTap = null;
  const pos = () => {
    let [u, v] = [...points.values()];
    return { x: (u.x + v.x) / 2, y: (u.y + v.y) / 2, d: Math.max(1, Math.hypot(u.x - v.x, u.y - v.y)) };
  };
  paper.onpointerdown = (e) => {
    if (busy) return;
    if (e.pointerType === 'touch') {
      points.set(e.pointerId, displayPoint(e));
      paper.setPointerCapture(e.pointerId);
      if (points.size >= 2) {
        e.preventDefault();
        activeDrag = null;
        mouse = null;
        delayedTap = null;
        settling = true;
        let p = pos();
        pinch = { ...p, z: zoom, a: (p.x - ox) / zoom, b: (p.y - oy) / zoom };
        redraw();
        return;
      }
      // A second finger should be able to start zooming without applying a wand or eyedropper.
      if (view !== 'all' && ['wand', 'sample', 'polygon'].includes(tool)) {
        delayedTap = e;
        return;
      }
    }
    dragStart(e);
  };
  paper.onpointermove = (e) => {
    if (points.has(e.pointerId)) points.set(e.pointerId, displayPoint(e));
    if (settling && e.pointerType === 'touch') {
      if (points.size >= 2 && pinch) {
        let p = pos();
        zoom = clamp((pinch.z * p.d) / pinch.d, 0.001, 40);
        ox = p.x - pinch.a * zoom;
        oy = p.y - pinch.b * zoom;
        redraw();
      }
      return;
    }
    dragMove(e);
  };
  const finish = (e, cancel) => {
    if (e.pointerType === 'touch') {
      points.delete(e.pointerId);
      if (delayedTap?.pointerId === e.pointerId) {
        const down = delayedTap;
        delayedTap = null;
        if (!cancel) dragStart(down);
        return;
      }
      if (settling) {
        if (!points.size) {
          pinch = null;
          settling = false;
        }
        return;
      }
    }
    if (cancel) cancelGesture();
    else dragEnd(e);
  };
  paper.onpointerup = (e) => finish(e, false);
  paper.onpointercancel = (e) => finish(e, true);
  window.addEventListener('blur', () => {
    points.clear();
    pinch = null;
    delayedTap = null;
    settling = false;
  });
}
function setupInterface() {
  let dark = false;
  try {
    dark = localStorage.getItem(themeKey) === 'dark';
  } catch (e) {}
  theme(dark);
  $('theme').onclick = () => theme(!document.documentElement.classList.contains('night'));
  $('focusMode').onclick = focusMode;
  $('mobileAI').onclick = () => {
    openDrawer(null);
    if (!current()) $('first').click();
    if (canMask(current())) machineCut();
  };
  $('mobileLayers').onclick = () =>
    openDrawer(document.body.dataset.drawer === 'layers' ? null : 'layers');
  $('mobileProperties').onclick = () =>
    openDrawer(document.body.dataset.drawer === 'properties' ? null : 'properties');
  $('mobileCanvas').onclick = () => openDrawer(null);
  $('stack').addEventListener('click', (e) => {
    if (e.target.closest('.layer') && !e.target.closest('button')) openDrawer(null);
  });
  $('typeBtn').addEventListener('click', () => {
    if (compactUI() && current()?.type === 'text') {
      openDrawer('properties');
      requestAnimationFrame(() => {
        $('copyText').focus();
        $('copyText').select();
        $('copyText').scrollIntoView({ block: 'center' });
      });
    }
  });
  for (let key of [
    'shapeBtn',
    'full',
    'split',
    'batch',
    'photoBtn',
    'cutWhole',
    'aiCut',
    'first',
    'showMaskOverlay',
    'board',
    'open',
  ])
    $(key).addEventListener('click', () => openDrawer(null));
  for (let key of ['pick', 'pickInk', 'anotherKey', 'subject'])
    $(key).addEventListener('click', () => openDrawer(null));
  for (let b of all('[data-v]'))
    b.addEventListener('click', () => {
      if (compactUI()) openDrawer(null);
    });
  for (let b of all('[data-tab]'))
    b.addEventListener('click', () => {
      if ($('properties').scrollTop > 210) $('properties').scrollTop = 0;
    });
  window.addEventListener('keydown', (e) => {
    if (
      document.querySelector('dialog[open]') ||
      busy ||
      e.target.matches('input,select,textarea') ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey
    )
      return;
    if (!e.key || e.isComposing || e.repeat) return;
    if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      focusMode();
    }
    if (e.key === 'Escape') {
      if (compactUI() && document.body.dataset.drawer) openDrawer(null);
      else if (document.body.classList.contains('focus-mode')) focusMode();
    }
  });
  window.matchMedia('(max-width:935px)').addEventListener('change', () => {
    delete document.body.dataset.drawer;
    document.body.classList.remove('focus-mode');
    $('focusMode').setAttribute('aria-pressed', 'false');
    $('focusMode').setAttribute('aria-label', 'Hide side panels');
    openDrawer(null);
    requestAnimationFrame(() => resize(true));
  });
  $('base').onclick = () => {
    selectTool('box');
    setView('original');
    openDrawer(null);
  };
  $('base').onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      $('base').click();
    }
  };
  editLiveText();
  enableTouch();
  openDrawer(null);
  const belt = $('tools'),
    next = node('button', 'moreTools', '›');
  next.setAttribute('aria-label', 'More tools');
  next.title = 'Show more tools';
  belt.after(next);
  const indicator = () => {
    const hidden = belt.scrollWidth - belt.clientWidth;
    next.hidden = hidden < 4;
    const end = belt.scrollLeft > hidden - 3;
    next.textContent = end ? '‹' : '›';
    next.title = end ? 'Back to first tools' : 'Show more tools';
    next.setAttribute('aria-label', next.title);
  };
  next.onclick = () => {
    belt.scrollLeft =
      belt.scrollLeft >= belt.scrollWidth - belt.clientWidth - 3
        ? 0
        : belt.scrollLeft + Math.max(100, belt.clientWidth - 95);
    indicator();
  };
  belt.addEventListener('scroll', indicator);
  new ResizeObserver(indicator).observe(belt);
  indicator();
}
