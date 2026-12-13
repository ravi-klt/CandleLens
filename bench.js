import {performance} from 'node:perf_hooks';
import {SeriesStore, Viewport, frame} from './src/core.js';

const s = new SeriesStore(60000, 50000);
const rows = Array.from({length: 50000}, (_, i) => ({
  time: i * 60000,
  open: 100,
  high: 102,
  low: 99,
  close: 101,
  volume: 10,
  revision: 1,
}));

let t = performance.now();
s.setHistory(rows);
console.log('50k history ms:', (performance.now() - t).toFixed(2));

const v = new Viewport();
v.live(s.last);
t = performance.now();

for (let i = 0; i < 1000; i++) {
  s.upsert({...rows.at(-1), revision: i + 2});
  frame(s, v, 1000, 500);
}

console.log('1000 update + visible model ms:', (performance.now() - t).toFixed(2));
console.log('Retained bars:', s.size);
