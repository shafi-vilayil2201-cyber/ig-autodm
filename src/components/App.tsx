'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Automation } from '@/lib/automations';
import type { Status } from '@/lib/status';
import { api, toast } from './api';
import Editor, { type Draft, blankDraft } from './Editor';
import SetupGuide, { setupProgress } from './SetupGuide';
import Activity from './Activity';
import Posts from './Posts';
import Leads from './Leads';
import Inbox from './Inbox';
import Scheduler from './Scheduler';
import Welcome from './Welcome';
import AccountSettings from './AccountSettings';
import Home from './Home';
import { LogoMark } from './Logo';
import { Activity as ActivityIcon, Bell, CalendarClock, House, Images, LogOut, MessageCircle, Plus, Settings, Users, Zap } from 'lucide-react';

type Tab = 'home' | 'automations' | 'posts' | 'inbox' | 'scheduler' | 'leads' | 'activity' | 'setup';

const NAV: { id: Tab; label: string; Icon: typeof House }[] = [
  { id: 'home', label: 'Home', Icon: House },
  { id: 'automations', label: 'Automations', Icon: Zap },
  { id: 'posts', label: 'Posts', Icon: Images },
  { id: 'inbox', label: 'Inbox', Icon: MessageCircle },
  { id: 'scheduler', label: 'Scheduler', Icon: CalendarClock },
  { id: 'leads', label: 'Leads', Icon: Users },
  { id: 'activity', label: 'Activity', Icon: ActivityIcon },
];
const TOP: Tab[] = ['home', 'automations', 'posts', 'inbox'];

export default function App({ initialStatus, initialAutomations }: { initialStatus: Status; initialAutomations: Automation[] }) {
  const [status, setStatus] = useState(initialStatus);
  const [automations, setAutomations] = useState(initialAutomations);
  const [editing, setEditing] = useState<Draft | null>(null);
  const progress = setupProgress(status);
  const [tab, setTab] = useState<Tab>(progress.done < progress.total - 1 ? 'setup' : 'home');

  // Braces matter: newer browsers return a Promise from scrollTo, and React would call it as a cleanup.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, editing === null]);

  const refreshStatus = useCallback(async () => setStatus(await api<Status>('/status')), []);
  const refreshAutomations = useCallback(async () => setAutomations(await api<Automation[]>('/automations')), []);

  const go = (t: Tab) => {
    setEditing(null);
    setTab(t);
    if (t === 'setup') refreshStatus();
    if (t === 'automations' || t === 'home') refreshAutomations();
  };
  const newAutomation = () => { setTab('automations'); setEditing(blankDraft()); };

  async function logout() {
    await api('/auth/logout', { body: {} });
    window.location.href = '/login';
  }

  const setupLeft = progress.done < progress.total;
  const me = status.account;

  return (
    <div className="shell">
      <aside className="rail" aria-label="Sections">
        <button className="rail-logo" onClick={() => go('home')} aria-label="Rizzbox home"><LogoMark size={44} /></button>
        <nav className="rail-nav">
          {NAV.map(({ id, label, Icon }) => (
            <button key={id} className={`rail-btn ${tab === id ? 'on' : ''}`} onClick={() => go(id)} aria-label={label} data-tip={label} aria-current={tab === id ? 'page' : undefined}>
              <Icon size={20} strokeWidth={1.8} />
            </button>
          ))}
        </nav>
        <button className={`rail-btn ${tab === 'setup' ? 'on' : ''}`} onClick={() => go('setup')} aria-label="Setup" data-tip="Setup">
          <Settings size={20} strokeWidth={1.8} />
          {setupLeft && <span className="rail-badge">{progress.done}/{progress.total}</span>}
        </button>
      </aside>

      <div className="stage">
        <header className="topbar">
          <nav className="pills" aria-label="Main">
            {NAV.filter((n) => TOP.includes(n.id)).map(({ id, label, Icon }) => (
              <button key={id} className={`pill-btn ${tab === id ? 'on' : ''}`} onClick={() => go(id)}>
                <Icon size={17} strokeWidth={1.8} /> {label}
              </button>
            ))}
          </nav>
          <div className="top-right">
            <button className="pill-btn" onClick={newAutomation}><Plus size={17} /> New automation</button>
            <div className="me-av" title={me ? `@${me.username}` : 'Not connected'}>
              {me?.picture ? <img src={me.picture} alt="" /> : <span className="me-fallback">{(me?.username || '?').slice(0, 1).toUpperCase()}</span>}
              <i className={`me-dot ${!me ? 'bad' : status.dryRun && !status.demo ? 'dim' : 'ok'}`} />
            </div>
            <button className="icon-btn" onClick={() => go('activity')} aria-label="Activity"><Bell size={18} strokeWidth={1.8} /></button>
            {!status.publicDemo && <button className="icon-btn" onClick={logout} aria-label="Log out" title="Log out"><LogOut size={18} strokeWidth={1.8} /></button>}
          </div>
        </header>

        {status.publicDemo && (
          <div className="demo-banner">
            <span>👀 Live demo with sample data. Nothing here is a real account, and changes are switched off.</span>
            <a href="https://github.com/shafi-vilayil2201-cyber/rizzbox" target="_blank" rel="noreferrer">Get your own free copy →</a>
          </div>
        )}

        {!me && tab !== 'setup' && (
          <div className="banner">
            Your Instagram account isn’t connected yet.
            <button onClick={() => go('setup')}>Finish setup</button>
          </div>
        )}

        <main>
          {tab === 'home' && (
            <Home
              status={status}
              automations={automations}
              go={(t) => go(t as Tab)}
              onNewAutomation={newAutomation}
              onOpenAutomation={(a) => { setTab('automations'); setEditing(a); }}
            />
          )}
          {tab === 'automations' && !editing && (
            <AutomationList
              automations={automations}
              onOpen={(a) => setEditing(a)}
              onNew={newAutomation}
              onToggled={refreshAutomations}
            />
          )}
          {tab === 'automations' && !editing && <Welcome />}
          {tab === 'automations' && editing && (
            <Editor
              draft={editing}
              accountName={status.account?.username}
              onClose={async () => {
                setEditing(null);
                await Promise.all([refreshAutomations(), refreshStatus()]);
              }}
            />
          )}
          {tab === 'posts' && (
            <Posts
              aiEnabled={!!status.ai}
              onSetupAi={() => {
                go('setup');
                setTimeout(() => document.getElementById('ai-sorting')?.scrollIntoView({ behavior: 'smooth' }), 100);
              }}
            />
          )}
          {tab === 'inbox' && <Inbox />}
          {tab === 'scheduler' && <Scheduler />}
          {tab === 'leads' && <Leads />}
          {tab === 'activity' && <Activity />}
          {tab === 'setup' && (
            <>
              <SetupGuide status={status} refresh={refreshStatus} onCreateAutomation={newAutomation} />
              <AccountSettings status={status} refresh={refreshStatus} />
            </>
          )}
        </main>
      </div>
      <div id="toast" role="status" aria-live="polite" />
    </div>
  );
}

// ---- Automation list --------------------------------------------------------------------

const TRIGGER: Record<string, string> = { comment: 'Comment', story_reply: 'Story reply', dm: 'DM' };

function describe(a: Automation) {
  const t = a.trigger;
  const where =
    t.type === 'comment' ? (t.posts === 'selected' ? `${t.mediaIds.length} selected post(s)` : 'any post or reel') : t.type === 'dm' ? 'any DM' : 'any story';
  const what = t.match === 'keywords' ? `containing “${t.keywords.join('”, “')}”` : 'with any text';
  const extras = [a.publicReply.enabled && 'public reply', a.opening.enabled && 'button', a.followGate.enabled && 'follow gate'].filter(Boolean);
  return `${TRIGGER[t.type]} on ${where} ${what} → DM link${extras.length ? ' · ' + extras.join(' · ') : ''}`;
}

function AutomationList({ automations, onOpen, onNew, onToggled }: {
  automations: Automation[];
  onOpen: (a: Automation) => void;
  onNew: () => void;
  onToggled: () => void;
}) {
  const [testText, setTestText] = useState('');
  const [testResult, setTestResult] = useState<React.ReactNode>(null);

  async function toggle(a: Automation, enabled: boolean) {
    await api(`/automations/${a.id}`, { method: 'PUT', body: { enabled } });
    toast(enabled ? 'Automation is live' : 'Automation paused');
    onToggled();
  }

  async function test() {
    const { match } = await api<{ match: { name: string } | null }>('/preview', { body: { text: testText } });
    setTestResult(match ? <>✅ <b>{match.name}</b> would DM this person.</> : '❌ No live automation matches this comment.');
  }

  return (
    <>
      <div className="row-between head">
        <div>
          <h1>Automations</h1>
          <p className="muted">When someone comments, they get a DM with your link.</p>
        </div>
        <button className="primary" onClick={onNew}><Plus size={17} /> New automation</button>
      </div>

      <div className="cards">
        {automations.length === 0 && (
          <div className="empty">
            <h3>No automations yet</h3>
            <p>Create one to start DMing your link to everyone who comments.</p>
            <button className="primary" onClick={onNew}>+ New automation</button>
          </div>
        )}
        {automations.map((a, i) => (
          <div key={a.id} className={`auto tint-${i % 4}`} role="button" tabIndex={0} onClick={() => onOpen(a)} onKeyDown={(e) => e.key === 'Enter' && onOpen(a)}>
            <div className="row-between">
              <div className="name">{a.name}</div>
              <label className="switch" onClick={(e) => e.stopPropagation()}>
                <input type="checkbox" checked={a.enabled} onChange={(e) => toggle(a, e.target.checked)} aria-label={`${a.name} live`} />
                <span />
              </label>
            </div>
            <div className="desc">{describe(a)}</div>
            <div className="desc">🔗 {a.final.url}</div>
            <div className="stats">
              <div><b>{a.stats.triggered}</b><span>Triggers</span></div>
              <div><b>{a.stats.linksSent}</b><span>Links sent</span></div>
              <div><b>{a.stats.clicks}</b><span>Clicks</span></div>
              <div><b>{a.stats.followAsks}</b><span>Follow asks</span></div>
            </div>
          </div>
        ))}
      </div>

      <div className="card test-box">
        <h3>Test a comment</h3>
        <p className="muted">Type a comment to see which automation would answer it. Nothing is sent.</p>
        <form className="row" onSubmit={(e) => { e.preventDefault(); test(); }}>
          <input value={testText} onChange={(e) => setTestText(e.target.value)} placeholder="e.g. LINK please" aria-label="Test comment" />
          <button>Check</button>
        </form>
        <div className="muted">{testResult}</div>
      </div>
    </>
  );
}
