import { invalid, record } from './home';

function label(value: unknown) {
  if (value === null) return null;
  if (typeof value !== 'string' || !value.trim() || value.length > 255)
    return invalid();
  return value;
}
function lookup(rows: unknown, key: string, id: string) {
  if (!Array.isArray(rows)) return invalid();
  const row: unknown = rows.find((item) => record(item) && item[key] === id);
  if (!record(row)) return invalid();
  return row;
}

// One authenticated exchange per read. Only issue the next command after
// validating the response to the previous one.
export function registry(
  origin: string,
  token: string,
  signal: AbortSignal,
  entity?: string,
): Promise<string | null> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(
      origin.replace(/^http/, 'ws') + '/api/websocket',
    );
    let phase:
      'connect' | 'authentication' | 'ping' | 'entity' | 'device' | 'area' =
      'connect';
    let id = 0;
    let target = '';
    let done = false;
    function finish(value?: string | null) {
      if (done) return;
      done = true;
      signal.removeEventListener('abort', fail);
      socket.close();
      if (value === undefined)
        reject(new Error('Home Assistant WebSocket unavailable'));
      else resolve(value);
    }
    function fail() {
      finish();
    }
    function command(type: string, fields: Record<string, string> = {}) {
      socket.send(JSON.stringify({ type, id: ++id, ...fields }));
    }
    function area(value: unknown) {
      const areaId = label(value);
      if (!areaId) return finish(null);
      target = areaId;
      phase = 'area';
      command('config/area_registry/list');
    }
    function receive(raw: unknown) {
      if (typeof raw !== 'string' || raw.length > 1024 * 1024) return fail();
      const frame: unknown = JSON.parse(raw);
      if (!record(frame)) return fail();
      if (phase === 'connect') {
        if (frame.type !== 'auth_required') return fail();
        phase = 'authentication';
        socket.send(JSON.stringify({ type: 'auth', access_token: token }));
        return;
      }
      if (phase === 'authentication') {
        if (frame.type !== 'auth_ok') return fail();
        if (entity) {
          phase = 'entity';
          command('config/entity_registry/get', { entity_id: entity });
        } else {
          phase = 'ping';
          command('ping');
        }
        return;
      }
      if (frame.id !== id) return fail();
      if (phase === 'ping')
        return frame.type === 'pong' ? finish(null) : fail();
      if (frame.type !== 'result' || frame.success !== true) return fail();
      const row = frame.result;
      if (phase === 'entity') {
        if (!record(row) || row.entity_id !== entity) return fail();
        if (row.area_id !== null || row.device_id === null)
          return area(row.area_id);
        target = label(row.device_id) ?? invalid();
        phase = 'device';
        command('config/device_registry/list');
      } else if (phase === 'device') {
        area(lookup(row, 'id', target).area_id);
      } else {
        finish(label(lookup(row, 'area_id', target).name) ?? invalid());
      }
    }
    signal.addEventListener('abort', fail, { once: true });
    socket.onerror = fail;
    socket.onclose = fail;
    socket.onmessage = (event) => {
      if (done) return;
      try {
        receive(event.data);
      } catch {
        fail();
      }
    };
  });
}
