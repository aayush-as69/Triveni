// The address decides what opens: the landing page, or the workspace with its tabs.
import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/mukta/latin-400.css';
import '@fontsource/mukta/latin-600.css';
import '@fontsource/mukta/latin-700.css';
import '@fontsource/mukta/latin-ext-400.css';
import '@fontsource/mukta/latin-ext-700.css';
import '@fontsource/mukta/devanagari-400.css';
import '@fontsource/mukta/devanagari-600.css';
import './styles.css';
import Landing, { SCREENS } from './landing/Landing.jsx';

const App = lazy(() => import('./App.jsx'));
const opening = <main className="loading">Opening the desk…</main>;

function Triveni() {
  const read = () => location.hash.slice(1);
  const [{ hash, arrived }, setPlace] = useState({ hash: read(), arrived: false });
  useEffect(() => {
    const change = () => setPlace((before) => ({ hash: read(), arrived: isLanding(before.hash) || before.arrived }));
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  if (isLanding(hash)) return <Landing screen={hash} />;
  return <Suspense fallback={opening}><App arrived={arrived} /></Suspense>;
}
const isLanding = (hash) => !hash || SCREENS.includes(hash);

createRoot(document.getElementById('root')).render(<Triveni />);
