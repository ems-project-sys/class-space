import { useEffect, useState } from 'react';
import { ApiService } from './apiService.js';
import AuthPage from './components/AuthPage';
import Dashboard from './components/Dashboard';

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(() =>
    Boolean(
      localStorage.getItem('classSpaceUserName') &&
        localStorage.getItem('classSpaceAccessToken'),
    ),
  );

  useEffect(() => {
    const savedTheme = localStorage.getItem('classSpaceTheme') || 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);

    const handleUnauthorized = () => setIsAuthenticated(false);
    window.addEventListener('classspace:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('classspace:unauthorized', handleUnauthorized);
    };
  }, []);

  if (!isAuthenticated) {
    return <AuthPage onLoginSuccess={() => setIsAuthenticated(true)} />;
  }

  return (
    <Dashboard
      onLogout={() => {
        ApiService.clearSession();
        setIsAuthenticated(false);
      }}
    />
  );
}

export default App;