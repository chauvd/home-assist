import type { Feedback } from '@home-assist/contracts';

export function FeedbackButtons({
  value,
  disabled,
  change,
}: {
  value?: Feedback | null;
  disabled: boolean;
  change: (next: Feedback | null) => void;
}) {
  return (
    <span className="feedback" role="group" aria-label="Rate reply">
      {(['up', 'down'] as const).map((direction) => {
        const label = direction === 'up' ? 'Helpful' : 'Not helpful';
        const selected = value === direction;
        return (
          <button
            type="button"
            key={direction}
            aria-label={label}
            title={selected ? 'Remove rating' : label}
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => change(selected ? null : direction)}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              aria-hidden="true"
              fill={selected ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
            >
              <path
                transform={
                  direction === 'down' ? 'rotate(180 12 12)' : undefined
                }
                d="M3 10h4v11H3z M7 10l5-7q3-1 3 3l-1 4h5q3 0 2 3l-2 7q-.3 1-2 1H7z"
              />
            </svg>
          </button>
        );
      })}
    </span>
  );
}
