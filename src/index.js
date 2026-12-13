import {SeriesStore, Viewport, frame} from './core.js';
import {draw} from './render.js';

export function createChart(
  host,
  {base = 60000, capacity = 50000, symbol = 'SYMBOL', onState = () => {}} = {},
) {
  const store = new SeriesStore(base, capacity);
  const view = new Viewport(base);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  if (!ctx) throw Error('Canvas unavailable');

  canvas.style.cssText =
    'display:block;width:100%;height:100%;touch-action:none;outline-offset:-2px';
  canvas.tabIndex = 0;
  canvas.setAttribute(
    'aria-label',
    'Financial chart. Arrow keys pan, plus/minus zoom, Home returns live.',
  );
  host.append(canvas);

  let w = 1;
  let h = 1;
  let raf = 0;
  let dead = false;
  let hover = null;
  let model = null;

  const opts = {symbol, integrity: true, scenario: null};
  const abort = new AbortController();
  const points = new Map();
  let status = 'offline';

  const report = () =>
    onState({
      status,
      follow: view.follow,
      size: store.size,
      stats: {...store.stats},
      scenario: opts.scenario ? store.scenario(opts.scenario) : null,
    });

  const schedule = () => {
    if (!dead && !raf) {
      raf = requestAnimationFrame(() => {
        raf = 0;
        model = frame(store, view, w, h);
        draw(ctx, w, h, model, hover, opts);
      });
    }
  };

  const change = () => {
    view.clamp(store.first, store.last);
    schedule();
    report();
  };

  const resize = (width = host.clientWidth, height = host.clientHeight) => {
    if (dead) return;

    w = Math.max(1, width);
    h = Math.max(1, height);

    const d = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    schedule();
  };

  const observer = new ResizeObserver(() => resize());
  observer.observe(host);

  const on = (name, fn, extra = {}) =>
    canvas.addEventListener(name, fn, {...extra, signal: abort.signal});

  const pos = event => {
    const rect = canvas.getBoundingClientRect();
    return {x: event.clientX - rect.left, y: event.clientY - rect.top};
  };

  const px = () => Math.max(1, w - 90);
  const anchor = x => view.start + ((x - 12) / px()) * view.span;

  on(
    'wheel',
    event => {
      event.preventDefault();
      view.zoom(
        Math.exp(Math.max(-300, Math.min(300, event.deltaY)) * 0.002),
        anchor(pos(event).x),
      );
      change();
    },
    {passive: false},
  );

  on('pointerdown', event => {
    canvas.setPointerCapture(event.pointerId);
    points.set(event.pointerId, pos(event));
    hover = pos(event);
    schedule();
  });

  on('pointermove', event => {
    const p = pos(event);
    const old = points.get(event.pointerId);
    hover = p;

    if (old) {
      if (points.size === 2) {
        const other = [...points.entries()].find(
          ([id]) => id !== event.pointerId,
        )[1];
        const a = Math.hypot(old.x - other.x, old.y - other.y);
        const b = Math.hypot(p.x - other.x, p.y - other.y);

        if (a > 5 && b > 5) view.zoom(a / b, anchor((old.x + other.x) / 2));
        view.pan((-(p.x - old.x) / 2 / px()) * view.span);
      } else {
        view.pan((-(p.x - old.x) / px()) * view.span);
      }

      points.set(event.pointerId, p);
      change();
    } else {
      schedule();
    }
  });

  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    on(name, event => points.delete(event.pointerId));
  }

  on('pointerleave', () => {
    if (!points.size) {
      hover = null;
      schedule();
    }
  });

  on('keydown', event => {
    if (event.key === 'ArrowLeft') view.pan(-view.span * 0.1);
    else if (event.key === 'ArrowRight') view.pan(view.span * 0.1);
    else if (event.key === '+' || event.key === '=') {
      view.zoom(0.8, view.end - view.span / 2);
    } else if (event.key === '-') {
      view.zoom(1.25, view.end - view.span / 2);
    } else if (event.key === 'Home') {
      view.follow = true;
      view.live(store.last);
    } else {
      return;
    }

    event.preventDefault();
    change();
  });

  const guard = () => {
    if (dead) throw Error('Chart destroyed');
  };

  const api = {
    setHistory(rows) {
      guard();
      store.setHistory(rows);
      view.follow = true;
      view.live(store.last);
      change();
    },
    pushUpdate(bar) {
      guard();
      const changed = store.upsert(bar);
      if (changed) view.live(store.last);
      change();
      return changed;
    },
    setSeries(name, rows) {
      guard();
      opts.symbol = String(name);
      opts.scenario = null;
      api.setHistory(rows);
    },
    setTimeframe(step) {
      guard();
      if (!Number.isSafeInteger(step) || step < base || step % base) {
        throw Error('Invalid timeframe');
      }
      view.timeframe(step);
      view.live(store.last);
      change();
    },
    setIntegrity(enabled) {
      guard();
      opts.integrity = !!enabled;
      schedule();
    },
    setScenario(scenario) {
      guard();
      if (scenario) store.scenario(scenario);
      opts.scenario = scenario ? {...scenario} : null;
      change();
    },
    setStatus(value) {
      guard();
      status = String(value);
      report();
    },
    goLive() {
      guard();
      view.follow = true;
      view.live(store.last);
      change();
    },
    zoom(factor) {
      guard();
      if (!Number.isFinite(factor) || factor <= 0) {
        throw Error('Invalid zoom factor');
      }
      view.zoom(factor, view.end - view.span / 2);
      change();
    },
    resize,
    destroy() {
      if (dead) return;
      dead = true;
      abort.abort();
      observer.disconnect();
      if (raf) cancelAnimationFrame(raf);
      points.clear();
      canvas.remove();
      store.setHistory([]);
      model = null;
      hover = null;
      opts.scenario = null;
    },
  };

  resize();
  return api;
}
