import { lookup } from 'node:dns/promises';
import { isIPv4 } from 'node:net';

function privateAddress(host: string) {
  return (
    isIPv4(host) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
  );
}

export function homeOrigin(raw: string) {
  const url = new URL(raw);
  const local =
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    privateAddress(url.hostname) ||
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.local$/.test(url.hostname);
  if (
    (raw !== url.origin && raw !== url.origin + '/') ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))
  )
    throw Error('Unsupported Home Assistant origin');
  return url.origin;
}

// Pin the validated address for this connection. Never resolve the name again
// between checking the LAN boundary and sending a credential.
export async function connectionOrigin(origin: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const url = new URL(homeOrigin(origin));
  if (url.protocol !== 'http:') return url.origin;
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
  if (!url.hostname.endsWith('.local')) return url.origin;
  const { address } = await new Promise<{ address: string }>(
    (resolve, reject) => {
      const abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      lookup(url.hostname, { family: 4 })
        .then(resolve, reject)
        .finally(() => signal.removeEventListener('abort', abort));
    },
  );
  signal.throwIfAborted();
  if (!privateAddress(address))
    throw Error('Home Assistant is outside the trusted LAN');
  url.hostname = address;
  return url.origin;
}
