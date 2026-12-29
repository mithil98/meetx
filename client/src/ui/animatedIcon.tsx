// Small movements, made with the Motion library, and icons that use them.
import type { Icon, IconProps } from '@phosphor-icons/react';
import { animate } from 'motion/mini';
import { useEffect, useRef } from 'react';

type Move = { rotate?: string[]; translate?: string[]; scale?: number[]; duration?: number };

/** Each move ends where it started (or looks the same), so an icon never stays crooked. */
const MOVES = {
  /** Half a turn, for icons that look the same upside down. */
  turn: { rotate: ['0deg', '180deg'], duration: 0.6 },
  wave: { rotate: ['0deg', '20deg', '-14deg', '12deg', '0deg'], duration: 0.7 },
  ring: { rotate: ['0deg', '-14deg', '12deg', '-8deg', '0deg'], duration: 0.5 },
  shake: { translate: ['0 0', '-2px 0', '2px 0', '-1px 0', '0 0'], duration: 0.4 },
  up: { translate: ['0 0', '0 -4px', '0 0'] },
  down: { translate: ['0 0', '0 4px', '0 0'] },
  left: { translate: ['0 0', '-4px 0', '0 0'] },
  right: { translate: ['0 0', '4px 0', '0 0'] },
  away: { translate: ['0 0', '4px -4px', '0 0'] },
  grow: { scale: [1, 1.22, 1] },
  shrink: { scale: [1, 0.78, 1] },
  pop: { scale: [0.5, 1.15, 1], duration: 0.3 },
  hop: { translate: ['0 0', '0 -10px', '0 0'], scale: [1, 1.12, 1] },
} satisfies Record<string, Move>;

/** True for people who asked their computer for less movement. */
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

type Options = {
  /** The point that stays still while the icon turns. */
  origin?: string;
  /** Pops when it appears. For icons that replace each other, such as microphone on and off. */
  pops?: boolean;
};

/**
 * Returns the same icon, but moving: once when its button is pointed at or reached with the keyboard.
 * An icon that is not in a button tells something, such as "hand raised", so it moves once when it appears.
 */
export function animated(PlainIcon: Icon, move: keyof typeof MOVES, { origin = 'center', pops }: Options = {}) {
  return function AnimatedIcon({ style, ...props }: IconProps) {
    const icon = useRef<SVGSVGElement>(null);
    const drawn = useRef(false);

    // Also when the icon fills up, such as my own raised hand.
    useEffect(() => {
      const inButton = icon.current!.closest('button, a') !== null;
      if (drawn.current || !inButton) play(icon.current!, move);
      else if (pops) play(icon.current!, 'pop');
      drawn.current = true;
    }, [props.weight]);

    useEffect(() => {
      const button = icon.current!.closest('button, a');
      const start = () => play(icon.current!, move);
      const startForKeyboard = () => button?.matches(':focus-visible') && start();
      button?.addEventListener('pointerenter', start);
      button?.addEventListener('focus', startForKeyboard);
      return () => {
        button?.removeEventListener('pointerenter', start);
        button?.removeEventListener('focus', startForKeyboard);
      };
    }, []);

    return <PlainIcon ref={icon} style={{ transformOrigin: origin, ...style }} {...props} />;
  };
}

const moving = new WeakSet<Element>();

/** Moves an icon or a letter once. Does nothing while it already moves. */
export function play(target: Element, name: keyof typeof MOVES) {
  if (calm.matches || moving.has(target) || target.closest(':disabled')) return;
  const { duration = 0.45, ...keyframes }: Move = MOVES[name];
  moving.add(target);
  animate(target, keyframes, { duration, ease: 'easeOut' }).then(() => moving.delete(target));
}
