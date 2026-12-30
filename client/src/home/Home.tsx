import { type FormEvent, useState } from 'react';
import type { ListedMeeting, Me } from '../../../shared/types';
import * as api from '../api';
import { findCode, go } from '../route';
import { SettingsDialog } from '../settings/SettingsDialog';
import { Button, IconButton } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { TextField } from '../ui/Fields';
import { useHeadingFocus } from '../ui/focus';
import { CalendarPlus, CaretDown, Gear, LinkSimple, VideoCamera } from '../ui/icons';
import { Logo } from '../ui/Logo';
import { MenuItem, Popover } from '../ui/Popover';
import { showToast } from '../ui/toasts';
import { AccountMenu } from './AccountMenu';
import { AgendaList } from './AgendaList';
import { hour, timeText } from './calendar';
import { InviteDialog } from './InviteDialog';
import { nameOf } from './MeetingRow';
import { type Details, PlanDialog } from './PlanDialog';
import { useMeetings, useMinute } from './useMeetings';

type Open =
  | { name: 'settings' | 'plan' }
  | { name: 'edit' | 'delete'; meeting: ListedMeeting }
  | { name: 'invite'; title: string; meeting: Details & { code: string } };

const today = timeText({ weekday: 'long', day: 'numeric', month: 'long' });

/** The page of somebody who is signed in: start, plan and join meetings. */
export function Home({ me, google, unknownPath }: { me: Me; google: boolean; unknownPath: boolean }) {
  useHeadingFocus();
  const now = useMinute();
  const { meetings, error, refresh } = useMeetings();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Open>();
  const close = () => setOpen(undefined);

  /** Makes a meeting without a time, and then does something with its code. */
  async function create(then: (code: string) => void) {
    setBusy(true);
    try {
      then((await api.createMeeting()).code);
    } catch (problem) {
      showToast((problem as Error).message);
    }
    setBusy(false);
  }
  const startNow = () => create((code) => go(`/${code}`));
  const createForLater = () =>
    create((code) => {
      setOpen({ name: 'invite', title: 'Your link is ready', meeting: { code, title: '', plan: null } });
      void refresh();
    });

  async function schedule({ title, plan }: Details) {
    const { code } = await api.createMeeting({ title, plan: plan ?? undefined });
    setOpen({ name: 'invite', title: 'Your meeting is scheduled', meeting: { code, title, plan } });
    void refresh();
  }

  async function remove(meeting: ListedMeeting) {
    close();
    try {
      await api.deleteMeeting(meeting.code);
      showToast(meeting.host ? `Deleted ${nameOf(meeting)}.` : `Removed ${nameOf(meeting)} from your list.`);
    } catch (problem) {
      showToast((problem as Error).message);
    }
    void refresh();
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-[1240px] flex-col px-5 py-5 md:px-10">
      <title>MeetX</title>
      <header className="flex items-center justify-between">
        <Logo />
        <div className="flex items-center gap-2">
          <IconButton label="Settings" onClick={() => setOpen({ name: 'settings' })}>
            <Gear size={22} />
          </IconButton>
          <AccountMenu me={me} google={google} />
        </div>
      </header>

      <main className="grid flex-1 grid-cols-1 content-start gap-10 pt-8 pb-16 md:pt-12 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-20 lg:pt-16">
        {/* On a wide screen this stays in view while the list scrolls. */}
        <div className="grid content-start gap-8 md:grid-cols-2 lg:sticky lg:top-16 lg:grid-cols-1 lg:self-start">
          <div>
            <h1>
              <span className="block text-6xl font-semibold tracking-tight tabular-nums lg:text-7xl">{hour(now)}</span>
              <span className="mt-2 block text-lg text-muted">{today(now)}</span>
            </h1>
            <div className="mt-7 flex">
              <Button className="rounded-r-none pr-5 max-md:flex-1" disabled={busy} onClick={startNow}>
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
                <MenuItem icon={<CalendarPlus size={20} />} onClick={() => setOpen({ name: 'plan' })}>
                  Schedule a meeting
                </MenuItem>
              </Popover>
            </div>
          </div>
          <JoinForm unknownPath={unknownPath} />
        </div>

        <section aria-label="Your meetings">
          <div className="mb-6 flex min-h-9 items-center justify-between gap-4">
            <h2 className="text-2xl font-semibold tracking-tight">Your meetings</h2>
            {meetings && meetings.length > 0 && (
              <Button small look="quiet" onClick={() => setOpen({ name: 'plan' })}>
                <CalendarPlus size={18} />
                Schedule
              </Button>
            )}
          </div>
          {error && (
            <p role="alert" className="mb-5 text-danger-text">
              {error}
            </p>
          )}
          {!meetings && !error && <Loading />}
          {meetings?.length === 0 && <Empty onPlan={() => setOpen({ name: 'plan' })} />}
          {meetings && meetings.length > 0 && (
            <AgendaList
              meetings={meetings}
              now={now}
              onInvite={(meeting) => setOpen({ name: 'invite', title: 'Invite people', meeting })}
              onEdit={(meeting) => setOpen({ name: 'edit', meeting })}
              onDelete={(meeting) => (meeting.host ? setOpen({ name: 'delete', meeting }) : void remove(meeting))}
            />
          )}
        </section>
      </main>

      {open?.name === 'settings' && <SettingsDialog onClose={close} />}
      {open?.name === 'plan' && <PlanDialog onSave={schedule} onClose={close} />}
      {open?.name === 'edit' && (
        <PlanDialog
          meeting={open.meeting}
          onClose={close}
          onSave={async (details) => {
            await api.changeMeeting(open.meeting.code, details);
            await refresh();
            close();
          }}
        />
      )}
      {open?.name === 'invite' && (
        // The key opens a fresh dialog when the one for planning turns into this one.
        <InviteDialog key={open.meeting.code} title={open.title} meeting={open.meeting} onClose={close} />
      )}
      {open?.name === 'delete' && (
        <Dialog title="Delete this meeting?" onClose={close}>
          <p className="text-muted">
            The link to <span className="font-medium text-text">{nameOf(open.meeting)}</span> stops working for everyone
            {open.meeting.people > 0 ? ', and the call that is running now ends.' : '.'}
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button look="text" onClick={close}>
              Cancel
            </Button>
            <Button look="danger" onClick={() => remove(open.meeting)}>
              Delete meeting
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function JoinForm({ unknownPath }: { unknownPath: boolean }) {
  const [typed, setTyped] = useState('');
  const [error, setError] = useState(unknownPath ? 'That link has no meeting code. Enter the code here.' : '');

  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = findCode(typed);
    if (code) return go(`/${code}`);
    setError('Enter a code such as abc-defg-hij, or paste the meeting link.');
    event.currentTarget.querySelector('input')?.focus();
  }

  return (
    <form onSubmit={join} noValidate className="flex items-start gap-2 md:self-end lg:self-auto">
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
  );
}

function Empty({ onPlan }: { onPlan: () => void }) {
  return (
    <div className="rounded-tile border-2 border-dashed border-line px-6 py-10 sm:px-10 sm:py-14">
      <h3 className="text-lg font-medium">No meetings yet</h3>
      <p className="mt-1 max-w-[44ch] text-muted">
        Meetings that you start, schedule or join appear here, so you can open them again without searching for the link.
      </p>
      <Button look="quiet" className="mt-6" onClick={onPlan}>
        <CalendarPlus size={20} />
        Schedule a meeting
      </Button>
    </div>
  );
}

/** Grey lines in the shape of the list. */
function Loading() {
  return (
    <div role="status" aria-label="Loading your meetings" className="flex animate-pulse flex-col gap-3">
      <div className="h-5 w-24 rounded-full bg-control" />
      {[0, 1, 2].map((line) => (
        <div key={line} className="h-14 rounded-tile bg-control" />
      ))}
    </div>
  );
}
