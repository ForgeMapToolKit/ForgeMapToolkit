import './ipc/dev-shim.js'; // must stay first — sets up window.electronAPI for browser preview
import React from 'react';
import ReactDOM from 'react-dom/client';
import ForgeMapToolkit from './app/ForgeMapToolkit.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ForgeMapToolkit />
  </React.StrictMode>,
);
