import { useEffect, useState } from 'react';
import { ApiService } from '../apiService.js';
import LecturerView from './LecturerView';
import ReceptionView from './ReceptionView';

interface DashboardProps {
  onLogout: () => void;
}

const ROLE_LABELS: Record<string, string> = {
  wykladowca: 'Wykładowca',
  portiernia: 'Portiernia',
  admin: 'Administrator',
};

export default function Dashboard({ onLogout }: DashboardProps) {
  const [role, setRole] = useState(
    () => localStorage.getItem('classSpaceUserRole') || 'wykladowca',
  );
  const [userName, setUserName] = useState(
    () => localStorage.getItem('classSpaceUserName') || 'Użytkownik',
  );
  const [theme, setTheme] = useState<'light' | 'dark'>(
    () => (localStorage.getItem('classSpaceTheme') as 'light' | 'dark') || 'light',
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('classSpaceTheme', theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    ApiService.fetchMe()
      .then((user) => {
        if (!active) return;
        setRole(user.role);
        setUserName(user.name);
      })
      .catch(() => {
        if (active) {
          onLogout();
        }
      });
    return () => {
      active = false;
    };
  }, [onLogout]);

  const handleLogout = async () => {
    await ApiService.logout();
    onLogout();
  };

  const handleLogoutAll = async () => {
    await ApiService.logoutAll();
    onLogout();
  };

  return (
    <div id="app-page">
      <div className="container">
        <header className="header app-header">
          <div>
            <h1>ClassSpace – {userName}</h1>
            <p className="subtitle">
              Uniwersytet WSB Merito Gdynia (Budynek TO) &middot; Rola:{' '}
              <strong>{ROLE_LABELS[role] || role}</strong>
            </p>
          </div>
          <div className="header-actions">
            <div className="theme-switcher" role="group" aria-label="Wybór motywu">
              <button
                type="button"
                className={`btn btn-sm ${theme === 'light' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setTheme('light')}
                aria-pressed={theme === 'light'}
              >
                Jasny
              </button>
              <button
                type="button"
                className={`btn btn-sm ${theme === 'dark' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setTheme('dark')}
                aria-pressed={theme === 'dark'}
              >
                Ciemny
              </button>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => void handleLogoutAll()}
              title="Unieważnia sesję na wszystkich urządzeniach"
            >
              Wyloguj wszędzie
            </button>
            <button
              type="button"
              className="btn btn-danger-outline btn-sm"
              onClick={() => void handleLogout()}
            >
              Wyloguj
            </button>
          </div>
        </header>

        <main id="main-content">
          {role === 'wykladowca' && <LecturerView />}
          {(role === 'portiernia' || role === 'admin') && (
            <ReceptionView role={role} />
          )}
          {!['wykladowca', 'portiernia', 'admin'].includes(role) && (
            <div className="alert alert-danger" role="alert">
              Brak uprawnień do wyświetlenia systemu.
            </div>
          )}
        </main>
      </div>
    </div>
  );
}