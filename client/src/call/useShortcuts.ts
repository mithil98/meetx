import { useEffect, useRef } from 'react';

export const SHORTCUTS = [
  ['Ctrl + D', 'Microphone on or off'],
  ['Ctrl + E', 'Camera on or off'],
  ['Hold Space', 'Talk while muted'],
  ['Ctrl + Alt + H', 'Raise or lower your hand'],
  ['Ctrl + Alt + C', 'Open or close chat'],
  ['Ctrl + Alt + P', 'Open or close people'],
  ['C', 'Captions on or off'],
] as const;

type Actions = {
  micOn: boolean;
  setMic: (on: boolean) => void;
  toggleCamera: () => void;
  toggleHand: () => void;
  toggleChat: () => void;
  togglePeople: () => void;
  toggleCaptions: () => void;
};

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && target.closest('input, textarea, select, dialog') !== null;

export function useShortcuts(actions: Actions) {
  const newest = useRef(actions);
  useEffect(() => void (newest.current = actions));

  useEffect(() => {
    let talking = false;
    function down(event: KeyboardEvent) {
      const act = newest.current;
      const main = event.ctrlKey || event.metaKey;
      const key = event.code;
      const run = (action: () => void) => {
        event.preventDefault();
        if (!event.repeat) action();
      };
      if (main && event.altKey) {
        if (key === 'KeyC') run(act.toggleChat);
        if (key === 'KeyP') run(act.togglePeople);
        if (key === 'KeyH') run(act.toggleHand);
      } else if (main) {
        if (key === 'KeyD') run(() => act.setMic(!act.micOn));
        if (key === 'KeyE') run(act.toggleCamera);
      } else if (!isTyping(event.target)) {
        if (key === 'KeyC') run(act.toggleCaptions);
        // Space must still press a focused button.
        const onButton = event.target instanceof HTMLElement && event.target.closest('button, a') !== null;
        if (key === 'Space' && !onButton && !event.repeat && !act.micOn) {
          event.preventDefault();
          talking = true;
          act.setMic(true);
        }
      }
    }
    function stopTalking() {
      if (!talking) return;
      talking = false;
      newest.current.setMic(false);
    }
    const up = (event: KeyboardEvent) => event.code === 'Space' && stopTalking();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    // In another window, this page does not hear that Space is released. So stop at once.
    window.addEventListener('blur', stopTalking);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', stopTalking);
    };
  }, []);
}
