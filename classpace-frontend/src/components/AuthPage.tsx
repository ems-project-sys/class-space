import { useEffect, useState, type FormEvent } from 'react';
import { ApiService, type SsoConfigResponse } from '../apiService.js';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

const getErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

export default function AuthPage({ onLoginSuccess }: { onLoginSuccess: () => void }) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [ssoConfig, setSsoConfig] = useState<SsoConfigResponse | null>(null);
  const [alertMsg, setAlertMsg] = useState<{
    text: string;
    type: 'success' | 'danger' | 'info';
  } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tokenFromUrl = params.get('resetToken');
    const ssoCode = params.get('code');

    if (tokenFromUrl) {
      setResetToken(tokenFromUrl);
      setMode('reset');
      window.history.replaceState({}, '', window.location.pathname);
    }

    if (ssoCode) {
      window.history.replaceState({}, '', window.location.pathname);
      setIsSubmitting(true);
      ApiService.exchangeSsoCode(ssoCode)
        .then(() => {
          setAlertMsg({
            text: 'Zalogowano przez uczelniany system SSO. Przekierowywanie...',
            type: 'success',
          });
          setTimeout(() => onLoginSuccess(), 400);
        })
        .catch((error: unknown) => {
          setAlertMsg({
            text: getErrorMessage(error, 'Logowanie SSO nie powiodło się.'),
            type: 'danger',
          });
        })
        .finally(() => setIsSubmitting(false));
    }

    ApiService.getSsoConfig()
      .then((cfg) => setSsoConfig(cfg))
      .catch(() => setSsoConfig({ enabled: false, providerName: 'WSB Merito (Microsoft 365)' }));
  }, [onLoginSuccess]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setAlertMsg(null);
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setAlertMsg(null);
    try {
      await ApiService.loginUser(email.trim(), password);
      setAlertMsg({ text: 'Logowanie udane. Przekierowywanie...', type: 'success' });
      setTimeout(() => onLoginSuccess(), 350);
    } catch (error: unknown) {
      setAlertMsg({
        text: getErrorMessage(error, 'Nie udało się zalogować.'),
        type: 'danger',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setAlertMsg(null);

    if (password !== confirmPassword) {
      setAlertMsg({ text: 'Hasła nie są identyczne.', type: 'danger' });
      return;
    }

    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(password)) {
      setAlertMsg({
        text: 'Hasło musi mieć minimum 8 znaków oraz zawierać co najmniej jedną literę i jedną cyfrę.',
        type: 'danger',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      await ApiService.registerUser(name.trim(), email.trim(), password);
      setAlertMsg({ text: 'Konto utworzone. Logowanie...', type: 'success' });
      setTimeout(() => onLoginSuccess(), 350);
    } catch (error: unknown) {
      setAlertMsg({
        text: getErrorMessage(error, 'Wystąpił błąd rejestracji.'),
        type: 'danger',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setAlertMsg(null);
    try {
      const res = await ApiService.requestPasswordReset(email.trim());
      if (res.devResetToken) {
        setResetToken(res.devResetToken);
        setMode('reset');
        setAlertMsg({
          text: `${res.message} (Tryb lokalny bez SMTP: kod resetu został automatycznie wpisany poniżej).`,
          type: 'info',
        });
      } else {
        setAlertMsg({ text: res.message, type: 'success' });
      }
    } catch (error: unknown) {
      setAlertMsg({
        text: getErrorMessage(error, 'Nie udało się wysłać żądania resetu hasła.'),
        type: 'danger',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    setAlertMsg(null);
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(newPassword)) {
      setAlertMsg({
        text: 'Nowe hasło musi mieć minimum 8 znaków, w tym literę i cyfrę.',
        type: 'danger',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await ApiService.resetPassword(resetToken.trim(), newPassword);
      setNewPassword('');
      setResetToken('');
      setMode('login');
      setAlertMsg({ text: res.message, type: 'success' });
    } catch (error: unknown) {
      setAlertMsg({
        text: getErrorMessage(error, 'Nie udało się zmienić hasła.'),
        type: 'danger',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSsoClick = () => {
    if (ssoConfig?.enabled && ssoConfig.authorizationUrl) {
      window.location.href = ssoConfig.authorizationUrl;
      return;
    }
    setAlertMsg({
      text: 'Logowanie uczelniane SSO (Microsoft 365 / OIDC) jest gotowe po stronie API — wymaga wpisania zmiennych SSO_* w pliku .env przy wdrożeniu na uczelni.',
      type: 'info',
    });
  };

  return (
    <main id="main-content" className="login-page">
      <div className="auth-card">
        <div className="auth-header">
          <h1>ClassSpace</h1>
          <p>Uniwersytet WSB Merito Gdynia – Budynek TO</p>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Tryb uwierzytelniania">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`tab-btn ${mode === 'login' ? 'active' : ''}`}
            onClick={() => switchMode('login')}
          >
            Logowanie
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`tab-btn ${mode === 'register' ? 'active' : ''}`}
            onClick={() => switchMode('register')}
          >
            Rejestracja
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'forgot' || mode === 'reset'}
            className={`tab-btn ${mode === 'forgot' || mode === 'reset' ? 'active' : ''}`}
            onClick={() => switchMode('forgot')}
          >
            Reset hasła
          </button>
        </div>

        {alertMsg && (
          <div
            className={`alert alert-${alertMsg.type}`}
            role={alertMsg.type === 'danger' ? 'alert' : 'status'}
            aria-live={alertMsg.type === 'danger' ? 'assertive' : 'polite'}
          >
            {alertMsg.text}
          </div>
        )}

        {mode === 'login' && (
          <form className="auth-form" onSubmit={handleLogin}>
            <div className="input-group">
              <label htmlFor="login-email">Adres e-mail</label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="input-group">
              <label htmlFor="login-password">Hasło</label>
              <div className="password-field">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? 'Ukryj' : 'Pokaż'}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={isSubmitting}>
              {isSubmitting ? 'Logowanie...' : 'Zaloguj się'}
            </button>

            <div className="auth-divider">
              <span>lub</span>
            </div>

            <button
              type="button"
              className="btn btn-outline btn-full"
              onClick={handleSsoClick}
              disabled={isSubmitting}
            >
              Zaloguj przez {ssoConfig?.providerName || 'WSB Merito SSO'}
            </button>
          </form>
        )}

        {mode === 'register' && (
          <form className="auth-form" onSubmit={handleRegister}>
            <div className="input-group">
              <label htmlFor="reg-name">Imię i nazwisko</label>
              <input
                id="reg-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                minLength={2}
                required
              />
            </div>

            <div className="input-group">
              <label htmlFor="reg-email">Adres e-mail</label>
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="input-group">
              <label htmlFor="reg-password">Hasło (min. 8 znaków, litera + cyfra)</label>
              <input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
              />
            </div>

            <div className="input-group">
              <label htmlFor="reg-confirm">Powtórz hasło</label>
              <input
                id="reg-confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={8}
                required
              />
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={isSubmitting}>
              {isSubmitting ? 'Tworzenie konta...' : 'Utwórz konto'}
            </button>
          </form>
        )}

        {mode === 'forgot' && (
          <form className="auth-form" onSubmit={handleForgotPassword}>
            <p className="helper-text">
              Podaj swój adres e-mail. Wyślemy jednorazowy link/kod ważny przez 15 minut.
            </p>
            <div className="input-group">
              <label htmlFor="forgot-email">Adres e-mail</label>
              <input
                id="forgot-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary btn-full" disabled={isSubmitting}>
              {isSubmitting ? 'Wysyłanie...' : 'Wyślij instrukcję resetu'}
            </button>
            <button
              type="button"
              className="btn-link auth-secondary-link"
              onClick={() => switchMode('reset')}
            >
              Mam już kod resetu – ustaw nowe hasło
            </button>
          </form>
        )}

        {mode === 'reset' && (
          <form className="auth-form" onSubmit={handleResetPassword}>
            <div className="input-group">
              <label htmlFor="reset-token">Kod resetu z wiadomości e-mail</label>
              <input
                id="reset-token"
                type="text"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                required
              />
            </div>
            <div className="input-group">
              <label htmlFor="reset-password">Nowe hasło (min. 8 znaków, litera + cyfra)</label>
              <input
                id="reset-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={8}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary btn-full" disabled={isSubmitting}>
              {isSubmitting ? 'Zapisywanie...' : 'Zmień hasło'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}