'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Insights, Media } from '@/lib/instagram';
import type { Category, PostSummary, SortedComment } from '@/lib/comments';
import type { PostStats } from '@/lib/postStats';
import { api, toast } from './api';
import { Avatar } from './Avatar';

type Post = Media & { stats: PostStats };
interface CommentsResponse {
  caption: string;
  permalink?: string;
  ai: boolean;
  unsorted: number;
  counts: Record<Category, number>;
  comments: SortedComment[];
}

// Same order as the server's CATEGORIES. Kept here so the page doesn't import server code.
const CATS: { key: Category; label: string; color: string }[] = [
  { key: 'keyword', label: 'Asked for the link', color: '#7b3fe4' },
  { key: 'question', label: 'Question / doubt', color: '#1f6feb' },
  { key: 'collab', label: 'Collab request', color: '#0f8a7a' },
  { key: 'product', label: 'Product / buying', color: '#b35c00' },
  { key: 'concern', label: 'Concern / complaint', color: '#c62a2a' },
  { key: 'feedback', label: 'Feedback / praise', color: '#138a52' },
  { key: 'about', label: 'About the video', color: '#5b5868' },
  { key: 'emoji', label: 'Emoji / reaction', color: '#d6246e' },
  { key: 'spam', label: 'Spam', color: '#8a8595' },
  { key: 'other', label: 'Not sorted yet', color: '#a29db0' },
];
const CAT = Object.fromEntries(CATS.map((c) => [c.key, c])) as Record<Category, (typeof CATS)[number]>;

const thumb = (m: Media) => (m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url);
const kind = (m: Media) => (m.media_product_type === 'REELS' ? 'Reel' : m.media_type === 'CAROUSEL_ALBUM' ? 'Carousel' : m.media_type === 'VIDEO' ? 'Video' : 'Post');

const fmt = (n?: number) => (n === undefined ? '–' : n >= 10000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : n.toLocaleString());

interface Overview { followers?: number; posts?: number; insights?: Insights; insightsError?: string }

function OverviewStrip() {
  const [o, setO] = useState<Overview | null>(null);
  useEffect(() => { api<{ overview: Overview | null }>('/overview').then((r) => setO(r.overview)).catch(() => setO(null)); }, []);
  if (!o) return null;
  const i = o.insights;
  return (
    <div className="card overview">
      <div><b>{fmt(o.followers)}</b><span>Followers</span></div>
      <div><b>{fmt(o.posts)}</b><span>Posts</span></div>
      <div><b>{fmt(i?.reach)}</b><span>Reach · 28 days</span></div>
      <div><b>{fmt(i?.views)}</b><span>Views · 28 days</span></div>
      <div><b>{fmt(i?.accounts_engaged)}</b><span>Engaged accounts</span></div>
      {o.insightsError && <p className="hint span-all">Reach and views need the insights permission. See the Posts section of the README.</p>}
    </div>
  );
}

function ago(iso?: string) {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  if (s < 86400 * 30) return `${Math.round(s / 86400)}d`;
  return new Date(iso).toLocaleDateString();
}

export default function Posts({ aiEnabled, onSetupAi }: { aiEnabled: boolean; onSetupAi: () => void }) {
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<Post | null>(null);

  const load = useCallback(() => {
    setError('');
    api<{ posts: Post[] }>('/posts')
      .then((r) => setPosts(r.posts))
      .catch((e) => { setPosts([]); setError((e as Error).message); });
  }, []);
  useEffect(load, [load]);

  if (open) return <PostDetail post={open} onBack={() => { setOpen(null); load(); }} aiEnabled={aiEnabled} onSetupAi={onSetupAi} />;

  return (
    <>
      <div className="row-between head">
        <div>
          <h1>Posts</h1>
          <p className="muted">What people are saying under each post, and what Polichu did there.</p>
        </div>
        <button onClick={load}>Refresh</button>
      </div>
      <OverviewStrip />
      {error && <p className="error">{error}</p>}
      <div className="posts">
        {posts === null && <p className="muted">Loading your posts…</p>}
        {posts?.length === 0 && !error && <div className="empty">No posts yet, or your Instagram account isn’t connected.</div>}
        {posts?.map((p) => (
          <button key={p.id} className="post" onClick={() => setOpen(p)}>
            <div className="post-img">
              {thumb(p) ? <img src={thumb(p)} alt="" loading="lazy" /> : <span>{kind(p)}</span>}
              <span className="kind">{kind(p)}</span>
            </div>
            <div className="post-body">
              <div className="caption">{p.caption || 'No caption'}</div>
              <div className="meta">💬 {p.comments_count ?? 0} · ❤️ {p.like_count ?? 0}</div>
              {(p.stats.triggered > 0 || p.stats.linksSent > 0) && (
                <div className="meta rbx">✦ {p.stats.triggered} triggered · {p.stats.linksSent} links · {p.stats.clicks} clicks</div>
              )}
            </div>
          </button>
        ))}
      </div>
    </>
  );
}

function PostDetail({ post, onBack, aiEnabled, onSetupAi }: { post: Post; onBack: () => void; aiEnabled: boolean; onSetupAi: () => void }) {
  const [data, setData] = useState<CommentsResponse | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Category | 'all'>('all');
  const [hideMine, setHideMine] = useState(true);

  const load = useCallback(() => {
    setError('');
    setData(null);
    api<CommentsResponse>(`/posts/${post.id}/comments`)
      .then(setData)
      .catch((e) => setError((e as Error).message));
  }, [post.id]);
  useEffect(load, [load]);
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const visible = useMemo(
    () => (data?.comments ?? []).filter((c) => (filter === 'all' || c.category === filter) && !(hideMine && c.mine)),
    [data, filter, hideMine]
  );
  const total = data?.comments.filter((c) => !(hideMine && c.mine)).length ?? 0;

  const [ins, setIns] = useState<{ insights: Insights | null; error?: string } | null>(null);
  useEffect(() => {
    api<{ insights: Insights | null; error?: string }>(`/posts/${post.id}/insights?reel=${post.media_product_type === 'REELS' ? 1 : 0}`)
      .then(setIns)
      .catch((e) => setIns({ insights: null, error: (e as Error).message }));
  }, [post.id, post.media_product_type]);

  const [summary, setSummary] = useState<PostSummary | null>(null);
  const [summaryBusy, setSummaryBusy] = useState(false);
  const [summaryErr, setSummaryErr] = useState('');
  async function summarize() {
    setSummaryBusy(true);
    setSummaryErr('');
    try {
      setSummary(await api<PostSummary>(`/posts/${post.id}/summary`, { body: {} }));
    } catch (e) {
      setSummaryErr((e as Error).message);
    } finally {
      setSummaryBusy(false);
    }
  }

  return (
    <>
      <button className="link back" onClick={onBack}>← All posts</button>
      <div className="post-head card">
        {thumb(post) ? <img src={thumb(post)} alt="" /> : <div className="post-ph">{kind(post)}</div>}
        <div>
          <span className="pill dim">{kind(post)}</span>
          <p className="caption-full">{post.caption || 'No caption'}</p>
          <div className="stats">
            <div><b>{post.comments_count ?? 0}</b><span>Comments</span></div>
            <div><b>{post.stats.triggered}</b><span>Triggered</span></div>
            <div><b>{post.stats.linksSent}</b><span>Links sent</span></div>
            <div><b>{post.stats.clicks}</b><span>Clicks</span></div>
          </div>
          {ins?.insights && (
            <div className="stats insights">
              <div><b>{fmt(ins.insights.views)}</b><span>Views</span></div>
              <div><b>{fmt(ins.insights.reach)}</b><span>Reach</span></div>
              <div><b>{fmt(ins.insights.saved)}</b><span>Saves</span></div>
              <div><b>{fmt(ins.insights.shares)}</b><span>Shares</span></div>
              {ins.insights.ig_reels_avg_watch_time !== undefined && (
                <div><b>{(ins.insights.ig_reels_avg_watch_time / 1000).toFixed(1)}s</b><span>Avg watch</span></div>
              )}
            </div>
          )}
          {ins?.error && <p className="hint">{ins.error}</p>}
          {post.permalink && <a href={post.permalink} target="_blank" rel="noreferrer" className="hint">Open on Instagram ↗</a>}
        </div>
      </div>

      {aiEnabled && (
        <div className="card asks">
          <div className="row-between">
            <h3 style={{ margin: 0 }}>What people keep asking</h3>
            <button onClick={summarize} disabled={summaryBusy}>{summaryBusy ? 'Reading comments…' : summary ? 'Refresh' : 'Summarize'}</button>
          </div>
          {summaryErr && <p className="error">{summaryErr}</p>}
          {summary && summary.topics.length === 0 && <p className="muted" style={{ margin: '8px 0 0' }}>No questions, buying or collab asks under this post yet.</p>}
          {summary && summary.topics.length > 0 && (
            <ol>
              {summary.topics.map((t, i) => (
                <li key={i}><span className="pc-cat" style={{ ['--c' as string]: CAT[t.kind].color }}>{t.count}×</span> {t.question}</li>
              ))}
            </ol>
          )}
          {!summary && !summaryErr && <p className="hint">Groups the questions, buying asks, collab requests and concerns under this post, so you know what to answer in a pinned comment or your next video.</p>}
        </div>
      )}

      {!aiEnabled && (
        <div className="warn" style={{ marginBottom: 14 }}>
          Emoji reactions and keyword comments are sorted for free. To sort the rest (questions, collabs, product asks, concerns…),
          add an Anthropic API key. <button className="link-inline" onClick={onSetupAi}>Set up AI sorting</button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">Loading and sorting comments…</p>}

      {data && (
        <>
          <div className="chips" role="group" aria-label="Filter by category">
            <button className={`chip ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>All <b>{total}</b></button>
            {CATS.filter((c) => data.counts[c.key] > 0).map((c) => (
              <button key={c.key} className={`chip ${filter === c.key ? 'on' : ''}`} onClick={() => setFilter(c.key)} style={{ ['--c' as string]: c.color }}>
                <i /> {c.label} <b>{data.counts[c.key]}</b>
              </button>
            ))}
          </div>
          <div className="row-between" style={{ margin: '4px 0 10px' }}>
            <label className="hint check"><input type="checkbox" checked={hideMine} onChange={(e) => setHideMine(e.target.checked)} /> Hide my own comments</label>
            <span className="hint">
              {data.unsorted > 0 ? `${data.unsorted} comments still being sorted, refresh in a moment · ` : ''}
              <button className="link" onClick={load}>Refresh</button>
            </span>
          </div>
          <div className="card pc-list">
            {visible.length === 0 && <p className="muted" style={{ margin: 0 }}>No comments here.</p>}
            {visible.map((c) => <CommentRow key={c.id} c={c} mediaId={post.id} aiEnabled={aiEnabled} />)}
          </div>
          {data.comments.length >= 500 && <p className="hint">Showing the latest 500 comments.</p>}
        </>
      )}
    </>
  );
}

interface Draft { reply: string; confidence: 'high' | 'medium' | 'low'; needsHuman: boolean; reason: string; sources: string[]; warnings: string[] }

function CommentRow({ c, mediaId, aiEnabled }: { c: SortedComment; mediaId: string; aiEnabled: boolean }) {
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState(c.username ? `@${c.username} ` : '');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [drafting, setDrafting] = useState(false);
  const cat = CAT[c.category];
  const canDraft = aiEnabled && !c.mine && !!c.text.trim() && c.category !== 'spam' && c.category !== 'emoji';

  async function makeDraft() {
    setDrafting(true);
    try {
      const d = await api<Draft>(`/comments/${c.id}/draft`, { body: { mediaId, text: c.text, username: c.username, category: c.category } });
      setDraft(d);
      if (d.reply) setText(d.reply);
      setReplying(true);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setDrafting(false);
    }
  }

  async function send() {
    setBusy(true);
    try {
      await api(`/comments/${c.id}/reply`, { body: { text, mediaId, username: c.username } });
      toast('Reply posted');
      setSent(true);
      setReplying(false);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pc">
      <Avatar name={c.username || '?'} size={38} />
      <div className="pc-body">
        <div className="pc-top">
          <b>{c.username ? '@' + c.username : 'someone'}</b>
          <span className="hint">{ago(c.timestamp)}{c.likes ? ` · ❤️ ${c.likes}` : ''}</span>
          <span className="pc-cat" style={{ ['--c' as string]: cat.color }}>{cat.label}</span>
        </div>
        <div className="pc-text">{c.text}</div>
        {!c.mine && !replying && (
          <div className="row" style={{ gap: 14 }}>
            <button className="link" onClick={() => setReplying(true)}>{sent ? 'Replied ✓ · Reply again' : 'Reply'}</button>
            {canDraft && <button className="link" onClick={makeDraft} disabled={drafting}>{drafting ? 'Drafting…' : '✨ Draft reply'}</button>}
          </div>
        )}
        {replying && (
          <div className="pc-reply">
            {draft && (
              <p className={`draft-note ${draft.needsHuman ? 'warn' : ''}`}>
                {draft.needsHuman ? '✋ Needs you: ' : `✨ AI draft (${draft.confidence} confidence). Check it before posting. `}
                {draft.reason}
              </p>
            )}
            <textarea rows={2} value={text} maxLength={2200} onChange={(e) => setText(e.target.value)} aria-label={`Reply to ${c.username || 'comment'}`} autoFocus />
            <div className="row">
              <button className="primary" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Posting…' : 'Post reply'}</button>
              <button onClick={() => setReplying(false)}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
