// 블로그는 가토통신으로 옮겼어요. 옛 글은 새 글로, 나머지 블로그 주소는 가토통신 블로그 목록으로 넘겨요.
import { BLOG, MOVED } from '../_moved.js';

export function onRequest({ request, params }) {
  const parts = params.path || [];
  let slug = parts[0] || '';
  try { slug = decodeURIComponent(slug); } catch {}
  // 예전 주소: /blog/post?slug=…
  if (slug === 'post' || slug === 'post.html') slug = new URL(request.url).searchParams.get('slug') || '';
  // 사진이나 스타일 같은 옛 파일은 글 목록으로 넘기지 않아요
  if (parts.length > 1 || (/\.[a-z0-9]+$/i.test(slug) && !/\.html$/i.test(slug))) return new Response('Not found', { status: 404 });
  return Response.redirect(Object.hasOwn(MOVED, slug) ? BLOG + '/' + encodeURIComponent(MOVED[slug]) : BLOG, 301);
}
