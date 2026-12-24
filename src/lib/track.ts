/* eslint-disable @typescript-eslint/no-explicit-any */
type Cfg = {
  leadEndpoint?: string
  checkout?: Record<string, string>
  sale?: { name: string; code: string; percentOff: number; ends: string; override?: Record<string, { planId?: string; code?: string; startFee?: number }> }
  startFee?: number
  recordUrl?: string
  metaPixelId?: string
  googleTagId?: string
  clarityId?: string
  pickTime?: string
  receipts?: { src: string; caption?: string }[]
  testimonials?: { name: string; text?: string; detail?: string; video?: string }[]
}
const w = window as any
export const C: Cfg = w.TJ_CONFIG || {}

const KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid"]
const qs = new URLSearchParams(location.search)
KEYS.forEach((k) => { const v = qs.get(k); if (v) try { sessionStorage.setItem("tj_" + k, v) } catch { /* */ } })
export function attribution() {
  const o: Record<string, string> = {}
  KEYS.forEach((k) => { try { const v = sessionStorage.getItem("tj_" + k); if (v) o[k] = v } catch { /* */ } })
  return o
}

if (C.metaPixelId) {
  ;(function (f: any, b: Document, e: string, v: string) {
    if (f.fbq) return
    const n: any = (f.fbq = function (...a: any[]) { n.callMethod ? n.callMethod(...a) : n.queue.push(a) })
    if (!f._fbq) f._fbq = n
    n.push = n; n.loaded = true; n.version = "2.0"; n.queue = []
    const t = b.createElement(e) as HTMLScriptElement; t.async = true; t.src = v
    b.head.appendChild(t)
  })(w, document, "script", "https://connect.facebook.net/en_US/fbevents.js")
  w.fbq("init", C.metaPixelId); w.fbq("track", "PageView")
}
if (C.googleTagId) {
  const g = document.createElement("script"); g.async = true
  g.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(C.googleTagId)
  document.head.appendChild(g)
  w.dataLayer = w.dataLayer || []
  w.gtag = function () { w.dataLayer.push(arguments) } // eslint-disable-line prefer-rest-params
  w.gtag("js", new Date()); w.gtag("config", C.googleTagId)
}
// List price per plan, sent with InitiateCheckout so Meta can optimize toward higher-value plans.
const PLAN_VALUE: Record<string, number> = { daily: 30, premiumMonthly: 49.99, premiumAnnual: 349 }
// IDs that let Meta match a server-side (Conversions API) Lead to this visitor and de-duplicate it.
function cookie(n: string) { const m = document.cookie.match(new RegExp("(?:^|; )" + n + "=([^;]*)")); return m ? decodeURIComponent(m[1]) : "" }
export function metaIds() {
  const event_id = (crypto as any).randomUUID ? (crypto as any).randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2)
  let fbc = cookie("_fbc")
  if (!fbc) { try { const id = sessionStorage.getItem("tj_fbclid"); if (id) fbc = "fb.1." + Date.now() + "." + id } catch { /* */ } }
  let vid = ""
  try { vid = localStorage.getItem("tj_vid") || "" } catch { /* */ }
  return { event_id, fbp: cookie("_fbp"), fbc, vid }
}
export function track(evt: "Lead" | "InitiateCheckout", data: Record<string, string> = {}, eventID?: string) {
  const full: Record<string, string | number> = { ...data }
  if (evt === "InitiateCheckout" && data.content_name && PLAN_VALUE[data.content_name]) {
    full.value = PLAN_VALUE[data.content_name]; full.currency = "USD"
  }
  if (w.fbq) eventID ? w.fbq("track", evt, full, { eventID }) : w.fbq("track", evt, full)
  if (w.gtag) w.gtag("event", evt === "Lead" ? "generate_lead" : "begin_checkout", full)
  // Our own funnel analytics (src/lib/analytics.ts).
  if (w.tjEv) evt === "Lead" ? w.tjEv("lead", data.content_name || "free_play") : w.tjEv("plan_click", data.from ? data.content_name + ":" + data.from : data.content_name)
}

// Carry the ad's UTM tags onto checkout links (ours and Whop's), so Whop shows which ad brought each sale.
document.addEventListener("click", (e) => {
  const a = (e.target as Element | null)?.closest?.("a[href*='whop.com'],a[href^='/checkout/']") as HTMLAnchorElement | null
  if (!a) return
  try {
    const u = new URL(a.href)
    Object.entries(attribution()).forEach(([k, v]) => { if (k.startsWith("utm_") && !u.searchParams.has(k)) u.searchParams.set(k, v) })
    a.href = u.toString()
  } catch { /* */ }
}, true)
