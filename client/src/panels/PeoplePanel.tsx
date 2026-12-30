import { useParticipants, useRoomContext } from '@livekit/components-react';
import { DotsThreeVertical, HandPalm, HandPeace, Microphone, MicrophoneSlash, PushPin, Star, UserMinus, VideoCameraSlash } from '../call/icons';
import { type Participant, Track } from 'livekit-client';
import type { Access, WaitingPerson } from '../../../shared/types';
import type { HostApi } from '../api';
import type { MeetingInfo } from '../call/useMeetingInfo';
import { usePerson } from '../call/usePerson';
import { Avatar } from '../ui/Avatar';
import { Button, IconButton } from '../ui/Button';
import { MenuItem, Popover } from '../ui/Popover';
import { ShareLink } from '../ui/ShareLink';
import { TalkingBars } from '../ui/TalkingBars';
import { run, showToast } from '../ui/toasts';
import { Panel } from './Panel';

type PeoplePanelProps = {
  code: string;
  info: MeetingInfo;
  host: HostApi;
  waiting: WaitingPerson[];
  onAnswer: (ids: string[], admit: boolean) => void;
  pinned?: string;
  onPin: (id: string | undefined) => void;
  onClose: () => void;
};

const WHO_CAN_JOIN: Record<Access, string> = {
  open: 'Anyone with this link can join.',
  ask: 'Anyone with this link can ask to join. You let them in here.',
  locked: 'The meeting is locked, so nobody new can join. You can change this in Host controls.',
};

export function PeoplePanel({ code, info, host, waiting, onAnswer, pinned, onPin, onClose }: PeoplePanelProps) {
  const room = useRoomContext();
  const people = useParticipants({ room });
  // Raised hands first, in the order they went up. Then everybody by name, me first.
  const hand = (p: Participant) => Number(p.attributes.hand) || Infinity;
  const sorted = people.toSorted(
    (a, b) => hand(a) - hand(b) || Number(b.isLocal) - Number(a.isLocal) || (a.name ?? '').localeCompare(b.name ?? ''),
  );
  // Infinity - Infinity is not a number, and "||" then moves on to the next rule.
  const handsUp = people.some((p) => p.attributes.hand);

  return (
    <Panel title="People" onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">
        {waiting.length > 0 && (
          <section aria-label="Waiting to join" className="mb-6">
            <div className="flex items-center justify-between">
              <h3 className="font-medium">Waiting to join</h3>
              {waiting.length > 1 && (
                <Button small look="text" onClick={() => onAnswer(waiting.map((p) => p.id), true)}>
                  Admit all
                </Button>
              )}
            </div>
            <ul>
              {waiting.map((person) => (
                <li key={person.id} className="flex items-center gap-3 py-2">
                  <Avatar name={person.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{person.name}</span>
                    {!person.signedIn && <span className="block text-sm text-muted">Guest, no account</span>}
                  </span>
                  <Button small look="text" className="px-3" aria-label={`Deny ${person.name}`} onClick={() => onAnswer([person.id], false)}>
                    Deny
                  </Button>
                  <Button small aria-label={`Admit ${person.name}`} onClick={() => onAnswer([person.id], true)}>
                    Admit
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {info.isHost && (
          <section aria-label="Add people" className="mb-6">
            <h3 className="font-medium">Add people</h3>
            <p className="mt-1 mb-3 text-sm text-muted">{WHO_CAN_JOIN[info.settings.access]}</p>
            <ShareLink code={code} />
          </section>
        )}

        {info.isHost && people.length > 1 && (
          <div className="mb-3 flex flex-wrap gap-2">
            <Button small look="quiet" onClick={() => run(host.mute('mic'))}>
              <MicrophoneSlash size={17} />
              Mute all
            </Button>
            {handsUp && (
              <Button small look="quiet" onClick={() => run(host.lowerHands())}>
                <HandPalm size={17} />
                Lower all hands
              </Button>
            )}
          </div>
        )}

        <h3 className="font-medium">In the call ({people.length})</h3>
        <ul>
          {sorted.map((person) => (
            <PersonRow key={person.identity} participant={person} info={info} host={host} pinned={pinned} onPin={onPin} />
          ))}
        </ul>
      </div>
    </Panel>
  );
}

type PersonRowProps = Pick<PeoplePanelProps, 'info' | 'host' | 'pinned' | 'onPin'> & { participant: Participant };

function PersonRow({ participant, info, host, pinned, onPin }: PersonRowProps) {
  const person = usePerson(participant);
  const { identity, isLocal } = participant;
  const isHost = info.hosts.includes(identity);
  const signsOff = info.signsOff.includes(identity);
  const canManage = info.isHost && !isLocal;
  const id = `${identity}:${Track.Source.Camera}`;

  async function remove() {
    const wasOpen = info.settings.access === 'open';
    await host.remove(identity);
    // Otherwise the removed person could walk straight back in.
    if (wasOpen) showToast('From now on, new people have to ask to join. You can change this in Host controls.', { seconds: 8 });
  }

  return (
    <li className="flex items-center gap-3 py-1.5">
      <Avatar name={person.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate">
          {person.name}
          {isLocal && ' (you)'}
        </p>
        {isHost && <p className="text-sm text-muted">Host</p>}
      </div>

      {person.hand > 0 &&
        (canManage ? (
          <IconButton label={`Lower ${person.name}'s hand`} className="text-accent" onClick={() => run(host.lowerHands(identity))}>
            <HandPalm size={20} weight="fill" />
          </IconButton>
        ) : (
          <HandPalm size={20} weight="fill" className="text-accent" aria-label="Hand raised" />
        ))}

      {canManage && person.micOn ? (
        <IconButton label={`Mute ${person.name}`} onClick={() => run(host.mute('mic', identity))}>
          {person.speaking ? <TalkingBars active /> : <Microphone size={20} />}
        </IconButton>
      ) : (
        <span className="flex size-10 items-center justify-center text-muted">
          {person.micOn ? <Microphone size={20} aria-label="Microphone on" /> : <MicrophoneSlash size={20} aria-label="Muted" />}
        </span>
      )}

      <Popover
        label={`Options for ${person.name}`}
        className="w-64"
        opener={(opener) => (
          <IconButton label={`Options for ${person.name}`} className="-mr-2 -ml-2" {...opener}>
            <DotsThreeVertical size={20} weight="bold" />
          </IconButton>
        )}
      >
        <MenuItem icon={<PushPin size={20} />} onClick={() => onPin(pinned === id ? undefined : id)}>
          {pinned === id ? 'Unpin' : 'Pin for me'}
        </MenuItem>
        {canManage && (
          <>
            {person.cameraOn && (
              <MenuItem icon={<VideoCameraSlash size={20} />} onClick={() => run(host.mute('camera', identity))}>
                Turn off camera
              </MenuItem>
            )}
            <MenuItem icon={<HandPeace size={20} />} onClick={() => run(host.setSigns(identity, signsOff))}>
              {signsOff ? 'Allow sign captions' : 'Turn off sign captions'}
            </MenuItem>
            <MenuItem icon={<Star size={20} />} onClick={() => run(host.setHost(identity, !isHost))}>
              {isHost ? 'Remove as host' : 'Make a host'}
            </MenuItem>
            <MenuItem icon={<UserMinus size={20} />} className="text-danger-text" onClick={() => run(remove())}>
              Remove from the call
            </MenuItem>
          </>
        )}
      </Popover>
    </li>
  );
}
