import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve, extname, sep} from 'node:path';

const root = process.cwd();
const base = 60000;
let seed = 42;

const rand = () =>
  ((seed = (Math.imul(1664525, seed) + 1013904223) | 0) >>> 0) / 4294967296;

let price = 100;

const make = time => {
  const open = price;
  const close = (price = Math.max(5, price + (rand() - 0.48) * 2));

  return {
    time,
    open,
    close,
    high: Math.max(open, close) + rand(),
    low: Math.min(open, close) - rand(),
    volume: 100 + Math.floor(rand() * 900),
    revision: 1,
  };
};

let time = Math.floor(Date.now() / base) * base;
const bars = [];

for (let i = 300; i >= 0; i--) {
  if (i < 30 || i > 35) bars.push(make(time - i * base));
}

const clients = new Set();

function send(socket, msg) {
  if (socket.destroyed) return;

  const b = Buffer.from(JSON.stringify(msg));
  let head;

  if (b.length < 126) {
    head = Buffer.from([129, b.length]);
  } else if (b.length < 65536) {
    head = Buffer.from([129, 126, b.length >> 8, b.length & 255]);
  } else {
    head = Buffer.from([
      129,
      127,
      0,
      0,
      0,
      0,
      b.length >>> 24,
      (b.length >>> 16) & 255,
      (b.length >>> 8) & 255,
      b.length & 255,
    ]);
  }

  if (socket.writableLength > 1e6) {
    socket.destroy();
    return;
  }

  socket.write(Buffer.concat([head, b]));
}

const broadcast = m => {
  for (const socket of clients) send(socket, m);
};

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');

    if (u.pathname === '/disconnect') {
      for (const socket of clients) socket.destroy();
      res.end('ok');
      return;
    }

    const p = resolve(root, '.' + (u.pathname === '/' ? '/index.html' : u.pathname));
    if (!p.startsWith(root + sep)) throw Error();

    const data = await readFile(p);
    res.setHeader(
      'Content-Type',
      {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
      }[extname(p)] || 'text/plain',
    );
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});

server.on('upgrade', (req, socket) => {
  if (req.url != '/feed' || !req.headers['sec-websocket-key']) {
    return socket.destroy();
  }

  const accept = createHash('sha1')
    .update(
      req.headers['sec-websocket-key'] +
        '258EAFA5-E914-47DA-95CA-C5AB0DC85B11',
    )
    .digest('base64');

  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' +
      accept +
      '\r\n\r\n',
  );
  clients.add(socket);
  socket.on('close', () => clients.delete(socket));
  socket.on('error', () => socket.destroy());
  socket.on('data', () => socket.end());
  send(socket, {type: 'history', bars});
});

let tick = 0;

setInterval(() => {
  tick++;
  let b = bars.at(-1);

  if (tick % 10 === 0) {
    time += base;
    b = make(time);
    bars.push(b);
  } else {
    const close = Math.max(5, b.close + (rand() - 0.5) * 0.6);
    b = {
      ...b,
      close,
      high: Math.max(b.high, close),
      low: Math.min(b.low, close),
      volume: b.volume + 10,
      revision: b.revision + 1,
    };
    price = close;
    bars[bars.length - 1] = b;
  }

  broadcast({type: 'bar', bar: b});
  if (tick % 7 === 0) broadcast({type: 'bar', bar: b});

  if (tick % 13 === 0) {
    const i = bars.length - 12;
    const old = bars[i];
    const correction = {...old, high: old.high + 0.3, revision: old.revision + 1};
    bars[i] = correction;
    broadcast({type: 'bar', bar: correction});
  }

  if (bars.length > 1000) bars.shift();
}, 1000);

server.listen(
  Number(process.env.PORT || 8080),
  '0.0.0.0',
  () => console.log('CandleLens running on port: ' + server.address().port),
);
