import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { applyTheme, readPref } from './theme';

applyTheme(readPref()); // antes de pintar, para que no parpadee

createRoot(document.getElementById('root')!).render(<StrictMode><App/></StrictMode>);
