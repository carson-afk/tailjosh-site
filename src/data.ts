// Every number here is read off a real slip from Josh's Polymarket or sportsbook history (see public/assets/receipts/).
// Update only from real slips. Never round up or invent.

export const badge = "Global Top 0.1%"

export type Hit = { matchup: string; bet: string; stake: number; payout: number; when: string; img: string }

export const hits: Hit[] = [
  { matchup: "Eagles vs. Commanders", bet: "3-leg combo", stake: 1000, payout: 8610, when: "Nov 2026", img: "/assets/receipts/eagles-commanders.webp" },
  { matchup: "Seahawks vs. Rams", bet: "4-leg same-game parlay", stake: 50, payout: 499.7, when: "Jan 2026", img: "/assets/receipts/rb-seahawks-sgp.webp" },
  { matchup: "Vikings vs. Patriots", bet: "5-leg combo", stake: 500, payout: 3180, when: "Dec 2026", img: "/assets/receipts/vikings-patriots.webp" },
  { matchup: "NBA", bet: "3-leg combo", stake: 500, payout: 2280, when: "Nov 2026", img: "/assets/receipts/nba-3leg.webp" },
  { matchup: "Bills vs. Rams", bet: "Blake Corum 1+ TD", stake: 300, payout: 1238.08, when: "Oct 2026", img: "/assets/receipts/corum-td.webp" },
  { matchup: "Brazil vs. Norway", bet: "Norway to qualify", stake: 347.95, payout: 1043.85, when: "Jul 2026", img: "/assets/receipts/rb-norway.webp" },
  { matchup: "Mexico vs. England", bet: "Bellingham to score", stake: 211, payout: 1002.25, when: "Jul 2026", img: "/assets/receipts/rb-bellingham.webp" },
  { matchup: "49ers vs. Seahawks", bet: "49ers to win", stake: 361.98, payout: 886.63, when: "Oct 2026", img: "/assets/receipts/49ers-ml.webp" },
  { matchup: "Raiders vs. Jets", bet: "Raiders to win", stake: 400, payout: 842.55, when: "Nov 2026", img: "/assets/receipts/raiders-ml.webp" },
  { matchup: "Athletics vs. Angels", bet: "Athletics -2.0", stake: 299.69, payout: 701.27, when: "Jun 2026", img: "/assets/receipts/rb-athletics.webp" },
]

// Highest payout multiple among the slips shown, rounded down (never up).
export const bestMultiple = Math.floor(Math.max(...hits.map((h) => h.payout / h.stake)) * 10) / 10

export type Quote = { name: string; text: string; detail?: string; note?: string; photo?: string }

// Real customers who paid for Josh's picks before launch, in their own words, used with permission.
export const quotes: Quote[] = [
  { name: "Colby", photo: "assets/faces/colby.webp", text: "I started using Josh's picks for football and was already seeing profits. But once NHL season started, the picks became unstoppable. I haven't looked back since. The consistency has been incredible, and I'm glad I got on board." },
  { name: "Jack", photo: "assets/faces/jack.webp", text: "I've tried different picks and strategies, but Josh's picks are the only ones I genuinely trust. The formula speaks for itself, and the results have made me a believer. When it comes to sports picks, I'm sticking with what works." },
  { name: "Deon", photo: "assets/faces/deon.webp?v=2", text: "I made back the cost of my entire annual subscription on my very first day betting with Josh. That alone told me I made the right decision. I couldn't be happier with the value." },
]

export const money = (n: number) =>
  "$" + n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: n % 1 ? 2 : 0 })

// Member hit shown in the hero stat: Colby's real slip, $74.97 -> $5,396.80 (71.98x, shown as 72x per Carson).
export const memberHit = { name: "Colby", stake: 74.97, payout: 5396.8, multiple: Math.round(5396.8 / 74.97) }
