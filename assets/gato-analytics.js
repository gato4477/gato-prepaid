(function () {
  "use strict";
  // Tracks only the 알뜰개통.kr landing page. No customer-facing popup.
  const ENDPOINT = "/.netlify/functions/analytics";
  const VISITOR_KEY = "gato_analytics_visitor";
  const SESSION_KEY = "gato_analytics_session";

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
    let ref = null;
    try { ref = document.referrer ? new URL(document.referrer) : null; } catch (_) {}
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
    try {
      visitorId = id(VISITOR_KEY, localStorage);
      sessionId = id(SESSION_KEY, sessionStorage);
    } catch (_) {
      visitorId = "ephemeral-" + Date.now() + "-" + Math.random().toString(36).slice(2);
      sessionId = visitorId;
    }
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
      // Give every clickable item a stable tracking key, even when markup has no data-track.
      const explicitTrack = target.getAttribute("data-track");
      const eventName = (explicitTrack || [destination, label].filter(Boolean).join("_"))
        .toLowerCase()
        .replace(/[^a-z0-9가-힣]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 80) || "unnamed_click";
      send("click", { event_name: eventName, label, href, destination });
    }, true);
  }

  // Only the landing-page root is instrumented; no tracking on other paths.
  if (location.pathname !== "/") return;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
