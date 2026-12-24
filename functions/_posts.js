// 글 링크를 처음부터 HTML에 담아 보내요. 검색 로봇이 스크립트 없이도 글을 따라갈 수 있게 해요.
// 화면의 스크립트가 같은 모양으로 다시 그려요. 실패하면 원래 화면을 그대로 보여줘요.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = v => v ? new Date(v).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }) : '';
const href = p => '/blog/' + encodeURIComponent(p.slug);

export const homeCard = p => `<a class="blog-card" href="${href(p)}"><div class="blog-cover">${p.cover_path ? `<img src="${encodeURI(p.cover_path)}" alt="" loading="lazy">` : ''}</div><div class="blog-card-title">${esc(p.title)}</div><small>${day(p.published_at)}</small></a>`;
export const listCard = p => `<a class="post-card" href="${href(p)}">${p.cover_path ? `<img src="${encodeURI(p.cover_path)}" alt="">` : ''}<div><h2>${esc(p.title)}</h2><p>${esc(p.summary)}</p><small>${day(p.published_at)}</small></div></a>`;

export async function withPosts({ request, env }, fill) {
  const original = () => env.ASSETS.fetch(request);
  try {
    const url = new URL(request.url);
    const page = await env.ASSETS.fetch(new URL(url.pathname, url));
    const list = await env.ASSETS.fetch(new URL('/blog/posts.json', url));
    if (page.status !== 200 || !list.ok) return original();
    const posts = (await list.json()).filter(p => p.published && (!p.published_at || new Date(p.published_at) <= new Date()));
    if (!posts.length) return original();
    const headers = new Headers(page.headers);
    headers.delete('etag'); headers.delete('content-length');
    headers.set('Cache-Control', 'public, max-age=60');
    return new Response(fill(await page.text(), posts), { status: 200, headers });
  } catch {
    return original();
  }
}
