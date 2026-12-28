// ============================================================
// Tail Josh connector (Cloudflare Worker, no dependencies).
//
// 1) POST /lead   <- free-play form on tailjosh.com
// 2) POST /whop   <- Whop webhooks (trial started, paid, cancelled...)
// 3) GET  /export?key=ADMIN_KEY  -> CSV of every contact (backup / SMS import)
// 4) POST /resync?key=ADMIN_KEY  -> push every saved contact to the platforms again
// 5) GET  /post                  -> Josh's "post a play" page (bookmark it on your phone)
//    POST /post                  -> one play goes to the Whop chat (phone alert) AND a SendX email
//                                   to the right segment: daily = all paid (Basic + Premium), premium = Premium only
// 8) POST /t, GET/POST /stats      -> funnel analytics + Josh's numbers dashboard (see "Funnel analytics" below)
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
// KV namespace binding: CONTACTS. D1 database binding: DB (funnel analytics). Optional secret META_ADS_TOKEN (ads_read) adds spend per ad.
// ============================================================

const ALLOWED_ORIGINS = ["https://tailjosh.com", "https://www.tailjosh.com"];
const RANK = { lead: 0, canceled: 1, past_due: 2, trial: 3, active: 4 };

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const cors = corsHeaders(req);
    if (req.method === "OPTIONS") return new Response(null, { headers: url.pathname === "/cfg" ? OPEN_CORS : cors });
    try {
      if (url.pathname === "/lead" && req.method === "POST") return await leadSafe(req, env, cors, ctx);
      if (url.pathname === "/whop" && req.method === "POST") return await whop(req, env, ctx);
      if (url.pathname === "/export" && req.method === "GET") return await exportCsv(url, env);
      if (url.pathname === "/resync" && req.method === "POST") return await resync(url, env);
      if (url.pathname === "/post" && req.method === "GET") return new Response(POST_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8" } });
      if (url.pathname === "/post" && req.method === "POST") return await postPlay(req, env);
      if (url.pathname === "/cfg" && req.method === "POST") return await setCfg(req, env);
      if ((url.pathname === "/members" || url.pathname.startsWith("/members/") || url.pathname.startsWith("/experiences/")) && req.method === "GET") return new Response(MEMBERS_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex", "Cache-Control": "no-store" } });
      if (url.pathname === "/members" && req.method === "POST") return await members(req, env);
      if (url.pathname === "/test-sync" && req.method === "POST") return await testSync(req, url, env);
      if (url.pathname === "/alert-test" && req.method === "POST") return await alertTest(req, env);
      if (url.pathname === "/catchup-test" && req.method === "POST") return await catchupTest(req, env);
      if (url.pathname === "/free-today" && req.method === "POST") return await freeToday(req, env);
      if (url.pathname === "/trial-welcome" && req.method === "POST") return await trialWelcomeAdmin(req, env);
      if (url.pathname === "/free-catchup-test" && req.method === "POST") return await freeCatchupTest(req, env);
      if (url.pathname === "/t" && req.method === "POST") return await collect(req, env);
      if (url.pathname === "/stats" && req.method === "GET") return new Response(STATS_PAGE, { headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex", "Cache-Control": "no-store" } });
      if (url.pathname === "/stats" && req.method === "POST") return withCors(await stats(req, env), cors);
      if (url.pathname === "/stats-backfill" && req.method === "POST") return withCors(await statsBackfill(req, env), cors);
      if (url.pathname === "/readout-test" && req.method === "POST") { const b = await req.json().catch(() => ({})); if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403); await dailyReadout(env); return json({ ok: true }); }
      if (url.pathname === "/whop-user-test" && req.method === "POST") return await whopUserTest(req, env);
      if (url.pathname === "/trial-cut-test" && req.method === "POST") return await trialCutTest(req, env);
      if (url.pathname === "/retry-check" && req.method === "POST") { const b = await req.json().catch(() => ({})); if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403); return json(await retryPastDue(env, true)); }
      // Admin: POST /first-month-check {key} = dry-run report; {key, run:true} = run the sweep now;
      // {key, membership:"mem_..."} = lower that membership's first month now (test / manual fix).
      if (url.pathname === "/first-month-check" && req.method === "POST") { const b = await req.json().catch(() => ({})); if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
        // {key, membership, schedule:"plan_..."|null} = test the month-2 switch on one membership (null clears it).
        // {key, membership, end:true} = end one membership now (used to clean up a test signup). No DM.
        if (b.membership && b.end === true) { const r = await fetch(`https://api.whop.com/api/v1/memberships/${b.membership}/cancel`, { method: "POST", headers: { Authorization: `Bearer ${env.WHOP_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ reason: "Test signup cleanup" }) }); const g = await whopMem(env, b.membership); return json({ cancel: r.status, body: r.ok ? "" : (await r.text()).slice(0, 300), status: g.j.status, user: g.j.user?.id || g.j.user_id || null }); }
        if (b.membership && "schedule" in b) { const p = await whopMem(env, b.membership, "PATCH", { scheduled_variant_id: b.schedule }); const g = await whopMem(env, b.membership); return json({ patch: p.status, patch_body: p.ok ? "" : p.t, scheduled: g.j.scheduled_variant_id ?? g.j.scheduled_variant ?? null, variant: memPlan(g.j), renewal: g.j.renewal_price }); }
        if (b.membership) { const g = await whopMem(env, b.membership); if (!g.ok) return json({ error: `lookup ${g.status}`, t: g.t }); return json(await firstMonthDrop(env, g.j, b.email || "", true) || { skipped: true, plan: memPlan(g.j), promo: g.j.promo_code_id || (g.j.promo_code && g.j.promo_code.id) || null, status: g.j.status, renewal_price: g.j.renewal_price }); }
        return json(await firstMonthSweep(env, !b.run)); }
      // Admin: read or update a Whop product's text fields only (never plans/prices, so the editor's trial trap can't happen).
      if (url.pathname === "/product-text" && req.method === "POST") { const b = await req.json().catch(() => ({})); if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
        const ok = ["description", "headline", "title"]; const patch = Object.fromEntries(Object.entries(b.patch || {}).filter(([k]) => ok.includes(k)));
        const H = { Authorization: `Bearer ${env.WHOP_API_KEY}`, "Content-Type": "application/json" }, u = `https://api.whop.com/api/v1/products/${b.id}`;
        let p = null; if (Object.keys(patch).length) { const r = await fetch(u, { method: "PATCH", headers: H, body: JSON.stringify(patch) }); p = { status: r.status, body: r.ok ? "" : (await r.text()).slice(0, 400) }; }
        const g = await fetch(u, { headers: H }); const j = await g.json().catch(() => ({}));
        return json({ patch: p, title: j.title, headline: j.headline, description: j.description }); }
      // Admin: view or swap a Whop product's gallery images. {key,id[,replace:{<index>:"https://raw.githubusercontent.com/..."}]}
      if (url.pathname === "/product-gallery" && req.method === "POST") { const b = await req.json().catch(() => ({})); if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
        const H = { Authorization: `Bearer ${env.WHOP_API_KEY}`, "Content-Type": "application/json" }, u = `https://api.whop.com/api/v1/products/${b.id}`;
        const get = async () => (await (await fetch(u, { headers: H })).json().catch(() => ({}))).gallery_images || [];
        let g = await get(); const log = [];
        if (b.replace && Object.keys(b.replace).length) {
          const ids = g.map((x) => x.id);
          for (const [i, src] of Object.entries(b.replace)) {
            if (!String(src).startsWith("https://raw.githubusercontent.com/carson-afk/tailjosh-site/")) return json({ error: "bad src" }, 400);
            const bytes = await (await fetch(src)).arrayBuffer();
            const fr = await fetch("https://api.whop.com/api/v1/files", { method: "POST", headers: H, body: JSON.stringify({ filename: src.split("/").pop(), visibility: "public" }) });
            const f = await fr.json().catch(() => ({})); if (!fr.ok || !f.upload_url) return json({ error: "file create", status: fr.status, f }, 502);
            const pu = await fetch(f.upload_url, { method: "PUT", headers: { "Content-Type": "image/png", ...(f.upload_headers || {}) }, body: bytes });
            log.push({ i, file: f.id, put: pu.status, size: bytes.byteLength }); ids[Number(i)] = f.id;
          }
          await wait(3000);
          const pr = await fetch(u, { method: "PATCH", headers: H, body: JSON.stringify({ gallery_images: ids.map((id) => ({ id })) }) });
          log.push({ patch: pr.status, body: pr.ok ? "" : (await pr.text()).slice(0, 400) }); g = await get();
        }
        return json({ log, gallery: g.map((x) => ({ id: x.id, url: x.url })) }); }
      // Admin: make a reusable checkout configuration for a plan that lets returning buyers get the trial again
      // (Whop default is one trial per account per plan). {key, plan, trial_eligibility?}
      if (url.pathname === "/checkout-config" && req.method === "POST") { const b = await req.json().catch(() => ({})); if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
        const H = { Authorization: `Bearer ${env.WHOP_API_KEY}`, "Content-Type": "application/json" };
        if (b.get) { const r = await fetch(`https://api.whop.com/api/v1/checkout_configurations/${b.get}`, { headers: H }); return json({ status: r.status, body: (await r.text()).slice(0, 1500) }); }
        const r = await fetch("https://api.whop.com/api/v1/checkout_configurations", { method: "POST", headers: H,
          body: JSON.stringify({ variant_id: b.plan, trial_eligibility: b.trial_eligibility || "always", metadata: { made_by: "tailjosh-worker" } }) });
        return json({ status: r.status, body: (await r.text()).slice(0, 1500) }); }
      // Admin: make a hidden plan or change a plan's visibility. {key, create:{...Whop plan fields}} | {key, plan, visibility}
      if (url.pathname === "/plan-admin" && req.method === "POST") { const b = await req.json().catch(() => ({})); if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
        const H = { Authorization: `Bearer ${env.WHOP_API_KEY}`, "Content-Type": "application/json" };
        if (b.create) { const r = await fetch("https://api.whop.com/api/v1/plans", { method: "POST", headers: H, body: JSON.stringify({ company_id: WHOP_BIZ, visibility: "hidden", ...b.create }) });
          return json({ status: r.status, body: (await r.text()).slice(0, 1500) }); }
        // {key, plan, visibility} or {key, plan, close:true} (stock 0 = nobody can buy it, even by direct link; members keep it)
        if (!/^plan_\w+$/.test(b.plan || "") || !(b.close || ["hidden", "visible"].includes(b.visibility))) return json({ error: "plan + visibility needed" }, 400);
        const r = await fetch(`https://api.whop.com/api/v1/plans/${b.plan}`, { method: "PATCH", headers: H, body: JSON.stringify(b.close ? { stock: 0, unlimited_stock: false } : { visibility: b.visibility }) });
        return json({ status: r.status, body: (await r.text()).slice(0, 600) }); }
      // Admin, read-only: GET a Whop API v1 list or object for audits. {key, path:"memberships?...|payments?...|members?..."}
      if (url.pathname === "/whop-read" && req.method === "POST") { const b = await req.json().catch(() => ({})); if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
        const path = String(b.path || ""); if (!/^(memberships|payments|members|plans|promo_codes)([/?].*)?$/.test(path)) return json({ error: "path not allowed" }, 400);
        const r = await fetch(`https://api.whop.com/api/v1/${path}`, { headers: { Authorization: `Bearer ${env.WHOP_API_KEY}` } });
        return new Response(await r.text(), { status: r.status, headers: { "Content-Type": "application/json" } }); }
      if (url.pathname === "/health") return json({ ok: true });
      if (url.pathname === "/health-check" && req.method === "POST") return json(await healthCheck(env, ctx, "deploy"), 200, OPEN_CORS);
      return json({ error: "not found" }, 404);
    } catch (e) {
      console.error("TJ error", e && e.stack || e);
      return json({ error: "server error" }, 500, cors);
    }
  },
  // Cron trigger (Cloudflare > Worker > Settings > Triggers): daily "what's working" email to Josh.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(dailyReadout(env).catch((e) => console.error("readout", e)));
    ctx.waitUntil(retryPastDue(env).catch((e) => console.error("retry", e)));
    ctx.waitUntil(firstMonthSweep(env).catch((e) => console.error("first month sweep", e)));
    ctx.waitUntil(healthCheck(env, ctx, "daily").catch((e) => console.error("health", e)));
  },
};

// ---------------- Free-play form ----------------
// ---------------- Self-check (daily cron + after every deploy via POST /health-check) ----------------
// 1) a test free signup really saves (HEALTH_EMAIL is deleted right after and skips Meta, stats, SendX and alerts);
// 2) the trial checkout page loads with Whop Elements; 3) Whop's checkout script loads; 4) the Premium trial plan is live.
// Josh gets a Whop push only when something fails. Last result: KV health:last.
const HEALTH_EMAIL = "healthcheck@tailjosh.com";
async function healthCheck(env, ctx, why) {
  const last = await env.CONTACTS.get("health:last", "json").catch(() => null);
  if (why === "deploy" && last && Date.now() - Date.parse(last.at) < 60000) return { ...last, cached: true };
  const out = {};
  const step = async (name, fn) => { try { const r = await fn(); out[name] = r === true ? "ok" : `FAIL ${r}`; } catch (e) { out[name] = `FAIL ${String(e && e.message || e).slice(0, 150)}`; } };
  await step("free_signup", async () => {
    const body = new URLSearchParams({ first_name: "Health", email: HEALTH_EMAIL, age_21: "yes", page: "https://tailjosh.com/?health=1" });
    const r = await leadSafe(new Request("https://tailjosh.com/lead", { method: "POST", body, headers: { Origin: "https://tailjosh.com" } }), env, {}, null);
    const j = await r.json().catch(() => ({}));
    return r.ok && j.health ? true : `${r.status} ${JSON.stringify(j).slice(0, 100)}`;
  });
  await step("checkout_page", async () => {
    const r = await fetch(`https://tailjosh.com/checkout/?plan=premium&health=${Date.now()}`, { cf: { cacheTtl: 0 } });
    const t = await r.text();
    return r.ok && /cdn\.whop\.com\/elements/.test(t) && /WhopElements/.test(t) ? true : `${r.status}, Whop embed ${/WhopElements/.test(t) ? "found" : "missing"}`;
  });
  await step("whop_script", async () => { const r = await fetch("https://cdn.whop.com/elements/amber/elements.js"); return r.ok || `${r.status}`; });
  await step("home_page", async () => { const r = await fetch(`https://tailjosh.com/?health=${Date.now()}`); const t = await r.text(); return r.ok && /assets\/index-/.test(t) ? true : `${r.status}`; });
  if (env.WHOP_API_KEY) await step("premium_trial_plan", async () => {
    // Check the plan the site's checkout actually uses (config.js planIds.premiumMonthly), so a plan swap
    // (Dec 24: $0 trial -> $1 start fee) is followed automatically. OK = a 3-day trial or a small start fee.
    const cfgJs = await (await fetch(`https://tailjosh.com/config.js?health=${Date.now()}`)).text();
    const id = ((cfgJs.split(/planIds\s*:/)[1] || "").match(/premiumMonthly\s*:\s*"(plan_[A-Za-z0-9]+)"/) || [])[1];
    if (!id) return "no premium plan id in config.js";
    const r = await fetch(`https://api.whop.com/api/v1/plans/${id}`, { headers: { Authorization: `Bearer ${env.WHOP_API_KEY}` } });
    if (!r.ok) return `${id} ${r.status}`;
    const p = await r.json();
    const fee = Number(p.initial_price || 0);
    return (p.trial_period_days || 0) >= 3 || (fee > 0 && fee <= 5) ? true : `${id}: trial days ${p.trial_period_days}, start fee ${fee}`;
  });
  const failed = Object.entries(out).filter(([, v]) => v !== "ok");
  const res = { at: new Date().toISOString(), why, ok: !failed.length, ...out };
  await env.CONTACTS.put("health:last", JSON.stringify(res), { expirationTtl: 30 * 86400 });
  if (failed.length) await whopOwnerPush(env, { title: "Site check FAILED", content: failed.map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join(" · ").slice(0, 400) }).catch((e) => console.error("health push", e));
  return res;
}

// If a free signup ever fails to save, keep the raw form in KV (failedlead:*) so the email isn't lost,
// and push-alert Josh at most once an hour. Dec 18-21 a bug failed every signup silently.
async function leadSafe(req, env, cors, ctx) {
  const copy = req.clone();
  try { return await lead(req, env, cors, ctx); }
  catch (e) {
    console.error("lead failed", e && e.stack || e);
    const why = String(e && e.message || e).slice(0, 200);
    const keep = (async () => {
      const ct = copy.headers.get("content-type") || "";
      const f = await (ct.includes("application/json") ? copy.json() : copy.formData().then((d) => Object.fromEntries(d))).catch(() => ({}));
      if (f.company) return; // honeypot
      const at = new Date().toISOString();
      const email = String(f.email || "").trim().toLowerCase().slice(0, 120);
      await env.CONTACTS.put(`failedlead:${at}:${email}`, JSON.stringify({ at, error: why, form: f }), { expirationTtl: 90 * 86400 });
      if (await env.CONTACTS.get("leadfail:alerted")) return;
      await env.CONTACTS.put("leadfail:alerted", at, { expirationTtl: 3600 });
      await whopOwnerPush(env, { title: "Free signup form is failing", content: `A free signup didn't save (${why}). Their info is kept under failedlead: in KV. Needs a fix.` });
    })().catch((x) => console.error("lead fail keep", x));
    if (ctx && ctx.waitUntil) ctx.waitUntil(keep); else await keep;
    return json({ error: "server error" }, 500, cors);
  }
}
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
    // Analytics: the browser's visitor id (ties this signup to the ad/visit) + Meta ids for later server events.
    vid: prev.vid || clip(f.vid, 64) || "",
    fbp: clip(f.fbp, 200) || prev.fbp || "",
    fbc: clip(f.fbc, 500) || prev.fbc || "",
    // A free-play signup never downgrades a paying member.
    plan: prev.plan || "free",
    status: prev.status || "lead",
    created_at: prev.created_at || now,
    updated_at: now,
  };
  await putContact(env, c);
  if (email === HEALTH_EMAIL) { // daily self-check: prove the save works, then leave no trace anywhere
    const saved = await getContact(env, email);
    await env.CONTACTS.delete(`c:${email}`);
    return json(saved && saved.updated_at === now ? { ok: true, health: true } : { error: "health save not found" }, saved ? 200 : 500, cors);
  }
  const isNew = !prev.email;
  // Tell Meta about the signup from the server too, so ad blockers can't hide it.
  const capi = metaCapiLead(env, req, f, c).catch((e) => console.error("meta capi", e));
  if (ctx && ctx.waitUntil) ctx.waitUntil(capi); else await capi;
  const conv = recordConv(env, "lead", c, "free", 0, clip(f.vid, 64) || c.vid, "form").catch((e) => console.error("conv lead", e));
  if (ctx && ctx.waitUntil) ctx.waitUntil(conv); else await conv;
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
async function whop(req, env, ctx) {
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

  // Paid-up-front plans (flash sale 12-23: $10 fee + 30-day "trial" on Whop, then $49.99/mo). Whop calls these
  // "trialing", but the buyer already paid for the month: treat them as active (no trial emails/alerts, no trial
  // cancel cut, they keep the 30 days). cfg paid_trial_plans = comma-separated plan ids (default: the flash plan).
  // Whop v1 webhooks put the plan id in variant_id (no plan_id / plan.id), so check that too.
  const planId = m.plan_id || (m.plan && m.plan.id) || m.variant_id || "";
  // $1-to-start plans (Carson 12-23): Whop marks these "active" from the first minute because the $1 is a real
  // payment, but the first 3 days are the trial. Active + a first period under 5 days = trialing, so trial alerts,
  // StartTrial, the trial-cancel cut and the first-month drop all work. cfg start_fee_plans = comma-separated plan ids.
  const startFeePlans = ((await cfg(env, "start_fee_plans")) || START_FEE_PLANS).split(/[\s,]+/).filter(Boolean);
  // After the first-month drop Whop moves the member to its own custom plan id, so also check our drop record.
  if (m.status === "active" && m.id && shortPeriod(m) && ((planId && startFeePlans.includes(planId)) || (await env.CONTACTS.get(`fmd:${m.id}`)))) m.status = "trialing";
  const paidTrialPlans = ((await cfg(env, "paid_trial_plans")) || "plan_gOmRJybtSj5v0").split(/[\s,]+/).filter(Boolean);
  const paidUpFront = !!planId && paidTrialPlans.includes(planId);
  let status = paidUpFront && m.status === "trialing" ? "active" : mapStatus(m.status);
  if (/deactivated|went_invalid/.test(type) && status !== "past_due") status = "canceled";
  const days = Number(m.billing_period_days) || 0;

  // Whop webhooks don't include the email, so look the member up.
  let email = (m.user && m.user.email) || m.email || "";
  let phone = m.phone_number || "";
  let name = "";
  let whopUserId = (m.user && m.user.id) || m.user_id || "";
  if (m.member_id && env.WHOP_API_KEY) {
    const r = await fetch(`https://api.whop.com/api/v1/members/${m.member_id}`, {
      headers: { Authorization: `Bearer ${env.WHOP_API_KEY}` },
    });
    if (r.ok) {
      const mem = await r.json();
      email = email || mem.email || "";
      phone = phone || mem.phone_number || "";
      name = mem.display_name || (mem.user && mem.user.name) || "";
      whopUserId = whopUserId || (mem.user && mem.user.id) || "";
    } else console.error("Whop member lookup failed", r.status, await r.text());
  }
  email = String(email).trim().toLowerCase();
  if (!email) { console.error("No email for membership", m.id); return json({ ok: true, warn: "no email" }); }

  const prev = (await getContact(env, email)) || {};
  // Banned / blocked people (cfg "blocked", comma-separated emails): keep their record quiet. No owner alerts,
  // no emails or win-backs, no ad credit, no catch-up. Carson 12-17 (maine9933 alert after his trial ran out).
  const blocked = (await cfg(env, "blocked")).toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (blocked.includes(email)) {
    await putContact(env, { ...prev, email, plan, status, blocked: true, updated_at: new Date().toISOString(), created_at: prev.created_at || new Date().toISOString() });
    return json({ ok: true, ignored: "blocked" });
  }
  // $1 start + half-off first month (Carson 12-24): Whop codes can't skip the $1 start fee, so right after a sale
  // signup we lower THIS member's renewal price (first month) and read it back; the 7 AM cron re-checks and, once
  // month 1 is paid, schedules the switch to the full-price plan for month 2. See firstMonthDrop below.
  if (m.id && m.status === "trialing" && !m.cancel_at_period_end) {
    const fm = firstMonthDrop(env, m, email).catch((e) => console.error("first month drop", e));
    if (ctx && ctx.waitUntil) ctx.waitUntil(fm); else await fm;
  }
  // They turned off auto-renew (cancel at period end). Alert now, when they actually cancel, not days later when
  // access runs out. Their status stays trial/active until Whop ends the membership.
  // Whop v1 sends cancels as membership.cancel_at_period_end_changed (true = cancelled, false = they undid it).
  // The old cancel_scheduled name never arrives, so before this the trial cut and cancel alert never ran.
  const cancelFlip = /cancel_at_period_end_changed/.test(type);
  if (/cancel_scheduled/.test(type) || (cancelFlip && m.cancel_at_period_end === true)) {
    // Already handled = the same membership. (Per email it skipped a 2nd membership: Louiiv 12-25 cancelled Basic
    // then Premium 13s later and the Premium trial cut never ran; a returning member's new trial would be skipped too.)
    if (prev.cancel_scheduled_at && prev.cancel_mem === m.id) return json({ ok: true, already: "cancel_scheduled" });
    const c = { ...prev, email, plan, first_name: prev.first_name || (name || "").split(" ")[0] || "",
      period_end: m.current_period_end || m.renewal_period_end || prev.period_end || "",
      cancel_scheduled_at: new Date().toISOString(), cancel_mem: m.id || "", updated_at: new Date().toISOString(), created_at: prev.created_at || new Date().toISOString() };
    // Trial cancel rule (Carson 12-18): cancelling during the free trial ends access right away, not at trial end.
    // Paid members who cancel keep what they paid for. Turn off with cfg trial_cancel_cut = "off".
    const inTrial = !paidUpFront && (m.status === "trialing" || (!m.status && prev.status === "trial"));
    if (inTrial && m.id && (await cfg(env, "trial_cancel_cut")) !== "off") {
      // Carson 12-23: cancelled within a few hours of starting = blunt DM; cancelled later in the trial = cut, no DM.
      const startedMs = Date.parse(m.created_at || prev.created_at || "") || 0;
      const quickH = Number(await cfg(env, "quick_cancel_hours")) || 6;
      const quick = startedMs > 0 && Date.now() - startedMs < quickH * 3600e3;
      const first = (c.first_name || "").trim();
      const dmText = quick ? ((await cfg(env, "quick_cancel_dm")) || QUICK_CANCEL_DM).replace(/\{name\}/g, first ? ` ${first}` : "") : "";
      c.trial_cut = await endTrialNow(env, m.id, whopUserId, dmText).catch((e) => `error ${e.message}`);
      console.log("trial cut", email, c.trial_cut);
    }
    await putContact(env, c);
    const al = alertOwner(env, { ...c, status: prev.status || status }, "cancel_scheduled").catch((e) => console.error("alert", e));
    if (ctx && ctx.waitUntil) ctx.waitUntil(al); else await al;
    return json({ ok: true, plan, cancel_scheduled: true });
  }
  // Someone with two memberships (e.g. upgraded Basic -> Premium): keep the best one active.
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
  // A fresh trial / payment after a scheduled cancel means they're back: forget the old cancel.
  if (/uncancel|cancel_unscheduled/.test(type) || (cancelFlip && m.cancel_at_period_end === false) || (["trial", "active"].includes(status) && prev.status !== status)) delete c.cancel_scheduled_at;
  await putContact(env, c);
  const changed = prev.status !== c.status || prev.plan !== c.plan;
  // Analytics: credit the trial / payment / cancel to the ad that brought them, and tell Meta (StartTrial, Purchase).
  let fx = null;
  if (changed) {
    fx = whopFunnel(env, c, prev, m).catch((e) => console.error("funnel", e));
    if (ctx && ctx.waitUntil) ctx.waitUntil(fx); else await fx;
  }
  // No "trial ends tomorrow" or pre-renewal reminders (Carson 12-14): trial_ending_soon enrolls nothing.
  let bgq = Promise.resolve(); const enroll = /trial_ending_soon/.test(type) ? null : changed ? c.status : null;
  await syncAll(env, c, enroll);
  if (changed) {
    // Trial / paid alerts name the ad that brought them. The ad is matched in whopFunnel (it waits for the
    // /welcome page to report back), so the alert waits for that first, then sends in the background.
    const al = (async () => {
      if (fx && ["trial", "active"].includes(c.status)) await fx;
      const came_from = await adSourceFor(env, c).catch(() => "");
      // Already told Josh when they cancelled (cancel_scheduled); access just ran out now, so stay quiet.
      if (c.status === "canceled" && prev.cancel_scheduled_at) return;
      await alertOwner(env, came_from ? { ...c, came_from } : c, c.status);
    })().catch((e) => console.error("alert", e));
    if (ctx && ctx.waitUntil) ctx.waitUntil(al); else await al;
  }
  // Late joiner: new access on a day plays already went out -> email them today's plays.
  const PAID = ["trial", "active"];
  if (changed && PAID.includes(c.status) && !(prev.plan === c.plan && PAID.includes(prev.status)))
    bgq = bgq.then(() => catchUp(env, c)).catch((e) => console.error("catchup", e));
  // Backup trial welcome while the SendX trial workflow is paused (cfg trial_welcome = "on").
  if (changed && c.status === "trial" && prev.status !== "trial")
    bgq = bgq.then(() => trialWelcome(env, c)).catch((e) => console.error("trial welcome", e));
  if (ctx && ctx.waitUntil) ctx.waitUntil(bgq); else await bgq; return json({ ok: true, plan, status });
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
function withCors(res, cors) { Object.entries(cors).forEach(([k, v]) => res.headers.set(k, v)); return res; }
function json(o, status = 200, extra = {}) {
  return new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", ...extra } });
}
function b64decode(s) { return Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0)); }
function b64encode(u8) { let s = ""; u8.forEach((b) => (s += String.fromCharCode(b))); return btoa(s); }

// ---------------- Owner alerts: an email to Josh on every signup / status change ----------------
// Sent as a one-recipient SendX campaign to the "Test inbox (Carson)" segment (cfg test_seg,
// or cfg alert_seg to point it somewhere else). Plain and easy to scan: who, what, when, what happens next.
const PLAN_NAME = { daily: "Basic", premium: "Premium", free: "Free play of the week" };
const MEMBERS_URL = "https://tailjosh-connector.carsonpeters77.workers.dev/members";
// Meta sometimes sends ad names URL-encoded twice ("P3+%7C+Josh..."). Store and show them readable.
function tidyAd(x) {
  let s = String(x || "");
  if (!/ /.test(s) && /%[0-9A-Fa-f]{2}|\+/.test(s)) { try { s = decodeURIComponent(s.replace(/\+/g, " ")); } catch {} }
  return s;
}
// The ad (or other source) that first brought this person: their earliest credited signup/trial/payment,
// else their visit record, else the UTMs saved on the contact. "" if nothing is known.
async function adSourceFor(env, c) {
  const D = await adb(env);
  const label = (r) => r && (tidyAd(r.ad) || tidyAd(r.camp) || (r.src && r.src !== "direct" ? r.src : ""));
  if (D && c.email) {
    const conv = await D.prepare(`SELECT src, camp, ad FROM convs WHERE email = ? AND (ad <> '' OR camp <> '' OR (src <> '' AND src <> 'direct')) ORDER BY ts ASC LIMIT 1`).bind(c.email).first();
    if (label(conv)) return label(conv);
    const v = await D.prepare(`SELECT src, camp, ad FROM visitors WHERE (email = ? OR vid = ?) AND (ad <> '' OR camp <> '' OR (src <> '' AND src <> 'direct')) ORDER BY first_ts ASC LIMIT 1`).bind(c.email, c.vid || "").first();
    if (label(v)) return label(v);
  }
  const u = tidyAd(c.utm_content) || tidyAd(c.utm_campaign) || c.utm_source || "";
  return u ? u : "Direct / unknown (no ad click found)";
}
function alertContent(c, kind) {
  const plan = PLAN_NAME[c.plan] || "Free play of the week";
  const annual = c.plan === "premium" && c.billing === "annual";
  const price = c.plan === "premium" ? (annual ? "$349/yr" : "$49.99/mo") : c.plan === "daily" ? "$30/mo" : "free";
  const who = c.first_name || c.email.split("@")[0];
  const fmt = (d) => new Date(d).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " PT";
  const day = (d) => new Date(d).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", weekday: "short", month: "short", day: "numeric" });
  const plays = c.plan === "premium" ? "all plays (Premium + Basic) in the Premium plays chat" : "Basic plays";
  const map = {
    lead: { emoji: "🆕", subject: `New free signup: ${who} joined the Free play of the week`,
      head: `${who} signed up for the Free play of the week.`,
      next: ["They're on your Free play list (they get every weekly free play by email).",
        "Their welcome email just went out (5 welcome emails over 7 days).",
        Date.now() < Date.parse("2027-01-01T08:00:00Z") ? "Christmas sale emails go out on day 2 and day 8, and stop if they buy." : "",
        "They're not in the Whop app unless they tap \"Join free in the app\"."].filter(Boolean) },
    trial: { emoji: "🎉", subject: `New ${plan} trial: ${who}${annual ? " (annual)" : ""}`,
      head: `${who} started a 3-day $1 trial of ${plan} (${price} after the trial).`,
      next: ["Their trial welcome email just went out, with the 3 steps to get the Whop app.",
        `They now get ${plays} in the Whop app + by email.`,
        c.period_end ? `Trial turns paid on ${day(c.period_end)} unless they cancel.` : "Trial turns paid after 3 days unless they cancel."] },
    active: { emoji: "💰", subject: `${who} is now a PAID ${plan} member (${price})`,
      head: `${who} is now paying for ${plan} (${price}).`,
      next: [`Their ${plan} member emails are running (tips, no upsells).`,
        `They keep getting ${plays} in the Whop app + by email.`,
        c.plan === "daily" ? "Every few weeks they get a friendly nudge to try Premium." : annual ? "They're on the yearly plan." : "They get one nudge toward the yearly plan."].filter(Boolean) },
    past_due: { emoji: "⚠️", subject: `Card failed: ${who} (${plan})`,
      head: `${who}'s ${plan} payment failed.`,
      next: ["The card-failed emails are going out (3 emails with the update-card link).", "Whop retries the card automatically."] },
    cancel_scheduled: { emoji: "❌", subject: `Cancelled: ${who} (${plan}${c.status === "trial" ? " trial" : ""})`,
      head: `${who} cancelled ${plan}${c.status === "trial" ? " during the trial" : ""}.`,
      next: c.trial_cut && /^ended/.test(c.trial_cut) ? ["Their access was ended right away (trial cancel rule). Nothing is charged.",
        /dm sent/.test(c.trial_cut) ? "They got a Whop DM explaining that cancelling during the trial ends access." : "The Whop DM explaining the rule did not go through, so they only got Whop's cancel email.",
        "The win-back emails start now. You won't get a second alert."]
      : c.trial_cut ? [`Tried to end their access right away but Whop said: ${c.trial_cut}. They keep access until the trial ends unless you end it in Whop.`,
        "The win-back emails start when their access ends. You won't get a second alert then."]
      : [c.period_end ? `They keep access until ${day(c.period_end)}, then it ends. Nothing more is charged.` : "They keep access until the end of what they have, then it ends. Nothing more is charged.",
        "The win-back emails start when their access ends. You won't get a second alert then."] },
    canceled: { emoji: "❌", subject: `Cancelled: ${who} (${plan})`,
      head: `${who} cancelled ${plan}.`,
      next: ["They lose access in Whop at the end of what they paid for.", "The win-back emails are going out (they stay on your email list)."] },
  };
  const a = map[kind];
  if (!a) return null;
  const src = c.came_from || [c.utm_source, c.utm_campaign, tidyAd(c.utm_content)].filter(Boolean).join(" / ");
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
  const push = { title: `${a.emoji} ${a.subject}`.slice(0, 120),
    content: [c.email, `${plan} (${price})`, fmt(c.updated_at || Date.now()), src ? `From: ${src}` : ""].filter(Boolean).join(" · ").slice(0, 400) };
  return { subject: `${a.emoji} ${a.subject}`, html, push };
}
// Instant owner alert: a Whop push notification to the company's team (Josh's Whop app).
// SendX reviews (quarantines) most campaigns, so the email copy can arrive late; this one never waits.
const WHOP_ALERT_EXP = "exp_5AaApAKbSS9b39";
const WHOP_BIZ = "biz_Brou7TblrXYkaG";
async function whopOwnerPush(env, push, target) {
  // Whop only accepts notifications from an App API key (secret WHOP_APP_API_KEY); the company key gets 403.
  const k = (String(env.WHOP_APP_API_KEY || "").match(/apik_[A-Za-z0-9_-]+/) || [])[0] || env.WHOP_API_KEY; // tolerate a pasted "WHOP_API_KEY=..." line
  if (!k) return "no Whop key";
  const r = await fetch("https://api.whop.com/api/v1/notifications", {
    method: "POST", headers: { Authorization: `Bearer ${k}`, "Content-Type": "application/json" },
    // Target the admin-only "Tail Josh Alerts" app experience (no product has access): tapping opens the Members page in the Whop app.
    body: JSON.stringify({ ...((target || (await cfg(env, "alert_target"))) !== "experience" ? { account_id: WHOP_BIZ } : { experience_id: (await cfg(env, "alert_exp")) || WHOP_ALERT_EXP }), title: push.title, content: push.content }) });
  const body = (await r.text()).slice(0, 200);
  return r.ok ? `sent ${body}` : `failed ${r.status}: ${body}`;
}
async function alertOwner(env, c, kind, only, target) {
  const msg = alertContent(c, kind);
  if (!msg) return { email: "skipped" };
  const [push, mail] = await Promise.all([
    only === "email" ? "skipped" : whopOwnerPush(env, msg.push, target).catch((e) => `error ${e.message}`),
    only === "push" ? { email: "skipped" } : alertEmail(env, c, kind, msg).catch((e) => ({ email: `error ${e.message}` })),
  ]);
  const out = { push, ...mail };
  await env.CONTACTS.put("alert:last", JSON.stringify({ at: new Date().toISOString(), kind, email: c.email, ...out }), { expirationTtl: 30 * 86400 }).catch((e) => console.error("alert:last", e));
  console.log("alert", kind, JSON.stringify(out));
  return out;
}
async function alertEmail(env, c, kind, msg) {
  if (!env.SENDX_API_KEY) return { email: "skipped" };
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
  return json({ ok: true, ...(await alertOwner(env, b.title ? { ...c, first_name: b.title } : c, b.kind || "lead", b.only, b.target)) });
}

// ---------------- Post a play (one step: Whop chat + email) ----------------
const OPEN_CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
const CFG_KEYS = ["whop_user", "hook_daily", "hook_premium", "hook_free", "seg_daily", "seg_premium", "seg_free", "sender", "test_seg", "alert_seg", "alert_exp", "alert_target", "trial_welcome", "blocked", "trial_cancel_cut", "trial_cut_dm", "quick_cancel_dm", "quick_cancel_hours", "dm_user", "paid_trial_plans", "retry_payments", "retry_start", "payment_retry", "start_fee_plans", "first_month_prices", "first_month_full", "first_month_until"];
const CFG_DEFAULTS = { retry_payments: "pay_6K5Kruq2ghbWOI,pay_GKJOjhPuAWRnUZ,pay_D1eKgQVj5gkYVU", retry_start: "2026-12-20", blocked: "maine9933@gmail.com", seg_daily: "oyjLvv07F9znnR0l9B60OA", seg_premium: "CcS3MpRgaxch34WixFUKnE", seg_free: "su8QcFuwNLTjhC3m8bYnwx" }; // SendX "Daily plays (trial + paid)"
const cfg = async (env, k) => (await env.CONTACTS.get(`cfg:${k}`)) || CFG_DEFAULTS[k] || "";

async function setCfg(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403, OPEN_CORS);
  if (!CFG_KEYS.includes(b.name) || !b.value) return json({ error: "bad setting" }, 400, OPEN_CORS);
  await env.CONTACTS.put(`cfg:${b.name}`, String(b.value).trim());
  return json({ ok: true, saved: b.name }, 200, OPEN_CORS);
}

// Whop chat ids per tier (experience ids work as channel_id).
const WHOP_CHAT = { daily: "exp_GeqqKqGJ4yjX3Y", premium: "exp_7iJlTSPlhHfpNP", free: "exp_zONSp6r0Ton261" };

// Send a chat message as a real Whop user (Josh), so it shows his name and avatar instead of a BOT webhook.
// Returns "posted", an error string, or null when not configured.
async function whopPostAsUser(env, tier, content, dry) {
  const uid = await cfg(env, "whop_user");
  if (!uid || !env.WHOP_API_KEY || !WHOP_CHAT[tier]) return null;
  const t = await fetch("https://api.whop.com/api/v1/access_tokens", {
    method: "POST", headers: { Authorization: `Bearer ${env.WHOP_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: uid, scoped_actions: ["chat:message:create"] }) });
  if (!t.ok) return `token ${t.status}: ${(await t.text()).slice(0, 300)}`;
  const { token } = await t.json();
  if (!token) return "token missing";
  if (dry) return "token ok";
  const r = await fetch("https://api.whop.com/api/v1/messages", {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ channel_id: WHOP_CHAT[tier], content }) });
  return r.ok ? "posted" : `message ${r.status}: ${(await r.text()).slice(0, 300)}`;
}

// End a trial membership now (Whop: cancel without cancel_at_period_end = access ends immediately), then DM them why.
// Returns "ended, dm sent" / "ended, dm <error>" / an error string.
const TRIAL_CUT_DM = "Hey, quick heads up. The 3-day trial is for people who are actually trying Tail Josh, so if you cancel during the trial, your access ends right away. Since you cancelled, your access has been closed. You won't be charged anything more. If you want to give it a real shot later, you're welcome back anytime. 21+. Bet only what you can afford to lose.";
// Carson 12-23: sent only to people who cancel within cfg quick_cancel_hours (default 6) of starting. {name} = " First".
const QUICK_CANCEL_DM = "Hey{name}, starting a trial and canceling it right away isn't cool. Trials are for people who actually want to give it a shot, so your access is off. If you want to give it a real try, you're welcome to sign up again.";
async function endTrialNow(env, membershipId, userId, dmText) {
  if (!env.WHOP_API_KEY) return "no Whop key";
  const r = await fetch(`https://api.whop.com/api/v1/memberships/${membershipId}/cancel`, {
    method: "POST", headers: { Authorization: `Bearer ${env.WHOP_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": `trialcut-${membershipId}` },
    body: JSON.stringify({ reason: "Cancelled during free trial (access ends right away)" }) });
  if (!r.ok) return `cancel ${r.status}: ${(await r.text()).slice(0, 200)}`;
  if (!dmText) return "ended, no dm (not a quick cancel)";
  const dm = userId ? await whopDm(env, userId, dmText).catch((e) => `error ${e.message}`) : "no user id";
  return dm === "sent" ? "ended, dm sent" : `ended, dm ${dm}`;
}
// DM a customer from the business (the Customers > support chat in Whop), as Josh when cfg whop_user is set.
async function whopDm(env, userId, content) {
  const H = (k) => ({ Authorization: `Bearer ${k}`, "Content-Type": "application/json" });
  let k = env.WHOP_API_KEY;
  // The company API key can't write messages (403 message_writer_required), so DM as a real user:
  // cfg dm_user (Josh's Whop user id), else whop_user.
  const uid = (await cfg(env, "dm_user")) || (await cfg(env, "whop_user"));
  if (uid) {
    const t = await fetch("https://api.whop.com/api/v1/access_tokens", { method: "POST", headers: H(env.WHOP_API_KEY),
      body: JSON.stringify({ user_id: uid, scoped_actions: ["support_chat:create", "support_chat:message:create"] }) });
    if (t.ok) k = (await t.json()).token || k; else console.error("dm token", t.status, (await t.text()).slice(0, 200));
  }
  const ch = await fetch("https://api.whop.com/api/v1/channels", { method: "POST", headers: H(k),
    body: JSON.stringify({ kind: "support", account_id: WHOP_BIZ, customer_user_id: userId }) });
  if (!ch.ok) return `channel ${ch.status}: ${(await ch.text()).slice(0, 200)}`;
  const { id } = await ch.json();
  const r = await fetch("https://api.whop.com/api/v1/messages", { method: "POST", headers: H(k), body: JSON.stringify({ channel_id: id, content }) });
  return r.ok ? "sent" : `message ${r.status}: ${(await r.text()).slice(0, 200)}`;
}
// ---------------- $1 start, half-off first month (Carson 12-24) ----------------
// Checkout charges a plain $1 (no promo code). Whop can only LOWER a membership's renewal price, so:
// 1) on the trial webhook: PATCH renewal_price to the sale price (Premium $24.99, Basic $15), read it back, retry 3x,
//    loud owner alert if it didn't stick (no sale signup may reach its first charge at full price);
// 2) daily cron: re-check every record; retry failed drops while still trialing; once month 1 is paid (status active),
//    set scheduled_variant_id = the full-price plan (same billing period, no fee, no trial) so month 2 is full price.
// cfg first_month_prices "plan:price,..." (from-plan -> sale price), first_month_full "plan:plan,..." (from -> full-price
// variant), first_month_until = ISO end of sale signups. KV fmd:<membership id> = record. Off: first_month_prices=off.
// Yearly (Carson 12-28): $1 start, first year $174.50, then $349.
const FM_PRICES = "plan_8LIB7s0WmR9y3:24.99,plan_pw10XIYRJj4VT:15,plan_sqTzUPAF6xLUh:174.5";
const FM_FULL = "plan_8LIB7s0WmR9y3:plan_KRmkTy5C3ZEge,plan_pw10XIYRJj4VT:plan_jI8wMtNG6Lzrq,plan_sqTzUPAF6xLUh:plan_aaJC32T5VYxbj";
const FM_UNTIL = "2027-01-01T04:59:59Z"; // Dec 31, 11:59 PM Eastern (Carson 12-24)
const START_FEE_PLANS = "plan_8LIB7s0WmR9y3,plan_pw10XIYRJj4VT,plan_sqTzUPAF6xLUh";
// The membership's current period is the 3-day trial (not a paid month or year).
const periodDays = (m) => {
  const a = Date.parse(m.current_period_start || m.renewal_period_start || m.created_at || ""), b = Date.parse(m.current_period_end || m.renewal_period_end || "");
  return a && b ? (b - a) / 864e5 : NaN;
};
const shortPeriod = (m) => periodDays(m) < 5;
const money = (x) => (x && typeof x === "object" ? Number(x.amount) : Number(x));
const pairs = (s) => Object.fromEntries(String(s || "").split(/[\s,]+/).filter(Boolean).map((x) => x.split(":")));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function whopMem(env, id, method, body) {
  const r = await fetch(`https://api.whop.com/api/v1/memberships/${id}`, { method: method || "GET",
    headers: { Authorization: `Bearer ${env.WHOP_API_KEY}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (e) {}
  return { ok: r.ok, status: r.status, j, t: t.slice(0, 200) };
}
const memPlan = (m) => m.plan_id || (m.plan && m.plan.id) || m.variant_id || (m.variant && m.variant.id) || "";
const same = (a, b) => Math.abs(money(a) - money(b)) < 0.005;
async function firstMonthDrop(env, m, email, force) {
  const conf = (await cfg(env, "first_month_prices")) || FM_PRICES;
  if (conf === "off" || !env.WHOP_API_KEY) return null;
  const planId = memPlan(m), price = Number(pairs(conf)[planId]);
  if (!price) return null;
  // A code (XMAS50/XMASHALF) only discounts the first payment (the $1 start), not the renewal, so still lower the
  // renewal unless it's already at or below the sale price (Whop can only lower it anyway). Before 12-28 any code
  // skipped the drop, so a yearly buyer who typed XMAS50 would have been charged $349, not $174.50.
  const cur = money(m.renewal_price);
  if (!isNaN(cur) && cur > 0 && cur <= price + 0.005) return null;
  const until = Date.parse((await cfg(env, "first_month_until")) || FM_UNTIL);
  const started = Date.parse(m.created_at || "") || Date.now();
  if (started > until) return null;
  const key = `fmd:${m.id}`;
  const rec = (await env.CONTACTS.get(key, "json").catch(() => null)) || {};
  if (!force && rec.state && rec.state !== "failed") return rec;
  let got = "", err = "";
  for (let i = 0; i < 3; i++) {
    const p = await whopMem(env, m.id, "PATCH", { renewal_price: price });
    if (!p.ok) err = `${p.status} ${p.t}`;
    const g = await whopMem(env, m.id);
    if (g.ok) { got = money(g.j.renewal_price); if (same(got, price)) break; }
    await wait(1500 * (i + 1));
  }
  const ok = same(got, price);
  const out = { ...rec, membership: m.id, email: email || rec.email || "", plan: planId, price, got, err: ok ? "" : err,
    state: ok ? "dropped" : "failed", full: pairs((await cfg(env, "first_month_full")) || FM_FULL)[planId] || "",
    started_at: rec.started_at || m.created_at || new Date().toISOString(), checked_at: new Date().toISOString() };
  await env.CONTACTS.put(key, JSON.stringify(out), { expirationTtl: 120 * 86400 });
  if (!ok && !rec.alerted_fail) {
    await whopOwnerPush(env, { title: "⚠️ First-month price NOT lowered", content: `${out.email || m.id}: their first charge is still $${got || "?"}, not $${price}. Fix it in Whop (membership ${m.id}) before the trial ends. ${err}`.slice(0, 480) }).catch(() => {});
    out.alerted_fail = true; await env.CONTACTS.put(key, JSON.stringify(out), { expirationTtl: 120 * 86400 });
  }
  console.log("first month drop", m.id, out.state, got);
  return out;
}
// Daily: re-check every record. dry = report only (POST /first-month-check).
async function firstMonthSweep(env, dry) {
  const out = [];
  const list = await env.CONTACTS.list({ prefix: "fmd:" });
  for (const k of list.keys) {
    const rec = await env.CONTACTS.get(k.name, "json").catch(() => null);
    if (!rec || rec.state === "switched" || rec.state === "ended") { out.push(`${k.name}: ${rec && rec.state}`); continue; }
    const g = await whopMem(env, rec.membership);
    if (!g.ok) { out.push(`${rec.email}: lookup ${g.status}`); continue; }
    const m = g.j, rp = money(m.renewal_price);
    // A $1-start membership is "active" during its 3-day trial too; it's only past month 1 once a longer period began.
    const st = m.status === "active" && shortPeriod(m) ? "trialing" : m.status;
    if (/canceled|cancelled|expired|completed/.test(st || "") || m.cancel_at_period_end) {
      if (!dry) await env.CONTACTS.put(k.name, JSON.stringify({ ...rec, state: "ended", checked_at: new Date().toISOString() }), { expirationTtl: 30 * 86400 });
      out.push(`${rec.email}: ${st}${m.cancel_at_period_end ? " (cancelling)" : ""}, left alone`); continue;
    }
    if (st === "trialing") {
      if (same(rp, rec.price)) { out.push(`${rec.email}: trial, first month $${rp} OK`); continue; }
      out.push(`${rec.email}: trial, renewal $${rp} NOT $${rec.price}${dry ? "" : ", retrying"}`);
      if (!dry) await firstMonthDrop(env, { ...m, id: rec.membership, created_at: rec.started_at }, rec.email, true);
      continue;
    }
    if (st === "active" || st === "past_due") {
      // Month 1 has been charged (or tried). Schedule full price for month 2 (only once it was actually paid: active).
      if (st !== "active") { out.push(`${rec.email}: past due, switch waits until paid`); continue; }
      if (!rec.full) { out.push(`${rec.email}: active, no full-price plan configured`); continue; }
      if (dry) { out.push(`${rec.email}: paid month 1, would schedule ${rec.full}`); continue; }
      const p = await whopMem(env, rec.membership, "PATCH", { scheduled_variant_id: rec.full });
      const ok = p.ok;
      await env.CONTACTS.put(k.name, JSON.stringify({ ...rec, state: ok ? "switched" : "switch_failed", switch_err: ok ? "" : `${p.status} ${p.t}`, checked_at: new Date().toISOString() }), { expirationTtl: 120 * 86400 });
      out.push(`${rec.email}: month 2 full price ${ok ? "scheduled" : `FAILED ${p.status}`}`);
      if (!ok) await whopOwnerPush(env, { title: "⚠️ Month-2 price switch failed", content: `${rec.email}: couldn't schedule full price for month 2 (${p.status}). They'd stay at $${rec.price}/mo until fixed in Whop.`.slice(0, 480) }).catch(() => {});
      continue;
    }
    out.push(`${rec.email}: ${st}`);
  }
  return { checked: out.length, out };
}

// Daily card retry (Carson 12-19): Whop only retries a failed renewal every few days, so the 7 AM PT cron
// charges each listed past-due payment again, every day, until it's paid. Same bill each time (never a new charge).
// cfg retry_payments = "pay_x,pay_y" (list to retry), retry_start = first day (YYYY-MM-DD, UTC), payment_retry=off stops it.
// Paid / voided ones drop off the list on their own. Each attempt pushes a Tail Josh Alert with the result.
// Admin POST /retry-check {key} = dry run: shows each payment's status, retries nothing.
async function retryPastDue(env, dry) {
  if (!dry && (await cfg(env, "payment_retry")) === "off") return { off: true };
  if (!dry && new Date().toISOString().slice(0, 10) < (await cfg(env, "retry_start"))) return { not_yet: true };
  if (!env.WHOP_API_KEY) return { error: "no Whop key" };
  const H = { Authorization: `Bearer ${env.WHOP_API_KEY}`, "Content-Type": "application/json" };
  let ids = (await cfg(env, "retry_payments")).split(/[\s,]+/).filter((x) => /^pay_\w+$/.test(x));
  // Carson 12-19: EVERY failed renewal gets retried daily, forever, until they pay or cancel in the app.
  // So also pick up any past-due renewal Whop lists (new failures join on their own).
  const found = await findPastDue(env, H).catch((e) => { console.error("find past due", e); return []; });
  ids = [...new Set([...ids, ...found])];
  const keep = [], out = [];
  for (const id of ids) {
    const g = await fetch(`https://api.whop.com/api/v1/payments/${id}`, { headers: H });
    if (!g.ok) { keep.push(id); out.push(`${id}: lookup ${g.status}`); continue; }
    const p = await g.json();
    const who = (p.user && (p.user.name || p.user.username)) || (p.member && p.member.email) || id;
    const tv = p.total && typeof p.total === "object" ? p.total.amount : p.total;
    const amt = tv != null && !isNaN(Number(tv)) ? `$${Number(tv).toFixed(2)}` : "";
    if (p.status === "paid" || p.status === "void" || /succeeded|refunded|canceled/.test(p.substatus || "")) { out.push(`${who}: ${p.substatus || p.status}, dropped`); continue; }
    keep.push(id);
    if (dry) { out.push(`${who} ${amt}: ${p.status}/${p.substatus}${p.retryable === false ? " (no manual retry left)" : ""}`); continue; }
    // Whop allows ONE manual retry per failed payment (then only its own automatic retries run).
    // Skip ones with none left instead of pushing a "refused" alert every morning.
    if (p.retryable === false) { out.push(`${who} ${amt}: no manual retry left, Whop retries it automatically`); continue; }
    const r = await fetch(`https://api.whop.com/api/v1/payments/${id}/retry`, { method: "POST", headers: { ...H, "Idempotency-Key": `retry-${id}-${new Date().toISOString().slice(0, 10)}` } });
    const body = (await r.text()).slice(0, 300);
    let st = ""; try { const j = JSON.parse(body); st = j.substatus || j.status || ""; } catch { /* not json */ }
    const line = r.ok ? `${who} ${amt}: retried${st ? ` (${st})` : ""}` : `${who} ${amt}: Whop refused retry ${r.status} ${body.slice(0, 120)}`;
    out.push(line);
    await whopOwnerPush(env, { title: `Card retry: ${who}`, content: line }).catch(() => {});
  }
  if (!dry && keep.length !== ids.length) await env.CONTACTS.put("cfg:retry_payments", keep.join(","));
  return { ok: true, dry: !!dry, found: found.length, results: out };
}

// Past-due renewals straight from Whop (tries the newer and older list filters; unknown ones are ignored).
async function findPastDue(env, H) {
  const out = new Set();
  for (const q of [`account_id=${WHOP_BIZ}&substatuses=past_due`, `company_id=${WHOP_BIZ}&substatuses=past_due`, `company_id=${WHOP_BIZ}`]) {
    const r = await fetch(`https://api.whop.com/api/v1/payments?${q}&first=100&per=100`, { headers: H });
    if (!r.ok) continue;
    const j = await r.json().catch(() => ({}));
    const rows = j.data || j.payments || [];
    for (const p of rows) if (p && /^pay_/.test(p.id || "") && p.substatus === "past_due") out.add(p.id);
    if (rows.length) break;
  }
  return [...out];
}

// Admin: POST /trial-cut-test {key, user_id, content?} sends a DM only (never cancels anything).
async function trialCutTest(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
  if (!/^user_/.test(b.user_id || "")) return json({ error: "user_id needed" }, 400);
  return json({ dm: await whopDm(env, b.user_id, clip(b.content, 1500) || "test").catch((e) => `error ${e.message}`) });
}

// Admin check: POST /whop-user-test {key, tier, dry?, content?}
async function whopUserTest(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
  const tier = ["daily", "premium", "free"].includes(b.tier) ? b.tier : "premium";
  const res = await whopPostAsUser(env, tier, clip(b.content, 1500) || "test", b.dry !== false);
  return json({ tier, result: res });
}

async function postPlay(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "Wrong key" }, 403);
  const tier = b.tier === "premium" ? "premium" : b.tier === "free" ? "free" : "daily";
  // Announcement / marketing mode: plain chat message, no play header, no "Why:", no footer, no email.
  const announce = clip(b.announce, 2000).trim();
  if (announce) {
    const asUser = await whopPostAsUser(env, tier, announce).catch((e) => `error ${e.message}`);
    if (asUser === "posted") return json({ ok: true, tier, whop: "posted", as: "user" });
    const hook = await cfg(env, `hook_${tier}`);
    if (!hook) return json({ ok: false, tier, whop: "no webhook saved", whop_user_error: asUser }, 207);
    const r = await fetch(hook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: announce }) });
    return json({ ok: r.ok, tier, whop: r.ok ? "posted" : `failed ${r.status}`, whop_user_error: asUser || undefined }, r.ok ? 200 : 207);
  }
  // Structured plays -> one clean line each: "🏒 Red Wings ML (-115) · 1u · 7 PM ET"
  const lines = Array.isArray(b.plays) ? b.plays.slice(0, 10).map(playLine).filter(Boolean) : [];
  const play = lines.length ? lines.join("\n") : clip(b.play, 1500);
  const note = clip(b.why || b.note, 1500);
  // Josh's notes: a lean, not an official play (no units). Can be sent on its own.
  const lean = clip(b.lean, 1500).trim();
  if (!play && !lean) return json({ error: "Type the play first" }, 400);
  const test = b.test === true;
  const label = tier === "premium" ? "Premium play" : tier === "free" ? "Free play of the week" : "Basic play";
  const out = {};

  // 1) Whop chat -> push alert in the Whop app (access follows Whop membership automatically)
  // Post as Josh's own Whop account (no BOT tag) when cfg:whop_user is set; fall back to the chat webhook.
  const content = chatText(label, play, note, test, tier, lean);
  const asUser = await whopPostAsUser(env, tier, content).catch((e) => `error ${e.message}`);
  if (asUser === "posted") out.whop = "posted";
  else {
    if (asUser) out.whop_user_error = asUser;
    const hook = await cfg(env, `hook_${tier}`);
    if (!hook) out.whop = "no webhook saved";
    else {
      const r = await fetch(hook, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }) });
      out.whop = r.ok ? "posted" : `failed ${r.status}`;
    }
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
  return [`${emoji} ${pick}${odds ? ` (${odds})` : ""}`, time].filter(Boolean).join(" · ");
}
function chatText(label, play, note, test, tier, lean) {
  const day = new Date().toLocaleDateString("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" });
  const upsell = tier === "free" ? "\n\nWant a play like this every day? Basic and Premium start with a 3-day trial for $1: tailjosh.com/?go=plans&utm_source=whop" : "";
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
// Each real Basic / Premium post is kept for the day (ET). Someone who starts a trial or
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
// Catch-up source = what was posted in the tier's Whop chat today (Carson 12-16): plays are often typed
// straight into Whop and emailed as SendX newsletters, so the /post log alone misses them.
// Falls back to the /post log (KV today:<tier>) when the chat can't be read.
async function todaysPosts(env, plan) {
  const day = etDay();
  // Each tier reads only its own chat (Carson 12-25): Premium members can't see "Basic plays", and every
  // Basic play is also posted in "Premium plays", so reading both would list it twice.
  const tiers = plan === "premium" ? ["premium"] : ["daily"];
  const chat = [];
  let chatOk = true;
  for (const t of tiers) {
    const r = await whopChatToday(env, t).catch((e) => { console.error("chat read", e); return null; });
    if (r === null) { chatOk = false; break; }
    chat.push(...r);
  }
  if (chatOk) return chat.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const all = [];
  for (const t of tiers) {
    const cur = (await env.CONTACTS.get(`today:${t}`, "json")) || {};
    if (cur.day === day) for (const p of cur.posts || []) all.push({ ...p, tier: t });
  }
  return all.sort((a, b) => String(a.at).localeCompare(String(b.at)));
}
// UTC instant of midnight (America/New_York) for the current ET day.
function etMidnightISO(d = new Date()) {
  const day = etDay(d);
  const guess = new Date(`${day}T00:00:00Z`);
  const etAsUtc = new Date(guess.toLocaleString("en-US", { timeZone: "America/New_York" }) + " UTC");
  return new Date(guess.getTime() + (guess.getTime() - etAsUtc.getTime())).toISOString();
}
// Messages posted today (ET) in a tier's Whop chat by the team (Josh) or the posting webhook.
// Returns [] when nothing was posted, null when the chat can't be read.
async function whopChatToday(env, tier) {
  const keys = [(String(env.WHOP_APP_API_KEY || "").match(/apik_[A-Za-z0-9_-]+/) || [])[0], env.WHOP_API_KEY].filter(Boolean);
  if (!keys.length || !WHOP_CHAT[tier]) return null;
  // Look back to 4 PM ET the day before: plays for today are sometimes posted the night before
  // (e.g. Christmas plays went out 11 PM ET Dec 24). Those early posts only count when they name
  // today's date ("Dec 25"), so last night's recap or extra plays aren't resent.
  const midnight = etMidnightISO();
  const since = new Date(new Date(midnight).getTime() - 8 * 3600 * 1000).toISOString();
  const todayLabel = new Date().toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
  const q = new URLSearchParams({ channel_id: WHOP_CHAT[tier], created_after: since, first: "50" });
  let last = "";
  for (const k of keys) {
    const r = await fetch(`https://api.whop.com/api/v1/messages?${q}`, { headers: { Authorization: `Bearer ${k}`, "Api-Version-Date": "2026-11-20" } });
    if (!r.ok) { last = `${r.status} ${(await r.text()).slice(0, 200)}`; continue; }
    const j = await r.json();
    const label = tier === "premium" ? "Premium plays" : "Basic plays";
    return (j.data || [])
      .filter((m) => !m.deleted_at && m.message_type !== "system" && (m.author_is_team_member || m.custom_author || !m.author))
      .map((m) => ({ label, tier, at: m.created_at, chat: String(m.plain_content || m.content || "").replace(/\*\*|__/g, "").trim() }))
      .filter((m) => m.chat)
      .filter((m) => new Date(m.at) >= new Date(midnight) || new RegExp(`\\b${todayLabel}\\b`).test(m.chat));
  }
  console.error("Whop chat read failed", tier, last);
  return null;
}
function catchupEmail(c, posts) {
  const p = 'style="margin:0 0 16px;line-height:24px;color:#222;font-size:16px"';
  const a = 'style="color:#1a0dab"';
  const chat = c.plan === "premium" ? "Premium plays" : "Basic plays";
  const name = c.first_name ? ` ${esc(c.first_name)}` : "";
  const blocks = posts.map((x) => {
    const when = new Date(x.at).toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
    return `<p style="margin:0 0 6px;color:#777;font-size:13px">${esc(x.label)} · sent ${esc(when)} ET</p>
${x.chat ? `<p style="margin:0 0 18px;font-size:16px;line-height:25px;color:#111">${nl(x.chat)}</p>` : ""}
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

// Backup trial welcome: sent by the worker only while cfg trial_welcome is "on" (SendX trial workflow down).
// Template lives in KV tpl:trial_welcome ({subject, preview, html}), set with POST /trial-welcome. Once per person.
async function trialWelcome(env, c, force) {
  if (!force && (await cfg(env, "trial_welcome")) !== "on") return { trial_welcome: "off" };
  const t = await env.CONTACTS.get("tpl:trial_welcome", "json");
  if (!t || !t.html) return { trial_welcome: "no template" };
  const k = `tw:${c.email}`;
  if (!force && (await env.CONTACTS.get(k))) return { trial_welcome: "already sent" };
  const res = await sendToOne(env, c, { name: `TRIAL WELCOME ${c.email} ${new Date().toISOString()}`, subject: t.subject, preview: t.preview, html: t.html });
  if (res === "sent" && !force) await env.CONTACTS.put(k, "1", { expirationTtl: 30 * 86400 });
  console.log("trial welcome", c.email, res);
  return { trial_welcome: res };
}
// POST /trial-welcome {key, subject, preview, html} saves the template; {key, show:true} shows it;
// {key, test:true, email?, first_name?} sends it to one address (default Carson's test inbox).
async function trialWelcomeAdmin(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "forbidden" }, 403);
  if (b.html) await env.CONTACTS.put("tpl:trial_welcome", JSON.stringify({ subject: clip(b.subject, 200), preview: clip(b.preview, 200), html: String(b.html).slice(0, 60000) }));
  const t = (await env.CONTACTS.get("tpl:trial_welcome", "json")) || {};
  const out = { ok: true, on: (await cfg(env, "trial_welcome")) === "on", subject: t.subject, html_len: (t.html || "").length };
  if (b.test) out.test = await trialWelcome(env, { email: String(b.email || "carsonpeters77@gmail.com").toLowerCase(), first_name: b.first_name || "Test", plan: "daily" }, true);
  return json(out);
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
  if (b.list) return json({ ok: true, since: etMidnightISO(), posts, daily: await whopChatToday(env, "daily"), premium: await whopChatToday(env, "premium") });
  if (!posts.length || b.sample) posts = [{ label: "Basic play", tier: "daily", at: new Date().toISOString(),
    play: "🥊 Oliveira vs Lopes OVER 2.5 rounds (+108)", note: "Sample play for the preview." }];
  if (b.preview) return new Response(catchupEmail(c, posts).html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  return json({ ok: true, ...(await catchUp(env, c, true)) });
}

function playEmail(label, play, note, when, tier, lean) {
  const p = 'style="margin:0 0 16px;line-height:24px;color:#222;font-size:16px"';
  const chat = tier === "premium" ? "Premium plays" : tier === "free" ? "Free play of the week" : "Basic plays";
  const a = 'style="color:#1a0dab"';
  const app = tier === "free"
    ? `<b>Get the next one as a phone notification (free):</b> download the Whop app (<a ${a} href="${APP_IOS}">iPhone</a> · <a ${a} href="${APP_ANDROID}">Android</a>), then <a ${a} href="${FREE_JOIN}">join the free play here</a> with this same email and turn notifications to Everything.`
    : `<b>Get it as a phone notification:</b> open the Whop app (<a ${a} href="${APP_IOS}">iPhone</a> · <a ${a} href="${APP_ANDROID}">Android</a>), sign in with this same email, open Tail Josh &gt; <b>${chat}</b>, tap the bell and pick Everything.`;
  const upsell = tier === "free"
    ? `<p ${p}>Want a play like this every day? Basic and Premium both start with a 3-day trial for $1. <a ${a} href="https://tailjosh.com/?go=plans&utm_source=email&utm_medium=email&utm_campaign=free_play_email">See the plans</a>.</p>` : "";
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
<div class="seg"><button type="button" id="t-daily" class="on">Basic plays<br><small>All paid members</small></button><button type="button" id="t-premium">Premium plays<br><small>Premium only</small></button><button type="button" id="t-free">Free play of the week<br><small>Everyone</small></button></div>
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
function line(x){let o=x.odds;if(/^\\d+$/.test(o))o="+"+o;const u=x.units.replace(/u(nits?)?$/i,"");return[(E[x.sport]?E[x.sport]+" ":"")+x.pick+(o?" ("+o+")":""),x.time].filter(Boolean).join(" · ")}
function pv(){const ps=plays();const day=new Date().toLocaleDateString("en-US",{timeZone:"America/New_York",weekday:"short",month:"short",day:"numeric"});const w=$("why").value.trim();const ln=$("lean").value.trim();
$("pv").textContent=(tier==="premium"?"PREMIUM PLAY":tier==="free"?"FREE PLAY OF THE WEEK":"BASIC PLAY")+" · "+day+"\\n\\n"+(ps.length?ps.map(line).join("\\n")+(w?"\\n\\nWhy: "+w:""):(ln?"":"(your play shows here)"))+(ln?(ps.length?"\\n\\n":"")+"📝 JOSH'S NOTES (a lean, not a play)\\n"+ln:"")+(tier==="free"?"\\n\\nWant a play like this every day? Basic and Premium start with a 3-day trial for $1: tailjosh.com/?go=plans&utm_source=whop":"")+"\\n\\n21+ · Bet only what you can afford to lose."}
$("add").onclick=addPlay;$("why").oninput=pv;$("lean").oninput=pv;addPlay();
try{$("key").value=localStorage.getItem("tjkey")||""}catch(e){}
for(const t of ["daily","premium","free"])$("t-"+t).onclick=()=>{tier=t;for(const u of ["daily","premium","free"])$("t-"+u).classList.toggle("on",t===u);pv()};
$("go").onclick=async()=>{const ps=plays();const ln=$("lean").value.trim();if(!ps.length&&!ln){$("out").textContent="Type the pick (or your notes) first.";return}
if(ps.some(x=>!x.sport)){$("out").textContent="Choose the sport for each play first.";return}
const who=tier==="premium"?"Premium members":tier==="free"?"the free-play list + Free play of the week chat":"all paid members (Basic + Premium)";if(!window.confirm("Send to "+who+" now?\\n\\n"+(ps.length?ps.map(line).join("\\n"):"Josh's notes only")))return;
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
const G={free:["Free play (email only)","#3a3a44","#ddd"],trial:["Trial","#2b4a7a","#fff"],daily:["Basic","#7a5a12","#fff"],premium:["Premium","#ffb238","#111"],past_due:["Card failed","#8a2b2b","#fff"],canceled:["Cancelled","#555","#fff"]};
function grp(m){if(m.status==="past_due")return"past_due";if(m.status==="canceled")return"canceled";if(m.status==="trial")return"trial";if(m.status==="active")return m.plan==="premium"?"premium":"daily";return"free"}
function days(d){if(!d)return"";const n=Math.floor((Date.now()-new Date(d))/864e5);return n<=0?"today":n===1?"1 day ago":n+" days ago"}
function esc(x){return String(x||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
function draw(){const q=$("q").value.trim().toLowerCase();const cnt={all:all.length};for(const m of all){const g=grp(m);cnt[g]=(cnt[g]||0)+1}
$("chips").innerHTML=["all",...Object.keys(G)].map(k=>'<button type="button" class="chip'+(f===k?" on":"")+'" data-k="'+k+'">'+(k==="all"?"Everyone":G[k][0])+"<b>"+(cnt[k]||0)+"</b></button>").join("");
document.querySelectorAll(".chip").forEach(b=>b.onclick=()=>{f=b.dataset.k;draw()});
const rows=all.filter(m=>(f==="all"||grp(m)===f)&&(!q||(m.name+" "+m.email).toLowerCase().includes(q)));
$("list").innerHTML=rows.length?rows.map(m=>{const g=G[grp(m)];const t=grp(m)==="trial"&&m.plan!=="free"?" ("+(m.plan==="premium"?"Premium":"Basic")+")":"";
return'<div class="card"><div class="top"><div><div class="nm">'+esc(m.name||"(no name)")+'</div><div class="em">'+esc(m.email)+'</div></div><span class="tag" style="background:'+g[1]+';color:'+g[2]+'">'+g[0]+t+'</span></div>'
+'<div class="meta">Joined '+(m.created?new Date(m.created).toLocaleDateString("en-US",{month:"short",day:"numeric"})+" ("+days(m.created)+")":"?")
+(m.source?" · from "+esc(m.source):" · from site")+(m.phone?" · phone"+(m.sms?" (texts OK)":""):"")+(m.billing==="annual"?" · annual":"")
+(m.updated&&m.updated!==m.created?" · last change "+days(m.updated):"")+"</div></div>"}).join(""):'<p>No one here yet.</p>'}
async function load(){$("out").textContent="Loading...";try{const r=await fetch("/members",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({key:$("key").value})});const j=await r.json();
if(j.error){$("out").textContent=j.error;return}try{localStorage.setItem("tjkey",$("key").value)}catch(e){}all=j.members;$("login").hidden=true;$("app").hidden=false;$("out").textContent="";draw()}catch(e){$("out").textContent="Network error, try again."}}
$("go").onclick=load;$("q").oninput=draw;try{const k=localStorage.getItem("tjkey");if(k){$("key").value=k;load()}}catch(e){}}</script></body></html>`;

// ============================================================
// Funnel analytics (Cloudflare D1 database, binding DB)
//
//   POST /t                    <- tailjosh.com beacons: visit, section seen, scroll depth, clicks, plan clicks
//   GET  /stats                -> Josh's phone dashboard (admin key on the page, same as /members)
//   POST /stats {key, range}   -> the numbers for it
//   cron (daily)               -> "what's working" email readout to Josh
//
// Every visitor gets a random id (tj_vid) in their browser. The first ad that brought them
// (utm_*) is kept on that id. Signups (/lead) carry the id; Whop trials/payments are matched by
// email, or by the /welcome page Whop sends them to right after checkout (same browser).
// So each lead, trial and payment is credited to an ad, a source, or an email.
// ============================================================
let schemaReady = false;
async function adb(env) {
  if (!env.DB) return null;
  if (!schemaReady) {
    await env.DB.batch([
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS visitors (vid TEXT PRIMARY KEY, first_ts INTEGER, last_ts INTEGER, sessions INTEGER DEFAULT 1,
        src TEXT, med TEXT, camp TEXT, ad TEXT, term TEXT, ref TEXT, landing TEXT, go TEXT, device TEXT, app TEXT, country TEXT, region TEXT,
        email TEXT, fbp TEXT, fbc TEXT, ua TEXT, ip TEXT)`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS events (ts INTEGER, vid TEXT, sid TEXT, t TEXT, n TEXT, v INTEGER)`),
      env.DB.prepare(`CREATE INDEX IF NOT EXISTS ev_ts ON events (ts)`),
      env.DB.prepare(`CREATE INDEX IF NOT EXISTS ev_t ON events (t, ts)`),
      env.DB.prepare(`CREATE INDEX IF NOT EXISTS vis_first ON visitors (first_ts)`),
      env.DB.prepare(`CREATE TABLE IF NOT EXISTS convs (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, kind TEXT, email TEXT, plan TEXT,
        value REAL, vid TEXT, src TEXT, med TEXT, camp TEXT, ad TEXT, matched TEXT, UNIQUE (kind, email, plan))`),
    ]);
    schemaReady = true;
  }
  return env.DB;
}
const BOT_UA = /bot|crawl|spider|preview|facebookexternalhit|headless|lighthouse|python|curl|wget/i;
function refHost(ref) {
  try {
    const h = new URL(ref).hostname.replace(/^www\./, "");
    if (!h || h.endsWith("tailjosh.com")) return "";
    if (/facebook\.com$|fb\.com$/.test(h)) return "facebook";
    if (/instagram\.com$/.test(h)) return "instagram";
    if (/google\./.test(h)) return "google";
    if (/youtube\.com$/.test(h)) return "youtube";
    if (/whop\.com$/.test(h)) return "whop";
    return h;
  } catch { return ""; }
}
function deviceOf(ua) {
  const d = /iPhone|iPad|iPod/i.test(ua) ? "iPhone" : /Android/i.test(ua) ? "Android" : "Computer";
  const app = /Instagram/i.test(ua) ? "Instagram app" : /FBAN|FBAV|FB_IAB/i.test(ua) ? "Facebook app" : "Browser";
  return [d, app];
}

// POST /t (text/plain JSON via sendBeacon, so no CORS preflight)
async function collect(req, env) {
  const ok = new Response(null, { status: 204, headers: corsHeaders(req) });
  const D = await adb(env);
  const ua = req.headers.get("user-agent") || "";
  if (!D || BOT_UA.test(ua)) return ok;
  let b;
  try { b = JSON.parse(await req.text()); } catch { return ok; }
  const vid = clip(b.vid, 64);
  if (!vid || !Array.isArray(b.events) || !b.events.length) return ok;
  const now = Date.now();
  const [device, app] = deviceOf(ua);
  const src = clip(b.utm_source, 60).toLowerCase() || refHost(b.ref) || "direct";
  const cf = req.cf || {};
  const isVisit = b.events.some((e) => e && e.t === "visit") ? 1 : 0;
  await D.prepare(`INSERT INTO visitors (vid, first_ts, last_ts, sessions, src, med, camp, ad, term, ref, landing, go, device, app, country, region, ua, ip)
    VALUES (?1, ?2, ?2, 1, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
    ON CONFLICT (vid) DO UPDATE SET last_ts = ?2, sessions = sessions + ?17,
      src = CASE WHEN visitors.camp = '' AND ?5 <> '' THEN ?3 ELSE visitors.src END,
      med = CASE WHEN visitors.camp = '' AND ?5 <> '' THEN ?4 ELSE visitors.med END,
      ad = CASE WHEN visitors.camp = '' AND ?5 <> '' THEN ?6 ELSE visitors.ad END,
      term = CASE WHEN visitors.camp = '' AND ?5 <> '' THEN ?7 ELSE visitors.term END,
      camp = CASE WHEN visitors.camp = '' AND ?5 <> '' THEN ?5 ELSE visitors.camp END`)
    .bind(vid, now, src, clip(b.utm_medium, 60), clip(tidyAd(b.utm_campaign), 120), clip(tidyAd(b.utm_content), 120), clip(b.utm_term, 120),
      clip(b.ref, 300), clip(b.page, 300), clip(b.go, 20), device, app, String(cf.country || ""), String(cf.regionCode || ""),
      clip(ua, 400), req.headers.get("cf-connecting-ip") || "", isVisit).run();
  const evs = b.events.slice(0, 60).filter((e) => e && typeof e.t === "string");
  await D.batch(evs.map((e) => D.prepare(`INSERT INTO events (ts, vid, sid, t, n, v) VALUES (?, ?, ?, ?, ?, ?)`)
    .bind(now, vid, clip(b.sid, 64), clip(e.t, 30), clip(e.n, 60), Number.isFinite(e.v) ? Math.min(Math.round(e.v), 86400) : null)));
  // Back from a Whop checkout: link this browser to the trial Whop already told us about (if any).
  const ret = evs.find((e) => e.t === "checkout_return");
  if (ret) await linkReturn(env, D, vid, String(ret.n || "").split(":")[0], now).catch((e) => console.error("linkReturn", e));
  return ok;
}

async function visitorAttr(D, vid) {
  if (!D || !vid) return null;
  return await D.prepare(`SELECT * FROM visitors WHERE vid = ?`).bind(vid).first();
}
// Record a lead / trial / paid / cancel, credited to the visitor's first ad (or the contact's saved UTMs).
async function recordConv(env, kind, c, plan, value, vid, matched) {
  const D = await adb(env);
  if (!D) return;
  const v = await visitorAttr(D, vid);
  const a = v && (v.camp || v.src !== "direct" || !c.utm_source)
    ? { src: v.src, med: v.med, camp: v.camp, ad: v.ad }
    : { src: (c.utm_source || "direct").toLowerCase(), med: c.utm_medium || "", camp: c.utm_campaign || "", ad: c.utm_content || "" };
  await D.prepare(`INSERT OR IGNORE INTO convs (ts, kind, email, plan, value, vid, src, med, camp, ad, matched) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(Date.now(), kind, c.email, plan, value || 0, vid || "", a.src, a.med, a.camp, a.ad, matched || "").run();
  if (vid) await D.prepare(`UPDATE visitors SET email = ? WHERE vid = ? AND (email IS NULL OR email = '')`).bind(c.email, vid).run();
}
// Whop told us about a trial but we didn't know the browser yet: find who just came back from checkout
// (or clicked that plan) in the last 2 hours and isn't already someone else.
async function findCheckoutVisitor(D, plan, email) {
  const since = Date.now() - 2 * 3600e3;
  const like = plan === "premium" ? "premium%" : "daily%";
  for (const [t, how] of [["checkout_return", "return"], ["plan_click", "click"]]) {
    const r = await D.prepare(`SELECT e.vid FROM events e JOIN visitors v ON v.vid = e.vid
      WHERE e.t = ? AND e.n LIKE ? AND e.ts >= ? AND (v.email IS NULL OR v.email = '' OR v.email = ?)
      ORDER BY e.ts DESC LIMIT 1`).bind(t, like, since, email).first();
    if (r && r.vid) return [r.vid, how];
  }
  return ["", "none"];
}
async function linkReturn(env, D, vid, plan, now) {
  const conv = await D.prepare(`SELECT id, email FROM convs WHERE kind = 'trial' AND plan = ? AND ts >= ? AND (vid = '' OR vid IS NULL) ORDER BY ts DESC LIMIT 1`)
    .bind(plan, now - 2 * 3600e3).first();
  if (!conv) return;
  const v = await visitorAttr(D, vid);
  if (!v || (v.email && v.email !== conv.email)) return;
  await D.prepare(`UPDATE convs SET vid = ?, src = ?, med = ?, camp = ?, ad = ?, matched = 'return' WHERE email = ? AND plan = ? AND (vid = '' OR vid IS NULL)`)
    .bind(vid, v.src, v.med, v.camp, v.ad, conv.email, plan).run();
  await D.prepare(`UPDATE visitors SET email = ? WHERE vid = ?`).bind(conv.email, vid).run();
  const c = await getContact(env, conv.email);
  if (c && !c.vid) { c.vid = vid; await putContact(env, c); }
}

// Called from the Whop webhook after a status change.
const PLAN_PRICE = { daily: 30, premium: 49.99, premium_annual: 349 };
async function whopFunnel(env, c, prev, m) {
  const D = await adb(env);
  const PAID = ["trial", "active"];
  const samePlanBefore = prev.plan === c.plan;
  const price = c.plan === "premium" && c.billing === "annual" ? PLAN_PRICE.premium_annual : PLAN_PRICE[c.plan] || 0;
  let kind = null, value = 0;
  if (c.status === "trial" && !(samePlanBefore && PAID.includes(prev.status))) { kind = "trial"; value = 0; }
  else if (c.status === "active" && !(samePlanBefore && prev.status === "active")) {
    kind = "paid"; value = m && m.promo_code_id ? Math.round(price * 50) / 100 : price; // XMAS50 = half the first payment
  } else if (c.status === "canceled" && prev.status !== "canceled") kind = "cancel";
  if (!kind) return null;
  let vid = c.vid || "", how = vid ? "email" : "none";
  if (!vid && D && kind === "trial") {
    // Give the /welcome page a moment to report back first (it usually loads a few seconds after checkout).
    await new Promise((r) => setTimeout(r, 12000));
    [vid, how] = await findCheckoutVisitor(D, c.plan, c.email);
    if (vid) { const fresh = (await getContact(env, c.email)) || c; fresh.vid = vid; await putContact(env, fresh); }
  }
  await recordConv(env, kind, c, c.plan, value, vid, how);
  if (kind === "trial" || kind === "paid") {
    const v = await visitorAttr(D, vid);
    await metaCapiEvent(env, {
      name: kind === "trial" ? "StartTrial" : "Purchase",
      event_id: kind === "trial" ? (vid ? `st-${vid}-${c.plan}` : `st-${m && m.id || c.email}`) : `pu-${m && m.id || c.email}-${c.plan}`,
      email: c.email, phone: c.phone, first_name: c.first_name,
      ip: v && v.ip, ua: v && v.ua, fbp: c.fbp || (v && v.fbp), fbc: c.fbc || (v && v.fbc) || (c.fbclid ? `fb.1.${Date.now()}.${c.fbclid}` : ""),
      url: "https://tailjosh.com/welcome/",
      custom: kind === "trial" ? { value: price, currency: "USD", predicted_ltv: price * 3, content_name: c.plan } : { value, currency: "USD", content_name: c.plan },
    }).catch((e) => console.error("capi " + kind, e));
  }
  return kind;
}
async function metaCapiEvent(env, o) {
  if (!env.META_CAPI_TOKEN) return;
  const pixel = env.META_PIXEL_ID || "1617925226753135";
  const user_data = { em: [await sha256(o.email)], external_id: [await sha256(o.email)] };
  if (o.phone) user_data.ph = [await sha256(String(o.phone).replace(/\D/g, ""))];
  if (o.first_name) user_data.fn = [await sha256(String(o.first_name).toLowerCase())];
  if (o.ip) user_data.client_ip_address = o.ip;
  if (o.ua) user_data.client_user_agent = o.ua;
  if (o.fbp) user_data.fbp = o.fbp;
  if (o.fbc) user_data.fbc = o.fbc;
  const event = { event_name: o.name, event_time: Math.floor(Date.now() / 1000), action_source: "website",
    event_source_url: o.url, user_data, custom_data: o.custom, event_id: o.event_id };
  const body = { data: [event], access_token: env.META_CAPI_TOKEN };
  if (env.META_TEST_EVENT_CODE) body.test_event_code = env.META_TEST_EVENT_CODE;
  const r = await fetch(`https://graph.facebook.com/${env.META_API_VERSION || "v26.0"}/${pixel}/events`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`capi ${r.status} ${await r.text()}`);
}

// ---------------- Stats ----------------
// Day boundaries in Pacific time (Josh's time zone).
function ptMidnight(daysAgo = 0) {
  const now = new Date();
  const pt = new Date(now.toLocaleString("en-US", { timeZone: "America/Los_Angeles" }));
  const offset = now.getTime() - pt.getTime();
  pt.setHours(0, 0, 0, 0);
  return pt.getTime() + offset - daysAgo * 864e5;
}
function ptDay(ts) { return new Date(ts).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }); }
const SECTIONS = ["hero", "wins", "reviews", "free_form", "how", "plans", "faq"];

async function computeStats(env, from, to) {
  const D = await adb(env);
  if (!D) return { error: "Analytics database not connected yet." };
  const [vis, evs, convs, spend] = await Promise.all([
    D.prepare(`SELECT vid, first_ts, src, med, camp, ad, go, device, app, country FROM visitors WHERE first_ts >= ? AND first_ts < ?`).bind(from, to).all(),
    D.prepare(`SELECT ts, vid, t, n, v FROM events WHERE ts >= ? AND ts < ? AND t IN ('section','scroll','plan_click','cta','time','view','visit')`).bind(from, to).all(),
    D.prepare(`SELECT ts, kind, email, plan, value, src, med, camp, ad, matched FROM convs WHERE ts >= ? AND ts < ? ORDER BY ts DESC`).bind(from, to).all(),
    metaSpend(env, from, to).catch((e) => ({ error: String(e.message || e) })),
  ]);
  const keyOf = (r) => tidyAd(r.ad) || tidyAd(r.camp) || (r.src === "direct" ? "Direct / unknown" : r.src);
  const srcOf = (r) => (r.med === "email" || r.src === "email" ? "email" : r.src || "direct");
  const byVid = new Map();
  for (const v of vis.results) byVid.set(v.vid, { ...v, secs: new Set(), scroll: 0, time: 0, plan: false, ctas: 0 });
  const allVid = new Map(); // events from returning visitors too (for section/CTA totals)
  const ctas = {}, planClicks = {};
  for (const e of evs.results) {
    const p = byVid.get(e.vid);
    if (e.t === "cta") ctas[e.n] = (ctas[e.n] || 0) + 1;
    if (e.t === "plan_click") planClicks[e.n] = (planClicks[e.n] || 0) + 1;
    if (!p) { allVid.set(e.vid, 1); continue; }
    if (e.t === "section") p.secs.add(e.n);
    if (e.t === "scroll") p.scroll = Math.max(p.scroll, Number(e.n) || 0);
    if (e.t === "time") p.time += e.v || 0;
    if (e.t === "plan_click") p.plan = true;
  }
  const blank = () => ({ visitors: 0, engaged: 0, saw_plans: 0, plan_clicks: 0, leads: 0, trials: 0, paid: 0, revenue: 0, cancels: 0, time: 0 });
  const rows = new Map(), srcs = new Map(), devs = new Map(), lands = new Map();
  const add = (m, k) => { if (!m.has(k)) m.set(k, blank()); return m.get(k); };
  const secReach = Object.fromEntries(SECTIONS.map((s) => [s, 0]));
  const scrollDist = { 25: 0, 50: 0, 75: 0, 90: 0 };
  const T = blank();
  for (const p of byVid.values()) {
    const engaged = p.scroll >= 50 || p.time >= 20 || p.secs.size >= 3;
    for (const r of [T, add(rows, keyOf(p)), add(srcs, srcOf(p)), add(devs, `${p.device} · ${p.app}`), add(lands, p.go ? `?go=${p.go}` : "Top of page")]) {
      r.visitors++; if (engaged) r.engaged++; if (p.secs.has("plans")) r.saw_plans++; if (p.plan) r.plan_clicks++; r.time += p.time;
    }
    p.secs.forEach((s) => { if (s in secReach) secReach[s]++; });
    for (const m of [25, 50, 75, 90]) if (p.scroll >= m) scrollDist[m]++;
  }
  const K = { lead: "leads", trial: "trials", paid: "paid", cancel: "cancels" };
  for (const c of convs.results) {
    for (const r of [T, add(rows, keyOf(c)), add(srcs, srcOf(c))]) { r[K[c.kind]]++; if (c.kind === "paid") r.revenue += c.value || 0; }
  }
  // Spend per ad from Meta (optional; needs META_ADS_TOKEN). Matched to utm_content = ad name.
  if (spend && spend.ads) for (const s of spend.ads) { const r = rows.get(s.ad) || add(rows, s.ad); r.spend = (r.spend || 0) + s.spend; r.link_clicks = (r.link_clicks || 0) + s.clicks; }
  if (spend && spend.total != null) T.spend = spend.total;
  const days = new Map();
  for (const v of vis.results) { const d = ptDay(v.first_ts); add(days, d).visitors++; }
  for (const c of convs.results) { const d = add(days, ptDay(c.ts)); d[K[c.kind]]++; }
  const list = (m) => [...m.entries()].map(([k, r]) => ({ key: k, ...r })).sort((a, z) => z.visitors + z.leads * 5 + z.trials * 20 - (a.visitors + a.leads * 5 + a.trials * 20));
  const mask = (e) => { const [u, d] = String(e).split("@"); return (u || "").slice(0, 2) + "***@" + (d || ""); };
  return {
    from, to, totals: T, byAd: list(rows), bySource: list(srcs), byDevice: list(devs), byLanding: list(lands),
    sections: SECTIONS.map((s) => ({ key: s, visitors: secReach[s] })), scroll: scrollDist, ctas, planClicks,
    daily: [...days.entries()].sort().map(([d, r]) => ({ day: d, ...r })),
    recent: convs.results.slice(0, 25).map((c) => ({ ts: c.ts, kind: c.kind, plan: c.plan, value: c.value, who: mask(c.email), from: keyOf(c), how: c.matched })),
    spendNote: spend && spend.error ? spend.error : spend && spend.ads ? "" : "Ad spend not connected (add META_ADS_TOKEN).",
    readout: readout(list(rows), T),
  };
}

// Plain-English winners and losers. Only judges an ad once it has enough visitors to mean something.
function readout(rows, T) {
  const out = [];
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
  const rated = rows.filter((r) => r.visitors >= 25 && r.key !== "Direct / unknown");
  const lr = (r) => (r.leads + r.trials * 2) / r.visitors;
  if (T.visitors) out.push(`${T.visitors} new visitors -> ${T.leads} free signups (${pct(T.leads, T.visitors)}%), ${T.trials} trials, ${T.paid} paid.`);
  if (rated.length >= 2) {
    const s = [...rated].sort((a, z) => lr(z) - lr(a));
    const best = s[0], worst = s[s.length - 1];
    out.push(`WINNER: "${best.key}" turns ${pct(best.leads, best.visitors)}% of visitors into signups (${best.leads} signups, ${best.trials} trials from ${best.visitors} visitors).`);
    if (lr(worst) < lr(best) * 0.6) out.push(`LOSER: "${worst.key}" only ${pct(worst.leads, worst.visitors)}% (${worst.leads} signups from ${worst.visitors} visitors). Consider pausing it or changing the hook.`);
    const cpl = rated.filter((r) => r.spend && r.leads).map((r) => ({ k: r.key, v: r.spend / r.leads })).sort((a, z) => a.v - z.v);
    if (cpl.length >= 2) out.push(`Cheapest signup: "${cpl[0].k}" at $${cpl[0].v.toFixed(2)}; most expensive: "${cpl[cpl.length - 1].k}" at $${cpl[cpl.length - 1].v.toFixed(2)}.`);
  } else if (T.visitors) out.push("Not enough visitors per ad yet to call a winner (needs 25+ each).");
  if (T.visitors >= 20) {
    if (T.saw_plans / T.visitors < 0.3) out.push(`Only ${pct(T.saw_plans, T.visitors)}% of visitors scroll down to the plans. The page above them is where people drop.`);
    if (T.saw_plans >= 10 && T.plan_clicks / T.saw_plans < 0.1) out.push(`${pct(T.plan_clicks, T.saw_plans)}% of people who see the plans click one. The plans/price block may need work.`);
  }
  return out;
}

// Optional: spend per ad from the Meta Marketing API (secret META_ADS_TOKEN with ads_read).
async function metaSpend(env, from, to) {
  if (!env.META_ADS_TOKEN) return null;
  const act = env.META_AD_ACCOUNT || "act_1723593526103174";
  const d = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" }); // ad account is in ET
  const u = new URL(`https://graph.facebook.com/${env.META_API_VERSION || "v26.0"}/${act}/insights`);
  u.searchParams.set("level", "ad");
  u.searchParams.set("fields", "ad_name,spend,inline_link_clicks");
  u.searchParams.set("time_range", JSON.stringify({ since: d(from), until: d(to - 1) }));
  u.searchParams.set("limit", "200");
  u.searchParams.set("access_token", env.META_ADS_TOKEN);
  const r = await fetch(u);
  const j = await r.json();
  if (!r.ok) throw new Error((j.error && j.error.message) || `meta ${r.status}`);
  const ads = (j.data || []).map((x) => ({ ad: x.ad_name, spend: Number(x.spend) || 0, clicks: Number(x.inline_link_clicks) || 0 }));
  return { ads, total: ads.reduce((s, a) => s + a.spend, 0) };
}

async function stats(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "Wrong key" }, 403);
  const now = Date.now();
  const R = { today: [ptMidnight(0), now], yesterday: [ptMidnight(1), ptMidnight(0)], "7d": [ptMidnight(6), now], "30d": [ptMidnight(29), now], all: [0, now] };
  const [from, to] = R[b.range] || R["7d"];
  return json({ ok: true, range: b.range || "7d", ...(await computeStats(env, from, to)) });
}

// POST /stats-backfill {key}: add every contact saved before analytics existed (leads/trials/paid with their UTMs).
async function statsBackfill(req, env) {
  const b = await req.json().catch(() => ({}));
  if (!env.ADMIN_KEY || b.key !== env.ADMIN_KEY) return json({ error: "Wrong key" }, 403);
  const D = await adb(env);
  if (!D) return json({ error: "no DB" }, 500);
  let cursor, n = 0;
  do {
    const page = await env.CONTACTS.list({ prefix: "c:", cursor });
    for (const k of page.keys) {
      const c = await env.CONTACTS.get(k.name, "json");
      if (!c || !c.email) continue;
      const a = [Date.parse(c.created_at) || Date.now(), c.email, (c.utm_source || "direct").toLowerCase(), c.utm_medium || "", c.utm_campaign || "", c.utm_content || ""];
      const ins = (kind, plan, ts, value) => D.prepare(`INSERT OR IGNORE INTO convs (ts, kind, email, plan, value, vid, src, med, camp, ad, matched) VALUES (?,?,?,?,?,'',?,?,?,?,'backfill')`)
        .bind(ts, kind, c.email, plan, value, a[2], a[3], a[4], a[5]);
      const q = [];
      if (c.plan === "free" || c.utm_source || c.status === "lead") q.push(ins("lead", "free", a[0], 0));
      const upd = Date.parse(c.updated_at) || a[0];
      if (c.plan !== "free" && ["trial", "active", "past_due", "canceled"].includes(c.status)) q.push(ins("trial", c.plan, upd, 0));
      if (c.plan !== "free" && c.status === "active") q.push(ins("paid", c.plan, upd, c.plan === "premium" ? (c.billing === "annual" ? 349 : 49.99) : 30));
      if (c.plan !== "free" && c.status === "canceled") q.push(ins("cancel", c.plan, upd, 0));
      if (q.length) { await D.batch(q); n++; }
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return json({ ok: true, contacts: n });
}

// Daily email to Josh: yesterday + last 7 days, winners and losers (cron trigger, 7 AM PT).
async function dailyReadout(env) {
  const y = await computeStats(env, ptMidnight(1), ptMidnight(0));
  const w = await computeStats(env, ptMidnight(7), ptMidnight(0));
  if (y.error) return;
  const esc = (x) => String(x).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "-");
  const table = (rows) => `<table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="color:#777;text-align:left"><th style="padding:4px">Ad / source</th><th>Visits</th><th>Signups</th><th>Trials</th><th>Paid</th><th>Signup %</th>${rows.some((r) => r.spend) ? "<th>Cost/signup</th>" : ""}</tr>${rows.slice(0, 10).map((r) => `<tr style="border-top:1px solid #eee"><td style="padding:6px 4px">${esc(r.key)}</td><td>${r.visitors}</td><td>${r.leads}</td><td>${r.trials}</td><td>${r.paid}</td><td>${pct(r.leads, r.visitors)}</td>${rows.some((x) => x.spend) ? `<td>${r.spend && r.leads ? "$" + (r.spend / r.leads).toFixed(2) : r.spend ? "$" + r.spend.toFixed(0) + " / 0" : "-"}</td>` : ""}</tr>`).join("")}</table>`;
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#f6f5f2;font-family:-apple-system,Segoe UI,Arial,sans-serif;color:#111"><div style="max-width:560px;margin:0 auto;padding:20px 14px">
<p style="font-size:20px;font-weight:700;margin:0 0 6px">📊 Tail Josh daily numbers</p>
<p style="margin:0 0 14px;color:#555">Yesterday: <b>${y.totals.visitors}</b> visitors, <b>${y.totals.leads}</b> signups, <b>${y.totals.trials}</b> trials, <b>${y.totals.paid}</b> paid${y.totals.revenue ? ` ($${y.totals.revenue.toFixed(2)})` : ""}.</p>
<p style="font-weight:700;margin:16px 0 6px">What's working (last 7 days)</p><ul style="margin:0;padding-left:18px;line-height:1.5">${w.readout.map((x) => `<li>${esc(x)}</li>`).join("") || "<li>Not enough data yet.</li>"}</ul>
<p style="font-weight:700;margin:16px 0 6px">By ad, last 7 days</p>${table(w.byAd)}
<p style="margin:22px 0"><a href="${STATS_URL}" style="background:#ffb238;color:#111;text-decoration:none;font-weight:700;padding:12px 18px;border-radius:10px;display:inline-block">Open the full dashboard</a></p>
<p style="color:#999;font-size:12px">Only you get this. Tail Josh</p></div></body></html>`;
  const seg = (await cfg(env, "alert_seg")) || (await cfg(env, "test_seg"));
  const sender = await senderId(env);
  if (!seg || !sender || !env.SENDX_API_KEY) return;
  await fetch("https://api.sendx.io/api/v1/rest/campaign", {
    method: "POST", headers: { "X-Team-ApiKey": env.SENDX_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ name: `READOUT ${ptDay(ptMidnight(1))}`, subject: `📊 Yesterday: ${y.totals.leads} signups, ${y.totals.trials} trials, ${y.totals.paid} paid`, sender,
      previewText: (w.readout[1] || w.readout[0] || "Your daily numbers").slice(0, 120), htmlCode: html, scheduleType: 1, includedSegments: [seg] }) });
}
const STATS_URL = "https://tailjosh-connector.carsonpeters77.workers.dev/stats";

const STATS_PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Numbers · Tail Josh</title><style>
*{box-sizing:border-box}body{margin:0;background:#0b0b0f;color:#f4f1ea;font:15px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
main{max-width:760px;margin:0 auto;padding:18px 14px 70px}h1{font-size:24px;margin:0 0 2px}h2{font-size:17px;margin:26px 0 4px}.sub{color:#a39d92;font-size:13px;margin:0 0 10px}
input{width:100%;font:inherit;font-size:16px;padding:12px;border-radius:10px;border:1px solid #333;background:#16161d;color:#fff}
.btn{margin-top:10px;width:100%;padding:14px;border:0;border-radius:12px;background:#ffb238;color:#111;font:inherit;font-weight:800}
.chips{display:flex;gap:6px;overflow-x:auto;margin:12px 0 4px;padding-bottom:4px}.chip{flex:none;padding:8px 13px;border-radius:999px;border:1px solid #333;background:#16161d;color:#ddd;font:inherit;font-size:14px}.chip.on{background:#ffb238;color:#111;border-color:#ffb238;font-weight:700}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px}.tile{background:#15151c;border:1px solid #24242d;border-radius:14px;padding:12px}.tile b{display:block;font-size:24px;letter-spacing:-.02em}.tile span{color:#a39d92;font-size:12px}
.read{background:#1a1509;border:1px solid rgba(255,178,56,.35);border-radius:14px;padding:12px 14px;margin-top:12px}.read li{margin:4px 0}.read ul{margin:0;padding-left:18px}
.bar{display:grid;grid-template-columns:118px 1fr 92px;align-items:center;gap:8px;margin:7px 0;font-size:14px}.track{height:14px;background:#1c1c24;border-radius:4px;overflow:hidden}.fill{height:100%;background:#ffb238;border-radius:0 4px 4px 0;min-width:2px}
.bar .n{text-align:right;color:#ddd;font-variant-numeric:tabular-nums}.bar .n small{color:#8d877c}
.tw{overflow-x:auto;border:1px solid #24242d;border-radius:12px;margin-top:8px}table{border-collapse:collapse;width:100%;font-size:13px;font-variant-numeric:tabular-nums}th,td{padding:8px 9px;text-align:right;white-space:nowrap}th{color:#a39d92;font-weight:600;background:#121218;position:sticky;top:0}td:first-child,th:first-child{text-align:left;position:sticky;left:0;background:#0f0f14;max-width:170px;overflow:hidden;text-overflow:ellipsis}tr+tr td{border-top:1px solid #1e1e26}
.muted{color:#8d877c;font-size:12px}.k{display:inline-block;padding:1px 7px;border-radius:6px;background:#24242d;font-size:12px}
</style></head><body><main><h1>Numbers</h1><p class="sub">Ad → visit → signup → trial → paid. Private: needs your admin key. Your own visits don't count once you open <b>tailjosh.com/?me=1</b> on each device.</p>
<div id="login"><input id="key" type="password" placeholder="Admin key" autocomplete="current-password"><button class="btn" id="go" type="button">Show numbers</button></div>
<div id="app" hidden><div class="chips" id="rng"></div><div id="out"></div></div><p id="msg" class="muted"></p>
<script>
const $=i=>document.getElementById(i),R=[["today","Today"],["yesterday","Yesterday"],["7d","7 days"],["30d","30 days"],["all","All time"]];let range="7d";
const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const pc=(a,b)=>b?Math.round(a/b*100)+"%":"–",money=v=>"$"+(Number.isInteger(v)?v.toLocaleString():v.toFixed(2));
const SEC={hero:"Top (hook)",wins:"Recent wins",reviews:"Member reviews",free_form:"Free play form",how:"How it works",plans:"Plans + prices",faq:"FAQ"};
function bars(items,max){return items.map(([l,v,sub,tip])=>'<div class="bar" title="'+esc(tip||"")+'"><div>'+esc(l)+'</div><div class="track"><div class="fill" style="width:'+(max?Math.max(1,v/max*100):0)+'%"></div></div><div class="n">'+v+(sub?' <small>'+sub+'</small>':'')+'</div></div>').join("")}
function table(rows,cols){return '<div class="tw"><table><tr>'+cols.map(c=>'<th>'+c[0]+'</th>').join("")+'</tr>'+rows.map(r=>'<tr>'+cols.map(c=>'<td title="'+esc(c[0]==="Ad / source"||c[0]==="Source"?r.key:"")+'">'+c[1](r)+'</td>').join("")+'</tr>').join("")+'</table></div>'}
const adCols=[["Ad / source",r=>esc(r.key)],["Visits",r=>r.visitors],["Engaged",r=>pc(r.engaged,r.visitors)],["Saw plans",r=>pc(r.saw_plans,r.visitors)],["Plan click",r=>r.plan_clicks],["Signups",r=>r.leads],["Signup %",r=>pc(r.leads,r.visitors)],["Trials",r=>r.trials],["Paid",r=>r.paid],["Revenue",r=>r.revenue?money(r.revenue):"–"],["Spend",r=>r.spend?money(r.spend):"–"],["$/signup",r=>r.spend&&r.leads?money(r.spend/r.leads):"–"],["$/trial",r=>r.spend&&r.trials?money(r.spend/r.trials):"–"]];
function draw(d){const T=d.totals,o=[];
o.push('<div class="read"><b>What the numbers say</b><ul>'+(d.readout.length?d.readout.map(x=>'<li>'+esc(x)+'</li>').join(""):'<li>No visitors in this range yet.</li>')+'</ul></div>');
o.push('<div class="tiles">'+[["Visitors",T.visitors],["Free signups",T.leads],["Trials",T.trials],["Paid",T.paid],["Revenue",money(T.revenue)],[T.spend!=null?"Ad spend":"Cancels",T.spend!=null?money(T.spend):T.cancels]].map(([l,v])=>'<div class="tile"><b>'+v+'</b><span>'+l+'</span></div>').join("")+'</div>');
const F=[["Visitors",T.visitors],["Engaged",T.engaged,"scrolled half the page, 20s+, or saw 3+ sections"],["Saw plans",T.saw_plans],["Clicked a plan",T.plan_clicks],["Free signup",T.leads],["Trial",T.trials],["Paid",T.paid]];
o.push('<h2>Funnel</h2><p class="sub">Number on the right = share of visitors. Signups, trials and paid count everyone in the range (some visited earlier).</p>'+bars(F.map(([l,v,t])=>[l,v,pc(v,T.visitors),t]),T.visitors));
o.push('<h2>By ad</h2><p class="sub">Each visitor is credited to the first ad that brought them. Scroll the table sideways.'+(d.spendNote?' '+esc(d.spendNote):'')+'</p>'+table(d.byAd,adCols));
const S=d.sections,base=T.visitors;
o.push('<h2>How far people get down the page</h2><p class="sub">Share of new visitors who saw each section, in page order. A big drop = the section above loses them.</p>'+bars(S.map(s=>[SEC[s.key]||s.key,s.visitors,pc(s.visitors,base)]),base)+bars([25,50,75,90].map(m=>["Scrolled "+m+"%",d.scroll[m],pc(d.scroll[m],base)]),base));
const C=Object.entries(d.ctas).concat(Object.entries(d.planClicks).map(([k,v])=>["plan: "+({daily:"Basic",premiumMonthly:"Premium monthly",premiumAnnual:"Premium annual"}[k]||k),v])).sort((a,b)=>b[1]-a[1]);
o.push('<h2>Buttons tapped</h2>'+(C.length?bars(C.map(([k,v])=>[k,v,""]),C[0][1]):'<p class="muted">None yet.</p>'));
o.push('<h2>By source</h2>'+table(d.bySource,[["Source",r=>esc(r.key)]].concat(adCols.slice(1,10))));
o.push('<h2>Where they landed</h2>'+table(d.byLanding,[["Landing",r=>esc(r.key)]].concat(adCols.slice(1,8))));
o.push('<h2>Phone vs computer, app vs browser</h2>'+table(d.byDevice,[["Device",r=>esc(r.key)]].concat(adCols.slice(1,7))));
o.push('<h2>By day (Pacific)</h2>'+table(d.daily.slice().reverse().map(r=>({key:r.day,...r})),[["Day",r=>r.key],["Visitors",r=>r.visitors],["Signups",r=>r.leads],["Trials",r=>r.trials],["Paid",r=>r.paid],["Cancels",r=>r.cancels]]));
o.push('<h2>Latest signups and sales</h2>'+(d.recent.length?table(d.recent.map(r=>({key:new Date(r.ts).toLocaleString([], {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}),...r})),[["When",r=>r.key],["What",r=>'<span class="k">'+esc(r.kind)+'</span> '+esc(r.plan)],["Who",r=>esc(r.who)],["From",r=>esc(r.from)],["$",r=>r.value?money(r.value):""]]):'<p class="muted">None yet.</p>'));
o.push('<p class="muted" style="margin-top:20px">Heatmaps and screen recordings of real visits: Microsoft Clarity (clarity.microsoft.com). Updated '+new Date().toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})+'.</p>');
$("out").innerHTML=o.join("")}
async function load(){$("msg").textContent="Loading…";try{const r=await fetch("/stats",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({key:$("key").value,range})});const j=await r.json();
if(j.error){$("msg").textContent=j.error;return}try{localStorage.setItem("tjkey",$("key").value)}catch(e){}$("login").hidden=true;$("app").hidden=false;$("msg").textContent="";chips();draw(j)}catch(e){$("msg").textContent="Network error, try again."}}
function chips(){$("rng").innerHTML=R.map(([k,l])=>'<button class="chip'+(k===range?" on":"")+'" data-k="'+k+'">'+l+'</button>').join("");[...$("rng").children].forEach(b=>b.onclick=()=>{range=b.dataset.k;load()})}
$("go").onclick=load;try{const k=localStorage.getItem("tjkey");if(k){$("key").value=k;load()}}catch(e){}
</script></body></html>`;
