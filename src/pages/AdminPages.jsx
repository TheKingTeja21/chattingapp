import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  ArrowRight, ArrowUpRight, BellRing, BookOpen, CheckCircle2, Edit3, FileText, Flag,
  Image as ImageIcon, LayoutDashboard, LockKeyhole, LogOut, Megaphone, MessageCircle,
  Paperclip, Plus, Send, Settings, ShieldCheck, Trash2, Upload, Users, Video, X
} from 'lucide-react';
import { Meta, createClientId, fileToBase64, formatPostDate, slugifyTitle } from '../utils/seo';
import { NavLink } from '../components/Layout';
import { CallModal } from '../components/CallModal';

async function adminApi(url, options = {}) {
  const r = await fetch(url, {
    credentials: 'include',
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) }
  });
  let data = {};
  try { data = await r.json(); } catch {}
  if (!r.ok) throw new Error(data.error || 'Request failed.');
  return data;
}

function base64UrlToBytes(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(b64);
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}

export function AdminLoginPage({ navigate }) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    adminApi('/api/admin/status').then(d => {
      setConfigured(d.configured);
      setUsername(d.username || 'admin');
      if (d.authenticated) navigate('/admin', { replace: true });
    }).catch(() => {});
  }, [navigate]);

  const submit = async e => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await adminApi('/api/admin/login', { method: 'POST', body: JSON.stringify({ username, password }) });
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="gate-shell">
      <Meta title="Admin Sign In — NAGEENA" description="NAGEENA administrator sign in." noindex />
      <div className="gate-card">
        <div className="eyebrow"><ShieldCheck size={13} /> NAGEENA ADMIN STUDIO</div>
        <h1>Admin Sign In</h1>
        <p>Sign in with your administrator credentials. The shared chat password is not accepted here.</p>
        {!configured && <div className="alert alert-error">ADMIN_PASSWORD_HASH is not configured on the server.</div>}
        <form onSubmit={submit}>
          <div className="form-group">
            <label>Admin username</label>
            <input className="input" value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" required />
          </div>
          <div className="form-group">
            <label>Admin password</label>
            <input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required />
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={busy || !configured}>
            {busy ? 'Signing in…' : 'Enter Admin Studio'} <ArrowRight size={16} />
          </button>
        </form>
        {error && <div className="alert alert-error">{error}</div>}
      </div>
    </div>
  );
}

export function AdminRouter({ currentPath, navigate }) {
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [adminName, setAdminName] = useState('admin');
  const [overview, setOverview] = useState(null);
  const [posts, setPosts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [messages, setMessages] = useState([]);
  const [reports, setReports] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [media, setMedia] = useState([]);
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Blog editor state
  const [editId, setEditId] = useState(null);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [category, setCategory] = useState('SLOW LIVING');
  const [status, setStatus] = useState('published');
  const [imageUrl, setImageUrl] = useState('');
  const [readTime, setReadTime] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [metaDesc, setMetaDesc] = useState('');
  const [keywords, setKeywords] = useState('');
  const [content, setContent] = useState('');
  const [savingPost, setSavingPost] = useState(false);
  const [newCategory, setNewCategory] = useState('');

  // Chat & moderation state
  const [chatConnected, setChatConnected] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const [chatTyping, setChatTyping] = useState('');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [callMode, setCallMode] = useState(null);
  const socketRef = useRef(null);
  const chatBottomRef = useRef(null);

  // Settings & push state
  const [pushState, setPushState] = useState('idle');
  const [newSharedPassword, setNewSharedPassword] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  const loadAll = async () => {
    const [o, p, m, r, a, sess, med, sett, site] = await Promise.all([
      adminApi('/api/admin/overview'),
      adminApi('/api/admin/posts'),
      adminApi('/api/admin/messages'),
      adminApi('/api/admin/reports'),
      adminApi('/api/admin/announcements'),
      adminApi('/api/admin/sessions'),
      adminApi('/api/admin/media'),
      adminApi('/api/admin/settings'),
      adminApi('/api/site')
    ]);
    setOverview(o);
    setPosts(p);
    setMessages([...m].reverse());
    setReports(r);
    setAnnouncements(a);
    setSessions(sess);
    setMedia(med);
    setSettings(sett);
    setCategories(site.categories || []);
  };

  useEffect(() => {
    adminApi('/api/admin/status').then(d => {
      if (!d.authenticated) navigate('/admin/login', { replace: true });
      else { setAuthenticated(true); setAdminName(d.username || 'admin'); }
    }).catch(() => navigate('/admin/login', { replace: true })).finally(() => setChecking(false));
  }, [navigate]);

  useEffect(() => {
    if (!authenticated) return;
    loadAll().catch(e => setError(e.message));
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration().then(reg => reg?.pushManager.getSubscription()).then(sub => {
        if (sub) setPushState('enabled');
      }).catch(() => {});
    }
    const s = io({ withCredentials: true, auth: { role: 'admin' } });
    socketRef.current = s;
    s.on('connect', () => setChatConnected(true));
    s.on('disconnect', () => setChatConnected(false));
    s.on('presence', onlineUsers => setOverview(old => old ? { ...old, online: onlineUsers.length, onlineUsers } : old));
    s.on('message:new', msg => setMessages(old => old.some(x => String(x.id) === String(msg.id)) ? old : [...old, msg]));
    s.on('message:updated', msg => setMessages(old => old.map(x => String(x.id) === String(msg.id) ? msg : x)));
    s.on('message:deleted', id => setMessages(old => old.filter(m => String(m.id) !== String(id))));
    s.on('typing', t => setChatTyping(t.isTyping ? `${t.name} is typing…` : ''));
    return () => { socketRef.current = null; s.disconnect(); };
  }, [authenticated]);

  useEffect(() => {
    if (currentPath === '/admin/chat') chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, chatTyping, currentPath]);

  const logout = async () => {
    await adminApi('/api/admin/logout', { method: 'POST' }).catch(() => {});
    socketRef.current?.disconnect();
    navigate('/admin/login', { replace: true });
  };

  const resetPostForm = () => {
    setEditId(null); setTitle(''); setSlug(''); setSlugTouched(false); setCategory('SLOW LIVING');
    setStatus('published'); setImageUrl(''); setReadTime(''); setExcerpt(''); setSeoTitle('');
    setMetaDesc(''); setKeywords(''); setContent('');
  };

  const startEditPost = p => {
    setEditId(p.id); setTitle(p.title); setSlug(p.slug); setSlugTouched(true); setCategory(p.category);
    setStatus(p.status || (p.published ? 'published' : 'draft')); setImageUrl(p.image_url || '');
    setReadTime(p.read_time || ''); setExcerpt(p.excerpt || ''); setSeoTitle(p.seo_title || '');
    setMetaDesc(p.meta_description || ''); setKeywords(p.keywords || ''); setContent(p.content || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const savePost = async e => {
    e.preventDefault();
    setSavingPost(true); setError(''); setNotice('');
    try {
      const payload = { title, slug, category, status, imageUrl, readTime, excerpt, seoTitle, metaDescription: metaDesc, keywords, content };
      if (editId) {
        await adminApi(`/api/admin/posts/${editId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        setNotice('Blog post updated and sitemap.xml synced.');
      } else {
        await adminApi('/api/admin/posts', { method: 'POST', body: JSON.stringify(payload) });
        setNotice('Blog post saved and sitemap.xml updated.');
      }
      resetPostForm();
      await loadAll();
    } catch (err) { setError(err.message); } finally { setSavingPost(false); }
  };

  const deletePost = async p => {
    if (!window.confirm(`Delete "${p.title}"?`)) return;
    try {
      await adminApi(`/api/admin/posts/${p.id}`, { method: 'DELETE' });
      if (editId === p.id) resetPostForm();
      await loadAll();
      setNotice('Post deleted.');
    } catch (err) { setError(err.message); }
  };

  const insertSnippet = snippet => setContent(c => `${c}${c && !c.endsWith('\n') ? '\n\n' : ''}${snippet}`);

  const uploadMediaFile = async (e, assignToCover = false) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await adminApi('/api/admin/media', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, mimeType: file.type || 'image/jpeg', dataBase64 })
      });
      if (assignToCover && res.media?.url) setImageUrl(res.media.url);
      await loadAll();
      setNotice(`Uploaded ${file.name} to Media Library.`);
    } catch (err) { setError(err.message); }
  };

  const deleteMedia = async id => {
    if (!window.confirm('Remove this media item?')) return;
    try { await adminApi(`/api/admin/media/${id}`, { method: 'DELETE' }); await loadAll(); }
    catch (err) { setError(err.message); }
  };

  const addCategory = async e => {
    e.preventDefault();
    if (!newCategory.trim()) return;
    try {
      await adminApi('/api/admin/categories', { method: 'POST', body: JSON.stringify({ name: newCategory.trim() }) });
      setNewCategory('');
      await loadAll();
      setNotice('Category added.');
    } catch (err) { setError(err.message); }
  };

  const sendAdminMessage = e => {
    e.preventDefault();
    const text = chatDraft.trim();
    const s = socketRef.current;
    if (!text) return;
    if (!s || !s.connected) { setError('Admin chat connecting…'); s?.connect?.(); return; }
    setChatDraft('');
    s.emit('typing', false);
    s.timeout(10000).emit('message:send', { text, clientId: createClientId() }, (err, r) => {
      if (err || !r?.ok) { setChatDraft(cur => cur || text); setError(r?.error || 'Failed to send.'); }
    });
  };

  const removeMessage = async id => {
    if (!window.confirm('Delete this chat message?')) return;
    try { await adminApi(`/api/admin/messages/${id}`, { method: 'DELETE' }); setNotice('Message deleted.'); }
    catch (err) { setError(err.message); }
  };

  const updateReport = async (id, nextStatus) => {
    try { await adminApi(`/api/admin/reports/${id}`, { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) }); await loadAll(); }
    catch (err) { setError(err.message); }
  };

  const publishAnnouncement = async e => {
    e.preventDefault();
    try {
      await adminApi('/api/admin/announcements', { method: 'POST', body: JSON.stringify({ title: annTitle, body: annBody }) });
      setAnnTitle(''); setAnnBody('');
      await loadAll();
      setNotice('Announcement broadcast to room.');
    } catch (err) { setError(err.message); }
  };

  const revokeSession = async sid => {
    try { await adminApi(`/api/admin/sessions/${encodeURIComponent(sid)}`, { method: 'DELETE' }); await loadAll(); setNotice('Session revoked.'); }
    catch (err) { setError(err.message); }
  };

  const saveSettings = async e => {
    e.preventDefault();
    setSavingSettings(true); setError(''); setNotice('');
    try {
      await adminApi('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ ...settings, newSharedPassword })
      });
      setNewSharedPassword('');
      await loadAll();
      setNotice('Settings saved.');
    } catch (err) { setError(err.message); } finally { setSavingSettings(false); }
  };

  const enablePush = async () => {
    setError(''); setPushState('working');
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) throw new Error('Browser push unsupported.');
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') throw new Error('Allow browser notifications first.');
      const { publicKey } = await adminApi('/api/admin/push/public-key');
      const reg = await navigator.serviceWorker.register('/sw.js');
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(publicKey) });
      await adminApi('/api/admin/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON(), deviceLabel: (navigator.platform || 'Admin device').slice(0, 100) }) });
      setPushState('enabled');
      await loadAll();
      setNotice('Push alerts enabled on this device.');
    } catch (err) { setPushState('idle'); setError(err.message); }
  };

  const disablePush = async () => {
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { await adminApi('/api/admin/push/subscribe', { method: 'DELETE', body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
      setPushState('idle');
      await loadAll();
      setNotice('Push alerts disabled.');
    } catch (err) { setError(err.message); }
  };

  const testPush = async () => {
    try { await adminApi('/api/admin/push/test', { method: 'POST' }); setNotice('Test push sent.'); }
    catch (err) { setError(err.message); }
  };

  if (checking || !authenticated) return <div className="gate-shell"><div className="gate-card"><span className="spinner" /> Opening Admin Studio…</div></div>;

  return (
    <div className="admin-shell">
      <Meta title="Admin Studio — NAGEENA" description="NAGEENA administration dashboard." noindex />
      <aside className="admin-sidebar">
        <div style={{ padding: '4px 10px 16px' }}>
          <div className="eyebrow">ADMIN STUDIO</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>Signed in as <strong>{adminName}</strong></div>
        </div>
        <NavLink to="/admin" navigate={navigate} className={`admin-nav-item ${currentPath === '/admin' ? 'active' : ''}`}><LayoutDashboard size={16} /> Overview</NavLink>
        <NavLink to="/admin/posts" navigate={navigate} className={`admin-nav-item ${currentPath === '/admin/posts' ? 'active' : ''}`}><BookOpen size={16} /> Blog Posts</NavLink>
        <NavLink to="/admin/chat" navigate={navigate} className={`admin-nav-item ${currentPath === '/admin/chat' ? 'active' : ''}`}><MessageCircle size={16} /> Chat & Users</NavLink>
        <NavLink to="/admin/settings" navigate={navigate} className={`admin-nav-item ${currentPath === '/admin/settings' ? 'active' : ''}`}><Settings size={16} /> Settings & Media</NavLink>
        <div style={{ marginTop: 'auto', display: 'grid', gap: 8, paddingTop: 16 }}>
          <a className="btn btn-outline btn-sm" href="/sitemap.xml" target="_blank" rel="noreferrer">sitemap.xml <ArrowUpRight size={13} /></a>
          <button type="button" className="btn btn-outline btn-sm" onClick={logout}><LogOut size={14} /> Sign out</button>
        </div>
      </aside>

      <main className="admin-main">
        {error && <div className="alert alert-error" style={{ marginBottom: 16 }} onClick={() => setError('')}>{error} <X size={14} /></div>}
        {notice && <div className="alert alert-success" style={{ marginBottom: 16 }} onClick={() => setNotice('')}><span><CheckCircle2 size={14} style={{ verticalAlign: 'middle' }} /> {notice}</span> <X size={14} /></div>}

        {currentPath === '/admin' && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', margin: '0 0 20px' }}>Dashboard Overview</h1>
            <div className="stats-grid">
              <div className="stat-card"><span>Online Now</span><b>{overview?.online ?? 0}</b></div>
              <div className="stat-card"><span>Published Stories</span><b>{overview?.postsPublished ?? 0}</b></div>
              <div className="stat-card"><span>Chat Messages</span><b>{overview?.messages ?? 0}</b></div>
              <div className="stat-card"><span>Pending Reports</span><b>{overview?.pendingReports ?? 0}</b></div>
            </div>
            <div className="admin-two-grid">
              <div className="admin-panel">
                <h2 style={{ fontFamily: 'var(--font-serif)', marginTop: 0 }}>Online Members</h2>
                {overview?.onlineUsers?.length ? overview.onlineUsers.map(u => (
                  <div className="online-user" key={u.id} style={{ marginBottom: 8 }}>
                    <div className="avatar">{u.name.slice(0, 1).toUpperCase()}</div>
                    <strong style={{ flex: 1 }}>{u.name}</strong>
                    <span className="badge">{u.isAdmin ? 'Admin' : 'Online'}</span>
                  </div>
                )) : <p style={{ color: 'var(--text-muted)' }}>No members currently online.</p>}
              </div>
              <div className="admin-panel">
                <h2 style={{ fontFamily: 'var(--font-serif)', marginTop: 0 }}>System Summary</h2>
                <p style={{ fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.7 }}>
                  Total blog entries: <strong>{overview?.postsTotal ?? 0}</strong><br />
                  Active sessions: <strong>{overview?.activeSessions ?? 0}</strong><br />
                  Media items stored: <strong>{overview?.mediaCount ?? 0}</strong><br />
                  Push devices registered: <strong>{overview?.pushDevices ?? 0}</strong>
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
                  <NavLink to="/admin/posts" navigate={navigate} className="btn btn-primary btn-sm">Write New Story</NavLink>
                  <NavLink to="/chat/room?role=admin" navigate={navigate} className="btn btn-outline btn-sm">Open Normal Chat</NavLink>
                  <NavLink to="/admin/chat" navigate={navigate} className="btn btn-outline btn-sm">Moderation</NavLink>
                </div>
              </div>
            </div>
          </>
        )}

        {currentPath === '/admin/posts' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
              <h1 style={{ fontFamily: 'var(--font-serif)', margin: 0 }}>{editId ? 'Edit Blog Post' : 'Create Blog Post'}</h1>
              {editId && <button type="button" className="btn btn-outline btn-sm" onClick={resetPostForm}>New Post</button>}
            </div>

            <div className="admin-two-grid">
              <form className="admin-panel" onSubmit={savePost}>
                <div className="form-group">
                  <label>Post Title</label>
                  <input className="input" value={title} onChange={e => { setTitle(e.target.value); if (!slugTouched) setSlug(slugifyTitle(e.target.value)); }} required />
                </div>
                <div className="form-group">
                  <label>URL Slug (/blog/slug)</label>
                  <input className="input" value={slug} onChange={e => { setSlugTouched(true); setSlug(slugifyTitle(e.target.value)); }} required />
                </div>
                <div className="admin-two-grid" style={{ marginBottom: 0 }}>
                  <div className="form-group">
                    <label>Category</label>
                    <select className="select" value={category} onChange={e => setCategory(e.target.value)}>
                      {(categories.length ? categories.map(c => c.name) : ['SLOW LIVING', 'PERSONAL GROWTH', 'LIFE NOTES', 'MINDFUL DAYS']).map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Status</label>
                    <select className="select" value={status} onChange={e => setStatus(e.target.value)}>
                      <option value="published">Published (in sitemap.xml)</option>
                      <option value="draft">Draft (hidden)</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label>Cover Image URL or Upload</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input className="input" value={imageUrl} onChange={e => setImageUrl(e.target.value)} placeholder="https://... or upload" />
                    <label className="btn btn-outline btn-sm" style={{ flexShrink: 0, margin: 0 }}>
                      <Upload size={14} /> Upload
                      <input type="file" hidden accept="image/*" onChange={e => uploadMediaFile(e, true)} />
                    </label>
                  </div>
                </div>
                <div className="form-group">
                  <label>Excerpt</label>
                  <textarea className="textarea" rows={2} value={excerpt} onChange={e => setExcerpt(e.target.value)} required />
                </div>
                <div className="form-group">
                  <label>SEO Title</label>
                  <input className="input" value={seoTitle} onChange={e => setSeoTitle(e.target.value)} placeholder={`${title || 'Article'} — NAGEENA`} />
                </div>
                <div className="form-group">
                  <label>SEO Meta Description ({(metaDesc || excerpt).length}/160)</label>
                  <textarea className="textarea" rows={2} value={metaDesc} onChange={e => setMetaDesc(e.target.value)} placeholder="Defaults to excerpt" />
                </div>
                <div className="form-group">
                  <label>SEO Keywords</label>
                  <input className="input" value={keywords} onChange={e => setKeywords(e.target.value)} placeholder="slow living, mindfulness, journal" />
                </div>
                <div className="form-group">
                  <label>Article Content (Rich-text formatting)</label>
                  <div className="rte-toolbar">
                    <button type="button" onClick={() => insertSnippet('## Heading')}>H2</button>
                    <button type="button" onClick={() => insertSnippet('### Subheading')}>H3</button>
                    <button type="button" onClick={() => insertSnippet('> Inspiring quote here')}>Quote</button>
                    <button type="button" onClick={() => insertSnippet('- First point\n- Second point')}>List</button>
                  </div>
                  <textarea className="textarea" rows={7} value={content} onChange={e => setContent(e.target.value)} required />
                </div>
                <button type="submit" className="btn btn-primary" disabled={savingPost}>
                  {savingPost ? 'Saving…' : editId ? 'Update Story' : 'Publish & Sync Sitemap'}
                </button>
              </form>

              <div>
                <div className="admin-panel">
                  <div className="eyebrow">GOOGLE SEARCH PREVIEW</div>
                  <div style={{ marginTop: 12 }}>
                    <div style={{ color: '#1a0dab', fontSize: 16, fontWeight: 600 }}>{seoTitle || `${title || 'Your Story'} — NAGEENA`}</div>
                    <div style={{ color: '#006621', fontSize: 12, margin: '3px 0' }}>/blog/{slug || 'your-slug'}</div>
                    <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>{(metaDesc || excerpt || 'Your SEO summary appears here.').slice(0, 160)}</div>
                  </div>
                </div>

                <div className="admin-panel">
                  <div className="eyebrow">CATEGORIES</div>
                  <form onSubmit={addCategory} style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <input className="input" value={newCategory} onChange={e => setNewCategory(e.target.value)} placeholder="New category name" />
                    <button type="submit" className="btn btn-outline btn-sm"><Plus size={14} /></button>
                  </form>
                </div>

                <div className="admin-panel">
                  <h3 style={{ fontFamily: 'var(--font-serif)', marginTop: 0 }}>All Stories ({posts.length})</h3>
                  {posts.map(p => (
                    <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '10px 0', borderTop: '1px solid var(--border)' }}>
                      <div>
                        <a href={`/blog/${p.slug}`} target="_blank" rel="noreferrer" style={{ fontWeight: 600, fontSize: 14 }}>{p.title} <ArrowUpRight size={12} /></a>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{p.status} · {p.category} · {formatPostDate(p.created_at)}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="icon-btn" onClick={() => startEditPost(p)} title="Edit"><Edit3 size={14} /></button>
                        <button type="button" className="icon-btn" onClick={() => deletePost(p)} title="Delete"><Trash2 size={14} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {currentPath === '/admin/chat' && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', margin: '0 0 20px' }}>Chat Management & Live Admin Chat</h1>
            <div className="admin-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <strong style={{ fontFamily: 'var(--font-serif)', fontSize: 20 }}>Live Room (as {adminName})</strong>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{chatConnected ? 'Connected' : 'Connecting…'}</div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <NavLink to="/chat/room?role=admin" navigate={navigate} className="btn btn-outline btn-sm">Open Normal Chat</NavLink>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setCallMode('video')}><Video size={14} /> Join Call</button>
                </div>
              </div>
              <div style={{ maxHeight: 340, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 14, padding: 14, marginBottom: 12 }}>
                {messages.map(m => (
                  <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
                    <div>
                      <strong>{m.sender_name}</strong> <small style={{ color: 'var(--text-muted)' }}>{new Date(m.created_at).toLocaleString()}</small>
                      <div style={{ fontSize: 14, marginTop: 3 }}>{m.text} {m.attachment_url && <a href={m.attachment_url} target="_blank" rel="noreferrer">[Attachment]</a>}</div>
                    </div>
                    <button type="button" className="icon-btn" onClick={() => removeMessage(m.id)} title="Delete message"><Trash2 size={14} /></button>
                  </div>
                ))}
                {chatTyping && <div style={{ fontSize: 12, color: 'var(--text-muted)', paddingTop: 6 }}>{chatTyping}</div>}
                <div ref={chatBottomRef} />
              </div>
              <form onSubmit={sendAdminMessage} style={{ display: 'flex', gap: 8 }}>
                <input className="input" value={chatDraft} onChange={e => setChatDraft(e.target.value)} placeholder={`Reply as ${adminName}…`} />
                <button type="submit" className="btn btn-primary btn-sm" disabled={!chatDraft.trim()}><Send size={15} /></button>
              </form>
            </div>

            <div className="admin-two-grid">
              <div className="admin-panel">
                <h3 style={{ fontFamily: 'var(--font-serif)', marginTop: 0 }}>Broadcast Announcement</h3>
                <form onSubmit={publishAnnouncement}>
                  <div className="form-group"><label>Title</label><input className="input" value={annTitle} onChange={e => setAnnTitle(e.target.value)} required /></div>
                  <div className="form-group"><label>Message</label><textarea className="textarea" rows={3} value={annBody} onChange={e => setAnnBody(e.target.value)} required /></div>
                  <button type="submit" className="btn btn-primary btn-sm"><Megaphone size={14} /> Broadcast</button>
                </form>
              </div>
              <div className="admin-panel">
                <h3 style={{ fontFamily: 'var(--font-serif)', marginTop: 0 }}>Reported Messages ({reports.filter(r => r.status === 'pending').length} pending)</h3>
                {reports.length ? reports.map(r => (
                  <div key={r.id} style={{ padding: '10px 0', borderTop: '1px solid var(--border)' }}>
                    <strong>{r.sender_snapshot}:</strong> {r.message_snapshot}
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Reason: {r.reason} · Status: {r.status}</div>
                    {r.status === 'pending' && (
                      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => updateReport(r.id, 'dismissed')}>Dismiss</button>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => updateReport(r.id, 'resolved')}>Resolve</button>
                      </div>
                    )}
                  </div>
                )) : <p style={{ color: 'var(--text-muted)' }}>No reports.</p>}
              </div>
            </div>

            <div className="admin-panel">
              <h3 style={{ fontFamily: 'var(--font-serif)', marginTop: 0 }}>User & Session Management</h3>
              {sessions.map(s => (
                <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderTop: '1px solid var(--border)' }}>
                  <div>
                    <strong>{s.display_name}</strong> · <span className="badge">{s.active ? 'Active' : 'Ended'}</span>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Created {new Date(s.created_at).toLocaleString()}</div>
                  </div>
                  {s.active && <button type="button" className="btn btn-outline btn-sm" onClick={() => revokeSession(s.session_id)}>Revoke</button>}
                </div>
              ))}
            </div>
          </>
        )}

        {currentPath === '/admin/settings' && settings && (
          <>
            <h1 style={{ fontFamily: 'var(--font-serif)', margin: '0 0 20px' }}>Settings, SEO & Media Library</h1>
            <div className="admin-two-grid">
              <form className="admin-panel" onSubmit={saveSettings}>
                <h3 style={{ fontFamily: 'var(--font-serif)', marginTop: 0 }}>Site, SEO & Password Settings</h3>
                <div className="form-group"><label>Site Name</label><input className="input" value={settings.siteName} onChange={e => setSettings({ ...settings, siteName: e.target.value })} /></div>
                <div className="form-group"><label>Tagline</label><input className="input" value={settings.tagline} onChange={e => setSettings({ ...settings, tagline: e.target.value })} /></div>
                <div className="form-group"><label>About Text</label><textarea className="textarea" rows={3} value={settings.aboutText} onChange={e => setSettings({ ...settings, aboutText: e.target.value })} /></div>
                <div className="form-group"><label>Default SEO Title</label><input className="input" value={settings.seoTitle} onChange={e => setSettings({ ...settings, seoTitle: e.target.value })} /></div>
                <div className="form-group"><label>Default SEO Description</label><textarea className="textarea" rows={2} value={settings.seoDescription} onChange={e => setSettings({ ...settings, seoDescription: e.target.value })} /></div>
                <div className="form-group"><label>Chat Single Username</label><input className="input" value={settings.singleUsername} onChange={e => setSettings({ ...settings, singleUsername: e.target.value })} /></div>
                <div className="form-group">
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input type="checkbox" checked={settings.lockOnTabShift} onChange={e => setSettings({ ...settings, lockOnTabShift: e.target.checked })} />
                    Require password when switching browser tabs
                  </label>
                </div>
                <div className="form-group"><label>New Shared Chat Password (min 12 chars, leave blank to keep current)</label><input className="input" type="password" value={newSharedPassword} onChange={e => setNewSharedPassword(e.target.value)} placeholder="Enter new shared chat password" /></div>
                <button type="submit" className="btn btn-primary" disabled={savingSettings}>{savingSettings ? 'Saving…' : 'Save Configuration'}</button>
              </form>

              <div>
                <div className="admin-panel">
                  <h3 style={{ fontFamily: 'var(--font-serif)', marginTop: 0 }}><BellRing size={18} style={{ verticalAlign: 'middle' }} /> Admin Web Push Alerts</h3>
                  <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Receive background notifications on this device when members join, send messages, start calls, or submit reports.</p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-primary btn-sm" onClick={enablePush} disabled={pushState === 'working'}>{pushState === 'enabled' ? 'Enabled' : 'Enable on this device'}</button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={testPush}>Send test</button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={disablePush}>Disable</button>
                  </div>
                </div>

                <div className="admin-panel">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                    <h3 style={{ fontFamily: 'var(--font-serif)', margin: 0 }}>Media Library ({media.length})</h3>
                    <label className="btn btn-outline btn-sm" style={{ margin: 0 }}>
                      <Upload size={14} /> Upload
                      <input type="file" hidden accept="image/*,.pdf,.txt" onChange={e => uploadMediaFile(e, false)} />
                    </label>
                  </div>
                  <div className="media-grid">
                    {media.map(item => (
                      <div className="media-tile" key={item.id}>
                        {item.mime_type.startsWith('image/') ? <img src={item.url} alt={item.filename} /> : <div style={{ height: 100, display: 'grid', placeItems: 'center' }}><FileText size={26} /></div>}
                        <small style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.filename}</small>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button type="button" className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={() => { navigator.clipboard?.writeText(item.url); setNotice(`Copied ${item.url}`); }}>Copy URL</button>
                          <button type="button" className="icon-btn" onClick={() => deleteMedia(item.id)}><Trash2 size={13} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </main>

      {callMode && <CallModal mode={callMode} socket={socketRef.current} onClose={() => setCallMode(null)} />}
    </div>
  );
}
