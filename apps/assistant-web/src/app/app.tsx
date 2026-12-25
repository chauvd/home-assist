import { lazy, Suspense } from 'react';
import { SoundProvider, SoundToggle } from './sound';
import { FeedbackButtons } from './feedback';
import { useVoice } from './voice';
import type { Devices } from './media';
import { LightList } from './light-list';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { Brand, Icon, Wave, type IconName } from './visuals';
import {
  useConversation,
  useConnection,
  type Connection,
  type Conversation,
} from './session';
import { PairBrowser, SignOut } from './pairing';
import { DeviceList, MediaPanel, useDevices } from './media';
const PersonalData = lazy(() =>
  import('./personal-data').then((module) => ({
    default: module.PersonalData,
  })),
);

const navigation = [
  ['/', 'Overview', 'grid'],
  ['/assistant', 'Assistant', 'assistant'],
  ['/satellite', 'Satellite', 'satellite'],
  ['/settings/media', 'Media devices', 'sliders'],
  ['/admin/diagnostics', 'Diagnostics', 'pulse'],
  ['/settings', 'Settings', 'settings'],
] as const;
function Sidebar({ close, open }: { close: () => void; open: boolean }) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    if (open) nav.current?.querySelector('a')?.focus();
  }, [open]);
  return (
    <aside>
      <Link to="/" onClick={close}>
        <Brand />
      </Link>
      <nav aria-label="Main" ref={nav}>
        {navigation.map(([url, label, icon], index) => (
          <div key={url}>
            {index === 3 && <small>System</small>}
            <NavLink end title={label} to={url} onClick={close}>
              <Icon name={icon} />
              {label}
            </NavLink>
          </div>
        ))}
      </nav>
      <div className="privacy" title="Local processing on your network">
        <Icon name="shield" />
        <div>
          Local processing<span>On your network</span>
        </div>
      </div>
    </aside>
  );
}
function Clock({ large = false }: { large?: boolean }) {
  const [date, setDate] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setDate(new Date()), 10000);
    return () => clearInterval(t);
  }, []);
  const day = date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const time = date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return large ? (
    <div className="clock">
      {time}
      <span>{day}</span>
    </div>
  ) : (
    <div className="date">
      <Icon name="calendar" size={17} />
      {day}
    </div>
  );
}
function Status({ connection }: { connection: Connection }) {
  const { health } = connection;
  return (
    <span
      role="status"
      title={
        health
          ? 'Connected to the local assistant API'
          : health === null
            ? 'Local assistant API unavailable'
            : 'Connecting to the local assistant API'
      }
      className={
        'badge ' + (health ? 'ready' : health === null ? 'unavailable' : '')
      }
    >
      <i />
      {health
        ? 'API connected'
        : health === null
          ? 'API offline'
          : 'Connecting'}
    </span>
  );
}
function Services({
  connection,
  diagnostic = false,
}: {
  connection: Connection;
  diagnostic?: boolean;
}) {
  const { health, checking, check } = connection;
  return (
    <section className="card">
      <header>
        <h2>Local services</h2>
        {diagnostic ? (
          <button
            className="plain"
            title={
              checking ? 'Checking local services' : 'Refresh service status'
            }
            disabled={checking}
            onClick={() => void check()}
          >
            <Icon name="refresh" size={16} />
            {checking ? 'Checking…' : 'Check now'}
          </button>
        ) : (
          <Link title="Open diagnostics" to="/admin/diagnostics">
            Diagnostics <Icon name="arrow" size={16} />
          </Link>
        )}
      </header>
      {(
        [
          ['inference', 'Language model', 'chip', 'Ollama'],
          ['recognition', 'Speech recognition', 'wave', 'Whisper'],
          ['synthesis', 'Voice synthesis', 'speaker', 'Piper'],
        ] as const
      ).map(([id, label, icon, provider]) => {
        const modelAvailable =
          id === 'inference' && health?.inference === 'ready';
        const state = modelAvailable
          ? health.inferenceReadiness
          : (health?.[id] ?? (health === null ? 'unknown' : 'checking'));
        const tooltip = provider + ' - ' + (state ?? 'unknown');
        return (
          <div key={id} className="row">
            <span className="tile" title={tooltip}>
              <Icon name={icon} />
            </span>
            <span>
              {label}
              <small>{modelAvailable ? 'Model available' : provider}</small>
            </span>
            <span className={'badge ' + state} title={tooltip}>
              <i />
              {state}
            </span>
          </div>
        );
      })}
      {diagnostic && (
        <p>
          Checked every 30 seconds. An available model is installed locally.
          Ready means it is loaded in memory. A cold model loads on the next
          request. Checking status does not load it.
        </p>
      )}
    </section>
  );
}

function PendingReply() {
  return (
    <div className="answer">
      <Icon name="wave" />
      <span className="thinking" role="status" aria-label="Preparing reply">
        <span />
        <span />
        <span />
      </span>
    </div>
  );
}

function Composer({
  microphone,
  cancelVoice,
  chat,
  onSend,
}: {
  chat: Conversation;
  cancelVoice?: () => void;
  microphone?: ReactNode;
  onSend: () => void;
}) {
  const locked = !!cancelVoice;
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        if (!locked && !chat.busy && chat.draft.trim()) {
          void chat.send();
          onSend();
        }
      }}
    >
      {microphone}
      <input
        aria-label="Message"
        disabled={locked}
        autoComplete="off"
        placeholder="Ask your assistant…"
        value={chat.draft}
        maxLength={4096}
        onChange={(e) => chat.setDraft(e.target.value)}
      />
      {cancelVoice ? (
        <button
          key="cancel"
          type="button"
          className="stop"
          onClick={cancelVoice}
        >
          Cancel
        </button>
      ) : chat.busy ? (
        <button key="stop" type="button" className="stop" onClick={chat.stop}>
          Stop
        </button>
      ) : (
        <button
          key="send"
          aria-label="Send message"
          title={
            locked
              ? 'Voice request in progress'
              : chat.draft.trim()
                ? 'Send message'
                : 'Type a message to send'
          }
          disabled={locked || !chat.draft.trim()}
        >
          <Icon name="send" size={22} />
        </button>
      )}
    </form>
  );
}
function Hero({ chat }: { chat: Conversation }) {
  const navigate = useNavigate();
  return (
    <section className="hero">
      <Wave />
      <div className="heroText">
        <small>
          <Icon name="wave" size={22} />
          Local assistant
        </small>
        <h2>How can I help?</h2>
        <Composer chat={chat} onSend={() => navigate('/assistant')} />
      </div>
    </section>
  );
}
function Thread({
  devices,
  chat,
  satellite = false,
}: {
  chat: Conversation;
  satellite?: boolean;
  devices: Devices;
}) {
  const voice = useVoice({ chat, devices });
  const locked = !!voice.cancel;
  const pending = chat.busy || voice.preparing;
  const transcript = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = transcript.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.turns, pending]);
  return (
    <section className={'thread ' + (satellite ? '' : 'card')}>
      <header>
        <span>
          <Icon name="wave" /> Local chat
        </span>
        <button
          className="plain"
          title={
            locked || chat.busy
              ? 'Wait for the current request to finish'
              : chat.turns.length
                ? 'Start a new chat'
                : 'Chat is already empty'
          }
          disabled={locked || chat.busy || !chat.turns.length}
          onClick={chat.clear}
        >
          <Icon name="plus" size={18} /> New chat
        </button>
      </header>
      <div
        ref={transcript}
        className="messages"
        role="log"
        aria-label="Conversation"
        aria-busy={!!pending}
      >
        {!chat.turns.length && (
          <div className="empty">
            <Icon name="wave" size={46} />
            <h2>How can I help?</h2>
            <p>Try “List lights” or “What can you do?”</p>
          </div>
        )}
        {chat.turns.map((turn, index) => (
          <article key={turn.id}>
            <div className="question">
              {turn.transcript && (
                <>
                  <small>Heard &ldquo;{turn.transcript}&rdquo;</small>
                  <br />
                </>
              )}
              {turn.message}
            </div>
            {pending && index === chat.turns.length - 1 ? (
              <PendingReply />
            ) : (
              <div className={turn.lights ? 'answer lightAnswer' : 'answer'}>
                <Icon name="wave" />
                <div>
                  {turn.lights ? (
                    <LightList lights={turn.lights} />
                  ) : (
                    turn.reply
                  )}
                  {turn.reply && !turn.notice && (
                    <FeedbackButtons
                      value={turn.feedback}
                      disabled={!!turn.saving}
                      change={(next) => void chat.rate(turn.id, next)}
                    />
                  )}
                  {turn.ratingError && (
                    <small role="status">Rating not saved.</small>
                  )}
                  {turn.audioError && (
                    <small role="status">Recording not saved.</small>
                  )}
                  {turn.notice && (
                    <div role="alert" className="notice">
                      {turn.notice}{' '}
                      <button
                        className="plain"
                        disabled={chat.busy}
                        onClick={() => chat.setDraft(turn.message)}
                      >
                        Use message again
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
            {turn.reaction && <div className="question">{turn.reaction}</div>}
          </article>
        ))}
      </div>
      <Composer
        microphone={voice.microphone}
        cancelVoice={voice.cancel}
        chat={chat}
        onSend={() => undefined}
      />
      {voice.controls}
    </section>
  );
}
function Shortcut({
  icon,
  title,
  detail,
  to,
}: {
  icon: IconName;
  title: string;
  detail: string;
  to: string;
}) {
  return (
    <Link className="card row shortcut" title={title} to={to}>
      <span className="tile">
        <Icon name={icon} />
      </span>
      <span>
        {title}
        <small>{detail}</small>
      </span>
      <Icon name="arrow" />
    </Link>
  );
}
function Satellite({
  devices,
  chat,
  connection,
}: {
  chat: Conversation;
  connection: Connection;
  devices: Devices;
}) {
  const [error, setError] = useState(false);
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const changed = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', changed);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      if (document.fullscreenElement)
        void document.exitFullscreen().catch(() => undefined);
    };
  }, []);
  async function toggle() {
    try {
      if (full) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
      setError(false);
    } catch {
      setError(true);
    }
  }
  return (
    <main className="satellite">
      <header>
        <Brand />
        <Status connection={connection} />
        <div>
          <SoundToggle />
          {document.fullscreenEnabled && (
            <button
              className="plain"
              title={
                full
                  ? 'Fullscreen active - Exit fullscreen'
                  : 'Enter fullscreen'
              }
              aria-label={full ? 'Exit fullscreen' : 'Enter fullscreen'}
              onClick={() => void toggle()}
            >
              <Icon name="expand" />
            </button>
          )}
          <Link title="Leave satellite" aria-label="Leave satellite" to="/">
            <Icon name="close" />
          </Link>
        </div>
      </header>
      {error && (
        <p role="alert">
          Fullscreen unavailable. You can still use satellite view.
        </p>
      )}
      <Clock large />
      <Wave />
      <Thread devices={devices} chat={chat} satellite />
    </main>
  );
}

export function App() {
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    const lock = () => setLocked(true);
    window.addEventListener('assistant:unpaired', lock);
    return () => window.removeEventListener('assistant:unpaired', lock);
  }, []);
  return locked ? (
    <PairBrowser onSuccess={() => setLocked(false)} />
  ) : (
    <SoundProvider>
      <Workspace />
    </SoundProvider>
  );
}
function Workspace() {
  const chat = useConversation(),
    connection = useConnection(),
    devices = useDevices();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const title =
    navigation.find(([path]) => path === pathname)?.[1] ?? 'Page not found';
  const menu = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    document.title = title + ' · Home Assist';
    setOpen(false);
  }, [title]);
  if (pathname === '/satellite')
    return <Satellite devices={devices} chat={chat} connection={connection} />;
  return (
    <div
      className={'layout ' + (open ? 'open' : '')}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setOpen(false);
          menu.current?.focus();
        }
      }}
    >
      <button
        className="scrim"
        tabIndex={-1}
        aria-label="Close menu"
        onClick={() => setOpen(false)}
      />
      <Sidebar open={open} close={() => setOpen(false)} />
      <main>
        <header className="pageHead">
          <button
            className="plain mobile"
            aria-label="Menu"
            title={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            ref={menu}
            onClick={() => setOpen(!open)}
          >
            <Icon name="menu" />
          </button>
          <h1>{title}</h1>
          <Clock />
          <Status connection={connection} />
          <SoundToggle />
        </header>
        {connection.health === null && (
          <div className="offline" role="alert">
            Cannot reach the API. Retrying automatically.{' '}
            <button
              className="plain"
              disabled={connection.checking}
              onClick={() => void connection.check()}
            >
              Retry now
            </button>
          </div>
        )}
        {chat.busy && pathname !== '/assistant' && (
          <Link className="progress" to="/assistant">
            Response in progress · View chat
          </Link>
        )}
        <Routes>
          <Route
            path="/"
            element={
              <>
                <Hero chat={chat} />
                <div className="columns">
                  <Services connection={connection} />
                  <DeviceList devices={devices} />
                </div>
              </>
            }
          />
          <Route
            path="/assistant"
            element={<Thread devices={devices} chat={chat} />}
          />
          <Route
            path="/settings"
            element={
              <div className="stack">
                <Shortcut
                  icon="sliders"
                  title="Media devices"
                  detail="Select and test devices for this tab"
                  to="/settings/media"
                />
                <Shortcut
                  icon="pulse"
                  title="Diagnostics"
                  detail="Check the API and local services"
                  to="/admin/diagnostics"
                />
                <Suspense fallback={null}>
                  <PersonalData />
                </Suspense>
                <section className="card">
                  <h2>Privacy</h2>
                  <p>
                    Clearing the current chat only clears this tab. Delete saved
                    exchanges separately under History and memory. Camera and
                    microphone tests run locally.
                  </p>
                  <button
                    className="secondary"
                    disabled={chat.busy || !chat.turns.length}
                    onClick={chat.clear}
                  >
                    Clear conversation
                  </button>
                  <SignOut />
                </section>
              </div>
            }
          />
          <Route
            path="/settings/media"
            element={<MediaPanel devices={devices} />}
          />
          <Route
            path="/admin/diagnostics"
            element={
              <div className="stack">
                <Services connection={connection} diagnostic />
                <a
                  className="card row shortcut"
                  href="/api/docs"
                  title="Open API reference in a new tab"
                  target="_blank"
                  rel="noreferrer"
                >
                  <span className="tile">
                    <Icon name="server" />
                  </span>
                  <span>
                    API reference
                    <small>Explore endpoints and response formats</small>
                  </span>
                  <Icon name="arrow" />
                </a>
              </div>
            }
          />
          <Route path="*" element={<Link to="/">Return to overview</Link>} />
        </Routes>
      </main>
    </div>
  );
}
export default App;
