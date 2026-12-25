export type Intent =
  | { kind: 'list' | 'chat' | 'clarify' }
  | { kind: 'state'; target: string }
  | { kind: 'level'; target: string | undefined }
  | { kind: 'power'; target: string; on: boolean }
  | { kind: 'brightness'; target: string; percent: number };

export type PhraseId =
  | 'lights.list'
  | 'lights.state'
  | 'lights.brightness.get'
  | 'lights.on'
  | 'lights.off'
  | 'lights.brightness.set';
export interface Phrase {
  readonly id: PhraseId;
  readonly template: string;
}

const numbers = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const tens = [
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
];
function percentage(value: string) {
  if (/^(?:half|half brightness)$/.test(value)) return 50;
  if (/^(?:full|full brightness)$/.test(value)) return 100;
  if (!/(?:%| percent)$/.test(value)) return;
  const n = value.replace(/ *(?:%|percent)$/, '');
  if (/^(?:[1-9]\d?|100)$/.test(n)) return Number(n);
  if (n === 'one hundred') return 100;
  if (numbers.includes(n)) return numbers.indexOf(n);
  const parts = n.split(/[ -]/);
  const ten = tens.indexOf(parts[0]);
  if (ten < 0 || parts.length > 2) return;
  const unit = parts.length === 1 ? 0 : numbers.indexOf(parts[1]);
  if (unit >= 0 && unit < 10) return (ten + 2) * 10 + unit;
  return undefined;
}

function matchPhrase(
  { id, template }: Phrase,
  message: string,
): Intent | undefined {
  if (id === 'lights.list')
    return template === message ? { kind: 'list' } : undefined;
  const [prefix, suffix] = template.split('{entity}');
  if (!message.startsWith(prefix) || suffix === undefined) return;
  const rest = message.slice(prefix.length);
  if (id === 'lights.brightness.set') {
    const separator = suffix.slice(0, -'{percent}'.length);
    const index = rest.lastIndexOf(separator);
    if (index <= 0) return;
    const percent = percentage(rest.slice(index + separator.length));
    if (percent)
      return { kind: 'brightness', target: rest.slice(0, index), percent };
    return;
  }
  if (!rest.endsWith(suffix) || rest.length <= suffix.length) return;
  const target = rest.slice(0, rest.length - suffix.length);
  switch (id) {
    case 'lights.state':
      return { kind: 'state', target };
    case 'lights.brightness.get':
      return { kind: 'level', target };
    case 'lights.on':
    case 'lights.off':
      return { kind: 'power', target, on: id === 'lights.on' };
  }
}
const defaults: Phrase[] = [
  { id: 'lights.list', template: 'show all dimmers' },
  { id: 'lights.state', template: 'check {entity}' },
  { id: 'lights.state', template: 'what is the status of {entity}' },
  { id: 'lights.brightness.get', template: 'how bright is {entity}' },
  ...['turn', 'switch'].flatMap((verb) =>
    ['on', 'off'].flatMap((power) => {
      const id =
        power === 'on' ? ('lights.on' as const) : ('lights.off' as const);
      return [
        { id, template: verb + ' ' + power + ' {entity}' },
        { id, template: verb + ' {entity} ' + power },
      ];
    }),
  ),
  { id: 'lights.brightness.set', template: 'dim {entity} to {percent}' },
  { id: 'lights.brightness.set', template: 'set {entity} to {percent}' },
];

export function interpret(
  raw: string,
  aliases: readonly Phrase[] = [],
): Intent {
  const message = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[?.!]+$/, '')
    .trim()
    .replace(/^please,? /, '')
    .replace(/,? please$/, '')
    .replace(/^what['\u2019]s /, 'what is ');
  // A single brightness service call also powers on the selected light.
  // Never dispatch a partial power command for a compound request.
  const compound = /^turn on (.+?),? and dim (?:it|them) to (.+)$/.exec(
    message,
  );
  let builtin = readQuery(message);
  if (compound) {
    const percent = percentage(compound[2]);
    if (!percent || /\band\b|,/.test(compound[1])) return { kind: 'clarify' };
    builtin = { kind: 'brightness', target: compound[1], percent };
  }
  let result = builtin;
  for (const phrase of compound ? aliases : [...defaults, ...aliases]) {
    const match = matchPhrase(phrase, message);
    if (!match) continue;
    if (result && JSON.stringify(result) !== JSON.stringify(match))
      return { kind: 'clarify' };
    result = match;
  }
  if (result) return result;
  // Help about a command must never select a device or issue that command.
  if (
    /^how (?:(?:can|do) i|to) (?:list|control|dim|switch|turn on|turn off|check)\b/.test(
      message,
    )
  )
    return { kind: 'chat' };
  if (
    /^(?:turn|set|dim|activate|switch|toggle|list)\b|\b(?:lights?|dimmers?)\b|\blight\./.test(
      message,
    )
  )
    return { kind: 'clarify' };
  return { kind: 'chat' };
}
function readQuery(message: string): Intent | undefined {
  if (
    /^(?:(?:please )?(?:list|show)(?: me)? (?:all )?(?:my |the |approved )?lights(?:,? please)?|what lights (?:do i have|are available))$/.test(
      message,
    )
  )
    return { kind: 'list' };
  const levelQuery =
    /^(?:(?:what is|what's|get|show(?: me)?) )?(?:the |its )?(?:current )?(?:brightness|dimmer)(?: level| percentage)?(?: (?:of|for|on) (.+))?$/.exec(
      message,
    );
  if (levelQuery)
    return {
      kind: 'level',
      target: levelQuery[1] ?? (message.includes('its ') ? 'it' : undefined),
    };
  const named =
    /^(?:what (?:percentage|percent|brightness|level) is (.+?) (?:set to|at)|(?:what is|what's|get) (.+?)(?:'s)? (?:dimmer percentage|brightness|dimmer level))$/.exec(
      message,
    );
  if (named) return { kind: 'level', target: named[1] ?? named[2] };
  const status =
    /^(?:is (.+) (?:on|off)|(?:status of|what is the state of) (.+))$/.exec(
      message,
    );
  if (status) return { kind: 'state', target: status[1] ?? status[2] };
  return undefined;
}
