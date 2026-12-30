import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import './i18n'; // must load before any component calls useTranslation()
import './index.css';
import { App } from './App';
import { ScreenCrash } from './components/ScreenCrash';
import { requestPersistentStorage } from './lib/storage';
import { startConnectivityMonitor } from './lib/connectivity';
import { startSync } from './lib/sync';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element in index.html');

createRoot(rootElement).render(
  <StrictMode>
    <BrowserRouter>
      <ScreenCrash>
        <App />
      </ScreenCrash>
    </BrowserRouter>
  </StrictMode>,
);

void requestPersistentStorage();
startConnectivityMonitor();
startSync();
