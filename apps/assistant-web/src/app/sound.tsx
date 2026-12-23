import { createContext, useContext, useState, type ReactNode } from 'react';
import { Icon } from './visuals';

const Sound = createContext<{
  signal: AbortSignal | null;
  toggle: () => void;
} | null>(null);

export function SoundProvider({ children }: { children: ReactNode }) {
  const [output, setOutput] = useState(() =>
    localStorage.getItem('spokenReplies') === 'off'
      ? null
      : new AbortController(),
  );
  function toggle() {
    output?.abort();
    setOutput(output ? null : new AbortController());
    localStorage.setItem('spokenReplies', output ? 'off' : 'on');
  }
  return (
    <Sound.Provider value={{ signal: output?.signal ?? null, toggle }}>
      {children}
    </Sound.Provider>
  );
}

export function useSound() {
  const sound = useContext(Sound);
  if (!sound) throw new Error('SoundProvider required');
  return sound;
}

export function SoundToggle() {
  const { signal, toggle } = useSound();
  const label = signal ? 'Mute all sounds' : 'Unmute all sounds';
  return (
    <button
      type="button"
      className="plain soundToggle"
      aria-label={label}
      title={
        signal
          ? 'Sound on - Mute all sounds'
          : 'Sound muted - Unmute all sounds'
      }
      aria-pressed={!signal}
      onClick={toggle}
    >
      <Icon name={signal ? 'speaker' : 'speakerOff'} size={22} />
    </button>
  );
}
