-- NAGEENA Social Journal & Private Chat schema for Supabase PostgreSQL.
-- The Express server also executes table creation/migration automatically on startup.

CREATE TABLE IF NOT EXISTS nageena_chattingapp (
  id BIGSERIAL PRIMARY KEY,
  sender_name TEXT,
  message TEXT,
  room_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_users (
  id BIGSERIAL PRIMARY KEY,
  username VARCHAR(40) UNIQUE NOT NULL,
  display_name VARCHAR(40) NOT NULL,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_sessions (
  id BIGSERIAL PRIMARY KEY,
  session_id VARCHAR(128) UNIQUE NOT NULL,
  chat_user_id BIGINT REFERENCES chat_users(id) ON DELETE CASCADE,
  display_name VARCHAR(40) NOT NULL,
  role VARCHAR(16) NOT NULL DEFAULT 'chat',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days')
);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_active ON chat_sessions(active, expires_at DESC);

CREATE TABLE IF NOT EXISTS chat_settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  site_name VARCHAR(80) NOT NULL DEFAULT 'NAGEENA',
  tagline VARCHAR(240) NOT NULL DEFAULT 'Your private space. Your conversations. Your stories.',
  about_text TEXT NOT NULL DEFAULT '',
  seo_title VARCHAR(180) NOT NULL DEFAULT 'NAGEENA — Your private space. Your conversations. Your stories.',
  seo_description VARCHAR(320) NOT NULL DEFAULT '',
  shared_password_hash TEXT NOT NULL DEFAULT '',
  lock_on_tab_shift BOOLEAN NOT NULL DEFAULT TRUE,
  single_username VARCHAR(40) NOT NULL DEFAULT 'nageena896',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_users (
  id BIGSERIAL PRIMARY KEY,
  username VARCHAR(80) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL DEFAULT '',
  role VARCHAR(32) NOT NULL DEFAULT 'admin',
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS blog_categories (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(60) UNIQUE NOT NULL,
  slug VARCHAR(80) UNIQUE NOT NULL,
  description VARCHAR(240) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS blog_posts (
  id BIGSERIAL PRIMARY KEY,
  slug VARCHAR(120) UNIQUE NOT NULL,
  title VARCHAR(180) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'PERSONAL JOURNAL',
  category_id BIGINT REFERENCES blog_categories(id) ON DELETE SET NULL,
  excerpt VARCHAR(400) NOT NULL,
  content TEXT NOT NULL,
  image_url TEXT NOT NULL DEFAULT '',
  read_time VARCHAR(32) NOT NULL DEFAULT '4 min read',
  seo_title VARCHAR(180) NOT NULL DEFAULT '',
  meta_description VARCHAR(320) NOT NULL DEFAULT '',
  keywords VARCHAR(300) NOT NULL DEFAULT '',
  published BOOLEAN NOT NULL DEFAULT TRUE,
  status VARCHAR(16) NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_blog_posts_pub_created ON blog_posts(published, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS messages (
  id BIGSERIAL PRIMARY KEY,
  client_id VARCHAR(100) UNIQUE NOT NULL,
  sender_id VARCHAR(80) NOT NULL,
  sender_name VARCHAR(24) NOT NULL,
  session_id VARCHAR(128) NOT NULL DEFAULT '',
  text TEXT NOT NULL CHECK (char_length(text) <= 4000),
  attachment_url TEXT NOT NULL DEFAULT '',
  attachment_type VARCHAR(40) NOT NULL DEFAULT '',
  attachment_name VARCHAR(200) NOT NULL DEFAULT '',
  edited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_messages_created_id ON messages(created_at, id);

CREATE TABLE IF NOT EXISTS chat_reports (
  id BIGSERIAL PRIMARY KEY,
  message_id BIGINT REFERENCES messages(id) ON DELETE SET NULL,
  message_snapshot TEXT NOT NULL DEFAULT '',
  sender_snapshot VARCHAR(24) NOT NULL DEFAULT '',
  reporter_name VARCHAR(24) NOT NULL,
  reason VARCHAR(300) NOT NULL DEFAULT 'Reported by a chat member',
  status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','resolved','dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_chat_reports_status_created ON chat_reports(status, created_at DESC);

CREATE TABLE IF NOT EXISTS announcements (
  id BIGSERIAL PRIMARY KEY,
  title VARCHAR(120) NOT NULL,
  body VARCHAR(1000) NOT NULL,
  created_by VARCHAR(80) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  subscription JSONB NOT NULL,
  device_label VARCHAR(120) NOT NULL DEFAULT 'Admin device',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_used_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS call_rooms (
  id BIGSERIAL PRIMARY KEY,
  room_name VARCHAR(120) NOT NULL,
  room_type VARCHAR(16) NOT NULL DEFAULT 'video' CHECK (room_type IN ('voice','video')),
  started_by VARCHAR(40) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_call_rooms_active ON call_rooms(active, created_at DESC);

CREATE TABLE IF NOT EXISTS media_library (
  id BIGSERIAL PRIMARY KEY,
  filename VARCHAR(200) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes INTEGER NOT NULL,
  data_base64 TEXT NOT NULL,
  uploaded_by VARCHAR(60) NOT NULL DEFAULT 'admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_media_library_created ON media_library(created_at DESC);

-- Row Level Security: public reads only published blog posts/categories & safe site settings.
-- Express server connects as the privileged PostgreSQL role and enforces session-based auth.
ALTER TABLE nageena_chattingapp ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE blog_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE blog_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE call_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE media_library ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS public_read_published_posts ON blog_posts;
CREATE POLICY public_read_published_posts ON blog_posts FOR SELECT USING (published = TRUE);

DROP POLICY IF EXISTS public_read_categories ON blog_categories;
CREATE POLICY public_read_categories ON blog_categories FOR SELECT USING (TRUE);
