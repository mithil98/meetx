import {
  CaretUp,
  ChatCircleText,
  ClosedCaptioning,
  CornersOut,
  DotsThreeVertical,
  FileText,
  Gear,
  HandPalm,
  HandPeace,
  Info,
  Keyboard,
  Microphone,
  MicrophoneSlash,
  MonitorArrowUp,
  PhoneDisconnect,
  PictureInPicture,
  Record,
  Rows,
  ShieldCheck,
  Smiley,
  SquaresFour,
  Square,
  Stop,
  UsersThree,
  VideoCamera,
  VideoCameraSlash,
} from './icons';
import { type ComponentProps, type ReactNode, useEffect, useState } from 'react';
import { useDevices } from '../media/devices';
import { setPrefs, usePrefs } from '../storage';
import { cx } from '../ui/cx';
import { MenuItem, Popover } from '../ui/Popover';
import { saveFile } from '../ui/saveFile';
import type { SignCaptions } from '../sign/useSignCaptions';
import { REACTIONS } from './messages';
import type { PanelName } from './InCall';
import type { Layout } from './Stage';
import type { useCaptions } from './useCaptions';
import type { MeetingInfo } from './useMeetingInfo';
import type { MyMedia } from './useMyMedia';
import type { Recording } from './useRecording';

type ControlBarProps = {
  code: string;
  info: MeetingInfo;
  media: MyMedia;
  captions: ReturnType<typeof useCaptions>;
  signs: SignCaptions;
  recognising: boolean;
  recording: Recording;
  handUp: boolean;
  onHand: () => void;
  onReact: (emoji: string) => void;
  panel?: PanelName;
  onPanel: (name: PanelName) => void;
  unread: number;
  peopleCount: number;
  waitingCount: number;
  layout: Layout;
  onLayout: (layout: Layout) => void;
  onPip?: () => void;
  onDialog: (name: 'settings' | 'shortcuts') => void;
  onLeave: () => void;
  onEnd: () => void;
};

export function ControlBar(props: ControlBarProps) {
  const { code, info, media, captions, recognising, handUp, onHand, onReact, panel, onPanel, unread, peopleCount, waitingCount } = props;
  return (
    <footer className="flex shrink-0 items-center gap-4 px-3 py-3 lg:grid lg:grid-cols-[1fr_auto_1fr] short:py-1.5">
      <p className="hidden min-w-0 items-center gap-3 truncate pl-2 lg:flex">
        <Clock />
        <span className="truncate text-muted">{info.title || code}</span>
      </p>

      <div role="group" aria-label="Call controls" className="mx-auto flex items-center gap-2 sm:gap-2.5">
        <DeviceButton
          name="microphone"
          kind="audioinput"
          on={media.micOn}
          onClick={() => media.setMic(!media.micOn)}
          icon={media.micOn ? <Microphone size={22} /> : <MicrophoneSlash size={22} />}
        />
        <DeviceButton
          name="camera"
          kind="videoinput"
          on={media.cameraOn}
          onClick={() => media.setCamera(!media.cameraOn)}
          icon={media.cameraOn ? <VideoCamera size={22} /> : <VideoCameraSlash size={22} />}
        />
        <RoundButton
          className="max-md:hidden"
          label={media.sharing ? 'Stop sharing your screen' : 'Share your screen'}
          active={media.sharing}
          onClick={() => media.setSharing(!media.sharing)}
        >
          <MonitorArrowUp size={22} />
        </RoundButton>
        <Popover
          label="Reactions"
          className="max-w-[92vw] flex-wrap justify-center rounded-full open:flex"
          opener={(opener) => (
            <RoundButton label="Send a reaction" className="max-sm:hidden" disabled={!info.can.react} {...opener}>
              <Smiley size={22} />
            </RoundButton>
          )}
        >
          {REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={`React with ${emoji}`}
              onClick={() => onReact(emoji)}
              className="size-11 rounded-full text-2xl transition-transform hover:scale-120 hover:bg-control"
            >
              {emoji}
            </button>
          ))}
        </Popover>
        <RoundButton
          className="max-md:hidden"
          label={captions.on ? 'Turn off captions' : 'Turn on captions'}
          active={captions.on}
          onClick={captions.toggle}
        >
          <ClosedCaptioning size={22} />
        </RoundButton>
        <RoundButton
          className="max-lg:hidden"
          label="Sign Language Translation"
          aria-expanded={panel === 'sign'}
          active={recognising}
          onClick={() => onPanel('sign')}
        >
          <HandPeace size={22} />
        </RoundButton>
        <RoundButton label={handUp ? 'Lower your hand' : 'Raise your hand'} active={handUp} onClick={onHand}>
          <HandPalm size={22} weight={handUp ? 'fill' : 'regular'} />
        </RoundButton>
        <MoreMenu {...props} />
        <LeaveButton isHost={info.isHost} onLeave={props.onLeave} onEnd={props.onEnd} />
      </div>

      <div role="group" aria-label="Panels" className="hidden justify-end gap-1 md:flex">
        <PanelButton label="Meeting details" open={panel === 'details'} onClick={() => onPanel('details')}>
          <Info size={22} />
        </PanelButton>
        <PanelButton
          label={waitingCount ? `People, ${waitingCount} waiting` : 'People'}
          open={panel === 'people'}
          badge={peopleCount}
          alert={waitingCount > 0}
          onClick={() => onPanel('people')}
        >
          <UsersThree size={22} />
        </PanelButton>
        <PanelButton
          label={unread ? `Chat, ${unread} new` : 'Chat'}
          open={panel === 'chat'}
          badge={unread}
          alert={unread > 0}
          onClick={() => onPanel('chat')}
        >
          <ChatCircleText size={22} />
        </PanelButton>
        {info.isHost && (
          <PanelButton label="Host controls" open={panel === 'host'} onClick={() => onPanel('host')}>
            <ShieldCheck size={22} />
          </PanelButton>
        )}
      </div>
    </footer>
  );
}

type RoundButtonProps = ComponentProps<'button'> & { label: string; active?: boolean };

function RoundButton({ label, active, className, ...rest }: RoundButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'relative flex size-12 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-40 max-[380px]:size-11',
        active ? 'bg-accent text-on-accent hover:bg-accent/88' : 'bg-control hover:bg-control/70',
        className,
      )}
      {...rest}
    />
  );
}

type DeviceButtonProps = { name: 'microphone' | 'camera'; kind: MediaDeviceKind; on: boolean; onClick: () => void; icon: ReactNode };

/** The main button switches the device. The small arrow chooses another one. */
function DeviceButton({ name, kind, on, onClick, icon }: DeviceButtonProps) {
  const prefs = usePrefs();
  const devices = useDevices(kind, on);
  const chosen = kind === 'audioinput' ? prefs.micId : prefs.cameraId;
  const choose = (id: string) => setPrefs(kind === 'audioinput' ? { micId: id } : { cameraId: id });
  const label = `Turn ${on ? 'off' : 'on'} ${name}`;
  return (
    <div className={cx('flex rounded-full', on ? 'bg-control' : 'bg-danger text-on-danger')}>
      <Popover
        label={`Choose ${name}`}
        className="w-80"
        opener={(opener) => (
          <button
            type="button"
            aria-label={`Choose ${name}`}
            title={`Choose ${name}`}
            className="hidden h-12 w-8 items-center justify-center rounded-l-full pl-1.5 hover:bg-white/10 md:flex"
            {...opener}
          >
            <CaretUp size={14} weight="bold" />
          </button>
        )}
      >
        <MenuItem checked={!chosen} onClick={() => choose('')}>
          System default
        </MenuItem>
        {devices.map((device, index) => (
          <MenuItem key={device.deviceId} checked={chosen === device.deviceId} onClick={() => choose(device.deviceId)}>
            {device.label || `${name} ${index + 1}`}
          </MenuItem>
        ))}
      </Popover>
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={onClick}
        className="flex size-12 items-center justify-center rounded-full hover:bg-white/10 max-[380px]:size-11"
      >
        {icon}
      </button>
    </div>
  );
}

const LAYOUTS: { id: Layout; label: string; icon: ReactNode }[] = [
  { id: 'auto', label: 'Automatic layout', icon: <Rows size={20} /> },
  { id: 'grid', label: 'Everyone the same size', icon: <SquaresFour size={20} /> },
  { id: 'spotlight', label: 'Only the speaker', icon: <Square size={20} /> },
];

function MoreMenu(props: ControlBarProps) {
  const { info, media, captions, signs, recording, onReact, onPanel, layout, onLayout, onPip, onDialog, unread, peopleCount } = props;
  const [, update] = useState(0);

  function saveCaptions() {
    const lines = [...captions.saved.current, ...signs.lines]
      .toSorted((a, b) => a.at - b.at)
      .map(({ at, name, text }) => `${new Date(at).toLocaleTimeString()}  ${name}: ${text}`);
    saveFile(new Blob([lines.join('\n')], { type: 'text/plain' }), `meetx-captions-${props.code}.txt`);
  }

  return (
    <Popover
      label="More options"
      className="max-h-[calc(100dvh-90px)] w-76 overflow-y-auto overscroll-contain"
      opener={(opener) => (
        <RoundButton label="More options" onPointerDown={() => update((n) => n + 1)} {...opener}>
          <DotsThreeVertical size={24} weight="bold" />
          {unread > 0 && <span className="absolute top-0.5 right-0.5 size-3 rounded-full bg-accent md:hidden" />}
        </RoundButton>
      )}
    >
      <div className="md:hidden">
        <div className="flex justify-between sm:hidden">
          {info.can.react &&
            REACTIONS.slice(0, 6).map((emoji) => (
              <button key={emoji} type="button" aria-label={`React with ${emoji}`} onClick={() => onReact(emoji)} className="size-11 rounded-full text-2xl">
                {emoji}
              </button>
            ))}
        </div>
        <MenuItem icon={<ChatCircleText size={20} />} onClick={() => onPanel('chat')}>
          {unread ? `Chat (${unread} new)` : 'Chat'}
        </MenuItem>
        <MenuItem icon={<UsersThree size={20} />} onClick={() => onPanel('people')}>
          People ({peopleCount})
        </MenuItem>
        <MenuItem icon={<Info size={20} />} onClick={() => onPanel('details')}>
          Meeting details
        </MenuItem>
        {info.isHost && (
          <MenuItem icon={<ShieldCheck size={20} />} onClick={() => onPanel('host')}>
            Host controls
          </MenuItem>
        )}
        <MenuItem icon={<ClosedCaptioning size={20} />} onClick={captions.toggle}>
          {captions.on ? 'Turn off captions' : 'Turn on captions'}
        </MenuItem>
        <MenuItem icon={<MonitorArrowUp size={20} />} onClick={() => media.setSharing(!media.sharing)}>
          {media.sharing ? 'Stop sharing your screen' : 'Share your screen'}
        </MenuItem>
      </div>

      <div className="lg:hidden">
        <MenuItem icon={<HandPeace size={20} />} onClick={() => onPanel('sign')}>
          Sign Language Translation
        </MenuItem>
        <Line />
      </div>

      {LAYOUTS.map(({ id, label, icon }) => (
        <MenuItem key={id} icon={icon} checked={layout === id} onClick={() => onLayout(id)}>
          {label}
        </MenuItem>
      ))}
      <Line />
      {info.isHost && (
        <MenuItem icon={recording.recording ? <Stop size={20} /> : <Record size={20} />} onClick={recording.recording ? recording.stop : recording.start}>
          {recording.recording ? 'Stop recording and save' : 'Record this meeting'}
        </MenuItem>
      )}
      {captions.saved.current.length + signs.lines.length > 0 && (
        <MenuItem icon={<FileText size={20} />} onClick={saveCaptions}>
          Save captions as text
        </MenuItem>
      )}
      {onPip && (
        <MenuItem icon={<PictureInPicture size={20} />} onClick={onPip}>
          Open in a small window
        </MenuItem>
      )}
      <MenuItem icon={<CornersOut size={20} />} onClick={toggleFullscreen}>
        Full screen on or off
      </MenuItem>
      <Line />
      <MenuItem icon={<Gear size={20} />} onClick={() => onDialog('settings')}>
        Settings
      </MenuItem>
      <MenuItem icon={<Keyboard size={20} />} className="max-md:hidden" onClick={() => onDialog('shortcuts')}>
        Keyboard shortcuts
      </MenuItem>
    </Popover>
  );
}

const Line = () => <hr className="mx-3 my-1.5 border-line" />;

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => {});
}

function LeaveButton({ isHost, onLeave, onEnd }: { isHost: boolean; onLeave: () => void; onEnd: () => void }) {
  const look =
    'flex h-12 w-16 shrink-0 items-center justify-center rounded-full bg-danger text-on-danger hover:bg-danger/85 max-[380px]:h-11 max-[380px]:w-13 sm:ml-3';
  const icon = <PhoneDisconnect size={24} weight="fill" />;
  if (!isHost) {
    return (
      <button type="button" aria-label="Leave meeting" title="Leave meeting" onClick={onLeave} className={look}>
        {icon}
      </button>
    );
  }
  return (
    <Popover
      label="Leave or end"
      className="w-76"
      opener={(opener) => (
        <button type="button" aria-label="Leave meeting" title="Leave meeting" className={look} {...opener}>
          {icon}
        </button>
      )}
    >
      <MenuItem onClick={onLeave}>Leave, others can stay</MenuItem>
      <MenuItem className="text-danger-text" onClick={onEnd}>
        End the meeting for everyone
      </MenuItem>
    </Popover>
  );
}

type PanelButtonProps = { label: string; open: boolean; badge?: number; alert?: boolean; onClick: () => void; children: ReactNode };

function PanelButton({ label, open, badge = 0, alert, onClick, children }: PanelButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={open}
      onClick={onClick}
      className={cx('relative flex size-12 items-center justify-center rounded-full hover:bg-control', open && 'text-accent')}
    >
      {children}
      {badge > 0 && (
        <span
          aria-hidden="true"
          className={cx(
            'absolute top-0.5 right-0 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-semibold tabular-nums',
            alert ? 'bg-accent text-on-accent' : 'bg-control',
          )}
        >
          {badge}
        </span>
      )}
    </button>
  );
}

const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

function Clock() {
  const [now, setNow] = useState(() => time.format());
  useEffect(() => {
    const timer = setInterval(() => setNow(time.format()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <time className="shrink-0 font-medium tabular-nums">{now}</time>;
}
