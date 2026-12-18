'use strict';
// All masks run in original pixel coordinates. View zoom is never part of export.
function dist(d, p, c) {
  let r = d[p] - c[0],
    g = d[p + 1] - c[1],
    b = d[p + 2] - c[2];
  return Math.sqrt(0.3 * r * r + 0.48 * g * g + 0.22 * b * b);
}
function ramp(t) {
  return t >= 1 ? 1 : t <= 0 ? 0 : t * t * (3 - 2 * t);
}
function flood(values, w, h, seeds) {
  const n = w * h,
    queue = new Uint32Array(n),
    seen = new Uint8Array(n);
  let tail = 0;
  function visit(j) {
    if (!seen[j] && values[j] !== 255) {
      seen[j] = 1;
      queue[tail++] = j;
    }
  }
  if (seeds) seeds.forEach(visit);
  else {
    for (let x = 0; x < w; x++) {
      visit(x);
      visit(n - w + x);
    }
    for (let y = 0; y < n; y += w) {
      visit(y);
      visit(y + w - 1);
    }
  }
  for (let i = 0; i < tail; i++) {
    let j = queue[i],
      x = j % w;
    if (x) visit(j - 1);
    if (x < w - 1) visit(j + 1);
    if (j >= w) visit(j - w);
    if (j < n - w) visit(j + w);
  }
  for (let i = 0; i < n; i++) if (!seen[i]) values[i] = 255;
}
function colourMask(d, w, h, c, t, s, connected, seed) {
  let a = new Uint8Array(w * h);
  for (let i = 0; i < a.length; i++) {
    let p = i * 4;
    if (!d[p + 3]) {
      a[i] = 0;
      continue;
    }
    let k = dist(d, p, c) - t;
    a[i] = k <= 0 ? 0 : !s || k >= s ? 255 : Math.round(255 * ramp(k / s));
  }
  if (connected) flood(a, w, h, seed);
  return a;
}
// Fit mixed edge pixels against nearby foreground colours and the sampled matte.
function decontaminate(d, a, w, h, col) {
  const [r, g, b] = col,
    orig = a.slice(),
    n = w * h;
  for (let i = 0; i < n; i++) {
    if (!orig[i]) continue;
    const x = i % w,
      y = (i / w) | 0,
      p = 4 * i;
    if (
      orig[i] === 255 &&
      (x === 0 || orig[i - 1] === 255) &&
      (x === w - 1 || orig[i + 1] === 255) &&
      (y === 0 || orig[i - w] === 255) &&
      (y === h - 1 || orig[i + w] === 255)
    )
      continue;
    let rr = d[p] - r,
      gg = d[p + 1] - g,
      bb = d[p + 2] - b,
      length = rr * rr + gg * gg + bb * bb;
    if (length < 1) continue;
    let best = 0,
      fit = 1;
    for (let v = Math.max(0, y - 2); v <= Math.min(h - 1, y + 2); v++)
      for (let u = Math.max(0, x - 2); u <= Math.min(w - 1, x + 2); u++) {
        let j = v * w + u;
        if (orig[j] < 245 || d[4 * j + 3] < 220 || j === i) continue;
        let R = d[4 * j] - r,
          G = d[4 * j + 1] - g,
          B = d[4 * j + 2] - b,
          l = R * R + G * G + B * B;
        if (l < length * 1.04) continue;
        let dot = R * rr + G * gg + B * bb,
          frac = dot / l;
        if (frac <= 0.005 || frac > 1) continue;
        let err = Math.max(0, length - dot * frac);
        if (err > Math.max(48, length * 0.014)) continue;
        let score = (1 - frac) / (1 + err * 0.012 + 0.06 * ((v - y) ** 2 + (u - x) ** 2));
        if (score > best) {
          best = score;
          fit = frac;
        }
      }
    if (best > 0) {
      a[i] = Math.round(fit * 255);
      for (let k = 0; k < 3; k++)
        d[p + k] = clamp(Math.round(col[k] + (d[p + k] - col[k]) / fit), 0, 255);
    }
  }
}
function geometry(l, a) {
  let { x, y, w, h } = l;
  if (l.region) {
    const { step, runs } = l.region,
      m = new Uint8Array(w * h);
    for (let n = 0; n < runs.length; n += 3) {
      let start = clamp(runs[n + 1] * step - x, 0, w),
        end = clamp(runs[n + 2] * step - x, 0, w),
        top = runs[n] * step - y;
      for (let row = Math.max(0, top); row < Math.min(h, top + step); row++)
        m.fill(255, row * w + start, row * w + end);
    }
    for (let i = 0; i < a.length; i++) if (!m[i]) a[i] = 0;
  }
  if (l.kind !== 'ellipse' && l.kind !== 'polygon') return;
  let c = cv(w, h),
    q = context(c);
  q.beginPath();
  if (l.kind === 'ellipse') q.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else {
    for (let k = 0; k < l.pts.length; k += 2) q.lineTo(l.pts[k] - x, l.pts[k + 1] - y);
    q.closePath();
  }
  q.fill();
  let m = q.getImageData(0, 0, w, h).data;
  for (let i = 0; i < a.length; i++) a[i] = Math.round((a[i] * m[i * 4 + 3]) / 255);
  c.width = 1;
}
function stroke(a, l, op) {
  const { x, y, w, h } = l,
    pts = op.pts,
    r = op.size / 2,
    inner = Math.max(0, (r * op.hard) / 100 - 0.5),
    out = r + 0.5;
  const target = op.type === 'restore' ? 255 : 0;
  // Within a stroke use peak coverage, across strokes apply source-over alpha.
  // Preserve historical brush rendering in projects saved with v2/v3.
  let startX = w,
    startY = h,
    endX = 0,
    endY = 0,
    before = null,
    stride = 0;
  if (op.build !== false) {
    for (let n = 0; n < pts.length; n += 2) {
      let u = pts[n] - x,
        v = pts[n + 1] - y;
      startX = Math.min(startX, Math.floor(u - out));
      startY = Math.min(startY, Math.floor(v - out));
      endX = Math.max(endX, Math.ceil(u + out));
      endY = Math.max(endY, Math.ceil(v + out));
    }
    startX = Math.max(0, startX);
    startY = Math.max(0, startY);
    endX = Math.min(w, endX);
    endY = Math.min(h, endY);
    stride = endX - startX;
    if (stride <= 0 || endY <= startY) return;
    before = new Uint8Array(stride * (endY - startY));
    for (let row = startY; row < endY; row++)
      before.set(a.subarray(row * w + startX, row * w + endX), (row - startY) * stride);
  }
  function segment(ax, ay, bx, by) {
    let dx = bx - ax,
      dy = by - ay,
      sq = dx * dx + dy * dy,
      len = Math.sqrt(sq);
    if (len > 2 * r + 4) {
      let mx = (ax + bx) / 2,
        my = (ay + by) / 2;
      segment(ax, ay, mx, my);
      segment(mx, my, bx, by);
      return;
    }
    let y0 = Math.max(0, Math.floor(Math.min(ay, by) - out)),
      y1 = Math.min(h, Math.ceil(Math.max(ay, by) + out)),
      x0 = Math.max(0, Math.floor(Math.min(ax, bx) - out)),
      x1 = Math.min(w, Math.ceil(Math.max(ax, bx) + out));
    for (let v = y0; v < y1; v++)
      for (let u = x0; u < x1; u++) {
        let sx = u + 0.5 - ax,
          sy = v + 0.5 - ay,
          t = sq ? clamp((sx * dx + sy * dy) / sq, 0, 1) : 0,
          ds = (sx - t * dx) ** 2 + (sy - t * dy) ** 2;
        if (ds >= out * out) continue;
        let k = (ramp((out - Math.sqrt(ds)) / (out - inner)) * (op.strength || 100)) / 100,
          j = v * w + u;
        if (before) {
          const prev = before[(v - startY) * stride + u - startX],
            value = Math.round(prev + (target - prev) * k);
          a[j] = target ? Math.max(a[j], value) : Math.min(a[j], value);
        } else if (target) a[j] = Math.max(a[j], Math.round(255 * k));
        else a[j] = Math.min(a[j], Math.round(255 * (1 - k)));
      }
  }
  if (pts.length === 2) segment(pts[0] - x, pts[1] - y, pts[0] - x, pts[1] - y);
  for (let i = 2; i < pts.length; i += 2)
    segment(pts[i - 2] - x, pts[i - 1] - y, pts[i] - x, pts[i + 1] - y);
}
function changeEdge(a, w, h, shift, feather) {
  let work = new Uint8Array(a.length);
  function pass(src, dst, cols, rows, dx, dy, r, kind) {
    const offset = r * dx;
    for (let row = 0; row < rows; row++) {
      let start = row * dy;
      if (kind === 0) {
        let sum = 0;
        for (let k = 0; k <= Math.min(cols - 1, r); k++) sum += src[start + k * dx];
        for (let u = 0, p = start; u < cols; u++, p += dx) {
          dst[p] = Math.round(sum / (2 * r + 1));
          if (u >= r) sum -= src[p - offset];
          if (u + r + 1 < cols) sum += src[p + offset + dx];
        }
      } else {
        for (let u = 0, p = start; u < cols; u++, p += dx) {
          if (kind < 0 && (u < r || u >= cols - r)) {
            dst[p] = 0;
            continue;
          }
          let k = src[p];
          for (let t = Math.max(-u, -r); t <= Math.min(r, cols - 1 - u); t++) {
            let val = src[p + t * dx];
            if (kind > 0 ? val > k : val < k) k = val;
          }
          dst[p] = k;
        }
      }
    }
  }
  function two(r, k) {
    pass(a, work, w, h, 1, w, r, k);
    pass(work, a, h, w, w, 1, r, k);
  }
  if (shift) two(Math.abs(shift), Math.sign(shift));
  if (feather) {
    two(feather, 0);
    if (feather >= 2) two(Math.ceil(feather * 0.6), 0);
  }
}
function processLayer(l, editable = false) {
  const { x, y, w, h } = l,
    img = isCut(l) ? ctx.getImageData(x, y, w, h) : makeArtwork(l),
    d = img.data;
  let rawAlpha = editable ? new Uint8Array(w * h) : null;
  if (rawAlpha) for (let i = 0; i < rawAlpha.length; i++) rawAlpha[i] = d[4 * i + 3];
  const useKey = l.mode !== 'none' && l.mode !== 'ink';
  let a = useKey
    ? colourMask(d, w, h, l.color, l.tol, l.soft, l.mode === 'edge')
    : new Uint8Array(w * h).fill(255);
  if (useKey && l.shades)
    for (let shade of l.shades) {
      let v = colourMask(d, w, h, shade, l.tol, l.soft, l.mode === 'edge');
      for (let i = 0; i < a.length; i++) a[i] = Math.min(a[i], v[i]);
    }
  // Compute independent masks using the unmodified image, then intersect coverage.
  const guidedResult = guided(l) ? guidedMask(l, d) : null;
  let learned = null;
  if (l.ai) {
    learned = useKey && l.clean ? new Uint8Array(a.length).fill(255) : a;
    applyAI(l, learned, d, originalFor(l));
  }
  if (l.clean && useKey) decontaminate(d, a, w, h, l.color);
  if (guidedResult) for (let k = 0; k < a.length; k++) a[k] = Math.min(a[k], guidedResult[k]);
  if (learned && learned !== a) for (let k = 0; k < a.length; k++) a[k] = Math.min(a[k], learned[k]);
  if (l.mode === 'ink') {
    const m = separateInk(d, l.color, rgb(l.foreground));
    for (let k = 0; k < a.length; k++) a[k] = Math.min(m[k], a[k]);
  }
  geometry(l, a);
  let rawForWand = null;
  for (let op of l.ops) {
    if (op.type !== 'wand') {
      stroke(a, l, op);
      continue;
    }
    let X = op.x - x,
      Y = op.y - y;
    if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
    let m = colourMask(
      rawForWand || (rawForWand = context(originalFor(l)).getImageData(x, y, w, h).data),
      w,
      h,
      op.color,
      op.tol,
      Math.min(12, Math.round(op.tol / 3)),
      true,
      [Y * w + X]
    );
    for (let i = 0; i < a.length; i++) {
      if (op.action === 'keep') a[i] = Math.min(a[i], 255 - m[i]);
      else if (op.action === 'add') a[i] = Math.max(a[i], 255 - m[i]);
      else a[i] = Math.min(a[i], m[i]);
    }
  }
  if (l.shift || l.feather) changeEdge(a, w, h, l.shift, l.feather);
  finishMatte(l, a);
  grade(l, d);
  let x0 = w,
    x1 = -1,
    y0 = h,
    y1 = -1;
  for (let v = 0, i = 0; v < h; v++)
    for (let u = 0; u < w; u++, i++) {
      let alpha = (d[4 * i + 3] = Math.round((d[4 * i + 3] * a[i]) / 255));
      if (alpha) {
        if (x0 > u) x0 = u;
        if (x1 < u) x1 = u;
        if (y0 > v) y0 = v;
        if (y1 < v) y1 = v;
      }
    }
  let bounds = x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  return { img, bounds, mask: a, rawAlpha };
}
function asCanvas(pic) {
  let c = cv(pic.width, pic.height);
  context(c, { willReadFrequently: true }).putImageData(pic, 0, 0);
  return c;
}
function activeImage() {
  let l = current();
  if (!l) return null;
  if (cache.layer !== l) {
    cache = {};
    let p = processLayer(l);
    cache = { layer: l, c: asCanvas(p.img), bounds: p.bounds };
  }
  return cache;
}
function alphaImage(pic) {
  let d = pic.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = d[i + 1] = d[i + 2] = d[i + 3];
    d[i + 3] = 255;
  }
  return pic;
}
// A labelled occupancy grid joins nearby components. Runs restrict each layer to its own cluster.
function groups(cfg) {
  const { gap, area, key, tol, alpha } = cfg;
  let step = Math.max(1, Math.ceil(Math.sqrt((W * H) / 3000000)), Math.ceil(gap / 2)),
    w = Math.ceil(W / step),
    h = Math.ceil(H / step),
    n = w * h;
  let bins = new Uint32Array(n),
    tags = new Uint32Array(n),
    q = new Uint32Array(n);
  for (let y = 0; y < H; y += 192) {
    let d = ctx.getImageData(0, y, W, Math.min(192, H - y)).data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] <= 10 || (!alpha && dist(d, i, key) <= tol)) continue;
      let p = i / 4,
        u = p % W,
        v = Math.floor(p / W) + y;
      bins[Math.floor(v / step) * w + Math.floor(u / step)]++;
    }
  }
  let ids = 0,
    found = [],
    jump = gap ? 2 : 1;
  for (let i = 0; i < n; i++)
    if (bins[i] && !tags[i]) {
      let tag = ++ids,
        size = 1,
        weight = 0,
        x0 = w,
        x1 = 0,
        y0 = h,
        y1 = 0;
      tags[i] = tag;
      q[0] = i;
      for (let j = 0; j < size; j++) {
        let v = q[j],
          x = v % w,
          y = Math.floor(v / w);
        weight += bins[v];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        for (let yy = Math.max(0, y - jump); yy <= Math.min(h - 1, y + jump); yy++)
          for (let xx = Math.max(0, x - jump); xx <= Math.min(w - 1, x + jump); xx++) {
            let k = yy * w + xx;
            if (bins[k] && !tags[k]) {
              tags[k] = tag;
              q[size++] = k;
            }
          }
      }
      if (weight >= area) {
        let x = Math.max(0, x0 * step - 2),
          y = Math.max(0, y0 * step - 2);
        found.push({
          tag,
          weight,
          x,
          y,
          w: Math.min(W, (x1 + 1) * step + 2) - x,
          h: Math.min(H, (y1 + 1) * step + 2) - y,
          region: { runs: [], step },
        });
      }
    }
  if (cfg.byRow) {
    let rows = [],
      line = null;
    for (let it of found.sort((a, b) => a.y - b.y)) {
      let item = Object.assign({}, it, { tags: [it.tag] });
      if (it.h > H * 0.58) {
        rows.push(item);
        continue;
      }
      let overlap = line ? Math.min(line.y + line.h, it.y + it.h) - it.y : 0;
      if (line && overlap >= Math.min(line.h, it.h) * 0.28) {
        let left = Math.min(line.x, it.x);
        line.w = Math.max(line.x + line.w, it.x + it.w) - left;
        line.x = left;
        line.h = Math.max(line.h, it.y + it.h - line.y);
        line.tags.push(it.tag);
        line.weight += it.weight;
      } else {
        line = item;
        rows.push(line);
      }
    }
    found = rows;
  }
  const total = found.length;
  found.sort((a, b) => b.weight - a.weight);
  found = found.slice(0, 100).sort((a, b) => a.y - b.y || a.x - b.x);
  let lookup = new Map();
  for (let l of found) for (let tag of l.tags || [l.tag]) lookup.set(tag, l.region.runs);
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < w) {
      let s = x,
        tag = tags[y * w + x];
      while (x < w && tags[y * w + x] === tag) x++;
      if (lookup.has(tag)) lookup.get(tag).push(y, s, x);
    }
  }
  return { found, total };
}
