// Edge-aware propagation. Green and red brush marks provide foreground and background seeds.
// A compact working graph bounds memory. The final matte is evaluated against source pixels.
let smartMode = 'keep',
  smartSize = 24,
  guidedCache = null;
function marked(l, type) {
  return (l.guides || []).some((o) => o.type === type);
}
function guided(l) {
  return marked(l, 'keep') && marked(l, 'drop');
}
function guidedMask(l, d) {
  let sig = [originalFor(l), l.x, l.y, l.w, l.h, l.guides];
  if (guidedCache && sig.every((v, i) => guidedCache.sig[i] === v)) return guidedCache.a.slice();
  let { x, y, w, h } = l,
    ratio = Math.min(1, Math.sqrt(340000 / (w * h))),
    rw = Math.max(1, Math.round(w * ratio)),
    rh = Math.max(1, Math.round(h * ratio)),
    n = rw * rh;
  let c = cv(rw, rh),
    cc = context(c, { willReadFrequently: true });
  cc.imageSmoothingQuality = 'high';
  cc.drawImage(originalFor(l), x, y, w, h, 0, 0, rw, rh);
  const col = cc.getImageData(0, 0, rw, rh).data;
  cc.clearRect(0, 0, rw, rh);
  cc.lineCap = cc.lineJoin = 'round';
  for (let op of l.guides) {
    let p = op.pts;
    cc.strokeStyle = op.type === 'keep' ? '#00ff00' : '#ff0000';
    cc.lineWidth = Math.max(1.6, op.size * ratio);
    cc.beginPath();
    for (let k = 0; k < p.length; k += 2) cc.lineTo(((p[k] - x) * rw) / w, ((p[k + 1] - y) * rh) / h);
    if (p.length === 2) cc.lineTo(((p[0] - x) * rw) / w + 0.01, ((p[1] - y) * rh) / h);
    cc.stroke();
  }
  let marks = cc.getImageData(0, 0, rw, rh).data,
    fg = new Float32Array(n),
    bg = new Float32Array(n),
    delta = new Float32Array(n),
    right = new Float32Array(n),
    down = new Float32Array(n),
    fgSet = [],
    bgSet = [];
  function add(arr, p) {
    if (arr.length >= 32) return;
    for (let k of arr)
      if ((col[p] - col[k]) ** 2 + (col[p + 1] - col[k + 1]) ** 2 + (col[p + 2] - col[k + 2]) ** 2 < 420)
        return;
    arr.push(p);
  }
  // Use a regularly shuffled sample so long marks contribute colours from both ends.
  for (let t = 0; t < n; t++) {
    let i = (t * 11939) % n,
      p = i * 4;
    if (marks[p + 3] < 100) continue;
    add(marks[p + 1] > marks[p] ? fgSet : bgSet, p);
  }
  for (let i = 0; i < n; i++) {
    let m = i * 4,
      kind = marks[m + 3] > 110 ? (marks[m + 1] > marks[m] ? 1 : 2) : 0;
    fg[i] = kind === 1 ? 0 : 1e9;
    bg[i] = kind === 2 ? 0 : 1e9;
    if (kind === 1 && fgSet.length === 0) add(fgSet, m);
    if (kind === 2 && bgSet.length === 0) add(bgSet, m);
  }
  if (!fgSet.length || !bgSet.length) {
    guidedCache = { sig, a: new Uint8Array(w * h).fill(255), missing: true };
    return guidedCache.a.slice();
  }
  function distance(p, q) {
    let r = col[p] - col[q],
      g = col[p + 1] - col[q + 1],
      b = col[p + 2] - col[q + 2],
      a = col[p + 3] - col[q + 3];
    return 0.3 * r * r + 0.46 * g * g + 0.24 * b * b + 0.28 * a * a;
  }
  function nearest(p, arr) {
    let best = 1e6;
    for (let i = 0; i < arr.length; i++) best = Math.min(best, distance(p, arr[i]));
    return Math.sqrt(best);
  }
  function step(p, q) {
    const v = Math.sqrt(distance(p, q));
    return 0.65 + Math.min(700, Math.max(0, v - 4) ** 1.48 * 0.31);
  }
  for (let i = 0; i < n; i++) {
    let p = i * 4,
      a = nearest(p, fgSet),
      b = nearest(p, bgSet);
    delta[i] = (b - a) / (a + b + 14);
    if (i % rw) right[i] = step(p, p - 4);
    if (i >= rw) down[i] = step(p, p - 4 * rw);
  }
  function cost(i, j, k) {
    let t = delta[i];
    fg[i] = Math.min(fg[i], fg[j] + k + Math.max(0, -t) * 7);
    bg[i] = Math.min(bg[i], bg[j] + k + Math.max(0, t) * 7);
  }
  for (let it = 0; it < 3; it++) {
    for (let i = 0; i < n; i++) {
      if (i % rw) cost(i, i - 1, right[i]);
      if (i >= rw) cost(i, i - rw, down[i]);
    }
    for (let i = n - 1; i >= 0; i--) {
      if (i % rw < rw - 1) cost(i, i + 1, right[i + 1]);
      if (i < n - rw) cost(i, i + rw, down[i + rw]);
    }
  }
  let low = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let value = (0.69 * (bg[i] - fg[i])) / (bg[i] + fg[i] + 3) + 0.31 * delta[i];
    low[i] = fg[i] === 0 ? 1 : bg[i] === 0 ? 0 : ramp(0.5 + value * 4.5);
  }
  let a = new Uint8Array(w * h);
  for (let v = 0; v < h; v++)
    for (let u = 0; u < w; u++) {
      let i = v * w + u,
        j = i * 4,
        tx = ((u + 0.5) * rw) / w - 0.5,
        ty = ((v + 0.5) * rh) / h - 0.5,
        px = Math.round(tx),
        py = Math.round(ty),
        at = py * rw + px;
      if (
        px > 0 &&
        px < rw - 1 &&
        py > 0 &&
        py < rh - 1 &&
        low[at] === low[at - 1] &&
        low[at] === low[at + 1] &&
        low[at] === low[at - rw] &&
        low[at] === low[at + rw]
      ) {
        a[i] = low[at] * 255;
        continue;
      }
      let total = 0,
        vote = 0;
      for (let yy = Math.max(0, py - 1); yy <= Math.min(rh - 1, py + 1); yy++)
        for (let xx = Math.max(0, px - 1); xx <= Math.min(rw - 1, px + 1); xx++) {
          let b = yy * rw + xx,
            q = 4 * b,
            dr = col[q] - d[j],
            dg = col[q + 1] - d[j + 1],
            db = col[q + 2] - d[j + 2];
          let t = 1 / ((1 + (dr * dr + dg * dg + db * db) / 900) * (1 + (xx - tx) ** 2 + (yy - ty) ** 2));
          total += t;
          vote += low[b] * t;
        }
      a[i] = Math.round(255 * ramp((vote / total - 0.12) / 0.76));
    }
  guidedCache = { sig, a };
  return a.slice();
}
