import { CaretDown, Copy, Gear, LinkSimple, Trash, VideoCamera } from '@phosphor-icons/react';
import { type FormEvent, useState } from 'react';
import * as api from '../api';
import { findCode, go, meetingLink } from '../route';
import { SettingsDialog } from '../settings/SettingsDialog';
import { forgetMeeting, savedMeetings, saveMeeting } from '../storage';
import { Button, IconButton } from '../ui/Button';
import { copyLink } from '../ui/copy';
import { Dialog } from '../ui/Dialog';
import { TextField } from '../ui/Fields';
import { Logo } from '../ui/Logo';
import { MenuItem, Popover } from '../ui/Popover';
import { showToast } from '../ui/toasts';
import { TileWall } from './TileWall';

export function Home({ unknownPath }: { unknownPath: boolean }) {
  const [typed, setTyped] = useState('');
  const [error, setError] = useState(unknownPath ? 'That link has no meeting code. Enter the code here.' : '');
  const [busy, setBusy] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);

  async function create(): Promise<string | undefined> {
    setBusy(true);
    try {
      const { code, hostKey } = await api.createMeeting();
      saveMeeting({ code, hostKey, title: '' });
      return code;
    } catch (problem) {
      showToast((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function startNow() {
    const code = await create();
    if (code) go(`/${code}`);
  }

  async function createForLater() {
    const code = await create();
    if (code) setNewCode(code);
  }

  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = findCode(typed);
    if (code) go(`/${code}`);
    else {
      setError('Enter a code such as abc-defg-hij, or paste the meeting link.');
      event.currentTarget.querySelector('input')?.focus();
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-[1500px] flex-col px-5 py-5 md:px-10">
      <title>MeetX</title>
      <header className="flex items-center justify-between">
        <Logo />
        <IconButton label="Settings" onClick={() => setSettingsOpen(true)}>
          <Gear size={22} />
        </IconButton>
      </header>

      <main className="grid flex-1 content-start gap-8 pt-6 md:content-center md:gap-12 md:pb-16 lg:content-stretch lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 lg:py-8">
        <div className="max-lg:short:hidden lg:order-2">
          <TileWall onStart={startNow} busy={busy} />
        </div>

        <div className="flex flex-col lg:justify-center">
          <h1 className="text-[clamp(2.25rem,4.6vw,4.25rem)] leading-[1.04] font-semibold tracking-tight">
            <span className="block">Start a meeting.</span> <span className="block">Share the link.</span>
          </h1>
          <p className="mt-4 max-w-[40ch] text-lg text-muted">
            Anyone can join from a browser, with no account or download.
          </p>

          <div className="mt-8 flex">
            <Button className="rounded-r-none pr-5" disabled={busy} onClick={startNow}>
              <VideoCamera size={22} />
              New meeting
            </Button>
            <Popover
              label="More ways to start"
              className="w-72"
              opener={(props) => (
                <button
                  type="button"
                  aria-label="More ways to start"
                  className="ml-px flex h-12 w-12 items-center justify-center rounded-r-full bg-accent text-on-accent hover:bg-accent/88"
                  {...props}
                >
                  <CaretDown size={16} weight="bold" />
                </button>
              )}
            >
              <MenuItem icon={<VideoCamera size={20} />} onClick={startNow}>
                Start a meeting now
              </MenuItem>
              <MenuItem icon={<LinkSimple size={20} />} onClick={createForLater}>
                Create a link for later
              </MenuItem>
            </Popover>
          </div>

          <form onSubmit={join} noValidate className="mt-7 flex max-w-md items-start gap-2">
            <TextField
              label="Join with a code or link"
              name="code"
              placeholder="abc-defg-hij"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={typed}
              error={error}
              onChange={(event) => {
                setTyped(event.target.value);
                setError('');
              }}
              className="min-w-0 flex-1"
            />
            <Button type="submit" look="quiet" className="mt-7">
              Join
            </Button>
          </form>

          <YourMeetings />
        </div>
      </main>

      {newCode && (
        <Dialog title="Your link is ready" onClose={() => setNewCode('')}>
          <p className="text-muted">Send it to the people you want to meet. The link works for 90 days after its last use.</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 rounded-field bg-control px-4 py-3 wrap-anywhere">{meetingLink(newCode)}</p>
            <Button onClick={() => copyLink(newCode)}>
              <Copy size={20} />
              Copy
            </Button>
          </div>
        </Dialog>
      )}
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

const when = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const SHOWN = 4;

function YourMeetings() {
  const [meetings, setMeetings] = useState(savedMeetings);
  if (meetings.length === 0) return null;
  return (
    <section aria-label="Your meetings" className="mt-9 max-w-md">
      <h2 className="font-semibold">Your meetings</h2>
      <ul className="mt-2 -mx-3">
        {meetings.slice(0, SHOWN).map((meeting) => (
          <li key={meeting.code} className="flex items-center rounded-field hover:bg-control">
            <a href={`/${meeting.code}`} className="min-w-0 flex-1 rounded-field px-3 py-2">
              <span className="block truncate font-medium">{meeting.title || meeting.code}</span>
              <span className="block text-sm text-muted">
                {when.format(meeting.at)}
                {meeting.hostKey ? ', you are the host' : ''}
              </span>
            </a>
            <IconButton label={`Copy link to ${meeting.title || meeting.code}`} onClick={() => copyLink(meeting.code)}>
              <Copy size={18} />
            </IconButton>
            <IconButton
              label={`Remove ${meeting.title || meeting.code} from this list`}
              onClick={() => {
                forgetMeeting(meeting.code);
                setMeetings(savedMeetings());
                showToast('Removed from your list.', {
                  actions: [
                    {
                      label: 'Undo',
                      run: () => {
                        saveMeeting(meeting);
                        setMeetings(savedMeetings());
                      },
                    },
                  ],
                });
              }}
            >
              <Trash size={18} />
            </IconButton>
          </li>
        ))}
      </ul>
    </section>
  );
}
