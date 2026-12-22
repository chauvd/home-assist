import { useEffect, useRef, useState, useCallback } from 'react';
import type { DependencyHealth, LightSummary } from '@home-assist/contracts';
import {
  ChatFailure,
  dependencies,
  streamChat,
  lightPrompt,
  lightTurn,
  lightCommand,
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

interface Turn {
  id: string;
  lights?: LightSummary[];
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
  async function send() {
    const message = draft.trim();
    if (!message || current.current || message.length > 4096) return;
    const control = new AbortController();
    current.current = control;
    setBusy(true);
    setDraft('');
    const turn: Turn = { id: crypto.randomUUID(), message, reply: '' };
    const earlier = turns.slice(-23);
    setTurns([...earlier, turn]);
    let reply = '';
    try {
      if (lightPrompt(message)) {
        lightSession.current ??= crypto.randomUUID();
        const result = await lightTurn(
          message,
          lightSession.current,
          control.signal,
        );
        setTurns([
          ...earlier,
          {
            ...turn,
            ...(typeof result === 'string' ? { reply: result } : result),
          },
        ]);
        return;
      }
      lightSession.current = null;
      await streamChat(
        message,
        AbortSignal.any([control.signal, AbortSignal.timeout(305000)]),
        (text) => {
          reply = text;
          setTurns([...earlier, { ...turn, reply }]);
        },
      );
    } catch (error) {
      lightSession.current = null;
      const notice = control.signal.aborted
        ? lightCommand(message)
          ? 'Stopped waiting. Check the light before trying again.'
          : 'Response stopped.'
        : error instanceof ChatFailure
          ? error.message
          : 'Connection lost. Check the API and try again.';
      setTurns([...earlier, { ...turn, reply, notice }]);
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
    stop: () => current.current?.abort(),
    clear: () => {
      if (!current.current) {
        lightSession.current = null;
        setTurns([]);
        setDraft('');
      }
    },
  };
}
export type Conversation = ReturnType<typeof useConversation>;
export type Connection = ReturnType<typeof useConnection>;
