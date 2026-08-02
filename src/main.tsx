import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AuthProvider } from './auth';
import { StoreProvider } from './store';
import { Top20Provider } from './top20';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthProvider>
      <StoreProvider>
        <Top20Provider>
          <App />
        </Top20Provider>
      </StoreProvider>
    </AuthProvider>
  </React.StrictMode>,
);
