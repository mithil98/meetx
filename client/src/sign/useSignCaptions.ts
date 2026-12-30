// Sign language captions that people share in the call. Only the numbers of the signs travel, never a picture.
import { useParticipants, useRoomContext } from '@livekit/components-react';
import { useEffect, useState } from 'react';
import type { SetStatus } from '../api';
import { maySign, sendMessage, useRoomMessages } from '../call/messages';
import type { MeetingInfo } from '../call/useMeetingInfo';
import { showToast } from '../ui/toasts';
import { toText } from './sentence';
import type { Recognition } from './useRecognition';

/** One sentence of one person. */
export type SignLine = { id: string; from: string; name: string; text: string; done: boolean; at: number };

const KEEP_LINES = 100;
const HIDE_AFTER = 10_000;
const RETRY_AFTER = 1000;

export function useSignCaptions(info: MeetingInfo, recognition: Recognition, setStatus: SetStatus) {
  const room = useRoomContext();
  const me = room.localParticipant;
  const people = useParticipants({ room });
  const [sharing, setSharing] = useState(false);
  const [lines, setLines] = useState<SignLine[]>([]);
  const { on, clear, sentence } = recognition;
  const { number, signs, done } = sentence;
  const allowed = maySign(info, me.identity);

  /** The whole sentence arrives every time. So it replaces the old one, and a word never appears twice. */
  function put(from: string, name: string, message: { sentence: number; signs: number[]; done: boolean }) {
    const id = `${from}:${message.sentence}`;
    const line = { id, from, name, text: toText(message.signs, message.done), done: message.done, at: Date.now() };
    setLines((old) => {
      const place = old.findIndex((other) => other.id === id);
      if (!line.text) return old.filter((other) => other.id !== id);
      return place < 0 ? [...old, line].slice(-KEEP_LINES) : old.with(place, line);
    });
  }

  // LiveKit says who sent it, so nobody can use the name of another person.
  useRoomMessages('sign', (message, from) => {
    if (maySign(info, from.identity)) put(from.identity, from.name || 'Guest', message);
  });

  function share(next: boolean) {
    if (next) clear(); // Words from before stay private.
    setSharing(next);
    void setStatus({ signs: next }).catch(() => {});
  }

  /** Also removes the current sentence for everybody. */
  function clearText() {
    if (sharing && signs.length) {
      const nothing = { sentence: number, signs: [], done: true };
      void sendMessage(room, 'sign', nothing).catch(() => {});
      put(me.identity, 'You', nothing);
    }
    clear();
  }

  useEffect(() => {
    if (!sharing || !signs.length) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const message = { sentence: number, signs, done };
    const send = () =>
      sendMessage(room, 'sign', message).catch(() => {
        if (!stopped) timer = setTimeout(send, RETRY_AFTER);
      });
    void send();
    put(me.identity, 'You', message);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [room, me, sharing, number, signs, done]);

  // Sharing never starts again by itself.
  useEffect(() => {
    if (!sharing || (on && allowed)) return;
    share(false);
    if (!allowed) showToast('A host turned off your sign language captions.', { id: 'signs', seconds: 8 });
  }, [sharing, on, allowed]);

  // Draw again when a line gets old.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!lines.length) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [lines.length]);

  const visible = lines.filter((line) => maySign(info, line.from));
  /** The newest sentence of each other person, for the strip under the videos. */
  const recent = visible.filter(
    (line) => line.from !== me.identity && now - line.at < HIDE_AFTER && line === visible.findLast((other) => other.from === line.from),
  );
  const someoneShares = people.some((person) => !person.isLocal && person.attributes.signs && maySign(info, person.identity));

  return { sharing, share, allowed, clearText, lines: visible, recent, someoneShares };
}
export type SignCaptions = ReturnType<typeof useSignCaptions>;
