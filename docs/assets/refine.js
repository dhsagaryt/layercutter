// Remove small, disconnected specks. Use 8 neighbours to retain diagonal hairlines.
function despeckle(a, w, h, min) {
  const seen = new Uint8Array(w * h),
    q = new Int32Array(w * h);
  for (let i = 0; i < a.length; i++) {
    if (seen[i] || !a[i]) continue;
    let head = 0,
      tail = 1;
    q[0] = i;
    seen[i] = 1;
    while (head < tail) {
      let k = q[head++],
        x = k % w,
        y = Math.floor(k / w);
      for (let v = Math.max(y - 1, 0); v <= Math.min(h - 1, y + 1); v++)
        for (let u = Math.max(x - 1, 0); u <= Math.min(w - 1, x + 1); u++) {
          let j = v * w + u;
          if (!seen[j] && a[j]) {
            q[tail++] = j;
            seen[j] = 1;
          }
        }
    }
    if (tail <= min) for (let k = 0; k < tail; k++) a[q[k]] = 0;
  }
}
function finishMatte(l, a) {
  if (l.debris) despeckle(a, l.w, l.h, l.debris);
  if (l.hardEdge || l.inverse) {
    let factor = 100 / Math.max(1, 100 - val(l, 'hardEdge'));
    for (let i = 0; i < a.length; i++) {
      let v = clamp(Math.round((a[i] - 127.5) * factor + 127.5), 0, 255);
      a[i] = l.inverse ? 255 - v : v;
    }
  }
}
function grade(l, d) {
  if (!(l.bright || l.saturate || l.contrast || l.tint)) return;
  let sat = 1 + val(l, 'saturate') / 100,
    t = val(l, 'tint') / 100,
    f = val(l, 'contrast') / 100;
  const gain = (1 + f * 0.99) / (1 - f * 0.99),
    b = val(l, 'bright') * 2.55 + 127.5 * (1 - gain),
    col = rgb(val(l, 'ink'));
  for (let j = 0; j < d.length; j += 4) {
    let y = 0.2126 * d[j] + 0.7152 * d[j + 1] + 0.0722 * d[j + 2];
    for (let i = 0; i < 3; i++)
      d[j + i] = (1 - t) * clamp((y + (d[j + i] - y) * sat) * gain + b, 0, 255) + t * col[i];
  }
}
function quickSubject() {
  const l = current();
  if (!canMask(l) || l.locked) return;
  let { x, y, w, h } = l;
  if (Math.min(w, h) < 10) return notify('Draw a larger crop for Guided selection.');
  const size = clamp(Math.min(w, h) * 0.025, 2, 100),
    inset = size * 0.7;
  let bg = {
    type: 'drop',
    size: Math.round(size),
    pts: [
      x + inset,
      y + inset,
      x + w - inset,
      y + inset,
      x + w - inset,
      y + h - inset,
      x + inset,
      y + h - inset,
      x + inset,
      y + inset,
    ],
  };
  let fg = {
    type: 'keep',
    size: Math.round(size * 1.8),
    pts: [x + 0.5 * w, y + 0.42 * h, x + 0.5 * w, y + 0.58 * h],
  };
  edit({ guides: [bg, fg], mode: 'none', ai: null });
  selectTool('guide');
  notify('Check the centre and border marks. Paint extra green and red marks to correct them.');
}
function simplify(points, tol) {
  if (points.length < 6) return points.slice();
  let last = points.length - 2,
    stack = [0, last],
    keep = new Uint8Array(points.length);
  keep[0] = keep[last] = 1;
  while (stack.length) {
    let end = stack.pop(),
      start = stack.pop(),
      x = points[start],
      y = points[start + 1],
      dx = points[end] - x,
      dy = points[end + 1] - y,
      den = dx * dx + dy * dy || 1;
    let best = tol * tol,
      index = -1;
    for (let j = start + 2; j < end; j += 2) {
      let X = points[j] - x,
        Y = points[j + 1] - y,
        t = clamp((dx * X + dy * Y) / den, 0, 1);
      let v = (X - t * dx) ** 2 + (Y - t * dy) ** 2;
      if (v > best) {
        index = j;
        best = v;
      }
    }
    if (index >= 0) {
      keep[index] = 1;
      stack.push(start, index, index, end);
    }
  }
  let out = [];
  for (let j = 0; j < points.length; j += 2) if (keep[j]) out.push(points[j], points[j + 1]);
  return out;
}
// Trace the exposed edges of opaque pixels, linking closed contours with even/odd fill.
function silhouette(pic, threshold, tolerance, ink) {
  let { width: w, height: h, data: d } = pic,
    N = w + 1,
    out = new Map(),
    count = 0;
  const solid = (i) => d[i * 4 + 3] >= threshold;
  function line(a, b) {
    if (++count > 550000) fail('Too many contours. Remove specks or select a smaller graphic.');
    if (out.has(a)) out.get(a).push(b);
    else out.set(a, [b]);
  }
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      if (!solid(i)) continue;
      let j = y * N + x;
      if (!y || !solid(i - w)) line(j, j + 1);
      if (x === w - 1 || !solid(i + 1)) line(j + 1, j + 1 + N);
      if (y === h - 1 || !solid(i + w)) line(j + 1 + N, j + N);
      if (!x || !solid(i - 1)) line(j + N, j);
    }
  let result = [];
  for (let start of out.keys()) {
    while (out.has(start)) {
      let j = start,
        poly = [];
      do {
        poly.push(j % N, Math.floor(j / N));
        let targets = out.get(j),
          k = targets.pop();
        if (!targets.length) out.delete(j);
        j = k;
      } while (j !== start);
      poly.push(poly[0], poly[1]);
      let reduced = simplify(poly, tolerance);
      if (reduced.length < 8) reduced = poly;
      result.push('M' + reduced.slice(0, -2).join(' ') + 'Z');
    }
  }
  if (!result.length) fail('No opaque paths at this threshold. Lower it or restore the mask.');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    w +
    '" height="' +
    h +
    '" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '"><path fill="' +
    ink +
    '" fill-rule="evenodd" d="' +
    result.join('') +
    '"/></svg>'
  );
}
// Joint bilateral upsampling around uncertain edges. RGB comes from the native source.
function applyAI(l, a, d, reference = source) {
  const amount = (l.guidance ?? 75) / 100;
  const small = cv(320, 320),
    reader = context(small, { willReadFrequently: true });
  reader.imageSmoothingQuality = 'high';
  reader.drawImage(reference, l.ai.x, l.ai.y, l.ai.w, l.ai.h, 0, 0, 320, 320);
  const guide = reader.getImageData(0, 0, 320, 320).data;
  small.width = 1;
  const m = l.ai,
    s = atob(m.data),
    w = l.w,
    h = l.h;
  for (let y = 0, i = 0; y < h; y++) {
    let v = clamp(((l.y + y - m.y + 0.5) * 320) / m.h - 0.5, 0, 319),
      iy = Math.floor(v),
      fy = v - iy;
    for (let x = 0; x < w; x++, i++) {
      if (l.x + x < m.x || l.y + y < m.y || l.x + x >= m.x + m.w || l.y + y >= m.y + m.h) {
        a[i] = 0;
        continue;
      }
      let u = clamp(((l.x + x - m.x + 0.5) * 320) / m.w - 0.5, 0, 319),
        ix = Math.floor(u),
        fx = u - ix;
      let j = iy * 320 + ix,
        k = j + (ix === 319 ? 0 : 1),
        n = iy === 319 ? 0 : 320;
      let val =
        (1 - fy) * ((1 - fx) * s.charCodeAt(j) + fx * s.charCodeAt(k)) +
        fy * ((1 - fx) * s.charCodeAt(j + n) + fx * s.charCodeAt(k + n));
      if (amount && val > 1 && val < 254) {
        let total = 0,
          target = 0;
        for (let y0 = Math.max(0, iy - 1); y0 <= Math.min(319, iy + 2); y0++)
          for (let x0 = Math.max(0, ix - 1); x0 <= Math.min(319, ix + 2); x0++) {
            let k = y0 * 320 + x0,
              p = k * 4,
              m0 = i * 4;
            let r = guide[p] - d[m0],
              g = guide[p + 1] - d[m0 + 1],
              b = guide[p + 2] - d[m0 + 2];
            let spatial = (x0 - u) ** 2 + (y0 - v) ** 2;
            let weight = 1 / ((1 + spatial * spatial) * (1 + (r * r + g * g + b * b) / 900));
            total += weight;
            target += s.charCodeAt(k) * weight;
          }
        val = val * (1 - amount) + (target / total) * amount;
      }
      a[i] = Math.min(a[i], Math.round(val));
    }
  }
}
let inference;
const portableAI = () => !!$('embedded-ort');
const canUseAI = () =>
  APP.ai && (portableAI() || location.protocol !== 'file:') && typeof WebAssembly !== 'undefined';
function embeddedData(key) {
  const el = $('embedded-' + key),
    data = atob(el.textContent.trim()),
    bytes = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i);
  return bytes;
}
function embeddedJS(key) {
  return URL.createObjectURL(new Blob([embeddedData(key)], { type: 'text/javascript' }));
}
async function initModel() {
  if (inference) return;
  const bundled = portableAI(),
    dir = new URL('./ai/', location.href).href;
  if (!window.ort)
    await new Promise((resolve, reject) => {
      let script = node('script');
      script.src = bundled ? embeddedJS('ort') : dir + 'ort.wasm.min.js';
      script.onload = () => {
        if (bundled) URL.revokeObjectURL(script.src);
        resolve();
      };
      script.onerror = () => reject(new Error('Missing local model runtime. Check the hosting guide.'));
      document.head.append(script);
    });
  ort.env.wasm.numThreads = 1;
  if (bundled) {
    ort.env.wasm.wasmPaths = {
      mjs: embeddedJS('module'),
      wasm: URL.createObjectURL(new Blob([embeddedData('binary')], { type: 'application/wasm' })),
    };
  } else ort.env.wasm.wasmPaths = dir;
  inference = await ort.InferenceSession.create(bundled ? embeddedData('weights') : dir + 'u2netp.onnx', {
    executionProviders: ['wasm'],
  });
}
async function machineCut() {
  let l = current();
  if (!canMask(l) || l.locked) return;
  await work('Loading local subject model…', async () => {
    await initModel();
    status('Selecting the subject on this device…');
    await waitFrame();
    let ai = await estimateSubject(originalFor(l), l);
    edit({ ai, mode: 'none', guides: [] });
    compare = false;
    setView('cutout');
  });
}
async function estimateSubject(image, l) {
  const c = cv(320, 320),
    q = context(c),
    n = 320 * 320;
  q.imageSmoothingQuality = 'high';
  q.drawImage(image, l.x, l.y, l.w, l.h, 0, 0, 320, 320);
  let d = q.getImageData(0, 0, 320, 320).data,
    tensor = new Float32Array(n * 3),
    max = 1;
  for (let i = 0; i < d.length; i += 4) max = Math.max(max, d[i], d[i + 1], d[i + 2]);
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < n; i++)
      tensor[k * n + i] = (d[4 * i + k] / max - [0.485, 0.456, 0.406][k]) / [0.229, 0.224, 0.225][k];
  let result = await inference.run({
    [inference.inputNames[0]]: new ort.Tensor('float32', tensor, [1, 3, 320, 320]),
  });
  let data = result[inference.outputNames[0]].data,
    lo = Infinity,
    hi = -Infinity;
  for (let v of data) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  if (data.length !== n || !(hi > lo)) fail('No clear subject was found. Try Guided.');
  let s = '';
  for (let v of data) s += String.fromCharCode(Math.round((255 * (v - lo)) / (hi - lo)));
  return { data: btoa(s), x: l.x, y: l.y, w: l.w, h: l.h };
}
