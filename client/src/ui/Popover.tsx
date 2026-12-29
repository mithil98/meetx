import { type ComponentProps, type CSSProperties, createContext, type ReactNode, use, useId } from 'react';
import { cx } from './cx';

const PopoverId = createContext('');

type Opener = { popoverTarget: string; style: CSSProperties };
type PopoverProps = {
  label: string;
  /** Draws the button that opens the popover. Spread the given props on it. */
  opener: (props: Opener) => ReactNode;
  children: ReactNode;
  className?: string;
};

/** Uses the browser's own popover, so Escape, outside clicks and focus already work. */
export function Popover({ label, opener, children, className }: PopoverProps) {
  const id = useId();
  const anchor = `--${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <>
      {opener({ popoverTarget: id, style: { anchorName: anchor } as CSSProperties })}
      <div
        id={id}
        popover="auto"
        role="group"
        aria-label={label}
        style={{ positionAnchor: anchor } as CSSProperties}
        className={cx(
          'popover rounded-tile bg-surface p-2 text-text shadow-xl inset-ring inset-ring-line open:animate-appear',
          className,
        )}
      >
        <PopoverId value={id}>{children}</PopoverId>
      </div>
    </>
  );
}

type MenuItemProps = ComponentProps<'button'> & { icon?: ReactNode; checked?: boolean };

/** One line in a menu. Choosing it closes the menu. */
export function MenuItem({ icon, checked, children, className, ...rest }: MenuItemProps) {
  return (
    <button
      type="button"
      popoverTarget={use(PopoverId)}
      popoverTargetAction="hide"
      aria-pressed={checked}
      className={cx(
        'flex min-h-11 w-full items-center gap-3 rounded-field px-3 py-2 text-left hover:bg-control disabled:opacity-50',
        checked && 'font-semibold text-accent',
        className,
      )}
      {...rest}
    >
      {icon}
      <span className="min-w-0 flex-1">{children}</span>
    </button>
  );
}
