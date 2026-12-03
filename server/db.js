import pg from 'pg';
const { Pool } = pg;
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required. Configure PostgreSQL before starting NAGEENA.');
const useSsl = process.env.DATABASE_SSL === 'true'
  || (process.env.DATABASE_SSL !== 'false' && process.env.NODE_ENV === 'production');
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: useSsl ? { rejectUnauthorized: false } : false,
  max: Number(process.env.PG_POOL_MAX || 10),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

export async function initDb() {
  await pool.query(`CREATE TABLE IF NOT EXISTS nageena_chattingapp (
    id BIGSERIAL PRIMARY KEY,
    sender_name TEXT,
    message TEXT,
    room_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS chat_users (
    id BIGSERIAL PRIMARY KEY,
    username VARCHAR(40) UNIQUE NOT NULL,
    display_name VARCHAR(40) NOT NULL,
    is_admin BOOLEAN NOT NULL DEFAULT FALSE,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS chat_sessions (
    id BIGSERIAL PRIMARY KEY,
    session_id VARCHAR(128) UNIQUE NOT NULL,
    chat_user_id BIGINT REFERENCES chat_users(id) ON DELETE CASCADE,
    display_name VARCHAR(40) NOT NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'chat',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days')
  )`);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_chat_sessions_active ON chat_sessions(active, expires_at DESC)');

  await pool.query(`CREATE TABLE IF NOT EXISTS chat_settings (
    id INTEGER PRIMARY KEY DEFAULT 1,
    site_name VARCHAR(80) NOT NULL DEFAULT 'NAGEENA',
    tagline VARCHAR(240) NOT NULL DEFAULT 'Your private space. Your conversations. Your stories.',
    about_text TEXT NOT NULL DEFAULT 'NAGEENA is a calm editorial journal and private chat sanctuary created for thoughtful stories and close conversations.',
    seo_title VARCHAR(180) NOT NULL DEFAULT 'NAGEENA — Your private space. Your conversations. Your stories.',
    seo_description VARCHAR(320) NOT NULL DEFAULT 'NAGEENA is a personal lifestyle journal and password-protected private chat community.',
    shared_password_hash TEXT NOT NULL DEFAULT '',
    lock_on_tab_shift BOOLEAN NOT NULL DEFAULT TRUE,
    single_username VARCHAR(40) NOT NULL DEFAULT 'nageena896',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS admin_users (
    id BIGSERIAL PRIMARY KEY,
    username VARCHAR(80) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL DEFAULT '',
    role VARCHAR(32) NOT NULL DEFAULT 'admin',
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS blog_categories (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(60) UNIQUE NOT NULL,
    slug VARCHAR(80) UNIQUE NOT NULL,
    description VARCHAR(240) NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS messages (
    id BIGSERIAL PRIMARY KEY,
    client_id VARCHAR(100) UNIQUE NOT NULL,
    sender_id VARCHAR(80) NOT NULL,
    sender_name VARCHAR(24) NOT NULL,
    text TEXT NOT NULL CHECK (char_length(text) <= 4000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS session_id VARCHAR(128) NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_url TEXT NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_type VARCHAR(40) NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_name VARCHAR(200) NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ`);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_messages_created_id ON messages(created_at, id)');

  await pool.query(`CREATE TABLE IF NOT EXISTS chat_reports (
    id BIGSERIAL PRIMARY KEY,
    message_id BIGINT REFERENCES messages(id) ON DELETE SET NULL,
    message_snapshot TEXT NOT NULL DEFAULT '',
    sender_snapshot VARCHAR(24) NOT NULL DEFAULT '',
    reporter_name VARCHAR(24) NOT NULL,
    reason VARCHAR(300) NOT NULL DEFAULT 'Reported by a chat member',
    status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','resolved','dismissed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
  )`);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_chat_reports_status_created ON chat_reports(status, created_at DESC)');

  await pool.query(`CREATE TABLE IF NOT EXISTS announcements (
    id BIGSERIAL PRIMARY KEY,
    title VARCHAR(120) NOT NULL,
    body VARCHAR(1000) NOT NULL,
    created_by VARCHAR(80) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    subscription JSONB NOT NULL,
    device_label VARCHAR(120) NOT NULL DEFAULT 'Admin device',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMPTZ
  )`);

  await pool.query(`CREATE TABLE IF NOT EXISTS call_rooms (
    id BIGSERIAL PRIMARY KEY,
    room_name VARCHAR(120) NOT NULL,
    room_type VARCHAR(16) NOT NULL DEFAULT 'video' CHECK (room_type IN ('voice','video')),
    started_by VARCHAR(40) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMPTZ
  )`);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_call_rooms_active ON call_rooms(active, created_at DESC)');

  await pool.query(`CREATE TABLE IF NOT EXISTS media_library (
    id BIGSERIAL PRIMARY KEY,
    filename VARCHAR(200) NOT NULL,
    mime_type VARCHAR(120) NOT NULL,
    size_bytes INTEGER NOT NULL,
    data_base64 TEXT NOT NULL,
    uploaded_by VARCHAR(60) NOT NULL DEFAULT 'admin',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_media_library_created ON media_library(created_at DESC)');

  await pool.query(`CREATE TABLE IF NOT EXISTS blog_posts (
    id BIGSERIAL PRIMARY KEY,
    slug VARCHAR(120) UNIQUE NOT NULL,
    title VARCHAR(180) NOT NULL,
    category VARCHAR(60) NOT NULL DEFAULT 'PERSONAL JOURNAL',
    excerpt VARCHAR(400) NOT NULL,
    content TEXT NOT NULL,
    image_url TEXT NOT NULL DEFAULT '',
    read_time VARCHAR(32) NOT NULL DEFAULT '4 min read',
    meta_description VARCHAR(320) NOT NULL DEFAULT '',
    keywords VARCHAR(300) NOT NULL DEFAULT '',
    published BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query(`ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS category_id BIGINT REFERENCES blog_categories(id) ON DELETE SET NULL`);
  await pool.query(`ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS seo_title VARCHAR(180) NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS status VARCHAR(16) NOT NULL DEFAULT 'published'`);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_blog_posts_pub_created ON blog_posts(published, created_at DESC, id DESC)');

  await pool.query(
    `INSERT INTO chat_settings (id, site_name, tagline, shared_password_hash, single_username)
     VALUES (1, 'NAGEENA', 'Your private space. Your conversations. Your stories.', $1, 'nageena896')
     ON CONFLICT (id) DO NOTHING`,
    [process.env.CHAT_PASSWORD_HASH || '']
  );

  const adminUser = (process.env.ADMIN_USERNAME || 'admin').trim();
  if (process.env.ADMIN_PASSWORD_HASH) {
    await pool.query(
      `INSERT INTO admin_users (username, password_hash, role)
       VALUES ($1, $2, 'admin')
       ON CONFLICT (username) DO NOTHING`,
      [adminUser, process.env.ADMIN_PASSWORD_HASH]
    );
  }

  const defaultCategories = [
    { name: 'SLOW LIVING', slug: 'slow-living', description: 'Unrushed mornings, quiet rituals, and intentional living.' },
    { name: 'PERSONAL GROWTH', slug: 'personal-growth', description: 'Gentle habits, reflection, and steady personal change.' },
    { name: 'LIFE NOTES', slug: 'life-notes', description: 'Everyday observations, memory keeping, and gratitude.' },
    { name: 'MINDFUL DAYS', slug: 'mindful-days', description: 'Digital balance, calm focus, and restorative spaces.' }
  ];
  for (const cat of defaultCategories) {
    await pool.query(
      `INSERT INTO blog_categories (name, slug, description) VALUES ($1, $2, $3) ON CONFLICT (name) DO NOTHING`,
      [cat.name, cat.slug, cat.description]
    );
  }

  const { rows: countRows } = await pool.query('SELECT COUNT(*)::int AS count FROM blog_posts');
  if (countRows[0].count === 0) {
    const { rows: cats } = await pool.query('SELECT id, name FROM blog_categories');
    const catMap = new Map(cats.map(c => [c.name, c.id]));
    const initialPosts = [
      {
        slug: 'why-private-conversations-feel-different',
        title: 'Why a private conversation feels different from a social feed',
        category: 'MINDFUL DAYS',
        excerpt: 'Why small, password-protected spaces create calmer, more honest conversations than noisy public timelines—and how intentional digital rooms restore focus.',
        content: [
          'Most of the internet is built for performance. Every comment sits beside a public counter, every thought competes with an algorithm, and even simple check-ins begin to feel like broadcasts. When everything is visible to everyone, people naturally edit themselves.',
          '## The quiet shift inside a closed room',
          'Step into a small, invitation-only room behind a shared password and the pace changes immediately. Nobody is trying to win attention from strangers. You can share an ordinary photograph from your afternoon walk, ask how someone’s week is truly going, or pause between replies without feeling rushed.',
          '> A calmer digital space does not ask you to speak louder; it gives you room to mean what you say.',
          '## Designing digital boundaries that respect attention',
          'Creating healthier habits online is rarely about abandoning technology altogether. It is about choosing spaces built around presence instead of distraction. When a journal and a private chat live side by side, reading and conversation reinforce each other.',
          '- Keep your trusted circle small and intentional rather than chasing public reach.',
          '- Use auto-locking rooms and short sessions so private conversations stay private even on shared devices.',
          '- Protect quiet mornings for writing, and save real-time voice or video calls for moments that matter.',
          '## Taking the slower rhythm with you',
          'Whether you come to write a note for the week or check in with someone close, an unhurried corner of the web reminds us what conversation used to feel like: warm, direct, and uncrowded.'
        ].join('\n\n'),
        image_url: 'https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=1200&q=85',
        read_time: '4 min read',
        seo_title: 'Why Private Conversations Feel Different From Social Feeds — NAGEENA',
        meta_description: 'Discover why small, password-protected spaces create calmer, deeper conversations than noisy public feeds—and how intentional digital rooms restore focus.',
        keywords: 'private chat community, mindful digital spaces, intentional conversations, slow living online, NAGEENA',
        created_at: '2026-12-03T09:00:00Z'
      },
      {
        slug: 'slow-mornings',
        title: 'The quiet beauty of a slower morning',
        category: 'SLOW LIVING',
        excerpt: 'A gentle reminder that the first hour of the day does not need to be rushed to be meaningful.',
        content: [
          'There is something special about a morning that begins without a race against the clock. A little light through the window, a glass of water, and a few quiet minutes can change the feeling of an entire day.',
          'A slower morning is not about following a perfect routine. It is about choosing one or two small things that help you arrive in the day with a clearer mind. Leave your phone aside for a moment. Make your tea or coffee without multitasking. Step outside if you can.',
          'Some mornings will still be busy. That is normal. The point is not to make every day peaceful; it is to create a little space where you can hear your own thoughts before the noise begins.',
          'Start small tomorrow. Give yourself ten unhurried minutes. Let that be enough.'
        ].join('\n\n'),
        image_url: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1200&q=85',
        read_time: '4 min read',
        seo_title: 'The quiet beauty of a slower morning — NAGEENA',
        meta_description: 'A gentle reminder that the first hour of the day does not need to be rushed to be meaningful.',
        keywords: 'slow living, slow mornings, mindful routine, NAGEENA',
        created_at: '2026-12-01T08:00:00Z'
      },
      {
        slug: 'small-habits',
        title: 'Small habits, steady changes',
        category: 'PERSONAL GROWTH',
        excerpt: 'Why tiny, repeatable actions often matter more than dramatic fresh starts.',
        content: [
          'Big changes are exciting, but they can also be difficult to maintain. Small habits are less dramatic and often more dependable. Reading two pages, taking a short walk, or writing down one thought can become a steady part of ordinary life.',
          'Make the action easy to begin. Put the book where you can see it. Keep your walking shoes near the door. Attach the new habit to something you already do. Consistency grows when the starting point is simple.',
          'Progress is rarely a straight line. Missing a day does not erase the days you showed up. Return to the habit without turning it into a judgement about yourself.'
        ].join('\n\n'),
        image_url: 'https://images.unsplash.com/photo-1455390582262-044c2220d912?auto=format&fit=crop&w=1000&q=80',
        read_time: '5 min read',
        seo_title: 'Small habits, steady changes — NAGEENA',
        meta_description: 'Why tiny, repeatable actions often matter more than dramatic fresh starts.',
        keywords: 'small habits, personal growth, consistency, daily routines',
        created_at: '2026-11-24T08:00:00Z'
      },
      {
        slug: 'little-things',
        title: 'Learning to notice the little things',
        category: 'LIFE NOTES',
        excerpt: 'Finding meaning in ordinary moments, familiar places, and conversations that stay with us.',
        content: [
          'It is easy to wait for a big event before deciding that life feels meaningful. Yet much of what stays with us is smaller: a familiar voice, a shared meal, a quiet street after rain, or a kind gesture that arrived at the right time.',
          'Noticing takes practice. Slow down enough to pay attention to what is already around you. You do not need to photograph every moment or turn it into a lesson. Sometimes noticing is enough.',
          'A journal can help you keep these moments. Write one sentence at the end of the day about something you appreciated. Over time, those small notes become a record of a life that was happening all along.'
        ].join('\n\n'),
        image_url: 'https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?auto=format&fit=crop&w=1000&q=80',
        read_time: '3 min read',
        seo_title: 'Learning to notice the little things — NAGEENA',
        meta_description: 'Finding meaning in ordinary moments, familiar places, and conversations that stay with us.',
        keywords: 'life notes, mindfulness, gratitude, journaling',
        created_at: '2026-11-16T08:00:00Z'
      },
      {
        slug: 'digital-balance',
        title: 'Making a little more room away from screens',
        category: 'MINDFUL DAYS',
        excerpt: 'A practical, kind approach to creating healthier digital boundaries without disappearing.',
        content: [
          'Our devices help us work, learn, and stay close to people. The challenge is not that screens are always bad; it is that they can quietly fill every pause. A healthier balance starts with noticing when you reach for a screen without deciding to.',
          'Try choosing a few screen-free moments: the first ten minutes after waking, meals, or the last part of the evening. Turn off notifications that do not need your attention immediately. Keep your phone out of reach when you want to focus.',
          'The goal is not perfect discipline. It is making sure your technology supports the life you want to live, rather than setting the pace for every part of it.'
        ].join('\n\n'),
        image_url: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1000&q=80',
        read_time: '6 min read',
        seo_title: 'Making a little more room away from screens — NAGEENA',
        meta_description: 'A practical, kind approach to creating healthier digital boundaries without disappearing.',
        keywords: 'digital balance, screen-free time, mindful days, digital wellness',
        created_at: '2026-11-08T08:00:00Z'
      }
    ];
    for (const p of initialPosts) {
      await pool.query(
        `INSERT INTO blog_posts (slug, title, category, category_id, excerpt, content, image_url, read_time, seo_title, meta_description, keywords, published, status, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,TRUE,'published',$12,$12) ON CONFLICT (slug) DO NOTHING`,
        [p.slug, p.title, p.category, catMap.get(p.category) || null, p.excerpt, p.content, p.image_url, p.read_time, p.seo_title, p.meta_description, p.keywords, p.created_at]
      );
    }
  }
}
