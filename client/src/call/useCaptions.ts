// Live captions. Each person's own browser turns that person's speech into text and sends the text.
import { useParticipants, useRoomContext } from '@livekit/components-react';
import { Track } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import type { SetStatus } from '../api';
import { setPrefs, usePrefs } from '../storage';
import { hideToast, run, showToast } from '../ui/toasts';
import { sendMessage, useRoomMessages } from './messages';

type Result = { isFinal: boolean; 0: { transcript: string } };
type Recognizer = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (event: { resultIndex: number; results: ArrayLike<Result> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start: (track?: MediaStreamTrack) => void;
  stop: () => void;
};
type RecognizerClass = new () => Recognizer;

export type CaptionLine = { id: string; name: string; settled: string; live: string; at: number };
export type SavedLine = { at: number; name: string; text: string };

const HIDE_AFTER = 6000;
const KEEP_LETTERS = 220;
const getRecognizer = () =>
  ((window as unknown as Record<string, unknown>).SpeechRecognition ??
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as RecognizerClass | undefined;

export function useCaptions(micOn: boolean, setStatus: SetStatus) {
  const room = useRoomContext();
  const me = room.localParticipant;
  const people = useParticipants({ room });
  const { speechAllowed, captionLanguage } = usePrefs();
  const [on, setOn] = useState(false);
  const [lines, setLines] = useState<CaptionLine[]>([]);
  const saved = useRef<SavedLine[]>([]);

  function toggle() {
    const next = !on;
    setOn(next);
    setLines([]);
    run(setStatus({ captions: next }));
  }

  function add(id: string, name: string, text: string, done: boolean) {
    if (done) saved.current.push({ at: Date.now(), name, text });
    setLines((old) => {
      const before = old.find((line) => line.id === id);
      const settled = done ? `${before?.settled ?? ''} ${text}`.trim().slice(-KEEP_LETTERS) : (before?.settled ?? '');
      const line = { id, name, settled, live: done ? '' : text, at: Date.now() };
      return [...old.filter((l) => l.id !== id), line].slice(-3);
    });
  }

  useRoomMessages('caption', ({ text, done }, from) => {
    if (on) add(from.identity, from.name || 'Guest', text, done);
  });

  // Old lines disappear.
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(
      () => setLines((old) => (old.some((l) => Date.now() - l.at > HIDE_AFTER) ? old.filter((l) => Date.now() - l.at <= HIDE_AFTER) : old)),
      1000,
    );
    return () => clearInterval(timer);
  }, [on]);

  const wanted = on || people.some((person) => person.attributes.captions);
  const supported = getRecognizer() !== undefined;

  // Ask before any speech leaves this computer.
  useEffect(() => {
    if (!wanted || speechAllowed !== undefined) return hideToast('speech');
    if (!supported) return showToast('This browser cannot caption your voice. You can still read others.', { id: 'speech' });
    showToast('Captions are on. May your browser turn your voice into text? Chrome sends the sound to Google.', {
      id: 'speech',
      seconds: 0,
      actions: [
        { label: 'Allow', run: () => setPrefs({ speechAllowed: true }) },
        { label: 'Not now', run: () => setPrefs({ speechAllowed: false }) },
      ],
    });
  }, [wanted, speechAllowed, supported]);

  const showMine = useRef(add);
  useEffect(() => void (showMine.current = add));
  const listening = wanted && micOn && speechAllowed === true && supported;

  useEffect(() => {
    if (!listening) return;
    let stopped = false;
    const recognizer = new (getRecognizer()!)();
    recognizer.lang = captionLanguage;
    recognizer.continuous = true;
    recognizer.interimResults = true;
    recognizer.onresult = ({ resultIndex, results }) => {
      for (let i = resultIndex; i < results.length; i++) {
        const result = results[i]!;
        const text = result[0].transcript.trim().slice(-600);
        if (!text) continue;
        void sendMessage(room, 'caption', { text, done: result.isFinal }, result.isFinal).catch(() => {});
        showMine.current(me.identity, 'You', text, result.isFinal);
      }
    };
    recognizer.onerror = ({ error }) => {
      if (error === 'no-speech' || error === 'aborted') return;
      stopped = true;
      showToast('Captions of your voice stopped. Turn captions off and on to try again.', { id: 'speech' });
    };
    const start = () => {
      const track = me.getTrackPublication(Track.Source.Microphone)?.audioTrack?.mediaStreamTrack;
      try {
        // Newer browsers can listen to the microphone chosen in Settings.
        recognizer.start(track);
      } catch {
        try {
          recognizer.start();
        } catch {
          // Already running.
        }
      }
    };
    // The browser stops listening after a pause, so start it again.
    recognizer.onend = () => !stopped && setTimeout(() => !stopped && start(), 300);
    start();
    return () => {
      stopped = true;
      recognizer.stop();
    };
  }, [listening, captionLanguage, room, me]);

  return { on, toggle, lines: on ? lines : [], saved };
}
