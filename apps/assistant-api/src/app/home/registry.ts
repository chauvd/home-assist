import { invalid, record } from './home';
import { connectionOrigin } from './origin';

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

export class InvalidHomeSession extends Error {}
const currentUser = Symbol('current user');
export async function homeUser(
  origin: string,
  token: string,
  signal: AbortSignal,
) {
  const id = await registry(origin, token, signal, currentUser);
  if (!id) return invalid();
  return id;
}

// One authenticated exchange per read. Only issue the next command after
// validating the response to the previous one.
export function registry(
  origin: string,
  token: string,
  signal: AbortSignal,
  entity: readonly string[],
): Promise<string[]>;
export function registry(
  origin: string,
  token: string,
  signal: AbortSignal,
  entity?: string | typeof currentUser,
): Promise<string | null>;
export async function registry(
  origin: string,
  token: string,
  signal: AbortSignal,
  entity?: string | readonly string[] | typeof currentUser,
): Promise<string | string[] | null> {
  const destination = await connectionOrigin(origin, signal);
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(
      destination.replace(/^http/, 'ws') + '/api/websocket',
    );
    let phase:
      | 'user'
      | 'connect'
      | 'authentication'
      | 'ping'
      | 'entity'
      | 'device'
      | 'area' = 'connect';
    let id = 0;
    const areas = new Set<string>();
    const devices = new Set<string>();
    const batch = Array.isArray(entity);
    let done = false;
    function finish(value?: string | string[] | null) {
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
    function command(
      type: string,
      fields: Record<string, string | readonly string[]> = {},
    ) {
      socket.send(JSON.stringify({ type, id: ++id, ...fields }));
    }
    function collect(entry: unknown, id: string) {
      if (!record(entry) || entry.entity_id !== id) return invalid();
      const area = label(entry.area_id);
      if (area) areas.add(area);
      else if (entry.device_id !== null)
        devices.add(label(entry.device_id) ?? invalid());
    }
    function resolveAreas() {
      if (!areas.size) return finish(batch ? [] : null);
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
        if (frame.type === 'auth_invalid' && entity === currentUser) {
          reject(new InvalidHomeSession());
          return fail();
        }
        if (frame.type !== 'auth_ok') return fail();
        if (entity === currentUser) {
          phase = 'user';
          command('auth/current_user');
          return;
        }
        if (entity) {
          phase = 'entity';
          if (typeof entity === 'string')
            command('config/entity_registry/get', { entity_id: entity });
          else
            command('config/entity_registry/get_entries', {
              entity_ids: entity,
            });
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
      if (phase === 'user') {
        if (
          !record(row) ||
          typeof row.id !== 'string' ||
          !/^[a-f0-9]{32}$/.test(row.id) ||
          row.is_active === false
        )
          return fail();
        return finish(row.id);
      }
      if (phase === 'entity') {
        if (!entity || entity === currentUser || !record(row)) return fail();
        if (typeof entity === 'string') collect(row, entity);
        else
          for (const id of entity) {
            if (row[id] !== null) collect(row[id], id);
          }
        if (!devices.size) return resolveAreas();
        phase = 'device';
        command('config/device_registry/list');
      } else if (phase === 'device') {
        for (const device of devices) {
          const area = label(lookup(row, 'id', device).area_id);
          if (area) areas.add(area);
        }
        resolveAreas();
      } else {
        const names = [...areas].map(
          (id) => label(lookup(row, 'area_id', id).name) ?? invalid(),
        );
        if (
          !batch &&
          (!Array.isArray(row) ||
            row.filter((item) => record(item) && item.name === names[0])
              .length !== 1)
        )
          return invalid();
        finish(batch ? [...new Set(names)].sort() : names[0]);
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
