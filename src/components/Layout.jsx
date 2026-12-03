import React, { useState } from 'react';
import { LockKeyhole, Menu, Moon, Sparkles, Sun, X } from 'lucide-react';

export function NavLink({ to, navigate, className = '', children, onClick }) {
  return (
    <a
      href={to}
      className={className}
      onClick={e => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onClick?.();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

export function SiteHeader({ currentPath, navigate, theme, toggleTheme, siteName = 'NAGEENA' }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const close = () => setMenuOpen(false);
  return (
    <header className="site-header">
      <div className="container header-inner">
        <NavLink to="/" navigate={navigate} className="brand-logo" onClick={close}>
          <span className="brand-mark"><Sparkles size={16} /></span>
          <span>{siteName}</span>
        </NavLink>

        <nav className="nav-links" aria-label="Main navigation">
          <NavLink to="/" navigate={navigate} className={currentPath === '/' ? 'active' : ''}>Home</NavLink>
          <NavLink to="/blog" navigate={navigate} className={currentPath.startsWith('/blog') ? 'active' : ''}>Journal</NavLink>
          <NavLink to="/about" navigate={navigate} className={currentPath === '/about' ? 'active' : ''}>About</NavLink>
          <NavLink to="/chat" navigate={navigate} className={currentPath.startsWith('/chat') ? 'active' : ''}>Private Chat</NavLink>
        </nav>

        <div className="header-actions">
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label="Toggle light or dark theme" title="Toggle theme">
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <NavLink to="/chat" navigate={navigate} className="btn btn-primary btn-sm desktop-cta">
            <LockKeyhole size={14} /> Enter Chat
          </NavLink>
          <button type="button" className="icon-btn mobile-toggle" onClick={() => setMenuOpen(o => !o)} aria-label="Open menu">
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>
      <div className={`mobile-drawer ${menuOpen ? 'open' : ''}`}>
        <NavLink to="/" navigate={navigate} onClick={close}>Home</NavLink>
        <NavLink to="/blog" navigate={navigate} onClick={close}>Journal</NavLink>
        <NavLink to="/about" navigate={navigate} onClick={close}>About</NavLink>
        <NavLink to="/chat" navigate={navigate} onClick={close}>Private Chat</NavLink>
        <NavLink to="/admin" navigate={navigate} onClick={close}>Admin</NavLink>
      </div>
    </header>
  );
}

export function SiteFooter({ navigate, siteName = 'NAGEENA', tagline = 'Your private space. Your conversations. Your stories.' }) {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <div className="brand-logo" style={{ color: '#FFFFFF' }}>
              <span className="brand-mark"><Sparkles size={16} /></span>
              <span>{siteName}</span>
            </div>
            <p style={{ color: '#B6BACB', fontSize: 14, lineHeight: 1.7, maxWidth: 340, marginTop: 14 }}>{tagline}</p>
          </div>
          <div className="footer-col">
            <h4>Explore</h4>
            <NavLink to="/" navigate={navigate}>Home</NavLink>
            <NavLink to="/blog" navigate={navigate}>Journal Stories</NavLink>
            <NavLink to="/about" navigate={navigate}>About NAGEENA</NavLink>
          </div>
          <div className="footer-col">
            <h4>Community</h4>
            <NavLink to="/chat" navigate={navigate}>Private Chat Room</NavLink>
            <NavLink to="/admin" navigate={navigate}>Admin Studio</NavLink>
            <a href="/sitemap.xml" target="_blank" rel="noreferrer">XML Sitemap</a>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© 2026 {siteName}. Crafted for quiet stories & private conversations.</span>
          <span>Light & Dark editorial space</span>
        </div>
      </div>
    </footer>
  );
}
