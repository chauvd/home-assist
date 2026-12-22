import { lookup } from 'node:dns/promises';
import { expect, it, vi } from 'vitest';
import { connectionOrigin, homeOrigin } from './origin';

vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }));

it.each(['10.0.0.2', '172.16.0.1', '172.31.255.254', '192.168.1.7'])(
  'accepts LAN origin %s',
  (host) => {
    expect(homeOrigin('http://' + host + ':8123/')).toBe(
      'http://' + host + ':8123',
    );
  },
);

it.each([
  '172.15.1.1',
  '172.32.0.1',
  '169.254.169.254',
  '0.0.0.0',
  'example.org',
  'ha.local.example.org',
  'user@ha.local',
  'ha.local/api',
  'ha.local?x',
  'ha.local#x',
])('rejects unsafe HTTP origin %s', (host) => {
  expect(() => homeOrigin('http://' + host)).toThrow();
});

it('pins a private address and refuses public answers on subsequent connections', async () => {
  const signal = new AbortController().signal;
  vi.mocked(lookup)
    .mockResolvedValueOnce({ address: '192.168.1.4', family: 4 })
    .mockResolvedValueOnce({ address: '203.0.113.4', family: 4 });
  await expect(connectionOrigin('http://ha.local:8123', signal)).resolves.toBe(
    'http://192.168.1.4:8123',
  );
  await expect(
    connectionOrigin('http://ha.local:8123', signal),
  ).rejects.toThrow('outside');
});

it('cancels pending name resolution', async () => {
  vi.mocked(lookup).mockReturnValueOnce(new Promise(() => undefined));
  const stop = new AbortController();
  const pending = connectionOrigin('http://ha.local', stop.signal);
  stop.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
});
