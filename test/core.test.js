import test from 'node:test';
import assert from 'node:assert/strict';
import {SeriesStore, Viewport, scale, frame} from '../src/core.js';

const b = (time, revision = 1, high = 12, low = 8) => ({
  time,
  revision,
  open: 10,
  close: 11,
  high,
  low,
  volume: 5,
});

test('dedupe stale conflict late corrections', () => {
  const s = new SeriesStore(60);
  s.setHistory([b(120), b(0)]);

  assert.equal(s.pushUpdate, undefined);
  assert.equal(s.upsert(b(120)), false);
  assert.equal(s.upsert(b(120, 0)), false);
  assert.equal(s.upsert(b(120, 1, 13)), false);
  assert.equal(s.upsert(b(60)), true);
  assert.equal(s.upsert(b(0, 2, 14)), true);
  assert.deepEqual(s.stats, {
    duplicates: 1,
    stale: 1,
    corrections: 2,
    conflicts: 1,
    dropped: 0,
  });
  assert.equal(s.visible(0, 180, 180)[0].high, 14);
  assert.equal(s.visible(0, 180, 180)[0].volume, 15);
});

test('gap and incomplete aggregation', () => {
  const s = new SeriesStore(60);
  s.setHistory([b(0), b(180)]);

  assert.deepEqual(s.gaps(0, 240), [{start: 60, end: 180, count: 2}]);
  assert.equal(s.visible(0, 240, 240)[0].count, 2);
});

test('capacity and atomic invalid history', () => {
  const s = new SeriesStore(60, 2);
  s.setHistory([b(0), b(60), b(120)]);

  assert.equal(s.first, 60);
  assert.equal(s.upsert(b(0)), false);
  assert.throws(() => s.setHistory([b(1)]));
  assert.equal(s.size, 2);
});

test('zoom anchor and detached live', () => {
  const v = new Viewport(60);
  v.live(6000);

  const a = v.start + v.span * 0.3;
  v.zoom(0.5, a);
  assert.ok(Math.abs((a - v.start) / v.span - 0.3) < 1e-10);

  const end = v.end;
  v.live(9000);
  assert.equal(v.end, end);
  assert.equal(scale(1, 5, 10, 100).invert(55), 3);
});

test('scenario ambiguity and gap', () => {
  const s = new SeriesStore(60);
  const p = {time: 0, entry: 10, stop: 9, target: 11, risk: 100};
  s.setHistory([b(0), b(60)]);
  assert.equal(s.scenario(p).outcome, 'ambiguous');

  s.setHistory([b(0), b(120)]);
  assert.equal(s.scenario(p).outcome, 'unknown: gap');
});

test('empty and flat scales finite', () => {
  const s = new SeriesStore(60);
  const v = new Viewport(60);
  assert.ok(Number.isFinite(frame(s, v, 500, 300).y.map(0)));

  s.setHistory([{...b(0), open: 10, close: 10, high: 10, low: 10}]);
  v.live(0);
  assert.ok(Number.isFinite(frame(s, v, 500, 300).y.map(10)));
});
