// ============================================================
// Tail Josh connector (Cloudflare Worker, no dependencies).
//
// 1) POST /lead   <- free-play form on tailjosh.com
// 2) POST /whop   <- Whop webhooks (trial started, paid, cancelled...)
// 3) GET  /export?key=ADMIN_KEY  -> CSV of every contact (backup / SMS import)
// 4) POST /resync?key=ADMIN_KEY  -> push every saved contact to the platforms again
//
// Every contact gets two fields that drive who receives what:
//   tj_plan   = free | daily | premium
//   tj_status = lead | trial | active | past_due | canceled
// plus tj_billing = monthly | annual (premium only).
// These are written to SendX (email) and Subtext (SMS), so segments update
// on their own whenever someone signs up, starts a trial, pays, or cancels.
//
// Settings (Cloudflare > Worker > Settings > Variables):
//   WHOP_API_KEY*, WHOP_WEBHOOK_SECRET*,
//   WHOP_DAILY_PRODUCT_ID, WHOP_PREMIUM_PRODUCT_ID, ADMIN_KEY*,
//   META_CAPI_TOKEN*, META_PIXEL_ID (Meta Conversions API: server-side Lead events),
//   SENDX_API_KEY* (email platform; SendX workflows start from segments/tags),
//   SUBTEXT_API_KEY*, SUBTEXT_API_BASE (once Subtext gives API access)
//   (* = add as an encrypted secret)
// KV namespace binding: CONTACTS
// ============================================================

const ALLOWED_ORIGINS = ["https://tailjosh.com", "https://www.tailjosh.com"];
const RANK = { lead: 0, canceled: 1, past_due: 2, trial: 3, active: 4 };

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const cors = corsHeaders(req);
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    try {
      if (url.pathname === "/lead" && req.method === "POST") return await lead(req, env, cors, ctx);
      if (url.pathname === "/whop" && req.method === "POST") return await whop(req, env);
      if (url.pathname === "/export" && req.method === "GET") return await exportCsv(url, env);
      if (url.pathname === "/resync" && req.method === "POST") return await resync(url, env);
      if (url.pathname === "/health") return json({ ok: true });
      return json({ error: "not found" }, 404);
    } catch (e) {
      console.error("TJ error", e && e.stack || e);
      return json({ error: "server error" }, 500, cors);
    }
  },
};

// ---------------- Free-play form ----------------
async function lead(req, env, cors, ctx) {
  const ct = req.headers.get("content-type") || "";
  const f = ct.includes("application/json") ? await req.json() : Object.fromEntries(await req.formData());
  if (f.company) return json({ ok: true }, 200, cors); // honeypot: bots fill hidden fields

  const email = String(f.email || "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "bad email" }, 400, cors);
  if (f.age_21 !== "yes") return json({ error: "21+ only" }, 400, cors);
  const sms = f.sms_consent === "yes";
  const phone = sms ? normPhone(f.phone) : "";

  const prev = (await getContact(env, email)) || {};
  const now = new Date().toISOString();
  const c = {
    ...prev,
    email,
    first_name: clip(f.first_name, 60) || prev.first_name || "",
    phone: phone || prev.phone || "",
    sms_consent: sms || !!prev.sms_consent,
    // Keep proof of consent (TCPA): exact wording, time, IP, page.
    sms_consent_text: sms ? clip(f.sms_consent_text, 600) : prev.sms_consent_text || "",
    sms_consent_at: sms ? now : prev.sms_consent_at || "",
    sms_consent_ip: sms ? req.headers.get("cf-connecting-ip") || "" : prev.sms_consent_ip || "",
    page: clip(f.page, 300) || prev.page || "",
    utm_source: clip(f.utm_source, 100) || prev.utm_source || "",
    utm_medium: clip(f.utm_medium, 100) || prev.utm_medium || "",
    utm_campaign: clip(f.utm_campaign, 100) || prev.utm_campaign || "",
    utm_content: clip(f.utm_content, 100) || prev.utm_content || "",
    // A free-play signup never downgrades a paying member.
    plan: prev.plan || "free",
    status: prev.status || "lead",
    created_at: prev.created_at || now,
    updated_at: now,
  };
  await putContact(env, c);
  const isNew = !prev.email;
  // Tell Meta about the signup from the server too, so ad blockers can't hide it.
  const capi = metaCapiLead(env, req, f, c).catch((e) => console.error("meta capi", e));
  if (ctx && ctx.waitUntil) ctx.waitUntil(capi); else await capi;
  await syncAll(env, c, isNew ? "lead" : null);
  return json({ ok: true }, 200, cors);
}

// ---------------- Meta Conversions API ----------------
// Sends the same Lead the browser pixel sends, with the same event_id, so Meta counts it once
// (browser + server are de-duplicated) but still sees signups from browsers that block the pixel.
// Needs secret META_CAPI_TOKEN (Events Manager > dataset > Settings > Generate access token)
// (META_PIXEL_ID var optional; defaults to the tailjosh.com Pixel). Optional: META_TEST_EVENT_CODE (shows events in Test events tab).
async function metaCapiLead(env, req, f, c) {
  const pixel = env.META_PIXEL_ID || "1617925226753135"; // tailjosh.com Pixel
  if (!env.META_CAPI_TOKEN) return;
  const user_data = {
    em: [await sha256(c.email)],
    external_id: [await sha256(c.email)],
    client_ip_address: req.headers.get("cf-connecting-ip") || undefined,
    client_user_agent: clip(f.user_agent, 500) || req.headers.get("user-agent") || undefined,
  };
  if (c.phone) user_data.ph = [await sha256(c.phone.replace(/\D/g, ""))];
  if (c.first_name) user_data.fn = [await sha256(c.first_name.toLowerCase())];
  if (f.fbp) user_data.fbp = clip(f.fbp, 200);
  if (f.fbc) user_data.fbc = clip(f.fbc, 500);
  const event = {
    event_name: "Lead",
    event_time: Math.floor(Date.now() / 1000),
    action_source: "website",
    event_source_url: clip(f.page, 500) || "https://tailjosh.com/",
    user_data,
    custom_data: { content_name: "free_play" },
  };
  if (f.event_id) event.event_id = clip(f.event_id, 100);
  const body = { data: [event], access_token: env.META_CAPI_TOKEN };
  if (env.META_TEST_EVENT_CODE) body.test_event_code = env.META_TEST_EVENT_CODE;
  const v = env.META_API_VERSION || "v26.0";
  const r = await fetch(`https://graph.facebook.com/${v}/${pixel}/events`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`capi ${r.status} ${await r.text()}`);
}
async function sha256(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(s).trim().toLowerCase()));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------------- Whop webhooks ----------------
async function whop(req, env) {
  const body = await req.text();
  if (!(await verifyWhop(req, body, env.WHOP_WEBHOOK_SECRET))) return json({ error: "bad signature" }, 401);
  const evt = JSON.parse(body);
  const type = evt.type || evt.action || "";
  if (!type.startsWith("membership")) return json({ ok: true, ignored: type });
  const m = evt.data || {};

  const plan = m.product_id === env.WHOP_PREMIUM_PRODUCT_ID || (m.product && m.product.id) === env.WHOP_PREMIUM_PRODUCT_ID
    ? "premium"
    : m.product_id === env.WHOP_DAILY_PRODUCT_ID || (m.product && m.product.id) === env.WHOP_DAILY_PRODUCT_ID
    ? "daily" : null;
  if (!plan) return json({ ok: true, ignored: "other product" });

  let status = mapStatus(m.status);
  if (/deactivated|went_invalid/.test(type) && status !== "past_due") status = "canceled";
  const days = Number(m.billing_period_days) || 0;

  // Whop webhooks don't include the email, so look the member up.
  let email = (m.user && m.user.email) || m.email || "";
  let phone = m.phone_number || "";
  let name = "";
  if (m.member_id && env.WHOP_API_KEY) {
    const r = await fetch(`https://api.whop.com/api/v1/members/${m.member_id}`, {
      headers: { Authorization: `Bearer ${env.WHOP_API_KEY}` },
    });
    if (r.ok) {
      const mem = await r.json();
      email = email || mem.email || "";
      phone = phone || mem.phone_number || "";
      name = mem.display_name || (mem.user && mem.user.name) || "";
    } else console.error("Whop member lookup failed", r.status, await r.text());
  }
  email = String(email).trim().toLowerCase();
  if (!email) { console.error("No email for membership", m.id); return json({ ok: true, warn: "no email" }); }

  const prev = (await getContact(env, email)) || {};
  // Someone with two memberships (e.g. upgraded Daily -> Premium): keep the best one active.
  if (prev.plan === "premium" && plan === "daily" && RANK[prev.status] >= RANK.trial && status === "canceled") {
    return json({ ok: true, kept: "premium" });
  }
  const now = new Date().toISOString();
  const c = {
    ...prev,
    email,
    first_name: prev.first_name || (name || "").split(" ")[0] || "",
    phone: prev.phone || normPhone(phone),
    plan, status,
    billing: plan !== "premium" ? "monthly" : days ? (days >= 360 ? "annual" : "monthly") : prev.billing || "monthly",
    whop_membership_id: m.id || prev.whop_membership_id || "",
    period_end: m.current_period_end || m.renewal_period_end || prev.period_end || "",
    created_at: prev.created_at || now,
    updated_at: now,
  };
  await putContact(env, c);
  const changed = prev.status !== c.status || prev.plan !== c.plan;
  // trial_ending_soon -> "your trial turns paid tomorrow" reminder (SendX tag tj-trial_ending).
  const enroll = /trial_ending_soon/.test(type) ? "trial_ending" : changed ? c.status : null;
  await syncAll(env, c, enroll);
  return json({ ok: true, plan, status });
}

function mapStatus(s) {
  switch (s) {
    case "trialing": return "trial";
    case "active": case "completed": return "active";
    case "past_due": case "unresolved": return "past_due";
    case "canceled": case "cancelled": case "expired": return "canceled";
    default: return "active";
  }
}

// Standard Webhooks signature (headers webhook-id / webhook-timestamp / webhook-signature).
async function verifyWhop(req, body, secret) {
  if (!secret) return false;
  const id = req.headers.get("webhook-id"), ts = req.headers.get("webhook-timestamp"), sigs = req.headers.get("webhook-signature");
  if (!id || !ts || !sigs) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 600) return false;
  const keyBytes = secret.startsWith("whsec_") ? b64decode(secret.slice(6)) : new TextEncoder().encode(secret);
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`));
  const expected = b64encode(new Uint8Array(mac));
  return sigs.split(" ").some((s) => s.split(",")[1] === expected);
}

// ---------------- Sync to email + SMS ----------------
async function syncAll(env, c, enrollFor) {
  const results = await Promise.allSettled([syncSendx(env, c, enrollFor), syncSms(env, c)]);
  results.forEach((r) => r.status === "rejected" && console.error("sync failed", r.reason));
}

// SendX (email platform). "Identify" is an upsert by email; custom fields are matched by name.
// Segments in SendX filter on tj_plan / tj_status. A one-off tag (tj-lead, tj-trial, tj-canceled...)
// is added on each status change so SendX automations can start on "tag added".
async function syncSendx(env, c, enrollFor) {
  if (!env.SENDX_API_KEY) return;
  const tags = [];
  if (enrollFor) tags.push(`tj-${c.plan !== "free" ? c.plan + "-" : ""}${enrollFor}`, `tj-${enrollFor}`);
  const r = await fetch("https://api.sendx.io/api/v1/rest/contact/identify", {
    method: "POST",
    headers: { "X-Team-ApiKey": env.SENDX_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: c.email,
      firstName: c.first_name || "",
      customFields: { tj_plan: c.plan, tj_status: c.status, tj_billing: c.billing || "", phone: c.phone || "" },
      tags: [...new Set(tags)],
    }),
  });
  if (!r.ok) throw new Error(`sendx ${r.status} ${await r.text()}`);
}

// POST /resync?key=ADMIN_KEY : push every saved contact to the email/SMS platforms again
// (used after switching platforms or after an outage). No automations are triggered.
async function resync(url, env) {
  if (!env.ADMIN_KEY || url.searchParams.get("key") !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
  let cursor, ok = 0, failed = 0;
  do {
    const page = await env.CONTACTS.list({ prefix: "c:", cursor });
    for (const k of page.keys) {
      const c = await env.CONTACTS.get(k.name, "json");
      if (!c) continue;
      const res = await Promise.allSettled([syncSendx(env, c, null), syncSms(env, c)]);
      res.some((x) => x.status === "rejected") ? failed++ : ok++;
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return json({ ok, failed });
}

// Subtext: fill in once they turn on API access (they manage subscribers + tags by API).
// Until then every contact with SMS consent is in /export for a CSV import.
async function syncSms(env, c) {
  if (!env.SUBTEXT_API_KEY || !env.SUBTEXT_API_BASE || !c.phone || !c.sms_consent) return;
  const r = await fetch(`${env.SUBTEXT_API_BASE}/subscribers`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.SUBTEXT_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      phone_number: c.phone, first_name: c.first_name, email: c.email,
      tags: [`plan:${c.plan}`, `status:${c.status}`, c.billing ? `billing:${c.billing}` : ""].filter(Boolean),
    }),
  });
  if (!r.ok) throw new Error(`subtext ${r.status} ${await r.text()}`);
}

// ---------------- Export ----------------
async function exportCsv(url, env) {
  if (!env.ADMIN_KEY || url.searchParams.get("key") !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
  const cols = ["email", "first_name", "phone", "sms_consent", "sms_consent_at", "plan", "status", "billing", "utm_source", "utm_campaign", "created_at", "updated_at"];
  const rows = [cols.join(",")];
  let cursor;
  do {
    const page = await env.CONTACTS.list({ prefix: "c:", cursor });
    for (const k of page.keys) {
      const c = await env.CONTACTS.get(k.name, "json");
      if (c) rows.push(cols.map((x) => `"${String(c[x] ?? "").replace(/"/g, '""')}"`).join(","));
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return new Response(rows.join("\n"), { headers: { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=tailjosh-contacts.csv" } });
}

// ---------------- helpers ----------------
const getContact = (env, email) => env.CONTACTS.get(`c:${email}`, "json");
const putContact = (env, c) => env.CONTACTS.put(`c:${c.email}`, JSON.stringify(c));
function normPhone(p) {
  const d = String(p || "").replace(/\D/g, "");
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d[0] === "1") return `+${d}`;
  return d ? `+${d}` : "";
}
const clip = (s, n) => String(s || "").trim().slice(0, n);
function safeJson(s) { try { return JSON.parse(s || ""); } catch { return null; } }
function corsHeaders(req) {
  const o = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(o) ? o : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}
function json(o, status = 200, extra = {}) {
  return new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", ...extra } });
}
function b64decode(s) { return Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0)); }
function b64encode(u8) { let s = ""; u8.forEach((b) => (s += String.fromCharCode(b))); return btoa(s); }
