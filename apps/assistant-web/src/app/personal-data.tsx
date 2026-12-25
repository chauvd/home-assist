import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';

import { FeedbackButtons } from './feedback';
import { rateReply } from './session';
import type { Feedback } from '@home-assist/contracts';

function Recording({ id }: { id: string }) {
  const [url, setUrl] = useState('');
  const [status, setStatus] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      request.current?.abort();
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  async function load() {
    const controller = new AbortController();
    request.current = controller;
    setStatus('Loading');
    try {
      const response = await fetch('/api/browser/recording', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10000),
        ]),
      });
      if (!response.ok) throw Error();
      const audio = await response.blob();
      if (audio.type !== 'audio/wav' || audio.size > 960044) throw Error();
      if (!controller.signal.aborted) setUrl(URL.createObjectURL(audio));
    } catch {
      if (!controller.signal.aborted) setStatus('Retry recording');
    }
  }
  return url ? (
    <audio controls aria-label="Recorded question" src={url} />
  ) : (
    <button
      className="plain"
      disabled={status === 'Loading'}
      onClick={() => void load()}
    >
      {status || 'Load recording'}
    </button>
  );
}

const entry = z.object({
  id: z.uuid(),
  conversationId: z.uuid().nullish(),
  transcript: z.string().max(4096).nullish(),
  feedback: z.enum(['up', 'down']).nullish(),
  reaction: z.string().max(80).nullish(),
  hasAudio: z.boolean().optional(),
  message: z.string().max(4096),
  reply: z.string().max(16384).nullable(),
  created: z.iso.datetime(),
  expires: z.iso.datetime(),
});
const event = z.object({
  kind: z.enum(['consent', 'audit', 'trace']),
  turnId: z.uuid().nullable(),
  created: z.iso.datetime(),
  expires: z.iso.datetime(),
  details: z.record(z.string(), z.union([z.string(), z.number()])),
});
const account = z.object({
  events: z.array(event).max(101).default([]),
  order: z.enum(['name', 'on-first']),
  memory: z.array(entry).max(20),
  history: z.array(entry).max(100),
});

function grouped(entries: z.infer<typeof entry>[]) {
  const groups = new Map<string, typeof entries>();
  for (const item of entries) {
    const key = item.conversationId ?? item.id;
    const group = groups.get(key) ?? [];
    group.unshift(item);
    groups.set(key, group);
  }
  return Array.from(groups.values());
}
export function PersonalData() {
  const [data, setData] = useState<z.infer<typeof account>>();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  async function rate(id: string, feedback: Feedback | null) {
    setBusy(true);
    setError('');
    try {
      await rateReply(id, feedback);
      setData(
        (old) =>
          old && {
            ...old,
            history: old.history.map((item) =>
              item.id === id ? { ...item, feedback } : item,
            ),
          },
      );
    } catch {
      setError('Rating not saved. Refresh records and try again.');
    } finally {
      setBusy(false);
    }
  }
  async function update(action: string, args: Record<string, string> = {}) {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/browser/profile', {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...args }),
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(12000),
        ]),
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403)
          setData(undefined);
        setError(
          response.status === 429
            ? 'Remove a memory before adding another.'
            : response.status === 400
              ? 'Use a short note without credentials.'
              : 'Personal data requires Home Assistant sign-in and available local storage.',
        );
        return;
      }
      const result = account.parse(await response.json());
      if (!controller.signal.aborted) {
        setData(result);
        if (action === 'remember') setNote('');
      }
    } catch {
      if (!controller.signal.aborted)
        setError('Could not confirm the result. Refresh before trying again.');
    } finally {
      current.current = null;
      setBusy(false);
    }
  }
  return (
    <section className="card personal">
      <h2>History and memory</h2>
      <p>
        With local storage connected, signed-in chats keep the latest 100
        exchanges for up to 30 days, including voice recordings, transcripts and
        feedback. Deleting an exchange removes its recording. Backup copies can
        remain until rotation. Only notes you save here become memories. They
        expire after 90 days.
      </p>
      <div className="personalActions">
        <button
          className="secondary"
          disabled={busy}
          onClick={() => void update('review')}
        >
          {data ? 'Refresh records' : 'Review my data'}
        </button>
        {data && (
          <button
            className="plain"
            disabled={busy}
            onClick={() => {
              setData(undefined);
              setNote('');
              setError('');
            }}
          >
            Hide records
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <details>
            <summary>Activity and troubleshooting</summary>
            <p>
              Activity records keep operation, outcome and duration for 30 days.
              Troubleshooting saves light results, replies and speech text for
              up to 7 days across your satellites. Troubleshooting does not
              include audio or train models.
            </p>
            <div className="personalActions">
              {data.events.some(
                (item) => item.kind === 'consent' || item.kind === 'trace',
              ) && (
                <button
                  disabled={busy}
                  className="secondary"
                  onClick={() => void update('stopTracing')}
                >
                  Stop and delete troubleshooting data
                </button>
              )}
              {!data.events.some((item) => item.kind === 'consent') && (
                <button
                  disabled={busy}
                  className="secondary"
                  onClick={() => void update('startTracing')}
                >
                  Enable troubleshooting for 7 days
                </button>
              )}
              <button
                disabled={busy}
                className="plain"
                onClick={() => void update('clearAudit')}
              >
                Clear activity
              </button>
            </div>
            <p>
              Showing the latest 100 entries. Speech text is prepared for
              playback even when muted.
            </p>
            {data.events.slice(0, 100).map((item) =>
              item.kind === 'consent' ? (
                <p key="consent">
                  Troubleshooting enabled until{' '}
                  {new Date(item.expires).toLocaleString()}
                </p>
              ) : (
                <details key={item.kind + item.turnId}>
                  <summary>
                    {new Date(item.created).toLocaleString()} ·{' '}
                    {item.kind === 'trace'
                      ? 'Light details'
                      : item.details.operation + ' · ' + item.details.outcome}
                  </summary>
                  <p>Turn {item.turnId}</p>
                  {Object.entries(item.details).map(([key, value]) => (
                    <p
                      key={key}
                      style={{
                        whiteSpace: 'pre-wrap',
                        overflowWrap: 'anywhere',
                      }}
                    >
                      <strong>{key}</strong> {value}
                    </p>
                  ))}
                </details>
              ),
            )}
          </details>
          <label>
            Light list order{' '}
            <select
              disabled={busy}
              value={data.order}
              onChange={(e) => void update('order', { value: e.target.value })}
            >
              <option value="name">By name</option>
              <option value="on-first">On first</option>
            </select>
          </label>
          <button
            className="plain"
            disabled={busy}
            onClick={() => void update('resetOrder')}
          >
            Reset order
          </button>
          <h3>Saved memories ({data.memory.length}/20)</h3>
          <p>
            Your assistant can recall these notes on devices signed in as you.
            Leave out passwords and other secrets.
          </p>
          <form
            className="personalActions"
            onSubmit={(e) => {
              e.preventDefault();
              if (note.trim()) void update('remember', { value: note.trim() });
            }}
          >
            <input
              aria-label="New memory"
              placeholder="I prefer short answers"
              maxLength={256}
              value={note}
              disabled={busy}
              onChange={(e) => setNote(e.target.value)}
            />
            <button
              className="secondary"
              disabled={busy || !note.trim() || data.memory.length >= 20}
            >
              Remember
            </button>
          </form>
          {(['memory', 'history'] as const).map((kind) => (
            <div key={kind}>
              {kind === 'history' && (
                <h3>Chat history ({data.history.length})</h3>
              )}
              {grouped(data[kind]).map((items) => (
                <section key={items[0].id}>
                  {kind === 'history' && (
                    <h4>
                      Conversation &middot;{' '}
                      {new Date(items[0].created).toLocaleString()}
                    </h4>
                  )}
                  {items.map((item) => (
                    <article key={item.id}>
                      <strong>{item.transcript ?? item.message}</strong>
                      {item.transcript && item.transcript !== item.message && (
                        <small>Understood as {item.message}</small>
                      )}
                      {item.hasAudio && <Recording id={item.id} />}
                      {item.reply && (
                        <p>
                          {item.reply}
                          <FeedbackButtons
                            value={item.feedback}
                            disabled={busy}
                            change={(next) => void rate(item.id, next)}
                          />
                        </p>
                      )}
                      {item.reaction && <small>Heard {item.reaction}</small>}
                      <small>
                        {new Date(item.created).toLocaleString()} &middot;
                        Expires {new Date(item.expires).toLocaleDateString()}
                      </small>
                      <button
                        className="plain"
                        disabled={busy}
                        onClick={() =>
                          void update(
                            kind === 'memory' ? 'forget' : 'deleteTurn',
                            {
                              id: item.id,
                            },
                          )
                        }
                      >
                        {kind === 'memory' ? 'Forget' : 'Delete exchange'}
                      </button>
                    </article>
                  ))}
                </section>
              ))}
              {!!data[kind].length && (
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() => {
                    const memory = kind === 'memory';
                    if (
                      window.confirm(
                        memory
                          ? 'Forget all saved memories?'
                          : 'Delete all saved chat history?',
                      )
                    )
                      void update(memory ? 'clearMemory' : 'clearHistory');
                  }}
                >
                  {kind === 'memory'
                    ? 'Forget all memories'
                    : 'Delete chat history'}
                </button>
              )}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
