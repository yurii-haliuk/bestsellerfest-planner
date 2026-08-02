import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { StoreProvider } from './store';
import { Top20Provider } from './top20';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <StoreProvider>
      <Top20Provider>
        <App />
      </Top20Provider>
    </StoreProvider>
  </React.StrictMode>,
);
