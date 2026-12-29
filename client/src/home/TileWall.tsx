import { Plus } from '@phosphor-icons/react';
import { cx } from '../ui/cx';

const TILES = [
  ['M', 'bg-person-5'],
  ['E', 'bg-person-1'],
  ['E', 'bg-person-2'],
  ['T', 'bg-person-6'],
  ['X', 'bg-person-3'],
];

/** The name as a wall of people in a call. The last seat is yours, and it starts a meeting. */
export function TileWall({ onStart, busy }: { onStart: () => void; busy: boolean }) {
  return (
    <div className="grid h-full grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-2">
      {TILES.map(([letter, colour], index) => (
        <div
          key={index}
          aria-hidden="true"
          style={{ animationDelay: `${index * 70}ms` }}
          className={cx(
            'flex aspect-[4/3] animate-appear items-center justify-center rounded-tile text-[clamp(2.5rem,9vw,7.5rem)] font-bold text-white lg:aspect-auto',
            colour,
          )}
        >
          {letter}
        </div>
      ))}
      <button
        type="button"
        onClick={onStart}
        disabled={busy}
        aria-label="New meeting"
        style={{ animationDelay: '350ms' }}
        className="group flex aspect-[4/3] animate-appear items-center justify-center rounded-tile border-2 border-dashed border-field text-muted transition-colors hover:border-solid hover:border-accent hover:bg-accent hover:text-on-accent lg:aspect-auto"
      >
        <Plus className="size-[clamp(2rem,6vw,5rem)] transition-transform group-hover:scale-110" />
      </button>
    </div>
  );
}
