import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (navigator.userAgent.includes('Electron/')) document.documentElement.classList.add('desktop-host');

createRoot(document.getElementById('root')!).render(<App />);
