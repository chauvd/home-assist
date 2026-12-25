import { spokenFeedback, type Feedback } from '@home-assist/contracts';
import { useEffect, useRef, useState, useCallback } from 'react';
import type { DependencyHealth, LightSummary } from '@home-assist/contracts';
import {
  ChatFailure,
  dependencies,
  streamChat,
  routeMessage,
  lightTurn,
  writes,
} from './client';

export function useConnection() {
  const [health, setHealth] = useState<DependencyHealth | null | undefined>();
  const [checking, setChecking] = useState(false);
  const current = useRef<AbortController | null>(null);
  const check = useCallback(async () => {
    if (current.current) return;
    const control = new AbortController();
    current.current = control;
    setChecking(true);
    try {
      const next = await dependencies(
        AbortSignal.any([control.signal, AbortSignal.timeout(8000)]),
      );
      if (!control.signal.aborted) setHealth(next);
    } catch {
      if (!control.signal.aborted) setHealth(null);
    } finally {
      if (current.current === control) {
        current.current = null;
        setChecking(false);
      }
    }
  }, []);
  useEffect(() => {
    void check();
    const timer = setInterval(check, 30000);
    window.addEventListener('online', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', check);
      current.current?.abort();
      current.current = null;
    };
  }, [check]);
  return { health, checking, check };
}

export async function rateReply(
  id: string,
  feedback: Feedback | null,
  reaction?: string,
) {
  const res = await fetch('/api/browser/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reaction ? { id, reaction } : { id, feedback }),
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok || (await res.json())?.feedback !== feedback)
    throw Error('Unable to save rating');
}
interface Turn {
  feedback?: Feedback | null;
  reaction?: string;
  saving?: boolean;
  ratingError?: boolean;
  audioError?: boolean;
  transcript?: string;
  id: string;
  lights?: LightSummary[];
  household?: boolean;
  message: string;
  reply: string;
  notice?: string;
}
export function useConversation() {
  const lightSession = useRef<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  const conversation = useRef<string | null>(null);
  const saving = useRef(new Set<string>());
  function patch(id: string, values: Partial<Turn>) {
    setTurns((items) =>
      items.map((item) => (item.id === id ? { ...item, ...values } : item)),
    );
  }
  async function rate(
    id: string,
    feedback: Feedback | null,
    reaction?: string,
  ) {
    if (saving.current.has(id)) return;
    saving.current.add(id);
    patch(id, {
      feedback,
      saving: true,
      ratingError: false,
      ...(reaction ? { reaction } : {}),
    });
    try {
      await rateReply(id, feedback, reaction);
    } catch {
      patch(id, { ratingError: true });
    } finally {
      saving.current.delete(id);
      patch(id, { saving: false });
    }
  }
  async function send(input = draft, transcript?: string, audio?: ArrayBuffer) {
    const message = input.trim();
    if (!message || current.current || message.length > 4096) return;
    const last = turns.at(-1);
    const reaction = transcript && spokenFeedback(transcript);
    if (reaction && last?.reply && !last.notice) {
      await rate(last.id, reaction, transcript);
      return;
    }
    const control = new AbortController();
    current.current = control;
    setBusy(true);
    setDraft('');
    const turn: Turn = {
      id: crypto.randomUUID(),
      message,
      reply: '',
      transcript: transcript !== message ? transcript : undefined,
    };
    conversation.current ??= crypto.randomUUID();
    const exchange = {
      id: turn.id,
      conversationId: conversation.current,
      transcript,
    };
    async function archive() {
      if (!audio) return;
      try {
        const response = await fetch('/api/browser/recording', {
          method: 'POST',
          headers: { 'Content-Type': 'audio/wav', 'X-Turn-Id': turn.id },
          body: audio,
          redirect: 'error',
          cache: 'no-store',
          signal: AbortSignal.any([control.signal, AbortSignal.timeout(8000)]),
        });
        if (!response.ok) patch(turn.id, { audioError: true });
      } catch {
        patch(turn.id, { audioError: true });
      }
    }
    const earlier = turns.slice(-23);
    setTurns([...earlier, turn]);
    let reply = '';
    let writing = false;
    try {
      const { intent, revision } = await routeMessage(message, control.signal);
      control.signal.throwIfAborted();
      writing = writes(intent);
      if (intent.kind !== 'chat') {
        lightSession.current ??= crypto.randomUUID();
        const result = await lightTurn(
          message,
          lightSession.current,
          control.signal,
          writing,
          revision,
          turn.id,
          transcript !== undefined,
          exchange,
        );
        patch(turn.id, {
          household: true,
          ...(typeof result === 'string' ? { reply: result } : result),
        });
        await archive();
        return;
      }
      lightSession.current = null;
      await streamChat(
        message,
        AbortSignal.any([control.signal, AbortSignal.timeout(305000)]),
        (text) => {
          reply = text;
        },
        undefined,
        exchange,
      );
      patch(turn.id, { reply });
      await archive();
    } catch (error) {
      lightSession.current = null;
      const notice = control.signal.aborted
        ? writing
          ? 'Stopped waiting. Check the light before trying again.'
          : 'Response stopped.'
        : error instanceof ChatFailure
          ? error.message
          : 'Connection lost. Check the API and try again.';
      patch(turn.id, { reply, notice });
    } finally {
      current.current = null;
      setBusy(false);
    }
  }
  return {
    draft,
    setDraft,
    turns,
    busy,
    send,
    rate,
    stop: () => current.current?.abort(),
    clear: () => {
      if (!current.current) {
        lightSession.current = null;
        conversation.current = null;
        setTurns([]);
        setDraft('');
      }
    },
  };
}
export type Conversation = ReturnType<typeof useConversation>;
export type Connection = ReturnType<typeof useConnection>;
