import { useEffect, useState, type FormEvent, type ReactNode } from "react"
import { AnimatePresence, motion } from "motion/react"
import { Marquee } from "@/components/ui/marquee"
import { ShimmerButton } from "@/components/ui/shimmer-button"
import { BlurFade } from "@/components/ui/blur-fade"
import { BorderBeam } from "@/components/ui/border-beam"
import { NumberTicker } from "@/components/ui/number-ticker"
import { cn } from "@/lib/utils"
import { fmt, fmtToday, sale, saleOn, salePrice, startToday, todayLine, useCountdown, withPromo } from "@/lib/sale"
import { C, attribution, metaIds, track } from "@/lib/track"
import { startPageTracking, ev } from "@/lib/analytics"
import { badge, hits, memberHit, money, quotes, type Hit } from "@/data"

const pickTime = C.pickTime || "1:00 PM ET"
const goFree = () => document.getElementById("free")?.scrollIntoView({ behavior: "smooth", block: "start" })

export default function App() {
  // Ads can land on a section with ?go=plans (or ?go=free); query params survive UTMs, unlike #hash.
  useEffect(() => {
    const go = new URLSearchParams(location.search).get("go")
    if (!go || !/^[a-z]+$/.test(go)) return
    const t = setTimeout(() => document.getElementById(go)?.scrollIntoView({ block: "start" }), 400)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => { startPageTracking() }, [])
  return (
    <div className="relative overflow-x-clip">
      <SaleBar />
      <Ticker />
      <Nav />
      <Hero />
      <Hits />
      <Plans />
      <Testimonials />
      <FreePlay />
      <HowItWorks />
      <Faq />
      <Footer />
      <StickyCta />
    </div>
  )
}

/* ---------------- top ticker ---------------- */
function Ticker() {
  return (
    <div className="relative flex items-center border-b border-white/5 bg-black text-[13px]">
      <div className="z-10 flex flex-none items-center gap-1.5 bg-black py-1.5 pl-4 pr-3 text-[10px] font-bold tracking-wider text-white">
        <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-gold" /></span>
        RECENT WINS
      </div>
      <div className="relative min-w-0 flex-1 [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
        <Marquee className="p-0 py-1.5 [--duration:38s] [--gap:2rem]" pauseOnHover>
          {saleOn() && (
            <a href="#plans" className="flex items-center gap-2 whitespace-nowrap font-semibold text-white">
              <span className="rounded bg-gradient-to-r from-gold to-ember px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-black">SALE</span>
              {sale!.percentOff}% off your first month · ends Dec 31
            </a>
          )}
          {hits.map((h) => (
            <span key={h.matchup} className="flex items-center gap-2 whitespace-nowrap text-white/70">
              {h.matchup} · {money(h.stake)} → <b className="text-gold">{money(h.payout)}</b>
            </span>
          ))}
        </Marquee>
      </div>
    </div>
  )
}

/* ---------------- sale bar ---------------- */
function SaleBar() {
  const c = useCountdown()
  if (!c.live) return null
  const pad = (n: number) => String(n).padStart(2, "0")
  return (
    <a href="#plans" className="relative block overflow-hidden bg-gradient-to-r from-gold via-[#ffa53a] to-ember px-4 py-2 text-center text-[13px] font-semibold text-black">
      <span className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 animate-[shine_3.5s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-white/50 to-transparent" />
      <span className="relative">
        {sale!.name}: <b className="font-extrabold">{sale!.percentOff}% off</b><span className="hidden sm:inline"> your first month</span>
        <span className="mx-2 opacity-50">·</span>
        <span className="tabular-nums">{c.d}d {pad(c.h)}h {pad(c.m)}m {pad(c.s)}s</span>
      </span>
    </a>
  )
}

/* ---------------- nav ---------------- */
function Nav() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-ink/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
        <a href="#" className="text-xl font-bold tracking-tight">
          Tail<span className="text-gold-grad">Josh</span>
        </a>
        <div className="flex items-center gap-1">
          <button data-cta="nav_free" onClick={goFree} className="rounded-full bg-white px-4 py-2 text-sm font-bold text-black active:scale-95">
            Free play
          </button>
        </div>
      </div>
    </header>
  )
}

/* ---------------- hero ---------------- */
function Hero() {
  const on = saleOn()
  const basic = on ? fmt(salePrice(30)) : "$30"
  const prem = on ? fmt(salePrice(49.99)) : "$49.99"
  const trialHref = withPromo(C.checkout?.premiumMonthly) || "#plans"
  return (
    <section data-sec="hero" className="grain relative px-5 pb-12 pt-4 sm:pb-14 sm:pt-16">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(255,170,60,.18),transparent)]" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1.1fr_.9fr]">
        <div className="min-w-0">
          <BlurFade delay={0.05}>
            <span className="relative inline-flex items-center gap-2 rounded-full border border-[#2f5cff]/40 bg-white/[.04] py-1.5 pl-1.5 pr-3.5 text-sm font-medium text-white/80 shadow-[0_0_12px_rgba(47,92,255,0.25)]">
              <span className="pointer-events-none absolute -inset-[3px] rounded-full ring-1 ring-[#5b7fff]/40" />
              <span className="grid h-6 w-6 place-items-center rounded-full bg-[#2f5cff]">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="white" strokeWidth="2.6"><path d="M4 5l16 4-16 4 16 4-16 4" /></svg>
              </span>
              Polymarket <b className="font-semibold text-white">{badge}</b>
            </span>
          </BlurFade>
          <BlurFade delay={0.15}>
            <h1 className="mt-3 text-[34px] font-semibold sm:mt-6 leading-[1.05] tracking-[-0.03em] sm:text-6xl lg:text-[64px]">
              Stop guessing.
              <br />
              <span className="text-gold-grad">Tail my plays, sent right to your phone.</span>
            </h1>
          </BlurFade>
          <BlurFade delay={0.25}>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-white/65 sm:hidden">
              The plays I put my own money on, on your phone every day at <b className="font-semibold text-white">{pickTime}</b>.
            </p>
            <p className="mt-3 hidden max-w-xl text-base leading-relaxed text-white/65 sm:mt-5 sm:block sm:text-lg">
              I'm ranked in the global top 0.1% on Polymarket. Every day at <b className="font-semibold text-white">{pickTime}</b> I send the
              plays I'm putting my own money on. No Discord, no fluff.
            </p>
          </BlurFade>

          <BlurFade delay={0.3}>
            <a
              href={trialHref}
              data-cta="hero_trial"
              onClick={() => { if (C.checkout?.premiumMonthly) track("InitiateCheckout", { content_name: "premiumMonthly", from: "hero" }) }}
              className="relative isolate flex h-14 w-full items-center justify-center rounded-full bg-gradient-to-r from-gold to-ember text-lg font-bold text-black active:scale-[.98] mt-4 sm:mt-7 sm:w-auto sm:px-10"
            >
              <TrialGlow />
              {`${fmt(C.startFee || 0)} for 3 days`}
            </a>
            <p className="mt-2 hidden text-center text-[13px] text-white/55 sm:block sm:text-left">{todayLine("premiumMonthly")}</p>
            <p className="mt-2 text-center text-[13px] font-semibold text-white/80 sm:hidden">{todayLine("premiumMonthly")}</p>
            {on && (
              <a href="#plans" data-cta="hero_sale" className="mt-1 block text-center text-[13px] text-white/55 sm:hidden">
                Then <b className="text-white">{prem}</b> your first month (<b className="text-gold">{sale!.percentOff}% off</b>). Basic from {basic} →
              </a>
            )}
            {on && (
              <a href="#plans" data-cta="hero_sale" className="mt-3 hidden text-center text-sm text-white/60 sm:block sm:text-left">
                Then Premium <b className="text-white">{prem}</b> your first month (<b className="text-gold">{sale!.percentOff}% off</b> through Dec 31). Or see Basic (1+ plays a day), {basic} first month →
              </a>
            )}
            {!on && (
              <a href="#plans" data-cta="hero_sale" className="mt-3 block text-center text-sm text-white/60 sm:text-left">
                Then Premium {prem}/mo. Or see Basic (1+ plays a day), {basic}/mo →
              </a>
            )}
          </BlurFade>

          <HeroWins />
          <BlurFade delay={0.4}>
            <div className="mt-2 grid grid-cols-3 lg:mt-6 gap-2 sm:max-w-lg">
              <MiniStat glow big="Top 0.1%" label="Global rank, Polymarket" />
              <MiniStat tone="ember" big={<><NumberTicker value={memberHit.multiple} decimalPlaces={0} delay={0.5} className="text-[#ff8a5c]" />x</>} label="Real member hit" />
              <MiniStat tone="soft" big="Daily" label={pickTime} />
            </div>
            <p className="mt-2 text-[11px] text-white/35">Member hit: {memberHit.name} turned {money(memberHit.stake)} into {money(memberHit.payout)} tailing Josh. Not typical; most long parlays lose.</p>
          </BlurFade>
        </div>

        <BlurFade delay={0.3} className="hidden justify-center lg:flex">
          <DeskWins />
        </BlurFade>
      </div>
    </section>
  )
}

// Desktop: the same three real slips, fanned out where the example phone used to be.
function DeskWins() {
  const pick = ["/assets/receipts/eagles-commanders.webp", "/assets/receipts/vikings-patriots.webp", "/assets/receipts/nba-3leg.webp"]
  const list = pick.map((i) => hits.find((h) => h.img === i)!).filter(Boolean)
  const pos = ["-translate-x-[125px] translate-y-10 -rotate-6", "z-10 -translate-y-2", "translate-x-[125px] translate-y-10 rotate-6"]
  return (
    <div className="relative w-full">
      <div className="absolute -inset-10 rounded-full bg-[radial-gradient(closest-side,rgba(255,140,50,.22),transparent)] blur-2xl" />
      <div className="relative mb-4 text-center text-sm"><span className="font-semibold text-white/85">Some recent wins</span> <span className="text-white/40">· real slips</span></div>
      <div className="relative flex h-[420px] justify-center">
        {list.map((h, i) => (
          <div key={h.img} className={`absolute top-0 w-[220px] overflow-hidden rounded-2xl border border-white/15 bg-panel2 shadow-2xl shadow-black ${pos[i]}`}>
            <div className="relative h-[210px] overflow-hidden bg-black/40">
              <img src={h.img} alt={`${h.matchup} slip`} className="w-full object-cover object-top" />
            </div>
            <div className="px-3 py-2.5">
              <div className="truncate text-xs text-white/50">{h.matchup} · {h.when.split(" ")[0]}</div>
              <div className="text-lg font-semibold"><span className="text-white/50">{money(Math.round(h.stake))} →</span> <span className="text-gold-grad">{money(Math.round(h.payout))}</span></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// Phones only: real wins right under the headline, so proof shows before any scrolling.
// Big slips from Josh's own account, mixed with recent member plays (posted in the members chat before the game).
const HERO_SLIPS = ["/assets/receipts/vikings-patriots.webp", "/assets/receipts/eagles-commanders.webp", "/assets/receipts/nba-3leg.webp"]
type MemberWin = { tag: string; pick: string; odds: string; result: string }
const memberWins: MemberWin[] = [
  { tag: "NFL · Dec 20", pick: "Lions +4.5 (-108), Titans ML (-110), Golden U80 yds (+104)", odds: "3 for 3", result: "Lions 27-24 · Titans 20-14 · Golden 38 yds" },
  { tag: "CBB · Dec 19", pick: "San Diego State +6.5", odds: "-113", result: "Won outright, 70-69" },
  { tag: "CFB · Dec 18", pick: "BYU ML", odds: "+108", result: "BYU 31, Indiana 21" },
  { tag: "NHL · Dec 17", pick: "Oilers ML", odds: "+104", result: "Oilers 5, Stars 1" },
  { tag: "NBA · Dec 16", pick: "Luka 30+ pts + LaMelo 6+ ast", odds: "+130", result: "Both hit by halftime" },
  { tag: "NHL · Dec 15", pick: "Brady Tkachuk to score", odds: "+186", result: "Goal in the 3rd" },
  { tag: "NFL · Dec 13", pick: "Bucs/Ravens O40.5 + London 5+ rec + Panthers -4.5", odds: "+505", result: "All 3 legs hit" },
  { tag: "NFL · Dec 13", pick: "Jordan Love U0.5 INT", odds: "+122", result: "3 TD, 0 INT" },
]
function HeroWins() {
  const slips = HERO_SLIPS.map((i) => hits.find((h) => h.img === i)!).filter(Boolean)
  const cards: ReactNode[] = []
  const slipCard = (h: Hit) => (
    <div key={h.img} className="w-[150px] flex-none snap-start overflow-hidden rounded-xl border border-white/10 bg-panel2">
      <div className="h-[104px] overflow-hidden bg-black/40">
        <img src={h.img} alt={`${h.matchup} slip`} className="w-full object-cover object-top" />
      </div>
      <div className="px-2 py-1.5">
        <div className="truncate text-[11px] text-white/50">{h.matchup} · {h.when.split(" ")[0]}</div>
        <div className="text-[13px] font-semibold"><span className="text-white/50">{money(Math.round(h.stake))} →</span> <span className="text-gold-grad">{money(Math.round(h.payout))}</span></div>
      </div>
    </div>
  )
  const playCard = (m: MemberWin, i: number) => (
    <div key={"m" + i} className="flex w-[150px] flex-none snap-start flex-col rounded-xl border border-gold/25 bg-gradient-to-b from-gold/[.07] to-panel2 p-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-gold/80">Members chat · {m.tag}</div>
      <div className="mt-1 line-clamp-3 text-[13px] font-semibold leading-snug">{m.pick}</div>
      <div className="mt-auto pt-1.5 text-xl font-bold tracking-tight text-gold-grad">{m.odds}</div>
      <div className="line-clamp-2 text-[11px] leading-tight text-white/55">{m.result}</div>
      <div className="mt-1 text-[10px] text-white/35">✓ Hit · sent before the game</div>
    </div>
  )
  // Slip, play, slip, play... so the first screen shows both kinds.
  let si = 0, mi = 0
  while (si < slips.length || mi < memberWins.length) {
    if (si < slips.length) cards.push(slipCard(slips[si++]))
    if (mi < memberWins.length) { cards.push(playCard(memberWins[mi], mi)); mi++ }
    if (si >= slips.length) while (mi < memberWins.length) { cards.push(playCard(memberWins[mi], mi)); mi++ }
  }
  return (
    <div className="mt-3 lg:hidden">
      <div className="mb-1.5 flex items-center justify-between text-[12px]">
        <span className="font-semibold text-white/80">Some recent wins</span>
        <span className="text-white/40">{cards.length} real wins · swipe →</span>
      </div>
      <div className="-mx-5 flex snap-x gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">{cards}</div>
    </div>
  )
}

// Slow pulsing gold-to-orange ring behind the trial buttons: the only constant motion near the top.
function TrialGlow() {
  return (
    <>
      <span aria-hidden className="pointer-events-none absolute -inset-[5px] -z-10 rounded-full bg-gradient-to-r from-[#ffe28a] via-gold to-ember opacity-80 blur-[10px] animate-[trialpulse_2.4s_ease-in-out_infinite]" />
      <span aria-hidden className="pointer-events-none absolute -inset-[4px] -z-10 rounded-full border-2 border-[#ffd36b] animate-[trialpulse_2.4s_ease-in-out_infinite]" />
    </>
  )
}

function MiniStat({ big, label, glow, tone }: { big: ReactNode; label: string; glow?: boolean; tone?: "ember" | "soft" }) {
  if (glow)
    return (
      <div className="relative rounded-2xl bg-gradient-to-br from-gold to-ember p-3 text-black shadow-[0_0_14px_rgba(255,170,60,0.3)]">
        <div className="text-[22px] font-bold leading-tight tracking-tight sm:text-[28px]">{big}</div>
        <div className="mt-0.5 text-xs font-semibold text-black/70">{label}</div>
      </div>
    )
  if (tone === "ember")
    return (
      <div className="relative overflow-hidden rounded-2xl border border-[#ff5a3c]/60 bg-gradient-to-br from-[#3a140c] to-[#1a0b08] p-3 shadow-[0_0_12px_rgba(255,90,60,0.2)]">
        <div className="text-2xl font-bold tracking-tight text-[#ff8a5c] sm:text-[28px]">{big}</div>
        <div className="mt-0.5 text-xs font-semibold text-[#ffb59a]">{label}</div>
      </div>
    )
  if (tone === "soft")
    return (
      <div className="rounded-2xl border border-gold/30 bg-gradient-to-b from-gold/[.08] to-transparent p-3 shadow-[inset_0_0_18px_rgba(255,194,74,0.08)]">
        <div className="text-2xl font-semibold tracking-tight text-gold sm:text-[28px]">{big}</div>
        <div className="mt-0.5 text-xs text-white/60">{label}</div>
      </div>
    )
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[.03] p-3">
      <div className="text-2xl font-semibold tracking-tight sm:text-[28px]">{big}</div>
      <div className="mt-0.5 text-xs text-white/50">{label}</div>
    </div>
  )
}

/* phone mock with incoming texts */
function Phone() {
  const msgs = [
    { t: "Tail Josh · Today's play", s: true },
    { t: "Eagles -3.5 (-110)\nPosted 1:00 PM ET" },
    { t: "Line's good to -4. No chasing." },
    { t: "Also sent to your email" , small: true},
  ]
  const [n, setN] = useState(2)
  useEffect(() => {
    const id = setInterval(() => setN((x) => (x >= msgs.length + 3 ? 1 : x + 1)), 1100)
    return () => clearInterval(id)
  }, [msgs.length])
  return (
    <div className="relative w-[280px] animate-float sm:w-[310px]">
      <div className="absolute -inset-10 rounded-full bg-[radial-gradient(closest-side,rgba(255,140,50,.25),transparent)] blur-2xl" />
      <div className="relative overflow-hidden rounded-[44px] border border-white/15 bg-gradient-to-b from-[#1a1d27] to-[#0c0e14] p-3 shadow-2xl shadow-black">
        <div className="mx-auto mb-3 h-6 w-28 rounded-full bg-black" />
        <div className="rounded-[32px] bg-black/60 px-3 pb-5 pt-3">
          <div className="mb-4 text-center text-[11px] text-white/40">Example notification · {pickTime.replace(" ET", "")}</div>
          <div className="flex min-h-[300px] flex-col gap-2">
            <AnimatePresence>
              {msgs.slice(0, Math.min(n, msgs.length)).map((m, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, y: 14, scale: 0.92 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ type: "spring", stiffness: 380, damping: 28 }}
                  className={cn(
                    "max-w-[88%] whitespace-pre-line rounded-2xl rounded-bl-md px-3.5 py-2.5 text-[14px] leading-snug",
                    m.s ? "bg-gradient-to-r from-gold to-ember font-bold text-black" : "bg-[#262a36] text-white",
                    m.small && "bg-transparent px-1 text-[11px] text-white/35"
                  )}
                >
                  {m.t}
                </motion.div>
              ))}
            </AnimatePresence>
            {n < msgs.length && n > 0 && (
              <div className="flex w-14 gap-1 rounded-2xl bg-[#262a36] px-3 py-3">
                {[0, 1, 2].map((d) => (
                  <motion.span key={d} className="h-1.5 w-1.5 rounded-full bg-white/60" animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1, delay: d * 0.15 }} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------------- receipts ---------------- */
function Hits() {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <section data-sec="wins" className="border-y border-white/5 bg-panel px-5 py-16">
      <div className="mx-auto max-w-6xl">
        <SectionHead kicker="Receipts" title="More winning slips" sub="Real slips, straight from my Polymarket and sportsbook history." />
      </div>
      <div className="mt-8 space-y-3 [mask-image:linear-gradient(90deg,transparent,#000_6%,#000_94%,transparent)]">
        <Marquee pauseOnHover className="p-0 [--duration:70s] [--gap:.75rem]">
          {hits.filter((h) => !HERO_SLIPS.includes(h.img)).map((h) => <SlipCard key={h.img} h={h} onOpen={setOpen} />)}
        </Marquee>
      </div>
      <div className="mx-auto max-w-6xl">
        <p className="mt-3 text-center text-xs text-white/35">Tap any slip to see it full size.</p>
        <p className="mx-auto mt-6 max-w-xl text-center text-xs text-white/40">
          Some recent wins, not every bet. I lose too, but I'm profitable over time, and the Global Top 0.1% rank on Polymarket backs that up. Long parlays usually miss, so we keep the risk small and have fun with those. Real stakes and payouts from my own account.
        </p>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(null)} className="fixed inset-0 z-[60] grid place-items-center bg-black/80 p-6 backdrop-blur-sm">
            <motion.img initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }} src={open} alt="Slip" className="max-h-[85vh] max-w-full rounded-2xl shadow-2xl" />
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}

function SlipCard({ h, onOpen }: { h: (typeof hits)[number]; onOpen: (s: string) => void }) {
  return (
    <button onClick={() => onOpen(h.img)} className="group block w-[285px] flex-none overflow-hidden rounded-2xl border border-white/10 bg-panel2 text-left transition hover:border-gold/40 sm:w-[300px]">
      <div className="relative h-44 overflow-hidden bg-black/40">
        <img src={h.img} alt={`${h.matchup} ${h.bet} slip`} loading="lazy" className="w-full object-cover object-top transition duration-500 group-hover:scale-[1.03]" />
        <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-panel2 to-transparent" />
      </div>
      <div className="flex items-end justify-between gap-3 p-4">
        <div className="min-w-0">
          <div className="truncate text-xs text-white/45">{h.bet} · {h.when}</div>
          <div className="mt-0.5 truncate font-semibold">{h.matchup}</div>
        </div>
        <div className="flex-none text-right">
          <div className="text-xs text-white/45">{money(Math.round(h.stake))} →</div>
          <div className="text-2xl font-semibold tracking-tight text-gold-grad">{money(Math.round(h.payout))}</div>
        </div>
      </div>
    </button>
  )
}

/* ---------------- how it works ---------------- */
function HowItWorks() {
  const steps = [
    { n: "01", t: "Start small", d: "Grab the weekly free play, or start a 3-day trial. No Discord needed." },
    { n: "02", t: "Get the notification", d: `A notification goes right to your phone and the play hits your inbox at ${pickTime}: the game, the line, and why I like it.` },
    { n: "03", t: "Tail it", d: "Bet it wherever it's legal for you, or don't. Cancel anytime in a couple of taps." },
  ]
  return (
    <section data-sec="how" className="px-5 py-16">
      <div className="mx-auto max-w-6xl">
        <SectionHead kicker="How it works" title="One notification. That's the whole thing." />
        <div className="mt-8 grid gap-3 md:grid-cols-3">
          {steps.map((s, i) => (
            <BlurFade key={s.n} delay={0.08 * i} inView>
              <div className="h-full rounded-2xl border border-white/10 bg-white/[.02] p-5">
                <div className="text-3xl font-semibold text-white/15">{s.n}</div>
                <div className="mt-2 text-lg font-bold">{s.t}</div>
                <p className="mt-1 text-white/60">{s.d}</p>
              </div>
            </BlurFade>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ---------------- plans ---------------- */
function Plans() {
  const [annual, setAnnual] = useState(false)
  const href = (k: string) => withPromo(C.checkout?.[k]) || "#free"
  const on = saleOn()
  const onCheckout = (k: string) => () => { if (C.checkout?.[k]) track("InitiateCheckout", { content_name: k }) }
  return (
    <section id="plans" data-sec="plans" className="scroll-mt-16 border-y border-white/5 bg-panel px-5 py-16">
      <div className="mx-auto max-w-4xl">
        <SectionHead kicker="Plans" title="Pick your plan" sub={on ? `${sale!.name}: ${sale!.percentOff}% off your first month (or year) on every plan, through Dec 31. Every plan starts with a 3-day trial.` : `Every plan starts with a 3-day trial for ${fmt(C.startFee || 0)}. Cancel before it ends and you won't be charged the plan price.`} />
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <BlurFade inView className="order-2 md:order-1">
            <PlanCard
              name="Basic"
              price={on ? fmt(salePrice(30)) : "$30"}
              was={on ? "$30" : undefined}
              per={on ? "first month" : "/month"}
              items={["Minimum 1 play a day, often more (bonus plays on big slates)", "A notification right to your phone + email", "The why behind every play", "Weekly free play included", "Cancel anytime"]}
              cta={<a href={href("daily")} onClick={onCheckout("daily")} className="flex h-13 items-center justify-center rounded-full border border-white/15 py-3.5 font-bold hover:bg-white/5">{`${fmt(C.startFee || 0)} for 3 days`}</a>}
              today={todayLine("daily")}
              fine={on ? `3-day trial, then ${fmt(salePrice(30))} for your first month, then $30/month. Renews automatically until you cancel. Cancel anytime.` : "$30/month after your 3-day trial unless you cancel."}
            />
          </BlurFade>
          <BlurFade inView delay={0.1} className="order-1 md:order-2">
            <PlanCard
              featured
              name="Premium"
              price={on ? fmt(salePrice(annual ? 349 : 49.99)) : annual ? "$349" : "$49.99"}
              was={on ? (annual ? "$349" : "$49.99") : undefined}
              per={on ? (annual ? "first year" : "first month") : annual ? "/year" : "/month"}
              toggle={
                <div className="mt-3 inline-flex rounded-full bg-black/50 p-1 text-sm">
                  {[false, true].map((a) => (
                    <button key={String(a)} onClick={() => setAnnual(a)} className={cn("relative rounded-full px-4 py-1.5 font-semibold", annual === a ? "text-black" : "text-white/60")}>
                      {annual === a && <motion.span layoutId="bill" className="absolute inset-0 rounded-full bg-gradient-to-r from-gold to-ember" transition={{ type: "spring", stiffness: 400, damping: 30 }} />}
                      <span className="relative">{a ? "Annual · save $250" : "Monthly"}</span>
                    </button>
                  ))}
                </div>
              }
              items={["Everything in Basic", "Minimum 2 plays per day", "Josh's notes: the leans I'm watching that didn't make the card", "Extra plays on NFL Sundays and fight nights, plus small fun longshots", "Direct line to Josh", "Save $250 a year with annual"]}
              cta={
                <a href={href(annual ? "premiumAnnual" : "premiumMonthly")} onClick={onCheckout(annual ? "premiumAnnual" : "premiumMonthly")} className="flex items-center justify-center rounded-full bg-gradient-to-r from-gold to-ember py-3.5 font-semibold text-black active:scale-[.98]">
                  {`${fmtToday(startToday(annual ? "premiumAnnual" : "premiumMonthly"))} for 3 days`}
                </a>
              }
              today={todayLine(annual ? "premiumAnnual" : "premiumMonthly")}
              fine={on
                ? annual
                  ? `3-day trial, then ${fmt(salePrice(349))} for your first year, then $349/year. Renews automatically until you cancel. Cancel anytime.`
                  : `3-day trial, then ${fmt(salePrice(49.99))} for your first month, then $49.99/month. Renews automatically until you cancel. Cancel anytime.`
                : annual ? "$349/year after your 3-day trial unless you cancel." : "$49.99/month after your 3-day trial unless you cancel."}
            />
          </BlurFade>
        </div>
      </div>
    </section>
  )
}

function PlanCard(p: { name: string; price: string; was?: string; per: string; items: string[]; cta: ReactNode; fine: string; today: string; featured?: boolean; toggle?: ReactNode }) {
  return (
    <div className={cn("relative flex h-full flex-col overflow-hidden rounded-3xl border p-6", p.featured ? "border-gold/30 bg-gradient-to-b from-[#1d1710] to-panel2" : "border-white/10 bg-panel2")}>
      {p.featured && <BorderBeam size={120} duration={7} colorFrom="#ffc24a" colorTo="#ff7a2f" />}
      {p.featured && <span className="absolute right-5 top-5 rounded-full bg-gold/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-gold">Most members pick this</span>}
      <div className="text-lg font-bold">{p.name}</div>
      {p.was && <div className="mt-2 inline-flex w-fit rounded-full bg-gradient-to-r from-gold to-ember px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-black">{sale?.name} · {sale?.percentOff}% off</div>}
      {p.toggle}
      <div className="mt-4 flex items-baseline gap-1">
        <AnimatePresence mode="popLayout">
          <motion.span key={p.price} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }} className="text-5xl font-semibold tracking-tight">
            {p.price}
          </motion.span>
        </AnimatePresence>
        {p.was && <s className="text-xl text-white/35">{p.was}</s>}
        <span className="text-white/50">{p.per}</span>
      </div>
      <p className="mt-2 text-sm font-semibold text-gold">{p.today}</p>
      <ul className="mb-6 mt-5 flex-1 space-y-3">
        {p.items.map((i) => (
          <li key={i} className="flex gap-3 text-white/80">
            <svg className="mt-1 h-4 w-4 flex-none text-gold" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0Z" /></svg>
            {i}
          </li>
        ))}
      </ul>
      {p.cta}
      <p className="mt-3 text-center text-xs text-white/40">{p.fine}</p>
    </div>
  )
}

/* ---------------- testimonials (real customers, with permission) ---------------- */
function Testimonials() {
  return (
    <section data-sec="reviews" className="relative overflow-hidden px-5 py-16">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_50%_at_50%_0%,rgba(255,194,74,.16),transparent_70%)]" />
      <div className="relative mx-auto max-w-6xl">
        <SectionHead kicker="From people who tail" title="Don't take my word for it" />
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {quotes.map((q, i) => (
            <BlurFade key={i} delay={0.06 * i} inView>
              <figure className="relative flex h-full flex-col rounded-3xl bg-[#fff6e6] p-6 text-[#1b1409] shadow-[0_10px_40px_-12px_rgba(255,160,60,.35)] ring-1 ring-gold/40">
                <span aria-hidden className="-mb-7 block font-serif text-6xl leading-none text-ember/70">&ldquo;</span>
                {q.detail && <div className="mb-3 inline-block self-start rounded-full bg-ember/15 px-3 py-1 text-sm font-semibold text-[#9a3d0a]">{q.detail}</div>}
                <blockquote className="relative text-[17px] leading-relaxed text-[#2a2013]">{q.text}</blockquote>
                <figcaption className="mt-auto flex items-center gap-3 pt-5">
                  {q.photo
                    ? <img src={q.photo} alt={q.name} width={48} height={48} loading="lazy" className="h-12 w-12 rounded-full object-cover ring-2 ring-gold" />
                    : <span className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-gold to-ember text-lg font-bold text-black">{q.name[0]}</span>}
                  <span className="leading-tight">
                    <span className="block font-semibold text-[#1b1409]">{q.name}</span>
                    <span className="block text-xs font-medium text-[#7a5a2a]">Paid member</span>
                  </span>
                </figcaption>
                {q.note && <p className="mt-3 text-xs text-[#6b5434]">{q.note}</p>}
              </figure>
            </BlurFade>
          ))}
        </div>
        <p className="mt-5 text-center text-xs text-white/55">Real customers who bought picks from Josh, in their own words. Individual results vary.</p>
      </div>
    </section>
  )
}

/* ---------------- free play form ---------------- */
function FreePlay() {
  const [done, setDone] = useState(false)
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)
  const [, setSmsOk] = useState(false)
  const [left, setLeft] = useState(20)
  // After signup, send people straight to the free Whop join page so they get app alerts.
  useEffect(() => {
    if (!done) return
    if (left <= 0) { location.assign(FREE_JOIN); return }
    const t = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(t)
  }, [done, left])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErr("")
    const fd = new FormData(e.currentTarget)
    const name = String(fd.get("first_name") || "").trim()
    const email = String(fd.get("email") || "").trim()
    const phone = String(fd.get("phone") || "").replace(/[^\d+]/g, "")
    const sms = fd.get("sms_consent") === "yes"
    if (!name) return setErr("Add your first name.")
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setErr("Check your email address.")
    if (sms && phone.replace(/\D/g, "").length < 10) return setErr("Add a valid mobile number for texts.")
    if (phone && !sms) return setErr("Check the text box to get it by text, or clear the number.")
    if (fd.get("age_21") !== "yes") return setErr("You must be 21 or older.")
    const ids = metaIds()
    const payload: Record<string, string> = {
      first_name: name, email, phone: sms ? phone : "", sms_consent: sms ? "yes" : "no",
      sms_consent_text: sms ? CONSENT : "", age_21: "yes", page: location.href,
      submitted_at: new Date().toISOString(), user_agent: navigator.userAgent, ...attribution(),
      company: String(fd.get("company") || ""), ...ids,
    }
    setBusy(true)
    try {
      if (C.leadEndpoint) {
        // Read the server's answer, so a signup that didn't save shows an error instead of "You're in".
        const r = await fetch(C.leadEndpoint, { method: "POST", body: new URLSearchParams(payload) })
        if (!r.ok) { ev("lead_fail", String(r.status)); setErr("That didn't go through on our end. Please try again in a minute."); return }
      } else console.warn("TJ: leadEndpoint not set; lead not sent", payload)
      track("Lead", {}, ids.event_id); setSmsOk(sms); setDone(true)
    } catch {
      ev("lead_fail", "network")
      setErr("Couldn't reach our server. Check your connection and try again.")
    } finally { setBusy(false) }
  }

  const input = "mt-1.5 block w-full rounded-xl border border-white/10 bg-panel2 px-4 py-3.5 text-base text-white placeholder:text-white/30 outline-none transition focus:border-gold/60 focus:ring-4 focus:ring-gold/10"
  return (
    <section id="free" data-sec="free_form" className="scroll-mt-16 px-5 py-16">
      <div className="relative mx-auto max-w-lg overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-panel2 to-panel p-6 sm:p-8">
        <BorderBeam size={160} duration={9} colorFrom="#ffc24a" colorTo="#ff7a2f" />
        <AnimatePresence mode="wait">
          {!done ? (
            <motion.div key="form" exit={{ opacity: 0, y: -10 }}>
              <div className="text-sm font-medium text-gold">Free every week</div>
              <h2 className="mt-2 text-3xl font-semibold leading-tight tracking-[-0.02em] sm:text-[44px]">Get this week's free play</h2>
              <p className="mt-3 text-white/60">See one before you pay for one. No card needed.</p>
              <form onSubmit={submit} noValidate className="mt-6 space-y-4">
                <input name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
                <label className="block text-sm font-semibold">First name<input name="first_name" autoComplete="given-name" className={input} /></label>
                <label className="block text-sm font-semibold">Email<input name="email" type="email" autoComplete="email" inputMode="email" className={input} /></label>
                <label className="flex items-center gap-3 text-sm text-white/70">
                  <input type="checkbox" name="age_21" value="yes" className="h-5 w-5 accent-[#ffc24a]" /> I'm 21 or older.
                </label>
                <ShimmerButton type="submit" disabled={busy} background="linear-gradient(100deg,#ffc24a,#ff7a2f)" shimmerColor="#fff6d8" className="h-14 w-full text-base font-semibold text-black">
                  {busy ? "Sending…" : "Send me the free play"}
                </ShimmerButton>
                <AnimatePresence>{err && <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="text-sm text-loss">{err}</motion.p>}</AnimatePresence>
              </form>
            </motion.div>
          ) : (
            <motion.div key="done" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="py-6 text-center">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-gradient-to-r from-gold to-ember text-3xl text-black">✓</div>
              <h3 className="mt-5 text-3xl font-semibold">You're in.</h3>
              <p className="mx-auto mt-2 max-w-sm text-white/70">Heads up: the free tier is <b className="text-white">one pick a week</b>. Want plays every day? You can start a 3-day trial right now.</p>
              <div className="mx-auto mt-5 max-w-sm rounded-2xl border border-gold/40 bg-gradient-to-b from-gold/10 to-transparent p-5 text-left">
                <p className="font-semibold">🔥 Get Josh's plays every day</p>
                <p className="mt-1 text-sm text-white/70">Premium: minimum 2 plays a day, Josh's notes, and extra plays on NFL Sundays and fight nights. 3-day trial, {todayLine("premiumMonthly")}{saleOn() ? ` Half off your first month through Dec 31.` : ""}</p>
                <a href={withPromo(C.checkout?.premiumMonthly) || "#plans"} onClick={() => track("InitiateCheckout", { content_name: "premiumMonthly", from: "free-signup" })} data-cta="thanks_trial" className="mt-4 flex h-14 items-center justify-center rounded-full bg-gradient-to-r from-gold to-ember font-bold text-black">{`${fmt(C.startFee || 0)} for 3 days`}</a>
                <p className="mt-2 text-xs text-white/45">{saleOn() ? `Then ${fmt(salePrice(49.99))} for your first month, then $49.99/month.` : "Then $49.99/month."} Cancel anytime before it renews.</p>
              </div>
              <a href={FREE_JOIN} data-cta="free_join_app" className="mt-5 inline-flex h-12 w-full max-w-sm items-center justify-center rounded-full border border-white/25 font-bold text-white">Just the free play: join the free chat (no card)</a>
              <p className="mt-2 text-sm text-white/60">{left > 0 ? `Sticking with free? Taking you to the free chat in ${left}…` : "Opening Whop…"} Use this same email.</p>
              <p className="mx-auto mt-4 max-w-sm text-sm text-white/50">Heads up: the free play can come <b className="text-white">any day of the week</b>. It depends on the slate, and it always goes out before the game.</p>
              <div className="mx-auto mt-6 max-w-sm rounded-2xl border border-gold/30 bg-white/[0.03] p-5 text-left">
                <p className="font-semibold">📲 Get it as a phone notification too (free)</p>
                <ol className="mt-3 space-y-2 text-sm text-white/70">
                  <li><b className="text-white">1.</b> Download the Whop app: <a className="text-gold underline" href="https://apps.apple.com/us/app/whop/id1600181492">iPhone</a> · <a className="text-gold underline" href="https://play.google.com/store/apps/details?id=com.whop.whopapp">Android</a></li>
                  <li><b className="text-white">2.</b> <a className="text-gold underline" href={FREE_JOIN}>Join the free play</a> with this same email (no card).</li>
                  <li><b className="text-white">3.</b> In the app open Tail Josh, then Free play of the week, tap the bell and pick Everything.</li>
                </ol>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  )
}
const FREE_JOIN = "https://whop.com/tailjosh-com/weekly-free-play/"
const CONSENT =
  "Yes, text me picks and offers from Tail Josh at this number, including by automated means. Up to 4 msgs/day. Msg & data rates may apply. Reply STOP to cancel, HELP for help. Consent is not a condition of purchase."

/* ---------------- faq ---------------- */
function Faq() {
  const qa = [
    ["What do I actually get?", "A notification right to your phone every day, plus an email with the play: the game, the bet, the line, and why I like it. Basic gets a minimum of 1 play a day, often more, with bonus plays on big slates. Premium gets everything in Basic plus a minimum of 2 plays a day, Josh's notes, extra plays on NFL Sundays and fight nights, and a direct line to me."],
    ["How does the trial work?", `It costs ${fmt(C.startFee || 0)} to start${saleOn() ? " (yearly is $0 to start during the Christmas sale)" : ""} and gives you full access for 3 days. The start fee isn't refunded. If you don't cancel before the 3 days end, your plan renews automatically at the price shown. Cancel anytime.`],
    ["Do you lose?", "Sometimes, like anyone who bets. What matters is being profitable over time, and my Global Top 0.1% rank on Polymarket shows I am. Every play is sized so one loss never hurts."],
    ["How do I cancel?", "Cancel billing in the Whop app or from the link in your receipt email, or just email support. No hoops."],
    ["Do you guarantee wins?", "No one honest can. You get the plays I'm betting myself, sized with discipline. Picks are my opinion, for entertainment and information. Only bet what you can afford to lose."],
    ["Which sportsbook should I use?", "Whatever is legal where you live. Tail Josh isn't a sportsbook and doesn't take bets."],
  ]
  const [open, setOpen] = useState<number | null>(0)
  return (
    <section data-sec="faq" className="px-5 pb-20 pt-4">
      <div className="mx-auto max-w-2xl">
        <SectionHead kicker="FAQ" title="Questions" />
        <div className="mt-6 divide-y divide-white/10 border-y border-white/10">
          {qa.map(([q, a], i) => (
            <div key={q}>
              <button onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center justify-between gap-4 py-5 text-left text-[17px] font-semibold">
                {q}
                <motion.span animate={{ rotate: open === i ? 45 : 0 }} className="text-2xl leading-none text-gold">+</motion.span>
              </button>
              <AnimatePresence initial={false}>
                {open === i && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <p className="pb-5 text-white/60">{a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ---------------- footer + sticky ---------------- */
function Footer() {
  return (
    <footer className="border-t border-white/5 px-5 pb-32 pt-10 text-[13px] text-white/45">
      <div className="mx-auto max-w-6xl space-y-3">
        <div className="text-lg font-bold tracking-tight text-white">Tail<span className="text-gold-grad">Josh</span></div>
        <p><b className="text-white/70">21+ only.</b> If you or someone you know has a gambling problem, call <a href="tel:18004262537" className="underline">1-800-GAMBLER</a>.</p>
        <p>Tail Josh provides sports opinions for entertainment and informational purposes only. It is not a sportsbook, does not accept wagers, and is not affiliated with any sportsbook, league, or Polymarket. Results shown are from Josh's personal account and are not typical; no outcome is guaranteed and past results do not guarantee future results.</p>
        <p className="flex flex-wrap gap-x-4 gap-y-1"><a href="/terms.html">Terms</a><a href="/privacy.html">Privacy</a><a href="/sms-terms.html">SMS Terms</a><span>© {new Date().getFullYear()} Tail Josh</span></p>
      </div>
    </footer>
  )
}

function StickyCta() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const f = document.getElementById("free")
    const onScroll = () => {
      const r = f?.getBoundingClientRect()
      const formVisible = r ? r.top < innerHeight && r.bottom > 0 : false
      // Show once the hero buttons have scrolled off the screen.
      const heroBtn = document.querySelector('[data-cta="hero_trial"]')?.getBoundingClientRect()
      setShow((heroBtn ? heroBtn.bottom < 0 : scrollY > 500) && !formVisible)
    }
    addEventListener("scroll", onScroll, { passive: true })
    return () => removeEventListener("scroll", onScroll)
  }, [])
  return (
    <AnimatePresence>
      {show && (
        <motion.div initial={{ y: 100 }} animate={{ y: 0 }} exit={{ y: 100 }} transition={{ type: "spring", stiffness: 300, damping: 30 }}
          className="fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-ink/90 px-4 pt-3 backdrop-blur-xl md:hidden" style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom))" }}>
          <div className="flex gap-2">
            <a href={withPromo(C.checkout?.premiumMonthly) || "#plans"} data-cta="sticky_plans" onClick={() => { if (C.checkout?.premiumMonthly) track("InitiateCheckout", { content_name: "premiumMonthly", from: "sticky" }) }} className="relative isolate flex-1 rounded-full bg-gradient-to-r from-gold to-ember py-3.5 text-center font-semibold text-black"><TrialGlow />{`${fmt(C.startFee || 0)} for 3 days`}</a>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function SectionHead({ kicker, title, sub }: { kicker: string; title: string; sub?: string }) {
  return (
    <BlurFade inView>
      <div className="text-center">
        <div className="text-sm font-medium text-gold">{kicker}</div>
        <h2 className="mt-2 text-3xl font-semibold leading-tight tracking-[-0.02em] sm:text-[44px]">{title}</h2>
        {sub && <p className="mx-auto mt-3 max-w-xl text-white/55">{sub}</p>}
      </div>
    </BlurFade>
  )
}
