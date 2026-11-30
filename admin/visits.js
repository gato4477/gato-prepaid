/* 가토선불폰 관리자 > 접속 기록 */
(function () {
  const $ = id => document.getElementById(id);
  const DIRECT = '직접 방문 / 정보 없음', PER = 50;
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  let all = [], page = 0, open = new Set(), titles = {}, password = '', limit = 2000, loading = 0;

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
    const clicks = events.filter(e => e.k === 'click'), last = clicks[clicks.length - 1];
    return { id: d.id, at: new Date(d.startedAt), ip: d.ip || '', source: d.source || DIRECT, detail: d.detail || '', ref: d.ref || '', landing: d.landing || '/', device: d.device || '', events, clicks,
      goals: [...new Set(clicks.map(e => goalOf(e.h)).filter(Boolean))], last: last ? last.l + (last.a ? ` (${last.a})` : '') : '' };
  }

  const filtered = () => { const s = $('vSrc').value, ip = $('vIp').value.trim(); return all.filter(r => (!s || r.source === s) && (!ip || r.ip.includes(ip))); };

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
    $('vByLast').innerHTML = bars(tally(rows.map(r => r.last || '아무것도 안 누름 · ' + pageName(r.landing))), '기록이 없어요.');

    const ipDays = new Map(); all.forEach(r => { if (!ipDays.has(r.ip)) ipDays.set(r.ip, new Set()); ipDays.get(r.ip).add(dayKST(r.at)); });
    const pages = Math.max(1, Math.ceil(n / PER)); page = Math.min(page, pages - 1);
    $('vRows').innerHTML = rows.slice(page * PER, page * PER + PER).map(r => {
      const on = open.has(r.id);
      const main = `<tr class="vr${on ? ' on' : ''}" data-id="${esc(r.id)}"><td><button type="button" aria-expanded="${on}">${on ? '▾' : '▸'} ${esc(timeKST(r.at))}</button></td><td><button type="button" class="vip" data-ip="${esc(r.ip)}">${esc(r.ip)}</button></td><td>${ipDays.get(r.ip).size}</td><td>${esc(r.source)}</td><td class="dim">${esc(r.detail)}</td><td>${esc(pageName(r.landing))}</td><td>${esc(r.device)}</td><td>${r.last ? esc(r.last) : '<span class="dim">안 누름</span>'}${r.goals.map(g => ` <span class="chip">${esc(g)}</span>`).join('')}</td><td>${r.clicks.length}</td></tr>`;
      if (!on) return main;
      const steps = r.events.map(e => `<li><time>${esc(new Date(e.t).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul' }))}</time>${e.k === 'view' ? `<span><b>${esc(pageName(e.p))}</b> 페이지를 열었어요</span>` : `<span>${e.h === 'form:sent' ? esc(e.l) : `「${esc(e.l)}」 누름`} <small>${esc([pageName(e.p), e.a].filter(Boolean).join(' · '))}${e.h && e.h !== 'form:sent' ? ' → ' + esc(e.h) : ''}</small>${goalOf(e.h) ? ` <span class="chip">${goalOf(e.h)}</span>` : ''}</span>`}</li>`).join('');
      return main + `<tr class="vd"><td colspan="9">${r.ref ? `<p class="note">들어오기 전 주소: ${esc(r.ref)}</p>` : ''}<ol>${steps}</ol></td></tr>`;
    }).join('') || '<tr><td colspan="9" class="dim" style="padding:20px">조건에 맞는 기록이 없어요.</td></tr>';
    $('vPage').textContent = `${page + 1} / ${pages} 페이지`;
    $('vPrev').disabled = page === 0; $('vNext').disabled = page >= pages - 1;
    $('vCount').textContent = `조회 결과 ${n}건` + (all.length >= limit ? ` · 최근 ${limit}건까지만 불러왔어요` : '');
  }

  async function load() {
    const me = ++loading, first = $('panel').hidden, say = t => { $(first ? 'msg' : 'vCount').textContent = t; };
    say('불러오는 중…');
    try {
      const res = await fetch('/api/visits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password, days: Number($('vDays').value) }) });
      const data = await res.json().catch(() => ({}));
      if (me !== loading) return;
      if (!res.ok) return say(data.error || '접속 기록을 불러오지 못했어요. (' + res.status + ')');
      try { const posts = await (await fetch('/blog/posts.json')).json(); titles = Object.fromEntries(posts.map(p => [p.slug, p.title])); } catch (e) {}
      limit = data.limit; all = data.rows.map(summarize);
      const cur = $('vSrc').value, srcs = [...new Set(all.map(r => r.source).concat(cur || []))].sort();
      $('vSrc').innerHTML = '<option value="">전체 유입</option>' + srcs.map(s => `<option>${esc(s)}</option>`).join('');
      $('vSrc').value = cur; page = 0;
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
    const head = ['접속 시각(한국)', 'IP 주소', '유입', '상세(키워드·사이트)', '첫 페이지', '기기', '클릭 수', '마지막으로 누른 버튼', '신청·상담 버튼', '이동 순서'];
    return '﻿' + [head, ...rows.map(r => [timeKST(r.at), r.ip, r.source, r.detail, pageName(r.landing), r.device, r.clicks.length, r.last, r.goals.join(', '),
      r.events.map(e => e.k === 'view' ? `[${pageName(e.p)}]` : e.l).join(' > ')])].map(l => l.map(cell).join(',')).join('\r\n');
  }

  $('login').onsubmit = e => { e.preventDefault(); password = $('password').value; if (password) load(); else $('msg').textContent = '비밀번호를 입력해 주세요.'; };
  $('vDays').onchange = load; $('vReload').onclick = load;
  $('vSrc').onchange = () => { page = 0; draw(); };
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
