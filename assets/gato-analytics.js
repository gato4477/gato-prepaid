(function () {
  "use strict";
  // Loaded only on the landing page. No tracking is sent until the visitor opts in.
  const ENDPOINT = "/.netlify/functions/analytics";
  const CONSENT_KEY = "gato_analytics_consent";
  const VISITOR_KEY = "gato_analytics_visitor";
  const SESSION_KEY = "gato_analytics_session";
  const existingConsent = localStorage.getItem(CONSENT_KEY);

  function consentNotice() {
    if (existingConsent || document.getElementById("gato-analytics-consent")) return;
    const box = document.createElement("aside");
    box.id = "gato-analytics-consent";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "사이트 이용 분석 안내");
    box.style.cssText = "position:fixed;z-index:9999;left:16px;right:16px;bottom:16px;max-width:720px;margin:auto;padding:16px 18px;background:#173f59;color:#fff;border-radius:16px;box-shadow:0 8px 32px #102b3d44;font:14px/1.6 Arial,'Apple SD Gothic Neo','Malgun Gothic',sans-serif";
    box.innerHTML = '<div style="font-weight:800;margin-bottom:5px">사이트 이용 분석 안내</div><div>방문 경로와 페이지 내 버튼 클릭·스크롤 흐름을 분석해 사이트를 개선합니다. 이름·전화번호·IP 주소는 분석 데이터로 저장하지 않습니다. 동의하지 않아도 사이트를 이용할 수 있습니다.</div><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button type="button" data-choice="no" style="border:1px solid #c6e5f7;background:transparent;color:#fff;border-radius:9px;padding:9px 14px">동의하지 않음</button><button type="button" data-choice="yes" style="border:0;background:#69c7fc;color:#173f59;font-weight:800;border-radius:9px;padding:9px 16px">동의하고 계속</button></div>';
    box.addEventListener("click", function (event) {
      const choice = event.target.closest("button[data-choice]");
      if (!choice) return;
      localStorage.setItem(CONSENT_KEY, choice.dataset.choice);
      box.remove();
      if (choice.dataset.choice === "yes") start();
    });
    document.body.appendChild(box);
  }

  function id(key, storage) {
    let value = storage.getItem(key);
    if (!value) {
      value = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));
      storage.setItem(key, value);
    }
    return value;
  }

  function sourceInfo() {
    const params = new URLSearchParams(location.search);
    const ref = document.referrer ? new URL(document.referrer) : null;
    let source = params.get("utm_source") || "";
    if (!source && ref) {
      const host = ref.hostname.toLowerCase();
      if (host.includes("naver")) source = "naver";
      else if (host.includes("google")) source = "google";
      else if (host.includes("youtube") || host.includes("youtu.be")) source = "youtube";
      else if (host.includes("kakao")) source = "kakao";
      else if (host.includes("instagram")) source = "instagram";
      else if (host.includes("facebook")) source = "facebook";
      else source = host;
    }
    return {
      source: (source || "direct").slice(0, 100),
      medium: (params.get("utm_medium") || "").slice(0, 100),
      campaign: (params.get("utm_campaign") || "").slice(0, 120),
      referrer_domain: ref ? ref.hostname.slice(0, 120) : ""
    };
  }

  let visitorId, sessionId, base;
  function send(type, extra) {
    if (!visitorId || !sessionId) return;
    const payload = {
      type,
      at: new Date().toISOString(),
      visitor_id: visitorId,
      session_id: sessionId,
      path: location.pathname,
      page_title: document.title.slice(0, 160),
      device: matchMedia("(max-width: 767px)").matches ? "mobile" : "desktop",
      ...base,
      ...(extra || {})
    };
    const body = JSON.stringify(payload);
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon(ENDPOINT, blob)) return;
    }
    fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true, credentials: "same-origin" }).catch(function () {});
  }

  function start() {
    if (visitorId) return;
    visitorId = id(VISITOR_KEY, localStorage);
    sessionId = id(SESSION_KEY, sessionStorage);
    base = sourceInfo();
    send("page_view");
    const milestones = new Set();
    let ticking = false;
    function checkScroll() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        const root = document.documentElement;
        const max = Math.max(1, root.scrollHeight - window.innerHeight);
        const percent = Math.min(100, Math.round((window.scrollY / max) * 100));
        [25, 50, 75, 100].forEach(function (mark) {
          if (percent >= mark && !milestones.has(mark)) {
            milestones.add(mark);
            send("scroll", { depth: mark });
          }
        });
        ticking = false;
      });
    }
    window.addEventListener("scroll", checkScroll, { passive: true });
    document.addEventListener("click", function (event) {
      const target = event.target.closest("a,button");
      if (!target) return;
      const label = (target.innerText || target.getAttribute("aria-label") || target.title || "").replace(/\s+/g, " ").trim().slice(0, 100);
      let href = "";
      let destination = "button";
      if (target.matches("a[href]")) {
        try {
          const url = new URL(target.href, location.href);
          href = url.origin + url.pathname;
          destination = url.origin === location.origin ? "internal" : "external";
          if (url.protocol === "tel:") destination = "phone";
          if (url.hostname.includes("pf.kakao.com")) destination = "kakao";
          if (url.hostname.includes("n-telecom.co.kr")) destination = "ntelecom";
        } catch (_) {}
      }
      send("click", { label, href, destination });
    }, true);
  }

  if (existingConsent === "yes") start();
  else if (!existingConsent) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", consentNotice, { once: true });
    else consentNotice();
  }
})();
