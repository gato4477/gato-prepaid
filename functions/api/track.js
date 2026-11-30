// 접속 기록 저장 (Cloudflare Pages Functions): 방문 1건 = Firestore visits 문서 1개. IP는 서버에서 붙여요.
// 가토통신(gatomobile.kr)과 같은 저장소를 쓰고, 첫 페이지 앞의 'prepaid:' 로 사이트를 구분해요.
const PROJECT = 'gato-mobile';
const API_KEY = 'AIzaSyDXed9i1ju0Nr8DXqGJZ4WMW8dcnIMP4i8';
const DB = `projects/${PROJECT}/databases/(default)/documents`;
const BOT = /bot|crawl|spider|slurp|yeti|daumoa|headless|lighthouse|facebookexternalhit|kakaotalk-scrap|preview|curl|wget|python-/i;
const recent = new Map(); // 같은 인스턴스 안에서의 간단한 도배 방지

const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001F]/g, ' ').trim().slice(0, max);
const str = (s, max) => ({ stringValue: clean(s, max) });
const time = (ms, now) => ({ timestampValue: new Date(Number.isFinite(ms) && Math.abs(now - ms) < 12 * 3600 * 1000 ? ms : now).toISOString() });

function buildWrite(sid, event, meta, ip, now) {
  const e = { k: str(event.k === 'click' ? 'click' : 'view', 5), t: time(event.t, now), p: str(event.p, 200) };
  if (event.k === 'click') Object.assign(e, { l: str(event.l, 80), a: str(event.a, 20), h: str(event.h, 300) });
  const fields = meta ? {
    startedAt: time(meta.t0, now), source: str(meta.source, 30), detail: str(meta.detail, 120),
    ref: str(meta.ref, 200), landing: str(meta.landing, 200), device: str(meta.device, 10), ip: str(ip, 45)
  } : {};
  return {
    update: { name: `${DB}/visits/${sid}`, fields },
    updateMask: { fieldPaths: Object.keys(fields) },
    updateTransforms: [
      { fieldPath: 'events', appendMissingElements: { values: [{ mapValue: { fields: e } }] } },
      { fieldPath: 'lastAt', setToServerValue: 'REQUEST_TIME' }
    ]
  };
}

async function commit(write) {
  return fetch(`https://firestore.googleapis.com/v1/${DB}:commit?key=${API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [write] })
  });
}

const reply = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export async function onRequestPost({ request }) {
  if (BOT.test(request.headers.get('User-Agent') || '')) return reply(200, { ok: true, skipped: 'bot' });

  // 우리 사이트 화면에서 보낸 것만 받아요
  let originHost = ''; try { originHost = new URL(request.headers.get('Origin')).host; } catch {}
  if (!originHost || originHost !== new URL(request.url).host) return reply(403, { ok: false, error: 'origin' });

  let body; try { body = await request.json(); } catch { body = {}; }
  const { sid, event, meta } = body || {};
  if (!/^[a-z0-9]{20,32}$/.test(sid || '') || !event || typeof event !== 'object') return reply(400, { ok: false, error: 'bad' });

  const ip = clean(request.headers.get('CF-Connecting-IP'), 45) || 'unknown';
  const now = Date.now();
  const hits = (recent.get(ip) || []).filter(t => now - t < 60 * 1000);
  if (hits.length >= 60) return reply(429, { ok: false, error: 'too_many' });
  hits.push(now); if (recent.size > 5000) recent.clear(); recent.set(ip, hits);

  const m = meta && typeof meta === 'object' ? { ...meta, landing: 'prepaid:' + String(meta.landing || '/').replace(/^prepaid:/, '') } : null;
  try {
    let r = await commit(buildWrite(sid, event, m, ip, now));
    // 이미 저장된 방문의 첫 정보는 바꿀 수 없게 막혀 있어서, 그럴 땐 클릭만 덧붙여요
    if (r.status === 403 && m) r = await commit(buildWrite(sid, event, null, ip, now));
    if (!r.ok) { console.error('track', r.status, (await r.text()).slice(0, 300)); return reply(502, { ok: false, error: 'store ' + r.status }); }
    return reply(200, { ok: true });
  } catch (e) {
    console.error('track', e);
    return reply(502, { ok: false, error: 'store' });
  }
}
