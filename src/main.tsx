import { createRoot } from 'react-dom/client';
import { CloudApp } from './components/cloud/CloudApp.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<CloudApp />);
