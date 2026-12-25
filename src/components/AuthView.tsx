import { useState, type FormEvent } from 'react';
import { MIN_PASSWORD, useAuth } from '../auth';

export function AuthView({ joinPending, onDone }: { joinPending: boolean; onDone: () => void }) {
  const { signIn, signUp, resetPassword, recoveryMode, setNewPassword } = useAuth();
  const [mode, setMode] = useState<'in' | 'up'>(joinPending ? 'up' : 'in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      let err: string | null;
      if (recoveryMode) err = await setNewPassword(password);
      else if (mode === 'up') {
        if (name.trim().length < 1) {
          setMsg('Вкажіть ім’я — його бачитимуть у групі.');
          return;
        }
        err = await signUp(email.trim(), password, name.trim());
      } else err = await signIn(email.trim(), password);
      if (err) setMsg(err);
      else onDone();
    } finally {
      setBusy(false);
    }
  };

  if (recoveryMode) {
    return (
      <div className="auth">
        <form className="auth__card" onSubmit={submit}>
          <h2>Новий пароль</h2>
          <input
            type="password"
            placeholder={`Новий пароль (мін. ${MIN_PASSWORD} символів)`}
            aria-label="Новий пароль"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={MIN_PASSWORD}
            autoComplete="new-password"
          />
          <button className="btn btn--primary" disabled={busy}>
            Зберегти пароль
          </button>
          {msg && <p className="auth__msg" role="alert">{msg}</p>}
        </form>
      </div>
    );
  }

  return (
    <div className="auth">
      <form className="auth__card" onSubmit={submit}>
        <h2>{mode === 'in' ? 'Вхід' : 'Реєстрація'}</h2>
        {joinPending && (
          <p className="auth__join-hint">
            Вас запросили в групу. {mode === 'in' ? 'Увійдіть' : 'Зареєструйтесь'} — і ви
            приєднаєтесь автоматично.
          </p>
        )}
        {mode === 'up' && (
          <input
            type="text"
            placeholder="Ім’я (бачитиме група)"
            aria-label="Ім’я"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            autoComplete="nickname"
          />
        )}
        <input
          type="email"
          placeholder="Email"
          aria-label="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="email"
        />
        <input
          type="password"
          placeholder={mode === 'up' ? `Пароль (мін. ${MIN_PASSWORD} символів)` : 'Пароль'}
          aria-label="Пароль"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={mode === 'up' ? MIN_PASSWORD : 6}
          autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
        />
        <button className="btn btn--primary" disabled={busy}>
          {mode === 'in' ? 'Увійти' : 'Зареєструватися'}
        </button>
        <div className="auth__links">
          {mode === 'in' ? (
            <>
              <button type="button" className="link-btn" onClick={() => setMode('up')}>
                Немає акаунта? Реєстрація
              </button>
              <button
                type="button"
                className="link-btn"
                onClick={async () => {
                  if (!email.trim()) {
                    setMsg('Впишіть email вище — і натисніть ще раз.');
                    return;
                  }
                  setMsg(await resetPassword(email.trim()));
                }}
              >
                Забули пароль?
              </button>
            </>
          ) : (
            <button type="button" className="link-btn" onClick={() => setMode('in')}>
              Уже є акаунт? Вхід
            </button>
          )}
        </div>
        {msg && <p className="auth__msg" role="alert">{msg}</p>}
        <p className="auth__note">
          Акаунт потрібен, щоб план зберігався онлайн, і для груп. Те, що ви вже оцінили в цьому
          браузері, перейде в акаунт. Без акаунта все працює локально.
        </p>
      </form>
    </div>
  );
}
