// 블로그 글 페이지: /blog/<글주소>
// 검색 로봇이 바로 읽을 수 있게 제목·본문을 처음부터 담아서 보내요. 글 데이터는 blog/posts/<글주소>.json
import { MOVED } from '../_moved.js';
const SITE = 'https://xn--h49a23sumlf7l.kr';
const SLUG = /^[a-z0-9가-힣-]{1,80}$/;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 예전 화면(iframe)처럼 본문 안의 스크립트는 실행되지 않게 지워요
const safe = h => String(h || '')
  .replace(/<script\b[\s\S]*?(<\/script\s*>|$)/gi, '')
  .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2');

async function notFound(env, url) {
  const res = await env.ASSETS.fetch(new URL('/404', url));
  return new Response(res.body, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

export async function onRequestGet({ request, env, params, next }) {
  const url = new URL(request.url);
  let slug; try { slug = decodeURIComponent(params.slug); } catch { return next(); }

  // 예전 주소(/blog/post?slug=…)는 새 주소로 넘겨요
  if (slug === 'post' || slug === 'post.html') {
    const old = url.searchParams.get('slug');
    if (!old || !SLUG.test(old)) return next();
    url.searchParams.delete('slug');
    return Response.redirect(url.origin + '/blog/' + encodeURIComponent(old) + url.search, 301);
  }
  // 목록, 스타일, 스크립트 같은 다른 파일은 그대로
  if (slug === 'index' || !SLUG.test(slug)) return next();

  // 가토통신으로 옮긴 글은 새 주소로 넘겨요
  if (Object.hasOwn(MOVED, slug)) return Response.redirect(MOVED[slug], 301);

  const res = await env.ASSETS.fetch(new URL('/blog/posts/' + encodeURIComponent(slug) + '.json', url));
  let p = null; if (res.ok) { try { p = await res.json(); } catch {} }
  // 비공개 글과 예약 시각 전인 글은 보이지 않아요
  if (!p || !p.published || (p.published_at && new Date(p.published_at) > new Date())) return notFound(env, url);

  const link = SITE + '/blog/' + encodeURIComponent(slug);
  const text = String(p.body_html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const desc = p.summary || text.slice(0, 150);
  const image = p.cover_path ? SITE + encodeURI(p.cover_path) : SITE + '/gato-share.png';
  const date = p.published_at ? new Date(p.published_at).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }) : '';
  const data = JSON.stringify({ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: desc, image, datePublished: p.published_at, dateModified: p.updated_at || p.published_at, mainEntityOfPage: link, author: { '@type': 'Organization', name: '가토선불폰' }, publisher: { '@type': 'Organization', name: '가토선불폰' } }).replace(/</g, '\\u003c');

  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.title)} | 가토선불폰</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${link}">
<meta property="og:type" content="article"><meta property="og:site_name" content="가토선불폰">
<meta property="og:title" content="${esc(p.title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${link}"><meta property="og:image" content="${esc(image)}">
<link rel="icon" type="image/webp" sizes="32x32" href="/favicon-32.webp">
<link rel="stylesheet" href="/blog/style.css">
<style>.article{font-family:Arial,sans-serif;color:#20364a;line-height:1.85;padding:12px;overflow-wrap:anywhere;display:flow-root}.article a{color:revert;text-decoration:revert}.article h1{font-size:2em;line-height:inherit}.article img{max-width:100%;height:auto}.article table{border-collapse:collapse;max-width:100%;display:block;overflow-x:auto}.article td,.article th{border:1px solid #dce7ee;padding:9px}</style>
<script type="application/ld+json">${data}</script>
</head><body><header><a href="/blog/">← 블로그 목록</a><h1 id="title">${esc(p.title)}</h1><p id="meta">${date}</p></header>
<main><div class="article">${safe(p.body_html)}</div></main>
<script src="/assets/track.js?v=4" defer></script>
</body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=60' } });
}
export const onRequestHead = onRequestGet;
