export const limits = {
  inference: { key: 'OLLAMA_TIMEOUT_MS', fallback: 180000, max: 300000 },
  speech: { key: 'SPEECH_TIMEOUT_MS', fallback: 30000, max: 120000 },
} as const;
