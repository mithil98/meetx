import { cx } from './cx';

/** Three small bars that move while somebody speaks. */
export function TalkingBars({ active }: { active: boolean }) {
  return (
    <span aria-hidden="true" className="flex h-3 items-center gap-0.5">
      {[0, 180, 90].map((delay) => (
        <span
          key={delay}
          style={{ animationDelay: `${delay}ms` }}
          className={cx('w-0.75 rounded-full bg-current', active ? 'h-full animate-talk' : 'h-0.75')}
        />
      ))}
    </span>
  );
}
