/* 가토선불폰 관리자 > 접속 기록 */
(function () {
  const $ = id => document.getElementById(id);
  const DIRECT = '직접 방문 / 정보 없음', PER = 50;
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let all = [], page = 0, open = new Set(), password = '', limit = 2000, loading = 0;

  /* 가토통신으로 옮기기 전 블로그 글 제목 (예전 기록에 보여요) */
  const titles = {"prepaid-recharge-number-expiry": "선불폰 충전 안 하면 번호는 언제 해지될까? 수신 가능 기간과 번호 유지 방법", "post-20261224-w4u9a": "휴대폰 요금 미납 신용등급 영향, 정지 단계별 기간과 납부 연장 방법", "2": "휴대폰 요금 장기미납인데 선불유심 개통 될까요? 미납 있어도 바로 개통하는 2가지 방법", "post-20261217-54cb5": "휴대폰 미납 정지 전 선불폰 개통, 밀린 요금 내기 전까지 쓸 무제한 요금제", "3": "개인파산 휴대폰 개통, 미납 통신비 있어도 본인명의 폰쓰는 방법", "seonbulponngiran-ngeotteon-saramngege-pilngyohago-ngeotteohge-sangyonghalkk": "선불폰이란? 어떤 사람에게 필요하고 어떻게 사용할까요?"};

  const KR = { 11: '서울', 26: '부산', 27: '대구', 28: '인천', 29: '광주', 30: '대전', 31: '울산', 50: '세종', 41: '경기', 42: '강원', 51: '강원', 43: '충북', 44: '충남', 45: '전북', 52: '전북', 46: '전남', 47: '경북', 48: '경남', 49: '제주' };
  const CITY = { Seoul: '서울', Busan: '부산', Daegu: '대구', Incheon: '인천', Gwangju: '광주', Daejeon: '대전', Ulsan: '울산', 'Sejong': '세종', 'Bucheon-si': '부천', Bucheon: '부천', 'Suwon': '수원', 'Suwon-si': '수원', 'Seongnam-si': '성남', 'Goyang-si': '고양', 'Yongin-si': '용인', 'Ansan-si': '안산', 'Anyang-si': '안양', 'Changwon': '창원', 'Cheongju-si': '청주', 'Jeonju': '전주', 'Cheonan': '천안', 'Pohang': '포항', 'Jeju City': '제주시' };
  function regionOf(events) {
    const g = events.find(e => e.co); if (!g) return { area: '', full: '' };
    let country = g.co; try { country = new Intl.DisplayNames(['ko'], { type: 'region' }).of(g.co); } catch (e) {}
    const area = g.co === 'KR' ? KR[g.rg] || '한국' : country, city = CITY[g.ct] || g.ct || '';
    return { area, full: city && city !== area ? area + ' ' + city : area };
  }
  /* 같은 화면에서 여러 번 보낸 값은 가장 큰 값만 써요 */
  function stayOf(events) {
    const m = new Map();
    events.filter(e => e.k === 'leave').forEach(e => { const o = m.get(e.id) || { p: e.p, s: 0, d: 0 }; o.s = Math.max(o.s, Number(e.s) || 0); o.d = Math.max(o.d, Number(e.d) || 0); m.set(e.id, o); });
    const list = [...m.values()];
    return { list, sec: list.length ? list.reduce((a, o) => a + o.s, 0) : null, depth: list.length ? Math.max(...list.map(o => o.d)) : null };
  }
  const dur = s => s == null ? '-' : s < 60 ? s + '초' : Math.floor(s / 60) + '분 ' + (s % 60) + '초';
  const nth = n => !n ? '-' : n === 1 ? '처음' : n + '번째';
  const median = a => { if (!a.length) return null; a = [...a].sort((x, y) => x - y); const i = a.length >> 1; return a.length % 2 ? a[i] : Math.round((a[i - 1] + a[i]) / 2); };

  /* 눌렀을 때 의미 있는 목적지 이름 */
  function goalOf(h) {
    h = h || '';
    if (/n-telecom\.co\.kr\/.*\/open\/kt\//i.test(h)) return 'KT 개통 신청';
    if (/n-telecom\.co\.kr\/.*\/open\/lg\//i.test(h)) return 'LG 개통 신청';
    if (/pf\.kakao\.com/.test(h)) return '카카오톡 상담';
    if (h === 'tel:') return '전화';
    if (h === 'form:sent') return '연락 요청 접수';
    return '';
  }
  const PAGES = { '/': '메인', '/index': '메인', '/blog': '블로그 목록', '/blog/': '블로그 목록', '/blog/index': '블로그 목록', '/blog/post': '블로그 글', '/faq': '자주 묻는 질문', '/faq/': '자주 묻는 질문', '/faq/index': '자주 묻는 질문' };
  const pageName = p => { p = p || '/'; if (PAGES[p]) return PAGES[p]; if (p.startsWith('/blog/post/')) { const slug = p.slice(11); return '블로그 · ' + (titles[slug] || slug); } return p; };

  const dayKST = d => d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  const timeKST = d => d.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

  function summarize(d) {
    let events = []; try { events = JSON.parse(d.events || '[]'); } catch (e) {}
    events.sort((a, b) => a.t - b.t);
    const stay = stayOf(events), region = regionOf(events), visit = Math.max(0, ...events.map(e => Number(e.n) || 0));
    events = events.filter(e => e.k !== 'leave');
    const clicks = events.filter(e => e.k === 'click'), last = clicks[clicks.length - 1];
    return { stay, region, visit, id: d.id, at: new Date(d.startedAt), ip: d.ip || '', source: d.source || DIRECT, detail: d.detail || '', ref: d.ref || '', landing: d.landing || '/', device: d.device || '', events, clicks,
      goals: [...new Set(clicks.map(e => goalOf(e.h)).filter(Boolean))], last: last ? last.l + (last.a ? ` (${last.a})` : '') : '' };
  }

  const filtered = () => { const s = $('vSrc').value, ip = $('vIp').value.trim(); const a = $('vArea').value; return all.filter(r => (!s || r.source === s) && (!a || r.region.area === a) && (!ip || r.ip.includes(ip))); };

  function draw() {
    const rows = filtered(), n = rows.length;
    const count = f => rows.filter(f).length, pct = v => n ? Math.round(v / n * 100) + '%' : '-';
    const tiles = [['방문', n], ['버튼을 하나라도 누름', count(r => r.clicks.length)], ['개통 신청 버튼 누름', count(r => r.goals.some(g => g.endsWith('개통 신청')))],
      ['카카오톡·전화 누름', count(r => r.goals.includes('카카오톡 상담') || r.goals.includes('전화'))], ['연락 요청 접수', count(r => r.goals.includes('연락 요청 접수'))]];
    $('vTiles').innerHTML = tiles.map(([k, v], i) => `<div class="card vtile"><span>${k}</span><b>${v}</b><em>${i ? '방문의 ' + pct(v) : '같은 IP ' + new Set(rows.map(r => r.ip)).size + '개'}</em></div>`).join('');

    const tally = list => { const m = new Map(); list.forEach(k => m.set(k, (m.get(k) || 0) + 1)); return [...m].sort((a, b) => b[1] - a[1]); };
    const bars = (list, empty) => { const max = list.length ? list[0][1] : 1; return list.length ? list.slice(0, 10).map(([k, v]) => `<div class="vbar"><span title="${esc(k)}">${esc(k)}</span><i><u style="width:${v / max * 100}%"></u></i><b>${v}</b></div>`).join('') : `<p class="note">${empty}</p>`; };
    $('vBySrc').innerHTML = bars(tally(rows.map(r => r.source)), '기록이 없어요.');
    $('vByBtn').innerHTML = bars(tally(rows.flatMap(r => [...new Set(r.clicks.map(e => e.l + (e.a ? ` (${e.a})` : '')))])), '아직 누른 버튼이 없어요.');
    $('vByArea').innerHTML = bars(tally(rows.map(r => r.region.area).filter(Boolean)), '아직 지역이 기록된 방문이 없어요.');
    const secs = rows.map(r => r.stay.sec).filter(v => v != null), deeps = rows.map(r => r.stay.depth).filter(v => v != null), known = rows.filter(r => r.visit);
    const line = (k, v) => `<div style="display:flex;justify-content:space-between;gap:10px;font-size:13px"><span>${k}</span><b>${v}</b></div>`;
    const share = (list, f) => list.length ? Math.round(list.filter(f).length / list.length * 100) + '%' : '-';
    $('vStay').innerHTML = !secs.length && !known.length ? '<p class="note">아직 기록이 없어요.</p>' :
      line('머문 시간 (중간값)', dur(median(secs))) + line('10초 안에 나감', share(secs, v => v < 10)) + line('절반 이상 내려봄', share(deeps, v => v >= 50)) + line('끝까지 내려봄', share(deeps, v => v >= 90)) + line('다시 온 방문', share(known, r => r.visit > 1));
    $('vByLast').innerHTML = bars(tally(rows.map(r => r.last || '아무것도 안 누름 · ' + pageName(r.landing))), '기록이 없어요.');

    const ipDays = new Map(); all.forEach(r => { if (!ipDays.has(r.ip)) ipDays.set(r.ip, new Set()); ipDays.get(r.ip).add(dayKST(r.at)); });
    const pages = Math.max(1, Math.ceil(n / PER)); page = Math.min(page, pages - 1);
    $('vRows').innerHTML = rows.slice(page * PER, page * PER + PER).map(r => {
      const on = open.has(r.id);
      const main = `<tr class="vr${on ? ' on' : ''}" data-id="${esc(r.id)}"><td><button type="button" aria-expanded="${on}">${on ? '▾' : '▸'} ${esc(timeKST(r.at))}</button></td><td><button type="button" class="vip" data-ip="${esc(r.ip)}">${esc(r.ip)}</button></td><td>${ipDays.get(r.ip).size}</td><td>${esc(r.region.full || '-')}</td><td>${nth(r.visit)}</td><td>${esc(r.source)}</td><td class="dim">${esc(r.detail)}</td><td>${esc(pageName(r.landing))}</td><td>${esc(r.device)}</td><td>${r.last ? esc(r.last) : '<span class="dim">안 누름</span>'}${r.goals.map(g => ` <span class="chip">${esc(g)}</span>`).join('')}</td><td>${r.clicks.length}</td><td>${dur(r.stay.sec)}</td><td>${r.stay.depth == null ? '-' : r.stay.depth + '%'}</td></tr>`;
      if (!on) return main;
      const steps = r.events.map(e => `<li><time>${esc(new Date(e.t).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul' }))}</time>${e.k === 'view' ? `<span><b>${esc(pageName(e.p))}</b> 페이지를 열었어요</span>` : `<span>${e.h === 'form:sent' ? esc(e.l) : `「${esc(e.l)}」 누름`} <small>${esc([pageName(e.p), e.a].filter(Boolean).join(' · '))}${e.h && e.h !== 'form:sent' ? ' → ' + esc(e.h) : ''}</small>${goalOf(e.h) ? ` <span class="chip">${goalOf(e.h)}</span>` : ''}</span>`}</li>`).join('');
      const stays = r.stay.list.map(o => `${esc(pageName(o.p))} ${dur(o.s)} · ${o.d}%까지`).join(' / ');
      return main + `<tr class="vd"><td colspan="13">${r.ref ? `<p class="note">들어오기 전 주소: ${/^https?:\/\//i.test(r.ref) ? `<a href="${esc(r.ref)}" target="_blank" rel="noopener noreferrer">${esc(r.ref)}</a>` : esc(r.ref)}</p>` : ''}${stays ? `<p class="note">화면별 머문 시간·스크롤: ${stays}</p>` : ''}<ol>${steps}</ol></td></tr>`;
    }).join('') || '<tr><td colspan="13" class="dim" style="padding:20px">조건에 맞는 기록이 없어요.</td></tr>';
    $('vPage').textContent = `${page + 1} / ${pages} 페이지`;
    $('vPrev').disabled = page === 0; $('vNext').disabled = page >= pages - 1;
    $('vCount').textContent = `조회 결과 ${n}건` + (all.length >= limit ? ` · 최근 ${limit}건까지만 불러왔어요` : '');
  }

  async function load() {
    const me = ++loading, first = $('panel').hidden, say = t => { $(first ? 'msg' : 'vCount').textContent = t; };
    say('불러오는 중…');
    try {
      const res = await fetch('/api/visits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password, days: $('vDays').value }) });
      const data = await res.json().catch(() => ({}));
      if (me !== loading) return;
      if (!res.ok) return say(data.error || '접속 기록을 불러오지 못했어요. (' + res.status + ')');
      limit = data.limit; all = data.rows.map(summarize);
      const cur = $('vSrc').value, srcs = [...new Set(all.map(r => r.source).concat(cur || []))].sort();
      $('vSrc').innerHTML = '<option value="">전체 유입</option>' + srcs.map(s => `<option>${esc(s)}</option>`).join('');
      $('vSrc').value = cur;
      const picked = $('vArea').value, areas = [...new Set(all.map(r => r.region.area).filter(Boolean).concat(picked || []))].sort();
      $('vArea').innerHTML = '<option value="">전체 지역</option>' + areas.map(s => `<option>${esc(s)}</option>`).join('');
      $('vArea').value = picked; page = 0;
      $('login').hidden = true; $('panel').hidden = false;
      if (first) skipMine();
      draw();
    } catch (e) {
      console.error(e);
      if (me === loading) say('접속 기록을 불러오지 못했어요.');
    }
  }

  /* 비밀번호가 맞은 브라우저의 방문은 기본으로 빼요 */
  function skipMine() {
    const box = $('vSkip');
    try { if (localStorage.getItem('gato_notrack') === null) localStorage.setItem('gato_notrack', '1'); box.checked = localStorage.getItem('gato_notrack') === '1'; } catch (e) {}
    box.onchange = () => { try { localStorage.setItem('gato_notrack', box.checked ? '1' : '0'); } catch (e) {} };
  }

  function csv(rows) {
    const cell = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    const head = ['접속 시각(한국)', 'IP 주소', '지역(추정)', '방문', '머문 시간(초)', '최대 스크롤(%)', '유입', '상세(키워드·사이트)', '첫 페이지', '기기', '클릭 수', '마지막으로 누른 버튼', '신청·상담 버튼', '이동 순서'];
    return '﻿' + [head, ...rows.map(r => [timeKST(r.at), r.ip, r.region.full, nth(r.visit), r.stay.sec ?? '', r.stay.depth ?? '', r.source, r.detail, pageName(r.landing), r.device, r.clicks.length, r.last, r.goals.join(', '),
      r.events.map(e => e.k === 'view' ? `[${pageName(e.p)}]` : e.l).join(' > ')])].map(l => l.map(cell).join(',')).join('\r\n');
  }

  $('login').onsubmit = e => { e.preventDefault(); password = $('password').value; if (password) load(); else $('msg').textContent = '비밀번호를 입력해 주세요.'; };
  $('vDays').onchange = load; $('vReload').onclick = load;
  $('vSrc').onchange = $('vArea').onchange = () => { page = 0; draw(); };
  $('vIp').oninput = () => { page = 0; draw(); };
  $('vPrev').onclick = () => { page--; draw(); }; $('vNext').onclick = () => { page++; draw(); };
  $('vRows').onclick = e => {
    const ip = e.target.closest('.vip'); if (ip) { $('vIp').value = ip.dataset.ip; page = 0; return draw(); }
    const tr = e.target.closest('tr.vr'); if (!tr) return; const id = tr.dataset.id; open.has(id) ? open.delete(id) : open.add(id); draw();
  };
  $('vCsv').onclick = () => {
    const rows = filtered(); if (!rows.length) { $('vCount').textContent = '내려받을 기록이 없어요.'; return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv(rows)], { type: 'text/csv;charset=utf-8' }));
    a.download = `가토선불폰_접속기록_${dayKST(new Date())}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
})();
