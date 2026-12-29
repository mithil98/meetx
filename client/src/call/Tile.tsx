import { isTrackReference, type TrackReferenceOrPlaceholder, VideoTrack } from '@livekit/components-react';
import { HandPalm, MicrophoneSlash, PushPin, PushPinSlash, WifiLow } from '@phosphor-icons/react';
import { ConnectionQuality, Track } from 'livekit-client';
import type { CSSProperties } from 'react';
import { usePrefs } from '../storage';
import { initials, personColour } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { usePerson } from './usePerson';

export const tileId = ({ participant, source }: TrackReferenceOrPlaceholder) => `${participant.identity}:${source}`;

export type TileActions = {
  pinned?: string;
  onPin?: (id: string | undefined) => void;
  /** Only for hosts. */
  muteForAll?: (identity: string) => void;
  stopSharing?: () => void;
};

type TileProps = TileActions & {
  item: TrackReferenceOrPlaceholder;
  /** Taller than wide. */
  tall?: boolean;
  small?: boolean;
  /** Shows only the microphone, for my own small picture. */
  nameless?: boolean;
  className?: string;
  style?: CSSProperties;
};

/** One person's camera, or one shared screen. */
export function Tile({ item, tall, small, nameless, className, style, pinned, onPin, muteForAll, stopSharing }: TileProps) {
  const { participant } = item;
  const person = usePerson(participant);
  const { mirror } = usePrefs();
  const isScreen = item.source === Track.Source.ScreenShare;
  const id = tileId(item);
  const isPinned = pinned === id;
  const label = participant.isLocal ? 'You' : person.name;

  const size = item.publication?.dimensions;
  const portraitVideo = size !== undefined && size.height > size.width;
  const whole = isScreen || (portraitVideo && !tall);
  const showVideo = isTrackReference(item) && !item.publication.isMuted && (isScreen || person.cameraOn);

  return (
    <article
      aria-label={isScreen ? `${label}, shared screen` : label}
      style={style}
      className={cx('group relative overflow-hidden rounded-tile bg-surface', className)}
    >
      {isScreen && participant.isLocal ? (
        <div className="flex size-full flex-col items-center justify-center gap-4 p-4 text-center">
          <p className={small ? 'text-sm' : 'text-xl font-medium'}>You are sharing your screen</p>
          {!small && (
            <Button look="danger" onClick={stopSharing}>
              Stop sharing
            </Button>
          )}
        </div>
      ) : showVideo ? (
        <VideoTrack
          trackRef={item}
          className={cx(
            'size-full',
            whole ? 'object-contain' : 'object-cover',
            participant.isLocal && !isScreen && mirror && '-scale-x-100',
          )}
        />
      ) : (
        <div className={cx('@container flex size-full items-center justify-center text-white', personColour(person.name))}>
          <span aria-hidden="true" className="text-[clamp(1.25rem,20cqw,8rem)] font-semibold">
            {initials(person.name)}
          </span>
        </div>
      )}

      {person.speaking && !isScreen && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-tile inset-ring-3 inset-ring-accent" />
      )}

      <div className="absolute inset-x-2 bottom-2 flex items-center gap-1.5 text-sm">
        <span className="flex h-7 min-w-0 items-center gap-1.5 rounded-full bg-scrim px-2.5 text-white">
          {!isScreen && (person.micOn ? <TalkingBars active={person.speaking} /> : <MicrophoneSlash size={15} aria-label="Muted" />)}
          {!nameless && <span className="truncate">{isScreen ? `${label}, screen` : label}</span>}
          {person.quality === ConnectionQuality.Poor && <WifiLow size={15} aria-label="Weak connection" />}
        </span>
      </div>

      {person.hand > 0 && !isScreen && (
        <span className="absolute top-2 left-2 flex size-8 items-center justify-center rounded-full bg-accent text-on-accent">
          <HandPalm size={18} weight="fill" aria-label="Hand raised" />
        </span>
      )}

      {onPin && (
        <div className="absolute top-2 right-2 flex gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
          {muteForAll && !isScreen && !participant.isLocal && person.micOn && !small && (
            <TileButton label={`Mute ${label}`} onClick={() => muteForAll(participant.identity)}>
              <MicrophoneSlash size={18} />
            </TileButton>
          )}
          <TileButton
            label={isPinned ? `Unpin ${label}` : `Pin ${isScreen ? `${label}, screen` : label}`}
            onClick={() => onPin(isPinned ? undefined : id)}
          >
            {isPinned ? <PushPinSlash size={18} /> : <PushPin size={18} />}
          </TileButton>
        </div>
      )}
    </article>
  );
}

function TileButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex size-9 items-center justify-center rounded-full bg-scrim text-white hover:bg-control"
    >
      {children}
    </button>
  );
}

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
