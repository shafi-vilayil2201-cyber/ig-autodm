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

type Tab = 'automations' | 'posts' | 'inbox' | 'scheduler' | 'leads' | 'activity' | 'setup';

export default function App({ initialStatus, initialAutomations }: { initialStatus: Status; initialAutomations: Automation[] }) {
  const [status, setStatus] = useState(initialStatus);
  const [automations, setAutomations] = useState(initialAutomations);
  const [editing, setEditing] = useState<Draft | null>(null);
  const progress = setupProgress(status);
  const [tab, setTab] = useState<Tab>(progress.done < progress.total - 1 ? 'setup' : 'automations');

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
    if (t === 'automations') refreshAutomations();
  };

  async function logout() {
    await api('/auth/logout', { body: {} });
    window.location.href = '/login';
  }

  return (
    <>
      <header className="top">
        <div className="brand"><span className="logo">✦</span> Rizzbox</div>
        <nav>
          <button className={`tab ${tab === 'automations' ? 'active' : ''}`} onClick={() => go('automations')}>Automations</button>
          <button className={`tab ${tab === 'posts' ? 'active' : ''}`} onClick={() => go('posts')}>Posts</button>
          <button className={`tab ${tab === 'inbox' ? 'active' : ''}`} onClick={() => go('inbox')}>Inbox</button>
          <button className={`tab ${tab === 'scheduler' ? 'active' : ''}`} onClick={() => go('scheduler')}>Scheduler</button>
          <button className={`tab ${tab === 'leads' ? 'active' : ''}`} onClick={() => go('leads')}>Leads</button>
          <button className={`tab ${tab === 'activity' ? 'active' : ''}`} onClick={() => go('activity')}>Activity</button>
          <button className={`tab ${tab === 'setup' ? 'active' : ''}`} onClick={() => go('setup')}>
            Setup{progress.done < progress.total && <span className="badge">{progress.done}/{progress.total}</span>}
          </button>
        </nav>
        <div className="account">
          {status.account ? (
            <>
              {status.account.picture && <img src={status.account.picture} alt="" />}
              <b>@{status.account.username}</b>
              <span className={`pill ${status.dryRun ? 'dim' : 'ok'}`}>{status.dryRun ? 'test mode' : 'connected'}</span>
            </>
          ) : (
            <span className="pill bad">not connected</span>
          )}
          <button className="link" onClick={logout}>Log out</button>
        </div>
      </header>

      {!status.account && tab !== 'setup' && (
        <div className="banner">
          Your Instagram account isn’t connected yet.
          <button onClick={() => go('setup')}>Finish setup</button>
        </div>
      )}

      <main>
        {tab === 'automations' && !editing && (
          <AutomationList
            automations={automations}
            onOpen={(a) => setEditing(a)}
            onNew={() => setEditing(blankDraft())}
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
            <SetupGuide status={status} refresh={refreshStatus} onCreateAutomation={() => { setTab('automations'); setEditing(blankDraft()); }} />
            <AccountSettings status={status} refresh={refreshStatus} />
          </>
        )}
      </main>
      <div id="toast" role="status" aria-live="polite" />
    </>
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
        <button className="primary" onClick={onNew}>+ New automation</button>
      </div>

      <div className="cards">
        {automations.length === 0 && (
          <div className="empty">
            <h3>No automations yet</h3>
            <p>Create one to start DMing your link to everyone who comments.</p>
            <button className="primary" onClick={onNew}>+ New automation</button>
          </div>
        )}
        {automations.map((a) => (
          <div key={a.id} className="auto" role="button" tabIndex={0} onClick={() => onOpen(a)} onKeyDown={(e) => e.key === 'Enter' && onOpen(a)}>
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
