import { useRoomContext, useRoomInfo } from '@livekit/components-react';
import type { RoomInfo } from '../../../shared/types';

const EMPTY: RoomInfo = {
  title: '',
  hosts: [],
  signsOff: [],
  settings: {
    access: 'ask',
    allowMic: true,
    allowCamera: true,
    allowScreen: true,
    allowChat: true,
    allowReactions: true,
    allowSigns: true,
    showSigns: true,
  },
};

/** The title, settings and hosts, as set by our server. */
export function useMeetingInfo() {
  const room = useRoomContext();
  const { metadata } = useRoomInfo({ room });
  const info: RoomInfo = metadata ? JSON.parse(metadata) : EMPTY;
  const isHost = info.hosts.includes(room.localParticipant.identity);
  /** Hosts may do everything. */
  const can = {
    mic: isHost || info.settings.allowMic,
    camera: isHost || info.settings.allowCamera,
    screen: isHost || info.settings.allowScreen,
    chat: isHost || info.settings.allowChat,
    react: isHost || info.settings.allowReactions,
  };
  /** Our server fills in the information before anybody joins. It is missing only while we connect. */
  return { ...info, isHost, can, known: Boolean(metadata) };
}
export type MeetingInfo = ReturnType<typeof useMeetingInfo>;
