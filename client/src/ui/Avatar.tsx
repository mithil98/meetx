import { useState } from 'react';
import { cx } from './cx';

const COLOURS = [
  'bg-person-1',
  'bg-person-2',
  'bg-person-3',
  'bg-person-4',
  'bg-person-5',
  'bg-person-6',
  'bg-person-7',
  'bg-person-8',
];

/** The same name always gets the same colour. */
export function personColour(name: string): string {
  let sum = 0;
  for (const letter of name) sum = (sum * 31 + letter.codePointAt(0)!) % 9973;
  return COLOURS[sum % COLOURS.length]!;
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const letters = [words[0], words.length > 1 ? words.at(-1) : ''].map((word) => [...(word ?? '')][0] ?? '');
  return letters.join('').toUpperCase() || '?';
}

type AvatarProps = { name: string; className?: string; /** From the person's Google account. */ picture?: string | null };

export function Avatar({ name, className, picture }: AvatarProps) {
  // Google's pictures can disappear. Then the initials come back.
  const [broken, setBroken] = useState<string>();
  if (picture && broken !== picture) {
    return (
      <img
        src={picture}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setBroken(picture)}
        className={cx('shrink-0 rounded-full object-cover', className ?? 'size-9')}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white',
        personColour(name),
        className ?? 'size-9 text-sm',
      )}
    >
      {initials(name)}
    </span>
  );
}
