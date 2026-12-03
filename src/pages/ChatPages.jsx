import React, { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  ArrowRight, Check, Edit3, FileText, Flag, Image as ImageIcon, LockKeyhole, LogOut,
  Paperclip, Phone, PhoneIncoming, Send, ShieldCheck, Smile, Trash2, Users, Video, X
} from 'lucide-react';
import { Meta, createClientId, fileToBase64 } from '../utils/seo';
import { NavLink } from '../components/Layout';
import { CallModal } from '../components/CallModal';

const EMOJIS = ['😊', '🌸', '✨', '🤍', '☕', '🌿', '😂', '🥰', '🙏', '🔥', '👏', '🌙', '💭', '📸', '🎉', '🫶', '😔', '🤗'];

export function ChatEntryPage({ navigate }) {
  const [checking, setChecking] = useState(true);
  const [auth, setAuth] = useState(false);

  useEffect(() => {
    fetch('/api/auth/status', { credentials: 'include' }).then(r => r.json()).then(d => {
      if (d?.authenticated) { setAuth(true); navigate('/chat/room', { replace: true }); }
    }).catch(() => {}).finally(() => setChecking(false));
  }, [navigate]);

  if (checking) return <div className="gate-shell"><div className="gate-card"><span className="spinner" /> Opening NAGEENA Private Chat…</div></div>;

  return (
    <div className="gate-shell">
      <Meta title="Private Chat — NAGEENA" description="Enter the password-protected NAGEENA global chat room." noindex />
      <div className="gate-card">
        <div className="eyebrow"><LockKeyhole size={13} /> PRIVATE COMMUNITY</div>
        <h1>Step inside NAGEENA.</h1>
        <p>Our private global room is protected by one shared password, HTTP-only sessions, encrypted transport, and automatic tab-switch locking.</p>
        <div style={{ display: 'grid', gap: 12 }}>
          <NavLink to={auth ? '/chat/room' : '/chat/login'} navigate={navigate} className="btn btn-primary" style={{ width: '100%' }}>
            {auth ? 'Open Chat Room' : 'Enter Shared Password'} <ArrowRight size={16} />
          </NavLink>
          <NavLink to="/" navigate={navigate} className="btn btn-outline" style={{ width: '100%' }}>
            Return to Journal
          </NavLink>
        </div>
      </div>
    </div>
  );
}

export function ChatLoginPage({ navigate, notice = '', onBeforeLogin }) {
  const [username, setUsername] = useState('nageena896');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/auth/status', { credentials: 'include' }).then(r => r.json()).then(d => {
      if (d?.singleUsername) setUsername(d.singleUsername);
      if (d?.authenticated) navigate('/chat/room', { replace: true });
    }).catch(() => {});
  }, [navigate]);

  const submit = async e => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onBeforeLogin?.();
      const r = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name: username, password })
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Could not sign in.');
      navigate('/chat/room', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="gate-shell">
      <Meta title="Chat Sign In — NAGEENA" description="Sign in with the shared password to join NAGEENA chat." noindex />
      <div className="gate-card">
        <div className="eyebrow"><LockKeyhole size={13} /> SHARED PASSWORD ACCESS</div>
        <h1>Welcome back.</h1>
        <p>{notice || 'Enter the shared password to join the private conversation room.'}</p>
        <form onSubmit={submit}>
          <div className="form-group">
            <label>Username</label>
            <input className="input" value={username} readOnly aria-label="Chat username" />
          </div>
          <div className="form-group">
            <label>Shared password</label>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Enter the shared password"
              autoFocus
              required
            />
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={busy}>
            {busy ? 'Verifying…' : 'Unlock Chat Room'} <ArrowRight size={16} />
          </button>
        </form>
        {error && <div className="alert alert-error">{error}</div>}
        <div className="meta-row" style={{ marginTop: 20, justifyContent: 'center' }}>
          <ShieldCheck size={14} /> Session-cookie protected · Auto-locks on tab switch
        </div>
      </div>
    </div>
  );
}

export function ChatRoomPage({ navigate, onTabLock }) {
  const [checking, setChecking] = useState(true);
  const [auth, setAuth] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [name, setName] = useState('nageena896');
  const [lockOnTabShift, setLockOnTabShift] = useState(true);
  const [connected, setConnected] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [users, setUsers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [typing, setTyping] = useState('');
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingText, setEditingText] = useState('');
  const [callMode, setCallMode] = useState(null);
  const [incomingCall, setIncomingCall] = useState(null);

  const socketRef = useRef(null);
  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);
  const skipScrollRef = useRef(false);

  useEffect(() => {
    const roleParam = new URLSearchParams(window.location.search).get('role');
    const url = roleParam === 'admin' ? '/api/auth/status?role=admin' : '/api/auth/status';
    fetch(url, { credentials: 'include' }).then(r => r.json()).then(d => {
      if (d?.authenticated) {
        setAuth(true);
        setIsAdmin(Boolean(d.isAdmin));
        setName(d.name || 'nageena896');
        setLockOnTabShift(d.isAdmin ? false : d.lockOnTabShift !== false);
      } else {
        navigate('/chat/login', { replace: true });
      }
    }).catch(() => navigate('/chat/login', { replace: true })).finally(() => setChecking(false));
  }, [navigate]);

  useEffect(() => {
    if (!auth) return;
    let alive = true;
    setLoadingMessages(true);
    const s = io({ withCredentials: true, ...(isAdmin ? { auth: { role: 'admin' } } : {}) });
    socketRef.current = s;

    fetch('/api/messages', { credentials: 'include' }).then(r => r.json()).then(data => {
      if (!alive) return;
      if (Array.isArray(data)) { setMessages(data); setHasMore(data.length >= 100); }
      else setError(data.error || 'Could not load chat history.');
    }).catch(() => { if (alive) setError('Could not load saved chat history.'); }).finally(() => { if (alive) setLoadingMessages(false); });

    fetch('/api/announcements', { credentials: 'include' }).then(r => r.json()).then(data => {
      if (alive && Array.isArray(data) && data.length) setAnnouncement(data[data.length - 1]);
    }).catch(() => {});

    s.on('connect', () => { setConnected(true); setError(''); });
    s.on('disconnect', () => { setConnected(false); setUsers([]); });
    s.on('connect_error', e => {
      setConnected(false);
      if (e.message === 'Unauthorized') navigate('/chat/login', { replace: true });
      else setError('Chat connection failed.');
    });
    s.on('presence', setUsers);
    s.on('message:new', m => setMessages(old => old.some(x => String(x.id) === String(m.id)) ? old : [...old, m]));
    s.on('message:updated', m => setMessages(old => old.map(x => String(x.id) === String(m.id) ? m : x)));
    s.on('message:deleted', id => setMessages(old => old.filter(m => String(m.id) !== String(id))));
    s.on('announcement:new', setAnnouncement);
    s.on('typing', t => setTyping(t.isTyping ? `${t.name} is typing…` : ''));
    s.on('call:incoming', info => setIncomingCall(info));

    return () => {
      alive = false;
      socketRef.current = null;
      s.disconnect();
    };
  }, [auth, isAdmin, navigate]);

  useEffect(() => {
    if (!auth || !lockOnTabShift) return;
    const lockForTabShift = () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setCallMode(null);
      setMessages([]);
      setUsers([]);
      const p = fetch('/api/auth/logout', { method: 'POST', credentials: 'include', keepalive: true }).catch(() => {});
      onTabLock?.(p, 'Chat locked when you switched tabs. Enter the shared password to continue.');
      navigate('/chat/login', { replace: true });
    };
    const onVis = () => { if (document.hidden) lockForTabShift(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', lockForTabShift);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', lockForTabShift);
    };
  }, [auth, lockOnTabShift, navigate, onTabLock]);

  useEffect(() => {
    if (skipScrollRef.current) { skipScrollRef.current = false; return; }
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, typing]);

  const loadOlder = async () => {
    if (loadingOlder || !messages.length) return;
    setLoadingOlder(true);
    try {
      const r = await fetch(`/api/messages?before=${messages[0].id}`, { credentials: 'include' });
      const data = await r.json();
      if (Array.isArray(data)) {
        skipScrollRef.current = true;
        setMessages(old => {
          const ids = new Set(old.map(x => String(x.id)));
          return [...data.filter(x => !ids.has(String(x.id))), ...old];
        });
        setHasMore(data.length >= 100);
      }
    } catch { setError('Could not load earlier messages.'); } finally { setLoadingOlder(false); }
  };

  const sendMessage = e => {
    e.preventDefault();
    const text = draft.trim();
    const s = socketRef.current;
    if (!text) return;
    if (!s || !s.connected) { setError('Connecting to chat… please try again.'); s?.connect?.(); return; }
    setDraft('');
    setEmojiOpen(false);
    s.emit('typing', false);
    s.timeout(10000).emit('message:send', { text, clientId: createClientId() }, (err, r) => {
      if (err || !r?.ok) {
        setDraft(cur => cur || text);
        setError(r?.error || 'Could not send message.');
      }
    });
  };

  const handleFileUpload = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) { setError('File must be under 4 MB.'); return; }
    const s = socketRef.current;
    if (!s || !s.connected) { setError('Wait for chat connection before uploading.'); return; }
    setUploading(true);
    try {
      const dataBase64 = await fileToBase64(file);
      const r = await fetch('/api/chat/upload', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, mimeType: file.type || 'application/octet-stream', dataBase64 })
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Upload failed.');
      s.emit('message:send', {
        text: draft.trim(),
        attachmentUrl: data.url,
        attachmentType: data.type,
        attachmentName: data.name,
        clientId: createClientId()
      });
      setDraft('');
    } catch (err) { setError(err.message); } finally { setUploading(false); }
  };

  const saveEdit = id => {
    const text = editingText.trim();
    if (!text) return;
    socketRef.current?.emit('message:edit', { id, text }, res => {
      if (!res?.ok) setError(res?.error || 'Could not edit message.');
      else { setEditingId(null); setEditingText(''); }
    });
  };

  const deleteOwnMessage = id => {
    if (!window.confirm('Delete this message?')) return;
    socketRef.current?.emit('message:delete', { id }, res => {
      if (!res?.ok) setError(res?.error || 'Could not delete message.');
    });
  };

  const reportMessage = async m => {
    const reason = window.prompt('Why are you reporting this message?', 'Inappropriate or abusive content');
    if (reason === null) return;
    try {
      const r = await fetch('/api/reports', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId: m.id, reason })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Report failed.');
      setError('Report sent to admin.');
    } catch (err) { setError(err.message); }
  };

  const logout = async () => {
    if (isAdmin) {
      socketRef.current?.disconnect();
      navigate('/admin');
      return;
    }
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    socketRef.current?.disconnect();
    navigate('/chat/login', { replace: true });
  };

  if (checking || !auth) return <div className="gate-shell"><div className="gate-card"><span className="spinner" /> Verifying session…</div></div>;

  return (
    <div className="chat-shell">
      <Meta title="Private Chat Room — NAGEENA" description="Private NAGEENA global chat room." noindex />
      <aside className="chat-sidebar">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div className="eyebrow">GLOBAL ROOM</div>
            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: 22, margin: '6px 0 0' }}>NAGEENA Space</h2>
          </div>
          <span className={`presence-dot ${connected ? '' : 'offline'}`} title={connected ? 'Connected' : 'Connecting'} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)' }}>
          <span><Users size={14} style={{ verticalAlign: 'middle' }} /> Online Now</span>
          <span className="badge">{users.length}</span>
        </div>

        <div style={{ display: 'grid', gap: 8 }}>
          {users.map(u => (
            <div className="online-user" key={u.id}>
              <div className="avatar">{u.name.slice(0, 1).toUpperCase()}</div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{u.name} {u.name === name ? '(you)' : ''}</div>
                <small style={{ fontSize: 11, color: 'var(--text-muted)' }}>{u.isAdmin ? 'Admin' : 'Member'}</small>
              </div>
              <span className="presence-dot" />
            </div>
          ))}
        </div>

        <div style={{ marginTop: 'auto', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
          <ShieldCheck size={14} style={{ verticalAlign: 'middle' }} /> {lockOnTabShift ? 'Auto-locks when switching tabs.' : 'Protected private room.'}
        </div>
      </aside>

      <section className="chat-main">
        <div className="chat-topbar">
          <div>
            <strong style={{ fontFamily: 'var(--font-serif)', fontSize: 19 }}>Private Conversation</strong>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {connected ? `Signed in as ${name}` : 'Connecting to server…'} {isAdmin && <span className="badge" style={{ marginLeft: 6 }}>Admin</span>}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setCallMode('voice')}><Phone size={14} /> Voice</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setCallMode('video')}><Video size={14} /> Video</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={logout}><LogOut size={14} /> {isAdmin ? 'Admin Studio' : 'Leave'}</button>
          </div>
        </div>

        {announcement && (
          <div className="alert alert-info" style={{ margin: '12px 20px 0' }}>
            <div><strong>{announcement.title}:</strong> {announcement.body}</div>
            <button type="button" style={{ border: 0, background: 'transparent' }} onClick={() => setAnnouncement(null)}><X size={15} /></button>
          </div>
        )}

        {incomingCall && !callMode && (
          <div className="incoming-call-banner">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <PhoneIncoming size={18} color="#E8B4B8" />
              <span><strong>{incomingCall.from}</strong> started a {incomingCall.mode} call</span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-accent btn-sm" onClick={() => { setCallMode(incomingCall.mode || 'video'); setIncomingCall(null); }}>Join Call</button>
              <button type="button" className="btn btn-outline btn-sm" style={{ color: '#fff', borderColor: 'rgba(255,255,255,0.25)' }} onClick={() => setIncomingCall(null)}>Dismiss</button>
            </div>
          </div>
        )}

        <div className="chat-messages">
          {loadingMessages ? (
            <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}><span className="spinner" /> Loading messages…</div>
          ) : (
            <>
              {hasMore && (
                <button type="button" className="btn btn-outline btn-sm" style={{ alignSelf: 'center' }} onClick={loadOlder} disabled={loadingOlder}>
                  {loadingOlder ? 'Loading earlier messages…' : 'Load earlier messages'}
                </button>
              )}
              {messages.map(m => {
                const mine = m.sender_name === name;
                return (
                  <div className={`msg-row ${mine ? 'mine' : ''}`} key={m.id}>
                    <div className="avatar">{m.sender_name?.slice(0, 1).toUpperCase()}</div>
                    <div>
                      <div className="msg-meta">
                        <strong>{m.sender_name}</strong>
                        <span>{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        {m.edited_at && <span>(edited)</span>}
                        <span className="msg-actions">
                          {mine && <button type="button" title="Edit" onClick={() => { setEditingId(m.id); setEditingText(m.text); }}><Edit3 size={12} /></button>}
                          {(mine || isAdmin) && <button type="button" title="Delete" onClick={() => deleteOwnMessage(m.id)}><Trash2 size={12} /></button>}
                          {!mine && !isAdmin && <button type="button" title="Report" onClick={() => reportMessage(m)}><Flag size={12} /></button>}
                        </span>
                      </div>

                      {editingId === m.id ? (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <input className="input" value={editingText} onChange={e => setEditingText(e.target.value)} />
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => saveEdit(m.id)}><Check size={14} /></button>
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingId(null)}><X size={14} /></button>
                        </div>
                      ) : (
                        <div className="msg-bubble">
                          {m.text}
                          {m.attachment_url && m.attachment_type === 'image' && (
                            <a href={m.attachment_url} target="_blank" rel="noreferrer">
                              <img className="msg-attachment-img" src={m.attachment_url} alt={m.attachment_name || 'Attachment'} />
                            </a>
                          )}
                          {m.attachment_url && m.attachment_type !== 'image' && (
                            <a className="msg-attachment-file" href={m.attachment_url} target="_blank" rel="noreferrer">
                              <FileText size={14} /> {m.attachment_name || 'Download file'}
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {typing && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{typing}</div>}
              <div ref={bottomRef} />
            </>
          )}
        </div>

        {error && (
          <div className="alert alert-error" style={{ margin: '0 20px 10px' }} onClick={() => setError('')}>
            <span>{error}</span><X size={14} />
          </div>
        )}

        <div className="chat-composer-wrap">
          {emojiOpen && (
            <div className="emoji-popover">
              {EMOJIS.map(em => (
                <button type="button" key={em} onClick={() => setDraft(d => d + em)}>{em}</button>
              ))}
            </div>
          )}
          <form className="chat-composer" onSubmit={sendMessage}>
            <button type="button" className="icon-btn" onClick={() => setEmojiOpen(o => !o)} aria-label="Emoji picker"><Smile size={18} /></button>
            <input ref={fileInputRef} type="file" hidden accept="image/*,.pdf,.txt" onChange={handleFileUpload} />
            <button type="button" className="icon-btn" onClick={() => fileInputRef.current?.click()} disabled={uploading} aria-label="Attach image or file">
              {uploading ? <span className="spinner" /> : <Paperclip size={17} />}
            </button>
            <input
              className="input"
              value={draft}
              onChange={e => { setDraft(e.target.value); socketRef.current?.emit('typing', Boolean(e.target.value)); }}
              placeholder={connected ? 'Write a message…' : 'Connecting to chat…'}
              maxLength={4000}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={!draft.trim()} aria-label="Send message">
              <Send size={16} />
            </button>
          </form>
        </div>
      </section>

      {callMode && <CallModal mode={callMode} socket={socketRef.current} onClose={() => setCallMode(null)} />}
    </div>
  );
}
