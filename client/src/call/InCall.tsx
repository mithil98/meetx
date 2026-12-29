import { RoomAudioRenderer, useConnectionState, useParticipants, useRoomContext } from '@livekit/components-react';
import { ConnectionState } from 'livekit-client';
import { useEffect, useMemo, useState } from 'react';
import { hostApi } from '../api';
import { ChatPanel } from '../panels/ChatPanel';
import { DetailsPanel } from '../panels/DetailsPanel';
import { HostPanel } from '../panels/HostPanel';
import { PeoplePanel } from '../panels/PeoplePanel';
import { SettingsDialog } from '../settings/SettingsDialog';
import { SignPanel } from '../sign/SignPanel';
import { useRecognition } from '../sign/useRecognition';
import { useSignCaptions } from '../sign/useSignCaptions';
import { saveMeeting } from '../storage';
import { run } from '../ui/toasts';
import { CaptionsView } from './CaptionsView';
import { ControlBar } from './ControlBar';
import { PictureInPicture, usePictureInPicture } from './PictureInPicture';
import { ReactionsView, useReactions } from './Reactions';
import { ShortcutsDialog } from './ShortcutsDialog';
import { type Layout, Stage } from './Stage';
import { useCaptions } from './useCaptions';
import { useChat } from './useChat';
import { useMeetingInfo } from './useMeetingInfo';
import { useMyMedia } from './useMyMedia';
import { usePerson } from './usePerson';
import { useRecording } from './useRecording';
import { useRoomNews } from './useRoomNews';
import { useShortcuts } from './useShortcuts';
import { useWaiting } from './useWaiting';

export type PanelName = 'people' | 'chat' | 'details' | 'host' | 'sign';

/** Everything on screen during a call. Each feature lives in its own hook or component. */
export function InCall({ code, session }: { code: string; session: string }) {
  const room = useRoomContext();
  const people = useParticipants({ room });
  const connection = useConnectionState(room);
  const info = useMeetingInfo();
  const host = useMemo(() => hostApi(code, session), [code, session]);

  const [panel, setPanel] = useState<PanelName>();
  const [dialog, setDialog] = useState<'settings' | 'shortcuts'>();
  const [layout, setLayout] = useState<Layout>('auto');
  const [pinned, setPinned] = useState<string>();
  const togglePanel = (name: PanelName) => setPanel((open) => (open === name ? undefined : name));

  const media = useMyMedia(info);
  const captions = useCaptions(media.micOn);
  const recognition = useRecognition();
  const signs = useSignCaptions(info, recognition);
  const recording = useRecording();
  const reactions = useReactions(info);
  const chat = useChat(info, panel === 'chat', () => setPanel('chat'));
  const { waiting, answer } = useWaiting(info.isHost, host, () => setPanel('people'));
  const pip = usePictureInPicture();
  const handUp = usePerson(room.localParticipant).hand > 0;
  useRoomNews(info.isHost, media.micPressedAt);
  useWakeLock();

  const toggleHand = () => void room.localParticipant.setAttributes({ hand: handUp ? '' : String(Date.now()) });

  useShortcuts({
    micOn: media.micOn,
    setMic: media.setMic,
    toggleCamera: () => media.setCamera(!media.cameraOn),
    toggleHand,
    toggleChat: () => togglePanel('chat'),
    togglePeople: () => togglePanel('people'),
    toggleCaptions: captions.toggle,
  });

  // The Home page shows the title in "Your meetings".
  useEffect(() => void saveMeeting({ code, title: info.title }), [code, info.title]);

  const closePanel = () => setPanel(undefined);
  const recorder = people.find((person) => person.attributes.recording);

  return (
    <div className="flex h-full flex-col">
      <title>{`${info.title || code} | MeetX`}</title>
      <RoomAudioRenderer room={room} />

      <div className="flex min-h-0 flex-1 gap-3 p-3 pb-0 short:p-2 short:pb-0">
        <main className="relative flex min-w-0 flex-1 flex-col gap-2">
          <h1 className="sr-only">{info.title || 'Meeting'}</h1>
          {connection !== ConnectionState.Connected && (
            <p role="alert" className="rounded-field bg-surface px-4 py-2 text-center">
              Connection problem. Reconnecting…
            </p>
          )}
          {recorder && (
            <p className="flex items-center justify-center gap-2 text-sm">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-danger" />
              {recorder.isLocal ? 'You are recording' : `${recorder.name || 'Someone'} is recording`}
            </p>
          )}
          <Stage
            code={code}
            layout={layout}
            pinned={pinned}
            onPin={setPinned}
            muteForAll={info.isHost ? (identity) => run(host.mute('mic', identity)) : undefined}
            stopSharing={() => media.setSharing(false)}
          />
          <ReactionsView shown={reactions.shown} />
          <CaptionsView spoken={captions.lines} spokenOn={captions.on} recognition={recognition} signs={signs} />
        </main>

        {panel === 'chat' && <ChatPanel chat={chat} info={info} onClose={closePanel} />}
        {panel === 'people' && (
          <PeoplePanel
            code={code}
            info={info}
            host={host}
            waiting={waiting}
            onAnswer={answer}
            pinned={pinned}
            onPin={setPinned}
            onClose={closePanel}
          />
        )}
        {panel === 'details' && <DetailsPanel code={code} info={info} host={host} onClose={closePanel} />}
        {panel === 'sign' && <SignPanel recognition={recognition} captions={signs} onClose={closePanel} />}
        {panel === 'host' && info.isHost && <HostPanel info={info} host={host} onClose={closePanel} />}
      </div>

      <ControlBar
        code={code}
        info={info}
        media={media}
        captions={captions}
        signs={signs}
        recognising={recognition.on}
        recording={recording}
        handUp={handUp}
        onHand={toggleHand}
        onReact={reactions.send}
        panel={panel}
        onPanel={togglePanel}
        unread={chat.unread}
        peopleCount={people.length}
        waitingCount={waiting.length}
        layout={layout}
        onLayout={setLayout}
        onPip={pip.supported ? pip.open : undefined}
        onDialog={setDialog}
        onLeave={() => void room.disconnect()}
        onEnd={() => run(host.end())}
      />

      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog(undefined)} />}
      {dialog === 'shortcuts' && <ShortcutsDialog onClose={() => setDialog(undefined)} />}
      {pip.window && <PictureInPicture target={pip.window} media={media} onLeave={() => void room.disconnect()} />}
    </div>
  );
}

/** Keeps the screen of a phone or laptop from going dark during the call. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    const ask = async () => {
      if (document.visibilityState === 'visible') lock = await navigator.wakeLock?.request('screen').catch(() => undefined);
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, []);
}
