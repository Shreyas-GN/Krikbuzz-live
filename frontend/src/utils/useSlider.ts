import { useLayoutEffect, useRef } from 'react';

/**
 * Positions a sliding indicator under the active child of a container.
 * The container must be `position: relative`; the indicator reads `--x` and `--w`.
 * Active child = `[aria-selected="true"]` or `[aria-current="page"]`.
 */
export function useSlider<T extends HTMLElement>(dep: unknown) {
  const ref = useRef<T>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const active = el.querySelector<HTMLElement>('[aria-selected="true"],[aria-current="page"]');
      el.style.setProperty('--w', active ? `${active.offsetWidth}px` : '0px');
      if (active) el.style.setProperty('--x', `${active.offsetLeft}px`);
    };
    measure();
    // Enable the transition only after the first placement so the indicator does not slide in from 0.
    const raf = requestAnimationFrame(() => el.setAttribute('data-ready', ''));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [dep]);

  return ref;
}
