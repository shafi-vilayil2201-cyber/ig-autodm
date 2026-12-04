'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, toast } from './api';

interface Scheduled {
  id: string; kind: 'image' | 'reel'; mediaUrl: string; caption: string; publishAt: string;
  status: 'scheduled' | 'processing' | 'published' | 'failed'; permalink: string | null; error: string | null;
}

const STATUS: Record<Scheduled['status'], string> = { scheduled: 'Scheduled', processing: 'Processing…', published: 'Published', failed: 'Failed' };
const pill = (s: Scheduled['status']) => (s === 'published' ? 'ok' : s === 'failed' ? 'bad' : 'dim');

/** datetime-local value for "in one hour", in the browser's time zone. */
function inAnHour() {
  const d = new Date(Date.now() + 3600e3);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export default function Scheduler() {
  const [items, setItems] = useState<Scheduled[] | null>(null);
  const [kind, setKind] = useState<'image' | 'reel'>('image');
  const [mediaUrl, setMediaUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [when, setWhen] = useState(inAnHour);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(() => { api<Scheduled[]>('/schedule').then(setItems).catch((e) => setError((e as Error).message)); }, []);
  useEffect(load, [load]);

  async function submit(now: boolean) {
    setBusy(now ? 'now' : 'later');
    setError('');
    try {
      const r = await api<Scheduled>('/schedule', { body: { kind, mediaUrl, caption, publishAt: new Date(when).toISOString(), now } });
      setMediaUrl('');
      setCaption('');
      toast(r.status === 'published' ? 'Published 🎉' : r.status === 'failed' ? 'Instagram rejected it, see below' : now ? 'Processing, it will publish in a few minutes' : 'Scheduled');
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function remove(s: Scheduled) {
    if (!confirm(s.status === 'failed' ? 'Remove this failed post from the list?' : 'Cancel this scheduled post?')) return;
    await api(`/schedule/${s.id}`, { method: 'DELETE' });
    load();
  }

  return (
    <>
      <div className="row-between head">
        <div>
          <h1>Scheduler</h1>
          <p className="muted">Schedule image posts and reels. Instagram fetches the file from a public link when it’s time to publish.</p>
        </div>
        <button onClick={load}>Refresh</button>
      </div>

      <form className="card stack" onSubmit={(e) => { e.preventDefault(); submit(false); }} style={{ maxWidth: 720 }}>
        <div className="seg" role="radiogroup" aria-label="Type">
          {(['image', 'reel'] as const).map((k) => (
            <button type="button" key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {k === 'image' ? 'Image post' : 'Reel'}
            </button>
          ))}
        </div>
        <input type="url" required value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} aria-label="Media URL"
          placeholder={kind === 'image' ? 'https://… public link to a JPEG image' : 'https://… public link to an MP4 video (9:16, up to 15 min)'} />
        <textarea rows={4} maxLength={2200} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption, hashtags… (tip: “Comment LINK and I’ll DM you”)" aria-label="Caption" />
        <div className="hint" style={{ marginTop: -6 }}>{caption.length}/2200</div>
        <div className="row">
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Publish at" style={{ maxWidth: 240 }} />
          <button className="primary" disabled={!!busy || !mediaUrl}>{busy === 'later' ? 'Scheduling…' : 'Schedule'}</button>
          <button type="button" disabled={!!busy || !mediaUrl} onClick={() => submit(true)}>{busy === 'now' ? 'Publishing…' : 'Publish now'}</button>
        </div>
        {error && <p className="error">{error}</p>}
        <p className="hint">
          The file must be reachable without logging in (for example a public Google Drive “direct download”, Dropbox “raw”, Cloudinary or S3 link).
          On Vercel, set up the publishing cron from the README so posts go out on time.
        </p>
      </form>

      <div className="card">
        <table className="log">
          <thead><tr><th>When</th><th>Type</th><th>Caption</th><th>Status</th><th /></tr></thead>
          <tbody>
            {items === null && <tr><td colSpan={5} className="muted">Loading…</td></tr>}
            {items?.length === 0 && <tr><td colSpan={5} className="muted">Nothing scheduled yet.</td></tr>}
            {items?.map((s) => (
              <tr key={s.id}>
                <td>{new Date(s.publishAt).toLocaleString()}</td>
                <td>{s.kind === 'reel' ? 'Reel' : 'Image'}</td>
                <td style={{ maxWidth: 360 }}>{s.caption.slice(0, 140) || <span className="muted">No caption</span>}</td>
                <td>
                  <span className={`pill ${pill(s.status)}`}>{STATUS[s.status]}</span>
                  {s.permalink && <> <a href={s.permalink} target="_blank" rel="noreferrer">View ↗</a></>}
                  {s.error && <div className="hint">{s.error}</div>}
                </td>
                <td>{(s.status === 'scheduled' || s.status === 'failed') && <button className="link" onClick={() => remove(s)}>{s.status === 'failed' ? 'Remove' : 'Cancel'}</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
