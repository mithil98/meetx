import { type FormEvent, useState } from 'react';
import type { Plan } from '../../../shared/types';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { SelectField, Switch, TextField } from '../ui/Fields';

const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240];

export type Details = { title: string; plan: Plan | null };

type PlanDialogProps = {
  /** The meeting to change. Without it, this plans a new meeting. */
  meeting?: Details;
  /** Shows its error in the dialog when it fails. */
  onSave: (details: Details) => Promise<void>;
  onClose: () => void;
};

/** Plans a meeting, or changes its title and time. */
export function PlanDialog({ meeting, onSave, onClose }: PlanDialogProps) {
  const start = meeting?.plan ? new Date(meeting.plan.startsAt) : nextHour();
  const [title, setTitle] = useState(meeting?.title ?? '');
  const [planned, setPlanned] = useState(!meeting || meeting.plan !== null);
  const [date, setDate] = useState(localDate(start));
  const [time, setTime] = useState(localTime(start));
  const [minutes, setMinutes] = useState(meeting?.plan?.minutes ?? 30);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lengths = LENGTHS.includes(minutes) ? LENGTHS : [...LENGTHS, minutes].sort((a, b) => a - b);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The fields show no seconds, and one hour in autumn exists twice. So a time that nobody changed stays exactly the same.
    const same = meeting?.plan && date === localDate(start) && time === localTime(start);
    const startsAt = same ? meeting.plan!.startsAt : new Date(`${date}T${time}`).getTime();
    if (planned && !startsAt) return setError('Choose a date and a time.');
    // An old meeting may keep its old time while its title changes.
    if (planned && startsAt < Date.now() && startsAt !== meeting?.plan?.startsAt) {
      return setError('This time is already over. Choose a later one.');
    }
    setBusy(true);
    try {
      await onSave({ title: title.trim(), plan: planned ? { startsAt, minutes } : null });
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={meeting ? 'Edit meeting' : 'Schedule a meeting'} onClose={onClose}>
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        <TextField
          label="Title"
          name="title"
          autoComplete="off"
          maxLength={80}
          placeholder="Project review"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        {meeting && <Switch label="Set a date and time" checked={planned} onChange={setPlanned} />}
        {planned && (
          <div className="grid gap-4 sm:grid-cols-[1.3fr_1fr_1fr]">
            <TextField label="Date" type="date" min={localDate(new Date())} value={date} onChange={(event) => setDate(event.target.value)} />
            <TextField label="Start" type="time" value={time} onChange={(event) => setTime(event.target.value)} />
            <SelectField
              label="Length"
              value={String(minutes)}
              options={lengths.map((length) => ({ value: String(length), label: lengthText(length) }))}
              onChange={(value) => setMinutes(Number(value))}
            />
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        )}
        <div className="mt-2 flex justify-end gap-2">
          <Button look="text" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {meeting ? 'Save' : 'Schedule'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function lengthText(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(' ');
}

/** The next full hour here. Some countries are half an hour away from the others. */
function nextHour() {
  // One minute extra, because filling in the form takes time.
  const at = new Date(Date.now() + 60_000);
  at.setHours(at.getHours() + 1, 0, 0, 0);
  return at;
}

const two = (number: number) => String(number).padStart(2, '0');
/** Date fields want "2027-01-05", in the time zone of this computer. */
const localDate = (at: Date) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
const localTime = (at: Date) => `${two(at.getHours())}:${two(at.getMinutes())}`;
