# CandleLens

Dependency-free financial chart engine, native ES modules, Canvas 2D and
TypeScript declarations. Node 22+ for the local demonstration. No install or
build required.

```sh
npm test
npm run bench
npm start
```

Open http://127.0.0.1:8080. If occupied, PowerShell:
`$env:PORT=18765; npm start` (Unix: `PORT=18765 npm start`). The local synthetic
WebSocket sends history then one update per second, creates a new simulated
minute every ten seconds, injects duplicates and older revisions, and has a
deliberate six-minute hole. Click Simulate disconnect to force reconnect. No
external data or API keys. Synthetic prices are not market quotes.

## Integration

```js
import {createChart} from './src/index.js';

const chart = createChart(document.querySelector('#chart'), {symbol: 'BTC/USD'});
chart.setHistory([
  {
    time: 1800000000000,
    open: 100,
    high: 102,
    low: 98,
    close: 101,
    volume: 12,
    revision: 1,
  },
]);
chart.pushUpdate({
  time: 1800000000000,
  open: 100,
  high: 103,
  low: 98,
  close: 102,
  volume: 15,
  revision: 2,
});
chart.setTimeframe(300000);
// teardown: stop external feed before destroying chart
chart.destroy();
```

Container must have explicit height. `src/feed.js` exports
`connectFeed(url,chart)` returning a cleanup function. One chart instance per
symbol; `setSeries` replaces history and name. Multiple independent instances
supported. API uses UTC epoch milliseconds, base-aligned complete OHLCV
snapshots and monotonic per-bar integer revisions (not raw trades or deltas).
Equal revision with divergent payload is a conflict, lower revision stale,
identical revision duplicate. Reconnect merges server history and then live
events; server must send history first and retain all missed updates. No silent
invented candles. A production provider needs an adapter, snapshot
cursor/sequence, authoritative reconciliation for deletions, auth and market
calendar.

## Research and choices

- TradingView / Lightweight Charts:
  https://tradingview.github.io/lightweight-charts/examples ;
  https://tradingview.github.io/lightweight-charts/docs/release-notes — real-time
  interaction, historical update and viewport edge cases.
- Highcharts Stock:
  https://www.highcharts.com/docs/stock/data-grouping — group OHLC instead of
  discarding extrema.
- amCharts:
  https://docs.amcharts.com/v5/charts/xy-chart/axes/gapless-date-axis/ —
  deliberately choose elapsed-time axis instead of hiding holes.
- ECharts: https://echarts.apache.org/en/cheat-sheet.html — explicit zoom and
  series configuration.
- uPlot: https://github.com/leeoniya/uPlot — Canvas streaming and performance
  discipline.
- D3: https://d3js.org/d3-scale/linear and https://d3js.org/d3-zoom —
  invertible transforms and anchored zoom.
- TradingView datafeed gaps:
  https://my.tradingview.com/charting-library-docs/latest/connecting_data/Datafeed-Issues/
  — missing periods need honest representation.

Documentation comparison, not measured competitor benchmarks. No code imported
from these libraries. Two integrated features: (1) integrity lens with true
elapsed-time gaps, partial aggregation markers, historical correction markers
and event counters; (2) scenario lens with long/short risk, reward, sizing and
subsequent base-bar outcome classification, including unknown gaps and same-bar
ambiguity. Position drawing exists in TradingView; differentiation is explicit
uncertainty, integrated with feed quality. Scenario assumes hypothetical entry
at selected base candle close; current forming candle outcomes are provisional,
no fees/slippage/fill modeling.

## Architecture

`core.js`: private sorted store, binary lower bound, bounded history, pure
aggregation, viewport and coordinate transforms, scenario and visible frame.
`render.js`: Canvas-only drawing. `index.js`: public facade, DOM input and
lifecycle. `feed.js`: transport with bounded exponential reconnect. `server.js`:
local demonstration only. Port the core and frame contract to Dart; replace
Canvas with CustomPainter and DOM adapter with gesture handling. No DOM access in
core. No global raw data. Raw data is still inspectable by anyone controlling
their browser; do not send secrets or unauthorized history. Server is a minimal
one-way WebSocket demo, not a production RFC-complete server, and binds to
loopback only.

## Trade-offs and limitations

Sorted array supports binary lookup, O(n) historical insertion and eviction;
appropriate for bounded 50k history and low-rate streams. Visible aggregation
scans only relevant base bars, capped viewport to 2000 displayed intervals; not
pixel-adaptive LOD, very large timeframe ratios can be expensive. One canvas
repaints on demand, no perpetual animation; overlay-only redraw optimization
deferred. Fixed axis gutters, UTC elapsed time and linear price scale; no
exchange calendar, indicators, drawing suite, volume pane, multi-pane comparison
or order execution. History revisions require a trustworthy upstream contract.
Scenario outcomes do not prove execution. Touch/pinch and cleanup implemented
but full device, long-run heap and cross-browser testing still needed.
`destroy()` cleans chart resources; feed ownership is separate and must be
stopped by consumer. No claim of perfect production readiness.

## Demo video (2 minutes)

0:00–0:20: show live updating candles, identify synthetic feed and zero
dependencies.  
0:20–0:45: pan, zoom, switch timeframe, show detached view doesn't jump; return
live.  
0:45–1:10: highlight amber gap, correction marker and duplicate counters;
simulate disconnect.  
1:10–1:35: inspect scenario, explain ambiguous OHLC path and unknown missing
data.  
1:35–2:00: show core/renderer/API separation, tests and benchmark; mention
limitations and Flutter port.

## Verification

`npm test` covers revisions, gaps, aggregation, bounded retention, invalid
history, zoom anchor, follow state, scenario ambiguity and empty/flat scales.
`npm run bench` measures core only, not FPS or memory. A local Node WebSocket
client confirmed history and live updates. Browser/device validation remains a
submission checklist item.
