import { useEffect } from 'react';

export const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1200&q=85';

export const DEFAULT_POSTS = [
  {
    slug: 'why-private-conversations-feel-different',
    category: 'MINDFUL DAYS',
    created_at: '2026-12-03T09:00:00Z',
    read_time: '4 min read',
    title: 'Why a private conversation feels different from a social feed',
    excerpt: 'Why small, password-protected spaces create calmer, more honest conversations than noisy public timelines—and how intentional digital rooms restore focus.',
    image_url: 'https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=1200&q=85',
    seo_title: 'Why Private Conversations Feel Different From Social Feeds — NAGEENA',
    meta_description: 'Discover why small, password-protected spaces create calmer, deeper conversations than noisy public feeds—and how intentional digital rooms restore focus.',
    keywords: 'private chat community, mindful digital spaces, intentional conversations, slow living online, NAGEENA',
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
    ].join('\n\n')
  },
  {
    slug: 'slow-mornings',
    category: 'SLOW LIVING',
    created_at: '2026-12-01T08:00:00Z',
    read_time: '4 min read',
    title: 'The quiet beauty of a slower morning',
    excerpt: 'A gentle reminder that the first hour of the day does not need to be rushed to be meaningful.',
    image_url: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1200&q=85',
    seo_title: 'The quiet beauty of a slower morning — NAGEENA',
    meta_description: 'A gentle reminder that the first hour of the day does not need to be rushed to be meaningful.',
    keywords: 'slow living, slow mornings, mindful routine',
    content: [
      'There is something special about a morning that begins without a race against the clock. A little light through the window, a glass of water, and a few quiet minutes can change the feeling of an entire day.',
      'A slower morning is not about following a perfect routine. It is about choosing one or two small things that help you arrive in the day with a clearer mind. Leave your phone aside for a moment. Make your tea or coffee without multitasking. Step outside if you can.',
      'Some mornings will still be busy. That is normal. The point is not to make every day peaceful; it is to create a little space where you can hear your own thoughts before the noise begins.',
      'Start small tomorrow. Give yourself ten unhurried minutes. Let that be enough.'
    ].join('\n\n')
  },
  {
    slug: 'small-habits',
    category: 'PERSONAL GROWTH',
    created_at: '2026-11-24T08:00:00Z',
    read_time: '5 min read',
    title: 'Small habits, steady changes',
    excerpt: 'Why tiny, repeatable actions often matter more than dramatic fresh starts.',
    image_url: 'https://images.unsplash.com/photo-1455390582262-044c2220d912?auto=format&fit=crop&w=1000&q=80',
    seo_title: 'Small habits, steady changes — NAGEENA',
    meta_description: 'Why tiny, repeatable actions often matter more than dramatic fresh starts.',
    keywords: 'small habits, personal growth, consistency',
    content: [
      'Big changes are exciting, but they can also be difficult to maintain. Small habits are less dramatic and often more dependable. Reading two pages, taking a short walk, or writing down one thought can become a steady part of ordinary life.',
      'Make the action easy to begin. Put the book where you can see it. Keep your walking shoes near the door. Attach the new habit to something you already do. Consistency grows when the starting point is simple.',
      'Progress is rarely a straight line. Missing a day does not erase the days you showed up. Return to the habit without turning it into a judgement about yourself.'
    ].join('\n\n')
  },
  {
    slug: 'little-things',
    category: 'LIFE NOTES',
    created_at: '2026-11-16T08:00:00Z',
    read_time: '3 min read',
    title: 'Learning to notice the little things',
    excerpt: 'Finding meaning in ordinary moments, familiar places, and conversations that stay with us.',
    image_url: 'https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?auto=format&fit=crop&w=1000&q=80',
    seo_title: 'Learning to notice the little things — NAGEENA',
    meta_description: 'Finding meaning in ordinary moments, familiar places, and conversations that stay with us.',
    keywords: 'life notes, mindfulness, gratitude',
    content: [
      'It is easy to wait for a big event before deciding that life feels meaningful. Yet much of what stays with us is smaller: a familiar voice, a shared meal, a quiet street after rain, or a kind gesture that arrived at the right time.',
      'Noticing takes practice. Slow down enough to pay attention to what is already around you. You do not need to photograph every moment or turn it into a lesson. Sometimes noticing is enough.',
      'A journal can help you keep these moments. Write one sentence at the end of the day about something you appreciated. Over time, those small notes become a record of a life that was happening all along.'
    ].join('\n\n')
  },
  {
    slug: 'digital-balance',
    category: 'MINDFUL DAYS',
    created_at: '2026-11-08T08:00:00Z',
    read_time: '6 min read',
    title: 'Making a little more room away from screens',
    excerpt: 'A practical, kind approach to creating healthier digital boundaries without disappearing.',
    image_url: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1000&q=80',
    seo_title: 'Making a little more room away from screens — NAGEENA',
    meta_description: 'A practical, kind approach to creating healthier digital boundaries without disappearing.',
    keywords: 'digital balance, mindful days, digital wellness',
    content: [
      'Our devices help us work, learn, and stay close to people. The challenge is not that screens are always bad; it is that they can quietly fill every pause. A healthier balance starts with noticing when you reach for a screen without deciding to.',
      'Try choosing a few screen-free moments: the first ten minutes after waking, meals, or the last part of the evening. Turn off notifications that do not need your attention immediately. Keep your phone out of reach when you want to focus.',
      'The goal is not perfect discipline. It is making sure your technology supports the life you want to live, rather than setting the pace for every part of it.'
    ].join('\n\n')
  }
];

export function formatPostDate(iso) {
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'long', day: '2-digit', year: 'numeric' });
  } catch { return ''; }
}

export function slugifyTitle(value) {
  return String(value || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100);
}

export function createClientId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(file);
  });
}

function setMetaTag(selector, attr, content) {
  let el = document.querySelector(selector);
  if (!el && content) {
    el = document.createElement('meta');
    const nameMatch = selector.match(/name="([^"]+)"/);
    const propMatch = selector.match(/property="([^"]+)"/);
    if (nameMatch) el.setAttribute('name', nameMatch[1]);
    else if (propMatch) el.setAttribute('property', propMatch[1]);
    document.head.appendChild(el);
  }
  if (el && content !== undefined) el.setAttribute(attr, content);
}

export function Meta({ title, description, keywords = '', canonicalPath, noindex = false }) {
  useEffect(() => {
    document.title = title;
    setMetaTag('meta[name="description"]', 'content', description);
    if (keywords) setMetaTag('meta[name="keywords"]', 'content', keywords);
    setMetaTag('meta[property="og:title"]', 'content', title);
    setMetaTag('meta[property="og:description"]', 'content', description);
    const robots = document.querySelector('meta[name="robots"]');
    if (robots) robots.content = noindex ? 'noindex,nofollow' : 'index,follow,max-image-preview:large';
    const canonicalUrl = `${window.location.origin}${canonicalPath || window.location.pathname}`;
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical && !noindex) canonical.setAttribute('href', canonicalUrl);
    setMetaTag('meta[property="og:url"]', 'content', canonicalUrl);
    return () => {
      if (robots) robots.content = 'index,follow,max-image-preview:large';
    };
  }, [title, description, keywords, canonicalPath, noindex]);
  return null;
}
