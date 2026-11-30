import { getStore } from "@netlify/blobs";

const IS_PREVIEW = process.env.CONTEXT === "deploy-preview";
const STORE_NAME = IS_PREVIEW ? "gato-landing-analytics-preview-v1" : "gato-landing-analytics-v1";
const MAX_BODY = 8192;
const ALLOWED_TYPES = new Set(["page_view", "click", "scroll"]);
const ALLOWED_HOSTS = new Set([
  "xn--h49a23sumlf7l.kr",
  "www.xn--h49a23sumlf7l.kr",
  "알뜰개통.kr",
  "www.알뜰개통.kr",
  "deploy-preview-1--prismatic-piroshki-68571d.netlify.app"
]);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }
  });
}

function authorized(request) {
  const configured = process.env.GATO_ANALYTICS_ADMIN_TOKEN;
  const supplied = request.headers.get("authorization") || "";
  return Boolean(configured && supplied === "Bearer " + configured);
}

function safeText(value, max = 160) {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, max) : "";
}

export default async function handler(request) {
  try {
    const store = getStore({ name: STORE_NAME, consistency: "strong" });

    if (request.method === "POST") {
      const origin = request.headers.get("origin");
      if (origin) {
        let host = "";
        try { host = new URL(origin).hostname; } catch (_) { return json({ error: "invalid_origin" }, 403); }
        if (!ALLOWED_HOSTS.has(host)) return json({ error: "origin_not_allowed" }, 403);
      }
      const raw = await request.text();
      if (raw.length > MAX_BODY) return json({ error: "payload_too_large" }, 413);
      let input;
      try { input = JSON.parse(raw); } catch (_) { return json({ error: "invalid_json" }, 400); }
      if (!ALLOWED_TYPES.has(input.type)) return json({ error: "invalid_event" }, 400);

      const now = new Date();
      const event = {
        id: crypto.randomUUID(),
        at: now.toISOString(),
        type: input.type,
        visitor_id: safeText(input.visitor_id, 80),
        session_id: safeText(input.session_id, 80),
        path: safeText(input.path, 240),
        page_title: safeText(input.page_title, 160),
        device: input.device === "mobile" ? "mobile" : "desktop",
        source: safeText(input.source, 100) || "direct",
        medium: safeText(input.medium, 100),
        campaign: safeText(input.campaign, 120),
        referrer_domain: safeText(input.referrer_domain, 120),
        event_name: safeText(input.event_name, 80),
        label: safeText(input.label, 100),
        href: safeText(input.href, 300),
        destination: safeText(input.destination, 30),
        depth: [25, 50, 75, 100].includes(Number(input.depth)) ? Number(input.depth) : null
      };
      // Deliberately do not persist request IP, cookies, names, phone numbers, or full query strings.
      const day = now.toISOString().slice(0, 10);
      await store.set("events/" + day + "/" + now.getTime() + "-" + event.id + ".json", JSON.stringify(event));
      return json({ ok: true }, 202);
    }

    if (request.method === "GET") {
      if (!authorized(request)) return json({ error: "unauthorized" }, 401);
      const url = new URL(request.url);
      const days = Math.min(90, Math.max(1, Number(url.searchParams.get("days")) || 30));
      const since = Date.now() - days * 86400000;
      const { blobs } = await store.list({ prefix: "events/" });
      const events = [];
      for (const blob of blobs) {
        const match = blob.key.match(/^events\/(\d{4}-\d{2}-\d{2})\//);
        if (!match || Date.parse(match[1] + "T00:00:00Z") < since - 86400000) continue;
        const value = await store.get(blob.key);
        if (!value) continue;
        try {
          const event = JSON.parse(value);
          if (Date.parse(event.at) >= since) events.push(event);
        } catch (_) {}
      }
      events.sort((a, b) => b.at.localeCompare(a.at));
      return json({ ok: true, days, events: events.slice(0, 5000), environment: IS_PREVIEW ? "preview" : "production" });
    }

    return json({ error: "method_not_allowed" }, 405);
  } catch (error) {
    console.error("Analytics function error:", error);
    return json({ error: "server_error" }, 500);
  }
}
