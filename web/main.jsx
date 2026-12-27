import { createRoot } from 'react-dom/client';
import '@fontsource/mukta/latin-400.css';
import '@fontsource/mukta/latin-600.css';
import '@fontsource/mukta/latin-700.css';
import '@fontsource/mukta/latin-ext-400.css';
import '@fontsource/mukta/latin-ext-700.css';
import '@fontsource/mukta/devanagari-400.css';
import '@fontsource/mukta/devanagari-600.css';
import './styles.css';
import { App } from './App.jsx';

createRoot(document.getElementById('root')).render(<App />);
