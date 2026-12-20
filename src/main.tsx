import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { registerPwaUpdateTrigger } from './utils/appUpdater';

// Block native pinch/wheel/gesture zoom everywhere except inside the fullscreen document preview
const isInsidePinchZoom = (target: EventTarget | null): boolean =>
  target instanceof Element && Boolean(target.closest('[data-pinch-zoom-active="true"]'));

document.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches.length >= 2 && !isInsidePinchZoom(e.target)) {
      e.preventDefault();
    }
  },
  { passive: false }
);

document.addEventListener(
  'wheel',
  (e) => {
    if ((e.ctrlKey || e.metaKey) && !isInsidePinchZoom(e.target)) {
      e.preventDefault();
    }
  },
  { passive: false }
);

for (const evtName of ['gesturestart', 'gesturechange', 'gestureend'] as const) {
  document.addEventListener(
    evtName,
    (e) => {
      if (!isInsidePinchZoom(e.target)) {
        e.preventDefault();
      }
    },
    { passive: false }
  );
}

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    registerPwaUpdateTrigger(updateSW);
  },
});

createRoot(document.getElementById('root')!).render(<App />);
