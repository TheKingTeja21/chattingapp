import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SiteFooter, SiteHeader } from './components/Layout';
import { AboutPage, ArticlePage, BlogListPage, HomePage } from './pages/PublicPages';
import { ChatEntryPage, ChatLoginPage, ChatRoomPage } from './pages/ChatPages';
import { AdminLoginPage, AdminRouter } from './pages/AdminPages';

export default function App() {
  const [path, setPath] = useState(() => window.location.pathname || '/');
  const [theme, setTheme] = useState(() => localStorage.getItem('nageena_theme') || 'light');
  const [siteInfo, setSiteInfo] = useState(null);
  const [lockNotice, setLockNotice] = useState('');
  const logoutPromiseRef = useRef(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('nageena_theme', theme);
  }, [theme]);

  useEffect(() => {
    fetch('/api/site').then(r => r.json()).then(d => {
      if (d?.siteName) setSiteInfo(d);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to, { replace = false } = {}) => {
    const clean = to.split('#')[0];
    if (replace) window.history.replaceState({}, '', to);
    else window.history.pushState({}, '', to);
    setPath(clean.split('?')[0] || '/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleTabLock = useCallback((promise, notice) => {
    logoutPromiseRef.current = promise;
    setLockNotice(notice);
  }, []);

  const toggleTheme = () => setTheme(t => (t === 'dark' ? 'light' : 'dark'));
  const cleanPath = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;

  let content = null;
  const blogMatch = cleanPath.match(/^\/(?:blog|journal)\/([^/]+)$/);

  if (cleanPath === '/') content = <HomePage navigate={navigate} siteInfo={siteInfo} />;
  else if (cleanPath === '/blog') content = <BlogListPage navigate={navigate} siteInfo={siteInfo} />;
  else if (blogMatch) content = <ArticlePage slug={blogMatch[1]} navigate={navigate} />;
  else if (cleanPath === '/about') content = <AboutPage navigate={navigate} siteInfo={siteInfo} />;
  else if (cleanPath === '/chat') content = <ChatEntryPage navigate={navigate} />;
  else if (cleanPath === '/chat/login') content = <ChatLoginPage navigate={navigate} notice={lockNotice} onBeforeLogin={() => logoutPromiseRef.current} />;
  else if (cleanPath === '/chat/room') content = <ChatRoomPage navigate={navigate} onTabLock={handleTabLock} />;
  else if (cleanPath === '/admin/login') content = <AdminLoginPage navigate={navigate} />;
  else if (cleanPath === '/admin' || cleanPath === '/admin/posts' || cleanPath === '/admin/chat' || cleanPath === '/admin/settings') {
    content = <AdminRouter currentPath={cleanPath} navigate={navigate} />;
  } else {
    content = <HomePage navigate={navigate} siteInfo={siteInfo} />;
  }

  const hideFooter = cleanPath.startsWith('/chat/room') || cleanPath.startsWith('/admin');

  return (
    <>
      <SiteHeader
        currentPath={cleanPath}
        navigate={navigate}
        theme={theme}
        toggleTheme={toggleTheme}
        siteName={siteInfo?.siteName || 'NAGEENA'}
      />
      {content}
      {!hideFooter && (
        <SiteFooter
          navigate={navigate}
          siteName={siteInfo?.siteName || 'NAGEENA'}
          tagline={siteInfo?.tagline}
        />
      )}
    </>
  );
}
