'use client';
import { useState } from 'react';
import type { Check } from '@/lib/instagram';
import type { Status } from '@/lib/status';
import { api, toast } from './api';

export default function AccountSettings({ status: s, refresh }: { status: Status; refresh: () => Promise<void> }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState('');
  const [diag, setDiag] = useState<{ login: string; checks: Check[] } | null>(null);
  const [diagBusy, setDiagBusy] = useState(false);

  async function runDiagnostics() {
    setDiagBusy(true);
    try {
      setDiag(await api('/instagram/diagnose', { body: {} }));
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setDiagBusy(false);
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    try {
      await api('/auth/password', { body: { current, next } });
      setCurrent('');
      setNext('');
      toast('Password changed. Other browsers were logged out.');
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  async function disconnect() {
    if (!confirm('Disconnect Instagram? Automations stop until you reconnect.')) return;
    await api('/instagram/disconnect', { body: {} });
    await refresh();
  }

  async function resubscribe() {
    try {
      await api('/instagram/subscribe', { body: {} });
      toast('Webhooks subscribed');
    } catch (e) {
      alert((e as Error).message);
    }
  }

  return (
    <div style={{ marginTop: 28 }}>
      <h2>Account</h2>
      {s.account && (
        <div className="card">
          <h3>Instagram</h3>
          <p>
            Connected as <b>@{s.account.username}</b>.{' '}
            {s.account.login === 'unified'
              ? 'Unified login token (doesn’t expire).'
              : <>Token last refreshed {new Date(s.account.tokenRefreshedAt).toLocaleDateString()}
                {s.cronEnabled ? ' (refreshed daily).' : ' (refreshed automatically while comments come in).'}</>}
          </p>
          <div className="row">
            <button onClick={resubscribe}>Re-subscribe webhooks</button>
            <button onClick={runDiagnostics} disabled={diagBusy}>{diagBusy ? 'Checking…' : 'Run diagnostics'}</button>
            <button className="danger" onClick={disconnect}>Disconnect</button>
          </div>
          {diag && (
            <div className="diag">
              <p className="hint">What Meta reports ({diag.login === 'unified' ? 'Unified login' : 'Instagram login'}). Share this when asking for help; it contains no tokens.</p>
              {diag.checks.map((c) => (
                <div key={c.check}>
                  <b>{c.ok ? '✓' : '✗'} {c.check}</b>
                  <pre>{typeof c.result === 'string' ? c.result : JSON.stringify(c.result, null, 2)}</pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="card">
        <h3>Change password</h3>
        <form className="stack" onSubmit={changePassword} style={{ maxWidth: 420 }}>
          <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="Current password" autoComplete="current-password" aria-label="Current password" required />
          <input type="password" value={next} onChange={(e) => setNext(e.target.value)} placeholder="New password (10+ characters)" autoComplete="new-password" minLength={10} aria-label="New password" required />
          {msg && <p className="error">{msg}</p>}
          <div><button className="primary">Change password</button></div>
        </form>
      </div>
    </div>
  );
}
