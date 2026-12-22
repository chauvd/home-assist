// Use a fixed language for recognition and generation. A script check
// catches incompatible text even when a provider omits its language tag.
export function outputLanguage(code = 'en') {
  if (!/^[a-z]{2,3}$/.test(code))
    throw Error('WHISPER_LANGUAGE requires a fixed language code');
  const locale = new Intl.Locale(code);
  const name = new Intl.DisplayNames(['en'], {
    type: 'language',
    fallback: 'none',
  }).of(code);
  const script = locale.maximize().script;
  if (!name || !script || code === 'und' || locale.language !== code)
    throw Error('Unsupported WHISPER_LANGUAGE');
  const composite: Record<string, string[]> = {
    Jpan: ['Hani', 'Hira', 'Kana', 'Latn'],
    Kore: ['Hang', 'Hani', 'Latn'],
    Hans: ['Hani', 'Latn'],
    Hant: ['Hani', 'Bopo', 'Latn'],
  };
  const scripts = composite[script] ?? [script];
  const allowed = new RegExp(
    scripts.map((s) => '\\p{Script=' + s + '}').join('|'),
    'u',
  );
  return Object.freeze({
    code,
    name,
    accepts(text: string) {
      for (const char of text) {
        if (
          /\p{Letter}/u.test(char) &&
          !allowed.test(char) &&
          !/[\p{Script=Common}\p{Script=Inherited}]/u.test(char)
        )
          return false;
      }
      return true;
    },
  });
}
