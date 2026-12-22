import { useEffect, useRef, useState, useCallback } from 'react';
import type { DependencyHealth } from '@home-assist/contracts';
import { ChatFailure, dependencies, streamChat } from './client';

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
  message: string;
  reply: string;
  notice?: string;
}
export function useConversation() {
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
    const turn: Turn = { message, reply: '' };
    const earlier = turns.slice(-23);
    setTurns([...earlier, turn]);
    let reply = '';
    try {
      await streamChat(
        message,
        AbortSignal.any([control.signal, AbortSignal.timeout(305000)]),
        (text) => {
          reply = text;
          setTurns([...earlier, { message, reply }]);
        },
      );
    } catch (error) {
      const notice = control.signal.aborted
        ? 'Response stopped.'
        : error instanceof ChatFailure
          ? error.message
          : 'Connection lost. Check the API and try again.';
      setTurns([...earlier, { message, reply, notice }]);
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
        setTurns([]);
        setDraft('');
      }
    },
  };
}
export type Conversation = ReturnType<typeof useConversation>;
export type Connection = ReturnType<typeof useConnection>;
