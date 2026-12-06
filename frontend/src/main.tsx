import { createRoot } from 'react-dom/client';
import '@patternfly/react-core/dist/styles/base-no-reset.css';
import './styles/dashboard.css';
import { App } from './app/App';
createRoot(document.getElementById('root')!).render(<App />);
