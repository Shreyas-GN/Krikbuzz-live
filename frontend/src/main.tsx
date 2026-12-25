import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import './index.css';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

// Pointer spotlight: one delegated listener feeds panel glow positions (fine pointers only, CSS gates the effect).
if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
  let frame = 0;
  window.addEventListener(
    'pointermove',
    (event) => {
      if (frame) return;
      const { clientX, clientY } = event;
      const target = event.target as Element | null;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const panel = target?.closest<HTMLElement>('.glass-panel');
        if (!panel) return;
        const rect = panel.getBoundingClientRect();
        panel.style.setProperty('--mx', `${clientX - rect.left}px`);
        panel.style.setProperty('--my', `${clientY - rect.top}px`);
      });
    },
    { passive: true }
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

