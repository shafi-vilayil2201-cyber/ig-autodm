'use client';
import { useState } from 'react';
import type { Status } from '@/lib/status';
import { api, copy, toast } from './api';

export function setupProgress(s: Status) {
  const list = [s.steps.appSecret, s.steps.webhookVerified, s.steps.connected, s.steps.eventReceived, s.steps.automation];
  return { done: list.filter(Boolean).length, total: list.length };
}

function Step({ n, title, done, current, children }: { n: number; title: string; done: boolean; current: boolean; children: React.ReactNode }) {
  return (
    <div className={`gstep ${done ? 'done' : ''} ${current ? 'current' : ''}`}>
      <div className="tick" aria-label={done ? 'Done' : 'Not done'}>{done ? '✓' : n}</div>
      <h3>{title}</h3>
      {(!done || current) && <div className="body">{children}</div>}
      {done && !current && <div className="body"><span className="hint">Done.</span></div>}
    </div>
  );
}

const Copyable = ({ label, value }: { label: string; value: string }) => (
  <>
    <dt>{label}</dt>
    <dd>{value}</dd>
    <dd><button type="button" onClick={() => copy(value)}>Copy</button></dd>
  </>
);

export default function SetupGuide({ status: s, refresh, onCreateAutomation }: { status: Status; refresh: () => Promise<void>; onCreateAutomation: () => void }) {
  const [secret, setSecret] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState<Record<string, string>>({});
  const p = setupProgress(s);
  const order = ['appSecret', 'webhookVerified', 'connected', 'eventReceived', 'automation'] as const;
  const current = order.find((k) => !s.steps[k]);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    setErr((e) => ({ ...e, [key]: '' }));
    try {
      await fn();
      await refresh();
    } catch (e) {
      setErr((x) => ({ ...x, [key]: (e as Error).message }));
    } finally {
      setBusy('');
    }
  }

  return (
    <section className="guide" aria-labelledby="setup-title">
      <div>
        <h1 id="setup-title">Setup</h1>
        <p className="muted">
          {p.done === p.total ? 'All set! Your automations are live.' : `${p.done} of ${p.total} done. Each step ticks itself off when it works.`}
        </p>
        <div className="progress" aria-hidden><div style={{ width: `${(p.done / p.total) * 100}%` }} /></div>
      </div>

      {s.publicUrlIsLocal && (
        <div className="warn">
          Instagram can’t reach <code>{s.publicUrl}</code>. Deploy to Vercel, or run a tunnel (e.g. <code>ngrok http 3000</code>) and set
          <code>PUBLIC_URL</code> to its https address, then restart.
        </div>
      )}

      <Step n={1} title="Create a Meta app and paste its secret" done={s.steps.appSecret} current={current === 'appSecret'}>
        <ol>
          <li>Make sure your Instagram is a <b>Business or Creator</b> account (Instagram → Settings → Account type and tools).</li>
          <li>
            Make sure it’s <b>not linked to a Facebook Page</b> (Instagram app → Edit profile → Page). With a Page linked, Meta sends comments
            but never DMs or button taps. If one is linked, disconnect it.
          </li>
          <li>
            In <a href="https://business.facebook.com/settings" target="_blank" rel="noreferrer">Meta Business settings → Accounts → Instagram accounts</a>,
            add your Instagram account to your business portfolio.
          </li>
          <li>Open <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer">developers.facebook.com/apps</a> → <b>Create app</b> → use case <b>Manage messaging &amp; content on Instagram</b>, connected to that business portfolio.</li>
          <li>In the app, open <b>App settings → Basic</b> and copy the <b>App secret</b> (click Show).</li>
        </ol>
        <p className="hint">Older apps that have <b>API setup with Instagram login</b>: use the <b>Instagram app secret</b> on that page instead.</p>
        <form className="row" onSubmit={(e) => { e.preventDefault(); run('secret', async () => { await api('/meta', { body: { appSecret: secret } }); setSecret(''); toast('App secret saved (encrypted)'); }); }}>
          <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="App secret" aria-label="App secret" autoComplete="off" />
          <button className="primary" disabled={busy === 'secret' || !secret}>Save</button>
        </form>
        {err.secret && <p className="error">{err.secret}</p>}
      </Step>

      <Step n={2} title="Connect the webhook" done={s.steps.webhookVerified} current={current === 'webhookVerified'}>
        <p>
          In the app, open <b>Use cases → Manage messaging &amp; content on Instagram → Customize → API setup with Unified login</b>.
          Under <b>Configure webhooks</b>, paste these and click <b>Verify and save</b>:
        </p>
        <dl className="kv">
          <Copyable label="Callback URL" value={s.webhookUrl} />
          <Copyable label="Verify token" value={s.verifyToken} />
        </dl>
        <p>Then subscribe to <code>comments</code>, <code>messages</code> and <code>messaging_postbacks</code> (whichever of them the page lists).</p>
        <div><button type="button" onClick={() => refresh()}>I’ve done it, check again</button></div>
      </Step>

      <Step n={3} title="Connect your Instagram account" done={s.steps.connected} current={current === 'connected'}>
        <ol>
          <li>Under <b>1. Configure your app</b>, click <b>Create new configuration → Create from template</b>.</li>
          <li>
            Under <b>2. Generate access tokens</b>, click <b>Add account</b> and log in with your Instagram (this also makes it an Instagram Tester).
            Then click <b>Generate token</b> and paste it here. It starts with <code>EAA</code>, is stored encrypted and doesn’t expire.
          </li>
        </ol>
        <p className="hint">Older apps with <b>API setup with Instagram login</b>: use <b>Generate access tokens → Add account → Generate token</b> instead (IGAA… token, refreshed automatically).</p>
        <form className="row" onSubmit={(e) => {
          e.preventDefault();
          run('token', async () => {
            const r = await api<{ username: string; subscribed: true | string }>('/instagram/connect', { body: { token } });
            setToken('');
            toast(`Connected as @${r.username}`);
            if (r.subscribed !== true) throw new Error('Connected, but subscribing to webhooks failed: ' + r.subscribed);
          });
        }}>
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Access token (EAA… or IGAA…)" aria-label="Access token" autoComplete="off" />
          <button className="primary" disabled={busy === 'token' || !token}>Connect</button>
        </form>
        {err.token && <p className="error">{err.token}</p>}
      </Step>

      <Step n={4} title="Allow messages and send a test comment" done={s.steps.eventReceived} current={current === 'eventReceived'}>
        <ol>
          <li>
            On your phone: Instagram → <b>Settings and activity → Messages and story replies → Message controls → Connected tools</b> → turn on
            <b> Allow access to messages</b>. Check it again if you ever unlink a Facebook Page; that can switch it off.
          </li>
          <li>
            While your Meta app isn’t approved yet, only accounts with a role on it count. In Meta, open <b>App roles → Roles → Add people →
            Instagram Tester</b> and add <b>both</b> your own account and a second account to test with.
          </li>
          <li>
            Accept each invite <b>while logged in as that account</b>: <a href="https://www.instagram.com/accounts/manage_access/" target="_blank" rel="noreferrer">instagram.com/accounts/manage_access</a>
            {' '}→ <b>Tester invitations</b>.
          </li>
          <li>Comment on one of your posts from the second account. This step ticks off when the first comment arrives.</li>
        </ol>
        <div><button type="button" onClick={() => refresh()}>Check again</button></div>
      </Step>

      <Step n={5} title="Create your first automation" done={s.steps.automation} current={current === 'automation'}>
        <p>Choose a trigger, write your messages and paste your link.</p>
        <div><button type="button" className="primary" onClick={onCreateAutomation}>+ New automation</button></div>
      </Step>

      <div className="card">
        <h3>Comments work, but DMs or button taps don’t?</h3>
        <p className="muted" style={{ marginBottom: 8 }}>Meta drops these without any error. Check, in this order:</p>
        <ol style={{ margin: 0, paddingLeft: 20 }}>
          <li>Your Instagram isn’t linked to a Facebook Page (Instagram app → Edit profile → Page).</li>
          <li><b>Allow access to messages</b> is on (step 4).</li>
          <li>The account sending the DM is an accepted <b>Instagram Tester</b> (step 4).</li>
          <li>Click <b>Re-subscribe webhooks</b> below, then <b>Run diagnostics</b>: <code>messages</code> and <code>messaging_postbacks</code> should be listed.</li>
          <li>The <b>Activity</b> tab shows any error Instagram returned, with a hint on how to fix it.</li>
        </ol>
      </div>

      <div className="card">
        <h3>Going live for everyone</h3>
        <p className="muted" style={{ marginBottom: 8 }}>
          In Development mode only your test accounts trigger automations. To open it to everyone:
        </p>
        <ol style={{ margin: 0, paddingLeft: 20 }}>
          <li>Meta → App settings → Basic → Privacy policy URL: <code>{s.privacyUrl}</code> <button type="button" className="link" onClick={() => copy(s.privacyUrl)}>Copy</button></li>
          <li>
            App Review → request Advanced Access for the permissions you use:{' '}
            {s.account?.login === 'instagram'
              ? <><code>instagram_business_basic</code>, <code>instagram_business_manage_comments</code> and <code>instagram_business_manage_messages</code></>
              : <><code>instagram_basic</code>, <code>instagram_manage_comments</code> and <code>instagram_manage_messages</code></>}
            . Meta asks for a short screen recording of the flow.
          </li>
          <li>Once approved, switch the app to <b>Live</b>.</li>
          <li>
            Using insights or the scheduler too? Also request <code>instagram_manage_insights</code> / <code>instagram_content_publish</code>.
            Step-by-step guide: <a href="https://github.com/shafi-vilayil2201-cyber/ig-autodm/blob/main/docs/app-review.md" target="_blank" rel="noreferrer">docs/app-review.md</a>
          </li>
        </ol>
      </div>
    </section>
  );
}
