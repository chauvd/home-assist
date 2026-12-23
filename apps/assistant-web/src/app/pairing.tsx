import { useEffect, useState } from 'react';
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
  const [mode, setMode] = useState<
    'loading' | 'local' | 'home-assistant' | 'error'
  >('loading');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    void fetch('/api/browser/auth', {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(5000)]),
    })
      .then(async (r) => {
        const data: unknown = await r.json();
        if (
          !r.ok ||
          !data ||
          typeof data !== 'object' ||
          !('mode' in data) ||
          (data.mode !== 'home-assistant' && data.mode !== 'local')
        )
          throw Error();
        if (!abort.signal.aborted) setMode(data.mode);
      })
      .catch(() => {
        if (!abort.signal.aborted) setMode('error');
      });
    return () => abort.abort();
  }, []);
  const [error, setError] = useState('');
  if (mode === 'loading' || mode === 'error')
    return (
      <main className="pairing">
        <div role="status">
          {mode === 'loading' ? (
            'Checking sign-in options...'
          ) : (
            <>
              Cannot reach the assistant.{' '}
              <button onClick={() => window.location.reload()}>Retry</button>
            </>
          )}
        </div>
      </main>
    );
  const home = mode === 'home-assistant';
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
          if (home) {
            setBusy(true);
            setError('');
            try {
              const id =
                new URLSearchParams(window.location.search).get('satellite') ||
                undefined;
              const response = await fetch('/api/browser/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  id,
                  speech,
                  satellite: window.location.pathname === '/satellite',
                }),
                redirect: 'error',
                signal: AbortSignal.timeout(6000),
              });
              const data: unknown = await response.json();
              if (
                !response.ok ||
                !data ||
                typeof data !== 'object' ||
                !('url' in data) ||
                typeof data.url !== 'string'
              )
                throw Error();
              const auth = new URL(data.url);
              if (
                !['http:', 'https:'].includes(auth.protocol) ||
                auth.pathname !== '/auth/authorize'
              )
                throw Error();
              window.location.assign(auth.href);
            } catch {
              setError('Unable to start Home Assistant sign-in.');
              setBusy(false);
            }
            return;
          }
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
        {home ? (
          <>
            <h1>Sign in with Home Assistant</h1>
            <p>Use the Home Assistant account assigned to this satellite.</p>
            {new URLSearchParams(window.location.search).get('login') ===
              'failed' && (
              <p role="alert">
                Sign-in failed. Check your account and satellite assignment.
              </p>
            )}
          </>
        ) : (
          <>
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
          </>
        )}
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
        {!home && (
          <small>Valid for five minutes. Never enter an API key.</small>
        )}
        {error && <p role="alert">{error}</p>}
        <button disabled={busy}>
          {home
            ? busy
              ? 'Redirecting...'
              : 'Continue with Home Assistant'
            : busy
              ? 'Pairing...'
              : 'Pair browser'}
        </button>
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
