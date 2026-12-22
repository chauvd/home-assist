import { limits } from '../configuration/limits';
export function ollamaConfig(env: NodeJS.ProcessEnv) {
  const origin = env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434';
  if (
    !/^http:\/\/(127\.0\.0\.1|localhost|ollama):[1-9]\d{0,4}$/.test(origin) ||
    Number(origin.split(':')[2]) > 65535
  ) {
    throw new Error(
      'OLLAMA_BASE_URL must be a local HTTP origin with a valid port',
    );
  }
  const model = env.OLLAMA_CHAT_MODEL?.trim();
  if (model && (!/^[\w][\w./:-]{0,127}$/.test(model) || /cloud/i.test(model))) {
    throw new Error('OLLAMA_CHAT_MODEL must identify a local model');
  }
  function limit(key: string, fallback: number, max: number) {
    const value = env[key] ?? String(fallback);
    if (!/^[1-9]\d*$/.test(value) || Number(value) > max)
      throw new Error('Invalid ' + key);
    return Number(value);
  }
  const warmup = env.OLLAMA_WARMUP ?? 'true';
  if (warmup !== 'true' && warmup !== 'false')
    throw Error('Invalid OLLAMA_WARMUP');
  return {
    warmup: warmup === 'true',
    keepAliveSeconds: limit('OLLAMA_KEEP_ALIVE_SECONDS', 1800, 86400),
    origin,
    model,
    timeoutMs: limit(
      limits.inference.key,
      limits.inference.fallback,
      limits.inference.max,
    ),
    concurrency: limit('OLLAMA_CONCURRENCY', 1, 4),
  };
}
