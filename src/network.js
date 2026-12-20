export async function account(action, params = {}) {
  const response = await fetch('/api/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data.user;
}

export function link(receive, offline) {
  let socket,
    attempt = 0;
  const retry = () => {
    offline();
    setTimeout(connect, Math.min(15000, 1000 * 2 ** attempt++));
  };
  async function connect() {
    try {
      await account('session');
      socket = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws',
      );
      socket.onmessage = (event) => receive(JSON.parse(event.data));
      socket.onopen = () => {
        attempt = 0;
      };
      socket.onclose = (event) => {
        if (event.code === 4001) location.reload();
        else retry();
      };
    } catch {
      retry();
    }
  }
  connect();
  return (type, options = {}) => {
    if (socket?.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify({ type, ...options }));
    return true;
  };
}
