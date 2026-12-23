// 접속 기록 읽기: 관리자 비밀번호(BLOG_ADMIN_PASSWORD)가 맞아야 보여요. 저장은 track.js 가 해요.
const KEEP = 90 * 864e5, LIMIT = 2000, DAY = 864e5, KST = 9 * 3600e3;
const fails = new Map(); // 비밀번호를 계속 틀리면 잠시 막아요

const reply = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

async function samePassword(a, b) {
  const hash = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  let diff = 0; for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export async function onRequestPost({ request, env }) {
  const db = env.DB || env['gato-prepaid-visits']; // 바인딩 이름은 둘 다 받아요
  if (!env.BLOG_ADMIN_PASSWORD) return reply(503, { error: 'Cloudflare 환경 변수 BLOG_ADMIN_PASSWORD 설정이 필요합니다.' });
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown', now = Date.now();
  const bad = (fails.get(ip) || []).filter(t => now - t < 10 * 60 * 1000);
  if (bad.length >= 10) return reply(429, { error: '비밀번호를 여러 번 틀렸어요. 10분 뒤에 다시 해 주세요.' });
  // 비밀번호에 한글이 있어도 보낼 수 있게 본문으로 받아요
  let body; try { body = await request.json(); } catch { body = {}; }
  if (!await samePassword(String(body?.password || ''), env.BLOG_ADMIN_PASSWORD)) {
    bad.push(now); if (fails.size > 5000) fails.clear(); fails.set(ip, bad);
    return reply(401, { error: '관리자 비밀번호가 틀렸습니다.' });
  }
  if (!db) return reply(503, { error: '접속 기록 저장소가 아직 연결되지 않았어요. Cloudflare 설정 → 바인딩에서 D1 데이터베이스를 변수 이름 DB 로 추가하고 다시 배포해 주세요.' });

  // 글 조회수: 최근 90일, 같은 방문에서 여러 번 열어도 1번
  if (body.views) {
    try {
      const { results } = await db.prepare("SELECT json_extract(e.value, '$.p') AS p, COUNT(DISTINCT v.id) AS n FROM visits v, json_each(v.events) e WHERE v.started_at >= ?1 AND json_extract(e.value, '$.k') = 'view' GROUP BY 1").bind(now - KEEP).all();
      return reply(200, { views: results });
    } catch (err) {
      if (/no such table/i.test(String(err && err.message))) return reply(200, { views: [] });
      console.error('views', err);
      return reply(502, { error: '조회수를 읽지 못했어요.' });
    }
  }

  const yesterday = body.days === 'yesterday';
  const days = [1, 7, 30, 90].includes(Number(body.days)) ? Number(body.days) : 7;
  const today = Math.floor((now + KST) / DAY) * DAY - KST; // 한국 시각 오늘 0시
  const since = today - (yesterday ? 1 : days - 1) * DAY;
  const until = yesterday ? today : Number.MAX_SAFE_INTEGER; // '어제'는 오늘 0시 전까지
  try {
    await db.prepare('DELETE FROM visits WHERE started_at < ?1 OR (started_at IS NULL AND last_at < ?1)').bind(now - KEEP).run();
    const { results } = await db.prepare('SELECT id, started_at AS startedAt, source, detail, ref, landing, device, ip, events FROM visits WHERE started_at >= ?1 AND started_at < ?2 ORDER BY started_at DESC LIMIT ?3').bind(since, until, LIMIT).all();
    return reply(200, { rows: results, limit: LIMIT });
  } catch (err) {
    if (/no such table/i.test(String(err && err.message))) return reply(200, { rows: [], limit: LIMIT }); // 아직 방문이 없어요
    console.error('visits', err);
    return reply(502, { error: '접속 기록을 읽지 못했어요: ' + String(err && err.message).slice(0, 120) });
  }
}
