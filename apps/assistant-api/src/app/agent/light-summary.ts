import type { SatelliteReply } from '@home-assist/contracts';
import type { LanguageModel, SummaryFacts } from '../inference/language-model';

export type LightResult = SatelliteReply & {
  fact?: { name: string; value: string };
};

// Parse the complete sentence. Matching numbers alone would allow negation,
// a different target, or a second claim to slip into a spoken confirmation.
function consistent(draft: string, facts: SummaryFacts) {
  if (draft.length > 200 || /[\r\n]/.test(draft)) return false;
  const sentence = draft
    .toLowerCase()
    .replace(/\u2019/g, "'")
    .replace(/[.!]$/, '');
  const counts =
    /^(?:you have |there are )?(\d+) (?:lights? (?:is |are )?)?on(?:,? and |, )(\d+) (?:lights? (?:is |are )?)?off$/.exec(
      sentence,
    );
  if (counts)
    return (
      facts.kind === 'lights.list' &&
      facts.result === counts[1] + ' on, ' + counts[2] + ' off'
    );

  const state =
    /^(?:(?:right now|currently|i checked, and),? )?(?:the |your )?\[light\](?: light)?(?: is|'s) (?:now |currently )?(on(?: at \d+%|, but brightness is unavailable)?|off|set to \d+%)(?: right now)?$/.exec(
      sentence,
    );
  if (state) return state[1] === facts.result;
  if (facts.outcome !== 'verified') return false;
  const confirmation =
    /^(?:done[,!] |sure, )?i(?:'ve| have)? (?:just )?(.+)$/.exec(sentence);
  if (!confirmation) return false;
  const action = confirmation[1].replace(/ for you$/, '');
  const power =
    /^(?:turned|switched) (?:(on|off) (?:the |your )?\[light\](?: light)?|(?:the |your )?\[light\](?: light)? (on|off))$/.exec(
      action,
    );
  if (power) return (power[1] ?? power[2]) === facts.result;
  const level =
    /^(?:set|adjusted) (?:the |your )?\[light\](?: light)?(?: brightness)? to (\d+%)$/.exec(
      action,
    );
  return !!level && facts.result === 'set to ' + level[1];
}

export async function presentResult(
  { fact, ...reply }: LightResult,
  model: LanguageModel,
  signal: AbortSignal,
  report?: (reason: string) => void,
): Promise<SatelliteReply> {
  const rows = reply.lights;
  let name = fact?.name;
  let facts: SummaryFacts;
  let fallback: string;
  if (reply.kind === 'lights.list' && rows?.length) {
    if (rows.length > 1) {
      const on = rows.filter((row) => row.state === 'on').length;
      facts = {
        kind: reply.kind,
        result: on + ' on, ' + (rows.length - on) + ' off',
      };
      fallback =
        on === 1
          ? 'One of your ' + rows.length + ' lights is on.'
          : on + ' of your ' + rows.length + ' lights are on.';
    } else {
      const row = rows[0];
      name = row.name;
      facts = {
        kind: reply.kind,
        result:
          row.state +
          (row.percent === undefined ? '' : ' at ' + row.percent + '%'),
      };
      fallback = '[light] is ' + facts.result + '.';
    }
  } else if (fact && reply.kind === 'action' && reply.outcome === 'verified') {
    facts = { kind: reply.kind, outcome: 'verified', result: fact.value };
    fallback = '[light] is now ' + fact.value + '.';
  } else if (fact && reply.kind === 'lights.state') {
    facts = { kind: reply.kind, result: fact.value };
    fallback = '[light] is ' + fact.value + '.';
  } else return reply;

  let sentence = fallback;
  try {
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(2500)]);
    const draft = await model.summarizeLight?.(facts, deadline);
    if (!deadline.aborted && draft && consistent(draft, facts)) {
      sentence = draft;
      report?.('none');
    } else
      report?.(
        deadline.aborted ? 'timeout' : draft ? 'inconsistent' : 'unavailable',
      );
  } catch {
    report?.('inference failed');
    // A completed command must never be retried because narration failed.
  }
  const text = sentence.replace(
    /\[light\]( light)?/i,
    (_, suffix: string | undefined) =>
      (name ?? '') +
      (suffix && !/\b(light|lamp|dimmer|lights)$/i.test(name ?? '')
        ? ' light'
        : ''),
  );
  return { ...reply, text };
}

export function summaryInstruction(facts: SummaryFacts) {
  return (
    'Write one short, conversational English sentence for a home speaker. Keep the exact state and percentage. No extra facts, quotes, markdown or explanations. ' +
    (facts.outcome === 'verified'
      ? "Confirm the completed command in first person and past tense. Use the literal placeholder [light] once, for example I've turned on the [light] light for you."
      : facts.kind === 'lights.list' && /^\d/.test(facts.result)
        ? 'Report both counts in digits with their on and off labels. Do not include a device name.'
        : 'Report the current reading in present tense. Use the literal placeholder [light] once as the subject. No command was issued. Do not use first person. Omit brightness when no percentage is provided.')
  );
}
