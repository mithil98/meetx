import { X } from './icons';
import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Button, IconButton } from './Button';
import { cx } from './cx';

type Action = { label: string; run: () => void };
type Toast = { id: string; text: string; actions: Action[] };

let toasts: Toast[] = [];
/** The window that is open. The page behind it is dark, and nobody can use or hear messages there. */
let place: Element | null = null;
const listeners = new Set<() => void>();
const timers = new Map<string, number>();

function update(next: Toast[]) {
  toasts = next;
  for (const listener of listeners) listener();
}

export function hideToast(id: string) {
  clearTimeout(timers.get(id));
  update(toasts.filter((toast) => toast.id !== id));
}

type Options = { id?: string; actions?: Action[]; seconds?: number };

/** Shows a short message. A second toast with the same id replaces the first. */
export function showToast(text: string, { id = crypto.randomUUID(), actions = [], seconds = 5 }: Options = {}) {
  clearTimeout(timers.get(id));
  update([...toasts.filter((toast) => toast.id !== id), { id, text, actions }].slice(-4));
  if (seconds > 0) timers.set(id, window.setTimeout(() => hideToast(id), seconds * 1000));
}

/** Runs a host action and shows a message if the server refuses it. */
export const run = (action: Promise<unknown>) => void action.catch((error: Error) => showToast(error.message));

export function showToastsIn(dialog: Element | null) {
  place = dialog;
  update(toasts.slice());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function Toasts() {
  const list = useSyncExternalStore(subscribe, () => toasts);
  return createPortal(
    <div
      role="status"
      className="pointer-events-none fixed inset-x-3 bottom-24 z-30 flex flex-col items-start gap-2 scheme-dark sm:right-auto sm:left-5 sm:max-w-sm short:bottom-16 [:root:has(#captions)_&]:bottom-48 [:root:has(#captions)_&]:short:bottom-32"
    >
      {list.map((toast) => (
        <div
          key={toast.id}
          className="pointer-events-auto flex animate-appear flex-wrap items-center gap-x-2 gap-y-1 rounded-tile bg-surface py-2 pr-2 pl-4 text-sm max-sm:nth-last-[n+3]:hidden text-text shadow-xl inset-ring inset-ring-line"
        >
          <p className="min-w-0 flex-1 py-1.5 wrap-anywhere">{toast.text}</p>
          {/* Two choices get their own line, so the message stays readable. */}
          <div className={cx('flex justify-end empty:hidden', toast.actions.length > 1 && 'order-last basis-full')}>
            {toast.actions.map((action) => (
              <Button
                key={action.label}
                small
                look="text"
                onClick={() => {
                  hideToast(toast.id);
                  action.run();
                }}
              >
                {action.label}
              </Button>
            ))}
          </div>
          <IconButton label="Dismiss" className="size-8" onClick={() => hideToast(toast.id)}>
            <X size={16} />
          </IconButton>
        </div>
      ))}
    </div>,
    place ?? document.body,
  );
}
