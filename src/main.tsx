import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {initManifoldKernel} from './engine/manifoldKernel';

if (navigator.userAgent.includes('Electron/')) document.documentElement.classList.add('desktop-host');

void initManifoldKernel().finally(() => {
  createRoot(document.getElementById('root')!).render(<App />);
});
