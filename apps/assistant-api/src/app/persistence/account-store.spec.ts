import { mkdtempSync, writeFileSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { PostgresRecords } from './records';
import { PostgresEvents } from './events';
import { PostgresPreferences } from './preferences';
import { it, expect, vi } from 'vitest';
import { spokenFeedback } from '@home-assist/contracts';
import { profileAction, AccountStore, parseExchange } from './account-store';
it.each([
  null,
  { action: 'clearHistory', owner: 'other' },
  { action: 'forget' },
  { action: 'remember', value: 'password: example' },
  { action: 'remember', value: ' ' },
  { action: 'remember', value: 'x'.repeat(257) },
  { action: 'order', value: 'untrusted' },
])('rejects malformed or unsafe personal-data changes %#', (input) => {
  expect(() => profileAction(input)).toThrow();
});
it('accepts an explicit note', () =>
  expect(profileAction({ action: 'remember', value: '  Tea  ' })).toEqual({
    action: 'remember',
    value: 'Tea',
  }));

it('uses only saved notes as context and keeps chat available if storage fails', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'assistant-account-'));
  const file = join(dir, 'runtime');
  writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 });
  vi.stubEnv('ASSISTANT_DB_PASSWORD_FILE', file);
  vi.stubEnv('ASSISTANT_SATELLITES_FILE', 'test');
  const store = new AccountStore();
  const owner = 'a'.repeat(32);
  try {
    const list = vi
      .spyOn(PostgresRecords.prototype, 'list')
      .mockResolvedValueOnce([
        {
          id: 'note',
          message: 'Tea',
          created: new Date(),
          expires: new Date(),
          reply: null,
        },
      ])
      .mockRejectedValue(Error('offline'));
    const save = vi
      .spyOn(PostgresRecords.prototype, 'add')
      .mockRejectedValue(Error('offline'));
    vi.spyOn(PostgresPreferences.prototype, 'read').mockRejectedValue(
      Error('offline'),
    );
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const append = vi
      .spyOn(PostgresEvents.prototype, 'append')
      .mockRejectedValue(Error('offline'));
    const audit = { operation: 'state', outcome: 'lights.state', elapsedMs: 2 };
    await store.audit(owner, 'turn', audit, {
      before: 'api key: sensitive',
      response: 'off',
      speechText: 'off',
      verification: 'read',
      fallback: 'none',
      model: 'fixture',
      prompt: 'v1',
    });
    expect(append).toHaveBeenCalledWith(owner, 'turn', audit, undefined);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('sensitive');
    const ctx = await store.context(owner);
    expect(ctx?.history[0].content).toContain('Tea');
    expect(list).toHaveBeenCalledWith(owner, 'memory');
    expect(await store.context(owner)).toBeUndefined();
    expect(await store.order(owner)).toBe('name');
    await store.record(owner, 'api key: secret', 'sensitive');
    expect(save).not.toHaveBeenCalled();
    await store.record(owner, 'question', 'response');
    expect(save).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain('question');
    await expect(
      store.profile(owner, { action: 'remember', value: 'note' }),
    ).rejects.toMatchObject({ status: 503 });
  } finally {
    await store.onModuleDestroy();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    rmSync(file);
    rmdirSync(dir);
  }
});

it.each<[string, string | undefined]>([
  ['Thank you!', 'up'],
  ["That didn't work.", 'down'],
  ['That wasn\u2019t correct', 'down'],
  ['Thanks, switch off the lights', undefined],
  ['That was correct unless it changed', undefined],
])('limits voice reactions to whole phrases: %s', (text, expected) => {
  expect(spokenFeedback(text)).toBe(expected);
});
it('rejects malformed exchange metadata and attempts to set the owner', () => {
  const id = '12345678-1234-4123-a234-123456789012';
  const item = { id, conversationId: id, transcript: 'List lights' };
  expect(parseExchange(item)).toEqual(item);
  for (const extra of [
    { owner: 'someone' },
    { transcript: ' ' },
    { transcript: 'a'.repeat(4097) },
    { conversationId: 'login' },
  ]) {
    expect(() => parseExchange({ ...item, ...extra })).toThrow();
  }
});
