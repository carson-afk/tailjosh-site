// ============================================================
// Tail Josh site settings. Edit this file, not index.html.
// Anything left blank is simply hidden or skipped on the site.
// ============================================================
window.TJ_CONFIG = {
  // Where the free-play / lead form sends sign-ups (name, email, phone, SMS consent, UTM tags).
  // Any URL that accepts a form POST works: Google Apps Script web app, Zapier/Make webhook,
  // or your email/SMS platform's form endpoint.
  leadEndpoint: "https://tailjosh-connector.carsonpeters77.workers.dev/lead",

  // Checkout buttons open our own checkout page (tailjosh.com/checkout/), which shows Whop's
  // embedded checkout for these plan IDs. After the card is in, people land on /welcome/.
  checkout: {
    daily: "/checkout/?plan=daily",                         // Basic $30/mo, 3-day free trial
    premiumMonthly: "/checkout/?plan=premium",              // $49.99/mo, 3-day free trial
    premiumAnnual: "/checkout/?plan=premium&billing=annual" // $349/yr, 3-day free trial
  },
  // Whop plan IDs (Whop dashboard > Checkout links). Used by /checkout/.
  planIds: {
    daily: "plan_esXilpmEjUCrO",
    premiumMonthly: "plan_TQDJUAlm8FrSz",
    premiumAnnual: "plan_GnEXjBnAJVP1y"
  },
  // Whop's own checkout pages, used only if a plan ID above is missing.
  checkoutFallback: {
    daily: "https://whop.com/tailjosh-com/the-daily-7b",
    premiumMonthly: "https://whop.com/tailjosh-com/premium-ba-6809",
    premiumAnnual: "https://whop.com/tailjosh-com/premium-ba-6809"
  },

  // Sale. While now < ends, the site shows the sale banner, countdown and sale prices,
  // and adds ?promoCode=<code> to every checkout link. After it ends, everything reverts on its own.
  // percentOff applies to the FIRST payment only (matches the Whop promo code setup).
  sale: {
    name: "Christmas Sale",
    code: "XMAS50",
    percentOff: 50,
    ends: "2026-12-31T23:59:00-08:00" // Dec 31, 11:59 PM Pacific
  },

  // Link to the public, timestamped record of every pick (wins and losses). Blank = hidden.
  recordUrl: "",

  // Tracking IDs. Blank = not loaded.
  metaPixelId: "1617925226753135",
  googleTagId: "", // GA4 "G-XXXX" or Google Ads "AW-XXXX"
  clarityId: "zsq3sqsjuf", // Microsoft Clarity project ID (heatmaps + session recordings). Blank = not loaded.

  // Time picks go out, shown on the page.
  pickTime: "1:00 PM ET",

  // Real receipts. Put images in /assets/receipts/ and list them here, e.g.
  // { src: "assets/receipts/01.jpg", caption: "Lakers -4.5 • Nov 30" }
  // Empty list = receipts section hidden.
  receipts: [],

  // REAL testimonials only: the person's own words, with their written permission.
  // { name: "Mike R.", text: "...", detail: "Member since Oct", video: "" }
  // Empty list = testimonials section hidden.
  testimonials: []
};
