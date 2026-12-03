import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import bcrypt from 'bcryptjs';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { Server } from 'socket.io';
import { AccessToken } from 'livekit-server-sdk';
import webPush from 'web-push';
import { pool, initDb } from './db.js';

const app = express();
const server = http.createServer(app);
const PORT = Number(process.env.PORT || 3001);
const isProd = process.env.NODE_ENV === 'production';
const PgSession = connectPgSimple(session);
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters.');
if (!process.env.CHAT_PASSWORD_HASH) throw new Error('CHAT_PASSWORD_HASH is required. Generate it with npm run password:hash.');
if (isProd) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use('/api/chat/upload', express.json({ limit: '6mb' }));
app.use('/api/admin/media', express.json({ limit: '6mb' }));
app.use(express.json({ limit: '128kb' }));

const sessionMiddleware = session({
  store: new PgSession({ pool, tableName: 'user_sessions', createTableIfMissing: true, pruneSessionInterval: 15 * 60 }),
  name: 'teja.sid',
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, secure: isProd, sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000, path: '/' }
});
app.use(sessionMiddleware);

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, skipSuccessfulRequests: true, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many attempts. Try again in 15 minutes.' } });
const adminLoginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, skipSuccessfulRequests: true, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many admin login attempts. Try again in 15 minutes.' } });

const sameOrigin = (req, res, next) => {
  if (!isProd) return next();
  const expected = process.env.CLIENT_ORIGIN;
  let sourceHost = null;
  try {
    const source = req.get('origin') || req.get('referer');
    if (source) sourceHost = new URL(source).host;
  } catch { /* rejected below */ }
  const safeMethod = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  if (!expected || (sourceHost && sourceHost !== new URL(expected).host) || (!sourceHost && !safeMethod)) {
    return res.status(403).json({ error: 'Origin not allowed.' });
  }
  next();
};
app.use('/api', sameOrigin);

const requireAuth = (req, res, next) => req.session?.authenticated ? next() : res.status(401).json({ error: 'Enter the private chat password first.' });
const requireAdmin = (req, res, next) => req.session?.adminAuthenticated ? next() : res.status(401).json({ error: 'Admin sign-in required.' });
const requireChatOrAdmin = (req, res, next) => (req.session?.authenticated || req.session?.adminAuthenticated) ? next() : res.status(401).json({ error: 'Authentication required.' });

const online = new Map();
const callParticipants = new Map();
const DEFAULT_CHAT_USERNAME = 'nageena896';
const DEFAULT_BLOG_IMAGE = 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1200&q=85';
let io;
let lastActivityPushAt = 0;

function getOnlineUsers() {
  const byName = new Map();
  for (const u of online.values()) {
    const key = u.name.toLowerCase();
    if (!byName.has(key)) byName.set(key, { id: u.id, name: u.name, isAdmin: Boolean(u.isAdmin) });
  }
  return [...byName.values()];
}
function broadcastPresence() {
  io?.to('global').emit('presence', getOnlineUsers());
}
function disconnectSessionSockets(sessionId, role) {
  if (!io || !sessionId) return;
  let changed = false;
  for (const [socketId, entry] of online.entries()) {
    if (entry.sessionId === sessionId && (!role || entry.role === role)) {
      online.delete(socketId);
      callParticipants.delete(socketId);
      io.sockets.sockets.get(socketId)?.disconnect(true);
      changed = true;
    }
  }
  if (changed) {
    broadcastPresence();
    io?.to('global').emit('call:participants', [...callParticipants.values()]);
  }
}

async function getSettings() {
  const { rows } = await pool.query('SELECT site_name, tagline, about_text, seo_title, seo_description, shared_password_hash, lock_on_tab_shift, single_username, updated_at FROM chat_settings WHERE id=1');
  return rows[0] || {
    site_name: 'NAGEENA',
    tagline: 'Your private space. Your conversations. Your stories.',
    about_text: 'NAGEENA is a calm editorial journal and private chat sanctuary created for thoughtful stories and close conversations.',
    seo_title: 'NAGEENA — Your private space. Your conversations. Your stories.',
    seo_description: 'NAGEENA is a personal lifestyle journal and password-protected private chat community.',
    shared_password_hash: process.env.CHAT_PASSWORD_HASH,
    lock_on_tab_shift: true,
    single_username: DEFAULT_CHAT_USERNAME
  };
}

const hasVapid = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
if (hasVapid) webPush.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);

async function sendAdminPush(payload) {
  if (!hasVapid) return;
  try {
    const { rows } = await pool.query('SELECT endpoint, subscription FROM push_subscriptions');
    await Promise.all(rows.map(async row => {
      try {
        await webPush.sendNotification(row.subscription, JSON.stringify(payload), { TTL: 120 });
        await pool.query('UPDATE push_subscriptions SET last_used_at=NOW() WHERE endpoint=$1', [row.endpoint]);
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) {
          await pool.query('DELETE FROM push_subscriptions WHERE endpoint=$1', [row.endpoint]).catch(() => {});
        } else {
          console.error('Push delivery failed:', error.statusCode || error.message);
        }
      }
    }));
  } catch (error) {
    console.error('Could not send admin push:', error.message);
  }
}
function notifyAdminActivity(title, body, tag = 'nageena-activity') {
  const now = Date.now();
  if (now - lastActivityPushAt < 60_000) return;
  lastActivityPushAt = now;
  void sendAdminPush({ title, body, url: '/admin/chat', tag });
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}
function estimateReadTime(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return `${Math.max(1, Math.ceil(words / 200))} min read`;
}
function sanitizeImageUrl(url) {
  const trimmed = String(url || '').trim();
  if (!trimmed) return DEFAULT_BLOG_IMAGE;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/')) return trimmed.slice(0, 1000);
  return DEFAULT_BLOG_IMAGE;
}
function getSiteOrigin(req) {
  if (isProd && process.env.CLIENT_ORIGIN) return process.env.CLIENT_ORIGIN.replace(/\/+$/, '');
  const proto = String(req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim();
  const host = req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`.replace(/\/+$/, '');
}
function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function safeJsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

app.get('/api/health', async (_req, res) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true, service: 'nageena' }); }
  catch { res.status(503).json({ ok: false }); }
});

app.get('/api/site', async (_req, res) => {
  try {
    const [settings, categories] = await Promise.all([
      getSettings(),
      pool.query('SELECT id, name, slug, description FROM blog_categories ORDER BY name ASC')
    ]);
    res.json({
      siteName: settings.site_name,
      tagline: settings.tagline,
      aboutText: settings.about_text,
      seoTitle: settings.seo_title,
      seoDescription: settings.seo_description,
      lockOnTabShift: Boolean(settings.lock_on_tab_shift),
      singleUsername: settings.single_username || DEFAULT_CHAT_USERNAME,
      categories: categories.rows
    });
  } catch { res.status(500).json({ error: 'Could not load site info.' }); }
});

app.get('/api/auth/status', async (req, res) => {
  const settings = await getSettings().catch(() => ({ single_username: DEFAULT_CHAT_USERNAME, lock_on_tab_shift: true }));
  const username = settings.single_username || DEFAULT_CHAT_USERNAME;
  const preferAdmin = req.query.role === 'admin' && Boolean(req.session?.adminAuthenticated);
  const asAdmin = preferAdmin || (!req.session?.authenticated && Boolean(req.session?.adminAuthenticated));
  if (asAdmin) {
    return res.json({
      authenticated: true,
      isAdmin: true,
      name: req.session.adminName || 'admin',
      singleUsername: username,
      lockOnTabShift: false
    });
  }
  res.json({
    authenticated: Boolean(req.session?.authenticated),
    isAdmin: false,
    name: req.session?.authenticated ? (req.session.displayName || username) : null,
    singleUsername: username,
    lockOnTabShift: Boolean(settings.lock_on_tab_shift)
  });
});

app.post('/api/auth/login', loginLimiter, async (req, res) => {
  const password = String(req.body?.password || '');
  if (password.length > 256 || !password) return res.status(400).json({ error: 'Enter the shared password.' });
  const settings = await getSettings().catch(() => null);
  const hash = settings?.shared_password_hash || process.env.CHAT_PASSWORD_HASH;
  const chatUsername = settings?.single_username || DEFAULT_CHAT_USERNAME;
  const requestedName = String(req.body?.name ?? chatUsername).trim();
  if (requestedName && requestedName !== chatUsername) {
    return res.status(400).json({ error: `Only username ${chatUsername} is allowed.` });
  }
  const ok = await bcrypt.compare(password, hash);
  if (!ok) return res.status(401).json({ error: 'Incorrect password.' });

  const preservedAdmin = req.session.adminAuthenticated ? { adminAuthenticated: true, adminName: req.session.adminName } : null;
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: 'Could not start a secure session.' });
    if (preservedAdmin) Object.assign(req.session, preservedAdmin);
    req.session.authenticated = true;
    req.session.displayName = chatUsername;
    req.session.save(async saveErr => {
      if (saveErr) return res.status(500).json({ error: 'Could not save session.' });
      try {
        const uRes = await pool.query(
          `INSERT INTO chat_users (username, display_name, is_admin, last_seen_at)
           VALUES ($1,$2,FALSE,NOW())
           ON CONFLICT (username) DO UPDATE SET display_name=EXCLUDED.display_name, last_seen_at=NOW()
           RETURNING id`,
          [chatUsername, chatUsername]
        );
        await pool.query(
          `INSERT INTO chat_sessions (session_id, chat_user_id, display_name, role, active, expires_at)
           VALUES ($1,$2,$3,'chat',TRUE,NOW() + INTERVAL '7 days')
           ON CONFLICT (session_id) DO UPDATE SET active=TRUE, expires_at=NOW() + INTERVAL '7 days'`,
          [req.sessionID, uRes.rows[0].id, chatUsername]
        );
      } catch { /* non-blocking audit record */ }
      res.json({ ok: true, name: chatUsername });
    });
  });
});

app.post('/api/auth/logout', requireAuth, async (req, res) => {
  const sid = req.sessionID;
  disconnectSessionSockets(sid, 'chat');
  await pool.query('UPDATE chat_sessions SET active=FALSE WHERE session_id=$1', [sid]).catch(() => {});
  if (req.session.adminAuthenticated) {
    delete req.session.authenticated;
    delete req.session.displayName;
    return req.session.save(() => res.json({ ok: true }));
  }
  req.session.destroy(() => { res.clearCookie('teja.sid', { path: '/' }); res.json({ ok: true }); });
});

app.get('/api/messages', requireChatOrAdmin, async (req, res) => {
  try {
    const before = req.query.before ? Number(req.query.before) : null;
    const { rows } = before
      ? await pool.query('SELECT id, sender_id, sender_name, text, attachment_url, attachment_type, attachment_name, edited_at, created_at FROM messages WHERE id < $1 ORDER BY id DESC LIMIT 100', [before])
      : await pool.query('SELECT id, sender_id, sender_name, text, attachment_url, attachment_type, attachment_name, edited_at, created_at FROM messages ORDER BY id DESC LIMIT 100');
    res.json(rows.reverse());
  } catch { res.status(500).json({ error: 'Could not load chat history.' }); }
});

app.get('/api/announcements', requireChatOrAdmin, async (_req, res) => {
  try { const { rows } = await pool.query('SELECT id, title, body, created_at FROM announcements ORDER BY id DESC LIMIT 5'); res.json(rows.reverse()); }
  catch { res.status(500).json({ error: 'Could not load announcements.' }); }
});

const ALLOWED_UPLOAD_MIMES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'application/pdf', 'text/plain'
]);

async function saveUploadedMedia({ filename, mimeType, dataBase64, uploadedBy }) {
  const cleanName = String(filename || 'attachment').replace(/[^\w.\- ]+/g, '_').slice(0, 180) || 'attachment';
  const cleanMime = String(mimeType || '').toLowerCase().trim();
  if (!ALLOWED_UPLOAD_MIMES.has(cleanMime)) {
    throw new Error('Only JPG, PNG, WebP, GIF, PDF, or TXT files are allowed.');
  }
  const stripped = String(dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(stripped, 'base64');
  if (!buf.length || buf.length > 4 * 1024 * 1024) {
    throw new Error('File must be between 1 byte and 4 MB.');
  }
  const { rows } = await pool.query(
    `INSERT INTO media_library (filename, mime_type, size_bytes, data_base64, uploaded_by)
     VALUES ($1,$2,$3,$4,$5)
     RETURNING id, filename, mime_type, size_bytes, uploaded_by, created_at`,
    [cleanName, cleanMime, buf.length, buf.toString('base64'), uploadedBy]
  );
  return rows[0];
}

app.post('/api/chat/upload', requireChatOrAdmin, async (req, res) => {
  try {
    const media = await saveUploadedMedia({
      filename: req.body?.filename,
      mimeType: req.body?.mimeType,
      dataBase64: req.body?.dataBase64,
      uploadedBy: req.session?.adminAuthenticated ? (req.session.adminName || 'admin') : (req.session?.displayName || DEFAULT_CHAT_USERNAME)
    });
    res.status(201).json({
      ok: true,
      url: `/api/media/${media.id}`,
      name: media.filename,
      type: media.mime_type.startsWith('image/') ? 'image' : 'file',
      size: media.size_bytes
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Could not upload file.' });
  }
});

app.get('/api/media/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(404).send('Not found');
  try {
    const { rows } = await pool.query('SELECT filename, mime_type, data_base64 FROM media_library WHERE id=$1', [id]);
    if (!rows.length) return res.status(404).send('Not found');
    const item = rows[0];
    const buf = Buffer.from(item.data_base64, 'base64');
    res.setHeader('Content-Type', item.mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Disposition', `${item.mime_type.startsWith('image/') ? 'inline' : 'attachment'}; filename="${item.filename.replace(/"/g, '')}"`);
    res.send(buf);
  } catch { res.status(500).send('Could not load media.'); }
});

app.post('/api/reports', requireAuth, async (req, res) => {
  const messageId = Number(req.body?.messageId);
  const reason = String(req.body?.reason || 'Reported by a chat member').trim().slice(0, 300);
  if (!Number.isSafeInteger(messageId) || messageId < 1) return res.status(400).json({ error: 'Invalid message.' });
  try {
    const result = await pool.query('SELECT sender_name, text FROM messages WHERE id=$1', [messageId]);
    if (!result.rowCount) return res.status(404).json({ error: 'That message is no longer available.' });
    const message = result.rows[0];
    await pool.query('INSERT INTO chat_reports(message_id, message_snapshot, sender_snapshot, reporter_name, reason) VALUES($1,$2,$3,$4,$5)', [messageId, message.text || '[Attachment]', message.sender_name, req.session.displayName || DEFAULT_CHAT_USERNAME, reason || 'Reported by a chat member']);
    void sendAdminPush({ title: 'NAGEENA message reported', body: `${req.session.displayName || 'A member'} reported a chat message.`, url: '/admin/chat', tag: 'nageena-report' });
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Could not submit the report.' }); }
});

app.post('/api/livekit/token', requireChatOrAdmin, async (req, res) => {
  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
  const displayName = req.session?.adminAuthenticated && !req.session?.authenticated
    ? (req.session.adminName || 'admin')
    : (req.session.displayName || DEFAULT_CHAT_USERNAME);
  if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET || LIVEKIT_URL.includes('your-project.livekit.cloud')) {
    return res.json({ mode: 'webrtc', room: 'nageena-global', identity: displayName });
  }
  try {
    const identity = `member-${req.sessionID.slice(0, 28)}`;
    const token = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, { identity, name: displayName, ttl: '1h' });
    token.addGrant({ roomJoin: true, room: 'nageena-global', canPublish: true, canSubscribe: true, canPublishData: true });
    res.json({ mode: 'livekit', token: await token.toJwt(), url: LIVEKIT_URL, room: 'nageena-global', identity: displayName });
  } catch { res.status(500).json({ error: 'Could not create a call token.' }); }
});

// Admin auth & dashboard APIs
app.get('/api/admin/status', (req, res) => res.json({
  authenticated: Boolean(req.session?.adminAuthenticated),
  configured: Boolean(process.env.ADMIN_PASSWORD_HASH),
  username: req.session?.adminName || process.env.ADMIN_USERNAME || 'admin'
}));

app.post('/api/admin/login', adminLoginLimiter, async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const expectedUsername = process.env.ADMIN_USERNAME || 'admin';
  const adminRow = await pool.query('SELECT id, username, password_hash FROM admin_users WHERE LOWER(username)=LOWER($1) LIMIT 1', [username]).catch(() => ({ rows: [] }));
  const targetHash = adminRow.rows[0]?.password_hash || process.env.ADMIN_PASSWORD_HASH;
  const targetUsername = adminRow.rows[0]?.username || expectedUsername;
  if (!targetHash) return res.status(503).json({ error: 'Admin password is not configured. Add ADMIN_PASSWORD_HASH to the server environment.' });
  const usernameOk = username.toLowerCase() === targetUsername.toLowerCase();
  const passwordOk = await bcrypt.compare(password.slice(0, 256), targetHash);
  if (!usernameOk || !passwordOk) return res.status(401).json({ error: 'Incorrect admin username or password.' });

  const preservedChat = req.session.authenticated ? { authenticated: true, displayName: req.session.displayName } : null;
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: 'Could not start a secure admin session.' });
    if (preservedChat) Object.assign(req.session, preservedChat);
    req.session.adminAuthenticated = true;
    req.session.adminName = targetUsername;
    req.session.save(async saveErr => {
      if (saveErr) return res.status(500).json({ error: 'Could not save admin session.' });
      await pool.query('UPDATE admin_users SET last_login_at=NOW() WHERE LOWER(username)=LOWER($1)', [targetUsername]).catch(() => {});
      res.json({ ok: true, username: targetUsername });
    });
  });
});

app.post('/api/admin/logout', requireAdmin, (req, res) => {
  disconnectSessionSockets(req.sessionID, 'admin');
  if (req.session.authenticated) {
    delete req.session.adminAuthenticated;
    delete req.session.adminName;
    return req.session.save(() => res.json({ ok: true }));
  }
  req.session.destroy(() => { res.clearCookie('teja.sid', { path: '/' }); res.json({ ok: true }); });
});

app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
  try {
    const [messages, reports, subscriptions, announcements, posts, media, sessions] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS count FROM messages'),
      pool.query("SELECT COUNT(*)::int AS count FROM chat_reports WHERE status='pending'"),
      pool.query('SELECT COUNT(*)::int AS count FROM push_subscriptions'),
      pool.query('SELECT COUNT(*)::int AS count FROM announcements'),
      pool.query("SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE published=TRUE)::int AS published FROM blog_posts"),
      pool.query('SELECT COUNT(*)::int AS count FROM media_library'),
      pool.query('SELECT COUNT(*)::int AS count FROM chat_sessions WHERE active=TRUE AND expires_at > NOW()')
    ]);
    const onlineUsers = getOnlineUsers();
    res.json({
      messages: messages.rows[0].count,
      pendingReports: reports.rows[0].count,
      pushDevices: subscriptions.rows[0].count,
      announcements: announcements.rows[0].count,
      postsTotal: posts.rows[0].total,
      postsPublished: posts.rows[0].published,
      mediaCount: media.rows[0].count,
      activeSessions: sessions.rows[0].count,
      online: onlineUsers.length,
      onlineUsers
    });
  } catch { res.status(500).json({ error: 'Could not load admin overview.' }); }
});

app.get('/api/admin/sessions', requireAdmin, async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, session_id, display_name, role, active, created_at, expires_at
       FROM chat_sessions ORDER BY created_at DESC LIMIT 40`
    );
    res.json(rows);
  } catch { res.status(500).json({ error: 'Could not load sessions.' }); }
});

app.delete('/api/admin/sessions/:sessionId', requireAdmin, async (req, res) => {
  const sid = String(req.params.sessionId || '').trim();
  if (!sid) return res.status(400).json({ error: 'Invalid session.' });
  try {
    disconnectSessionSockets(sid, 'chat');
    await pool.query('UPDATE chat_sessions SET active=FALSE WHERE session_id=$1', [sid]);
    await pool.query('DELETE FROM user_sessions WHERE sid=$1', [sid]).catch(() => {});
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Could not revoke session.' }); }
});

app.get('/api/admin/settings', requireAdmin, async (_req, res) => {
  try {
    const s = await getSettings();
    res.json({
      siteName: s.site_name,
      tagline: s.tagline,
      aboutText: s.about_text,
      seoTitle: s.seo_title,
      seoDescription: s.seo_description,
      lockOnTabShift: Boolean(s.lock_on_tab_shift),
      singleUsername: s.single_username || DEFAULT_CHAT_USERNAME,
      hasCustomPassword: Boolean(s.shared_password_hash)
    });
  } catch { res.status(500).json({ error: 'Could not load settings.' }); }
});

app.patch('/api/admin/settings', requireAdmin, async (req, res) => {
  const siteName = String(req.body?.siteName || 'NAGEENA').trim().slice(0, 80) || 'NAGEENA';
  const tagline = String(req.body?.tagline || '').trim().slice(0, 240);
  const aboutText = String(req.body?.aboutText || '').trim().slice(0, 4000);
  const seoTitle = String(req.body?.seoTitle || '').trim().slice(0, 180);
  const seoDescription = String(req.body?.seoDescription || '').trim().slice(0, 320);
  const lockOnTabShift = req.body?.lockOnTabShift !== undefined ? Boolean(req.body.lockOnTabShift) : true;
  const singleUsername = String(req.body?.singleUsername || DEFAULT_CHAT_USERNAME).trim().slice(0, 40) || DEFAULT_CHAT_USERNAME;
  const newPassword = String(req.body?.newSharedPassword || '');
  if (newPassword && newPassword.length < 12) return res.status(400).json({ error: 'Shared chat password must be at least 12 characters.' });

  try {
    let hashUpdate = null;
    if (newPassword) hashUpdate = await bcrypt.hash(newPassword, 12);
    await pool.query(
      `UPDATE chat_settings
       SET site_name=$1, tagline=$2, about_text=$3, seo_title=$4, seo_description=$5,
           lock_on_tab_shift=$6, single_username=$7,
           shared_password_hash=COALESCE($8, shared_password_hash),
           updated_at=NOW()
       WHERE id=1`,
      [siteName, tagline, aboutText, seoTitle, seoDescription, lockOnTabShift, singleUsername, hashUpdate]
    );
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Could not save settings.' }); }
});

app.get('/api/admin/media', requireAdmin, async (_req, res) => {
  try {
    const { rows } = await pool.query('SELECT id, filename, mime_type, size_bytes, uploaded_by, created_at FROM media_library ORDER BY id DESC LIMIT 60');
    res.json(rows.map(r => ({ ...r, url: `/api/media/${r.id}` })));
  } catch { res.status(500).json({ error: 'Could not load media library.' }); }
});

app.post('/api/admin/media', requireAdmin, async (req, res) => {
  try {
    const media = await saveUploadedMedia({
      filename: req.body?.filename,
      mimeType: req.body?.mimeType,
      dataBase64: req.body?.dataBase64,
      uploadedBy: req.session.adminName || 'admin'
    });
    res.status(201).json({ ok: true, media: { ...media, url: `/api/media/${media.id}` } });
  } catch (err) { res.status(400).json({ error: err.message || 'Could not upload media.' }); }
});

app.delete('/api/admin/media/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid media ID.' });
  try {
    await pool.query('DELETE FROM media_library WHERE id=$1', [id]);
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Could not delete media.' }); }
});

app.get('/api/admin/messages', requireAdmin, async (_req, res) => {
  try { const { rows } = await pool.query('SELECT id, sender_id, sender_name, text, attachment_url, attachment_type, attachment_name, edited_at, created_at FROM messages ORDER BY id DESC LIMIT 100'); res.json(rows); }
  catch { res.status(500).json({ error: 'Could not load messages.' }); }
});
app.delete('/api/admin/messages/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid message ID.' });
  try {
    const { rows } = await pool.query('DELETE FROM messages WHERE id=$1 RETURNING id', [id]);
    if (!rows.length) return res.status(404).json({ error: 'Message not found.' });
    io?.to('global').emit('message:deleted', String(id));
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Could not delete message.' }); }
});
app.get('/api/admin/reports', requireAdmin, async (_req, res) => {
  try { const { rows } = await pool.query('SELECT id, message_id, message_snapshot, sender_snapshot, reporter_name, reason, status, created_at FROM chat_reports ORDER BY created_at DESC LIMIT 100'); res.json(rows); }
  catch { res.status(500).json({ error: 'Could not load reports.' }); }
});
app.patch('/api/admin/reports/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || '');
  if (!Number.isSafeInteger(id) || !['resolved', 'dismissed'].includes(status)) return res.status(400).json({ error: 'Invalid report update.' });
  try { await pool.query('UPDATE chat_reports SET status=$1, resolved_at=NOW() WHERE id=$2', [status, id]); res.json({ ok: true }); }
  catch { res.status(500).json({ error: 'Could not update report.' }); }
});
app.post('/api/admin/announcements', requireAdmin, async (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const body = String(req.body?.body || '').trim().slice(0, 1000);
  if (!title || !body) return res.status(400).json({ error: 'Add an announcement title and message.' });
  try {
    const { rows } = await pool.query('INSERT INTO announcements(title, body, created_by) VALUES($1,$2,$3) RETURNING id,title,body,created_at', [title, body, req.session.adminName || 'admin']);
    io?.to('global').emit('announcement:new', rows[0]);
    res.json({ ok: true, announcement: rows[0] });
  } catch { res.status(500).json({ error: 'Could not publish announcement.' }); }
});
app.get('/api/admin/announcements', requireAdmin, async (_req, res) => {
  try { const { rows } = await pool.query('SELECT id,title,body,created_at FROM announcements ORDER BY id DESC LIMIT 20'); res.json(rows); }
  catch { res.status(500).json({ error: 'Could not load announcements.' }); }
});

app.get('/api/admin/push/public-key', requireAdmin, (_req, res) => {
  if (!hasVapid) return res.status(503).json({ error: 'Push notifications are not configured. Add VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT to the server environment.' });
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY });
});
app.post('/api/admin/push/subscribe', requireAdmin, async (req, res) => {
  const subscription = req.body?.subscription;
  const endpoint = String(subscription?.endpoint || '');
  if (!endpoint.startsWith('https://') || !subscription?.keys?.p256dh || !subscription?.keys?.auth) return res.status(400).json({ error: 'Invalid browser push subscription.' });
  const label = String(req.body?.deviceLabel || 'Admin device').slice(0, 120);
  try {
    await pool.query(`INSERT INTO push_subscriptions(endpoint, subscription, device_label) VALUES($1,$2::jsonb,$3)
      ON CONFLICT(endpoint) DO UPDATE SET subscription=EXCLUDED.subscription, device_label=EXCLUDED.device_label`, [endpoint, JSON.stringify(subscription), label]);
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Could not save this device subscription.' }); }
});
app.delete('/api/admin/push/subscribe', requireAdmin, async (req, res) => {
  const endpoint = String(req.body?.endpoint || '');
  try { await pool.query('DELETE FROM push_subscriptions WHERE endpoint=$1', [endpoint]); res.json({ ok: true }); }
  catch { res.status(500).json({ error: 'Could not remove this device.' }); }
});
app.post('/api/admin/push/test', requireAdmin, async (_req, res) => {
  if (!hasVapid) return res.status(503).json({ error: 'Configure VAPID keys before sending a test notification.' });
  try {
    const { rows } = await pool.query('SELECT endpoint, subscription FROM push_subscriptions');
    if (!rows.length) return res.status(400).json({ error: 'Enable notifications on this device first.' });
    await Promise.all(rows.map(row => webPush.sendNotification(row.subscription, JSON.stringify({ title: 'NAGEENA admin alerts', body: 'Push notifications are working on this device.', url: '/admin/settings', tag: 'nageena-test' }), { TTL: 60 }).catch(async error => { if ([404, 410].includes(error.statusCode)) await pool.query('DELETE FROM push_subscriptions WHERE endpoint=$1', [row.endpoint]); })));
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Test notification could not be delivered.' }); }
});

// Blog APIs (public + admin)
app.get('/api/posts', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const category = String(req.query.category || '').trim().toUpperCase();
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 24)));
  const offset = (page - 1) * limit;
  const conditions = ['published=TRUE'];
  const params = [];
  if (category && category !== 'ALL') {
    params.push(category);
    conditions.push(`UPPER(category) = $${params.length}`);
  }
  if (q) {
    params.push(`%${q}%`);
    conditions.push(`(title ILIKE $${params.length} OR excerpt ILIKE $${params.length} OR content ILIKE $${params.length} OR keywords ILIKE $${params.length})`);
  }
  const where = conditions.join(' AND ');
  try {
    const [postsRes, countRes] = await Promise.all([
      pool.query(
        `SELECT id, slug, title, category, excerpt, content, image_url, read_time, seo_title, meta_description, keywords, status, created_at, updated_at
         FROM blog_posts WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      pool.query(`SELECT COUNT(*)::int AS total FROM blog_posts WHERE ${where}`, params)
    ]);
    res.json({ posts: postsRes.rows, total: countRes.rows[0].total, page, limit });
  } catch { res.status(500).json({ error: 'Could not load journal entries.' }); }
});

app.get('/api/posts/:slug', async (req, res) => {
  const slug = slugify(req.params.slug);
  if (!slug) return res.status(404).json({ error: 'Post not found.' });
  try {
    const { rows } = await pool.query(
      `SELECT id, slug, title, category, excerpt, content, image_url, read_time, seo_title, meta_description, keywords, status, created_at, updated_at
       FROM blog_posts WHERE slug=$1 AND published=TRUE LIMIT 1`, [slug]
    );
    if (!rows.length) return res.status(404).json({ error: 'Post not found.' });
    const post = rows[0];
    const rel = await pool.query(
      `SELECT id, slug, title, category, excerpt, image_url, read_time, created_at
       FROM blog_posts WHERE published=TRUE AND slug <> $1
       ORDER BY (CASE WHEN category=$2 THEN 0 ELSE 1 END), created_at DESC LIMIT 3`,
      [slug, post.category]
    );
    res.json({ ...post, related: rel.rows });
  } catch { res.status(500).json({ error: 'Could not load journal entry.' }); }
});

app.get('/api/admin/posts', requireAdmin, async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, slug, title, category, excerpt, content, image_url, read_time, seo_title, meta_description, keywords, published, status, created_at, updated_at
       FROM blog_posts ORDER BY created_at DESC, id DESC`
    );
    res.json(rows);
  } catch { res.status(500).json({ error: 'Could not load blog posts.' }); }
});

app.post('/api/admin/posts', requireAdmin, async (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 180);
  const category = String(req.body?.category || 'SLOW LIVING').trim().toUpperCase().slice(0, 60) || 'SLOW LIVING';
  const excerpt = String(req.body?.excerpt || '').trim().slice(0, 400);
  const content = String(req.body?.content || '').trim().slice(0, 40000);
  const requestedSlug = slugify(req.body?.slug || title);
  const imageUrl = sanitizeImageUrl(req.body?.imageUrl);
  const readTime = String(req.body?.readTime || '').trim().slice(0, 32) || estimateReadTime(content);
  const seoTitle = String(req.body?.seoTitle || `${title} — NAGEENA`).trim().slice(0, 180);
  const metaDescription = String(req.body?.metaDescription || excerpt).trim().slice(0, 320);
  const keywords = String(req.body?.keywords || '').trim().slice(0, 300);
  const status = req.body?.status === 'draft' ? 'draft' : 'published';
  const published = status === 'published';
  if (!title || !excerpt || !content) return res.status(400).json({ error: 'Title, excerpt, and article content are required.' });
  if (!requestedSlug) return res.status(400).json({ error: 'Enter a valid URL slug or title.' });
  try {
    const existing = await pool.query('SELECT id FROM blog_posts WHERE slug=$1', [requestedSlug]);
    const finalSlug = existing.rowCount && !req.body?.slug ? `${requestedSlug}-${Date.now().toString(36)}` : requestedSlug;
    if (existing.rowCount && req.body?.slug) return res.status(409).json({ error: `A post with slug "${requestedSlug}" already exists.` });
    await pool.query('INSERT INTO blog_categories (name, slug) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING', [category, slugify(category) || 'general']);
    const catRow = await pool.query('SELECT id FROM blog_categories WHERE name=$1 LIMIT 1', [category]);
    const { rows } = await pool.query(
      `INSERT INTO blog_posts (slug, title, category, category_id, excerpt, content, image_url, read_time, seo_title, meta_description, keywords, published, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING id, slug, title, category, excerpt, content, image_url, read_time, seo_title, meta_description, keywords, published, status, created_at, updated_at`,
      [finalSlug, title, category, catRow.rows[0]?.id || null, excerpt, content, imageUrl, readTime, seoTitle, metaDescription, keywords, published, status]
    );
    res.status(201).json({ ok: true, post: rows[0] });
  } catch { res.status(500).json({ error: 'Could not save blog post.' }); }
});

app.patch('/api/admin/posts/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid post ID.' });
  const title = String(req.body?.title || '').trim().slice(0, 180);
  const category = String(req.body?.category || 'SLOW LIVING').trim().toUpperCase().slice(0, 60) || 'SLOW LIVING';
  const excerpt = String(req.body?.excerpt || '').trim().slice(0, 400);
  const content = String(req.body?.content || '').trim().slice(0, 40000);
  const nextSlug = slugify(req.body?.slug || title);
  const imageUrl = sanitizeImageUrl(req.body?.imageUrl);
  const readTime = String(req.body?.readTime || '').trim().slice(0, 32) || estimateReadTime(content);
  const seoTitle = String(req.body?.seoTitle || `${title} — NAGEENA`).trim().slice(0, 180);
  const metaDescription = String(req.body?.metaDescription || excerpt).trim().slice(0, 320);
  const keywords = String(req.body?.keywords || '').trim().slice(0, 300);
  const status = req.body?.status === 'draft' ? 'draft' : 'published';
  const published = status === 'published';
  if (!title || !excerpt || !content || !nextSlug) return res.status(400).json({ error: 'Title, slug, excerpt, and content are required.' });
  try {
    const dup = await pool.query('SELECT id FROM blog_posts WHERE slug=$1 AND id<>$2', [nextSlug, id]);
    if (dup.rowCount) return res.status(409).json({ error: `Another post already uses slug "${nextSlug}".` });
    await pool.query('INSERT INTO blog_categories (name, slug) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING', [category, slugify(category) || 'general']);
    const catRow = await pool.query('SELECT id FROM blog_categories WHERE name=$1 LIMIT 1', [category]);
    const { rows } = await pool.query(
      `UPDATE blog_posts
       SET slug=$1, title=$2, category=$3, category_id=$4, excerpt=$5, content=$6, image_url=$7,
           read_time=$8, seo_title=$9, meta_description=$10, keywords=$11, published=$12, status=$13, updated_at=NOW()
       WHERE id=$14
       RETURNING id, slug, title, category, excerpt, content, image_url, read_time, seo_title, meta_description, keywords, published, status, created_at, updated_at`,
      [nextSlug, title, category, catRow.rows[0]?.id || null, excerpt, content, imageUrl, readTime, seoTitle, metaDescription, keywords, published, status, id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Post not found.' });
    res.json({ ok: true, post: rows[0] });
  } catch { res.status(500).json({ error: 'Could not update blog post.' }); }
});

app.delete('/api/admin/posts/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid post ID.' });
  try {
    const { rows } = await pool.query('DELETE FROM blog_posts WHERE id=$1 RETURNING id', [id]);
    if (!rows.length) return res.status(404).json({ error: 'Blog post not found.' });
    res.json({ ok: true });
  } catch { res.status(500).json({ error: 'Could not delete blog post.' }); }
});

app.post('/api/admin/categories', requireAdmin, async (req, res) => {
  const name = String(req.body?.name || '').trim().toUpperCase().slice(0, 60);
  const description = String(req.body?.description || '').trim().slice(0, 240);
  const slug = slugify(name);
  if (!name || !slug) return res.status(400).json({ error: 'Category name is required.' });
  try {
    const { rows } = await pool.query(
      'INSERT INTO blog_categories (name, slug, description) VALUES ($1,$2,$3) ON CONFLICT (name) DO UPDATE SET description=EXCLUDED.description RETURNING id, name, slug, description',
      [name, slug, description]
    );
    res.status(201).json({ ok: true, category: rows[0] });
  } catch { res.status(500).json({ error: 'Could not save category.' }); }
});

// Socket.IO real-time messaging + WebRTC call signaling
io = new Server(server, { maxHttpBufferSize: 1e5, pingInterval: 10000, pingTimeout: 10000, cors: { origin: isProd ? (process.env.CLIENT_ORIGIN || 'http://localhost:5173') : true, credentials: true } });
io.engine.use(sessionMiddleware);
io.use((socket, next) => {
  const origin = socket.handshake.headers.origin;
  if (isProd && (!origin || !process.env.CLIENT_ORIGIN || new URL(origin).host !== new URL(process.env.CLIENT_ORIGIN).host)) return next(new Error('Origin not allowed'));
  const sessionData = socket.request.session;
  const asAdmin = socket.handshake.auth?.role === 'admin';
  if (asAdmin) return sessionData?.adminAuthenticated ? next() : next(new Error('Unauthorized'));
  return (sessionData?.authenticated || sessionData?.adminAuthenticated) ? next() : next(new Error('Unauthorized'));
});

io.on('connection', async socket => {
  const sessionData = socket.request.session;
  const isAdmin = Boolean(sessionData?.adminAuthenticated && (socket.handshake.auth?.role === 'admin' || !sessionData?.authenticated));
  const settings = await getSettings().catch(() => ({ single_username: DEFAULT_CHAT_USERNAME }));
  const chatUsername = settings.single_username || DEFAULT_CHAT_USERNAME;
  const user = {
    id: socket.id,
    name: isAdmin ? (sessionData.adminName || 'admin') : (sessionData.displayName || chatUsername),
    sessionId: socket.request.sessionID,
    role: isAdmin ? 'admin' : 'chat',
    isAdmin
  };
  let messageWindow = Date.now();
  let messageCount = 0;

  online.set(socket.id, user);
  socket.join('global');
  broadcastPresence();
  socket.emit('call:participants', [...callParticipants.values()]);
  if (!user.isAdmin) notifyAdminActivity('A member joined NAGEENA', `${user.name} joined the private chat.`, 'nageena-members');

  socket.on('message:send', async (payload, ack = () => {}) => {
    const now = Date.now();
    if (now - messageWindow > 10000) { messageWindow = now; messageCount = 0; }
    if (++messageCount > 12) return ack({ ok: false, error: 'Slow down for a moment before sending more messages.' });
    const text = String(payload?.text || '').trim().slice(0, 4000);
    const attachmentUrl = String(payload?.attachmentUrl || '').trim().slice(0, 500);
    const attachmentType = String(payload?.attachmentType || '').trim().slice(0, 40);
    const attachmentName = String(payload?.attachmentName || '').trim().slice(0, 200);
    const clientId = String(payload?.clientId || `${socket.id}-${Date.now()}`).slice(0, 100);
    if (!text && !attachmentUrl) return ack({ ok: false, error: 'Message cannot be empty.' });
    try {
      const { rows } = await pool.query(
        `INSERT INTO messages (client_id, sender_id, sender_name, session_id, text, attachment_url, attachment_type, attachment_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (client_id) DO UPDATE SET client_id=EXCLUDED.client_id
         RETURNING id, sender_id, sender_name, text, attachment_url, attachment_type, attachment_name, edited_at, created_at`,
        [clientId, user.id, user.name, user.sessionId, text, attachmentUrl, attachmentType, attachmentName]
      );
      io.to('global').emit('message:new', rows[0]);
      ack({ ok: true });
      if (!user.isAdmin) notifyAdminActivity('New NAGEENA message', `${user.name} sent a message.`, 'nageena-activity');
    } catch { ack({ ok: false, error: 'Message could not be saved.' }); }
  });

  socket.on('message:edit', async (payload, ack = () => {}) => {
    const id = Number(payload?.id);
    const text = String(payload?.text || '').trim().slice(0, 4000);
    if (!Number.isSafeInteger(id) || id < 1 || !text) return ack({ ok: false, error: 'Message cannot be empty.' });
    try {
      const { rows } = await pool.query(
        `UPDATE messages SET text=$1, edited_at=NOW()
         WHERE id=$2 AND sender_name=$3
         RETURNING id, sender_id, sender_name, text, attachment_url, attachment_type, attachment_name, edited_at, created_at`,
        [text, id, user.name]
      );
      if (!rows.length) return ack({ ok: false, error: 'You can only edit your own messages.' });
      io.to('global').emit('message:updated', rows[0]);
      ack({ ok: true });
    } catch { ack({ ok: false, error: 'Could not edit message.' }); }
  });

  socket.on('message:delete', async (payload, ack = () => {}) => {
    const id = Number(payload?.id);
    if (!Number.isSafeInteger(id) || id < 1) return ack({ ok: false, error: 'Invalid message.' });
    try {
      const { rows } = user.isAdmin
        ? await pool.query('DELETE FROM messages WHERE id=$1 RETURNING id', [id])
        : await pool.query('DELETE FROM messages WHERE id=$1 AND sender_name=$2 RETURNING id', [id, user.name]);
      if (!rows.length) return ack({ ok: false, error: 'You can only delete your own messages.' });
      io.to('global').emit('message:deleted', String(id));
      ack({ ok: true });
    } catch { ack({ ok: false, error: 'Could not delete message.' }); }
  });

  socket.on('typing', isTyping => socket.to('global').emit('typing', { name: user.name, isTyping: Boolean(isTyping) }));

  // Voice & video call signaling (works with WebRTC fallback & triggers incoming call banners)
  socket.on('call:join', async ({ mode = 'video' } = {}) => {
    const wasEmpty = callParticipants.size === 0;
    const entry = { socketId: socket.id, name: user.name, mode };
    callParticipants.set(socket.id, entry);
    if (wasEmpty) {
      await pool.query("INSERT INTO call_rooms (room_name, room_type, started_by, active) VALUES ('nageena-global', $1, $2, TRUE)", [mode === 'voice' ? 'voice' : 'video', user.name]).catch(() => {});
      socket.to('global').emit('call:incoming', { from: user.name, mode });
      if (!user.isAdmin) notifyAdminActivity('Incoming NAGEENA call', `${user.name} started a ${mode} call.`, 'nageena-call');
    }
    io.to('global').emit('call:participants', [...callParticipants.values()]);
    socket.to('global').emit('webrtc:peer-joined', { socketId: socket.id, name: user.name });
  });

  socket.on('call:leave', async () => {
    if (callParticipants.delete(socket.id)) {
      io.to('global').emit('call:participants', [...callParticipants.values()]);
      socket.to('global').emit('webrtc:peer-left', { socketId: socket.id });
      if (callParticipants.size === 0) {
        await pool.query("UPDATE call_rooms SET active=FALSE, ended_at=NOW() WHERE active=TRUE").catch(() => {});
      }
    }
  });

  socket.on('webrtc:signal', ({ to, signal }) => {
    if (!to || !signal) return;
    io.to(to).emit('webrtc:signal', { from: socket.id, name: user.name, signal });
  });

  socket.on('disconnect', async () => {
    if (callParticipants.delete(socket.id)) {
      io.to('global').emit('call:participants', [...callParticipants.values()]);
      socket.to('global').emit('webrtc:peer-left', { socketId: socket.id });
      if (callParticipants.size === 0) {
        await pool.query("UPDATE call_rooms SET active=FALSE, ended_at=NOW() WHERE active=TRUE").catch(() => {});
      }
    }
    if (online.delete(socket.id)) broadcastPresence();
  });
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(__dirname, '..', 'dist');

function renderRichBodyHtml(content) {
  return String(content || '')
    .split(/\n\s*\n/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(block => {
      if (block.startsWith('## ')) return `<h2>${escapeHtml(block.slice(3))}</h2>`;
      if (block.startsWith('### ')) return `<h3>${escapeHtml(block.slice(4))}</h3>`;
      if (block.startsWith('> ')) return `<blockquote>${escapeHtml(block.slice(2))}</blockquote>`;
      if (block.startsWith('- ')) {
        const items = block.split('\n').map(l => l.replace(/^- /, '').trim()).filter(Boolean);
        return `<ul>${items.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
      }
      return `<p>${escapeHtml(block)}</p>`;
    })
    .join('');
}

async function renderSeoPage(req, { title, description, keywords = '', canonicalPath = '/', ogType = 'website', ogImage = DEFAULT_BLOG_IMAGE, extraMeta = [], jsonLd, bodyHtml = '' }) {
  const origin = getSiteOrigin(req);
  const canonical = `${origin}${canonicalPath}`;
  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);
  const safeImg = escapeHtml(ogImage || DEFAULT_BLOG_IMAGE);
  const seoTags = [
    keywords ? `<meta name="keywords" content="${escapeHtml(keywords)}" />` : '',
    `<meta property="og:site_name" content="NAGEENA" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    `<meta property="og:image" content="${safeImg}" />`,
    `<meta property="og:image:alt" content="${safeTitle}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${safeTitle}" />`,
    `<meta name="twitter:description" content="${safeDesc}" />`,
    `<meta name="twitter:image" content="${safeImg}" />`,
    ...extraMeta
  ].filter(Boolean).join('\n    ');
  try {
    let html = await fs.readFile(path.join(dist, 'index.html'), 'utf8');
    html = html
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${safeTitle}</title>`)
      .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${safeDesc}" />`)
      .replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${escapeHtml(canonical)}" />`)
      .replace(/<meta property="og:type"[^>]*>/, `<meta property="og:type" content="${escapeHtml(ogType)}" />`)
      .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${safeTitle}" />`)
      .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${safeDesc}" />`)
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${safeJsonLd(jsonLd)}</script>`)
      .replace('</head>', `    ${seoTags}\n  </head>`);
    if (bodyHtml) html = html.replace('<div id="root"></div>', `<div id="root">${bodyHtml}</div>`);
    return html;
  } catch {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle}</title><meta name="description" content="${safeDesc}"><meta name="robots" content="index,follow,max-image-preview:large"><link rel="canonical" href="${escapeHtml(canonical)}"><link rel="sitemap" type="application/xml" href="/sitemap.xml"><meta property="og:type" content="${escapeHtml(ogType)}"><meta property="og:title" content="${safeTitle}"><meta property="og:description" content="${safeDesc}">${seoTags}<script type="application/ld+json">${safeJsonLd(jsonLd)}</script></head><body>${bodyHtml}</body></html>`;
  }
}

app.get('/sitemap.xml', async (req, res) => {
  const origin = getSiteOrigin(req);
  try {
    const { rows } = await pool.query('SELECT slug, updated_at, created_at FROM blog_posts WHERE published=TRUE ORDER BY created_at DESC, id DESC');
    const latestDate = rows[0] ? new Date(rows[0].updated_at || rows[0].created_at).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
    const urls = [
      `  <url><loc>${escapeHtml(origin)}/</loc><lastmod>${latestDate}</lastmod><changefreq>daily</changefreq><priority>1.0</priority></url>`,
      `  <url><loc>${escapeHtml(origin)}/blog</loc><lastmod>${latestDate}</lastmod><changefreq>daily</changefreq><priority>0.9</priority></url>`,
      `  <url><loc>${escapeHtml(origin)}/about</loc><lastmod>${latestDate}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>`,
      ...rows.map(r => {
        const lastmod = new Date(r.updated_at || r.created_at).toISOString().split('T')[0];
        return `  <url><loc>${escapeHtml(origin)}/blog/${escapeHtml(r.slug)}</loc><lastmod>${lastmod}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>`;
      })
    ].join('\n');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`);
  } catch {
    res.status(500).type('text/plain').send('Could not generate sitemap.');
  }
});

app.get('/rss.xml', async (req, res) => {
  const origin = getSiteOrigin(req);
  try {
    const [settings, postsRes] = await Promise.all([
      getSettings(),
      pool.query('SELECT slug, title, excerpt, category, created_at FROM blog_posts WHERE published=TRUE ORDER BY created_at DESC, id DESC LIMIT 30')
    ]);
    const items = postsRes.rows.map(p => `    <item>
      <title>${escapeHtml(p.title)}</title>
      <link>${escapeHtml(origin)}/blog/${escapeHtml(p.slug)}</link>
      <guid isPermaLink="true">${escapeHtml(origin)}/blog/${escapeHtml(p.slug)}</guid>
      <category>${escapeHtml(p.category)}</category>
      <pubDate>${new Date(p.created_at).toUTCString()}</pubDate>
      <description>${escapeHtml(p.excerpt)}</description>
    </item>`).join('\n');
    res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n  <channel>\n    <title>${escapeHtml(settings.site_name)}</title>\n    <link>${escapeHtml(origin)}/</link>\n    <description>${escapeHtml(settings.seo_description)}</description>\n    <language>en-us</language>\n${items}\n  </channel>\n</rss>`);
  } catch {
    res.status(500).type('text/plain').send('Could not generate RSS feed.');
  }
});

app.get('/robots.txt', (req, res) => {
  const origin = getSiteOrigin(req);
  res.type('text/plain');
  res.send(`User-agent: *\nAllow: /\nAllow: /blog\nAllow: /about\nDisallow: /api/\nDisallow: /chat\nDisallow: /admin\nSitemap: ${origin}/sitemap.xml\n`);
});

app.get(['/', '/index.html', '/blog', '/blog/', '/about', '/about/'], async (req, res) => {
  const origin = getSiteOrigin(req);
  try {
    const [settings, postsRes] = await Promise.all([
      getSettings(),
      pool.query('SELECT slug, title, excerpt, created_at FROM blog_posts WHERE published=TRUE ORDER BY created_at DESC, id DESC LIMIT 20')
    ]);
    const pathClean = req.path === '/index.html' ? '/' : (req.path.length > 1 && req.path.endsWith('/') ? req.path.slice(0, -1) : req.path);
    const isAbout = pathClean === '/about';
    const isBlog = pathClean === '/blog';
    const title = isAbout ? `About — ${settings.site_name}` : isBlog ? `Journal — ${settings.site_name}` : settings.seo_title;
    const description = isAbout ? settings.about_text : settings.seo_description;
    const bodyHtml = `<main><h1>${escapeHtml(settings.site_name)} — ${escapeHtml(settings.tagline)}</h1><p>${escapeHtml(description)}</p><ul>${postsRes.rows.map(p => `<li><a href="/blog/${escapeHtml(p.slug)}">${escapeHtml(p.title)}</a> — ${escapeHtml(p.excerpt)}</li>`).join('')}</ul></main>`;
    const jsonLd = [
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: settings.site_name,
        url: `${origin}/`,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${origin}/blog?q={search_term_string}`,
          'query-input': 'required name=search_term_string'
        }
      },
      {
        '@context': 'https://schema.org',
        '@type': 'Blog',
        name: settings.site_name,
        description,
        url: `${origin}${pathClean}`,
        blogPost: postsRes.rows.slice(0, 10).map(p => ({
          '@type': 'BlogPosting',
          headline: p.title,
          url: `${origin}/blog/${p.slug}`,
          datePublished: new Date(p.created_at).toISOString()
        }))
      }
    ];
    const html = await renderSeoPage(req, {
      title,
      description,
      keywords: 'NAGEENA, personal journal, lifestyle blog, slow living, mindful days, private chat community',
      canonicalPath: pathClean,
      ogType: 'website',
      jsonLd,
      bodyHtml
    });
    res.setHeader('Cache-Control', 'public, max-age=120');
    res.type('html').send(html);
  } catch {
    res.sendFile(path.join(dist, 'index.html'), err => { if (err) res.status(404).send('Build the frontend with npm run build.'); });
  }
});

app.get(['/blog/:slug', '/blog/:slug/', '/journal/:slug', '/journal/:slug/'], async (req, res) => {
  const slug = slugify(req.params.slug);
  const origin = getSiteOrigin(req);
  try {
    const { rows } = await pool.query('SELECT slug, title, category, excerpt, content, image_url, seo_title, meta_description, keywords, created_at, updated_at FROM blog_posts WHERE slug=$1 AND published=TRUE LIMIT 1', [slug]);
    if (!rows.length) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return res.status(404).sendFile(path.join(dist, 'index.html'), err => { if (err) res.status(404).send('Entry not found.'); });
    }
    const post = rows[0];
    const canonicalPath = `/blog/${post.slug}`;
    const desc = post.meta_description || post.excerpt;
    const bodyHtml = `<article><span>${escapeHtml(post.category)}</span><h1>${escapeHtml(post.title)}</h1><p>${escapeHtml(post.excerpt)}</p>${renderRichBodyHtml(post.content)}<a href="/blog">Back to NAGEENA Journal</a></article>`;
    const publishedIso = new Date(post.created_at).toISOString();
    const modifiedIso = new Date(post.updated_at || post.created_at).toISOString();
    const html = await renderSeoPage(req, {
      title: post.seo_title || `${post.title} — NAGEENA`,
      description: desc,
      keywords: post.keywords || '',
      canonicalPath,
      ogType: 'article',
      ogImage: post.image_url || DEFAULT_BLOG_IMAGE,
      extraMeta: [
        `<meta property="article:published_time" content="${publishedIso}" />`,
        `<meta property="article:modified_time" content="${modifiedIso}" />`,
        `<meta property="article:section" content="${escapeHtml(post.category)}" />`
      ],
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'BlogPosting',
          headline: post.title,
          description: desc,
          image: post.image_url || DEFAULT_BLOG_IMAGE,
          articleSection: post.category,
          keywords: post.keywords || undefined,
          datePublished: publishedIso,
          dateModified: modifiedIso,
          mainEntityOfPage: `${origin}${canonicalPath}`,
          author: { '@type': 'Person', name: 'Nageena' },
          publisher: { '@type': 'Organization', name: 'NAGEENA' }
        },
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: 'Journal', item: `${origin}/blog` },
            { '@type': 'ListItem', position: 3, name: post.title, item: `${origin}${canonicalPath}` }
          ]
        }
      ],
      bodyHtml
    });
    res.setHeader('Cache-Control', 'public, max-age=120');
    res.type('html').send(html);
  } catch {
    res.sendFile(path.join(dist, 'index.html'), err => { if (err) res.status(404).send('Build the frontend with npm run build.'); });
  }
});

app.use(express.static(dist, { maxAge: isProd ? '1h' : 0, setHeaders(res, filePath) { if (path.basename(filePath) === 'sw.js') res.setHeader('Cache-Control', 'no-cache'); } }));
app.get(['/chat', '/chat/*'], (_req, res) => { res.setHeader('X-Robots-Tag', 'noindex, nofollow'); res.sendFile(path.join(dist, 'index.html'), err => { if (err) res.status(404).send('Build the frontend with npm run build.'); }); });
app.get(['/admin', '/admin/*'], (_req, res) => { res.setHeader('X-Robots-Tag', 'noindex, nofollow'); res.sendFile(path.join(dist, 'index.html'), err => { if (err) res.status(404).send('Build the frontend with npm run build.'); }); });
app.get('*', (req, res) => {
  if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Not found' });
  res.sendFile(path.join(dist, 'index.html'), err => { if (err) res.status(404).send('Build the frontend with npm run build.'); });
});

await initDb();
server.listen(PORT, () => console.log(`NAGEENA listening on port ${PORT}`));
