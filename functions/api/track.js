// 접속 기록 저장 (Cloudflare Pages Functions): 방문 1건 = D1 데이터베이스의 한 줄. IP는 서버에서 붙여요.
// 가토선불폰 전용 저장소예요. Cloudflare 설정 → 바인딩에 D1 데이터베이스가 연결돼 있어야 저장됩니다.
const BOT = /bot|crawl|spider|slurp|yeti|daumoa|headless|lighthouse|facebookexternalhit|kakaotalk-scrap|preview|curl|wget|python-/i;
const KEEP = 90 * 864e5, MAX_EVENTS = 100;
const recent = new Map(); // 같은 인스턴스 안에서의 간단한 도배 방지

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS visits (id TEXT PRIMARY KEY, started_at INTEGER, last_at INTEGER NOT NULL,
    source TEXT, detail TEXT, ref TEXT, landing TEXT, device TEXT, ip TEXT, events TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS visits_started ON visits (started_at)'
];
// 첫 방문 정보는 처음 저장한 값을 유지하고, 누른 버튼만 뒤에 덧붙여요
const SAVE = `INSERT INTO visits (id, started_at, last_at, source, detail, ref, landing, device, ip, events)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, json_array(json(?10)))
  ON CONFLICT (id) DO UPDATE SET
    started_at = COALESCE(visits.started_at, excluded.started_at), source = COALESCE(visits.source, excluded.source),
    detail = COALESCE(visits.detail, excluded.detail), ref = COALESCE(visits.ref, excluded.ref),
    landing = COALESCE(visits.landing, excluded.landing), device = COALESCE(visits.device, excluded.device),
    ip = COALESCE(visits.ip, excluded.ip), last_at = excluded.last_at,
    events = CASE WHEN json_array_length(visits.events) < ${MAX_EVENTS} THEN json_insert(visits.events, '$[#]', json(?10)) ELSE visits.events END`;

const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001F]/g, ' ').trim().slice(0, max);
const near = (ms, now) => Number.isFinite(ms) && Math.abs(now - ms) < 12 * 3600 * 1000 ? Math.round(ms) : now;
const reply = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  const db = env.DB || env['gato-prepaid-visits']; // 바인딩 이름은 둘 다 받아요
  if (BOT.test(request.headers.get('User-Agent') || '')) return reply(200, { ok: true, skipped: 'bot' });

  // 우리 사이트 화면에서 보낸 것만 받아요
  let originHost = ''; try { originHost = new URL(request.headers.get('Origin')).host; } catch {}
  if (!originHost || originHost !== new URL(request.url).host) return reply(403, { ok: false, error: 'origin' });

  let body; try { body = await request.json(); } catch { body = {}; }
  const { sid, event, meta } = body || {};
  if (!/^[a-z0-9]{20,32}$/.test(sid || '') || !event || typeof event !== 'object') return reply(400, { ok: false, error: 'bad' });
  if (!db) return reply(503, { ok: false, error: 'no_db' });

  const ip = clean(request.headers.get('CF-Connecting-IP'), 45) || 'unknown';
  const now = Date.now();
  const hits = (recent.get(ip) || []).filter(t => now - t < 60 * 1000);
  if (hits.length >= 60) return reply(429, { ok: false, error: 'too_many' });
  hits.push(now); if (recent.size > 5000) recent.clear(); recent.set(ip, hits);

  const num = (n, max) => Math.max(0, Math.min(max, Math.round(Number(n) || 0)));
  const k = event.k === 'click' || event.k === 'leave' ? event.k : 'view';
  const e = { k, t: near(event.t, now), p: clean(event.p, 200) };
  if (k === 'view') {
    if (event.n) e.n = num(event.n, 9999);
    // IP로 추정한 접속 지역 (Cloudflare가 알려줘요)
    const cf = request.cf || {};
    if (cf.country) Object.assign(e, { co: clean(cf.country, 2), rg: clean(cf.regionCode, 3), ct: clean(cf.city, 40) });
  }
  if (k === 'leave') Object.assign(e, { id: clean(event.id, 12), s: num(event.s, 86400), d: num(event.d, 100) });
  if (e.k === 'click') Object.assign(e, { l: clean(event.l, 80), a: clean(event.a, 20), h: clean(event.h, 300) });
  const m = meta && typeof meta === 'object' ? meta : null;
  const first = m ? [near(m.t0, now), now, clean(m.source, 30), clean(m.detail, 120), clean(m.ref, 200),
    clean(String(m.landing || '/').replace(/^prepaid:/, ''), 200), clean(m.device, 10), ip]
    : [null, now, null, null, null, null, null, null];
  const save = () => db.prepare(SAVE).bind(sid, ...first, JSON.stringify(e)).run();
  try {
    try { await save(); } catch (err) {
      if (!/no such table/i.test(String(err && err.message))) throw err;
      await db.batch(SCHEMA.map(q => db.prepare(q))); // 처음 한 번만 표를 만들어요
      await save();
    }
    // 90일 지난 기록은 가끔 지워요 (관리자 화면을 열 때도 지워져요)
    if (m && Math.random() < 0.05) await db.prepare('DELETE FROM visits WHERE started_at < ?1 OR (started_at IS NULL AND last_at < ?1)').bind(now - KEEP).run();
    return reply(200, { ok: true });
  } catch (err) {
    console.error('track', err);
    return reply(502, { ok: false, error: 'store' });
  }
}
