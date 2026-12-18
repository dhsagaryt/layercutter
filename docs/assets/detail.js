let loupe = false;
function magnify() {
  if (!mouse || (!loupe && tool !== 'sample') || space) return;
  let p = sourcePoint(mouse, false);
  if (!inRect(p, workingRect())) return;
  const size = 119,
    n = 17,
    X = Math.floor(p.x),
    Y = Math.floor(p.y),
    x = mouse.x > sw - 165 ? mouse.x - 145 : mouse.x + 25,
    y = clamp(mouse.y - 95, 8, sh - 160);
  g.save();
  g.fillStyle = '#19243a';
  g.fillRect(x - 3, y - 3, size + 6, size + 30);
  g.imageSmoothingEnabled = false;
  g.drawImage(editingPhoto() ? originalFor(current()) : source, X - 8, Y - 8, n, n, x, y, size, size);
  let v = hex(sourcePixel(X, Y));
  g.fillStyle = v;
  g.fillRect(x + 8, y + size + 6, 12, 12);
  g.fillStyle = 'white';
  g.font = '12px monospace';
  g.fillText(v, x + 30, y + size + 17);
  g.lineWidth = 3;
  g.strokeStyle = '#141d30';
  g.strokeRect(x + 56, y + 56, 7, 7);
  g.strokeStyle = 'white';
  g.lineWidth = 1;
  g.strokeRect(x + 56, y + 56, 7, 7);
  g.restore();
}
function polyPoints(l) {
  let pts = [];
  for (let j = 0; j < l.pts.length; j += 2) pts.push([ox + l.pts[j] * zoom, oy + l.pts[j + 1] * zoom]);
  return pts;
}
function reshape(l, newBox) {
  if (!l || l.kind !== 'polygon' || newBox.pts) return newBox;
  const r = Object.assign({}, l, newBox);
  return Object.assign({}, newBox, {
    pts: l.pts.map((n, i) => (i % 2 ? r.y + ((n - l.y) * r.h) / l.h : r.x + ((n - l.x) * r.w) / l.w)),
  });
}
function pointDrag(l, index, s) {
  let pts = l.pts.slice();
  pts[index * 2] = s.x;
  pts[index * 2 + 1] = s.y;
  let x = W,
    y = H,
    right = 0,
    bottom = 0;
  for (let i = 0; i < pts.length; i += 2) {
    x = Math.min(x, pts[i]);
    y = Math.min(y, pts[i + 1]);
    right = Math.max(right, pts[i]);
    bottom = Math.max(bottom, pts[i + 1]);
  }
  x = clamp(Math.floor(x), 0, W - 1);
  y = clamp(Math.floor(y), 0, H - 1);
  return {
    pts,
    kind: 'polygon',
    x,
    y,
    w: Math.max(1, Math.ceil(right) - x),
    h: Math.max(1, Math.ceil(bottom) - y),
  };
}
