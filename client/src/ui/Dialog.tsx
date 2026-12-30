import { X } from './icons';
import { type ReactNode, useEffect, useRef } from 'react';
import { IconButton } from './Button';
import { cx } from './cx';
import { focusAgain } from './focus';
import { showToastsIn } from './toasts';

type DialogProps = { title: string; onClose: () => void; children: ReactNode; className?: string };

/** Show it by rendering it. The browser keeps keyboard focus inside and closes it on Escape. */
export function Dialog({ title, onClose, children, className }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);

  useEffect(() => {
    const before = document.activeElement;
    dialog.current!.showModal();
    showToastsIn(dialog.current);
    return () => {
      showToastsIn(null);
      focusAgain(before);
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onClose={onClose}
      // Selecting text may end outside the window. Only a click that also starts there closes it.
      onPointerDown={(event) => void (pressedOutside.current = event.target === dialog.current)}
      onClick={(event) => pressedOutside.current && event.target === dialog.current && dialog.current.close()}
      className={cx(
        'm-auto max-h-[calc(100dvh-24px)] w-[min(560px,calc(100vw-24px))] overflow-y-auto overscroll-contain rounded-tile bg-surface text-text open:animate-appear',
        className,
      )}
    >
      <div className="p-5 sm:p-6">
        <header className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold">{title}</h2>
          <IconButton label="Close" className="-mr-2" onClick={() => dialog.current?.close()}>
            <X size={20} />
          </IconButton>
        </header>
        {children}
      </div>
    </dialog>
  );
}
