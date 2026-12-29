import { HandPeace } from './icons';
import { toText } from '../sign/sentence';
import type { Recognition } from '../sign/useRecognition';
import type { SignCaptions } from '../sign/useSignCaptions';
import type { CaptionLine } from './useCaptions';

type CaptionsViewProps = {
  /** Spoken words. Empty when captions are off. */
  spoken: CaptionLine[];
  spokenOn: boolean;
  recognition: Recognition;
  signs: SignCaptions;
};

/** Spoken words and sign language of everybody, under the videos. */
export function CaptionsView({ spoken, spokenOn, recognition, signs }: CaptionsViewProps) {
  const mine = recognition.on ? toText(recognition.sentence.signs, recognition.sentence.done) : '';
  const signsOn = recognition.on || signs.someoneShares || signs.recent.length > 0;
  if (!spokenOn && !signsOn) return null;
  const empty = !mine && !spoken.length && !signs.recent.length;

  return (
    <div
      id="captions"
      role="log"
      aria-label="Captions"
      className="flex max-h-40 min-h-18 shrink-0 flex-col justify-end gap-2 overflow-hidden rounded-tile bg-surface px-5 py-3 text-lg leading-snug short:min-h-12 short:text-base"
    >
      {empty && (
        <p className="text-base text-muted">
          Captions are on. Words appear here when someone {spokenOn && signsOn ? 'speaks or signs' : spokenOn ? 'speaks' : 'signs'}.
        </p>
      )}
      {spoken.map((line) => (
        <p key={line.id}>
          <span className="mr-2 text-base text-muted">{line.name}</span>
          {line.settled} {line.live}
        </p>
      ))}
      {signs.recent.slice(-3).map((line) => (
        <SignLine key={line.id} name={line.name} text={line.text} />
      ))}
      {mine && <SignLine name={signs.sharing ? 'You' : 'You (only you see this)'} text={mine} />}
    </div>
  );
}

function SignLine({ name, text }: { name: string; text: string }) {
  return (
    <p>
      <span className="mr-2 text-base text-muted">
        <HandPeace size={17} aria-label="Sign language" className="mr-1.5 inline align-[-0.15em]" />
        {name}
      </span>
      {text}
    </p>
  );
}
