import { spring, stagger } from 'motion';
import { animate } from 'motion/mini';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { calm, play } from '../ui/animatedIcon';
import { cx } from '../ui/cx';
import { Plus } from '../ui/icons';
import { TalkingBars } from '../ui/TalkingBars';

const TILES = [
  ['M', 'bg-person-5'],
  ['E', 'bg-person-1'],
  ['E', 'bg-person-2'],
  ['T', 'bg-person-6'],
  ['X', 'bg-person-3'],
] as const;

const SPEAK_FROM = 1100;
const SPEAK_FOR = 520;

/** The entrance leaves "scale" set on every seat, so pointing at a seat uses "transform" to grow it. */
const SEAT =
  'flex aspect-[4/3] items-center justify-center rounded-tile transition duration-200 hover:transform-[scale(1.03)] active:transform-[scale(0.97)] lg:aspect-auto';

/** The name as a wall of people in a call. The last seat is yours, and it starts a meeting. */
export function TileWall({ onStart, busy }: { onStart: () => void; busy: boolean }) {
  const wall = useRef<HTMLDivElement>(null);
  const plus = useRef<HTMLSpanElement>(null);
  // Whose turn it is to speak: nobody yet (-1), each letter once, then the empty seat.
  const [turn, setTurn] = useState(-1);
  const [pointedAt, setPointedAt] = useState<number>();

  // Everybody joins one after another. A layout effect runs before the first picture, so nothing flashes.
  useLayoutEffect(() => {
    if (calm.matches) return;
    const joining = animate(
      [...wall.current!.children],
      { opacity: [0, 1], scale: [0.7, 1], translate: ['0 28px', '0 0'] },
      { type: spring, duration: 0.6, bounce: 0.35, delay: stagger(0.1) },
    );
    return () => joining.cancel();
  }, []);

  useEffect(() => {
    if (turn === TILES.length) play(plus.current!, 'grow');
    if (calm.matches || turn === TILES.length) return;
    const timer = setTimeout(() => setTurn(turn + 1), turn < 0 ? SPEAK_FROM : SPEAK_FOR);
    return () => clearTimeout(timer);
  }, [turn]);

  return (
    <div ref={wall} className="grid h-full grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-2">
      {TILES.map(([letter, colour], index) => (
        <LetterTile
          key={index}
          letter={letter}
          colour={colour}
          speaks={(pointedAt ?? turn) === index}
          onPoint={(on) => setPointedAt(on ? index : undefined)}
        />
      ))}
      <button
        type="button"
        onClick={onStart}
        disabled={busy}
        aria-label="New meeting"
        className={cx(SEAT, 'border-2 border-dashed border-field text-muted hover:border-solid hover:border-accent hover:bg-accent hover:text-on-accent')}
      >
        <span ref={plus}>
          <Plus className="size-[clamp(2rem,6vw,5rem)]" />
        </span>
      </button>
    </div>
  );
}

type LetterTileProps = { letter: string; colour: string; speaks: boolean; onPoint: (on: boolean) => void };

/** Shows the same signs as a speaking person in a real call: a ring and moving bars. */
function LetterTile({ letter, colour, speaks, onPoint }: LetterTileProps) {
  const text = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (speaks) play(text.current!, 'hop');
  }, [speaks]);

  return (
    <div
      aria-hidden="true"
      onPointerEnter={() => onPoint(true)}
      onPointerLeave={() => onPoint(false)}
      className={cx(SEAT, 'relative text-[clamp(2.5rem,9vw,7.5rem)] font-bold text-white select-none', colour)}
    >
      <span ref={text}>{letter}</span>
      <span
        className={cx(
          'absolute inset-1.5 flex items-end rounded-[10px] p-2 inset-ring-3 inset-ring-white transition-opacity duration-200 sm:p-3',
          !speaks && 'opacity-0',
        )}
      >
        <TalkingBars active={speaks} />
      </span>
    </div>
  );
}
