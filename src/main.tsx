import { initViewport } from './scene/viewportRenderer';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './ui/style.css';

void initViewport().then(()=>createRoot(document.getElementById('root')!).render(<App />)).catch(()=>{document.getElementById('root')!.textContent='GPU başlatılamadı. Donanım hızlandırmasını kontrol edin.';});

