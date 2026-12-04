'use client';
import { useEffect, useState } from 'react';
import { api, toast } from './api';

interface Lead { id: number; email: string; username: string | null; automation: string; mediaId: string | null; createdAt: string }

export default function Leads() {
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const load = () => api<Lead[]>('/leads').then(setLeads);
  useEffect(() => { load(); }, []);

  async function remove(l: Lead) {
    if (!confirm(`Delete ${l.email}? This can’t be undone.`)) return;
    await api(`/leads/${l.id}`, { method: 'DELETE' });
    toast('Lead deleted');
    load();
  }

  return (
    <>
      <div className="row-between head">
        <div>
          <h1>Leads</h1>
          <p className="muted">Email addresses people sent you in DMs to get a link. Turn on “Ask for their email first” in an automation to collect them.</p>
        </div>
        <a className="btn-link" href="/api/leads/export" download>Export CSV</a>
      </div>
      <div className="card">
        <table className="log">
          <thead><tr><th>Email</th><th>Instagram</th><th>Automation</th><th>When</th><th /></tr></thead>
          <tbody>
            {leads === null && <tr><td colSpan={5} className="muted">Loading…</td></tr>}
            {leads?.length === 0 && <tr><td colSpan={5} className="muted">No leads yet.</td></tr>}
            {leads?.map((l) => (
              <tr key={l.id}>
                <td><b>{l.email}</b></td>
                <td>{l.username ? '@' + l.username : '–'}</td>
                <td>{l.automation}</td>
                <td>{new Date(l.createdAt).toLocaleString()}</td>
                <td><button className="link" onClick={() => remove(l)} aria-label={`Delete ${l.email}`}>Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">Only email people who asked for it, and honour deletion requests. Your privacy page tells people how to ask.</p>
    </>
  );
}
