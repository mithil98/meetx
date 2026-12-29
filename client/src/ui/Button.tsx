import type { ComponentProps } from 'react';
import { cx } from './cx';

const LOOKS = {
  primary: 'bg-accent text-on-accent hover:bg-accent/88',
  quiet: 'bg-surface text-text inset-ring inset-ring-line hover:bg-control',
  danger: 'bg-danger text-on-danger hover:bg-danger/88',
  text: 'text-accent hover:bg-accent/10',
};

type ButtonProps = ComponentProps<'button'> & { look?: keyof typeof LOOKS; small?: boolean };

export function Button({ look = 'primary', small, type = 'button', className, ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-[background-color,scale] active:scale-98 disabled:opacity-50',
        small ? 'h-9 px-4 text-sm' : 'h-12 px-6',
        LOOKS[look],
        className,
      )}
      {...rest}
    />
  );
}

/** A small round button with only an icon. The label is read aloud and shown as a tooltip. */
export function IconButton({ label, className, ...rest }: ComponentProps<'button'> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex size-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-control disabled:opacity-50',
        className,
      )}
      {...rest}
    />
  );
}
