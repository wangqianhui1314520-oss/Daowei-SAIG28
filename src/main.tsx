import { createRoot } from 'react-dom/client';

import App from './App';
import { initTheme } from './theme';
import './theme.css';
import './dw/site.css';

initTheme();
createRoot(document.getElementById('root')!).render(<App />);
