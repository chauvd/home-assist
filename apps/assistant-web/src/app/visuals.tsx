import { memo } from 'react';

const paths = {
  home: 'M3 10 12 3l9 7v10H3z M9 20v-7h6v7',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  assistant:
    'M21 11.5a9 9 0 0 1-9 9H4l1.6-4A9 9 0 1 1 21 11.5ZM8 12h.1m3.9 0h.1m3.9 0h.1',
  satellite: 'M3 5h18v13H3z M8 21h8M12 18v3M8 11v1m4-4v7m4-5v3',
  settings:
    'M10 3h4l.5 2.5 2 1.1L19 6l2 3.5-1.9 1.7v2L21 15l-2 3.5-2.5-.7-2 1.1L14 21h-4l-.5-2.1-2-1.1-2.5.7L3 15l1.9-1.8v-2L3 9.5 5 6l2.5.6 2-1.1z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  micOff:
    'M3 3l18 18 M9 9v3a3 3 0 0 0 5.1 2.1 M10 3.8A3 3 0 0 1 15 6v4 M5 11v1a7 7 0 0 0 12 4.9 M19 11v1l-.1 1 M12 19v3',
  mic: 'M9 6a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1M12 19v3',
  speakerOff: 'M3 9h4l5-5v16l-5-5H3z M16 9l6 6 M22 9l-6 6',
  speaker: 'M3 9h4l5-5v16l-5-5H3z M16 8a6 6 0 0 1 0 8 M19 5a10 10 0 0 1 0 14',
  camera: 'M3 6h13v12H3zM16 10l5-3v10l-5-3',
  pulse: 'M2 12h5l3-9 4 18 3-9h5',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  send: 'M12 20V4M5 11l7-7 7 7',
  close: 'M6 6l12 12M6 18 18 6',
  expand: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  wave: 'M3 10v4m4.5-8v12M12 3v18m4.5-15v12M21 10v4',
  chip: 'M5 5h14v14H5z M9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  server: 'M3 4h18v6H3zM3 14h18v6H3zM7 7h1m-1 10h1',
  plus: 'M5 12h14M12 5v14',
  menu: 'M3 6h18M3 12h18M3 18h18',
  calendar: 'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16',
  refresh: 'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
  shield: 'M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM8 12l3 3 5-6',
  sliders: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zM13 14h4v6h-4z',
};
export type IconName = keyof typeof paths;
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Brand() {
  return (
    <span className="brand">
      <svg width="35" height="35" viewBox="0 0 36 36" aria-hidden="true">
        <path
          d="M3 15Q3 12 6 10L15 3Q18 1 21 3L30 10Q33 12 33 15V28Q33 33 28 33H8Q3 33 3 28Z"
          fill="#6353df"
        />
        <path
          d="M10 19v4m5-9v14m6-11v8m5-6v4"
          stroke="white"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>{' '}
      Home Assist
    </span>
  );
}
export const Wave = memo(function Wave() {
  return (
    <svg
      className="ribbon"
      viewBox="0 0 900 320"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="threads">
          <stop stopColor="#a897ff" stopOpacity="0" />
          <stop offset=".36" stopColor="#9070ff" />
          <stop offset=".66" stopColor="#c4abff" />
          <stop offset=".86" stopColor="#88ddff" />
          <stop offset="1" stopColor="#968aff" />
        </linearGradient>
      </defs>
      {Array.from({ length: 58 }, (_, i) => {
        const t = i / 57;
        return (
          <path
            key={i}
            d={`M-10 ${220 + t * 42} C190 ${385 - t * 170} 295 ${-110 + t * 460} 490 ${140 + t * 52} S735 ${375 - t * 510} 940 ${-60 + t * 270}`}
            stroke="url(#threads)"
            fill="none"
            strokeOpacity={0.28 + 0.42 * Math.sin(t * 3.14)}
            strokeWidth=".95"
          />
        );
      })}
    </svg>
  );
});
