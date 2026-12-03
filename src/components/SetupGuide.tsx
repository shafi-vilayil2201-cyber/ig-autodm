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
          <li>
            Under <b>Configure your app</b>, click <b>Create new configuration</b>. Set token expiry to <b>Never</b>, pick your Instagram account,
            and keep the permissions <code>instagram_basic</code>, <code>instagram_manage_comments</code> and <code>instagram_manage_messages</code>.
          </li>
          <li>Generate the token and paste it here. It’s stored encrypted. This kind of token doesn’t expire.</li>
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
          <li>On your phone: Instagram → <b>Settings → Messages and story replies → Message controls → Connected tools</b> → turn on <b>Allow access to messages</b>.</li>
          <li>
            While your Meta app is in Development mode, only accounts added to it can trigger automations. Add a second account under
            <b> App roles → Roles → Instagram Testers</b> and accept the invite in that account.
          </li>
          <li>Comment on one of your posts from that account. This step ticks off when the first comment arrives.</li>
        </ol>
        <div><button type="button" onClick={() => refresh()}>Check again</button></div>
      </Step>

      <Step n={5} title="Create your first automation" done={s.steps.automation} current={current === 'automation'}>
        <p>Choose a trigger, write your messages and paste your link.</p>
        <div><button type="button" className="primary" onClick={onCreateAutomation}>+ New automation</button></div>
      </Step>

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
        </ol>
      </div>
    </section>
  );
}
