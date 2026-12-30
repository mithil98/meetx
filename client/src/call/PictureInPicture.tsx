import { useRoomContext, useTracks } from '@livekit/components-react';
import { Microphone, MicrophoneSlash, PhoneDisconnect, VideoCamera, VideoCameraSlash } from './icons';
import { Track } from 'livekit-client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../ui/cx';
import { showToast } from '../ui/toasts';
import { Tile } from './Tile';
import type { MyMedia } from './useMyMedia';

type PipApi = { requestWindow: (size: { width: number; height: number }) => Promise<Window> };
const pipApi = (window as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture;

/** A small window that stays on top of other programs. */
export function usePictureInPicture() {
  const [pipWindow, setPipWindow] = useState<Window>();

  async function open() {
    try {
      const opened = await pipApi!.requestWindow({ width: 380, height: 300 });
      // The new window starts empty, so give it the same styles.
      for (const style of document.querySelectorAll('style, link[rel="stylesheet"]')) {
        opened.document.head.append(style.cloneNode(true));
      }
      // A new small window closes the old one. The old one must not clear the new one then.
      opened.addEventListener('pagehide', () => setPipWindow((now) => (now === opened ? undefined : now)));
      setPipWindow(opened);
    } catch {
      showToast('The small window did not open.');
    }
  }
  useEffect(() => () => pipWindow?.close(), [pipWindow]);
  return { supported: pipApi !== undefined, window: pipWindow, open };
}

export function PictureInPicture({ target, media, onLeave }: { target: Window; media: MyMedia; onLeave: () => void }) {
  const room = useRoomContext();
  const tracks = useTracks(
    [
      { source: Track.Source.ScreenShare, withPlaceholder: false },
      { source: Track.Source.Camera, withPlaceholder: true },
    ],
    { onlySubscribed: false, room },
  );
  const item =
    tracks.find((t) => t.source === Track.Source.ScreenShare && !t.participant.isLocal) ??
    tracks.find((t) => t.participant.isSpeaking && !t.participant.isLocal) ??
    tracks.find((t) => !t.participant.isLocal) ??
    tracks[0];
  const button = 'flex size-11 items-center justify-center rounded-full';

  return createPortal(
    <div className="flex h-dvh flex-col gap-2 bg-page p-2 text-text scheme-dark">
      {item && <Tile item={item} className="min-h-0 flex-1" />}
      <div className="flex justify-center gap-2">
        <button
          type="button"
          aria-label={media.micOn ? 'Turn off microphone' : 'Turn on microphone'}
          onClick={() => media.setMic(!media.micOn)}
          className={cx(button, media.micOn ? 'bg-control' : 'bg-danger text-on-danger')}
        >
          {media.micOn ? <Microphone size={20} /> : <MicrophoneSlash size={20} />}
        </button>
        <button
          type="button"
          aria-label={media.cameraOn ? 'Turn off camera' : 'Turn on camera'}
          onClick={() => media.setCamera(!media.cameraOn)}
          className={cx(button, media.cameraOn ? 'bg-control' : 'bg-danger text-on-danger')}
        >
          {media.cameraOn ? <VideoCamera size={20} /> : <VideoCameraSlash size={20} />}
        </button>
        <button type="button" aria-label="Leave meeting" onClick={onLeave} className={cx(button, 'bg-danger text-on-danger')}>
          <PhoneDisconnect size={20} weight="fill" />
        </button>
      </div>
    </div>,
    target.document.body,
  );
}
