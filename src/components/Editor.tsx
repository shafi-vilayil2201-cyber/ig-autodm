'use client';
import { useEffect, useState } from 'react';
import type { AutomationInput } from '@/lib/automations';
import type { Media } from '@/lib/instagram';
import { api, toast } from './api';

export type Draft = AutomationInput & { id?: string };

export const blankDraft = (): Draft => ({
  name: '',
  enabled: true,
  trigger: { type: 'comment', posts: 'all', mediaIds: [], match: 'keywords', keywords: [] },
  publicReply: { enabled: true, texts: ['Sent you a DM {username} 📩', 'Check your DMs! 🙌', 'Just sent it over 🔥'] },
  opening: { enabled: true, text: '', button: '' },
  followGate: { enabled: false, text: '', button: '' },
  leadCapture: { enabled: false, text: '' },
  final: { text: '', button: '', url: '' },
  oncePerUser: true,
});

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map(([v, label]) => (
        <button type="button" key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span />
    </label>
  );
}

export default function Editor({ draft, accountName, onClose }: { draft: Draft; accountName?: string; onClose: () => void }) {
  // Automations saved before lead capture existed don't have the field yet.
  const [a, setA] = useState<Draft>(() => {
    const d = structuredClone(draft);
    return { ...d, leadCapture: d.leadCapture ?? { enabled: false, text: '' } };
  });
  const [keywords, setKeywords] = useState(draft.trigger.keywords.join(', '));
  const [replies, setReplies] = useState(draft.publicReply.texts.join('\n'));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [media, setMedia] = useState<Media[] | null>(null);
  const [mediaError, setMediaError] = useState('');

  const up = (fn: (d: Draft) => void) =>
    setA((cur) => {
      const next = structuredClone(cur);
      fn(next);
      if (next.followGate.enabled) next.opening.enabled = true;
      return next;
    });

  const needMedia = a.trigger.type === 'comment' && a.trigger.posts === 'selected';
  useEffect(() => {
    if (!needMedia || media) return;
    api<{ data: Media[] }>('/instagram/media')
      .then((r) => setMedia(r.data || []))
      .catch((e) => { setMedia([]); setMediaError(e.message); });
  }, [needMedia, media]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const body: Draft = {
      ...a,
      trigger: { ...a.trigger, keywords: keywords.split(',').map((k) => k.trim()).filter(Boolean) },
      publicReply: { ...a.publicReply, texts: replies.split('\n').filter((x) => x.trim()) },
    };
    try {
      await api(a.id ? `/automations/${a.id}` : '/automations', { method: a.id ? 'PUT' : 'POST', body });
      toast('Saved ✓');
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!a.id || !confirm(`Delete “${a.name}”? Its stats are deleted too.`)) return;
    await api(`/automations/${a.id}`, { method: 'DELETE' });
    toast('Deleted');
    onClose();
  }

  const previewDraft: Draft = { ...a, trigger: { ...a.trigger, keywords: keywords.split(',').map((k) => k.trim()).filter(Boolean) }, publicReply: { ...a.publicReply, texts: replies.split('\n').filter((x) => x.trim()) } };

  return (
    <>
      <button className="link" onClick={onClose} style={{ marginBottom: 16 }}>← Back</button>
      <div className="editor">
        <form className="steps" onSubmit={save} autoComplete="off">
          <input className="title-input" value={a.name} maxLength={80} placeholder="Automation name (e.g. Free guide reel)" aria-label="Automation name"
            onChange={(e) => up((d) => { d.name = e.target.value; })} />

          <section className="step">
            <div className="step-head"><span className="num">1</span> When someone…</div>
            <Seg value={a.trigger.type} onChange={(v) => up((d) => { d.trigger.type = v; })}
              options={[['comment', 'Comments on a post / reel'], ['story_reply', 'Replies to a story'], ['dm', 'Sends a DM']]} />
            {a.trigger.type === 'comment' && (
              <>
                <div className="lbl">On which posts?</div>
                <Seg value={a.trigger.posts} onChange={(v) => up((d) => { d.trigger.posts = v; })}
                  options={[['all', 'Any post or reel'], ['selected', 'Specific posts']]} />
                {a.trigger.posts === 'selected' && (
                  <div className="media-grid">
                    {!media && <p className="hint">Loading your posts…</p>}
                    {mediaError && <p className="error">{mediaError}</p>}
                    {media && !media.length && !mediaError && <p className="hint">No posts found. Connect your account in Setup first.</p>}
                    {media?.map((m) => {
                      const img = m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url;
                      const on = a.trigger.mediaIds.includes(m.id);
                      return (
                        <button type="button" key={m.id} className={`media ${on ? 'on' : ''}`} title={m.caption || ''} aria-pressed={on}
                          style={img ? { backgroundImage: `url("${encodeURI(img)}")` } : undefined}
                          onClick={() => up((d) => {
                            const ids = d.trigger.mediaIds;
                            const i = ids.indexOf(m.id);
                            if (i >= 0) ids.splice(i, 1); else ids.push(m.id);
                          })}>
                          <span>{(m.media_product_type === 'REELS' ? '🎬 ' : '') + (m.caption || 'No caption').slice(0, 40)}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
            <div className="lbl">Containing</div>
            <Seg value={a.trigger.match} onChange={(v) => up((d) => { d.trigger.match = v; })}
              options={[['any', 'Any text'], ['keywords', 'Specific keywords']]} />
            {a.trigger.match === 'keywords' && (
              <input value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="link, guide, 🔥  (comma separated, not case-sensitive)" aria-label="Keywords" />
            )}
          </section>

          {a.trigger.type === 'comment' && (
            <section className="step">
              <div className="step-head">
                <span className="num">2</span> Reply publicly under the comment
                <Toggle checked={a.publicReply.enabled} label="Public reply" onChange={(v) => up((d) => { d.publicReply.enabled = v; })} />
              </div>
              {a.publicReply.enabled && (
                <>
                  <textarea rows={3} value={replies} onChange={(e) => setReplies(e.target.value)} placeholder="One reply per line, picked at random" aria-label="Public replies" />
                  <p className="hint">Use {'{username}'} to mention them. Several variations look less spammy.</p>
                </>
              )}
            </section>
          )}

          <section className="step">
            <div className="step-head">
              <span className="num">{a.trigger.type === 'comment' ? 3 : 2}</span> Opening DM with a button
              <Toggle checked={a.opening.enabled} disabled={a.followGate.enabled} label="Opening DM" onChange={(v) => up((d) => { d.opening.enabled = v; })} />
            </div>
            <p className="hint">Off: the link is sent straight away. On: they tap a button first, which lets you check whether they follow you.</p>
            {a.opening.enabled && (
              <>
                <textarea rows={3} maxLength={640} value={a.opening.text} onChange={(e) => up((d) => { d.opening.text = e.target.value; })}
                  placeholder="Hey {username}! Thanks for commenting 🙌 Tap below and I'll send it over 👇" aria-label="Opening message" />
                <input maxLength={20} value={a.opening.button} onChange={(e) => up((d) => { d.opening.button = e.target.value; })} placeholder="Button: Send me the link" aria-label="Opening button label" />
              </>
            )}
          </section>

          <section className="step">
            <div className="step-head">
              <span className="num">{a.trigger.type === 'comment' ? 4 : 3}</span> Ask them to follow first
              <Toggle checked={a.followGate.enabled} label="Follow gate" onChange={(v) => up((d) => { d.followGate.enabled = v; })} />
            </div>
            {a.followGate.enabled && (
              <>
                <textarea rows={3} maxLength={640} value={a.followGate.text} onChange={(e) => up((d) => { d.followGate.text = e.target.value; })}
                  placeholder="Oh no! It seems you're not following me 👀 Follow, then tap the button below and I'll send the link right away." aria-label="Follow message" />
                <input maxLength={20} value={a.followGate.button} onChange={(e) => up((d) => { d.followGate.button = e.target.value; })} placeholder="Button: I'm following ✅" aria-label="Follow button label" />
                <p className="hint">This turns on the opening DM too: Instagram only shares follow status after they tap a button.</p>
              </>
            )}
          </section>

          <section className="step">
            <div className="step-head">
              <span className="num">{a.trigger.type === 'comment' ? 5 : 4}</span> Ask for their email first
              <Toggle checked={a.leadCapture.enabled} label="Lead capture" onChange={(v) => up((d) => { d.leadCapture.enabled = v; })} />
            </div>
            {a.leadCapture.enabled && (
              <>
                <textarea rows={2} maxLength={640} value={a.leadCapture.text} onChange={(e) => up((d) => { d.leadCapture.text = e.target.value; })}
                  placeholder="Almost there {username}! Reply with your email address and I'll send the link right away 📩" aria-label="Email request message" />
                <p className="hint">They get the link as soon as they reply with an email address. Emails are saved under <b>Leads</b>, ready to export as CSV.</p>
              </>
            )}
          </section>

          <section className="step">
            <div className="step-head"><span className="num">{a.trigger.type === 'comment' ? 6 : 5}</span> Send the link</div>
            <textarea rows={3} maxLength={640} value={a.final.text} onChange={(e) => up((d) => { d.final.text = e.target.value; })} placeholder="Here you go {username} 👇 Enjoy!" aria-label="Link message" />
            <div className="row">
              <input className="w40" maxLength={20} value={a.final.button} onChange={(e) => up((d) => { d.final.button = e.target.value; })} placeholder="Button: Get the guide" aria-label="Link button label" />
              <input type="url" required value={a.final.url} onChange={(e) => up((d) => { d.final.url = e.target.value; })} placeholder="https://your-link.com" aria-label="Link URL" />
            </div>
          </section>

          <section className="step">
            <label className="check"><input type="checkbox" checked={a.oncePerUser} onChange={(e) => up((d) => { d.oncePerUser = e.target.checked; })} /> Only send once per person</label>
            <label className="check"><input type="checkbox" checked={a.enabled} onChange={(e) => up((d) => { d.enabled = e.target.checked; })} /> Automation is live</label>
          </section>

          <div className="row-between">
            {a.id ? <button type="button" className="danger" onClick={remove}>Delete</button> : <span />}
            <div className="row">
              {error && <span className="error" role="alert">{error}</span>}
              <button type="submit" className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save automation'}</button>
            </div>
          </div>
        </form>

        <aside className="phone-wrap" aria-label="Preview">
          <div className="phone">
            <div className="phone-head"><span className="dot" /><b>{accountName || 'your_account'}</b></div>
            <Preview a={previewDraft} me={accountName || 'your_account'} />
          </div>
          <p className="hint center">Live preview</p>
        </aside>
      </div>
    </>
  );
}

function Preview({ a, me }: { a: Draft; me: string }) {
  const u = '@sarah.creates';
  const fill = (s: string) => s.replaceAll('{username}', u).replaceAll('{name}', 'Sarah');
  const said = a.trigger.match === 'keywords' && a.trigger.keywords[0] ? a.trigger.keywords[0] : 'Love this! 😍';
  const btn = a.opening.button || 'Send me the link';
  return (
    <div className="convo">
      {a.trigger.type === 'comment' ? (
        <>
          <div className="sys">On your post</div>
          <div className="comment"><b>sarah.creates</b> {said}</div>
          {a.publicReply.enabled && a.publicReply.texts[0] && <div className="comment reply"><b>{me}</b> {fill(a.publicReply.texts[0])}</div>}
          <div className="sys">In DMs</div>
        </>
      ) : (
        <>
          <div className="sys">{a.trigger.type === 'story_reply' ? 'Replied to your story' : 'DM'}</div>
          <div className="bubble me">{said}</div>
        </>
      )}
      {a.opening.enabled && (
        <>
          <div className="bubble">{fill(a.opening.text || 'Hey {username}! Tap below and I’ll send you the link 👇')}<span className="btn">{btn}</span></div>
          <div className="bubble me">{btn}</div>
        </>
      )}
      {a.followGate.enabled && (
        <>
          <div className="sys">If they don’t follow you yet</div>
          <div className="bubble">
            {fill(a.followGate.text || 'Looks like you’re not following me yet 👀 Follow, then tap the button and I’ll send the link right away.')}
            <span className="btn">Visit profile</span>
            <span className="btn">{a.followGate.button || 'I’m following ✅'}</span>
          </div>
        </>
      )}
      {a.leadCapture?.enabled && (
        <>
          <div className="bubble">{fill(a.leadCapture.text || 'Almost there {username}! Reply with your email address and I’ll send the link right away 📩')}</div>
          <div className="bubble me">sarah@example.com</div>
        </>
      )}
      <div className="bubble">{fill(a.final.text || 'Here’s your link 👇')}<span className="btn">{a.final.button || 'Open link'}</span></div>
    </div>
  );
}
