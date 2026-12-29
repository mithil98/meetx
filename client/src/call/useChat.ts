import { useRoomContext } from '@livekit/components-react';
import { useEffect, useState } from 'react';
import { showToast } from '../ui/toasts';
import { sendMessage, useRoomMessages } from './messages';
import type { MeetingInfo } from './useMeetingInfo';

export type ChatLine = { id: string; from: string; name: string; text: string; at: number; mine: boolean };

/** Chat lives as long as the call. Nobody stores it. */
export function useChat(info: MeetingInfo, isOpen: boolean, open: () => void) {
  const room = useRoomContext();
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (isOpen) setUnread(0);
  }, [isOpen]);

  const add = (line: Omit<ChatLine, 'id' | 'at'>) =>
    setLines((old) => [...old, { ...line, id: crypto.randomUUID(), at: Date.now() }]);

  useRoomMessages('chat', ({ text }, from) => {
    if (!info.settings.allowChat && !info.hosts.includes(from.identity)) return;
    const name = from.name || 'Guest';
    add({ from: from.identity, name, text, mine: false });
    if (isOpen) return;
    setUnread((count) => count + 1);
    const short = text.length > 90 ? `${text.slice(0, 90)}…` : text;
    showToast(`${name}: ${short}`, { id: 'chat', actions: [{ label: 'Open chat', run: open }] });
  });

  async function send(text: string): Promise<boolean> {
    try {
      await sendMessage(room, 'chat', { text });
    } catch {
      showToast('Your message was not sent. Try again.', { id: 'chat-problem' });
      return false;
    }
    add({ from: room.localParticipant.identity, name: 'You', text, mine: true });
    return true;
  }

  return { lines, unread, send };
}
export type Chat = ReturnType<typeof useChat>;
