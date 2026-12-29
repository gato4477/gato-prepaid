// 사이트맵: 글을 올리면 자동으로 목록에 들어가요 (blog/posts.json 기준)
import { MOVED } from './_moved.js';
const SITE = 'https://xn--h49a23sumlf7l.kr';

export async function onRequestGet({ request, env }) {
  const res = await env.ASSETS.fetch(new URL('/blog/posts.json', request.url));
  // 글 목록을 못 읽으면 빈 사이트맵 대신 오류를 알려서 검색 엔진이 나중에 다시 오게 해요
  if (!res.ok) return new Response('posts unavailable', { status: 503 });
  const posts = (await res.json()).filter(p => p.published && !Object.hasOwn(MOVED, p.slug) && (!p.published_at || new Date(p.published_at) <= new Date()));
  const day = v => v ? new Date(v).toISOString().slice(0, 10) : '';
  const item = (path, mod) => `  <url><loc>${SITE}${path}</loc>${mod ? `<lastmod>${day(mod)}</lastmod>` : ''}</url>`;
  const list = [item('/'), item('/blog/'), item('/faq/'),
    ...posts.map(p => item('/blog/' + encodeURIComponent(p.slug), p.updated_at || p.published_at))];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${list.join('\n')}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}
export const onRequestHead = onRequestGet;
