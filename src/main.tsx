import { initViewport } from './scene/viewportRenderer';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { replaceFieldMessages } from './ui/messages';
import './ui/style.css';

replaceFieldMessages();

void initViewport().then(()=>createRoot(document.getElementById('root')!).render(<App />)).catch(()=>{document.getElementById('root')!.textContent='GPU başlatılamadı. Donanım hızlandırmasını kontrol edin.';});

