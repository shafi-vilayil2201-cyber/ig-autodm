'use client';
import { useEffect, useState } from 'react';
import { api, toast } from './api';

interface Reply { text: string; button?: string; url?: string }
interface WelcomeSetting { welcome: Reply & { enabled: boolean }; iceBreakers: (Reply & { question: string })[]; syncedAt?: string; syncError?: string }

function ReplyFields({ r, onChange, label }: { r: Reply; onChange: (r: Reply) => void; label: string }) {
  return (
    <>
      <textarea rows={2} maxLength={640} value={r.text} onChange={(e) => onChange({ ...r, text: e.target.value })} placeholder="Your answer… ({username} works too)" aria-label={`${label} text`} />
      <div className="row">
        <input className="w40" maxLength={20} value={r.button ?? ''} onChange={(e) => onChange({ ...r, button: e.target.value })} placeholder="Button (optional)" aria-label={`${label} button`} />
        <input type="url" value={r.url ?? ''} onChange={(e) => onChange({ ...r, url: e.target.value })} placeholder="https://link (optional)" aria-label={`${label} link`} />
      </div>
    </>
  );
}

export default function Welcome() {
  const [w, setW] = useState<WelcomeSetting | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { api<WelcomeSetting>('/welcome').then(setW).catch(() => setW(null)); }, []);
  if (!w) return null;

  const setIb = (i: number, v: WelcomeSetting['iceBreakers'][number]) => setW({ ...w, iceBreakers: w.iceBreakers.map((b, j) => (j === i ? v : b)) });

  async function save() {
    setBusy(true);
    setError('');
    try {
      const r = await api<WelcomeSetting>('/welcome', { body: { welcome: w!.welcome, iceBreakers: w!.iceBreakers } });
      setW(r);
      toast(r.syncError ? 'Saved, but Instagram didn’t accept the ice breakers' : 'Saved');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card welcome">
      <h2>Welcome message &amp; ice breakers</h2>
      <p className="muted">For people who DM you directly. Automations still win when a message matches one.</p>

      <div className="step">
        <div className="step-head">
          Welcome message
          <label className="switch"><input type="checkbox" checked={w.welcome.enabled} onChange={(e) => setW({ ...w, welcome: { ...w.welcome, enabled: e.target.checked } })} aria-label="Welcome message" /><span /></label>
        </div>
        <p className="hint" style={{ marginTop: 0 }}>Sent once to each person the first time they DM you, if no automation answers.</p>
        {w.welcome.enabled && <ReplyFields r={w.welcome} label="Welcome" onChange={(r) => setW({ ...w, welcome: { ...w.welcome, ...r } })} />}
      </div>

      <div className="step">
        <div className="step-head">Ice breakers <span className="hint" style={{ margin: 0 }}>{w.iceBreakers.length}/4</span></div>
        <p className="hint" style={{ marginTop: 0 }}>Question buttons people see when they open a new chat with you. Each one gets your answer automatically.</p>
        {w.iceBreakers.map((b, i) => (
          <div key={i} className="ib">
            <div className="row">
              <input maxLength={80} value={b.question} onChange={(e) => setIb(i, { ...b, question: e.target.value })} placeholder="Question, e.g. How do I get the free guide?" aria-label={`Ice breaker ${i + 1} question`} />
              <button type="button" className="link" onClick={() => setW({ ...w, iceBreakers: w.iceBreakers.filter((_, j) => j !== i) })}>Remove</button>
            </div>
            <ReplyFields r={b} label={`Ice breaker ${i + 1}`} onChange={(r) => setIb(i, { ...b, ...r })} />
          </div>
        ))}
        {w.iceBreakers.length < 4 && (
          <div><button type="button" onClick={() => setW({ ...w, iceBreakers: [...w.iceBreakers, { question: '', text: '' }] })}>+ Add ice breaker</button></div>
        )}
        {w.syncError && <p className="error">Instagram didn’t accept the ice breakers: {w.syncError}</p>}
        {w.syncedAt && !w.syncError && <p className="hint">Live on Instagram since {new Date(w.syncedAt).toLocaleString()}.</p>}
      </div>

      {error && <p className="error">{error}</p>}
      <div><button className="primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
    </div>
  );
}
