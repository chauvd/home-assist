import { it, expect, vi, afterEach } from 'vitest';
import { ChatSessions } from './sessions';
import type { ChatContext } from '../inference/language-model';

afterEach(() => vi.useRealTimers());
it('isolates histories, trims complete pairs, and expires idle sessions', async () => {
  vi.useFakeTimers();
  const sessions = new ChatSessions();
  const generate = vi
    .fn<(context: ChatContext) => Promise<string>>()
    .mockResolvedValue('reply');
  const first = await sessions.turn('new', 'first', generate);
  for (let i = 0; i < 6; i++)
    await sessions.turn(first.sessionId, String(i), generate);
  expect(generate.mock.lastCall?.[0].history.map((m) => m.content)).toEqual([
    '1',
    'reply',
    '2',
    'reply',
    '3',
    'reply',
    '4',
    'reply',
  ]);
  await sessions.turn('new', 'second', generate);
  expect(generate.mock.lastCall?.[0].history).toEqual([]);
  await sessions.turn(undefined, 'one shot', generate);
  expect(generate.mock.lastCall?.[0].history).toEqual([]);
  vi.advanceTimersByTime(600001);
  await expect(
    sessions.turn(first.sessionId, 'late', generate),
  ).rejects.toMatchObject({ status: 404 });
});
it('rejects concurrent turns and never retains failed input', async () => {
  const sessions = new ChatSessions();
  const first = await sessions.turn('new', 'hello', async () => 'hi');
  const pending = sessions.turn(first.sessionId, 'private', async () => {
    throw Error('failed');
  });
  const overlapping = sessions.turn(
    first.sessionId,
    'other',
    async () => 'other',
  );
  await expect(pending).rejects.toThrow('failed');
  await expect(overlapping).rejects.toMatchObject({ status: 429 });
  await sessions.turn(first.sessionId, 'next', async (ctx) => {
    expect(ctx.history).toEqual([
      { role: 'user', content: 'hello' },
      { role: 'assistant', content: 'hi' },
    ]);
    return 'ok';
  });
  sessions.clear();
  await expect(
    sessions.turn(first.sessionId, 'late', async () => 'bad'),
  ).rejects.toMatchObject({ status: 404 });
});
it('bounds the number of active sessions', async () => {
  const sessions = new ChatSessions();
  for (let i = 0; i < 32; i++) await sessions.turn('new', 'x', async () => 'y');
  await expect(
    sessions.turn('new', 'x', async () => 'y'),
  ).rejects.toMatchObject({ status: 429 });
  sessions.clear();
});
