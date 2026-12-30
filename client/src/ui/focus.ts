import { useEffect } from 'react';

/** Moves the keyboard and screen readers to the title of the page, when the part they were in is gone. */
export function focusHeading() {
  if (document.activeElement !== document.body) return;
  const heading = document.querySelector('h1');
  heading?.setAttribute('tabindex', '-1');
  heading?.focus();
}

/** For every page of the app. The first page starts at the top, as on any website. */
export function useHeadingFocus() {
  useEffect(() => {
    if (navigator.userActivation.hasBeenActive) focusHeading();
  }, []);
}

/** Puts the focus back where it was before a window opened. */
export function focusAgain(element: Element | null) {
  // A menu closes after a choice, so its button gets the focus.
  const menu = element?.closest('[popover]');
  const target = menu ? document.querySelector(`[popovertarget="${menu.id}"]`) : element;
  if (target instanceof HTMLElement) target.focus();
  focusHeading();
}
