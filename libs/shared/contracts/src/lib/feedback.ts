export interface Exchange {
  id: string;
  conversationId: string;
  transcript?: string;
}
export type Feedback = 'up' | 'down';

// Match a whole utterance only. Never swallow a follow-up command.
export function spokenFeedback(text: string): Feedback | undefined {
  const phrase = text
    .trim()
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/[.?!]+$/, '')
    .replace(/\s+/g, ' ');
  if (/^(?:thank you|thanks|that worked|that was correct)$/.test(phrase))
    return 'up';
  if (
    /^that (?:didn't work|did not work|wasn't correct|was not correct|was wrong)$/.test(
      phrase,
    )
  )
    return 'down';
  return undefined;
}
