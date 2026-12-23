import { Readable } from 'node:stream';
import { createServer, type Socket } from 'node:net';
import { once } from 'node:events';
import { afterEach, describe, expect, it } from 'vitest';
import { speechConfig } from './speech';
import { decode, encode } from './wyoming';
import { PiperSynthesizer, WhisperRecognizer } from './wyoming.providers';
import { inputFormat, maxWaveBytes, readWave, writeWave } from './wave';

const signal = new AbortController().signal;
const pcm = Buffer.alloc(6400, 10);
const wav = writeWave(pcm, 16000);

async function mockService(respond: (client: Socket) => void) {
  const server = createServer(respond);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing port');
  return { endpoint: { host: '127.0.0.1', port: address.port }, server };
}

describe('WAV validation', () => {
  it('accepts mono PCM at 16 kHz', () => expect(readWave(wav)).toEqual(pcm));
  it.each([
    Buffer.alloc(0),
    Buffer.alloc(44),
    writeWave(pcm, 44100),
    wav.subarray(0, -1),
    Buffer.alloc(maxWaveBytes + 1),
  ])('rejects invalid audio %#', (bytes) => {
    expect(() => readWave(bytes)).toThrow();
  });
  it.each([
    { WHISPER_LANGUAGE: 'auto' },
    { WHISPER_LANGUAGE: 'und' },
    { WHISPER_LANGUAGE: 'en;ja' },
    { PIPER_PORT: '0' },
    { WHISPER_PORT: '65536' },
    { SPEECH_TIMEOUT_MS: '-1' },
    { WHISPER_HOST: 'ftp://example.org' },
    { PIPER_HOST: 'example.org' },
  ])('rejects invalid configuration %#', (env) => {
    expect(() => speechConfig(env)).toThrow();
  });
});

describe('Wyoming framing', () => {
  async function parse(buffer: Buffer) {
    async function* split() {
      for (const byte of buffer) yield Buffer.from([byte]);
    }
    const events = [];
    for await (const event of decode(split())) events.push(event);
    return events;
  }
  it('handles split headers, multibyte JSON, binary newlines and multiple events', async () => {
    const payload = Buffer.from([10, 0, 255, 10]);
    const events = await parse(
      Buffer.concat([
        encode('audio-chunk', { label: 'café' }, payload),
        Buffer.from('{"type":"transcript","data":{"text":"ok"}}\n'),
      ]),
    );
    expect(events[0]).toEqual({
      type: 'audio-chunk',
      data: { label: 'café' },
      payload,
    });
    expect(events[1].data.text).toBe('ok');
  });
  it.each([
    'bad\n',
    '{"type":"x","payload_length":-1}\n',
    '{"type":"x","data_length":999999}\n',
    '{"type":"x","payload_length":10}\nabc',
    '{}\n',
  ])('rejects bad frame %#', async (text) => {
    await expect(parse(Buffer.from(text))).rejects.toMatchObject({
      code: 'invalid_response',
    });
  });
});

describe('Wyoming providers over loopback', () => {
  const servers: ReturnType<typeof createServer>[] = [];
  const sockets = new Set<Socket>();
  async function service(handler: (client: Socket) => void) {
    const { endpoint, server } = await mockService((client) => {
      sockets.add(client);
      client.on('error', () => client.destroy());
      handler(client);
    });
    servers.push(server);
    return endpoint;
  }
  afterEach(async () => {
    for (const socket of sockets) socket.destroy();
    sockets.clear();
    await Promise.all(
      servers
        .splice(0)
        .map(
          (server) =>
            new Promise<void>((resolve) => server.close(() => resolve())),
        ),
    );
  });
  it('checks the advertised speech capability without sending audio', async () => {
    const endpoint = await service((client) =>
      client.once('data', (data) => {
        expect(data).toEqual(encode('describe'));
        client.end(encode('info', { asr: [{ name: 'test' }] }));
      }),
    );
    expect(await new WhisperRecognizer(endpoint, 2000).health()).toBe('ready');
    expect(await new PiperSynthesizer(endpoint, 2000).health()).toBe(
      'unavailable',
    );
  });
  it('allows a large Piper voice catalog only during discovery', async () => {
    const catalog = encode('info', {
      tts: [{ voices: [{ description: 'v'.repeat(95168) }] }],
    });
    const endpoint = await service((client) =>
      client.once('data', () => client.end(catalog)),
    );
    expect(await new PiperSynthesizer(endpoint, 2000).health()).toBe('ready');
    await expect(decode(Readable.from([catalog])).next()).rejects.toMatchObject(
      { code: 'invalid_response' },
    );
  });
  it.each([
    ['info', 128 * 1024],
    ['audio-chunk', 16 * 1024],
  ] as const)('bounds %s metadata during discovery', async (type, size) => {
    const frame = encode(type, { description: 'v'.repeat(size) });
    await expect(
      decode(Readable.from([frame]), true).next(),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });
  it('sends ordered PCM frames and accepts a transcript', async () => {
    const events: string[] = [];
    let language: unknown;
    const received: Buffer[] = [];
    const endpoint = await service((socket) => {
      async function reply() {
        for await (const event of decode(socket)) {
          events.push(event.type);
          if (event.type === 'transcribe') language = event.data.language;
          if (event.type === 'audio-chunk') received.push(event.payload);
          if (event.type === 'audio-stop') {
            socket.end(encode('transcript', { text: 'synthetic' }));
            return;
          }
        }
      }
      void reply().catch(() => socket.destroy());
    });
    expect(
      await new WhisperRecognizer(endpoint, 2000).transcribe(wav, signal),
    ).toBe('synthetic');
    expect(language).toBe('en');
    expect(events).toEqual([
      'transcribe',
      'audio-start',
      'audio-chunk',
      'audio-chunk',
      'audio-stop',
    ]);
    expect(Buffer.concat(received)).toEqual(pcm);
  });
  it.each([
    { language: 'ja', text: 'List lights' },
    { text: '\u7167\u660e\u3092\u8868\u793a' },
    { language: 'en', text: 'Show \u30e9\u30a4\u30c8' },
  ])('rejects wrong-language speech %#', async (data) => {
    const endpoint = await service((socket) =>
      socket.once('data', () => socket.end(encode('transcript', data))),
    );
    await expect(
      new WhisperRecognizer(endpoint, 2000).transcribe(wav, signal),
    ).rejects.toMatchObject({ code: 'language_mismatch' });
  });
  it('supports Japanese when configured and refuses Japanese playback for English', async () => {
    const text = '\u65e5\u672c\u8a9e';
    const endpoint = await service((socket) =>
      socket.once('data', () =>
        socket.end(encode('transcript', { text, language: 'ja-JP' })),
      ),
    );
    const { language } = speechConfig({ WHISPER_LANGUAGE: 'ja' });
    expect(
      await new WhisperRecognizer(endpoint, 2000, language).transcribe(
        wav,
        signal,
      ),
    ).toBe(text);
    await expect(
      new PiperSynthesizer(endpoint, 2000).synthesize(text, signal),
    ).rejects.toMatchObject({ code: 'language_mismatch' });
  });
  it('returns a playable WAV at the voice rate', async () => {
    const format = { ...inputFormat, rate: 22050 };
    const endpoint = await service((socket) =>
      socket.once('data', () =>
        socket.end(
          Buffer.concat([
            encode('audio-start', format),
            encode('audio-chunk', format, pcm),
            encode('audio-stop'),
          ]),
        ),
      ),
    );
    expect(
      await new PiperSynthesizer(endpoint, 2000).synthesize('hi', signal),
    ).toEqual(writeWave(pcm, 22050));
  });
  it.each(['invalid_response', 'no_speech', 'unavailable'])(
    'normalizes %s',
    async (code) => {
      const reply =
        code === 'unavailable'
          ? encode('error', { text: 'private' })
          : encode('transcript', { text: code === 'no_speech' ? '' : 123 });
      const endpoint = await service((socket) =>
        socket.once('data', () => socket.end(reply)),
      );
      await expect(
        new WhisperRecognizer(endpoint, 2000).transcribe(wav, signal),
      ).rejects.toMatchObject({ code });
    },
  );
  it('rejects an inconsistent sample rate', async () => {
    const endpoint = await service((socket) =>
      socket.once('data', () =>
        socket.end(
          Buffer.concat([
            encode('audio-start', inputFormat),
            encode('audio-chunk', { ...inputFormat, rate: 8000 }, pcm),
          ]),
        ),
      ),
    );
    await expect(
      new PiperSynthesizer(endpoint, 2000).synthesize('hi', signal),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });
  it('keeps two simultaneous transcripts and synthesized waveforms on their own sockets', async () => {
    const other = Buffer.alloc(6400, 20);
    const asr = await service((socket) => {
      async function reply() {
        for await (const event of decode(socket)) {
          if (event.type === 'audio-chunk') {
            socket.end(
              encode('transcript', {
                text: event.payload[0] === 10 ? 'Study' : 'Hall',
              }),
            );
            return;
          }
        }
      }
      void reply().catch(() => socket.destroy());
    });
    const tts = await service((socket) => {
      socket.once('data', (data) => {
        const bytes = data.includes('Study') ? pcm : other;
        socket.end(
          Buffer.concat([
            encode('audio-start', inputFormat),
            encode('audio-chunk', inputFormat, bytes),
            encode('audio-stop'),
          ]),
        );
      });
    });
    const recognize = new WhisperRecognizer(asr, 2000),
      synth = new PiperSynthesizer(tts, 2000);
    const replies = await Promise.all(
      [pcm, other].map(async (bytes) => {
        const text = await recognize.transcribe(
          writeWave(bytes, 16000),
          signal,
        );
        return [text, readWave(await synth.synthesize(text, signal))];
      }),
    );
    expect(replies).toEqual([
      ['Study', pcm],
      ['Hall', other],
    ]);
  });
  it('rejects a third request and cancels active sockets', async () => {
    const abort = new AbortController();
    const endpoint = await service((socket) =>
      socket.once('data', () => abort.abort()),
    );
    const provider = new WhisperRecognizer(endpoint, 2000);
    const pending = Promise.all([
      provider.transcribe(wav, abort.signal),
      provider.transcribe(wav, abort.signal),
    ]);
    await expect(provider.transcribe(wav, signal)).rejects.toMatchObject({
      code: 'busy',
    });
    await expect(pending).rejects.toMatchObject({ code: 'cancelled' });
  });
  it('times out silent servers and rejects oversized text before connecting', async () => {
    const endpoint = await service((socket) => socket.resume());
    const provider = new PiperSynthesizer(endpoint, 50);
    await expect(
      provider.synthesize('x'.repeat(501), signal),
    ).rejects.toMatchObject({ code: 'too_large' });
    await expect(provider.synthesize('hi', signal)).rejects.toMatchObject({
      code: 'timeout',
    });
  });
});
