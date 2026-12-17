import { useEffect, useState } from "react"
import { C } from "@/lib/track"

const s = C.sale
const endsAt = s ? new Date(s.ends).getTime() : 0
export const saleOn = () => !!s && Date.now() < endsAt
export const sale = s

/** Sale price for the first payment, cut to the cent the way Whop charges it ($49.99 -> $24.99). */
export const salePrice = (full: number) => Math.floor(full * (100 - (s?.percentOff || 0)) + 1e-6) / 100
export const fmt = (n: number) => "$" + (n % 1 ? n.toFixed(2) : n.toString())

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
