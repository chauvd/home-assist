import { useState } from 'react';
import { Brand } from './visuals';

async function session(
  action: 'pair' | 'logout',
  code?: string,
  speech?: boolean,
) {
  const response = await fetch('/api/browser/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, speech }),
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  return response.ok;
}

export function PairBrowser({ onSuccess }: { onSuccess: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <main className="pairing">
      <form
        className="card"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const form = event.currentTarget;
          const code = String(new FormData(form).get('code')).trim();
          const speech = new FormData(form).has('speech');
          form.reset();
          setBusy(true);
          setError('');
          try {
            if (await session('pair', code, speech || undefined)) onSuccess();
            else
              setError('Pairing failed. Check the code or generate a new one.');
          } catch {
            setError('Cannot reach the API. Check your connection and retry.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <Brand />
        <h1>Pair this browser</h1>
        <p>
          For local chat, enabled light controls and diagnostics, run this
          command in the project folder on the Docker host.
        </p>
        <code>docker compose exec api node scripts/pair-browser.mjs</code>
        <label htmlFor="pair-code">One-time code</label>
        <input
          id="pair-code"
          name="code"
          type="password"
          required
          autoComplete="off"
          maxLength={32}
          spellCheck={false}
        />
        <label>
          <input name="speech" type="checkbox" /> Enable local voice for this
          session
        </label>
        <small>
          Assistant and Satellite listen locally for Hey Jarvis when visible.
          After you pause, your request sends automatically and can operate
          enabled lights. The speaker button mutes all sounds. Use the
          microphone button to stop listening.
        </small>
        <small>Valid for five minutes. Never enter an API key.</small>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy}>{busy ? 'Pairing…' : 'Pair browser'}</button>
      </form>
    </main>
  );
}
export function SignOut() {
  const [error, setError] = useState(false);
  return (
    <>
      <button
        className="secondary"
        onClick={async () => {
          try {
            if (await session('logout')) {
              window.dispatchEvent(new Event('assistant:unpaired'));
              return;
            }
          } catch {
            /* Show the retry message below. */
          }
          setError(true);
        }}
      >
        Sign out
      </button>
      {error && <p role="alert">Sign out failed. Reconnect and retry.</p>}
    </>
  );
}
