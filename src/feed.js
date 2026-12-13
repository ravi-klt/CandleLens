// Snapshot protocol: reconnect requests an authoritative retained snapshot, followed by updates.
export function connectFeed(url, chart, {WebSocketImpl = WebSocket} = {}) {
  let socket;
  let timer;
  let closed = false;
  let attempt = 0;
  let initialized = false;

  function connect() {
    if (closed) return;

    chart.setStatus('connecting');
    socket = new WebSocketImpl(url);
    let ready = false;

    socket.onopen = () => chart.setStatus('syncing');
    socket.onmessage = event => {
      try {
        const message = JSON.parse(event.data);

        if (message.type === 'history') {
          if (!initialized) {
            chart.setHistory(message.bars);
          } else {
            for (const bar of message.bars) chart.pushUpdate(bar);
          }

          ready = true;
          initialized = true;
          attempt = 0;
          chart.setStatus('live');
        } else if (message.type === 'bar' && ready) {
          chart.pushUpdate(message.bar);
        }
      } catch {
        chart.setStatus('invalid feed');
      }
    };

    socket.onerror = () => socket.close();
    socket.onclose = () => {
      if (closed) return;

      chart.setStatus('reconnecting');
      timer = setTimeout(
        connect,
        Math.min(10000, 500 * 2 ** Math.min(attempt++, 5)),
      );
    };
  }

  connect();

  return () => {
    closed = true;
    clearTimeout(timer);

    if (socket) {
      socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
      socket.close();
    }
  };
}
