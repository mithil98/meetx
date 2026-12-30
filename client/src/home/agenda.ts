import type { ListedMeeting, Plan } from '../../../shared/types';

export type Agenda = {
  /** Somebody is in the call, or its planned time is now. */
  now: ListedMeeting[];
  /** Planned meetings for each day, soonest first. "day" is midnight at the start of that day. */
  coming: { day: number; meetings: ListedMeeting[] }[];
  /** Everything else, latest first. */
  recent: ListedMeeting[];
};

export const endsAt = ({ startsAt, minutes }: Plan) => startsAt + minutes * 60_000;

/** The time that a meeting without people belongs to. */
export const timeOf = (meeting: ListedMeeting) => Math.max(meeting.usedAt, meeting.plan?.startsAt ?? 0);

export function startOfDay(time: number) {
  return new Date(time).setHours(0, 0, 0, 0);
}

export function makeAgenda(meetings: ListedMeeting[], time: number): Agenda {
  const agenda: Agenda = { now: [], coming: [], recent: [] };
  const later: (ListedMeeting & { plan: Plan })[] = [];
  for (const meeting of meetings) {
    const { plan, people } = meeting;
    if (people > 0 || (plan && plan.startsAt <= time && time < endsAt(plan))) agenda.now.push(meeting);
    else if (plan && plan.startsAt > time) later.push({ ...meeting, plan });
    else agenda.recent.push(meeting);
  }
  for (const meeting of later.toSorted((a, b) => a.plan.startsAt - b.plan.startsAt)) {
    const day = startOfDay(meeting.plan.startsAt);
    if (agenda.coming.at(-1)?.day !== day) agenda.coming.push({ day, meetings: [] });
    agenda.coming.at(-1)!.meetings.push(meeting);
  }
  // Fuller calls first, because those have most likely started.
  agenda.now.sort((a, b) => b.people - a.people);
  // A meeting that was joined before its planned time counts for the planned time, which is over now.
  agenda.recent.sort((a, b) => timeOf(b) - timeOf(a));
  return agenda;
}
