'use client';
import { useEffect, useState } from 'react';
import { errorHint } from '@/lib/errorHints';
import { api } from './api';

interface Log { id: number; at: string; type: string; automation: string | null; username: string | null; detail: string | null }

const LABEL: Record<string, string> = {
  comment: 'Comment', dm: 'DM', story_reply: 'Story reply', public_reply: 'Public reply', opening_sent: 'Opening DM',
  follow_ask: 'Asked to follow', link_sent: 'Link sent', skipped: 'Skipped', no_match: 'No match', error: 'Error',
  connected: 'Connected', token_refreshed: 'Token refreshed', click: 'Link clicked', manual_reply: 'You replied', email_ask: 'Asked for email', lead: 'New lead', manual_dm: 'You sent a DM', published: 'Post published', welcome: 'Welcome sent', ice_breaker: 'Ice breaker answered', ai_sort: 'AI sorted comments', ai_summary: 'AI summarized a post', ai_draft: 'AI drafted a reply',
};

export default function Activity() {
  const [logs, setLogs] = useState<Log[] | null>(null);
  const load = () => api<Log[]>('/logs').then(setLogs);
  useEffect(() => { load(); }, []);

  return (
    <>
      <div className="row-between head">
        <h1>Activity</h1>
        <button onClick={load}>Refresh</button>
      </div>
      <div className="card">
        <table className="log">
          <thead><tr><th>When</th><th>Event</th><th>Automation</th><th>Person</th><th>Details</th></tr></thead>
          <tbody>
            {logs === null && <tr><td colSpan={5} className="muted">Loading…</td></tr>}
            {logs?.length === 0 && <tr><td colSpan={5} className="muted">Nothing yet. Comment on one of your posts from another account to test.</td></tr>}
            {logs?.map((l) => (
              <tr key={l.id}>
                <td>{new Date(l.at).toLocaleString()}</td>
                <td><span className={`ev ${l.type}`}>{LABEL[l.type] || l.type}</span></td>
                <td>{l.automation}</td>
                <td>{l.username && (/^\d+$/.test(l.username) ? l.username : '@' + l.username)}</td>
                <td>
                  {l.detail}
                  {l.type === 'error' && errorHint(l.detail) && <div className="hint fix">💡 {errorHint(l.detail)}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
