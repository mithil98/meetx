import type { CaptionLine } from './useCaptions';

export function CaptionsView({ lines }: { lines: CaptionLine[] }) {
  return (
    <div
      id="captions"
      role="log"
      aria-label="Captions"
      className="flex max-h-40 min-h-18 shrink-0 flex-col justify-end gap-2 overflow-hidden rounded-tile bg-surface px-5 py-3 text-lg leading-snug short:min-h-12 short:text-base"
    >
      {lines.length === 0 && <p className="text-base text-muted">Captions are on. Words appear here when someone speaks.</p>}
      {lines.map((line) => (
        <p key={line.id}>
          <span className="mr-2 text-base text-muted">{line.name}</span>
          {line.settled} {line.live}
        </p>
      ))}
    </div>
  );
}
