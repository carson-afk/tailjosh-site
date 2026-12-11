// Every number here is read off a real Polymarket slip (see public/assets/receipts/).
// Update only from real slips. Never round up or invent.

export const badge = "Global Top 0.1%"

export type Hit = { matchup: string; bet: string; stake: number; payout: number; when: string; img: string }

export const hits: Hit[] = [
  { matchup: "Eagles vs. Commanders", bet: "3-leg combo", stake: 1000, payout: 8610, when: "Nov 2026", img: "/assets/receipts/eagles-commanders.png" },
  { matchup: "Vikings vs. Patriots", bet: "5-leg combo", stake: 500, payout: 3180, when: "Dec 2026", img: "/assets/receipts/vikings-patriots.png" },
  { matchup: "NBA", bet: "3-leg combo", stake: 500, payout: 2280, when: "Nov 2026", img: "/assets/receipts/nba-3leg.png" },
  { matchup: "Bills vs. Rams", bet: "Blake Corum 1+ TD", stake: 300, payout: 1238.08, when: "Oct 12, 2026", img: "/assets/receipts/corum-td.png" },
  { matchup: "49ers vs. Seahawks", bet: "49ers to win", stake: 361.98, payout: 886.63, when: "Oct 11, 2026", img: "/assets/receipts/49ers-ml.png" },
  { matchup: "Raiders vs. Jets", bet: "Raiders to win", stake: 400, payout: 842.55, when: "Nov 1, 2026", img: "/assets/receipts/raiders-ml.png" },
]

export type Quote = { name: string; text: string; detail?: string; note?: string }

// Real customers who paid for Josh's picks before launch, in their own words, used with permission.
export const quotes: Quote[] = [
  { name: "Colby", text: "I started using Josh's picks for football and was already seeing profits. But once NHL season started, the picks became unstoppable. I haven't looked back since. The consistency has been incredible, and I'm glad I got on board." },
  { name: "Jamie", text: "I've tried different picks and strategies, but Josh's picks are the only ones I genuinely trust. The formula speaks for itself, and the results have made me a believer. When it comes to sports picks, I'm sticking with what works." },
  { name: "Deon", text: "I made back the cost of my entire annual subscription on my very first day betting with Josh. That alone told me I made the right decision. I couldn't be happier with the value." },
  { name: "Colby", detail: "$20 → $5,000 on a 7-leg parlay", text: "One of my biggest wins came from a 7-leg parlay. I put down just $20 and walked away with $5,000. Absolutely unreal!", note: "Colby's result, not typical. Most long parlays lose." },
]

export const money = (n: number) =>
  "$" + n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: n % 1 ? 2 : 0 })
