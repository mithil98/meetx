import { Gear, Microphone, MicrophoneSlash, VideoCamera, VideoCameraSlash } from '../call/icons';
import type { LocalTrack } from 'livekit-client';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { Joined, MeetingSummary, Waiting } from '../../../shared/types';
import { signOut, useMe } from '../account';
import * as api from '../api';
import { go } from '../route';
import { SettingsDialog } from '../settings/SettingsDialog';
import { getSession, savedMeetings, setPrefs, usePrefs } from '../storage';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { TextField } from '../ui/Fields';
import { useHeadingFocus } from '../ui/focus';
import { Logo } from '../ui/Logo';
import { run } from '../ui/toasts';
import { MicLevel } from './MicLevel';
import { usePreview } from './usePreview';

const ASK_EVERY = 2000;
type State = { name: 'ready' | 'joining' | 'denied' } | { name: 'waiting'; hostHere: boolean };

type LobbyProps = { meeting: MeetingSummary; onJoined: (joined: Joined, tracks: LocalTrack[]) => void };

/** Check camera, microphone and name before joining. Also the waiting room. */
export function Lobby({ meeting, onJoined }: LobbyProps) {
  useHeadingFocus();
  const prefs = usePrefs();
  const me = useMe();
  const myName = me?.name ?? prefs.name;
  const preview = usePreview();
  const [state, setState] = useState<State>({ name: 'ready' });
  const [error, setError] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const closed = useRef(false);
  const requestId = useRef<string>(undefined);

  // Tell the server when this person stops waiting, so the host does not see somebody who has left.
  useEffect(() => {
    const leave = () => requestId.current && api.stopWaiting(meeting.code, requestId.current);
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      closed.current = true;
      leave();
    };
  }, [meeting.code]);

  const hostKey = savedMeetings().find((m) => m.code === meeting.code)?.hostKey;
  const session = getSession(meeting.code);
  // Somebody who just signed out in this lobby is no longer the host.
  const isHost = (me !== null && meeting.host) || hostKey !== undefined;
  const mustAsk = meeting.access === 'ask' && !isHost && !session;

  // The newest tracks, for when the host answers later.
  const handOver = useRef(preview.handOver);
  useEffect(() => void (handOver.current = preview.handOver));

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = myName.trim();
    if (!name) {
      setError('Enter your name so others know who you are.');
      return event.currentTarget.querySelector('input')?.focus();
    }
    setError('');
    setState({ name: 'joining' });
    try {
      const ask = () => api.join(meeting.code, { name, hostKey, session });
      let answer = await ask();
      while (answer.status === 'waiting') {
        const waiting: Waiting = answer;
        if (closed.current) return api.stopWaiting(meeting.code, waiting.requestId);
        requestId.current = waiting.requestId;
        setState({ name: 'waiting', hostHere: waiting.hostHere });
        await new Promise((done) => setTimeout(done, ASK_EVERY));
        if (closed.current) return;
        const news = await api.checkRequest(meeting.code, waiting.requestId).catch((problem) => {
          // After a connection or server problem, keep waiting and try again.
          if (problem instanceof api.ApiError && problem.status < 500) throw problem;
          return waiting;
        });
        answer = news.status === 'expired' ? await ask() : news;
      }
      requestId.current = undefined;
      if (closed.current) return;
      if (answer.status === 'denied') setState({ name: 'denied' });
      else onJoined(answer, handOver.current());
    } catch (problem) {
      requestId.current = undefined;
      setState({ name: 'ready' });
      setError((problem as Error).message);
    }
  }

  const busy = state.name === 'joining' || state.name === 'waiting';

  return (
    <div className="flex min-h-dvh flex-col px-5 py-5 md:px-10">
      <title>{`${meeting.title || 'Join meeting'} | MeetX`}</title>
      <header className="flex items-center justify-between">
        <Logo />
        {!me && (
          <Button small look="text" onClick={() => go(`/signin?code=${meeting.code}`)}>
            Sign in
          </Button>
        )}
      </header>

      <main className="m-auto grid w-full max-w-[1160px] grid-cols-1 items-center gap-8 py-6 short:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] short:py-2 lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)] lg:gap-14">
        <section aria-label="Your camera and microphone">
          <div className="relative aspect-4/3 overflow-hidden rounded-tile bg-page text-text scheme-dark sm:aspect-video">
            {preview.video ? (
              <VideoPreview track={preview.video} mirror={prefs.mirror} />
            ) : (
              <div className="flex size-full flex-col items-center justify-center gap-4 p-6 pb-20 text-center">
                <Avatar name={myName} picture={me?.picture} className="size-20 text-3xl sm:size-28 sm:text-4xl" />
                <p className="text-muted">
                  {preview.problems.camera ?? (prefs.cameraOn ? 'Starting your camera…' : 'Camera is off')}
                </p>
              </div>
            )}

            <div className="absolute inset-x-0 bottom-4 flex items-center justify-center gap-3">
              <DeviceToggle
                label={prefs.micOn ? 'Turn off microphone' : 'Turn on microphone'}
                on={prefs.micOn && !preview.problems.mic}
                onClick={() => setPrefs({ micOn: !prefs.micOn })}
              >
                {prefs.micOn && !preview.problems.mic ? <Microphone size={22} /> : <MicrophoneSlash size={22} />}
              </DeviceToggle>
              <DeviceToggle
                label={prefs.cameraOn ? 'Turn off camera' : 'Turn on camera'}
                on={prefs.cameraOn && !preview.problems.camera}
                onClick={() => setPrefs({ cameraOn: !prefs.cameraOn })}
              >
                {prefs.cameraOn && !preview.problems.camera ? (
                  <VideoCamera size={22} />
                ) : (
                  <VideoCameraSlash size={22} />
                )}
              </DeviceToggle>
              <DeviceToggle label="Audio and video settings" on onClick={() => setSettingsOpen(true)}>
                <Gear size={22} />
              </DeviceToggle>
            </div>
          </div>
          <div className="mt-3 flex min-h-6 items-center gap-3 text-sm text-muted">
            {preview.problems.mic ? (
              <p role="alert" className="text-danger-text">
                {preview.problems.mic}
              </p>
            ) : (
              <>
                <MicLevel track={preview.audio} />
                <p>{prefs.micOn ? 'Say something. The bars move when your microphone works.' : 'Microphone is off'}</p>
              </>
            )}
          </div>
        </section>

        <section>
          <h1 className="text-3xl font-semibold tracking-tight text-balance">{meeting.title || 'Ready to join?'}</h1>
          <p className="mt-2 text-muted">{peopleText(meeting.people)}</p>

          {state.name === 'waiting' ? (
            <div role="status" className="mt-8">
              <p className="text-lg font-medium">
                {state.hostHere ? 'Waiting for the host to let you in' : 'Waiting for the host to arrive'}
              </p>
              <p className="mt-1 text-muted">Keep this page open. You will join by yourself when they accept.</p>
              <Button look="quiet" className="mt-6" onClick={() => location.reload()}>
                Stop waiting
              </Button>
            </div>
          ) : (
            <form onSubmit={join} noValidate className="mt-8 flex flex-col gap-5">
              {state.name === 'denied' && (
                <p role="alert" className="text-danger-text">
                  The host did not let you in. You can ask again.
                </p>
              )}
              {me ? (
                <div className="flex items-center gap-3">
                  <Avatar name={me.name} picture={me.picture} className="size-11" />
                  <p className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{me.name}</span>
                    <span className="block truncate text-sm text-muted">{me.email}</span>
                  </p>
                  <Button small look="text" onClick={() => run(signOut())}>
                    Not you?
                  </Button>
                </div>
              ) : (
                <TextField
                  label="Your name"
                  name="name"
                  autoComplete="name"
                  maxLength={60}
                  value={prefs.name}
                  error={error}
                  onChange={(event) => {
                    setPrefs({ name: event.target.value });
                    setError('');
                  }}
                />
              )}
              {me && error && (
                <p role="alert" className="text-sm text-danger-text">
                  {error}
                </p>
              )}
              <Button type="submit" disabled={busy}>
                {busy ? 'Joining…' : mustAsk ? 'Ask to join' : 'Join now'}
              </Button>
            </form>
          )}
        </section>
      </main>
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

function peopleText(people: number) {
  if (people === 0) return 'No one else is here yet.';
  return people === 1 ? '1 person is in the meeting.' : `${people} people are in the meeting.`;
}

function VideoPreview({ track, mirror }: { track: LocalTrack; mirror: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current!;
    track.attach(element);
    return () => void track.detach(element);
  }, [track]);
  return (
    <video
      ref={video}
      aria-label="Your camera"
      muted
      playsInline
      className={cx('size-full object-cover', mirror && '-scale-x-100')}
    />
  );
}

type DeviceToggleProps = { label: string; on: boolean; onClick: () => void; children: React.ReactNode };

function DeviceToggle({ label, on, onClick, children }: DeviceToggleProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx(
        'inline-flex size-13 items-center justify-center rounded-full transition-colors',
        on ? 'bg-scrim text-white inset-ring inset-ring-white/45 hover:bg-control' : 'bg-danger text-on-danger',
      )}
    >
      {children}
    </button>
  );
}
