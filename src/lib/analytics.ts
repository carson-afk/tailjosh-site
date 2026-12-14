/* eslint-disable @typescript-eslint/no-explicit-any */
// First-party funnel analytics: every visit, section seen, scroll depth, click, plan click and
// signup goes to our own Cloudflare Worker (/t), tied to the ad (utm_*) that brought the visitor.
// The worker joins this with Whop trials/payments, so the /stats page shows ad -> visit -> signup -> trial -> paid.
// Also loads Microsoft Clarity (heatmaps + session recordings) when clarityId is set in config.js.
import { C, attribution } from "@/lib/track"

const w = window as any
const ENDPOINT = (() => { try { return C.leadEndpoint ? new URL(C.leadEndpoint).origin + "/t" : "" } catch { return "" } })()

// Josh's own visits: open tailjosh.com/?me=1 once on each phone/computer and they stop counting (?me=0 undoes it).
const q = new URLSearchParams(location.search)
try { if (q.get("me") === "1") localStorage.setItem("tj_me", "1"); if (q.get("me") === "0") localStorage.removeItem("tj_me") } catch { /* */ }
const isMe = (() => { try { return localStorage.getItem("tj_me") === "1" } catch { return false } })()
const off = isMe || !ENDPOINT || !!navigator.webdriver || /bot|crawl|spider|preview|facebookexternalhit|headless|lighthouse/i.test(navigator.userAgent)

function uid() { return (crypto as any).randomUUID ? (crypto as any).randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2) }
function stored(store: Storage | null, k: string, make: () => string) {
  try { let v = store?.getItem(k); if (!v) { v = make(); store?.setItem(k, v) } return v } catch { return make() }
}
let ls: Storage | null = null, ss: Storage | null = null
try { ls = localStorage; ss = sessionStorage } catch { /* private mode */ }
export const vid = stored(ls, "tj_vid", uid)
const sid = stored(ss, "tj_sid", uid)
const isNewSession = (() => { try { if (ss?.getItem("tj_seen")) return false; ss?.setItem("tj_seen", "1"); return true } catch { return true } })()

type Ev = { t: string; n?: string; v?: number; ts: number }
let queue: Ev[] = []
let timer: number | undefined
function flush() {
  if (off || !queue.length) return
  const body = JSON.stringify({
    vid, sid, page: location.pathname + location.search, ref: document.referrer.slice(0, 300),
    go: q.get("go") || "", w: innerWidth, ...attribution(), events: queue,
  })
  queue = []
  try { if (!navigator.sendBeacon || !navigator.sendBeacon(ENDPOINT, body)) fetch(ENDPOINT, { method: "POST", body, keepalive: true, mode: "no-cors" }) } catch { /* */ }
}
export function ev(t: string, n?: string, v?: number) {
  if (off) return
  queue.push({ t, n, v, ts: Date.now() })
  clearTimeout(timer)
  // Plan clicks and signups usually leave the page right away, so send those immediately.
  if (t === "plan_click" || t === "lead") flush(); else timer = setTimeout(flush, 2500) as unknown as number
  if (w.clarity && (t === "plan_click" || t === "lead" || t === "cta")) w.clarity("event", t + (n ? "_" + n : ""))
}

w.tjEv = ev

// ---- Clarity (heatmaps + recordings). Tag each recording with the ad so you can watch "D2 visitors" only.
if (C.clarityId && !isMe) {
  ;(function (c: any, l: Document, a: string, r: string, i: string) {
    c[a] = c[a] || function (...args: any[]) { (c[a].q = c[a].q || []).push(args) }
    const t = l.createElement(r) as HTMLScriptElement; t.async = true; t.src = "https://www.clarity.ms/tag/" + i
    l.head.appendChild(t)
  })(w, document, "clarity", "script", C.clarityId)
  const a = attribution()
  w.clarity("set", "ad", a.utm_content || a.utm_campaign || "(none)")
  w.clarity("set", "source", a.utm_source || (document.referrer ? new URL(document.referrer).hostname : "direct"))
  w.clarity("identify", vid)
}

// ---- Page-level tracking (runs once the React page has rendered its sections).
let started = false
export function startPageTracking() {
  if (off || started) return
  started = true
  ev(isNewSession ? "visit" : "view")

  // Sections: counted once each when at least 40% of it (or 300px) is on screen.
  const seen = new Set<string>()
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      const name = (e.target as HTMLElement).dataset.sec!
      const big = e.intersectionRect.height >= Math.min(300, e.boundingClientRect.height * 0.4)
      if (e.isIntersecting && big && !seen.has(name)) {
        seen.add(name); ev("section", name)
        if (name === "plans" && w.fbq) w.fbq("track", "ViewContent", { content_name: "plans" })
      }
    })
  }, { threshold: [0, 0.2, 0.4, 0.6] })
  document.querySelectorAll<HTMLElement>("[data-sec]").forEach((el) => io.observe(el))

  // Scroll depth.
  const marks = [25, 50, 75, 90]
  const hit = new Set<number>()
  const onScroll = () => {
    const h = document.documentElement.scrollHeight - innerHeight
    const pct = h > 0 ? (scrollY / h) * 100 : 100
    marks.forEach((m) => { if (pct >= m && !hit.has(m)) { hit.add(m); ev("scroll", String(m)) } })
  }
  addEventListener("scroll", onScroll, { passive: true })

  // Any element with data-cta="name" (buttons and links) counts as a click.
  document.addEventListener("click", (e) => {
    const el = (e.target as Element | null)?.closest?.("[data-cta]") as HTMLElement | null
    if (el) ev("cta", el.dataset.cta)
  }, true)

  // Engaged time: seconds the page was actually visible, sent when they leave or switch apps.
  let visibleSince = document.visibilityState === "visible" ? Date.now() : 0
  let sent = 0
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      if (visibleSince) { const s = Math.round((Date.now() - visibleSince) / 1000); visibleSince = 0; if (s > 0 && sent < 3600) { sent += s; ev("time", "", s) } }
      flush()
    } else visibleSince = Date.now()
  })
  addEventListener("pagehide", flush)
}
