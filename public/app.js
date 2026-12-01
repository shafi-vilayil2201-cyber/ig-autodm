// AutoDM dashboard (no framework)
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const get = (o, p) => p.split('.').reduce((x, k) => x?.[k], o);
const set = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((x, k) => (x[k] ??= {}), o)[last] = v; };

async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json' },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2400);
}

let status = {};
let automations = [];
let media = null;
let cur = null; // automation being edited

// ---- tabs -------------------------------------------------------------------
function show(tab) {
  $$('.panel').forEach((p) => p.classList.add('hidden'));
  $('#tab-' + tab).classList.remove('hidden');
  $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab || (tab === 'editor' && b.dataset.tab === 'automations')));
  if (tab === 'activity') loadLogs();
  if (tab === 'settings') renderSettings();
}
$$('.tab').forEach((b) => (b.onclick = () => show(b.dataset.tab)));

// ---- status -----------------------------------------------------------------
async function loadStatus() {
  status = await api('/status');
  $('#account').innerHTML = status.connected
    ? `${status.picture ? `<img src="${esc(status.picture)}" alt="">` : ''}<b>@${esc(status.username)}</b>${status.dryRun ? '<span class="pill dim">dry run</span>' : '<span class="pill ok">connected</span>'}`
    : '<span class="pill bad">not connected</span>';
  $('#banner').innerHTML = status.connected
    ? ''
    : 'Your Instagram account isn’t connected yet. <a href="#" id="go-settings">Open Settings</a> to finish setup.';
  $('#go-settings')?.addEventListener('click', (e) => { e.preventDefault(); show('settings'); });
  $('#pv-account').textContent = status.username || 'your_account';
}

// ---- automation list ----------------------------------------------------------
const TRIGGER_LABEL = { comment: 'Comment', story_reply: 'Story reply', dm: 'DM' };

function describe(a) {
  const t = a.trigger;
  const where = t.type === 'comment' ? (t.posts === 'selected' ? `${t.mediaIds.length} selected post(s)` : 'any post or reel') : t.type === 'dm' ? 'any DM' : 'any story';
  const what = t.match === 'keywords' ? `containing “${t.keywords.join('”, “')}”` : 'with any text';
  const extras = [a.publicReply.enabled && 'public reply', a.opening.enabled && 'button', a.followGate.enabled && 'follow gate'].filter(Boolean);
  return `${TRIGGER_LABEL[t.type]} on ${where} ${what} → DM link${extras.length ? ' · ' + extras.join(' · ') : ''}`;
}

async function loadAutomations() {
  automations = await api('/automations');
  const list = $('#auto-list');
  if (!automations.length) {
    list.innerHTML = `<div class="empty"><h3>No automations yet</h3><p>Create one to start DMing your link to everyone who comments.</p><button class="primary" onclick="openEditor()">+ New automation</button></div>`;
    return;
  }
  list.innerHTML = automations.map((a) => `
    <div class="auto" data-id="${a.id}">
      <div class="row-between">
        <div class="name">${esc(a.name)}</div>
        <label class="switch" onclick="event.stopPropagation()"><input type="checkbox" data-toggle="${a.id}" ${a.enabled ? 'checked' : ''}><span></span></label>
      </div>
      <div class="desc">${esc(describe(a))}</div>
      <div class="desc">🔗 ${esc(a.final.url)}</div>
      <div class="stats">
        <div><b>${a.stats.triggered}</b><span>Triggers</span></div>
        <div><b>${a.stats.linksSent}</b><span>Links sent</span></div>
        <div><b>${a.stats.clicks}</b><span>Clicks</span></div>
        <div><b>${a.stats.followAsks}</b><span>Follow asks</span></div>
      </div>
    </div>`).join('');
  $$('.auto').forEach((el) => (el.onclick = () => openEditor(automations.find((a) => a.id === el.dataset.id))));
  $$('[data-toggle]').forEach((el) => (el.onchange = async () => {
    await api('/automations/' + el.dataset.toggle, { method: 'PUT', body: { enabled: el.checked } });
    toast(el.checked ? 'Automation is live' : 'Automation paused');
  }));
}

$('#new-auto').onclick = () => openEditor();
$('#back').onclick = () => { show('automations'); loadAutomations(); };

$('#test-btn').onclick = async () => {
  const { match } = await api('/preview', { method: 'POST', body: { type: 'comment', text: $('#test-text').value } });
  $('#test-result').innerHTML = match ? `✅ <b>${esc(match.name)}</b> would DM this person.` : '❌ No live automation matches this comment.';
};
$('#test-text').onkeydown = (e) => e.key === 'Enter' && $('#test-btn').click();

// ---- editor ---------------------------------------------------------------------
const blank = () => ({
  name: '',
  enabled: true,
  trigger: { type: 'comment', posts: 'all', mediaIds: [], match: 'keywords', keywords: [] },
  publicReply: { enabled: true, texts: ['Sent you a DM {username} 📩', 'Check your DMs! 🙌', 'Just sent it over 🔥'] },
  opening: { enabled: true, text: '', button: '' },
  followGate: { enabled: false, text: '', button: '' },
  final: { text: '', button: '', url: '' },
  oncePerUser: true,
});

function openEditor(a) {
  cur = structuredClone(a || blank());
  $('#delete').classList.toggle('hidden', !cur.id);
  $('#form-error').textContent = '';
  const f = $('#form');
  $$('[name]', f).forEach((el) => {
    const v = get(cur, el.name);
    if (el.type === 'checkbox') el.checked = !!v;
    else if (el.name === 'publicReply.texts') el.value = (v || []).join('\n');
    else if (el.name === 'trigger.keywords') el.value = (v || []).join(', ');
    else el.value = v ?? '';
  });
  show('editor');
  refreshEditor();
  if (cur.trigger.posts === 'selected') loadMedia();
}

function readForm() {
  $$('#form [name]').forEach((el) => {
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.name === 'publicReply.texts') v = v.split('\n').filter((x) => x.trim());
    if (el.name === 'trigger.keywords') v = v.split(',').map((x) => x.trim()).filter(Boolean);
    set(cur, el.name, v);
  });
  if (cur.followGate.enabled) cur.opening.enabled = true;
}

function refreshEditor() {
  $$('.seg').forEach((seg) => $$('button', seg).forEach((b) => b.classList.toggle('on', get(cur, seg.dataset.name) === b.dataset.value)));
  $$('[data-show]').forEach((el) => {
    const [p, val] = el.dataset.show.split('=');
    const v = get(cur, p);
    el.classList.toggle('hidden', val === undefined ? !v : v !== val);
  });
  $('[name="opening.enabled"]').checked = cur.opening.enabled;
  $('[name="opening.enabled"]').disabled = cur.followGate.enabled;
  $('#step-public').classList.toggle('hidden', cur.trigger.type !== 'comment'); // public reply only for comments
  renderMediaGrid();
  renderPreview();
}

$('#form').addEventListener('input', () => { readForm(); refreshEditor(); });
$('#form').addEventListener('change', () => { readForm(); refreshEditor(); });
$$('.seg').forEach((seg) => seg.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  set(cur, seg.dataset.name, b.dataset.value);
  if (seg.dataset.name === 'trigger.posts' && b.dataset.value === 'selected') loadMedia();
  refreshEditor();
}));

async function loadMedia() {
  if (media) return renderMediaGrid();
  $('#media-grid').innerHTML = '<p class="hint">Loading your posts…</p>';
  try {
    media = (await api('/media')).data || [];
  } catch (e) {
    media = [];
    $('#media-grid').innerHTML = `<p class="error">${esc(e.message)}</p>`;
    return;
  }
  renderMediaGrid();
}

function renderMediaGrid() {
  const grid = $('#media-grid');
  if (!media || cur.trigger.posts !== 'selected') return;
  if (!media.length) { grid.innerHTML = '<p class="hint">No posts found. Connect your account in Settings first.</p>'; return; }
  grid.innerHTML = media.map((m) => {
    const img = m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url;
    const on = cur.trigger.mediaIds.includes(m.id);
    return `<div class="media ${on ? 'on' : ''}" data-mid="${esc(m.id)}" style="${img ? `background-image:url('${esc(img)}')` : ''}" title="${esc(m.caption || '')}"><span>${esc((m.media_product_type === 'REELS' ? '🎬 ' : '') + (m.caption || 'No caption').slice(0, 40))}</span></div>`;
  }).join('');
  $$('.media', grid).forEach((el) => (el.onclick = () => {
    const ids = cur.trigger.mediaIds;
    const i = ids.indexOf(el.dataset.mid);
    i >= 0 ? ids.splice(i, 1) : ids.push(el.dataset.mid);
    refreshEditor();
  }));
}

function renderPreview() {
  const a = cur;
  const u = '@sarah.creates';
  const fill = (s) => (s || '').replaceAll('{username}', u).replaceAll('{name}', 'Sarah');
  const kw = a.trigger.match === 'keywords' && a.trigger.keywords[0] ? a.trigger.keywords[0] : 'Love this! 😍';
  const me = status.username || 'your_account';
  let h = '';

  if (a.trigger.type === 'comment') {
    h += `<div class="sys">On your post</div><div class="comment"><b>sarah.creates</b> ${esc(kw)}</div>`;
    if (a.publicReply.enabled && a.publicReply.texts.length) h += `<div class="comment reply"><b>${esc(me)}</b> ${esc(fill(a.publicReply.texts[0]))}</div>`;
    h += `<div class="sys">In DMs</div>`;
  } else {
    h += `<div class="sys">${a.trigger.type === 'story_reply' ? 'Replied to your story' : 'DM'}</div><div class="bubble me">${esc(kw)}</div>`;
  }

  if (a.opening.enabled) {
    h += `<div class="bubble">${esc(fill(a.opening.text || 'Hey {username}! Tap below and I’ll send you the link 👇'))}<span class="btn">${esc(a.opening.button || 'Send me the link')}</span></div>`;
    h += `<div class="bubble me">${esc(a.opening.button || 'Send me the link')}</div>`;
  }
  if (a.followGate.enabled) {
    h += `<div class="sys">If they don’t follow you yet</div>`;
    h += `<div class="bubble">${esc(fill(a.followGate.text || 'Looks like you’re not following me yet 👀 Follow, then tap the button and I’ll send the link right away.'))}<span class="btn">Visit profile</span><span class="btn">${esc(a.followGate.button || 'I’m following ✅')}</span></div>`;
  }
  h += `<div class="bubble">${esc(fill(a.final.text || 'Here’s your link 👇'))}<span class="btn">${esc(a.final.button || 'Open link')}</span></div>`;
  $('#preview').innerHTML = h;
}

$('#form').onsubmit = async (e) => {
  e.preventDefault();
  readForm();
  $('#form-error').textContent = '';
  try {
    const saved = cur.id
      ? await api('/automations/' + cur.id, { method: 'PUT', body: cur })
      : await api('/automations', { method: 'POST', body: cur });
    cur = saved;
    toast('Saved ✓');
    show('automations');
    loadAutomations();
  } catch (err) {
    $('#form-error').textContent = err.message;
  }
};

$('#delete').onclick = async () => {
  if (!cur.id || !confirm(`Delete “${cur.name}”?`)) return;
  await api('/automations/' + cur.id, { method: 'DELETE' });
  toast('Deleted');
  show('automations');
  loadAutomations();
};

// ---- activity ------------------------------------------------------------------
const EVENT_LABEL = {
  comment: 'Comment', dm: 'DM', story_reply: 'Story reply', public_reply: 'Public reply', opening_sent: 'Opening DM',
  follow_ask: 'Asked to follow', link_sent: 'Link sent', skipped: 'Skipped', no_match: 'No match', error: 'Error',
  connected: 'Connected', token_refreshed: 'Token refreshed',
};
async function loadLogs() {
  const logs = await api('/logs');
  $('#logs').innerHTML = logs.length
    ? logs.map((l) => `<tr><td>${new Date(l.at).toLocaleString()}</td><td><span class="ev ${esc(l.type)}">${esc(EVENT_LABEL[l.type] || l.type)}</span></td><td>${esc(l.automation || '')}</td><td>${esc(l.user ? (/^\d+$/.test(l.user) ? l.user : '@' + l.user) : '')}</td><td>${esc(l.message || l.text || '')}</td></tr>`).join('')
    : '<tr><td colspan="5" class="muted">Nothing yet. Comment on one of your posts from another account to test.</td></tr>';
}
$('#refresh-logs').onclick = loadLogs;

// ---- settings ------------------------------------------------------------------
function renderSettings() {
  $('#conn-state').innerHTML = status.connected
    ? `<p>Connected as <b>@${esc(status.username)}</b>. Token last refreshed ${esc(new Date(status.tokenRefreshedAt).toLocaleDateString())}.</p>`
    : '<p class="muted">Not connected.</p>';
  const row = (k, v) => `<dt>${k}</dt><dd>${v ? esc(v) : '<span class="error">not set</span>'}</dd><dd>${v ? `<button type="button" data-copy="${esc(v)}">Copy</button>` : ''}</dd>`;
  $('#webhook-info').innerHTML =
    row('Callback URL', status.webhookUrl) +
    `<dt>Verify token</dt><dd>${status.verifyToken ? 'the VERIFY_TOKEN value in your .env' : '<span class="error">VERIFY_TOKEN not set in .env</span>'}</dd><dd></dd>` +
    row('Privacy policy URL', status.privacyUrl);
  $$('[data-copy]').forEach((b) => (b.onclick = () => { navigator.clipboard.writeText(b.dataset.copy); toast('Copied'); }));

  const items = [
    [!!status.publicUrl, 'PUBLIC_URL set to a public https address'],
    [!!status.verifyToken, 'VERIFY_TOKEN set'],
    [status.appSecretSet, 'APP_SECRET set (webhook signatures are checked)'],
    [status.connected, 'Instagram account connected'],
    [automations.some((a) => a.enabled), 'At least one live automation'],
    [status.passwordSet, 'ADMIN_PASSWORD set (dashboard is protected)'],
  ];
  $('#checklist').innerHTML = items.map(([ok, t]) => `<li class="${ok ? 'done' : ''}">${esc(t)}</li>`).join('');
}

$('#connect-form').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const r = await api('/connect', { method: 'POST', body: { token: $('#token').value } });
    $('#token').value = '';
    toast(`Connected as @${r.username}`);
    if (r.subscribed !== true) alert('Connected, but webhook subscription failed: ' + r.subscribed);
    media = null;
    await loadStatus();
    renderSettings();
  } catch (err) {
    alert('Could not connect: ' + err.message);
  }
};
$('#subscribe').onclick = async () => {
  try { await api('/subscribe', { method: 'POST' }); toast('Webhooks subscribed'); } catch (e) { alert(e.message); }
};
$('#disconnect').onclick = async () => {
  if (!confirm('Disconnect your Instagram account? Automations stop until you reconnect.')) return;
  await api('/disconnect', { method: 'POST' });
  await loadStatus();
  renderSettings();
};

// ---- boot ------------------------------------------------------------------------
window.openEditor = openEditor;
loadStatus().then(loadAutomations);
