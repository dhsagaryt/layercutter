function drawSample() {
  source.width = 1080;
  source.height = 1200;
  const c = ctx,
    green = '#103f38',
    gold = '#e6b366',
    ivory = '#fff0cc',
    red = '#f17f52',
    mid = '#b44d34';
  c.fillStyle = green;
  c.fillRect(0, 0, 1080, 1200);
  function line(x, y, X, Y, t = 3, col = gold) {
    c.beginPath();
    c.strokeStyle = col;
    c.moveTo(x, y);
    c.lineTo(X, Y);
    c.lineWidth = t;
    c.stroke();
  }
  function dot(x, y, r, col = gold) {
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  function star(x, y, r, col = gold) {
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(x, y - r);
    for (let i = 0; i < 4; i++) {
      let a = ((i - 1) * Math.PI) / 2,
        b = a + Math.PI / 2;
      c.bezierCurveTo(
        x + r * 0.21 * Math.cos(a),
        y + r * 0.21 * Math.sin(a),
        x + r * 0.21 * Math.cos(b),
        y + r * 0.21 * Math.sin(b),
        x + r * Math.cos(b),
        y + r * Math.sin(b)
      );
    }
    c.fill();
  }
  function label(s, y, font, col, track = 0) {
    c.fillStyle = col;
    c.font = font;
    c.textAlign = 'center';
    c.letterSpacing = track + 'px';
    c.fillText(s, 540 + track / 2, y);
    c.letterSpacing = '0px';
  }
  c.strokeStyle = gold;
  c.lineWidth = 3;
  c.strokeRect(35, 35, 1010, 1130);
  c.lineWidth = 1.5;
  c.strokeRect(50, 50, 980, 1100);
  for (let x of [70, 1010])
    for (let y of [70, 1130]) {
      dot(x, y, 44, green);
      star(x, y, 42);
      dot(x, y, 6, green);
    }
  label('THE  SPICE  PANTRY', 157, 'bold 30px Arial, sans-serif', gold, 8);
  line(150, 145, 245, 145);
  line(835, 145, 930, 145);
  star(255, 145, 12);
  star(825, 145, 12);
  c.save();
  c.translate(540, 550);
  function petal(a, len, width, shade, indent = 0) {
    c.save();
    c.rotate((a * Math.PI) / 180);
    c.translate(0, -indent);
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(-width, -len * 0.27, -width * 0.55, -len * 0.63, 0, -len);
    c.bezierCurveTo(width * 0.55, -len * 0.63, width, -len * 0.27, 0, 0);
    c.fillStyle = shade;
    c.fill();
    c.strokeStyle = green;
    c.lineWidth = 7;
    c.stroke();
    c.beginPath();
    c.moveTo(0, -14);
    c.quadraticCurveTo(-width * 0.25, -len * 0.4, 0, -len * 0.8);
    c.strokeStyle = green;
    c.lineWidth = 4;
    c.stroke();
    c.restore();
  }
  for (let k = -6; k <= 6; k++) {
    let a = k * 0.245;
    dot(274 * Math.sin(a), -274 * Math.cos(a), k % 2 === 0 ? 6 : 4);
  }
  for (let s of [-1, 1]) {
    petal(37 * s, 244, 89, gold);
    petal(68 * s, 241, 80, red);
  }
  petal(0, 287, 105, red);
  for (let s of [-1, 1]) {
    petal(26 * s, 189, 78, ivory);
    petal(66 * s, 153, 52, gold);
  }
  petal(0, 164, 65, gold);
  for (let s of [-1, 1]) {
    petal(94 * s, 258, 60, gold);
    petal(107 * s, 146, 44, red);
  }
  dot(0, 0, 31, green);
  star(0, 0, 29, ivory);
  c.restore();
  star(212, 348, 28);
  star(868, 348, 28);
  star(256, 305, 12);
  star(824, 305, 12);
  label('Saffron', 838, 'italic 238px Georgia, "Times New Roman", serif', ivory, -7);
  label('HOUSE  BLEND', 927, 'bold 32px Arial, sans-serif', gold, 12);
  line(180, 1001, 496, 1001, 2);
  line(584, 1001, 900, 1001, 2);
  star(540, 1001, 23);
  dot(502, 1001, 4);
  dot(578, 1001, 4);
  label('Small batch   •   50 g', 1090, 'italic 42px Georgia, serif', ivory, 1);
}
