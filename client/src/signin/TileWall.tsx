import { spring, stagger } from 'motion';
import { animate } from 'motion/mini';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { calm, play } from '../ui/animatedIcon';
import { initials } from '../ui/Avatar';
import { cx } from '../ui/cx';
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

const SEAT = 'relative flex aspect-square items-center justify-center overflow-hidden rounded-field sm:rounded-tile lg:aspect-auto';
const LETTER = 'text-[clamp(1.5rem,7vw,3.75rem)] leading-none font-bold text-white select-none lg:text-[clamp(3rem,8vw,7.5rem)]';

/**
 * The name as a wall of people in a call. The last seat belongs to the person who signs in: it fills while they type.
 * One row on phones and tablets, so the form stays in view.
 */
export function TileWall({ you }: { you: string }) {
  const wall = useRef<HTMLDivElement>(null);
  const seat = useRef<HTMLDivElement>(null);
  // Whose turn it is to speak: nobody yet (-1), then each letter once.
  const [turn, setTurn] = useState(-1);
  const [pointedAt, setPointedAt] = useState<number>();
  const taken = you !== '';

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
    if (calm.matches || turn === TILES.length) return;
    const timer = setTimeout(() => setTurn(turn + 1), turn < 0 ? SPEAK_FROM : SPEAK_FOR);
    return () => clearTimeout(timer);
  }, [turn]);

  useEffect(() => {
    if (taken) play(seat.current!, 'pop');
  }, [taken]);

  return (
    <div ref={wall} aria-hidden="true" className="grid h-full grid-cols-6 gap-1.5 sm:gap-3 lg:grid-cols-2">
      {TILES.map(([letter, colour], index) => (
        <LetterTile
          key={index}
          letter={letter}
          colour={colour}
          speaks={(pointedAt ?? turn) === index}
          onPoint={(on) => setPointedAt(on ? index : undefined)}
        />
      ))}
      <div>
        <div
          ref={seat}
          className={cx(SEAT, 'h-full transition-colors duration-300', taken ? 'bg-person-7' : 'border-2 border-dashed border-field')}
        >
          {taken ? (
            <>
              <span className={LETTER}>{initials(you)}</span>
              <span className="absolute bottom-3 left-3 max-w-[calc(100%-24px)] truncate rounded-full bg-scrim px-3 py-1 text-sm text-white max-lg:hidden">
                {you}
              </span>
            </>
          ) : (
            <span className="text-sm font-medium text-muted sm:text-lg lg:text-2xl">You</span>
          )}
        </div>
      </div>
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
    <div onPointerEnter={() => onPoint(true)} onPointerLeave={() => onPoint(false)} className={cx(SEAT, colour)}>
      <span ref={text} className={LETTER}>
        {letter}
      </span>
      <span
        className={cx(
          'absolute inset-1 flex items-end rounded-[9px] p-2 inset-ring-2 inset-ring-white transition-opacity duration-200 sm:inset-1.5 sm:rounded-[10px] sm:p-3 sm:inset-ring-3',
          !speaks && 'opacity-0',
        )}
      >
        <span className="max-sm:hidden">
          <TalkingBars active={speaks} />
        </span>
      </span>
    </div>
  );
}
