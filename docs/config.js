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
    daily: "/checkout/?plan=daily",                         // Basic $30/mo, 3-day trial ($1 to start)
    premiumMonthly: "/checkout/?plan=premium",              // $49.99/mo, 3-day trial ($1 to start)
    premiumAnnual: "/checkout/?plan=premium&billing=annual" // $349/yr, 3-day trial ($1 to start)
  },
  // Whop plan IDs (Whop dashboard > Checkout links). Used by /checkout/.
  // Every plan charges startFee today (Whop "initial fee"), then 3 days of access, then the plan price.
  // To go back to the old $0 trials, swap in oldPlanIds and set startFee to 0.
  planIds: {
    daily: "plan_pw10XIYRJj4VT",
    premiumMonthly: "plan_8LIB7s0WmR9y3",
    premiumAnnual: "plan_sqTzUPAF6xLUh"
  },
  startFee: 1,
  // Whop checkout configurations with trial_eligibility "always" (made by the worker's /checkout-config).
  // Without these Whop gives each account one trial per plan, so a returning member would be charged the
  // full price today instead of $1. Carson 12-18: no one-trial limit. Key = plan id.
  checkoutConfigs: {
    plan_pw10XIYRJj4VT: "ch_xyN5nm5Xnue0O8a",
    plan_8LIB7s0WmR9y3: "ch_D7fA9NsF0ZGQ7qd",
    plan_sqTzUPAF6xLUh: "ch_njhVrz53dc9S7cK",
    plan_GnEXjBnAJVP1y: "ch_YV24QgQnXO2fZXj",
  },
  oldPlanIds: { // $0 trials (until Dec 24, 2026)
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
  // and checkout applies the promo code. After it ends, everything reverts on its own.
  // Monthly plans: checkout charges a plain $1 (no code). Our worker lowers each sale signup's first month
  // to half price right after they start (Whop codes can't skip the $1), then full price from month 2.
  // Yearly can't do that, so it keeps the old $0-start plan + XMAS50 (first payment) until the sale ends ("override").
  // code = promo code for plans without an override ("" = none).
  sale: {
    name: "Christmas Sale",
    code: "",
    percentOff: 50,
    ends: "2026-12-31T23:59:00-05:00", // Dec 31, 11:59 PM Eastern (Carson 12-24)
    override: {
      premiumAnnual: { planId: "plan_GnEXjBnAJVP1y", code: "XMAS50", startFee: 0 }
    }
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
