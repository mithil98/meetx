import type { MouseEvent } from 'react';
import type { ListedMeeting } from '../../../shared/types';
import { go } from '../route';
import { personColour } from '../ui/Avatar';
import { IconButton } from '../ui/Button';
import { copyLink } from '../ui/copy';
import { cx } from '../ui/cx';
import { CalendarPlus, Copy, DotsThree, LinkSimple, PencilSimple, Trash, VideoCamera } from '../ui/icons';
import { MenuItem, Popover } from '../ui/Popover';
import { TalkingBars } from '../ui/TalkingBars';

export type RowActions = {
  onInvite: (meeting: ListedMeeting) => void;
  onEdit: (meeting: ListedMeeting) => void;
  onDelete: (meeting: ListedMeeting) => void;
};

type RowProps = RowActions & { meeting: ListedMeeting; detail: string };

export const nameOf = (meeting: { title: string; code: string }) => meeting.title || meeting.code;

/** A normal link, so "open in a new tab" works. A plain click does not load the page again. */
const linkTo = (code: string) => ({
  href: `/${code}`,
  onClick(event: MouseEvent) {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    go(`/${code}`);
  },
});

/** One meeting in the list. Its code decides its colour, so it always looks the same. */
export function MeetingRow({ meeting, detail, ...actions }: RowProps) {
  return (
    <li className="group relative flex items-center gap-4 rounded-tile py-2.5 pr-2 pl-3 transition-colors hover:bg-control/60">
      <span
        aria-hidden="true"
        className={cx(
          'flex size-11 shrink-0 items-center justify-center rounded-field text-lg font-bold text-white transition-[scale] duration-200 group-hover:scale-105',
          personColour(meeting.code),
        )}
      >
        {[...meeting.title][0]?.toUpperCase() ?? <VideoCamera size={20} />}
      </span>
      <div className="min-w-0 flex-1">
        {/* The invisible layer makes the whole line clickable, below its menu button. */}
        <a {...linkTo(meeting.code)} className="block truncate rounded-sm font-medium after:absolute after:inset-0 after:rounded-tile">
          {nameOf(meeting)}
        </a>
        <p className="truncate text-sm text-muted tabular-nums">{detail}</p>
      </div>
      {meeting.title && (
        <span className="text-sm text-muted max-sm:hidden" translate="no">
          {meeting.code}
        </span>
      )}
      <Options meeting={meeting} {...actions} />
    </li>
  );
}

/** A meeting that takes place now: its small tile has grown into a large one. */
export function LiveMeeting({ meeting, detail, ...actions }: RowProps) {
  const name = nameOf(meeting);
  return (
    <li className={cx('relative rounded-tile p-5 text-white sm:p-6', personColour(meeting.code))}>
      {/* The sign of a speaking person in a call, while somebody is there. */}
      {meeting.people > 0 && <span className="pointer-events-none absolute inset-1.5 rounded-[10px] inset-ring-3 inset-ring-white" />}
      <div className="flex items-start justify-between gap-3">
        <h4 className="min-w-0 text-xl font-semibold tracking-tight text-balance wrap-anywhere sm:text-2xl">{name}</h4>
        <Options meeting={meeting} className="-mt-1 hover:bg-white/20 focus-visible:outline-white" {...actions} />
      </div>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <p className="flex items-center gap-2.5 tabular-nums">
          {meeting.people > 0 && <TalkingBars active />}
          {detail}
        </p>
        <a
          {...linkTo(meeting.code)}
          aria-label={`Join ${name}`}
          className="inline-flex h-11 items-center rounded-full bg-white px-6 font-medium text-[#16181d] transition-[background-color,scale] hover:bg-white/88 focus-visible:outline-white active:scale-98"
        >
          Join
        </a>
      </div>
    </li>
  );
}

function Options({ meeting, className, onInvite, onEdit, onDelete }: RowActions & { meeting: ListedMeeting; className?: string }) {
  const label = `Options for ${nameOf(meeting)}`;
  return (
    <Popover
      label={label}
      className="w-64"
      opener={(opener) => (
        <IconButton label={label} className={cx('relative', className)} {...opener}>
          <DotsThree size={22} weight="bold" />
        </IconButton>
      )}
    >
      <MenuItem icon={<LinkSimple size={20} />} onClick={() => copyLink(meeting.code)}>
        Copy link
      </MenuItem>
      <MenuItem icon={meeting.plan ? <CalendarPlus size={20} /> : <Copy size={20} />} onClick={() => onInvite(meeting)}>
        {meeting.plan ? 'Invitation and calendar' : 'Invitation'}
      </MenuItem>
      {meeting.host && (
        <MenuItem icon={<PencilSimple size={20} />} onClick={() => onEdit(meeting)}>
          Edit
        </MenuItem>
      )}
      <MenuItem icon={<Trash size={20} />} className="text-danger-text" onClick={() => onDelete(meeting)}>
        {meeting.host ? 'Delete meeting' : 'Remove from my list'}
      </MenuItem>
    </Popover>
  );
}
