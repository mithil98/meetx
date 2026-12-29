import { useRoomContext } from '@livekit/components-react';
import { useState } from 'react';
import { showToast } from '../ui/toasts';
import { sendMessage, useRoomMessages } from './messages';
import type { MeetingInfo } from './useMeetingInfo';

type Shown = { id: string; emoji: string; name: string; left: number };
const SHOW_FOR = 3200;

export function useReactions(info: MeetingInfo) {
  const room = useRoomContext();
  const [shown, setShown] = useState<Shown[]>([]);

  function show(emoji: string, name: string) {
    const id = crypto.randomUUID();
    setShown((old) => [...old, { id, emoji, name, left: 4 + Math.random() * 26 }].slice(-30));
    setTimeout(() => setShown((old) => old.filter((reaction) => reaction.id !== id)), SHOW_FOR);
  }

  useRoomMessages('reaction', ({ emoji }, from) => {
    if (info.settings.allowReactions || info.hosts.includes(from.identity)) show(emoji, from.name || 'Guest');
  });

  function send(emoji: string) {
    show(emoji, 'You');
    sendMessage(room, 'reaction', { emoji }).catch(() => showToast('Your reaction was not sent.'));
  }
  return { shown, send };
}

export function ReactionsView({ shown }: { shown: Shown[] }) {
  return (
    <div aria-live="polite" aria-label="Reactions" role="log" className="pointer-events-none absolute inset-0 overflow-hidden">
      {shown.map(({ id, emoji, name, left }) => (
        <p key={id} style={{ left: `${left}%` }} className="absolute bottom-6 flex animate-float-up flex-col items-center gap-1">
          <span className="text-5xl">{emoji}</span>
          <span className="rounded-full bg-scrim px-2 text-sm text-white">{name}</span>
        </p>
      ))}
    </div>
  );
}
