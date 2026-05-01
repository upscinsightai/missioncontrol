// War Room client — bundled with esbuild
// This is the browser-side WebSocket client logic (separate from the HTML)
const WS_URL = `ws://${location.hostname}:7860`;

export function createWarRoomClient(onMessage) {
  let ws = null;

  function connect() {
    ws = new WebSocket(WS_URL);
    ws.onopen = () => onMessage({ type: 'connected' });
    ws.onmessage = (e) => {
      try { onMessage(JSON.parse(e.data)); } catch {}
    };
    ws.onclose = () => {
      onMessage({ type: 'disconnected' });
      setTimeout(connect, 3000);
    };
    ws.onerror = () => ws.close();
  }

  function send(data) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
    }
  }

  function disconnect() {
    if (ws) ws.close();
  }

  connect();
  return { send, disconnect };
}
