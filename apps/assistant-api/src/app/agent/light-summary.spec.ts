import { it, expect, vi } from 'vitest';
import { presentResult, type LightResult } from './light-summary';

const signal = new AbortController().signal;
const verified: LightResult = {
  kind: 'action',
  outcome: 'verified',
  text: 'Private lamp is set to 42%. Verified.',
  fact: { name: 'Private lamp', value: 'set to 42%' },
};
function model() {
  return { health: vi.fn(), chat: vi.fn(), summarizeLight: vi.fn() };
}
it('keeps private names out of model input and renders the selected wording', async () => {
  const local = model();
  local.summarizeLight.mockResolvedValue(
    'I checked, and [light] is set to 42%.',
  );
  const result = await presentResult(verified, local, signal);
  expect(result).toEqual({
    kind: 'action',
    outcome: 'verified',
    text: 'I checked, and Private lamp is set to 42%.',
  });
  expect(JSON.stringify(local.summarizeLight.mock.calls)).not.toContain(
    'Private lamp',
  );
});
it('falls back after a timeout or invented percentage', async () => {
  const local = model();
  local.summarizeLight
    .mockRejectedValueOnce(new Error('timeout'))
    .mockResolvedValueOnce('[light] is now set to 99%.');
  for (let i = 0; i < 2; i++)
    expect((await presentResult(verified, local, signal)).text).toBe(
      'Private lamp is now set to 42%.',
    );
});
it.each(['unknown', 'executed', 'not_executed'] as const)(
  'preserves the warning for %s',
  async (outcome) => {
    const local = model();
    const reply = { kind: 'action' as const, outcome, text: 'Unverified.' };
    expect(await presentResult(reply, local, signal)).toEqual(reply);
    expect(local.summarizeLight).not.toHaveBeenCalled();
  },
);
it('summarizes counts and retains the structured light rows', async () => {
  const local = model();
  const lights = [
    { name: 'A', state: 'on' as const },
    { name: 'B', state: 'off' as const },
  ];
  const result = await presentResult(
    { kind: 'lights.list', text: 'raw', lights },
    local,
    signal,
  );
  expect(result).toEqual({
    kind: 'lights.list',
    text: 'One of your 2 lights is on.',
    lights,
  });
});

it.each([
  [
    "I've turned on the [light] light for you.",
    "I've turned on the Front Door light for you.",
  ],
  ['I just switched [light] on.', 'I just switched Front Door on.'],
  ["I've switched off [light].", 'Front Door is now on.'],
  ["I haven't turned on [light].", 'Front Door is now on.'],
  ['I turned on [light] and the oven.', 'Front Door is now on.'],
  ['I turned on the kitchen light.', 'Front Door is now on.'],
])('checks the complete power confirmation %s', async (draft, expected) => {
  const local = model();
  local.summarizeLight.mockResolvedValue(draft);
  const result = await presentResult(
    { ...verified, fact: { name: 'Front Door', value: 'on' } },
    local,
    signal,
  );
  expect(result.text).toBe(expected);
});
it('never turns a read into a claim of execution', async () => {
  const local = model();
  local.summarizeLight.mockResolvedValue("I've turned on [light].");
  const result = await presentResult(
    {
      kind: 'lights.state',
      text: 'Desk is on.',
      fact: { name: 'Desk', value: 'on' },
    },
    local,
    signal,
  );
  expect(result.text).toBe('Desk is on.');
});
