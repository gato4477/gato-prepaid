// 블로그 목록: 모든 글의 링크를 미리 담아요
import { withPosts, listCard } from '../_posts.js';

export const onRequestGet = context => withPosts(context, (html, posts) => html
  .replace('<p id="status">글을 불러오는 중입니다.</p>', () => '<p id="status"></p>')
  .replace('<div id="posts" class="cards"></div>', () => '<div id="posts" class="cards">' + posts.map(listCard).join('') + '</div>'));
export const onRequestHead = onRequestGet;
