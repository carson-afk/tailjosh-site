import { useEffect, useState, type FormEvent, type ReactNode } from "react"
import { AnimatePresence, motion } from "motion/react"
import { Marquee } from "@/components/ui/marquee"
import { NumberTicker } from "@/components/ui/number-ticker"
import { ShimmerButton } from "@/components/ui/shimmer-button"
import { BlurFade } from "@/components/ui/blur-fade"
import { BorderBeam } from "@/components/ui/border-beam"
import { cn } from "@/lib/utils"
import { C, attribution, track } from "@/lib/track"
import { hits, money, stats } from "@/data"

const pickTime = C.pickTime || "1:00 PM ET"
const goFree = () => document.getElementById("free")?.scrollIntoView({ behavior: "smooth", block: "start" })

export default function App() {
  return (
    <div className="relative overflow-x-clip">
      <Ticker />
      <Nav />
      <Hero />
      <Hits />
      <FreePlay />
      <HowItWorks />
      <Plans />
      <Testimonials />
      <Faq />
      <Footer />
      <StickyCta />
    </div>
  )
}

/* ---------------- top ticker ---------------- */
function Ticker() {
  return (
    <div className="border-b border-white/5 bg-black text-[13px]">
      <Marquee className="py-1.5 [--duration:45s] [--gap:2rem]" pauseOnHover>
        {hits.map((h) => (
          <span key={h.matchup} className="flex items-center gap-2 whitespace-nowrap text-white/70">
            <span className="rounded bg-gold/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-gold">HIT</span>
            {h.matchup} · {money(h.stake)} → <b className="text-white">{money(h.payout)}</b>
          </span>
        ))}
      </Marquee>
    </div>
  )
}

/* ---------------- nav ---------------- */
function Nav() {
  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-ink/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
        <a href="#" className="font-display text-2xl tracking-wide">
          TAIL<span className="text-gold-grad">JOSH</span>
        </a>
        <button onClick={goFree} className="rounded-full bg-white px-4 py-2 text-sm font-bold text-black active:scale-95">
          Free play
        </button>
      </div>
    </header>
  )
}

/* ---------------- hero ---------------- */
function Hero() {
  return (
    <section className="grain relative px-5 pb-14 pt-10 sm:pt-16">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(255,170,60,.22),transparent)]" />
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1.1fr_.9fr]">
        <div>
          <BlurFade delay={0.05}>
            <span className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-[.14em] text-gold">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-gold opacity-70" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-gold" />
              </span>
              Top 1% on Polymarket
            </span>
          </BlurFade>
          <BlurFade delay={0.15}>
            <h1 className="mt-5 font-display text-[54px] uppercase leading-[.95] tracking-tight sm:text-7xl lg:text-[86px]">
              I don't sell locks.
              <br />
              <span className="text-gold-grad">I post receipts.</span>
            </h1>
          </BlurFade>
          <BlurFade delay={0.25}>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/70">
              Real money on a real, public Polymarket account. My play hits your phone every day at{" "}
              <b className="text-white">{pickTime}</b>. Tail it or don't.
            </p>
          </BlurFade>

          <BlurFade delay={0.35}>
            <div className="mt-7 grid grid-cols-3 gap-2 sm:max-w-lg">
              <Stat label="Profit" prefix="+$" value={stats.profit} />
              <Stat label="Wagered" prefix="$" value={stats.volume} />
              <div className="rounded-2xl border border-white/10 bg-white/[.03] p-3">
                <div className="font-display text-2xl sm:text-3xl">{stats.since.split(" ")[0].slice(0, 3)} '26</div>
                <div className="mt-0.5 text-[11px] uppercase tracking-wider text-white/50">Tracked since</div>
              </div>
            </div>
          </BlurFade>

          <BlurFade delay={0.45}>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <ShimmerButton
                onClick={goFree}
                background="linear-gradient(100deg,#ffc24a,#ff7a2f)"
                shimmerColor="#fff6d8"
                className="h-14 w-full px-8 text-base font-extrabold text-black sm:w-auto"
              >
                Get this week's free play
              </ShimmerButton>
              <a href="#plans" className="flex h-14 items-center justify-center rounded-full border border-white/15 px-7 font-bold text-white/90 transition hover:bg-white/5">
                Start 3-day free trial
              </a>
            </div>
            {C.recordUrl && (
              <a href={C.recordUrl} target="_blank" rel="noopener" className="mt-4 inline-block text-sm text-white/50 underline-offset-4 hover:text-white hover:underline">
                Verify every bet on Polymarket →
              </a>
            )}
          </BlurFade>
        </div>

        <BlurFade delay={0.3} className="flex justify-center">
          <Phone />
        </BlurFade>
      </div>
    </section>
  )
}

function Stat({ label, value, prefix }: { label: string; value: number; prefix: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[.03] p-3">
      <div className="font-display text-2xl tabular-nums sm:text-3xl">
        {prefix}
        <NumberTicker value={value} className="text-white" />
      </div>
      <div className="mt-0.5 text-[11px] uppercase tracking-wider text-white/50">{label}</div>
    </div>
  )
}

/* phone mock with incoming texts */
function Phone() {
  const msgs = [
    { t: "🔔 TAIL JOSH · Today's play", s: true },
    { t: "Eagles -3.5 (-110)\n2 units\nPosted 1:00 PM ET" },
    { t: "Line's good to -4. No chasing." },
    { t: "Reply STOP to opt out" , small: true},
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
          <div className="mb-4 text-center text-[11px] text-white/40">Example text · {pickTime.replace(" ET", "")}</div>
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
  const receipts = C.receipts || []
  return (
    <section className="border-y border-white/5 bg-panel px-5 py-16">
      <div className="mx-auto max-w-6xl">
        <SectionHead kicker="Receipts" title="Real stakes. Real payouts." sub="Straight from my Polymarket history. Stake on the left, what came back on the right." />
        <div className="-mx-5 mt-8 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
          {hits.map((h, i) => (
            <BlurFade key={h.matchup} delay={0.05 * i} inView className="w-[78%] flex-none snap-center sm:w-auto">
              <div className="group relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-panel2 to-panel p-4 transition hover:border-gold/40">
                <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-white/45">
                  <span>{h.bet}</span>
                  <span>{h.when}</span>
                </div>
                <div className="mt-2 font-semibold leading-tight">{h.matchup}</div>
                <div className="mt-4 flex items-end justify-between">
                  <div>
                    <div className="text-[11px] text-white/45">Stake</div>
                    <div className="font-semibold text-white/80">{money(h.stake)}</div>
                  </div>
                  <svg className="mb-1 h-4 w-8 text-white/25" viewBox="0 0 32 16" fill="none"><path d="M0 8h28m0 0-6-6m6 6-6 6" stroke="currentColor" strokeWidth="2" /></svg>
                  <div className="text-right">
                    <div className="text-[11px] text-white/45">{h.cashed ? "Cashed out" : "Paid"}</div>
                    <div className="font-display text-3xl text-gold-grad">{money(Math.round(h.payout))}</div>
                  </div>
                </div>
                <div className="absolute right-3 top-9 rotate-12 rounded border-2 border-gold/50 px-1.5 text-[10px] font-black tracking-widest text-gold/70">
                  {(h.payout / h.stake).toFixed(1)}x
                </div>
              </div>
            </BlurFade>
          ))}
        </div>

        <p className="mt-3 text-center text-xs text-white/35 sm:hidden">Swipe for more →</p>
        {receipts.length > 0 && (
          <Marquee className="mt-8 [--duration:50s]" pauseOnHover>
            {receipts.map((r) => (
              <figure key={r.src} className="w-56 overflow-hidden rounded-2xl border border-white/10 bg-panel2">
                <img src={r.src} alt={r.caption || "Winning slip"} loading="lazy" className="block w-full" />
                {r.caption && <figcaption className="px-3 py-2 text-xs text-white/60">{r.caption}</figcaption>}
              </figure>
            ))}
          </Marquee>
        )}

        <p className="mt-6 text-center text-xs text-white/40">
          I lose too. Everybody does. The difference is my account is public, so you can check the whole thing.
          {C.recordUrl && (
            <>
              {" "}
              <a href={C.recordUrl} target="_blank" rel="noopener" className="text-white/70 underline underline-offset-4">See it on Polymarket</a>
            </>
          )}
        </p>
      </div>
    </section>
  )
}

/* ---------------- how it works ---------------- */
function HowItWorks() {
  const steps = [
    { n: "01", t: "Start free", d: "Grab the weekly free play, or start the 3-day free trial. No Discord, no app." },
    { n: "02", t: "Get the text", d: `The play hits your phone and inbox at ${pickTime}: the game, the line, the units.` },
    { n: "03", t: "Tail it", d: "Bet it wherever it's legal for you, or don't. Cancel anytime with one text." },
  ]
  return (
    <section className="px-5 py-16">
      <div className="mx-auto max-w-6xl">
        <SectionHead kicker="How it works" title="One text. That's the whole thing." />
        <div className="mt-8 grid gap-3 md:grid-cols-3">
          {steps.map((s, i) => (
            <BlurFade key={s.n} delay={0.08 * i} inView>
              <div className="h-full rounded-2xl border border-white/10 bg-white/[.02] p-5">
                <div className="font-display text-4xl text-white/15">{s.n}</div>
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
  const href = (k: string) => C.checkout?.[k] || "#free"
  const onCheckout = (k: string) => () => { if (C.checkout?.[k]) track("InitiateCheckout", { content_name: k }) }
  return (
    <section id="plans" className="scroll-mt-16 border-y border-white/5 bg-panel px-5 py-16">
      <div className="mx-auto max-w-4xl">
        <SectionHead kicker="Plans" title="Pick your plan" sub="Every plan starts with a 3-day free trial. Cancel before it ends and you pay nothing." />
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          <BlurFade inView>
            <PlanCard
              name="The Daily"
              price="$30"
              per="/month"
              items={[`1 play every day at ${pickTime}`, "By text and email", "Weekly free play included", "Cancel anytime"]}
              cta={<a href={href("daily")} onClick={onCheckout("daily")} className="flex h-13 items-center justify-center rounded-full border border-white/15 py-3.5 font-bold hover:bg-white/5">Start 3-day free trial</a>}
              fine="$30/month after your 3-day trial unless you cancel."
            />
          </BlurFade>
          <BlurFade inView delay={0.1}>
            <PlanCard
              featured
              name="Premium"
              price={annual ? "$499" : "$49.99"}
              per={annual ? "/year" : "/month"}
              toggle={
                <div className="mt-3 inline-flex rounded-full bg-black/50 p-1 text-sm">
                  {[false, true].map((a) => (
                    <button key={String(a)} onClick={() => setAnnual(a)} className={cn("relative rounded-full px-4 py-1.5 font-semibold", annual === a ? "text-black" : "text-white/60")}>
                      {annual === a && <motion.span layoutId="bill" className="absolute inset-0 rounded-full bg-gradient-to-r from-gold to-ember" transition={{ type: "spring", stiffness: 400, damping: 30 }} />}
                      <span className="relative">{a ? "Annual · save $100" : "Monthly"}</span>
                    </button>
                  ))}
                </div>
              }
              items={["15+ plays a week, at least 1 a day", "Extra plays on big slates like Sundays", "By text and email", "Weekly free play included"]}
              cta={
                <a href={href(annual ? "premiumAnnual" : "premiumMonthly")} onClick={onCheckout(annual ? "premiumAnnual" : "premiumMonthly")} className="flex items-center justify-center rounded-full bg-gradient-to-r from-gold to-ember py-3.5 font-extrabold text-black active:scale-[.98]">
                  Start 3-day free trial
                </a>
              }
              fine={annual ? "$499/year after your 3-day trial unless you cancel." : "$49.99/month after your 3-day trial unless you cancel."}
            />
          </BlurFade>
        </div>
      </div>
    </section>
  )
}

function PlanCard(p: { name: string; price: string; per: string; items: string[]; cta: ReactNode; fine: string; featured?: boolean; toggle?: ReactNode }) {
  return (
    <div className={cn("relative flex h-full flex-col overflow-hidden rounded-3xl border p-6", p.featured ? "border-gold/30 bg-gradient-to-b from-[#1d1710] to-panel2" : "border-white/10 bg-panel2")}>
      {p.featured && <BorderBeam size={120} duration={7} colorFrom="#ffc24a" colorTo="#ff7a2f" />}
      {p.featured && <span className="absolute right-5 top-5 rounded-full bg-gold/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-gold">Most plays</span>}
      <div className="text-lg font-bold">{p.name}</div>
      {p.toggle}
      <div className="mt-4 flex items-baseline gap-1">
        <AnimatePresence mode="popLayout">
          <motion.span key={p.price} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }} className="font-display text-6xl">
            {p.price}
          </motion.span>
        </AnimatePresence>
        <span className="text-white/50">{p.per}</span>
      </div>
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

/* ---------------- testimonials (real only, from config) ---------------- */
function Testimonials() {
  const t = C.testimonials || []
  if (!t.length) return null
  return (
    <section className="px-5 py-16">
      <div className="mx-auto max-w-6xl">
        <SectionHead kicker="People who tail" title="Don't take my word for it" />
        <div className="mt-8 grid gap-3 md:grid-cols-3">
          {t.map((q, i) => (
            <BlurFade key={q.name} delay={0.06 * i} inView>
              <div className="h-full rounded-2xl border border-white/10 bg-white/[.02] p-5">
                {q.video && <video src={q.video} controls playsInline preload="metadata" className="mb-4 w-full rounded-xl" />}
                {q.text && <p className="text-[17px] leading-relaxed">“{q.text}”</p>}
                <div className="mt-4 font-bold">{q.name}</div>
                {q.detail && <div className="text-sm text-white/45">{q.detail}</div>}
              </div>
            </BlurFade>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ---------------- free play form ---------------- */
function FreePlay() {
  const [done, setDone] = useState(false)
  const [err, setErr] = useState("")
  const [busy, setBusy] = useState(false)
  const [smsOk, setSmsOk] = useState(false)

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
    const payload: Record<string, string> = {
      first_name: name, email, phone: sms ? phone : "", sms_consent: sms ? "yes" : "no",
      sms_consent_text: sms ? CONSENT : "", age_21: "yes", page: location.href,
      submitted_at: new Date().toISOString(), user_agent: navigator.userAgent, ...attribution(),
    }
    setBusy(true)
    try {
      if (C.leadEndpoint) await fetch(C.leadEndpoint, { method: "POST", mode: "no-cors", body: new URLSearchParams(payload) })
      else console.warn("TJ: leadEndpoint not set; lead not sent", payload)
      track("Lead"); setSmsOk(sms); setDone(true)
    } catch {
      setErr("Something went wrong. Try again.")
    } finally { setBusy(false) }
  }

  const input = "mt-1.5 block w-full rounded-xl border border-white/10 bg-panel2 px-4 py-3.5 text-base text-white placeholder:text-white/30 outline-none transition focus:border-gold/60 focus:ring-4 focus:ring-gold/10"
  return (
    <section id="free" className="scroll-mt-16 px-5 py-16">
      <div className="relative mx-auto max-w-lg overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-panel2 to-panel p-6 sm:p-8">
        <BorderBeam size={160} duration={9} colorFrom="#ffc24a" colorTo="#ff7a2f" />
        <AnimatePresence mode="wait">
          {!done ? (
            <motion.div key="form" exit={{ opacity: 0, y: -10 }}>
              <div className="text-xs font-bold uppercase tracking-[.16em] text-gold">Free every week</div>
              <h2 className="mt-2 font-display text-4xl uppercase leading-none sm:text-5xl">Get this week's free play</h2>
              <p className="mt-3 text-white/60">See one before you pay for one. No card needed.</p>
              <form onSubmit={submit} noValidate className="mt-6 space-y-4">
                <label className="block text-sm font-semibold">First name<input name="first_name" autoComplete="given-name" className={input} /></label>
                <label className="block text-sm font-semibold">Email<input name="email" type="email" autoComplete="email" inputMode="email" className={input} /></label>
                <label className="block text-sm font-semibold">Mobile number <span className="font-normal text-white/40">(to get it by text)</span><input name="phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="(555) 555-5555" className={input} /></label>
                <label className="flex gap-3 text-[12px] leading-relaxed text-white/50">
                  <input type="checkbox" name="sms_consent" value="yes" className="mt-0.5 h-5 w-5 flex-none accent-[#ffc24a]" />
                  <span>{CONSENT} <a href="/sms-terms.html" className="underline">SMS Terms</a> · <a href="/privacy.html" className="underline">Privacy</a></span>
                </label>
                <label className="flex items-center gap-3 text-sm text-white/70">
                  <input type="checkbox" name="age_21" value="yes" className="h-5 w-5 accent-[#ffc24a]" /> I'm 21 or older.
                </label>
                <ShimmerButton type="submit" disabled={busy} background="linear-gradient(100deg,#ffc24a,#ff7a2f)" shimmerColor="#fff6d8" className="h-14 w-full text-base font-extrabold text-black">
                  {busy ? "Sending…" : "Send me the free play"}
                </ShimmerButton>
                <AnimatePresence>{err && <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="text-sm text-loss">{err}</motion.p>}</AnimatePresence>
              </form>
            </motion.div>
          ) : (
            <motion.div key="done" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="py-6 text-center">
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-gradient-to-r from-gold to-ember text-3xl text-black">✓</div>
              <h3 className="mt-5 font-display text-4xl uppercase">You're in</h3>
              <p className="mt-2 text-white/60">Watch your inbox{smsOk ? " and texts" : ""}. The free play drops this week.</p>
              <a href="#plans" className="mt-6 inline-flex rounded-full bg-white px-6 py-3 font-bold text-black">Want one every day? Try 3 days free</a>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  )
}
const CONSENT =
  "Yes, text me picks and offers from Tail Josh at this number, including by automated means. Up to 4 msgs/day. Msg & data rates may apply. Reply STOP to cancel, HELP for help. Consent is not a condition of purchase."

/* ---------------- faq ---------------- */
function Faq() {
  const qa = [
    ["What do I actually get?", "A text and an email with the play: the game, the bet, the line, and how many units. The Daily gets one play a day. Premium gets at least 15 a week, with more on busy days."],
    ["How does the free trial work?", "You get full access for 3 days. If you don't cancel before it ends, your plan renews automatically at the price shown. Cancel anytime."],
    ["Do you lose?", "Yes. Everybody does. My Polymarket account is public, so the losses are right there next to the wins."],
    ["How do I cancel?", "Reply STOP to any text to stop messages, and cancel billing from the link in your receipt email or by emailing support. No hoops."],
    ["Do you guarantee wins?", "No, and run from anyone who does. Picks are my opinion, for entertainment and information. Only bet what you can afford to lose."],
    ["Which sportsbook should I use?", "Whatever is legal where you live. Tail Josh isn't a sportsbook and doesn't take bets."],
  ]
  const [open, setOpen] = useState<number | null>(0)
  return (
    <section className="px-5 pb-20 pt-4">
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
        <div className="font-display text-xl tracking-wide text-white">TAIL<span className="text-gold-grad">JOSH</span></div>
        <p><b className="text-white/70">21+ only.</b> If you or someone you know has a gambling problem, call <a href="tel:18004262537" className="underline">1-800-GAMBLER</a>.</p>
        <p>Tail Josh provides sports opinions for entertainment and informational purposes only. It is not a sportsbook, does not accept wagers, and is not affiliated with any sportsbook, league, or Polymarket. Results shown are from Josh's personal account; no outcome is guaranteed and past results do not guarantee future results.</p>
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
      setShow(scrollY > 500 && !formVisible)
    }
    addEventListener("scroll", onScroll, { passive: true })
    return () => removeEventListener("scroll", onScroll)
  }, [])
  return (
    <AnimatePresence>
      {show && (
        <motion.div initial={{ y: 100 }} animate={{ y: 0 }} exit={{ y: 100 }} transition={{ type: "spring", stiffness: 300, damping: 30 }}
          className="fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-ink/90 px-4 pt-3 backdrop-blur-xl md:hidden" style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom))" }}>
          <button onClick={goFree} className="w-full rounded-full bg-gradient-to-r from-gold to-ember py-3.5 font-extrabold text-black">Get this week's free play</button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function SectionHead({ kicker, title, sub }: { kicker: string; title: string; sub?: string }) {
  return (
    <BlurFade inView>
      <div className="text-center">
        <div className="text-xs font-bold uppercase tracking-[.18em] text-gold">{kicker}</div>
        <h2 className="mt-2 font-display text-4xl uppercase leading-none sm:text-5xl">{title}</h2>
        {sub && <p className="mx-auto mt-3 max-w-xl text-white/55">{sub}</p>}
      </div>
    </BlurFade>
  )
}
