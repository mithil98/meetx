import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Eraser, HandPeace } from '../call/icons';
import { Panel } from '../panels/Panel';
import { usePrefs } from '../storage';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { Switch } from '../ui/Fields';
import names from './model/signs.json';
import { type Status, toText } from './sentence';
import type { Recognition } from './useRecognition';
import type { SignCaptions } from './useSignCaptions';

const STATUS: Record<Status, string> = {
  noHands: 'No hands visible. Show your hands and shoulders.',
  watching: 'Watching your hands',
  unsure: 'Not sure about that sign. Try it again.',
  sign: 'Sign recognised',
};

export function SignPanel({ recognition, captions, onClose }: { recognition: Recognition; captions: SignCaptions; onClose: () => void }) {
  const { on, ready, slow, problem, sentence } = recognition;
  const { sharing, allowed, lines } = captions;
  const [showPoints, setShowPoints] = useState(true);
  const text = toText(sentence.signs, sentence.done);

  let message = STATUS[sentence.status];
  if (slow) message = 'This device is too busy, so signs get missed. Close other programs or tabs.';
  if (!ready) message = 'Loading the sign model…';
  if (!on) message = 'Signs are read on this device. The picture for this is never sent or saved.';
  if (problem) message = problem;

  return (
    <Panel title="Sign language" onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pb-5">
        <section aria-label="My signs">
          <Preview recognition={recognition} showPoints={showPoints} />
          {/* The live states change every second, so a screen reader reads only the others aloud. */}
          <p
            role="status"
            aria-live={on && ready && !slow ? 'off' : 'polite'}
            className={cx('mt-3 min-h-12 text-sm', problem ? 'text-danger-text' : 'text-muted')}
          >
            {message}
          </p>
          <Switch label="Recognise my signs" checked={on} onChange={recognition.toggle} />
          <Switch label="Show hand points" checked={showPoints} disabled={!on} onChange={setShowPoints} />
          <Switch
            label="Share my captions"
            detail={allowed ? 'Everyone in the call reads them with your name.' : 'A host turned off sign language captions for you.'}
            checked={sharing}
            disabled={!on || !allowed}
            onChange={captions.share}
          />
        </section>

        {on && (
          <section aria-label="My text" className="rounded-field px-4 py-3 inset-ring inset-ring-line">
            <div className="flex min-h-9 items-center justify-between gap-2">
              <h3 className="text-sm text-muted">{sharing ? 'Everyone sees this' : 'Only you see this'}</h3>
              <Button small look="text" className="-mr-3" disabled={!text} onClick={captions.clearText}>
                <Eraser size={17} />
                Clear text
              </Button>
            </div>
            <p className="min-h-7 text-lg leading-snug wrap-anywhere">
              {text}
            </p>
          </section>
        )}

        <section aria-label="Shared sign captions">
          <h3 className="font-medium">Shared in this call</h3>
          {lines.length === 0 && <p className="mt-1 text-sm text-muted">Nobody has shared sign language captions yet.</p>}
          <ul className="mt-2 flex flex-col gap-3">
            {lines.map((line) => (
              <li key={line.id}>
                <p className="text-sm text-muted">{line.name}</p>
                <p className="wrap-anywhere">{line.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <KnownSigns />
      </div>
    </Panel>
  );
}

function Preview({ recognition, showPoints }: { recognition: Recognition; showPoints: boolean }) {
  const { stream, on, canvas } = recognition;
  const { mirror } = usePrefs();
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (video.current) video.current.srcObject = stream ?? null;
  }, [stream]);

  const layer = cx('absolute inset-0 size-full object-contain', mirror && '-scale-x-100');
  return (
    <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-field bg-page">
      {stream ? (
        <>
          <video ref={video} autoPlay muted playsInline aria-label="Your camera for sign recognition" className={layer} />
          {showPoints && <canvas ref={canvas} aria-hidden="true" className={layer} />}
        </>
      ) : (
        <HandPeace size={40} className={cx('text-muted', on && 'animate-pulse')} />
      )}
    </div>
  );
}

/** The model knows only these words, so the person can look them up. */
function KnownSigns() {
  const groups = Object.groupBy(names, ([, group]) => group!);
  return (
    <details>
      <summary className="rounded-field py-2 font-medium">The {names.length} signs it knows</summary>
      <p className="text-sm text-muted">
        Indian Sign Language, one word at a time. Words stay in the order you sign them. Recognition makes mistakes, so check important things.
      </p>
      <dl className="mt-3 flex flex-col gap-3 text-sm">
        {Object.entries(groups).map(([group, signs]): ReactNode => (
          <div key={group}>
            <dt className="font-medium">{group}</dt>
            <dd className="text-muted">{signs!.map(([name]) => name).join(', ')}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
