import { useEffect, useState } from "react"
import { C } from "@/lib/track"

const s = C.sale
const endsAt = s ? new Date(s.ends).getTime() : 0
export const saleOn = () => !!s && Date.now() < endsAt
export const sale = s

/** Sale price for the first payment, cut to the cent the way Whop charges it ($49.99 -> $24.99). */
export const salePrice = (full: number) => Math.floor(full * (100 - (s?.percentOff || 0)) + 1e-6) / 100
export const fmt = (n: number) => "$" + (n % 1 ? n.toFixed(2) : n.toString())

export type PlanKey = "daily" | "premiumMonthly" | "premiumAnnual"
/** What a plan charges today to start the 3-day trial: the start fee, halved by the sale code
 *  (XMASHALF covers the fee too), or the sale override (yearly keeps a $0 start during the sale). */
export const startToday = (k: PlanKey) => {
  const o = saleOn() ? s?.override?.[k] : undefined
  if (o && o.startFee != null) return o.startFee
  const fee = C.startFee || 0
  return saleOn() ? salePrice(fee) : fee
}
/** "50¢", "$1", "$0" */
export const fmtToday = (n: number) => (n > 0 && n < 1 ? Math.round(n * 100) + "¢" : fmt(n))
export const todayLine = (k: PlanKey) => fmtToday(startToday(k)) + " today."

export const withPromo = (url?: string) => {
  if (!url || !saleOn() || !s?.code) return url
  return url + (url.includes("?") ? "&" : "?") + "promoCode=" + encodeURIComponent(s.code)
}

export function useCountdown() {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const ms = Math.max(0, endsAt - now)
  return { d: Math.floor(ms / 864e5), h: Math.floor(ms / 36e5) % 24, m: Math.floor(ms / 6e4) % 60, s: Math.floor(ms / 1e3) % 60, live: ms > 0 && !!s }
}
