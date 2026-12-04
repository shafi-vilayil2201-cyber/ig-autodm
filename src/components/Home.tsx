'use client';
import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, CalendarDays, Clock, Image as ImageIcon, Link2, Mail, MessageCircle, MousePointerClick, Plus, Send, Sparkles, Zap } from 'lucide-react';
import type { Automation } from '@/lib/automations';
import type { Status } from '@/lib/status';
import { api } from './api';

interface Scheduled { id: string; kind: 'image' | 'reel'; caption: string; publishAt: string; status: string }
interface Lead { id: number; email: string; username: string | null; automation: string; createdAt: string }

const TINTS = ['violet', 'green', 'blue', 'pink'] as const;

function initials(s: string) {
  return s.replace(/^@/, '').slice(0, 2).toUpperCase();
}

/** Stable pastel gradient per name, so the same person always gets the same avatar colour. */
function hue(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export function Avatar({ name, size = 44 }: { name: string; size?: number }) {
  const h = hue(name);
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36, background: `linear-gradient(135deg, hsl(${h} 85% 72%), hsl(${(h + 40) % 360} 80% 60%))` }} aria-hidden>
      {initials(name)}
    </span>
  );
}

function until(iso: string) {
  const m = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (m <= 0) return 'Now';
  if (m < 60) return `In ${m} min`;
  if (m < 1440) return `In ${Math.round(m / 60)} h`;
  return `In ${Math.round(m / 1440)} d`;
}

function describe(a: Automation) {
  const t = a.trigger;
  const where = t.type === 'comment' ? (t.posts === 'selected' ? `${t.mediaIds.length} post${t.mediaIds.length === 1 ? '' : 's'}` : 'All posts') : t.type === 'dm' ? 'DMs' : 'Story replies';
  return where;
}

export default function Home({ status, automations, go, onNewAutomation, onOpenAutomation }: {
  status: Status;
  automations: Automation[];
  go: (tab: string) => void;
  onNewAutomation: () => void;
  onOpenAutomation: (a: Automation) => void;
}) {
  const [scheduled, setScheduled] = useState<Scheduled[] | null>(null);
  const [leads, setLeads] = useState<Lead[] | null>(null);
  useEffect(() => {
    api<Scheduled[]>('/schedule').then(setScheduled).catch(() => setScheduled([]));
    api<Lead[]>('/leads').then(setLeads).catch(() => setLeads([]));
  }, []);

  const totals = useMemo(() => automations.reduce(
    (t, a) => ({ triggered: t.triggered + a.stats.triggered, links: t.links + a.stats.linksSent, clicks: t.clicks + a.stats.clicks }),
    { triggered: 0, links: 0, clicks: 0 }
  ), [automations]);
  const upcoming = (scheduled ?? []).filter((s) => s.status === 'scheduled' || s.status === 'processing').sort((a, b) => a.publishAt.localeCompare(b.publishAt)).slice(0, 3);
  const name = status.account?.username;
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <div className="home">
      <div className="row-between head">
        <div>
          <h1 className="hello">hey{name ? ` @${name}` : ''} <span className="wave">👋</span></h1>
          <p className="muted">here’s what your DMs have been up to</p>
        </div>
        <span className="pill-btn static"><CalendarDays size={16} /> {today}</span>
      </div>

      <div className="tiles">
        <Tile icon={<Zap size={18} />} value={totals.triggered} label="Comments answered" tone="violet" />
        <Tile icon={<Send size={18} />} value={totals.links} label="Links sent" tone="blue" />
        <Tile icon={<MousePointerClick size={18} />} value={totals.clicks} label="Link clicks" tone="green" />
        <Tile icon={<Mail size={18} />} value={leads?.length ?? 0} label="Leads collected" tone="pink" />
      </div>

      <section className="card board">
        <div className="row-between">
          <h2 className="big">Your automations</h2>
          <div className="row">
            <button className="pill-btn" onClick={onNewAutomation}><Plus size={16} /> New</button>
            <button className="pill-btn" onClick={() => go('automations')}><ArrowUpRight size={16} /> View all</button>
          </div>
        </div>
        {automations.length === 0 ? (
          <div className="empty soft">
            <h3>No automations yet</h3>
            <p>Make one and everyone who comments your keyword gets your link in their DMs.</p>
            <button className="primary" onClick={onNewAutomation}><Plus size={16} /> New automation</button>
          </div>
        ) : (
          <div className="lanes">
            {automations.slice(0, 5).map((a, i) => (
              <div key={a.id} className="lane" role="button" tabIndex={0} onClick={() => onOpenAutomation(a)} onKeyDown={(e) => e.key === 'Enter' && onOpenAutomation(a)}>
                <div className="lane-who">
                  <span className={`lane-icon tint-${TINTS[i % 4]}`}><Zap size={18} /></span>
                  <div>
                    <b>{a.name}</b>
                    <span>{describe(a)}</span>
                  </div>
                </div>
                <div className={`lane-bar grad-${TINTS[i % 4]} ${a.enabled ? '' : 'paused'}`}>
                  <span className="lane-chip-icon"><MessageCircle size={16} /></span>
                  <span className="lane-words">
                    {a.trigger.match === 'keywords' ? a.trigger.keywords.slice(0, 3).map((k) => `“${k}”`).join('  ') : 'Any comment'}
                  </span>
                  <span className="lane-stat"><Link2 size={14} /> {a.stats.linksSent} sent</span>
                  <span className="status-chip">• {a.enabled ? 'Live' : 'Paused'}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="trio">
        <section className="card">
          <div className="row-between">
            <h2 className="big">Coming up</h2>
            <button className="pill-btn" onClick={() => go('scheduler')}><ArrowUpRight size={16} /> View all</button>
          </div>
          <div className="events">
            {scheduled === null && <p className="muted">Loading…</p>}
            {scheduled && upcoming.length === 0 && (
              <div className="event">
                <b>Nothing scheduled</b>
                <p className="muted">Queue a post or reel and it goes out on its own.</p>
                <button className="pill-btn" onClick={() => go('scheduler')}><Plus size={16} /> Schedule a post</button>
              </div>
            )}
            {upcoming.map((s, i) => (
              <div key={s.id} className={`event ${i === 0 ? 'hot' : ''}`}>
                <div className="row-between">
                  <b className="event-title">{s.caption.split('\n')[0].slice(0, 60) || (s.kind === 'reel' ? 'Untitled reel' : 'Untitled post')}</b>
                  <span className="status-chip">• {until(s.publishAt)}</span>
                </div>
                <div className="event-meta">
                  <span className="mini-pill"><Clock size={14} /> {new Date(s.publishAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  <span className="mini-pill"><CalendarDays size={14} /> {new Date(s.publishAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</span>
                  <span className="mini-pill"><ImageIcon size={14} /> {s.kind === 'reel' ? 'Reel' : 'Post'}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="row-between">
            <h2 className="big">New leads</h2>
            <button className="pill-btn" onClick={() => go('leads')}><ArrowUpRight size={16} /> View all</button>
          </div>
          {leads === null && <p className="muted">Loading…</p>}
          {leads?.length === 0 && (
            <div className="event">
              <b>No leads yet</b>
              <p className="muted">Turn on “Ask for their email first” in an automation to start collecting them.</p>
            </div>
          )}
          <div className="people">
            {leads?.slice(0, 4).map((l) => (
              <div key={l.id} className="person">
                <Avatar name={l.username || l.email} size={52} />
                <b>{l.username ? '@' + l.username : l.email.split('@')[0]}</b>
                <span className="muted">{l.email}</span>
                <span className="mini-pill"><Zap size={13} /> {l.automation}</span>
              </div>
            ))}
          </div>
        </section>

        <Assistant name={name} go={go} onNewAutomation={onNewAutomation} />
      </div>
    </div>
  );
}

function Tile({ icon, value, label, tone }: { icon: React.ReactNode; value: number; label: string; tone: string }) {
  return (
    <div className="tile">
      <span className={`tile-icon tint-${tone}`}>{icon}</span>
      <b>{value.toLocaleString()}</b>
      <span>{label}</span>
    </div>
  );
}

/** The glossy orb card: quick actions plus "test a comment". */
function Assistant({ name, go, onNewAutomation }: { name?: string; go: (t: string) => void; onNewAutomation: () => void }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<React.ReactNode>(null);
  const [busy, setBusy] = useState(false);

  async function test(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const { match } = await api<{ match: { name: string } | null }>('/preview', { body: { text } });
      setResult(match ? <>✅ <b>{match.name}</b> would slide into their DMs.</> : <>🤷 No live automation answers that comment.</>);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card assistant">
      <div className="orb" aria-hidden />
      <h2 className="assistant-hi">Welcome{name ? `, ${name}` : ''}<br />What are we automating today?</h2>
      <div className="quick">
        <button className="pill-btn" onClick={onNewAutomation}><Zap size={15} /> New automation</button>
        <button className="pill-btn" onClick={() => go('scheduler')}><CalendarDays size={15} /> Schedule a post</button>
        <button className="pill-btn" onClick={() => go('inbox')}><MessageCircle size={15} /> Open inbox</button>
      </div>
      <form className="ask" onSubmit={test}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="Type a comment to test it, e.g. LINK pls 🙏" aria-label="Test a comment" />
        <div className="row-between">
          <span className="mini-pill"><Sparkles size={14} /> Test a comment</span>
          <span className="row" style={{ gap: 10 }}>
            <span className="hint" style={{ margin: 0 }}>{text.length}/300</span>
            <button className="send" disabled={busy || !text.trim()} aria-label="Test"><Send size={16} /></button>
          </span>
        </div>
      </form>
      {result && <p className="ask-result">{result}</p>}
    </section>
  );
}
