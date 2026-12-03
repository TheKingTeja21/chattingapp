import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpen, CalendarDays, Compass, LockKeyhole, Search, ShieldCheck, Sparkles, Video } from 'lucide-react';
import { DEFAULT_POSTS, FALLBACK_IMAGE, Meta, formatPostDate } from '../utils/seo';
import { NavLink } from '../components/Layout';

function renderRichParagraphs(content) {
  const blocks = String(content || '').split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  return blocks.map((block, idx) => {
    if (block.startsWith('## ')) return <h2 key={idx}>{block.slice(3)}</h2>;
    if (block.startsWith('### ')) return <h3 key={idx}>{block.slice(4)}</h3>;
    if (block.startsWith('> ')) return <blockquote key={idx}>{block.slice(2)}</blockquote>;
    if (block.startsWith('- ')) {
      const items = block.split('\n').map(l => l.replace(/^- /, '').trim()).filter(Boolean);
      return <ul key={idx}>{items.map((item, j) => <li key={j}>{item}</li>)}</ul>;
    }
    return <p key={idx}>{block}</p>;
  });
}

export function HomePage({ navigate, siteInfo }) {
  const [posts, setPosts] = useState(DEFAULT_POSTS);
  useEffect(() => {
    fetch('/api/posts?limit=7').then(r => r.json()).then(d => {
      if (Array.isArray(d?.posts) && d.posts.length) setPosts(d.posts);
    }).catch(() => {});
  }, []);

  const featured = posts[0] || DEFAULT_POSTS[0];
  const latest = posts.slice(1, 7);
  const categories = siteInfo?.categories?.length ? siteInfo.categories : [
    { name: 'SLOW LIVING', description: 'Unrushed mornings, quiet rituals, and intentional living.' },
    { name: 'PERSONAL GROWTH', description: 'Gentle habits, reflection, and steady personal change.' },
    { name: 'LIFE NOTES', description: 'Everyday observations, memory keeping, and gratitude.' },
    { name: 'MINDFUL DAYS', description: 'Digital balance, calm focus, and restorative spaces.' }
  ];

  return (
    <>
      <Meta
        title={siteInfo?.seoTitle || 'NAGEENA — Your private space. Your conversations. Your stories.'}
        description={siteInfo?.seoDescription || 'A personal lifestyle journal and password-protected global chat community.'}
        canonicalPath="/"
      />
      <section className="hero">
        <div className="container hero-grid">
          <div>
            <div className="eyebrow"><span className="eyebrow-dot" /> EDITORIAL JOURNAL & PRIVATE SANCTUARY</div>
            <h1>Your private space.<br />Your <em>conversations.</em><br />Your stories.</h1>
            <p className="hero-sub">
              {siteInfo?.tagline || 'Your private space. Your conversations. Your stories.'} Read thoughtful notes on everyday living, or step inside our shared-password room for quiet real-time conversations and calls.
            </p>
            <div className="hero-cta">
              <NavLink to="/blog" navigate={navigate} className="btn btn-primary">
                Explore the Journal <ArrowRight size={16} />
              </NavLink>
              <NavLink to="/chat" navigate={navigate} className="btn btn-outline">
                <LockKeyhole size={15} /> Private Chat Room
              </NavLink>
            </div>
          </div>
          <div className="hero-media">
            <img src={featured.image_url || FALLBACK_IMAGE} alt={featured.title} loading="eager" />
            <div className="hero-float">
              <small>FEATURED STORY · {featured.category}</small>
              <b>{featured.title}</b>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head">
            <div>
              <div className="eyebrow"><BookOpen size={13} /> FEATURED & LATEST</div>
              <h2>From the Journal</h2>
            </div>
            <NavLink to="/blog" navigate={navigate} className="btn btn-outline btn-sm">
              View all stories <ArrowRight size={14} />
            </NavLink>
          </div>

          <article className="card featured-card">
            <NavLink to={`/blog/${featured.slug}`} navigate={navigate} className="featured-img">
              <img src={featured.image_url || FALLBACK_IMAGE} alt={featured.title} loading="lazy" />
            </NavLink>
            <div className="featured-body">
              <div><span className="badge">{featured.category}</span></div>
              <h3><NavLink to={`/blog/${featured.slug}`} navigate={navigate}>{featured.title}</NavLink></h3>
              <p>{featured.excerpt}</p>
              <div className="meta-row">
                <span><CalendarDays size={13} style={{ verticalAlign: 'middle' }} /> {formatPostDate(featured.created_at)}</span>
                <span>·</span>
                <span>{featured.read_time}</span>
              </div>
              <div>
                <NavLink to={`/blog/${featured.slug}`} navigate={navigate} className="btn btn-primary btn-sm">
                  Read Story <ArrowRight size={14} />
                </NavLink>
              </div>
            </div>
          </article>

          <div className="stories-grid">
            {latest.map(post => (
              <article className="card story-card" key={post.slug}>
                <NavLink to={`/blog/${post.slug}`} navigate={navigate} className="story-img">
                  <img src={post.image_url || FALLBACK_IMAGE} alt={post.title} loading="lazy" />
                </NavLink>
                <div className="story-body">
                  <div className="meta-row">
                    <span className="badge">{post.category}</span>
                    <span>{post.read_time}</span>
                  </div>
                  <h3><NavLink to={`/blog/${post.slug}`} navigate={navigate}>{post.title}</NavLink></h3>
                  <p>{post.excerpt}</p>
                  <NavLink to={`/blog/${post.slug}`} navigate={navigate} className="story-link">
                    Read article <ArrowRight size={14} />
                  </NavLink>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head">
            <div>
              <div className="eyebrow"><Compass size={13} /> LIFESTYLE CATEGORIES</div>
              <h2>Curated Chapters</h2>
            </div>
          </div>
          <div className="categories-grid">
            {categories.slice(0, 4).map(cat => (
              <NavLink to={`/blog?category=${encodeURIComponent(cat.name)}`} navigate={navigate} className="cat-card" key={cat.name}>
                <span className="badge">{cat.name}</span>
                <h3>{cat.name.toLowerCase().replace(/\b\w/g, c => c.toUpperCase())}</h3>
                <p>{cat.description || 'Quiet reflections and stories gathered in this chapter.'}</p>
              </NavLink>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="chat-promo">
            <div>
              <div className="eyebrow" style={{ color: '#E8B4B8' }}><LockKeyhole size={13} /> INVITE-ONLY COMMUNITY</div>
              <h2>A quiet room behind one shared password.</h2>
              <p>Step away from noisy feeds. Connect in real time with text, photos, voice, and video calls protected by server-side bcrypt sessions and automatic tab-switch locking.</p>
              <NavLink to="/chat" navigate={navigate} className="btn btn-accent">
                Open Private Chat <ArrowRight size={16} />
              </NavLink>
            </div>
            <div className="promo-highlights">
              <div className="promo-pill"><ShieldCheck size={18} color="#E8B4B8" /> Hashed shared password & HTTP-only sessions</div>
              <div className="promo-pill"><Video size={18} color="#E8B4B8" /> Live voice & video calling with incoming call alerts</div>
              <div className="promo-pill"><Sparkles size={18} color="#E8B4B8" /> Auto-locks when you switch browser tabs</div>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="about-band">
            <div>
              <div className="eyebrow">ABOUT NAGEENA</div>
              <h2>Written slowly. Shared privately.</h2>
            </div>
            <div>
              <p>{siteInfo?.aboutText || 'NAGEENA is a calm editorial journal and private chat sanctuary created for thoughtful stories and close conversations.'}</p>
              <NavLink to="/about" navigate={navigate} className="btn btn-outline btn-sm" style={{ marginTop: 10 }}>
                Read our story <ArrowRight size={14} />
              </NavLink>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export function BlogListPage({ navigate, siteInfo }) {
  const params = new URLSearchParams(window.location.search);
  const [query, setQuery] = useState(params.get('q') || '');
  const [category, setCategory] = useState((params.get('category') || 'ALL').toUpperCase());
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ posts: DEFAULT_POSTS, total: DEFAULT_POSTS.length });
  const [loading, setLoading] = useState(true);
  const limit = 6;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (query.trim()) qs.set('q', query.trim());
    if (category && category !== 'ALL') qs.set('category', category);
    fetch(`/api/posts?${qs}`).then(r => r.json()).then(res => {
      if (alive && Array.isArray(res?.posts)) setData({ posts: res.posts, total: res.total || res.posts.length });
    }).catch(() => {}).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [query, category, page]);

  const categories = useMemo(() => {
    const names = (siteInfo?.categories || []).map(c => c.name);
    return ['ALL', ...(names.length ? names : ['SLOW LIVING', 'PERSONAL GROWTH', 'LIFE NOTES', 'MINDFUL DAYS'])];
  }, [siteInfo]);

  const totalPages = Math.max(1, Math.ceil(data.total / limit));

  return (
    <div className="container section">
      <Meta
        title={`Journal — ${siteInfo?.siteName || 'NAGEENA'}`}
        description="Browse all NAGEENA lifestyle stories, slow living reflections, and mindful notes."
        canonicalPath="/blog"
      />
      <div className="section-head">
        <div>
          <div className="eyebrow">THE NAGEENA JOURNAL</div>
          <h2>Stories & Essays</h2>
        </div>
      </div>

      <div className="blog-toolbar">
        <div className="search-box">
          <Search size={16} color="var(--text-muted)" />
          <input
            value={query}
            onChange={e => { setQuery(e.target.value); setPage(1); }}
            placeholder="Search stories, habits, topics…"
            aria-label="Search blog posts"
          />
        </div>
        <div className="filter-pills">
          {categories.map(c => (
            <button
              type="button"
              key={c}
              className={`pill-btn ${category === c ? 'active' : ''}`}
              onClick={() => { setCategory(c); setPage(1); }}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--text-muted)' }}><span className="spinner" /> Loading stories…</div>
      ) : data.posts.length ? (
        <div className="stories-grid">
          {data.posts.map(post => (
            <article className="card story-card" key={post.slug}>
              <NavLink to={`/blog/${post.slug}`} navigate={navigate} className="story-img">
                <img src={post.image_url || FALLBACK_IMAGE} alt={post.title} loading="lazy" />
              </NavLink>
              <div className="story-body">
                <div className="meta-row">
                  <span className="badge">{post.category}</span>
                  <span>{post.read_time}</span>
                </div>
                <h3><NavLink to={`/blog/${post.slug}`} navigate={navigate}>{post.title}</NavLink></h3>
                <p>{post.excerpt}</p>
                <NavLink to={`/blog/${post.slug}`} navigate={navigate} className="story-link">
                  Read article <ArrowRight size={14} />
                </NavLink>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="card" style={{ padding: 40, textAlign: 'center' }}>No journal articles matched your search.</div>
      )}

      {totalPages > 1 && (
        <div className="pagination">
          <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Page {page} of {totalPages}</span>
          <button type="button" className="btn btn-outline btn-sm" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}

export function ArticlePage({ slug, navigate }) {
  const fallback = DEFAULT_POSTS.find(p => p.slug === slug) || null;
  const [post, setPost] = useState(fallback);
  const [loading, setLoading] = useState(!fallback);

  useEffect(() => {
    let alive = true;
    setLoading(!fallback);
    fetch(`/api/posts/${encodeURIComponent(slug)}`).then(r => r.ok ? r.json() : null).then(d => {
      if (alive && d) setPost(d);
      else if (alive && !fallback) setPost(null);
    }).catch(() => {}).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [slug]);

  if (loading) return <div className="article-shell"><span className="spinner" /> Opening story…</div>;
  if (!post) {
    return (
      <div className="article-shell" style={{ textAlign: 'center' }}>
        <Meta title="Entry not found — NAGEENA" description="This journal article could not be found." noindex />
        <h1 style={{ fontFamily: 'var(--font-serif)' }}>That story wandered off.</h1>
        <NavLink to="/blog" navigate={navigate} className="btn btn-primary">Back to Journal</NavLink>
      </div>
    );
  }

  return (
    <article className="article-shell">
      <Meta
        title={post.seo_title || `${post.title} — NAGEENA`}
        description={post.meta_description || post.excerpt}
        keywords={post.keywords || ''}
        canonicalPath={`/blog/${post.slug}`}
      />
      <NavLink to="/blog" navigate={navigate} className="story-link" style={{ marginBottom: 20 }}>← Back to Journal</NavLink>
      <div className="meta-row" style={{ marginTop: 12 }}>
        <span className="badge">{post.category}</span>
        <span>{formatPostDate(post.created_at)}</span>
        <span>·</span>
        <span>{post.read_time}</span>
      </div>
      <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 'clamp(34px, 5vw, 54px)', lineHeight: 1.12, margin: '14px 0 16px' }}>{post.title}</h1>
      <p style={{ fontSize: 18, color: 'var(--text-muted)', lineHeight: 1.65 }}>{post.excerpt}</p>
      <img className="article-hero-cover" src={post.image_url || FALLBACK_IMAGE} alt={post.title} />
      <div className="article-prose">{renderRichParagraphs(post.content)}</div>

      {Array.isArray(post.related) && post.related.length > 0 && (
        <section style={{ marginTop: 64, paddingTop: 36, borderTop: '1px solid var(--border)' }}>
          <div className="eyebrow">KEEP READING</div>
          <h2 style={{ fontFamily: 'var(--font-serif)', margin: '8px 0 22px' }}>Related Stories</h2>
          <div className="stories-grid">
            {post.related.map(rel => (
              <article className="card story-card" key={rel.slug}>
                <NavLink to={`/blog/${rel.slug}`} navigate={navigate} className="story-img">
                  <img src={rel.image_url || FALLBACK_IMAGE} alt={rel.title} loading="lazy" />
                </NavLink>
                <div className="story-body">
                  <span className="badge">{rel.category}</span>
                  <h3 style={{ fontSize: 18 }}><NavLink to={`/blog/${rel.slug}`} navigate={navigate}>{rel.title}</NavLink></h3>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}

export function AboutPage({ navigate, siteInfo }) {
  return (
    <div className="container section">
      <Meta
        title={`About — ${siteInfo?.siteName || 'NAGEENA'}`}
        description={siteInfo?.aboutText || 'About NAGEENA — your private space, conversations, and stories.'}
        canonicalPath="/about"
      />
      <div className="about-band">
        <div>
          <div className="eyebrow">ABOUT {siteInfo?.siteName || 'NAGEENA'}</div>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 'clamp(34px, 4.5vw, 52px)', margin: '12px 0 18px' }}>
            A quiet home for stories & real conversations.
          </h1>
          <p>{siteInfo?.aboutText || 'NAGEENA is a calm editorial journal and private chat sanctuary created for thoughtful stories and close conversations.'}</p>
          <div className="hero-cta" style={{ marginTop: 24 }}>
            <NavLink to="/blog" navigate={navigate} className="btn btn-primary">Read the Journal</NavLink>
            <NavLink to="/chat" navigate={navigate} className="btn btn-outline">Enter Private Chat</NavLink>
          </div>
        </div>
        <div className="hero-media">
          <img src={FALLBACK_IMAGE} alt="Warm coffee on a quiet table" />
        </div>
      </div>
    </div>
  );
}
