// Pure ECMAScript. All timestamps are UTC epoch milliseconds.
export const lowerBound = (a, t) => {
  let l = 0;
  let r = a.length;

  while (l < r) {
    const m = (l + r) >>> 1;
    if (a[m].time < t) l = m + 1;
    else r = m;
  }

  return l;
};

export const scale = (a, b, c, d) => ({
  map: v => c + ((v - a) * (d - c)) / (b - a),
  invert: v => a + ((v - c) * (b - a)) / (d - c),
});

export const bucket = (t, step) => Math.floor(t / step) * step;

export function validate(b, step) {
  if (
    !b ||
    !['time', 'open', 'high', 'low', 'close', 'volume', 'revision'].every(
      key => Number.isFinite(b[key]),
    ) ||
    !Number.isSafeInteger(b.time) ||
    b.time < 0 ||
    b.time % step ||
    !Number.isSafeInteger(b.revision) ||
    b.revision < 0 ||
    b.volume < 0 ||
    b.high < Math.max(b.open, b.close, b.low) ||
    b.low > Math.min(b.open, b.close)
  ) {
    throw Error('Invalid OHLCV snapshot');
  }

  return {...b};
}

export function aggregate(rows, step, base) {
  const out = [];

  for (const b of rows) {
    const time = bucket(b.time, step);
    const last = out.at(-1);

    if (last?.time === time) {
      last.high = Math.max(last.high, b.high);
      last.low = Math.min(last.low, b.low);
      last.close = b.close;
      last.volume += b.volume;
      last.count++;
      last.corrected ||= !!b.corrected;
    } else {
      out.push({...b, time, count: 1, corrected: !!b.corrected});
    }
  }

  return out.map(b => ({...b, expected: step / base}));
}

export class SeriesStore {
  #rows = [];

  constructor(base = 60000, capacity = 50000) {
    if (
      !Number.isSafeInteger(base) ||
      base <= 0 ||
      !Number.isSafeInteger(capacity) ||
      capacity < 1
    ) {
      throw Error('Invalid store options');
    }

    this.base = base;
    this.capacity = capacity;
    this.stats = {
      duplicates: 0,
      stale: 0,
      corrections: 0,
      conflicts: 0,
      dropped: 0,
    };
  }

  get first() {
    return this.#rows[0]?.time;
  }

  get last() {
    return this.#rows.at(-1)?.time;
  }

  get size() {
    return this.#rows.length;
  }

  setHistory(rows) {
    const next = new SeriesStore(this.base, this.capacity);
    const sorted = rows
      .map(bar => validate(bar, this.base))
      .sort((a, b) => a.time - b.time);

    for (const bar of sorted) next.upsert(bar);

    this.#rows = next.#rows;
    this.stats = {...next.stats};
  }

  upsert(input) {
    const b = validate(input, this.base);
    const a = this.#rows;
    const i = lowerBound(a, b.time);
    const old = a[i];

    if (old?.time === b.time) {
      if (b.revision < old.revision) {
        this.stats.stale++;
        return false;
      }

      if (b.revision === old.revision) {
        if (
          ['open', 'high', 'low', 'close', 'volume'].every(
            key => b[key] === old[key],
          )
        ) {
          this.stats.duplicates++;
        } else {
          this.stats.conflicts++;
        }

        return false;
      }

      b.corrected = !!old.corrected || i < a.length - 1;
      if (i < a.length - 1) this.stats.corrections++;
      a[i] = b;
    } else {
      if (a.length === this.capacity && i === 0) {
        this.stats.dropped++;
        return false;
      }

      b.corrected = i < a.length;
      if (b.corrected) this.stats.corrections++;
      a.splice(i, 0, b);
      if (a.length > this.capacity) a.shift();
    }

    return true;
  }

  visible(start, end, step) {
    if (!Number.isSafeInteger(step) || step < this.base || step % this.base) {
      throw Error('Timeframe must be a multiple of base');
    }

    const a = this.#rows;
    return aggregate(
      a.slice(
        lowerBound(a, bucket(start, step)),
        lowerBound(a, bucket(end, step) + step),
      ),
      step,
      this.base,
    );
  }

  gaps(start, end) {
    const a = this.#rows;
    const lo = lowerBound(a, start);
    const hi = lowerBound(a, end + 1);
    const out = [];
    let prev = a[lo - 1]?.time;

    for (let i = lo; i <= hi && i < a.length; i++) {
      const t = a[i].time;

      if (prev !== undefined && t - prev > this.base) {
        out.push({
          start: prev + this.base,
          end: t,
          count: (t - prev) / this.base - 1,
        });
      }

      prev = t;
    }

    return out.filter(g => g.end > start && g.start < end);
  }

  scenario({time, entry, stop, target, risk}) {
    if (!Number.isSafeInteger(time) || time % this.base) {
      throw Error('Scenario time must align to base interval');
    }

    return scenario(
      this.#rows.slice(lowerBound(this.#rows, time + this.base)),
      {time, entry, stop, target, risk},
      this.base,
      this.last,
    );
  }
}

export function scenario(rows, p, base, last) {
  const {entry, stop, target, risk, time} = p;
  const long = target > entry;

  if (
    ![entry, stop, target, risk, time].every(Number.isFinite) ||
    entry <= 0 ||
    stop <= 0 ||
    target <= 0 ||
    risk <= 0 ||
    !(long ? stop < entry : stop > entry && target < entry)
  ) {
    throw Error('Invalid scenario');
  }

  const loss = Math.abs(entry - stop);
  const result = {
    direction: long ? 'LONG' : 'SHORT',
    ratio: Math.abs(target - entry) / loss,
    quantity: risk / loss,
    riskPct: (loss / entry) * 100,
    outcome: 'open',
    bars: 0,
  };

  let expected = time + base;

  for (const b of rows) {
    if (b.time !== expected) {
      result.outcome = 'unknown: gap';
      break;
    }

    expected += base;
    result.bars++;

    const s = long ? b.low <= stop : b.high >= stop;
    const t = long ? b.high >= target : b.low <= target;

    if (s || t) {
      result.outcome = s && t ? 'ambiguous' : s ? 'stop' : 'target';
      result.outcomeTime = b.time;
      break;
    }
  }

  if (result.outcome === 'open' && last >= expected) {
    result.outcome = 'unknown: gap';
  }

  return result;
}

export class Viewport {
  constructor(step = 60000) {
    this.step = step;
    this.end = 0;
    this.span = 80 * step;
    this.follow = true;
  }

  live(last) {
    if (last !== undefined && this.follow) this.end = last + this.step * 3;
  }

  get start() {
    return this.end - this.span;
  }

  pan(delta) {
    this.end += delta;
    this.follow = false;
  }

  zoom(factor, anchor) {
    const old = this.span;
    this.span = Math.max(
      this.step * 8,
      Math.min(this.step * 2000, old * factor),
    );
    this.end = anchor + ((this.end - anchor) * this.span) / old;
    this.follow = false;
  }

  timeframe(step) {
    this.step = step;
    this.span = Math.max(step * 8, Math.min(step * 2000, this.span));
  }

  clamp(first, last) {
    if (first === undefined) return;
    this.end = Math.max(
      first + this.span * 0.1,
      Math.min(last + this.span * 0.9, this.end),
    );
  }
}

export function frame(store, view, width, height) {
  const plot = {
    left: 12,
    right: Math.max(13, width - 78),
    top: 28,
    bottom: Math.max(29, height - 30),
  };
  const x = scale(view.start, view.end, plot.left, plot.right);
  const bars = store.visible(view.start, view.end, view.step);
  let low = Infinity;
  let high = -Infinity;

  for (const b of bars) {
    low = Math.min(low, b.low);
    high = Math.max(high, b.high);
  }

  if (!bars.length) {
    low = 0;
    high = 1;
  }

  const pad = Math.max((high - low) * 0.1, Math.abs(high) * 0.0001, 0.000001);
  const y = scale(low - pad, high + pad, plot.bottom, plot.top);

  return {
    plot,
    x,
    y,
    bars,
    gaps: store.gaps(view.start, view.end),
    step: view.step,
    start: view.start,
    end: view.end,
  };
}
