// 첫 화면: 최신 글 4개의 링크를 미리 담아요
import { withPosts, homeCard } from './_posts.js';

export const onRequestGet = context => withPosts(context, (html, posts) =>
  html.replace(/(<div class="blog-grid" id="blog-preview">)<div class="blog-empty">[^<]*<\/div>/, (m, open) => open + posts.slice(0, 4).map(homeCard).join('')));
export const onRequestHead = onRequestGet;
