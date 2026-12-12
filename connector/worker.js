// ============================================================
// Tail Josh connector (Cloudflare Worker, no dependencies).
//
// 1) POST /lead   <- free-play form on tailjosh.com
// 2) POST /whop   <- Whop webhooks (trial started, paid, cancelled...)
// 3) GET  /export?key=ADMIN_KEY  -> CSV of every contact (backup / SMS import)
// 4) POST /resync?key=ADMIN_KEY  -> push every saved contact to the platforms again
// 5) GET  /post                  -> Josh's "post a play" page (bookmark it on your phone)
//    POST /post                  -> one play goes to the Whop chat (phone alert) AND a SendX email
//                                   to the right segment: daily = all paid (Play of the day + Premium), premium = Premium only
// 7) GET  /members              -> Josh's private list of every lead and member (admin key on the page)
//    POST /members {key}          -> the data for that page, from KV
// 6) POST /cfg                   -> admin-only: save a setting in KV (Whop chat webhook URLs, SendX ids)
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
    if (req.method === "OPTIONS") return new Response(null, { headers: url.pathname === "/cfg" ? OPEN_CORS : cors });
    try {
      if (url.pathname === "/lead" && req.method === "POST") return await lead(req, env, cors, ctx);
      if (url.pathname === "/whop" && req.method === "POST") return await whop(req, env);
      if (url.pathname === "/export" && req.method === "GET") return await exportCsv(url, env);
      if (url.pathname === "/resync" && req.method === "POST") return await resync(url, env);
      if (url.pathname === "/post" && req.method === "GET") return new Response(POST_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } });
      if (url.pathname === "/post" && req.method === "POST") return await postPlay(req, env);
      if (url.pathname === "/cfg" && req.method === "POST") return await setCfg(req, env);
      if (url.pathname === "/members" && req.method === "GET") return new Response(MEMBERS_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex", "Cache-Control": "no-store" } });
      if (url.pathname === "/members" && req.method === "POST") return await members(req, env);
      if (url.pathname === "/test-sync" && req.method === "POST") return await testSync(req, url, env);
      if (url.pathname === "/alert-test" && req.method === "POST") return await alertTest(req, env);
      if (url.pathname === "/catchup-test" && req.method === "POST") return await catchupTest(req, env);
      if (url.pathname === "/free-today" && req.method === "POST") return await freeToday(req, env);
      if (url.pathname === "/free-catchup-test" && req.method === "POST") return await freeCatchupTest(req, env);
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

  // Ad clicks carry utm_* + fbclid in the landing URL. The site also sends them as fields, but some
  // in-app browsers (Instagram/Facebook) lose them, so fall back to the page URL itself.
  let q = new URLSearchParams();
  try { q = new URL(String(f.page || "")).searchParams; } catch { /* no page */ }
  for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid"]) if (!f[k] && q.get(k)) f[k] = q.get(k);
  if (!f.fbc && f.fbclid) f.fbc = `fb.1.${Date.now()}.${clip(f.fbclid, 400)}`;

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
    utm_term: clip(f.utm_term, 100) || prev.utm_term || "",
    fbclid: clip(f.fbclid, 400) || prev.fbclid || "",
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
  if (isNew) {
    const a = alertOwner(env, c, "lead").catch((e) => console.error("alert", e));
    if (ctx && ctx.waitUntil) ctx.waitUntil(a); else await a;
    // Late free signup: send them today's free-list email(s) (free play or Premium nudge) they missed.
    if (c.status === "lead") {
      const fc = freeCatchUp(env, c).catch((e) => console.error("free catchup", e));
      if (ctx && ctx.waitUntil) ctx.waitUntil(fc); else await fc;
    }
  }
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
  if (changed) await alertOwner(env, c, c.status).catch((e) => console.error("alert", e));
  // Late joiner: new access on a day plays already went out -> email them today's plays.
  const PAID = ["trial", "active"];
  if (changed && PAID.includes(c.status) && !(prev.plan === c.plan && PAID.includes(prev.status)))
    await catchUp(env, c).catch((e) => console.error("catchup", e));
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
  const identify = async (t) => {
    const r = await fetch("https://api.sendx.io/api/v1/rest/contact/identify", {
      method: "POST",
      headers: { "X-Team-ApiKey": env.SENDX_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: c.email,
        firstName: c.first_name || "",
        customFields: { tj_plan: c.plan, tj_status: c.status, tj_billing: c.billing || "", phone: c.phone || "" },
        tags: t,
      }),
    });
    if (!r.ok) throw new Error(`sendx ${r.status} ${await r.text()}`);
  };
  // One tag per call: when two tags arrived in one call, SendX only started one "tag added"
  // workflow (a Premium member never entered "Member: Premium"). Plan tag goes first.
  const uniq = [...new Set(tags)];
  if (!uniq.length) return identify([]);
  for (const t of uniq) await identify([t]);
}

// POST /members {key}: every saved contact for Josh's private members page. Nothing is public.
async function members(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "Wrong key" }, 403);
  const out = [];
  let cursor;
  do {
    const page = await env.CONTACTS.list({ prefix: "c:", cursor });
    for (const k of page.keys) {
      const c = await env.CONTACTS.get(k.name, "json");
      if (!c) continue;
      out.push({
        name: c.first_name || "", email: c.email, phone: !!c.phone, sms: !!c.sms_consent,
        plan: c.plan || "free", status: c.status || "lead", billing: c.billing || "",
        source: [c.utm_source, c.utm_content || c.utm_campaign, c.utm_term].filter(Boolean).join(" / "),
        created: c.created_at || "", updated: c.updated_at || "", renews: c.period_end || "",
      });
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  out.sort((a, z) => (z.created || "").localeCompare(a.created || ""));
  return json({ ok: true, members: out });
}

// POST /test-sync?key=ADMIN_KEY {email, first_name, plan, status}: admin-only check that a status
// change reaches SendX and starts the right workflow. Writes nothing to KV.
async function testSync(req, url, env) {
  if (!env.ADMIN_KEY || url.searchParams.get("key") !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
  const f = await req.json();
  const c = { email: String(f.email || "").toLowerCase(), first_name: f.first_name || "", plan: f.plan || "free", status: f.status || "lead", billing: f.billing || "" };
  await syncSendx(env, c, c.status);
  return json({ ok: true, synced: c });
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
  const cols = ["email", "first_name", "phone", "sms_consent", "sms_consent_at", "plan", "status", "billing", "utm_source", "utm_campaign", "utm_content", "utm_term", "created_at", "updated_at"];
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

// ---------------- Owner alerts: an email to Josh on every signup / status change ----------------
// Sent as a one-recipient SendX campaign to the "Test inbox (Carson)" segment (cfg test_seg,
// or cfg alert_seg to point it somewhere else). Plain and easy to scan: who, what, when, what happens next.
const PLAN_NAME = { daily: "Play of the day", premium: "Premium", free: "Free play of the week" };
const MEMBERS_URL = "https://tailjosh-connector.carsonpeters77.workers.dev/members";
function alertContent(c, kind) {
  const plan = PLAN_NAME[c.plan] || "Free play of the week";
  const annual = c.plan === "premium" && c.billing === "annual";
  const price = c.plan === "premium" ? (annual ? "$349/yr" : "$49.99/mo") : c.plan === "daily" ? "$30/mo" : "free";
  const who = c.first_name || c.email.split("@")[0];
  const fmt = (d) => new Date(d).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " PT";
  const day = (d) => new Date(d).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric" });
  const plays = c.plan === "premium" ? "Premium plays + the Play of the day" : "the Play of the day";
  const map = {
    lead: { emoji: "🆕", subject: `New free signup: ${who} joined the Free play of the week`,
      head: `${who} signed up for the Free play of the week.`,
      next: ["They're on your Free play list (they get every weekly free play by email).",
        "Their welcome email just went out (5 welcome emails over 7 days).",
        Date.now() < Date.parse("2027-01-01T08:00:00Z") ? "Christmas sale emails go out on day 2 and day 8, and stop if they buy." : "",
        "They're not in the Whop app unless they tap \"Join free in the app\"."].filter(Boolean) },
    trial: { emoji: "🎉", subject: `New ${plan} trial: ${who}${annual ? " (annual)" : ""}`,
      head: `${who} started a 3-day free trial of ${plan} (${price} after the trial).`,
      next: ["Their trial welcome email just went out, with the 3 steps to get the Whop app.",
        `They now get ${plays} in the Whop app + by email.`,
        c.period_end ? `Trial turns paid on ${day(c.period_end)} unless they cancel. They get a reminder the day before.` : "Trial turns paid after 3 days unless they cancel. They get a reminder the day before."] },
    active: { emoji: "💰", subject: `${who} is now a PAID ${plan} member (${price})`,
      head: `${who} is now paying for ${plan} (${price}).`,
      next: [`Their ${plan} member emails are running (tips, no upsells).`,
        `They keep getting ${plays} in the Whop app + by email.`,
        c.plan === "daily" ? "Every few weeks they get a friendly nudge to try Premium." : annual ? "They're on the yearly plan." : "They get one nudge toward the yearly plan."].filter(Boolean) },
    past_due: { emoji: "⚠️", subject: `Card failed: ${who} (${plan})`,
      head: `${who}'s ${plan} payment failed.`,
      next: ["The card-failed emails are going out (3 emails with the update-card link).", "Whop retries the card automatically."] },
    canceled: { emoji: "❌", subject: `Cancelled: ${who} (${plan})`,
      head: `${who} cancelled ${plan}.`,
      next: ["They lose access in Whop at the end of what they paid for.", "The win-back emails are going out (they stay on your email list)."] },
  };
  const a = map[kind];
  if (!a) return null;
  const src = [c.utm_source, c.utm_campaign, c.utm_content].filter(Boolean).join(" / ");
  const rows = [["Name", c.first_name || "(no name given)"], ["Email", c.email], ["Plan", `${plan} (${price})`], ["When", fmt(c.updated_at || Date.now())], src ? ["Came from", src] : null].filter(Boolean);
  const esc = (x) => String(x).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#f6f5f2;font-family:-apple-system,Segoe UI,Arial,sans-serif;color:#111">
<div style="max-width:520px;margin:0 auto;padding:24px 16px">
<p style="font-size:20px;font-weight:700;margin:0 0 16px">${a.emoji} ${esc(a.head)}</p>
<table style="width:100%;background:#fff;border-radius:10px;border:1px solid #e6e2d8;border-collapse:separate;padding:8px 12px;font-size:15px">
${rows.map(([k, v]) => `<tr><td style="color:#777;padding:6px 8px 6px 0;width:90px">${k}</td><td style="padding:6px 0;font-weight:600">${esc(v)}</td></tr>`).join("")}
</table>
<p style="font-weight:700;margin:20px 0 8px">What happens automatically</p>
<ul style="margin:0;padding-left:20px;font-size:15px;line-height:1.5">${a.next.map((x) => `<li style="margin-bottom:6px">${esc(x)}</li>`).join("")}</ul>
<p style="margin:24px 0"><a href="${MEMBERS_URL}" style="background:#ffb238;color:#111;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:10px;display:inline-block">View them on your Members page</a></p>
<p style="color:#999;font-size:12px">Only you get this alert. Tail Josh</p></div></body></html>`;
  return { subject: `${a.emoji} ${a.subject}`, html };
}
async function alertOwner(env, c, kind) {
  const msg = alertContent(c, kind);
  if (!msg || !env.SENDX_API_KEY) return { email: "skipped" };
  const seg = (await cfg(env, "alert_seg")) || (await cfg(env, "test_seg"));
  const sender = await senderId(env);
  if (!seg || !sender) return { email: "no segment/sender" };
  const r = await fetch("https://api.sendx.io/api/v1/rest/campaign", {
    method: "POST", headers: { "X-Team-ApiKey": env.SENDX_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ name: `ALERT ${kind} ${c.email} ${new Date().toISOString()}`, subject: msg.subject, sender,
      previewText: "Tap to see who and what happens next.", htmlCode: msg.html, scheduleType: 1, includedSegments: [seg] }) });
  return { email: r.ok ? "sent" : `failed ${r.status}: ${(await r.text()).slice(0, 200)}` };
}
async function alertTest(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
  const c = { first_name: "Test", email: "test@example.com", plan: b.plan || "free", billing: b.billing || "monthly",
    utm_source: "facebook", utm_campaign: "test alert", updated_at: new Date().toISOString(),
    period_end: new Date(Date.now() + 3 * 864e5).toISOString() };
  if (b.preview) return new Response(alertContent(c, b.kind || "lead").html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  return json({ ok: true, ...(await alertOwner(env, c, b.kind || "lead")) });
}

// ---------------- Post a play (one step: Whop chat + email) ----------------
const OPEN_CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
const CFG_KEYS = ["hook_daily", "hook_premium", "hook_free", "seg_daily", "seg_premium", "seg_free", "sender", "test_seg", "alert_seg"];
const CFG_DEFAULTS = { seg_daily: "oyjLvv07F9znnR0l9B60OA", seg_premium: "CcS3MpRgaxch34WixFUKnE", seg_free: "su8QcFuwNLTjhC3m8bYnwx" }; // SendX "Daily plays (trial + paid)"
const cfg = async (env, k) => (await env.CONTACTS.get(`cfg:${k}`)) || CFG_DEFAULTS[k] || "";

async function setCfg(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403, OPEN_CORS);
  if (!CFG_KEYS.includes(b.name) || !b.value) return json({ error: "bad setting" }, 400, OPEN_CORS);
  await env.CONTACTS.put(`cfg:${b.name}`, String(b.value).trim());
  return json({ ok: true, saved: b.name }, 200, OPEN_CORS);
}

async function postPlay(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "Wrong key" }, 403);
  const tier = b.tier === "premium" ? "premium" : b.tier === "free" ? "free" : "daily";
  // Structured plays -> one clean line each: "🏒 Red Wings ML (-115) · 1u · 7 PM ET"
  const lines = Array.isArray(b.plays) ? b.plays.slice(0, 10).map(playLine).filter(Boolean) : [];
  const play = lines.length ? lines.join("\n") : clip(b.play, 1500);
  const note = clip(b.why || b.note, 1500);
  // Josh's notes: a lean, not an official play (no units). Can be sent on its own.
  const lean = clip(b.lean, 1500).trim();
  if (!play && !lean) return json({ error: "Type the play first" }, 400);
  const test = b.test === true;
  const label = tier === "premium" ? "Premium play" : tier === "free" ? "Free play of the week" : "Play of the day";
  const out = {};

  // 1) Whop chat -> push alert in the Whop app (access follows Whop membership automatically)
  const hook = await cfg(env, `hook_${tier}`);
  if (!hook) out.whop = "no webhook saved";
  else {
    const r = await fetch(hook, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: chatText(label, play, note, test, tier, lean) }) });
    out.whop = r.ok ? "posted" : `failed ${r.status}`;
  }

  // 2) Email via SendX campaign, sent now, to the tier's segment
  const seg = await cfg(env, test ? "test_seg" : `seg_${tier}`);
  const sender = await senderId(env);
  if (!env.SENDX_API_KEY || !sender) out.email = "SendX not set up";
  else if (!seg) out.email = "no segment saved";
  else {
    const when = new Date().toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    const first = (play || "").split("\n")[0].replace(/^\S+\s/, (m) => (/[A-Za-z0-9]/.test(m) ? m : ""));
    const subject = clip(b.subject, 200) || (play
      ? `${test ? "TEST " : ""}${label}: ${first.slice(0, 80)}${lines.length > 1 ? ` +${lines.length - 1} more` : ""}${lean ? " + Josh's notes" : ""}`
      : `${test ? "TEST " : ""}Josh's notes: ${lean.slice(0, 70)}${lean.length > 70 ? "..." : ""}`);
    const body = {
      name: `${test ? "TEST " : ""}${label} ${new Date().toISOString()}`,
      subject, sender, previewText: `${when} ET. Bet size inside.`,
      htmlCode: playEmail(label, play, note, when, tier, lean), scheduleType: 1,
    };
    body.includedSegments = [seg];
    {
      const r = await fetch("https://api.sendx.io/api/v1/rest/campaign", {
        method: "POST", headers: { "X-Team-ApiKey": env.SENDX_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const t = await r.text();
      out.email = r.ok ? "sent" : `failed ${r.status}: ${t.slice(0, 300)}`;
      if (r.ok && tier === "free" && !test)
        await saveFreeEmail(env, { subject, preview: body.previewText, html: body.htmlCode }).catch((e) => console.error("saveFree", e));
    }
  }
  if (!test && tier !== "free") await saveToday(env, tier, { label, play, note, lean }).catch((e) => console.error("saveToday", e));
  const ok = out.whop === "posted" && out.email === "sent";
  return json({ ok, tier, ...out }, ok ? 200 : 207);
}

// SendX REST wants the encrypted sender id (sender_xxx). Look it up once by email and cache it.
const SPORT_EMOJI = { nfl: "🏈", ncaaf: "🏈", nba: "🏀", ncaab: "🏀", wnba: "🏀", nhl: "🏒", mlb: "⚾", soccer: "⚽", ufc: "🥊", tennis: "🎾", golf: "⛳", other: "🎯" };
function playLine(x) {
  if (!x || typeof x !== "object") return "";
  const pick = clip(x.pick, 200).trim();
  if (!pick) return "";
  const emoji = SPORT_EMOJI[String(x.sport || "").toLowerCase()] || "🎯";
  let odds = clip(x.odds, 12).trim();
  if (/^\d+$/.test(odds)) odds = "+" + odds; // "115" -> "+115"
  const units = clip(x.units, 8).trim().replace(/u(nits?)?$/i, "");
  const time = clip(x.time, 40).trim();
  return [`${emoji} ${pick}${odds ? ` (${odds})` : ""}`, units ? `${units}u` : "", time].filter(Boolean).join(" · ");
}
function chatText(label, play, note, test, tier, lean) {
  const day = new Date().toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
  const upsell = tier === "free" ? "\n\nWant a play like this every day? Play of the day and Premium start with 3 days free: tailjosh.com/#plans" : "";
  const notes = lean ? `${play ? "\n\n" : ""}📝 JOSH'S NOTES (a lean, not a play)\n${lean}` : "";
  const head = play ? label.toUpperCase() : "📝 JOSH'S NOTES (a lean, not a play)";
  return `${test ? "TEST (ignore) · " : ""}${head} · ${day}\n\n${play || ""}${play && note ? `\n\nWhy: ${note}` : ""}${play ? notes : lean}${upsell}\n\n21+ · Bet only what you can afford to lose.`;
}

async function senderId(env) {
  let s = await cfg(env, "sender");
  if (s.startsWith("sender_") || !env.SENDX_API_KEY) return s;
  const r = await fetch("https://api.sendx.io/api/v1/rest/sender", { headers: { "X-Team-ApiKey": env.SENDX_API_KEY } });
  const list = r.ok ? await r.json() : [];
  const hit = (Array.isArray(list) ? list : list.data || []).find((x) => String(x.email).toLowerCase() === "support@tailjosh.com");
  if (hit && hit.id) { s = String(hit.id); if (!s.startsWith("sender_")) s = `sender_${s}`; await env.CONTACTS.put("cfg:sender", s); }
  return s;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nl = (s) => esc(s).replace(/\n/g, "<br>");
const APP_IOS = "https://apps.apple.com/us/app/whop/id1600181492";
const APP_ANDROID = "https://play.google.com/store/apps/details?id=com.whop.whopapp";
const FREE_JOIN = "https://whop.com/tailjosh-com/weekly-free-play/";
// ---------------- Late-joiner catch-up ----------------
// Each real Play of the day / Premium post is kept for the day (ET). Someone who starts a trial or
// pays after that gets one email with everything their tier already got today.
const etDay = (d = new Date()) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
async function saveToday(env, tier, post) {
  const day = etDay();
  const key = `today:${tier}`;
  const cur = (await env.CONTACTS.get(key, "json")) || {};
  const posts = cur.day === day ? cur.posts || [] : [];
  posts.push({ ...post, at: new Date().toISOString() });
  await env.CONTACTS.put(key, JSON.stringify({ day, posts: posts.slice(-10) }), { expirationTtl: 2 * 86400 });
}
async function todaysPosts(env, plan) {
  const day = etDay();
  const tiers = plan === "premium" ? ["daily", "premium"] : ["daily"];
  const all = [];
  for (const t of tiers) {
    const cur = (await env.CONTACTS.get(`today:${t}`, "json")) || {};
    if (cur.day === day) for (const p of cur.posts || []) all.push({ ...p, tier: t });
  }
  return all.sort((a, b) => String(a.at).localeCompare(String(b.at)));
}
function catchupEmail(c, posts) {
  const p = 'style="margin:0 0 16px;line-height:24px;color:#222;font-size:16px"';
  const a = 'style="color:#1a0dab"';
  const chat = c.plan === "premium" ? "Premium plays" : "Play of the day";
  const name = c.first_name ? ` ${esc(c.first_name)}` : "";
  const blocks = posts.map((x) => {
    const when = new Date(x.at).toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
    return `<p style="margin:0 0 6px;color:#777;font-size:13px">${esc(x.label)} · sent ${esc(when)} ET</p>
${x.play ? `<p style="margin:0 0 10px;font-size:17px;line-height:26px;font-weight:700;color:#111">${nl(x.play)}</p>` : ""}
${x.play && x.note ? `<p ${p}><b>Why:</b> ${nl(x.note)}</p>` : ""}
${x.lean ? `<p style="margin:0 0 14px;line-height:22px;color:#222;font-size:15px"><b>My notes (a lean, not a play):</b> ${nl(x.lean)}</p>` : ""}`;
  }).join("\n");
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#ffffff"><div style="background:#ffffff;max-width:560px;margin:0 auto;padding:24px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif">
<p ${p}>Hey${name}, welcome in!</p>
<p ${p}>You joined after today's ${posts.length > 1 ? "plays" : "play"} went out, so here ${posts.length > 1 ? "they are" : "it is"}. You didn't miss anything.</p>
${blocks}
<p style="margin:0 0 14px;line-height:22px;color:#222;font-size:15px"><b>From now on, get every play as a phone notification:</b> open the Whop app (<a ${a} href="${APP_IOS}">iPhone</a> · <a ${a} href="${APP_ANDROID}">Android</a>), sign in with this same email, open Tail Josh &gt; <b>${chat}</b>, tap the bell and pick Everything. Today's plays are in that chat too.</p>
<p ${p}>Josh</p>
<p style="margin:24px 0 0;line-height:18px;color:#888;font-size:12px">21+. Picks are my opinion, not a guarantee. Bet only what you can afford to lose. If you or someone you know has a gambling problem, call 1-800-GAMBLER.<br>Tail Josh · tailjosh.com · {{.Address}}<br><a href="{{.GlobalUnsubscribeLink}}" style="color:#888">Unsubscribe</a></p>
</div></body></html>`;
  return { subject: `Today's ${posts.length > 1 ? "plays" : "play"}, since you just joined`, html };
}
// SendX REST can only send campaigns to lists/tags/segments, so give this one person a one-time tag.
async function catchUp(env, c, force) {
  const posts = await todaysPosts(env, c.plan);
  if (!posts.length) return { catchup: "nothing posted today" };
  if (!force && pastCutoff()) return { catchup: "after 7 PM PT cutoff" };
  const sentKey = `cu:${etDay()}:${c.email}:${c.plan}`;
  if (!force && (await env.CONTACTS.get(sentKey))) return { catchup: "already sent" };
  const msg = catchupEmail(c, posts);
  const res = await sendToOne(env, c, { name: `CATCHUP ${c.plan} ${c.email} ${new Date().toISOString()}`,
    subject: msg.subject, preview: "Here's what went out earlier today.", html: msg.html });
  if (res !== "sent") return { catchup: res };
  await env.CONTACTS.put(sentKey, "1", { expirationTtl: 2 * 86400 });
  return { catchup: "sent", posts: posts.length };
}
// Catch-up cutoff (Carson): the last games usually start around 7 PM PT, so nobody who joins
// at or after 7 PM Pacific gets that day's catch-up email (paid or free).
function pastCutoff() {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return h >= 19;
}
// Send one email to one person now. SendX REST can only send campaigns to lists/tags/segments,
// so the person gets a one-time tag. (Single-recipient REST sends have not been held for review.)
async function sendToOne(env, c, m) {
  const sender = await senderId(env);
  if (!env.SENDX_API_KEY || !sender) return "SendX not set up";
  const H = { "X-Team-ApiKey": env.SENDX_API_KEY, "Content-Type": "application/json" };
  const tagName = `tj-1x-${etDay().replace(/-/g, "")}-${crypto.randomUUID().slice(0, 8)}`;
  const tr = await fetch("https://api.sendx.io/api/v1/rest/tag", { method: "POST", headers: H, body: JSON.stringify({ name: tagName }) });
  const tag = tr.ok ? await tr.json() : null;
  const tagId = tag && (tag.id || (tag.data && tag.data.id));
  if (!tagId) return `tag failed ${tr.status}`;
  const ir = await fetch("https://api.sendx.io/api/v1/rest/contact/identify", { method: "POST", headers: H,
    body: JSON.stringify({ email: c.email, firstName: c.first_name || "", tags: [tagName] }) });
  if (!ir.ok) return `identify failed ${ir.status}`;
  // SendX applies the tag a moment after identify returns; sending right away can hit "zero contacts".
  await new Promise((res) => setTimeout(res, 6000));
  const r = await fetch("https://api.sendx.io/api/v1/rest/campaign", { method: "POST", headers: H,
    body: JSON.stringify({ name: m.name, subject: m.subject, sender, previewText: m.preview || "", htmlCode: m.html, scheduleType: 1, includedTags: [tagId] }) });
  if (!r.ok) return `failed ${r.status}: ${(await r.text()).slice(0, 200)}`;
  return "sent";
}

// Free-list emails sent today (from /post free, or registered with /free-today for emails sent in the SendX UI).
async function saveFreeEmail(env, m) {
  const day = etDay();
  const cur = (await env.CONTACTS.get("today:freemail", "json")) || {};
  const emails = cur.day === day ? cur.emails || [] : [];
  emails.push({ subject: clip(m.subject, 200), preview: clip(m.preview, 200), html: String(m.html || "").slice(0, 60000), at: new Date().toISOString() });
  await env.CONTACTS.put("today:freemail", JSON.stringify({ day, emails: emails.slice(-5) }), { expirationTtl: 2 * 86400 });
}
async function freeCatchUp(env, c, force) {
  const cur = (await env.CONTACTS.get("today:freemail", "json")) || {};
  const emails = cur.day === etDay() ? cur.emails || [] : [];
  if (!emails.length) return { free_catchup: "nothing sent to the free list today" };
  if (!force && pastCutoff()) return { free_catchup: "after 7 PM PT cutoff" };
  const out = [];
  for (let i = 0; i < emails.length; i++) {
    const k = `fc:${etDay()}:${c.email}:${i}`;
    if (!force && (await env.CONTACTS.get(k))) { out.push("already sent"); continue; }
    const e = emails[i];
    const res = await sendToOne(env, c, { name: `FREE CATCHUP ${c.email} ${new Date().toISOString()}`, subject: e.subject, preview: e.preview, html: e.html });
    if (res === "sent" && !force) await env.CONTACTS.put(k, "1", { expirationTtl: 2 * 86400 });
    out.push(res);
  }
  return { free_catchup: out };
}
// POST /free-today {key, subject, preview, html} registers a free-list email sent from the SendX UI today.
// {key, list:true} shows today's list; {key, clear:true} empties it.
async function freeToday(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
  if (b.clear) { await env.CONTACTS.delete("today:freemail"); return json({ ok: true, cleared: true }); }
  if (!b.list) {
    if (!b.subject || !b.html) return json({ error: "subject and html needed" }, 400);
    await saveFreeEmail(env, b);
  }
  const cur = (await env.CONTACTS.get("today:freemail", "json")) || {};
  return json({ ok: true, day: cur.day, emails: (cur.emails || []).map((e) => ({ subject: e.subject, at: e.at })) });
}
// POST /free-catchup-test {key, first_name?, email?}: send today's free-list email(s) to one address (default Carson's test inbox).
async function freeCatchupTest(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
  const c = { first_name: b.first_name || "Test", email: String(b.email || "carsonpeters77@gmail.com").toLowerCase(), plan: "free" };
  return json({ ok: true, ...(await freeCatchUp(env, c, true)) });
}
// POST /catchup-test {key, plan, preview?, email?}: preview the email, or send it to one address (default Carson's test inbox).
async function catchupTest(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
  const plan = b.plan === "premium" ? "premium" : "daily";
  const c = { first_name: b.first_name || "Test", email: String(b.email || "carsonpeters77@gmail.com").toLowerCase(), plan };
  let posts = await todaysPosts(env, plan);
  if (!posts.length || b.sample) posts = [{ label: "Play of the day", tier: "daily", at: new Date().toISOString(),
    play: "🥊 Oliveira vs Lopes OVER 2.5 rounds (+108)", note: "Sample play for the preview." }];
  if (b.preview) return new Response(catchupEmail(c, posts).html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  return json({ ok: true, ...(await catchUp(env, c, true)) });
}

function playEmail(label, play, note, when, tier, lean) {
  const p = 'style="margin:0 0 16px;line-height:24px;color:#222;font-size:16px"';
  const chat = tier === "premium" ? "Premium plays" : tier === "free" ? "Free play of the week" : "Play of the day";
  const a = 'style="color:#1a0dab"';
  const app = tier === "free"
    ? `<b>Get the next one as a phone notification (free):</b> download the Whop app (<a ${a} href="${APP_IOS}">iPhone</a> · <a ${a} href="${APP_ANDROID}">Android</a>), then <a ${a} href="${FREE_JOIN}">join the free play here</a> with this same email and turn notifications to Everything.`
    : `<b>Get it as a phone notification:</b> open the Whop app (<a ${a} href="${APP_IOS}">iPhone</a> · <a ${a} href="${APP_ANDROID}">Android</a>), sign in with this same email, open Tail Josh &gt; <b>${chat}</b>, tap the bell and pick Everything.`;
  const upsell = tier === "free"
    ? `<p ${p}>Want a play like this every day? Play of the day and Premium both start with 3 days free. <a ${a} href="https://tailjosh.com/#plans">See the plans</a>.</p>` : "";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#ffffff"><div style="background:#ffffff;max-width:560px;margin:0 auto;padding:24px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif">
<p style="margin:0 0 6px;color:#777;font-size:13px">${esc(label)} · ${esc(when)} ET</p>
${play ? `<p style="margin:0 0 14px;font-size:17px;line-height:26px;font-weight:700;color:#111">${nl(play)}</p>` : ""}
${play && note ? `<p ${p}><b>Why:</b> ${nl(note)}</p>` : ""}
${lean ? `<p style="margin:0 0 14px;line-height:22px;color:#222;font-size:15px"><b>My notes (a lean, not a play):</b> ${nl(lean)}</p>` : ""}
${upsell}
<p style="margin:0 0 14px;line-height:22px;color:#222;font-size:15px">${app}</p>
<p ${p}>Josh</p>
<p style="margin:24px 0 0;line-height:18px;color:#888;font-size:12px">21+. Picks are my opinion, not a guarantee. Bet only what you can afford to lose. If you or someone you know has a gambling problem, call 1-800-GAMBLER.<br>Tail Josh · tailjosh.com · {{.Address}}<br><a href="{{.GlobalUnsubscribeLink}}" style="color:#888">Unsubscribe</a></p>
</div></body></html>`;
}

const POST_PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Post a play · Tail Josh</title><style>
*{box-sizing:border-box}body{margin:0;background:#0b0b0f;color:#f4f1ea;font:16px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
main{max-width:520px;margin:0 auto;padding:22px 16px 60px}h1{font-size:26px;margin:0 0 4px}p{color:#b8b2a6;margin:0 0 18px}
label{display:block;font-weight:600;margin:14px 0 6px}textarea,input,select{width:100%;font:inherit;font-size:16px;padding:12px;border-radius:10px;border:1px solid #333;background:#16161d;color:#fff}
textarea{min-height:80px}.seg{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}.seg button{padding:14px;border-radius:10px;border:1px solid #333;background:#16161d;color:#fff;font:inherit;font-weight:600}
.seg button.on{background:#ffb238;color:#111;border-color:#ffb238}.btn{margin-top:20px;width:100%;padding:16px;border:0;border-radius:12px;background:#ffb238;color:#111;font:inherit;font-weight:800;font-size:18px}
.card{border:1px solid #2a2a33;border-radius:12px;padding:12px;margin-top:12px;background:#111118}.row{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}.row label{margin-top:8px;font-size:13px;color:#b8b2a6}
.add{background:none;border:1px dashed #444;color:#ddd;border-radius:10px;padding:10px;width:100%;margin-top:10px;font:inherit}.x{float:right;background:none;border:0;color:#888;font-size:13px}
#pv{white-space:pre-wrap;background:#1c1c24;border-radius:12px;padding:14px;font-size:15px;line-height:1.45}
#out{margin-top:16px;white-space:pre-wrap;color:#ddd}small{color:#8a857c}
</style></head><body><main><h1>Post a play</h1><p>One tap sends it to the Whop chat (phone notification) and emails the same play.</p>
<div class="seg"><button type="button" id="t-daily" class="on">Play of the day<br><small>All paid members</small></button><button type="button" id="t-premium">Premium plays<br><small>Premium only</small></button><button type="button" id="t-free">Free play of the week<br><small>Everyone</small></button></div>
<div id="plays"></div><button type="button" class="add" id="add">+ Add another play</button>
<label for="why">Why (one or two lines, optional)</label><textarea id="why" placeholder="Rangers on a back-to-back, line's good to -125."></textarea>
<label for="lean">Josh's notes <small>(optional: a lean, not a play, no units)</small></label><textarea id="lean" placeholder="Not betting it, but if Wemby plays I lean Spurs."></textarea>
<label>Preview (what members see)</label><div id="pv"></div>
<label for="key">Admin key <small>(saved on this phone)</small></label><input id="key" type="password" autocomplete="current-password">
<button id="go" class="btn" type="button">Send play</button><div id="out"></div></main>
<script>{let tier="daily";const $=id=>document.getElementById(id);
const E={nfl:"🏈",ncaaf:"🏈",nba:"🏀",ncaab:"🏀",wnba:"🏀",nhl:"🏒",mlb:"⚾",soccer:"⚽",ufc:"🥊",tennis:"🎾",golf:"⛳",other:"🎯"};
const N={nfl:"NFL",ncaaf:"College FB",nba:"NBA",ncaab:"College BB",wnba:"WNBA",nhl:"NHL",mlb:"MLB",soccer:"Soccer",ufc:"UFC",tennis:"Tennis",golf:"Golf",other:"Other"};
const K={ufc:"ufc|mma|by ko|ko/tko|tko|submission|by decision|rounds|octagon|fight|pereira|pavlovich|oliveira|lopes|gordon",nhl:"red wings|rangers|bruins|maple leafs|leafs|canadiens|habs|senators|sabres|lightning|panthers|islanders|devils|flyers|penguins|capitals|hurricanes|blue jackets|blackhawks|avalanche|stars|wild|predators|blues|jets|flames|oilers|canucks|kraken|golden knights|ducks|sharks|kings|utah mammoth|hockey|puck|goalie",nba:"spurs|celtics|lakers|warriors|knicks|nets|76ers|sixers|raptors|bucks|bulls|cavaliers|cavs|pistons|pacers|heat|magic|hawks|hornets|wizards|nuggets|timberwolves|wolves|thunder|trail blazers|blazers|jazz|suns|clippers|kings|mavericks|mavs|rockets|grizzlies|pelicans|wemby|wembanyama|lebron|curry|tatum|jokic|pritchard|castle|rebounds|assists|threes|three pointers|nba",nfl:"chiefs|eagles|cowboys|49ers|niners|packers|bills|ravens|bengals|steelers|browns|texans|colts|jaguars|titans|broncos|chargers|raiders|dolphins|patriots|jets|giants|commanders|bears|lions|vikings|falcons|panthers|saints|buccaneers|bucs|cardinals|rams|seahawks|touchdown|passing yards|rushing yards|nfl",mlb:"yankees|red sox|dodgers|mets|cubs|astros|braves|phillies|padres|orioles|blue jays|guardians|mariners|brewers|twins|tigers|royals|white sox|reds|pirates|rockies|marlins|nationals|athletics|angels|strikeouts|home run|mlb"};
function guess(t){t=" "+t.toLowerCase()+" ";const hits=Object.keys(K).filter(k=>K[k].split("|").some(w=>t.includes(" "+w)));return hits.length===1?hits[0]:""}
let last="";
function addPlay(){const d=document.createElement("div");d.className="card";
d.innerHTML='<button type="button" class="x">remove</button><label>Sport</label><select class="sp"><option value="">Choose sport</option>'+Object.keys(N).map(k=>'<option value="'+k+'">'+E[k]+" "+N[k]+"</option>").join("")+'</select>'
+'<label>Pick</label><input class="pk" placeholder="Red Wings ML">'
+'<div class="row"><div><label>Odds</label><input class="od" inputmode="numeric" placeholder="-115"></div><div><label>Units</label><input class="un" inputmode="decimal" placeholder="1"></div><div><label>Game time</label><input class="tm" placeholder="7 PM ET"></div></div>';
d.querySelector(".sp").value=last;d.querySelector(".x").onclick=()=>{if(document.querySelectorAll("#plays .card").length>1){d.remove();pv()}};
let auto=true;d.querySelector(".sp").onchange=()=>{auto=false};d.querySelector(".pk").addEventListener("input",e=>{if(!auto)return;const g=guess(e.target.value);if(g)d.querySelector(".sp").value=g});d.oninput=d.onchange=pv;$("plays").appendChild(d);pv()}
function plays(){return[...document.querySelectorAll("#plays .card")].map(c=>({sport:c.querySelector(".sp").value,pick:c.querySelector(".pk").value.trim(),odds:c.querySelector(".od").value.trim(),units:c.querySelector(".un").value.trim(),time:c.querySelector(".tm").value.trim()})).filter(x=>x.pick)}
function line(x){let o=x.odds;if(/^\\d+$/.test(o))o="+"+o;const u=x.units.replace(/u(nits?)?$/i,"");return[(E[x.sport]?E[x.sport]+" ":"")+x.pick+(o?" ("+o+")":""),u?u+"u":"",x.time].filter(Boolean).join(" · ")}
function pv(){const ps=plays();const day=new Date().toLocaleDateString("en-US",{timeZone:"America/New_York",weekday:"short",month:"short",day:"numeric"});const w=$("why").value.trim();const ln=$("lean").value.trim();
$("pv").textContent=(tier==="premium"?"PREMIUM PLAY":tier==="free"?"FREE PLAY OF THE WEEK":"PLAY OF THE DAY")+" · "+day+"\\n\\n"+(ps.length?ps.map(line).join("\\n")+(w?"\\n\\nWhy: "+w:""):(ln?"":"(your play shows here)"))+(ln?(ps.length?"\\n\\n":"")+"📝 JOSH'S NOTES (a lean, not a play)\\n"+ln:"")+(tier==="free"?"\\n\\nWant a play like this every day? Play of the day and Premium start with 3 days free: tailjosh.com/#plans":"")+"\\n\\n21+ · Bet only what you can afford to lose."}
$("add").onclick=addPlay;$("why").oninput=pv;$("lean").oninput=pv;addPlay();
try{$("key").value=localStorage.getItem("tjkey")||""}catch(e){}
for(const t of ["daily","premium","free"])$("t-"+t).onclick=()=>{tier=t;for(const u of ["daily","premium","free"])$("t-"+u).classList.toggle("on",t===u);pv()};
$("go").onclick=async()=>{const ps=plays();const ln=$("lean").value.trim();if(!ps.length&&!ln){$("out").textContent="Type the pick (or your notes) first.";return}
if(ps.some(x=>!x.sport)){$("out").textContent="Choose the sport for each play first.";return}
const who=tier==="premium"?"Premium members":tier==="free"?"the free-play list + Free play of the week chat":"all paid members (Play of the day + Premium)";if(!window.confirm("Send to "+who+" now?\\n\\n"+(ps.length?ps.map(line).join("\\n"):"Josh's notes only")))return;
$("go").disabled=true;$("out").textContent="Sending...";try{localStorage.setItem("tjkey",$("key").value);localStorage.setItem("tjsport",ps[0].sport)}catch(e){}
try{const r=await fetch("/post",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({key:$("key").value,tier,plays:ps,why:$("why").value.trim(),lean:ln})});const j=await r.json();
$("out").textContent=j.error?("Error: "+j.error):("Whop chat: "+j.whop+"\\nEmail: "+j.email);if(j.ok){$("plays").innerHTML="";$("why").value="";$("lean").value="";addPlay()}}catch(e){$("out").textContent="Network error, try again."}
$("go").disabled=false}}</script></body></html>`;

const MEMBERS_PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Members · Tail Josh</title><style>
*{box-sizing:border-box}body{margin:0;background:#0b0b0f;color:#f4f1ea;font:15px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
main{max-width:720px;margin:0 auto;padding:20px 14px 60px}h1{font-size:24px;margin:0 0 4px}p{color:#b8b2a6;margin:0 0 14px}
input{width:100%;font:inherit;font-size:16px;padding:12px;border-radius:10px;border:1px solid #333;background:#16161d;color:#fff}
.btn{margin-top:10px;width:100%;padding:14px;border:0;border-radius:12px;background:#ffb238;color:#111;font:inherit;font-weight:800}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}.chip{padding:8px 12px;border-radius:999px;border:1px solid #333;background:#16161d;color:#ddd;font:inherit;font-size:14px}
.chip.on{background:#ffb238;color:#111;border-color:#ffb238;font-weight:700}.chip b{margin-left:4px}
.card{border:1px solid #2a2a33;border-radius:12px;padding:12px;margin-top:10px;background:#111118}
.top{display:flex;justify-content:space-between;gap:8px;align-items:baseline}.nm{font-weight:700;font-size:16px}.em{color:#b8b2a6;font-size:14px;word-break:break-all}
.tag{font-size:12px;font-weight:700;padding:3px 8px;border-radius:999px;white-space:nowrap}.meta{color:#8a857c;font-size:13px;margin-top:6px}
#out{margin-top:12px;color:#ddd}
</style></head><body><main><h1>Members</h1><p>Everyone who signed up, sorted newest first. Private: only works with your admin key.</p>
<div id="login"><input id="key" type="password" placeholder="Admin key" autocomplete="current-password"><button class="btn" id="go" type="button">Show members</button></div>
<div id="app" hidden><input id="q" placeholder="Search name or email"><div class="chips" id="chips"></div><div id="list"></div></div><div id="out"></div></main>
<script>{const $=id=>document.getElementById(id);let all=[],f="all";
const G={free:["Free play (email only)","#3a3a44","#ddd"],trial:["Free trial","#2b4a7a","#fff"],daily:["Play of the day","#7a5a12","#fff"],premium:["Premium","#ffb238","#111"],past_due:["Card failed","#8a2b2b","#fff"],canceled:["Cancelled","#555","#fff"]};
function grp(m){if(m.status==="past_due")return"past_due";if(m.status==="canceled")return"canceled";if(m.status==="trial")return"trial";if(m.status==="active")return m.plan==="premium"?"premium":"daily";return"free"}
function days(d){if(!d)return"";const n=Math.floor((Date.now()-new Date(d))/864e5);return n<=0?"today":n===1?"1 day ago":n+" days ago"}
function esc(x){return String(x||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
function draw(){const q=$("q").value.trim().toLowerCase();const cnt={all:all.length};for(const m of all){const g=grp(m);cnt[g]=(cnt[g]||0)+1}
$("chips").innerHTML=["all",...Object.keys(G)].map(k=>'<button type="button" class="chip'+(f===k?" on":"")+'" data-k="'+k+'">'+(k==="all"?"Everyone":G[k][0])+"<b>"+(cnt[k]||0)+"</b></button>").join("");
document.querySelectorAll(".chip").forEach(b=>b.onclick=()=>{f=b.dataset.k;draw()});
const rows=all.filter(m=>(f==="all"||grp(m)===f)&&(!q||(m.name+" "+m.email).toLowerCase().includes(q)));
$("list").innerHTML=rows.length?rows.map(m=>{const g=G[grp(m)];const t=grp(m)==="trial"&&m.plan!=="free"?" ("+(m.plan==="premium"?"Premium":"Play of the day")+")":"";
return'<div class="card"><div class="top"><div><div class="nm">'+esc(m.name||"(no name)")+'</div><div class="em">'+esc(m.email)+'</div></div><span class="tag" style="background:'+g[1]+';color:'+g[2]+'">'+g[0]+t+'</span></div>'
+'<div class="meta">Joined '+(m.created?new Date(m.created).toLocaleDateString("en-US",{month:"short",day:"numeric"})+" ("+days(m.created)+")":"?")
+(m.source?" · from "+esc(m.source):" · from site")+(m.phone?" · phone"+(m.sms?" (texts OK)":""):"")+(m.billing==="annual"?" · annual":"")
+(m.updated&&m.updated!==m.created?" · last change "+days(m.updated):"")+"</div></div>"}).join(""):'<p>No one here yet.</p>'}
async function load(){$("out").textContent="Loading...";try{const r=await fetch("/members",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({key:$("key").value})});const j=await r.json();
if(j.error){$("out").textContent=j.error;return}try{localStorage.setItem("tjkey",$("key").value)}catch(e){}all=j.members;$("login").hidden=true;$("app").hidden=false;$("out").textContent="";draw()}catch(e){$("out").textContent="Network error, try again."}}
$("go").onclick=load;$("q").oninput=draw;try{const k=localStorage.getItem("tjkey");if(k){$("key").value=k;load()}}catch(e){}}</script></body></html>`;
