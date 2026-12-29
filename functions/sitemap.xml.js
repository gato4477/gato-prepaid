// 사이트맵. 블로그는 가토통신에 있어서 여기에는 넣지 않아요.
const SITE = 'https://xn--h49a23sumlf7l.kr';

export function onRequestGet() {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['/', '/faq/'].map(p => `  <url><loc>${SITE}${p}</loc></url>`).join('\n')}\n</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}
export const onRequestHead = onRequestGet;
