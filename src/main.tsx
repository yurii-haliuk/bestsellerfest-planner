import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AuthProvider } from './auth';
import { NavProvider } from './nav';
import { StoreProvider } from './store';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthProvider>
      <NavProvider>
        <StoreProvider>
          <App />
        </StoreProvider>
      </NavProvider>
    </AuthProvider>
  </React.StrictMode>,
);
