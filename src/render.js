// Canvas adapter: receives a render model, never owns raw history.
const fmt = n => n.toLocaleString('en-US', {maximumFractionDigits: 4});
const stamp = t =>
  new Date(t).toISOString().slice(5, 16).replace('T', ' ');

export function draw(ctx, w, h, f, hover, options) {
  const {plot: p, x, y, bars, step} = f;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#101923';
  ctx.fillRect(0, 0, w, h);
  ctx.font = '11px system-ui';
  ctx.textBaseline = 'middle';

  const line = (a, b, c, d, color, dash = []) => {
    ctx.strokeStyle = color;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.lineTo(c, d);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  const text = (value, a, b, color = '#94a3b8') => {
    ctx.fillStyle = color;
    ctx.fillText(value, a, b);
  };

  for (let i = 0; i <= 5; i++) {
    const yy = p.top + ((p.bottom - p.top) * i) / 5;
    line(p.left, yy, p.right, yy, '#263445');
    text(fmt(y.invert(yy)), p.right + 7, yy);
  }

  for (let i = 0; i < 5; i++) {
    const xx = p.left + ((p.right - p.left) * i) / 5;
    line(xx, p.top, xx, p.bottom, '#263445');
    text(stamp(x.invert(xx)), xx, p.bottom + 15);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(p.left, p.top, p.right - p.left, p.bottom - p.top);
  ctx.clip();

  if (options.integrity) {
    for (const g of f.gaps) {
      const a = x.map(g.start);
      const b = x.map(g.end);

      ctx.fillStyle = '#eab30822';
      ctx.fillRect(a, p.top, b - a, p.bottom - p.top);
      if (b - a > 35) text(`${g.count} missing`, a + 3, p.top + 12, '#facc15');
    }
  }

  const cw = Math.max(
    1,
    Math.min(18, (x.map(f.start + step) - x.map(f.start)) * 0.72),
  );

  for (const b of bars) {
    const xx = x.map(b.time + step / 2);
    const color = b.close >= b.open ? '#2dd4a0' : '#f87171';

    line(xx, y.map(b.high), xx, y.map(b.low), color);
    ctx.fillStyle = color;
    ctx.fillRect(
      xx - cw / 2,
      Math.min(y.map(b.open), y.map(b.close)),
      cw,
      Math.max(1, Math.abs(y.map(b.close) - y.map(b.open))),
    );

    if (
      options.integrity &&
      (b.corrected || (b.count < b.expected && b !== bars.at(-1)))
    ) {
      ctx.fillStyle = b.corrected ? '#60a5fa' : '#facc15';
      ctx.fillRect(xx - 2, y.map(b.high) - 6, 4, 4);
    }
  }

  if (options.scenario) {
    const s = options.scenario;
    const a = x.map(s.time + step / 2);

    for (const [value, color, label] of [
      [s.entry, '#60a5fa', 'Entry'],
      [s.stop, '#f87171', 'Stop'],
      [s.target, '#2dd4a0', 'Target'],
    ]) {
      line(a, y.map(value), p.right, y.map(value), color, [5, 3]);
      text(label, Math.max(p.left, a) + 4, y.map(value) - 8, color);
    }
  }

  ctx.restore();

  if (
    hover &&
    hover.x >= p.left &&
    hover.x <= p.right &&
    hover.y >= p.top &&
    hover.y <= p.bottom
  ) {
    const t = Math.floor(x.invert(hover.x) / step) * step;
    const b = bars.find(bar => bar.time === t);
    const xx = x.map(t + step / 2);

    line(xx, p.top, xx, p.bottom, '#8294a8', [4, 4]);
    line(p.left, hover.y, p.right, hover.y, '#8294a8', [4, 4]);
    text(fmt(y.invert(hover.y)), p.right + 4, hover.y, '#fff');
    text(
      b
        ? `${stamp(t)}  O ${fmt(b.open)} H ${fmt(b.high)} L ${fmt(b.low)} C ${fmt(b.close)}  V ${fmt(b.volume)}  ${b.count}/${b.expected}`
        : `${stamp(t)}  No data`,
      p.left,
      13,
      '#e2e8f0',
    );
  } else {
    text(options.symbol + ' · ' + step / 60000 + 'm · UTC', p.left, 13, '#e2e8f0');
  }
}
