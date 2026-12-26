import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Recover cleanly once if a deployed update replaced old Vite chunk hashes in cache
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  try {
    const key = 'storyforge-preload-retried';
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      window.location.reload();
    }
  } catch {
    window.location.reload();
  }
});

const rootEl = document.getElementById('root');
if (rootEl) {
  (window as unknown as { __STORYFORGE_BOOTED__?: boolean }).__STORYFORGE_BOOTED__ = true;
  createRoot(rootEl).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>,
  );
}
