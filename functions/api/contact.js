// 연락 요청 접수 → 텔레그램 알림 (Cloudflare Pages Functions)
// 환경변수 TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID 가 필요합니다.
// 별도 보관함이 없으므로, 텔레그램 전송에 성공했을 때만 손님에게 접수됐다고 알려요.
const recent = new Map(); // 같은 인스턴스 안에서의 간단한 도배 방지

const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, max);
const reply = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  const url = new URL(request.url);
  let originHost = ''; try { originHost = new URL(request.headers.get('Origin')).host; } catch {}
  if (originHost !== url.host) return reply(403, { ok: false, error: 'origin' });

  let body; try { body = await request.json(); } catch { return reply(400, { ok: false, error: 'json' }); }
  if (!body || typeof body !== 'object') return reply(400, { ok: false, error: 'json' });
  // 숨김 칸에 값이 들어오면 자동 등록 프로그램으로 보고 조용히 무시
  if (body['bot-field']) return reply(200, { ok: true });

  const contact = clean(body.contact, 120);
  const message = clean(body.message, 1500);
  if (!contact || !message) return reply(400, { ok: false, error: 'empty' });
  if (body['privacy-consent'] !== 'yes') return reply(400, { ok: false, error: 'consent' });

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const now = Date.now();
  const fresh = (recent.get(ip) || []).filter(t => now - t < 10 * 60 * 1000);
  if (fresh.length >= 5) return reply(429, { ok: false, error: 'too_many' });

  const token = String(env.TELEGRAM_BOT_TOKEN || '').trim(), chatId = String(env.TELEGRAM_CHAT_ID || '').trim();
  const missing = [!token && 'TELEGRAM_BOT_TOKEN', !chatId && 'TELEGRAM_CHAT_ID'].filter(Boolean);
  if (missing.length) return reply(500, { ok: false, error: '설정값 없음: ' + missing.join(', ') });

  const when = new Date(now).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
  const test = url.hostname.endsWith('.pages.dev') ? '[시험 주소에서 접수] ' : '';
  const text = `📩 ${test}가토통신 새 콜백 접수 (가토선불폰)\n\n연락처: ${contact}\n시간: ${when}\n요청 내용: ${message}`;

  let reason = '연결 실패';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true })
      });
      if (r.ok) {
        fresh.push(now); if (recent.size > 5000) recent.clear(); recent.set(ip, fresh);
        return reply(200, { ok: true });
      }
      const why = await r.json().catch(() => ({}));
      reason = r.status + ' ' + String(why.description || '').slice(0, 100); // 텔레그램이 알려준 이유 (비밀값은 들어 있지 않아요)
      console.error('telegram', reason);
      if (r.status < 500) break;
    } catch (e) { console.error('telegram', e && e.message); }
  }
  return reply(502, { ok: false, error: 'telegram ' + reason });
}
