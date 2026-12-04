'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, toast } from './api';

interface Thread { id: string; updated: string; user: { id: string; username?: string } | null; last: { text: string; fromMe: boolean; at: string } | null }
interface Msg { id: string; text: string; at: string; fromMe: boolean }
interface ThreadDetail { id: string; user: { id: string; username?: string } | null; messages: Msg[]; windowOpen: boolean }

const time = (iso: string) => {
  const d = new Date(iso);
  return Date.now() - d.getTime() < 86400e3 ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString();
};

export default function Inbox() {
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(() => {
    setError('');
    api<{ threads: Thread[] }>('/inbox').then((r) => setThreads(r.threads)).catch((e) => { setThreads([]); setError((e as Error).message); });
  }, []);
  useEffect(load, [load]);

  return (
    <>
      <div className="row-between head">
        <div>
          <h1>Inbox</h1>
          <p className="muted">Your Instagram DMs. You can reply within 24 hours of someone’s last message (Instagram’s rule).</p>
        </div>
        <button onClick={load}>Refresh</button>
      </div>
      {error && <p className="error">{error}</p>}
      <div className={`inbox ${openId ? 'has-open' : ''}`}>
        <div className="threads card">
          {threads === null && <p className="muted">Loading…</p>}
          {threads?.length === 0 && !error && <p className="muted">No conversations yet.</p>}
          {threads?.map((t) => (
            <button key={t.id} className={`thread ${openId === t.id ? 'on' : ''}`} onClick={() => setOpenId(t.id)}>
              <div className="pc-avatar">{(t.user?.username || '?').slice(0, 1).toUpperCase()}</div>
              <div className="thread-body">
                <div className="row-between"><b>{t.user?.username ? '@' + t.user.username : 'Instagram user'}</b><span className="hint">{time(t.updated)}</span></div>
                <div className="thread-last">{t.last ? (t.last.fromMe ? 'You: ' : '') + (t.last.text || '📎 attachment') : ''}</div>
              </div>
            </button>
          ))}
        </div>
        <div className="thread-view card">
          {openId ? <ThreadView id={openId} onBack={() => setOpenId(null)} onSent={load} /> : <p className="muted">Pick a conversation.</p>}
        </div>
      </div>
    </>
  );
}

function ThreadView({ id, onBack, onSent }: { id: string; onBack: () => void; onSent: () => void }) {
  const [t, setT] = useState<ThreadDetail | null>(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    setError('');
    api<ThreadDetail>(`/inbox/${encodeURIComponent(id)}`).then(setT).catch((e) => setError((e as Error).message));
  }, [id]);
  useEffect(() => { setT(null); load(); }, [load]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [t]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!t?.user) return;
    setBusy(true);
    try {
      await api(`/inbox/${encodeURIComponent(id)}`, { body: { userId: t.user.id, username: t.user.username, text } });
      setText('');
      toast('Sent');
      load();
      onSent();
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p className="error">{error}</p>;
  if (!t) return <p className="muted">Loading…</p>;
  return (
    <div className="thread-inner">
      <div className="row-between thread-head">
        <button className="link back-mobile" onClick={onBack}>←</button>
        <b>{t.user?.username ? '@' + t.user.username : 'Instagram user'}</b>
        <button className="link" onClick={load}>Refresh</button>
      </div>
      <div className="msgs">
        {t.messages.map((m) => (
          <div key={m.id} className={`bubble ${m.fromMe ? 'me' : ''}`} title={new Date(m.at).toLocaleString()}>{m.text || '📎 attachment'}</div>
        ))}
        <div ref={end} />
      </div>
      {t.windowOpen ? (
        <form className="row" onSubmit={send}>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Write a reply…" aria-label="Reply" />
          <button className="primary" disabled={busy || !text.trim()}>{busy ? 'Sending…' : 'Send'}</button>
        </form>
      ) : (
        <p className="hint">Their last message is more than 24 hours old, so Instagram doesn’t allow replying from here. Reply in the Instagram app.</p>
      )}
    </div>
  );
}
