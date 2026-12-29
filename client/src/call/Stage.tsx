import { type TrackReferenceOrPlaceholder, useRoomContext, useSpeakingParticipants, useTracks, useVisualStableUpdate } from '@livekit/components-react';
import { CaretLeft, CaretRight } from './icons';
import { Track } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { IconButton } from '../ui/Button';
import { ShareLink } from '../ui/ShareLink';
import { bestGrid, tilesPerPage } from './layout';
import { Tile, type TileActions, tileId } from './Tile';

export type Layout = 'auto' | 'grid' | 'spotlight';
const GAP = 8;
const INVITE_FOR = 10_000;

type StageProps = TileActions & { code: string; layout: Layout };

/** Decides who is large and who is small. */
export function Stage({ code, layout, ...actions }: StageProps) {
  const room = useRoomContext();
  const cameras = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }], { onlySubscribed: false, room });
  const screens = useTracks([{ source: Track.Source.ScreenShare, withPlaceholder: false }], { onlySubscribed: false, room });
  const all: TrackReferenceOrPlaceholder[] = [...screens, ...cameras];

  const [talker] = useSpeakingParticipants({ room }).filter((person) => !person.isLocal);
  const lastTalker = useRef<string>(undefined);
  if (talker) lastTalker.current = talker.identity;

  const others = cameras.filter((item) => !item.participant.isLocal);
  const mine = cameras.find((item) => item.participant.isLocal);
  const pinnedItem = all.find((item) => tileId(item) === actions.pinned);
  const speakerItem = others.find((item) => item.participant.identity === lastTalker.current) ?? others[0] ?? mine;

  const large = pinnedItem ?? (layout === 'grid' ? undefined : (screens.at(-1) ?? (layout === 'spotlight' ? speakerItem : undefined)));

  if (large) {
    const rest = layout === 'spotlight' ? [] : all.filter((item) => item !== large);
    return (
      <div className="flex min-h-0 flex-1 gap-2 portrait:flex-col">
        <Tile item={large} className="min-h-0 min-w-0 flex-1" {...actions} />
        {rest.length > 0 && (
          <div className="flex shrink-0 gap-2 overflow-auto landscape:w-[clamp(130px,17%,230px)] landscape:flex-col portrait:h-24">
            {rest.map((item) => (
              <Tile key={tileId(item)} item={item} small className="aspect-video shrink-0 landscape:w-full portrait:h-full" {...actions} />
            ))}
          </div>
        )}
      </div>
    );
  }

  // Two people: the other person fills the screen and I am in the corner.
  if (layout === 'auto' && all.length === 2 && others[0] && mine) {
    return (
      <div className="relative min-h-0 flex-1">
        <Tile item={others[0]} className="size-full" {...actions} />
        <Tile
          item={mine}
          small
          tall
          nameless
          className="absolute! right-3 bottom-3 aspect-video w-[clamp(130px,22%,280px)] shadow-xl portrait:aspect-3/4 portrait:w-28"
        />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <TileGrid items={all} actions={actions} />
      {all.length === 1 && <InviteCard code={code} />}
    </div>
  );
}

function TileGrid({ items, actions }: { items: TrackReferenceOrPlaceholder[]; actions: TileActions }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [page, setPage] = useState(0);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize(entry!.contentRect));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const perPage = tilesPerPage(size.width, size.height);
  // Moves people who talk to the first page without shuffling everybody else.
  const sorted = useVisualStableUpdate(items, perPage);
  const pages = Math.max(1, Math.ceil(sorted.length / perPage));
  const current = Math.min(page, pages - 1);
  const shown = sorted.slice(current * perPage, (current + 1) * perPage);
  const { width, height } = bestGrid(shown.length, size.width, size.height, GAP);

  return (
    <>
      <div ref={box} className="flex min-h-0 flex-1 flex-wrap content-center justify-center overflow-hidden" style={{ gap: GAP }}>
        {width > 0 &&
          shown.map((item) => (
            <Tile key={tileId(item)} item={item} tall={height > width} style={{ width, height }} {...actions} />
          ))}
      </div>
      {pages > 1 && (
        <nav aria-label="Pages of people" className="flex items-center justify-center gap-2 text-sm">
          <IconButton label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)}>
            <CaretLeft size={18} />
          </IconButton>
          Page {current + 1} of {pages}
          <IconButton label="Next page" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>
            <CaretRight size={18} />
          </IconButton>
        </nav>
      )}
    </>
  );
}

/** Hides by itself, so it does not cover the picture. The link stays in "Meeting details". */
function InviteCard({ code }: { code: string }) {
  const card = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const timer = setInterval(() => {
      // Not while somebody uses the card with the keyboard.
      if (!card.current?.matches(':has(:focus-visible)')) setShown(false);
    }, INVITE_FOR);
    return () => clearInterval(timer);
  }, []);
  if (!shown) return null;

  return (
    <section
      ref={card}
      aria-label="Invite people"
      className="absolute inset-x-3 top-3 animate-appear rounded-tile bg-surface p-4 shadow-xl sm:right-auto sm:w-80"
    >
      <h2 className="font-semibold">You are the only one here</h2>
      <p className="mt-1 mb-3 text-sm text-muted">Send this link to the people you want to meet.</p>
      <ShareLink code={code} />
    </section>
  );
}
