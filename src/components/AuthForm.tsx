'use client';
import { Wordmark } from './Logo';
import { useState } from 'react';
import { api } from './api';

export default function AuthForm({ mode }: { mode: 'setup' | 'login' }) {
  const [secret, setSecret] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (mode === 'setup' && password !== confirm) return setError('The two passwords don’t match.');
    setBusy(true);
    try {
      await api(mode === 'setup' ? '/auth/setup' : '/auth/login', { body: mode === 'setup' ? { secret, password } : { password } });
      window.location.href = '/';
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <div className="card">
        <div className="brand"><Wordmark /></div>
        {mode === 'setup' ? (
          <>
            <h2>Welcome! Let’s secure your Polichu</h2>
            <p className="muted">
              Prove this server is yours by pasting its <code>SECRET_KEY</code>, then choose the password you’ll use to log in.
            </p>
          </>
        ) : (
          <h2>Log in</h2>
        )}
        <form onSubmit={submit}>
          {mode === 'setup' && (
            <label>
              SECRET_KEY
              <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" required />
              <span className="hint">The value you set when deploying (on your computer: <code>.env.local</code>). Vercel hides sensitive values, so use your saved copy.</span>
            </label>
          )}
          <label>
            {mode === 'setup' ? 'Choose a password' : 'Password'}
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'setup' ? 'new-password' : 'current-password'} minLength={mode === 'setup' ? 10 : undefined} required autoFocus={mode === 'login'} />
          </label>
          {mode === 'setup' && (
            <label>
              Repeat password
              <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
            </label>
          )}
          {error && <div className="error" role="alert">{error}</div>}
          <button className="primary" disabled={busy}>{busy ? 'One moment…' : mode === 'setup' ? 'Create password' : 'Log in'}</button>
        </form>
      </div>
    </div>
  );
}
