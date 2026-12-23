import { useSound } from './sound';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './visuals';

const kinds = ['audioinput', 'audiooutput', 'videoinput'] as const;
const details = {
  audioinput: { name: 'Microphone', icon: 'mic', test: 'Test microphone' },
  audiooutput: { name: 'Speaker', icon: 'speaker', test: 'Play test tone' },
  videoinput: { name: 'Camera', icon: 'camera', test: 'Preview camera' },
} as const;
type Kind = (typeof kinds)[number];
export function useDevices() {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selected, setSelected] = useState({
    audioinput: '',
    audiooutput: '',
    videoinput: '',
  });
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try {
      const items = await navigator.mediaDevices.enumerateDevices();
      setDevices(items);
      setSelected((previous) => {
        const next = { ...previous };
        for (const kind of kinds)
          if (
            !items.some((d) => d.kind === kind && d.deviceId === previous[kind])
          )
            next[kind] = '';
        return next;
      });
      setError('');
    } catch {
      setError(
        'Device discovery requires a supported browser on localhost or HTTPS.',
      );
    }
  }, []);
  useEffect(() => {
    void refresh();
    navigator.mediaDevices?.addEventListener?.('devicechange', refresh);
    return () =>
      navigator.mediaDevices?.removeEventListener?.('devicechange', refresh);
  }, [refresh]);
  function options(kind: Kind) {
    return devices
      .filter((d) => d.kind === kind && d.deviceId && d.deviceId !== 'default')
      .map((d, i) => ({
        id: d.deviceId,
        label: d.label || details[kind].name + ' ' + (i + 1),
      }));
  }
  return {
    selected,
    choose: (kind: Kind, id: string) =>
      setSelected((prev) => ({ ...prev, [kind]: id })),
    options,
    error,
    refresh,
  };
}
export type Devices = ReturnType<typeof useDevices>;
export function DeviceList({ devices }: { devices: Devices }) {
  return (
    <section className="card">
      <header>
        <h2>Media devices</h2>
        <Link title="Manage media devices" to="/settings/media">
          Manage <Icon name="arrow" size={16} />
        </Link>
      </header>
      {kinds.map((kind) => (
        <div className="row" key={kind}>
          <span className="tile" title={details[kind].name}>
            <Icon name={details[kind].icon} />
          </span>
          <span>{details[kind].name}</span>
          <span className="value">
            {devices.options(kind).find((o) => o.id === devices.selected[kind])
              ?.label || 'System default'}
          </span>
        </div>
      ))}
      {devices.error && <p className="error">{devices.error}</p>}
    </section>
  );
}

type OutputContext = AudioContext & {
  setSinkId?: (id: string) => Promise<void>;
};
export function MediaPanel({ devices }: { devices: Devices }) {
  const { signal: sound } = useSound();
  const [active, setActive] = useState<Kind>();
  const [pending, setPending] = useState<Kind>();
  const [failure, setFailure] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const meter = useRef<HTMLMeterElement>(null);
  const release = useRef<(() => void) | null>(null);
  const canSelect =
    typeof AudioContext !== 'undefined' &&
    'setSinkId' in AudioContext.prototype;

  const stop = useCallback(() => {
    release.current?.();
    release.current = null;
    setPending(undefined);
    setActive(undefined);
  }, []);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', stop);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', stop);
      release.current?.();
      release.current = null;
    };
  }, [stop]);

  useEffect(() => {
    if (!sound && (active === 'audiooutput' || pending === 'audiooutput'))
      stop();
  }, [sound, active, pending, stop]);

  async function test(kind: Kind) {
    stop();
    setFailure('');
    setPending(kind);
    const id = devices.selected[kind];
    let stream: MediaStream | undefined,
      context: OutputContext | undefined,
      frame = 0;
    const timer = setTimeout(stop, 15000);
    function dispose() {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      if (video.current) video.current.srcObject = null;
      if (context) void context.close().catch(() => undefined);
    }
    release.current = dispose;
    const current = () => release.current === dispose;
    try {
      if (kind === 'audiooutput') {
        context = new AudioContext();
        if (id && context.setSinkId) await context.setSinkId(id);
        if (!current()) return;
        await context.resume();
        if (!current()) return;
        const tone = context.createOscillator(),
          gain = context.createGain();
        tone.connect(gain).connect(context.destination);
        const now = context.currentTime;
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.08, now + 0.04);
        gain.gain.linearRampToValueAtTime(0, now + 0.8);
        tone.onended = () => {
          if (current()) stop();
        };
        tone.start();
        tone.stop(now + 0.8);
      } else {
        const source = id ? { deviceId: { exact: id } } : true;
        stream = await navigator.mediaDevices.getUserMedia(
          kind === 'audioinput' ? { audio: source } : { video: source },
        );
        if (!current()) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.getTracks().forEach((track) =>
          track.addEventListener('ended', () => {
            if (current()) stop();
          }),
        );
        void devices.refresh();
        if (kind === 'videoinput' && video.current) {
          video.current.srcObject = stream;
          await video.current.play();
        } else {
          context = new AudioContext();
          const analyser = context.createAnalyser();
          context.createMediaStreamSource(stream).connect(analyser);
          const data = new Uint8Array(analyser.fftSize);
          const measure = () => {
            if (!current()) return;
            analyser.getByteTimeDomainData(data);
            if (meter.current)
              meter.current.value =
                Math.max(...data.map((v) => Math.abs(v - 128))) / 128;
            frame = requestAnimationFrame(measure);
          };
          measure();
        }
      }
      if (current()) {
        setPending(undefined);
        setActive(kind);
      }
    } catch (error) {
      if (!current()) return;
      stop();
      setFailure(
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'Permission denied. Allow access in browser settings and try again.'
          : 'Device unavailable. Check your browser, device and permissions.',
      );
    }
  }
  return (
    <section className="card media">
      <header>
        <h2>Test your devices</h2>
        <button
          className="plain"
          title="Refresh media devices"
          onClick={() => void devices.refresh()}
        >
          <Icon name="refresh" size={16} /> Refresh
        </button>
      </header>
      <p>
        Tests stay in this browser. Video and microphone tests stop after 15
        seconds.
      </p>
      {kinds.map((kind) => {
        const info = details[kind],
          testing = active === kind || pending === kind;
        const description = testing
          ? info.name + (pending === kind ? ' test starting' : ' test active')
          : kind === 'audiooutput' && !sound
            ? 'Speaker muted'
            : info.name;
        return (
          <div key={kind} className="device">
            <label htmlFor={kind} title={description}>
              <Icon name={info.icon} />
              {info.name}
            </label>
            <select
              id={kind}
              value={devices.selected[kind]}
              disabled={kind === 'audiooutput' && !canSelect}
              onChange={(e) => {
                stop();
                devices.choose(kind, e.target.value);
              }}
            >
              <option value="">System default</option>
              {devices.options(kind).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
            <button
              disabled={kind === 'audiooutput' && !sound}
              title={
                kind === 'audiooutput' && !sound
                  ? 'Unmute all sounds to test the speaker'
                  : undefined
              }
              className={testing ? 'danger' : 'secondary'}
              onClick={() => (testing ? stop() : void test(kind))}
            >
              {testing ? 'Stop test' : info.test}
            </button>
            {kind === 'audiooutput' && !canSelect && (
              <small>
                Choose the speaker in system settings on this browser.
              </small>
            )}
            {testing && (
              <strong role="status" className="live" title={description}>
                {info.name} {pending ? 'starting…' : 'active'}
              </strong>
            )}
            {kind === 'audioinput' && active === kind && (
              <meter
                aria-label="Microphone level"
                title="Live microphone level"
                ref={meter}
                min="0"
                max="1"
              />
            )}
            {kind === 'videoinput' && (
              <video hidden={!testing} muted playsInline ref={video} />
            )}
          </div>
        );
      })}
      {(failure || devices.error) && (
        <p role="alert" className="error">
          {failure || devices.error}
        </p>
      )}
    </section>
  );
}
