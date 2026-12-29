// Short notification sounds, made in the browser so no sound files are needed.
import { getPrefs } from '../storage';

const NOTES = { join: [523, 784], leave: [523, 392], knock: [659, 659, 880], hand: [698] };
let audio: AudioContext | undefined;

export function chime(kind: keyof typeof NOTES) {
  if (!getPrefs().sounds) return;
  audio ??= new AudioContext();
  const context = audio;
  NOTES[kind].forEach((frequency, index) => {
    const start = context.currentTime + index * 0.13;
    const tone = new OscillatorNode(context, { type: 'sine', frequency });
    const volume = new GainNode(context, { gain: 0 });
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.07, start + 0.015);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
    tone.connect(volume).connect(context.destination);
    tone.start(start);
    tone.stop(start + 0.32);
  });
}
