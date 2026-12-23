import { createHash, randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { stripVTControlCharacters } from 'node:util';
import { workstationHeaders } from './workstation.mjs';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

if (process.argv[2] === '--fingerprint') {
  if (!process.env.ASSISTANT_HA_TOKEN_FILE)
    throw Error('Set ASSISTANT_HA_TOKEN_FILE to the dedicated token file.');
  const token = workstationHeaders().Authorization.slice('Bearer '.length);
  console.log(createHash('sha256').update(token).digest('hex'));
  process.exit(0);
}

const hostKey = resolve('private/satellite/credentials/workstation.key');
const local = !process.env.ASSISTANT_SATELLITE_KEY_FILE && existsSync(hostKey);
if (local) process.env.ASSISTANT_SATELLITE_KEY_FILE = hostKey;
const integrated = existsSync(resolve('private/compose-haos.env'));
const port =
  process.env.PORT ??
  (integrated ? (process.env.WEB_PORT ?? '4200') : local ? '3100' : '3000');
if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535)
  throw Error('Invalid API port');
const endpoint = 'http://127.0.0.1:' + port + '/api/satellite/turns';
const terminal = !!process.stdin.isTTY;
const lines = createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal,
});
let sessionId = randomUUID();
let pending;
lines.on('SIGINT', () => {
  if (pending) pending.abort();
  else lines.close();
});

async function turn(message) {
  const reset = message === '/reset';
  const body = reset ? { sessionId, reset: true } : { sessionId, message };
  if (reset) sessionId = randomUUID();
  const headers = { ...workstationHeaders(), 'X-Turn-Id': randomUUID() };
  pending = new AbortController();
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([pending.signal, AbortSignal.timeout(180000)]),
    });
    if (!response.ok) {
      const reason = {
        400: 'Invalid request.',
        401: 'Check your workstation credential.',
        403: 'Permission denied.',
        404: 'Satellite endpoint unavailable. Check the API version and port.',
        409: 'Duplicate turn ignored.',
        429: 'Assistant busy.',
      }[response.status];
      throw Error(reason ?? 'Assistant unavailable. Action outcome unknown.');
    }
    const reply = await response.json();
    if (
      typeof reply?.text !== 'string' ||
      !reply.text.trim() ||
      reply.text.length > (reply.kind === 'lights.list' ? 73728 : 16384)
    )
      throw Error('Invalid assistant reply.');
    const text = stripVTControlCharacters(reply.text).replace(
      /[\p{Cc}]/gu,
      (c) => (c === '\n' ? c : ' '),
    );
    console.log('Assistant: ' + text);
    if (reply.kind === 'unavailable' && !terminal) process.exitCode = 1;
  } catch (error) {
    if (pending.signal.aborted)
      throw Error('Cancelled. Any pending action is unverified.', {
        cause: error,
      });
    if (
      error instanceof TypeError ||
      error instanceof DOMException ||
      error instanceof SyntaxError
    )
      throw Error('API connection failed. Any pending action is unverified.', {
        cause: error,
      });
    throw error;
  } finally {
    pending = undefined;
  }
}

if (terminal) {
  console.log(
    'Type a message, /reset or /exit. Ctrl+C cancels a pending turn.',
  );
  lines.setPrompt('You: ');
  lines.prompt();
}
for await (const line of lines) {
  const message = line.trim();
  if (message === '/exit') break;
  if (message)
    try {
      await turn(message);
    } catch (error) {
      console.error(error.message);
      if (!terminal) {
        process.exitCode = 1;
        break;
      }
    }
  if (terminal) lines.prompt();
}
