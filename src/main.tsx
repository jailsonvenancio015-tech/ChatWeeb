import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import NuvemApp from './components/nuvem/NuvemApp.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NuvemApp />
  </StrictMode>
);
