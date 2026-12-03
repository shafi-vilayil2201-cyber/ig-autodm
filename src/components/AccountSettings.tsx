'use client';
import { useState } from 'react';
import type { Status } from '@/lib/status';
import { api, toast } from './api';

export default function AccountSettings({ status: s, refresh }: { status: Status; refresh: () => Promise<void> }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState('');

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
            <button className="danger" onClick={disconnect}>Disconnect</button>
          </div>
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
