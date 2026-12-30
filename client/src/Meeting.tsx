import type { LocalTrack } from 'livekit-client';
import { useEffect, useState } from 'react';
import type { Joined, MeetingSummary } from '../../shared/types';
import { isSignedIn, useMe } from './account';
import * as api from './api';
import { CallScreen } from './call/CallScreen';
import { Lobby } from './lobby/Lobby';
import { go } from './route';
import { saveMeeting, setSession } from './storage';
import { Button } from './ui/Button';
import { Logo } from './ui/Logo';
import { useHeadingFocus } from './ui/focus';

export type LeaveReason = 'left' | 'removed' | 'ended' | 'other-tab' | 'lost';

type Phase =
  | { name: 'loading' }
  | { name: 'problem'; text: string }
  | { name: 'lobby'; meeting: MeetingSummary }
  | { name: 'call'; joined: Joined; tracks: LocalTrack[] }
  | { name: 'after'; reason: LeaveReason };

/** One meeting link: lobby, then the call, then the goodbye page. */
export function Meeting({ code }: { code: string }) {
  const [phase, setPhase] = useState<Phase>({ name: 'loading' });

  async function openLobby() {
    setPhase({ name: 'loading' });
    try {
      setPhase({ name: 'lobby', meeting: await api.getMeeting(code) });
    } catch (problem) {
      setPhase({ name: 'problem', text: (problem as Error).message });
    }
  }
  useEffect(() => void openLobby(), []);

  // Another account may be the host of this meeting, or not any more. A running call does not change.
  const email = useMe()?.email;
  useEffect(() => {
    if (phase.name !== 'lobby') return;
    const show = (meeting: MeetingSummary) =>
      setPhase((now) => (now.name === 'lobby' ? { name: 'lobby', meeting } : now));
    api.getMeeting(code).then(show, () => {});
  }, [email]);

  switch (phase.name) {
    case 'loading':
      return <p role="status" className="p-10 text-muted">Opening the meeting…</p>;
    case 'problem':
      return <Message title="This meeting did not open" text={phase.text} again="Try again" onAgain={openLobby} />;
    case 'lobby':
      return (
        <Lobby
          meeting={phase.meeting}
          onJoined={(joined, tracks) => {
            setSession(code, joined.session);
            // For people with an account, the server keeps the list.
            if (!isSignedIn()) saveMeeting({ code, title: phase.meeting.title });
            setPhase({ name: 'call', joined, tracks });
          }}
        />
      );
    case 'call':
      return (
        <CallScreen
          code={code}
          joined={phase.joined}
          tracks={phase.tracks}
          onLeft={(reason) => setPhase({ name: 'after', reason })}
        />
      );
    case 'after':
      return <Message {...AFTER[phase.reason]} onAgain={openLobby} />;
  }
}

const AFTER: Record<LeaveReason, { title: string; text: string; again: string }> = {
  left: { title: 'You left the meeting', text: 'The meeting may still be running.', again: 'Rejoin' },
  removed: { title: 'You were removed', text: 'A host removed you from this meeting.', again: 'Ask to rejoin' },
  ended: { title: 'The meeting has ended', text: 'The host ended it for everyone.', again: 'Open again' },
  'other-tab': { title: 'Open in another tab', text: 'You joined this meeting from another tab.', again: 'Use this tab' },
  lost: { title: 'The connection was lost', text: 'Check your internet connection, then join again.', again: 'Rejoin' },
};

type MessageProps = { title: string; text: string; again: string; onAgain: () => void };

function Message({ title, text, again, onAgain }: MessageProps) {
  useHeadingFocus();
  return (
    <div className="flex min-h-dvh flex-col px-5 py-5 md:px-10">
      <title>{`${title} | MeetX`}</title>
      <header>
        <Logo />
      </header>
      <main className="m-auto max-w-lg pb-24 text-center">
        <h1 className="text-4xl font-semibold tracking-tight text-balance">{title}</h1>
        <p className="mt-3 text-lg text-muted">{text}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button look="quiet" onClick={onAgain}>
            {again}
          </Button>
          <Button onClick={() => go('/')}>Go to home</Button>
        </div>
      </main>
    </div>
  );
}
