import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { InferenceController } from './inference.controller';
import {
  LANGUAGE_MODEL,
  InferenceError,
  type LanguageModel,
} from './language-model';

describe('inference transport', () => {
  let app: INestApplication;
  let url: string;
  const chat = vi.fn<LanguageModel['chat']>();
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [InferenceController],
      providers: [
        {
          provide: LANGUAGE_MODEL,
          useValue: {
            health: async () => ({ status: 'disabled', readiness: 'disabled' }),
            chat,
          },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.listen(0, '127.0.0.1');
    url = (await app.getUrl()) + '/inference';
  });
  afterAll(async () => {
    await app.close();
  });
  function send(body: unknown) {
    return fetch(url + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }
  it('reports disabled without blocking application startup', async () => {
    expect(await (await fetch(url + '/health')).json()).toEqual({
      status: 'disabled',
      readiness: 'disabled',
    });
  });
  it.each([
    { message: ' ' },
    { message: 'x'.repeat(4097) },
    { message: 'a', model: 'other' },
    { message: 'a', stream: 1 },
  ])('rejects invalid requests %#', async (body) => {
    expect((await send(body)).status).toBe(400);
    expect(chat).not.toHaveBeenCalled();
  });
  it('collects text and exposes only assistant content', async () => {
    chat.mockImplementationOnce(async function* () {
      yield 'one';
      yield ' two';
    });
    expect(await (await send({ message: 'hi' })).json()).toEqual({
      message: 'one two',
    });
  });
  it('does not expose provider exceptions', async () => {
    chat.mockImplementationOnce(() => {
      throw new Error('private');
    });
    const res = await send({ message: 'hi' });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'unavailable' });
  });
  it('ends an interrupted stream with a typed error', async () => {
    chat.mockImplementationOnce(async function* () {
      yield 'one';
      throw new InferenceError('timeout');
    });
    const res = await send({ message: 'hi', stream: true });
    expect(res.headers.get('content-type')).toContain('application/x-ndjson');
    expect(
      (await res.text())
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
    ).toEqual([
      { type: 'delta', text: 'one' },
      { type: 'error', error: 'timeout' },
    ]);
  });
});
