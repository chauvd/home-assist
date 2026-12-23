import { afterEach, expect, it, vi } from 'vitest';
import { captureVoice, playCue } from './voice-audio';

afterEach(() => vi.unstubAllGlobals());

function fakeAudio() {
  const start = vi.fn(),
    record = vi.fn(),
    stop = vi.fn(),
    close = vi.fn(async () => undefined),
    ready = vi.fn(),
    setSinkId = vi.fn(async () => undefined);
  const tone = {
    start,
    stop: vi.fn(),
    frequency: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
    connect: (node: unknown) => node,
    onended: () => undefined,
  };
  const track = Object.assign(new EventTarget(), {
    readyState: 'live',
    muted: false,
  });
  const stream = {
    getTracks: () => [{ stop }],
    getAudioTracks: () => [track],
  };
  const getUserMedia = vi.fn(async () => stream);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.stubGlobal(
    'AudioContext',
    class {
      currentTime = 2;
      close = close;
      setSinkId = setSinkId;
      resume = vi.fn(async () => undefined);
      createAnalyser() {
        return { fftSize: 0, getFloatTimeDomainData: vi.fn() };
      }
      createMediaStreamSource() {
        return { connect: vi.fn() };
      }
      createOscillator() {
        return tone;
      }
      createGain() {
        return {
          connect: vi.fn(),
          gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
        };
      }
    },
  );
  vi.stubGlobal(
    'MediaRecorder',
    class {
      state = 'inactive';
      onstop = () => undefined;
      start() {
        record();
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.onstop();
      }
    },
  );
  const control = new AbortController();
  const capture = () => captureVoice('', control.signal, ready, 'speaker');
  return {
    track,
    getUserMedia,
    control,
    capture,
    ready,
    tone,
    record,
    stop,
    close,
    setSinkId,
  };
}
it.each(['ended', 'mute'])(
  'discards interrupted capture on track %s',
  async (event) => {
    const mic = fakeAudio();
    const pending = mic.capture();
    await vi.waitFor(() => expect(mic.tone.start).toHaveBeenCalled());
    mic.tone.onended();
    await vi.waitFor(() => expect(mic.record).toHaveBeenCalled());
    mic.track.dispatchEvent(new Event(event));
    await expect(pending).rejects.toThrow('Recording interrupted');
    expect(mic.stop).toHaveBeenCalled();
    expect(mic.close).toHaveBeenCalled();
  },
);
it('plays one cue on the selected output after permission and before recording', async () => {
  const audio = fakeAudio();
  const pending = audio.capture();
  expect(audio.tone.start).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(audio.tone.start).toHaveBeenCalledTimes(1));
  expect(audio.setSinkId).toHaveBeenCalledWith('speaker');
  expect(audio.record).not.toHaveBeenCalled();
  expect(audio.ready).not.toHaveBeenCalled();
  audio.tone.onended();
  await vi.waitFor(() => expect(audio.ready).toHaveBeenCalledTimes(1));
  expect(audio.record).toHaveBeenCalledTimes(1);
  audio.control.abort();
  await expect(pending).rejects.toThrow();
  expect(audio.stop).toHaveBeenCalled();
  expect(audio.close).toHaveBeenCalled();
});
it('does not beep when permission is denied or arrives after cancellation', async () => {
  const audio = fakeAudio();
  audio.getUserMedia.mockRejectedValueOnce(Error('denied'));
  await expect(audio.capture()).rejects.toThrow('denied');
  const pending = audio.capture();
  audio.control.abort();
  await expect(pending).rejects.toThrow();
  expect(audio.tone.start).not.toHaveBeenCalled();
  expect(audio.stop).toHaveBeenCalled();
});
it('cancels the cue without starting the recorder', async () => {
  const audio = fakeAudio();
  const pending = audio.capture();
  await vi.waitFor(() => expect(audio.tone.start).toHaveBeenCalled());
  audio.control.abort();
  await expect(pending).rejects.toThrow();
  expect(audio.record).not.toHaveBeenCalled();
  expect(audio.close).toHaveBeenCalled();
});

it('plays a short rising wake cue and lets mute end it without canceling capture', async () => {
  const { tone } = fakeAudio();
  const mic = new AbortController(),
    sound = new AbortController();
  const context = new AudioContext();
  const cue = playCue('ready', context, mic.signal, sound.signal);
  expect(tone.frequency.linearRampToValueAtTime).toHaveBeenCalledWith(
    880,
    2.09,
  );
  expect(tone.stop).toHaveBeenCalledWith(2.16);
  sound.abort();
  expect(tone.stop).toHaveBeenLastCalledWith();
  tone.onended();
  await cue;
  await playCue('ready', context, mic.signal, sound.signal);
  expect(tone.start).toHaveBeenCalledTimes(1);
  expect(mic.signal.aborted).toBe(false);
});

it('ends listening with a lower falling cue and respects sound mute', async () => {
  const { tone } = fakeAudio();
  const mic = new AbortController(),
    sound = new AbortController();
  const context = new AudioContext();
  const cue = playCue('inactive', context, mic.signal, sound.signal);
  expect(tone.frequency.setValueAtTime).toHaveBeenCalledWith(520, 2);
  expect(tone.frequency.linearRampToValueAtTime).toHaveBeenCalledWith(
    330,
    2.09,
  );
  tone.onended();
  await cue;
  sound.abort();
  await playCue('inactive', context, mic.signal, sound.signal);
  expect(tone.start).toHaveBeenCalledTimes(1);
});
