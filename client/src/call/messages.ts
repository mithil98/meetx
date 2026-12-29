// Small messages between browsers: chat, reactions, captions and signs.
// Data from other people is checked before use, because anybody could send anything.
import { useRoomContext } from '@livekit/components-react';
import { type RemoteParticipant, type Room, RoomEvent } from 'livekit-client';
import { useEffect, useRef } from 'react';
import type { RoomInfo } from '../../../shared/types';
import { SIGNS } from '../sign/classify';
import { MAX_SIGNS } from '../sign/sentence';

export const REACTIONS = ['💖', '👍', '🎉', '👏', '😂', '😮', '😢', '🤔', '👎'];
export const MAX_CHAT = 2000;
const MAX_CAPTION = 600;

type Fields = Record<string, unknown>;

export const readers = {
  chat: ({ text }: Fields) =>
    typeof text === 'string' && text.trim() && text.length <= MAX_CHAT ? { text } : undefined,
  reaction: ({ emoji }: Fields) =>
    typeof emoji === 'string' && REACTIONS.includes(emoji) ? { emoji } : undefined,
  caption: ({ text, done }: Fields) =>
    typeof text === 'string' && text.length <= MAX_CAPTION ? { text, done: done === true } : undefined,
  /** One sentence as numbers of known signs, so nobody can send other text as a translation. No signs removes the sentence. */
  sign: ({ sentence, signs, done }: Fields) =>
    Number.isSafeInteger(sentence) &&
    Array.isArray(signs) &&
    signs.length <= MAX_SIGNS &&
    signs.every((sign) => Number.isInteger(sign) && sign >= 0 && sign < SIGNS)
      ? { sentence: sentence as number, signs: signs as number[], done: done === true }
      : undefined,
};
export type Topic = keyof typeof readers;
export type MessageOf<T extends Topic> = NonNullable<ReturnType<(typeof readers)[T]>>;

export function readMessage<T extends Topic>(topic: T, bytes: Uint8Array): MessageOf<T> | undefined {
  try {
    const data: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof data !== 'object' || data === null) return undefined;
    return readers[topic](data as Fields) as MessageOf<T> | undefined;
  } catch {
    return undefined;
  }
}

export function sendMessage<T extends Topic>(room: Room, topic: T, message: MessageOf<T>, reliable = true) {
  return room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(message)), { topic, reliable });
}

/** Everybody's app checks this with the settings from our server, so a changed app cannot get around the host. */
export const maySign = ({ settings, hosts, signsOff }: RoomInfo, identity: string) =>
  settings.showSigns && !signsOff.includes(identity) && (settings.allowSigns || hosts.includes(identity));

export function useRoomMessages<T extends Topic>(topic: T, onMessage: (message: MessageOf<T>, from: RemoteParticipant) => void) {
  const room = useRoomContext();
  const newest = useRef(onMessage);
  useEffect(() => void (newest.current = onMessage));

  useEffect(() => {
    const receive = (bytes: Uint8Array, from?: RemoteParticipant, _kind?: unknown, itsTopic?: string) => {
      if (itsTopic !== topic || !from) return;
      const message = readMessage(topic, bytes);
      if (message) newest.current(message, from);
    };
    room.on(RoomEvent.DataReceived, receive);
    return () => void room.off(RoomEvent.DataReceived, receive);
  }, [room, topic]);
}
