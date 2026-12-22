export const limits = {
  inference: { key: 'OLLAMA_TIMEOUT_MS', fallback: 180000, max: 300000 },
  speech: { key: 'SPEECH_TIMEOUT_MS', fallback: 30000, max: 120000 },
} as const;

export const lightingLimits = {
  verificationTimeoutMs: {
    key: 'LIGHT_VERIFY_TIMEOUT_MS',
    min: 100,
    max: 8000,
    fallback: 5000,
  },
  pollIntervalMs: {
    key: 'LIGHT_VERIFY_INTERVAL_MS',
    min: 100,
    max: 2000,
    fallback: 250,
  },
  brightnessTolerance: {
    key: 'LIGHT_BRIGHTNESS_TOLERANCE',
    min: 0,
    max: 5,
    fallback: 2,
  },
} as const;
export type LightingVerification = Readonly<
  Record<keyof typeof lightingLimits, number>
>;
