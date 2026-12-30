import { createRoot } from 'react-dom/client';
import { App } from './App';
import { showLook } from './storage';
import './styles.css';

showLook();
const page = document.getElementById('root')!;

createRoot(page, {
  // React removes the page after an unexpected error. Say so, instead of leaving it empty.
  onUncaughtError(error) {
    console.error(error);
    page.innerHTML = '<p role="alert" style="padding:40px">Something went wrong. Reload this page to join again.</p>';
  },
}).render(<App />);
