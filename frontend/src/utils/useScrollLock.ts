import { useEffect } from 'react';

/**
 * Locks page scroll while an overlay is open.
 *
 * `body { overflow: hidden }` alone does not stop iOS Safari from scrolling or rubber-banding the page behind a
 * modal, so the body is pinned with `position: fixed` and the scroll offset restored on release. Locks are
 * counted, so two overlays open at once never restore each other's saved state.
 */
let activeLocks = 0;
let savedScrollY = 0;
let savedStyles: Partial<CSSStyleDeclaration> = {};

const LOCKED_PROPS = ['position', 'top', 'left', 'right', 'width', 'paddingRight'] as const;

function lock() {
  if (activeLocks++ > 0) return;
  const { body, documentElement: html } = document;
  savedScrollY = window.scrollY;
  const scrollbar = window.innerWidth - html.clientWidth;
  savedStyles = Object.fromEntries(LOCKED_PROPS.map((prop) => [prop, body.style[prop]]));
  body.style.position = 'fixed';
  body.style.top = `-${savedScrollY}px`;
  body.style.left = '0';
  body.style.right = '0';
  body.style.width = '100%';
  // Keep the layout from jumping sideways when the desktop scrollbar disappears.
  if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
}

function unlock() {
  if (--activeLocks > 0) return;
  const { body, documentElement: html } = document;
  for (const prop of LOCKED_PROPS) body.style[prop] = (savedStyles[prop] as string | undefined) ?? '';
  // `scroll-behavior: smooth` on <html> would animate the restore from the top of the page.
  const previous = html.style.scrollBehavior;
  html.style.scrollBehavior = 'auto';
  window.scrollTo(0, savedScrollY);
  html.style.scrollBehavior = previous;
}

export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return undefined;
    lock();
    return unlock;
  }, [active]);
}
