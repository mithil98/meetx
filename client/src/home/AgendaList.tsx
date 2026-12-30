import { type ReactNode, useState } from 'react';
import type { ListedMeeting } from '../../../shared/types';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { makeAgenda, startOfDay, timeOf } from './agenda';
import { hour, timeText } from './calendar';
import { LiveMeeting, MeetingRow, type RowActions } from './MeetingRow';
import { lengthText } from './PlanDialog';

const SHOWN = 6;
const DAY = 24 * 60 * 60_000;
const longDay = timeText({ weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = timeText({ day: 'numeric', month: 'short' });

type AgendaListProps = RowActions & { meetings: ListedMeeting[]; now: number };

/** What happens now, what comes next, and what you used lately. */
export function AgendaList({ meetings, now, ...actions }: AgendaListProps) {
  const [showAll, setShowAll] = useState(false);
  const agenda = makeAgenda(meetings, now);
  const recent = showAll ? agenda.recent : agenda.recent.slice(0, SHOWN);

  return (
    <div className="flex animate-appear flex-col gap-8">
      {agenda.now.length > 0 && (
        <Group title="Happening now" wide>
          {agenda.now.map((meeting) => (
            <LiveMeeting key={meeting.code} meeting={meeting} detail={liveText(meeting, now)} {...actions} />
          ))}
        </Group>
      )}
      {agenda.coming.map(({ day, meetings }) => (
        <Group key={day} title={dayName(day, now)}>
          {meetings.map((meeting) => (
            <MeetingRow key={meeting.code} meeting={meeting} detail={planText(meeting)} {...actions} />
          ))}
        </Group>
      ))}
      {recent.length > 0 && (
        <Group title="Recent">
          {recent.map((meeting) => (
            <MeetingRow key={meeting.code} meeting={meeting} detail={recentText(meeting, now)} {...actions} />
          ))}
          {agenda.recent.length > SHOWN && (
            <li>
              <Button small look="text" onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Show fewer' : `Show all ${agenda.recent.length}`}
              </Button>
            </li>
          )}
        </Group>
      )}
    </div>
  );
}

function Group({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-2 font-semibold">{title}</h3>
      {/* Rows are a little wider than the title, so their small tiles line up with it. */}
      <ul className={cx('flex flex-col', wide ? 'gap-3' : '-mx-3 gap-0.5')}>{children}</ul>
    </section>
  );
}

function dayName(day: number, now: number) {
  // Round, because a day with a change of the clock has 23 or 25 hours.
  const away = Math.round((day - startOfDay(now)) / DAY);
  return away === 0 ? 'Today' : away === 1 ? 'Tomorrow' : longDay(day);
}

/** Most meetings are your own, so only the others say something. */
const guestText = ({ host }: ListedMeeting) => (host ? '' : ', you are a guest');

const planText = (meeting: ListedMeeting) =>
  `${hour(meeting.plan!.startsAt)}, ${lengthText(meeting.plan!.minutes)}${guestText(meeting)}`;

function recentText(meeting: ListedMeeting, now: number) {
  const at = timeOf(meeting);
  const day = startOfDay(at) === startOfDay(now) ? 'Today' : shortDay(at);
  return `${day}, ${hour(at)}${guestText(meeting)}`;
}

function liveText({ people, plan }: ListedMeeting, now: number) {
  if (people > 0) return people === 1 ? '1 person is in the call' : `${people} people are in the call`;
  const minutes = plan ? Math.floor((now - plan.startsAt) / 60_000) : 0;
  return minutes < 1 ? 'Starts now' : `Started ${lengthText(minutes)} ago. Nobody is here yet.`;
}
