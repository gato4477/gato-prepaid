// 블로그 발행 (Cloudflare Pages Functions) — 글 1건을 커밋 1개로 저장해요.
// 환경변수 GITHUB_BLOG_TOKEN, BLOG_ADMIN_PASSWORD 가 필요합니다.
//  1) POST ?step=image   이미지 1장을 GitHub에 올려두고 번호(sha)를 받음 (아직 사이트 변화 없음)
//  2) POST ?step=publish 글·목록·이미지를 한 번에 저장
const OWNER = 'gato4477', REPO = 'gato-prepaid';
const DEFAULT_BRANCH = 'cloudflare'; // 도메인 전환 때 'main' 으로 바꿔요
const MAX_IMAGE_BODY = Math.ceil(4 * 1024 * 1024 / 3) * 4 + 200;
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

const reply = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const valid = v => typeof v === 'string' && v.length > 0;

async function samePassword(a, b) {
  const hash = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  let diff = 0; for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export async function onRequestPost({ request, env }) {
  const token = env.GITHUB_BLOG_TOKEN, pass = env.BLOG_ADMIN_PASSWORD;
  if (!token || !pass) return reply(503, { error: 'Cloudflare 환경 변수 GITHUB_BLOG_TOKEN, BLOG_ADMIN_PASSWORD 설정이 필요합니다.' });
  if (!await samePassword(request.headers.get('x-admin-password') || '', pass)) return reply(401, { error: '관리자 비밀번호가 틀렸습니다.' });

  const branch = env.GITHUB_BRANCH || DEFAULT_BRANCH;
  const gh = (path, init = {}) => fetch(`https://api.github.com/repos/${OWNER}/${REPO}/${path}`, {
    ...init,
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'gato-blog-admin', 'Content-Type': 'application/json', ...init.headers }
  });
  const call = async (path, method = 'GET', body) => {
    const res = await gh(path, { method, body: body ? JSON.stringify(body) : undefined });
    const value = await res.json().catch(() => ({}));
    if (!res.ok) { const e = Error('GitHub ' + res.status + ': ' + (value.message || '오류')); e.status = res.status; throw e; }
    return value;
  };

  const step = new URL(request.url).searchParams.get('step');
  try {
    if (step === 'image') {
      if (Number(request.headers.get('content-length') || 0) > MAX_IMAGE_BODY) return reply(413, { error: '이미지는 장당 4MB 이하만 가능합니다.' });
      const raw = await request.arrayBuffer(); // 내용을 풀지 않고 그대로 전달해요 (무료 한도의 처리 시간 절약)
      if (raw.byteLength > MAX_IMAGE_BODY) return reply(413, { error: '이미지는 장당 4MB 이하만 가능합니다.' });
      const res = await gh('git/blobs', { method: 'POST', body: raw });
      const value = await res.json().catch(() => ({}));
      if (!res.ok) throw Error('GitHub ' + res.status + ': ' + (value.message || '오류'));
      return reply(200, { sha: value.sha });
    }
    if (step === 'delete') {
      let d; try { d = await request.json(); } catch { return reply(400, { error: '입력 형식 오류' }); }
      const slug = d && d.slug;
      if (!valid(slug) || !/^[a-z0-9-]{1,80}$/.test(slug)) return reply(400, { error: '글 주소를 확인하세요.' });
      for (let attempt = 0; ; attempt++) {
        const head = (await call('git/ref/heads/' + branch)).object.sha;
        const baseTree = (await call('git/commits/' + head)).tree.sha;
        const lr = await gh(`contents/blog/posts.json?ref=${head}`, { headers: { Accept: 'application/vnd.github.raw+json' } });
        let list = lr.ok ? JSON.parse(await lr.text()) : [];
        list = list.filter(p => p.slug !== slug);
        const tree = [
          { path: `blog/posts/${slug}.json`, mode: '100644', type: 'blob', sha: null },
          { path: 'blog/posts.json', mode: '100644', type: 'blob', content: JSON.stringify(list, null, 2) }
        ];
        const newTree = await call('git/trees', 'POST', { base_tree: baseTree, tree });
        const commit = await call('git/commits', 'POST', { message: `Delete blog post ${slug}` + (branch === 'main' ? '' : ' [skip netlify]'), tree: newTree.sha, parents: [head] });
        try { await call('git/refs/heads/' + branch, 'PATCH', { sha: commit.sha, force: false }); }
        catch (e) { if (e.status === 422 && attempt < 1) continue; throw e; }
        return reply(200, { ok: true });
      }
    }
    if (step !== 'publish') return reply(400, { error: '관리자 화면을 새로고침한 뒤 다시 시도하세요.' });

    let data; try { data = await request.json(); } catch { return reply(400, { error: '입력 형식 오류' }); }
    const { title, slug, summary, html, published, images = [], coverName, edit = false, category = '', publishAt = null, removeCover = false } = data || {};
    if (!valid(title) || !valid(html) || !valid(slug) || !/^[a-z0-9-]{1,80}$/.test(slug) || title.length > 200 || html.length > 250000 || !Array.isArray(images) || images.length > 25)
      return reply(400, { error: '제목, 주소, HTML 또는 이미지 수를 확인하세요.' });
    if (images.some(i => !i || !valid(i.name) || !EXT[i.type] || !/^[0-9a-f]{40}$/.test(i.sha || ''))) return reply(400, { error: '이미지 형식이 올바르지 않습니다.' });

    for (let attempt = 0; ; attempt++) {
      const head = (await call('git/ref/heads/' + branch)).object.sha;
      const baseTree = (await call('git/commits/' + head)).tree.sha;
      const read = async path => {
        const res = await gh(`contents/${path}?ref=${head}`, { headers: { Accept: 'application/vnd.github.raw+json' } });
        if (res.status === 404) return null;
        if (!res.ok) throw Error('GitHub ' + res.status + ': 파일을 읽지 못했습니다.');
        return res.text();
      };
      const oldText = await read(`blog/posts/${slug}.json`);
      if (oldText !== null && !edit) return reply(409, { error: '이미 사용 중인 글 주소입니다. 글 관리에서 수정하세요.' });
      if (oldText === null && edit) return reply(404, { error: '수정할 글이 없습니다.' });
      const oldPost = oldText === null ? null : JSON.parse(oldText);
      if (publishAt !== null && (typeof publishAt !== 'string' || isNaN(Date.parse(publishAt)))) return reply(400, { error: '예약 시각을 확인하세요.' });

      const uploaded = new Map(), tree = [], stamp = Date.now(); let cover = null;
      images.forEach((img, i) => {
        const path = `blog/images/${slug}/${stamp}-${String(i + 1).padStart(2, '0')}.${EXT[img.type]}`;
        tree.push({ path, mode: '100644', type: 'blob', sha: img.sha });
        uploaded.set(img.name, '/' + path);
        if (img.name === coverName) cover = '/' + path;
      });

      const used = new Set();
      let body = html.replace(/(<img\b[^>]*?\bsrc\s*=\s*)(["'])([^"']+)\2/gi, (full, start, q, src) => {
        let key; try { key = decodeURIComponent(src.split('/').pop().split('?')[0]); } catch { return full; }
        if (uploaded.has(key)) { used.add(key); return start + q + uploaded.get(key) + q; }
        return full;
      });
      for (const [name, url] of uploaded) {
        if (name === coverName || used.has(name)) continue;
        body += '\n<figure><img src="' + url + '" alt="본문 이미지" loading="lazy" style="max-width:100%;height:auto"></figure>';
      }

      const now = new Date().toISOString();
      const post = { title, slug, summary: String(summary || '').slice(0, 500), body_html: body,
        category: String(category || '').slice(0, 40),
        cover_path: cover || (removeCover ? null : (oldPost?.cover_path || [...uploaded.values()][0] || null)), published: !!published,
        published_at: published ? (publishAt || (oldPost?.published && oldPost.published_at && oldPost.published_at <= now ? oldPost.published_at : now)) : null, created_at: oldPost?.created_at || now, updated_at: now };

      const listText = await read('blog/posts.json');
      let list = [];
      if (listText !== null) { try { list = JSON.parse(listText); } catch { throw Error('기존 글 목록 파일을 읽지 못했습니다.'); } }
      list = list.filter(p => p.slug !== slug);
      list.unshift({ slug, title, summary: post.summary, category: post.category, cover_path: post.cover_path, published: post.published, published_at: post.published_at, updated_at: now });

      // 수정해도 자리가 바뀌지 않게 발행일 최신순으로 정렬해요 (임시저장은 수정일 기준)
      list.sort((a, b) => Date.parse(b.published_at || b.updated_at || 0) - Date.parse(a.published_at || a.updated_at || 0));

      tree.push({ path: `blog/posts/${slug}.json`, mode: '100644', type: 'blob', content: JSON.stringify(post, null, 2) });
      tree.push({ path: 'blog/posts.json', mode: '100644', type: 'blob', content: JSON.stringify(list, null, 2) });

      const newTree = await call('git/trees', 'POST', { base_tree: baseTree, tree });
      const message = `${edit ? 'Edit' : 'Publish'} blog post ${slug}` + (branch === 'main' ? '' : ' [skip netlify]');
      const commit = await call('git/commits', 'POST', { message, tree: newTree.sha, parents: [head] });
      try {
        await call('git/refs/heads/' + branch, 'PATCH', { sha: commit.sha, force: false });
      } catch (e) {
        if (e.status === 422 && attempt < 1) continue; // 그 사이 다른 저장이 있었으면 한 번 더
        throw e;
      }
      return reply(200, { ok: true, url: '/blog/' + encodeURIComponent(slug) });
    }
  } catch (e) {
    return reply(500, { error: e.message });
  }
}
