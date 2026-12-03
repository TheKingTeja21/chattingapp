# teja journals + Gather Private Chat

A lifestyle/personal-journal blog with a separate shared-password global chat, an admin control panel, message moderation and browser push notifications for admin devices.

## Included

- Public blog homepage and four public journal articles.
- Small **Private Chat** footer link leading to `/chat`.
- One common chat password, verified server-side with bcrypt.
- PostgreSQL-backed chat message history and Express sessions.
- Separate administrator login at `/admin`; it does not accept the shared chat password.
- Admin overview: live members, message totals, pending reports and subscribed push devices.
- Admin moderation: view reports, resolve/dismiss them, and delete messages.
- Admin announcements broadcast live to the global room and shown in the chat interface.
- Browser Web Push alerts for member joins, new chat activity (throttled to one activity alert per minute), and message reports.
- PostgreSQL storage for push subscriptions, reports and announcements.
- Service worker at `/sw.js`; clicking a notification opens the admin dashboard.
- Existing LiveKit room/token flow for group calls.
- Public blog SEO; `/chat`, `/admin` and `/api` are excluded from indexing.

## Requirements

- Node.js 20+
- PostgreSQL database (Supabase PostgreSQL is supported)
- LiveKit Cloud project or self-hosted LiveKit server for calls
- HTTPS in production for secure cookies, browser push notifications and media access

## Local setup

```bash
npm install
cp .env.example .env
```

Set `DATABASE_URL` in `.env`. Generate the shared chat password hash:

```bash
npm run password:hash -- "your-long-shared-chat-password"
```

Copy the output into `CHAT_PASSWORD_HASH`. Generate a different, unique password hash for the administrator:

```bash
npm run password:hash -- "a-different-admin-password-at-least-12-chars"
```

Copy this second output into `ADMIN_PASSWORD_HASH`. Set `ADMIN_USERNAME` (defaults to `admin`). Never reuse the chat password for the administrator account.

Set a random `SESSION_SECRET` of at least 32 characters. For example, use `openssl rand -base64 48` or a password manager's secure random generator.

### Configure browser push notifications

Generate an application-specific VAPID key pair:

```bash
npm run push:keys
```

Copy the generated values into `.env` / your hosting provider's environment settings:

- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY` — **server secret; never put it in frontend code or Git**
- `VAPID_SUBJECT` — replace the example with a real administrator contact, such as `mailto:you@example.com`

Restart the server after setting these values. Sign in at `/admin` using the admin username and password. Select **Enable on this device** and allow notifications in the browser permission prompt. The admin dashboard saves this browser subscription in PostgreSQL. Repeat on each additional admin device/browser that should receive alerts. Use **Send test** to check delivery.

Browser push is supported only where the browser implements the Push API and Notifications API. A secure HTTPS origin is required in production. Users must grant permission; browser/OS notification settings can still suppress alerts. Delivery depends on the browser's push service and the device being reachable.

### Configure LiveKit calls

Add `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` from your LiveKit project. These credentials stay on the server.

Start the application:

```bash
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` and `/socket.io` to the Express server. Push notifications normally require HTTPS; local development testing may be limited by browser support for localhost.

## Production build

```bash
npm run build
npm start
```

Set these environment variables in the hosting dashboard:

- `NODE_ENV=production`
- `DATABASE_URL` (managed PostgreSQL connection string)
- `DATABASE_SSL=true` when required by the provider
- `SESSION_SECRET` (random, at least 32 characters)
- `CHAT_PASSWORD_HASH`
- `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH`
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
- `CLIENT_ORIGIN` (the deployed HTTPS origin, e.g. `https://your-site.onrender.com`)
- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`

On first server startup, `server/db.js` creates the required tables if they do not exist: `messages`, `chat_reports`, `announcements`, and `push_subscriptions`. The PostgreSQL-backed session store creates `user_sessions`. The matching SQL is also included at `supabase/schema.sql` for optional manual execution in the Supabase SQL Editor. Keep a durable database and backups; do not use an ephemeral local filesystem for chat data.

## Supabase PostgreSQL

1. Create a Supabase project and choose a region close to the backend's deployment region.
2. In Supabase, open **Connect** and copy the PostgreSQL connection string. Do not publish it or commit it to Git.
3. Add it to the local `.env` as `DATABASE_URL` for local testing, and to the hosting provider's secret environment variables for production.
4. Use Supabase's session pooler if the hosting environment cannot connect to the direct IPv6-only database endpoint. Follow the connection-string / pooler guidance in the Supabase dashboard for the selected region.
5. Set `DATABASE_SSL=true` in production if required by your Supabase connection configuration.

The application creates its tables automatically on startup using the database credentials. Do not paste database passwords, session secrets, admin password hashes or VAPID private keys into chat messages or source files.

## Free subdomain deployment

The repository includes `render.yaml` for a single-origin Render Web Service and a free `*.onrender.com` subdomain (subject to availability and current plan limits). Enter all values marked as secrets in Render's environment settings. Render free web services can sleep after inactivity; this may delay first load and does not provide dependable always-on calling. Use an external durable PostgreSQL provider such as Supabase rather than an expiring/ephemeral application filesystem or a short-lived free database.

The service needs outbound network access to reach Supabase and the browser push services. WebSockets are used for live chat; HTTPS is required for the admin push service worker.

## Admin panel and limitations

- Visit `/admin` and sign in with `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH`.
- The shared chat password is not an administrator credential.
- Admin reports are generated by chat members using the flag control beside messages.
- Online member names are temporary display names. The current shared-password design does not create individually verified user accounts, so the admin panel cannot reliably identify or permanently block a particular person. Anyone who knows the common password can choose another display name.
- The current admin panel includes live presence, chat moderation, announcements and push-device registration. It does not yet provide a full blog CMS or per-person account management.
- Admin routes and pages are noindex, but `robots.txt` is not an access-control mechanism. Server-side admin session checks protect the admin APIs.

## Security notes

- The administrator uses a separate bcrypt password hash and a separate session flag.
- Login attempts are rate limited; sessions are PostgreSQL-backed, HTTP-only and Secure in production.
- The VAPID private key and database URL remain server-only. Never expose them in `VITE_` variables or client source.
- Push subscription endpoints are saved only after administrator authentication.
- A common password can be shared and does not provide verified identities or end-to-end encryption. Do not use the chat for highly sensitive conversations.

## SEO and Google indexing

1. Replace `YOUR-SITE.onrender.com` placeholders in `index.html`, `public/robots.txt`, `public/sitemap.xml` and article canonical URLs with the deployed HTTPS origin.
2. Keep public articles crawlable. `/chat` and `/admin` set `noindex,nofollow`; `/api/` is disallowed in `robots.txt` and protected server-side.
3. Verify the public site in Google Search Console and submit `/sitemap.xml`. Submission does not guarantee indexing or ranking.

## Project layout

- `src/App.jsx`, `src/style.css`: public blog, login gate, private chat, admin panel and LiveKit call UI
- `server/index.js`: Express API, admin/chat sessions, Socket.IO, moderation and Web Push
- `server/db.js`: PostgreSQL pool and schema creation
- `public/sw.js`: background push notifications and notification click handling
- `supabase/schema.sql`: matching PostgreSQL schema for Supabase SQL Editor
- `public/`: SEO files and journal article pages
