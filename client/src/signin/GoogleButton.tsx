import { googleAddress } from '../account';
import { cx } from '../ui/cx';

type GoogleButtonProps = {
  /** Is Google sign-in set up on this server? */
  ready: boolean;
  onNotReady: () => void;
  /** The meeting to open afterwards. */
  next?: string;
  children: string;
  className?: string;
};

/** Google decides how this button looks: these colours, this logo and one of a few texts. */
export function GoogleButton({ ready, onNotReady, next, children, className }: GoogleButtonProps) {
  return (
    <a
      href={googleAddress(next)}
      onClick={(event) => {
        if (ready) return;
        event.preventDefault();
        onNotReady();
      }}
      className={cx(
        'inline-flex h-12 items-center justify-center gap-2.5 rounded-full border border-[light-dark(#747775,#8e918f)] bg-[light-dark(#ffffff,#131314)] px-5 font-medium whitespace-nowrap text-[light-dark(#1f1f1f,#e3e3e3)] transition-[background-color,scale] hover:bg-[light-dark(#f2f3f5,#1f2023)] active:scale-98',
        className,
      )}
    >
      <img src="/google.svg" alt="" width={20} height={20} />
      {children}
    </a>
  );
}
