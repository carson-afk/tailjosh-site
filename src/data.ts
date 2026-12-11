// Proof numbers come from Josh's real Polymarket US account (@tailjosh), read Dec 11, 2026.
// Update these when the record changes. Never round up or invent.

export const stats = {
  profit: 8400, // "Return" on the Polymarket profile
  volume: 79500, // "Volume" on the Polymarket profile
  since: "July 2026",
}

export type Hit = { matchup: string; bet: string; stake: number; payout: number; when: string; cashed?: boolean }

// Biggest real hits from the Polymarket history (stake -> amount returned).
export const hits: Hit[] = [
  { matchup: "Eagles vs. Commanders", bet: "3-leg parlay", stake: 1000, payout: 8610, when: "Nov '26" },
  { matchup: "Commanders vs. Giants", bet: "3-leg parlay", stake: 750, payout: 4870, when: "Nov '26", cashed: true },
  { matchup: "Vikings vs. Patriots", bet: "5-leg parlay", stake: 500, payout: 3180, when: "Dec '26" },
  { matchup: "NBA", bet: "3-leg parlay", stake: 1000, payout: 2280, when: "Nov '26" },
  { matchup: "UFC Welterweight + Featherweight", bet: "2-leg parlay", stake: 356.75, payout: 1080, when: "Dec '26", cashed: true },
  { matchup: "Chiefs vs. Rams", bet: "3-leg parlay", stake: 384, payout: 1010, when: "Dec '26", cashed: true },
  { matchup: "49ers vs. Seahawks", bet: "49ers ML", stake: 99.99, payout: 886.63, when: "Nov '26" },
  { matchup: "Texans vs. Jaguars", bet: "Texans ML", stake: 138.79, payout: 651.87, when: "Nov '26" },
]

export const money = (n: number) =>
  "$" + n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: n % 1 ? 2 : 0 })
