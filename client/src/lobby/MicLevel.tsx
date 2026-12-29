import { useTrackVolume } from '@livekit/components-react';
import type { LocalAudioTrack } from 'livekit-client';

/** Three bars that move with the voice, so people can see that the microphone works. */
export function MicLevel({ track }: { track?: LocalAudioTrack }) {
  const volume = useTrackVolume(track);
  return (
    <span aria-hidden="true" className="flex h-5 items-center gap-1">
      {[0.6, 1, 0.6].map((share, index) => (
        <span
          key={index}
          className="h-full w-1 origin-center rounded-full bg-current transition-transform duration-75"
          style={{ transform: `scaleY(${track ? Math.min(1, 0.2 + volume * 3 * share) : 0.2})` }}
        />
      ))}
    </span>
  );
}
