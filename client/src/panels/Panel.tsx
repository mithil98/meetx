import { X } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { IconButton } from '../ui/Button';

/** Beside the video on large screens, over it on phones. */
export function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <aside
      aria-label={title}
      className="flex w-90 shrink-0 animate-appear flex-col overflow-hidden rounded-tile bg-surface max-lg:fixed max-lg:inset-y-2 max-lg:right-2 max-lg:z-20 max-lg:shadow-xl max-sm:left-2 max-sm:w-auto"
    >
      <header className="flex items-center justify-between py-3 pr-3 pl-5">
        <h2 className="text-lg font-semibold">{title}</h2>
        <IconButton label={`Close ${title.toLowerCase()}`} onClick={onClose}>
          <X size={20} />
        </IconButton>
      </header>
      {children}
    </aside>
  );
}
