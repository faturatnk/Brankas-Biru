import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { registerPwaUpdateTrigger } from './utils/appUpdater';

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    registerPwaUpdateTrigger(updateSW);
  },
});

createRoot(document.getElementById('root')!).render(<App />);
