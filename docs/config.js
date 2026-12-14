// ============================================================
// Tail Josh site settings. Edit this file, not index.html.
// Anything left blank is simply hidden or skipped on the site.
// ============================================================
window.TJ_CONFIG = {
  // Where the free-play / lead form sends sign-ups (name, email, phone, SMS consent, UTM tags).
  // Any URL that accepts a form POST works: Google Apps Script web app, Zapier/Make webhook,
  // or your email/SMS platform's form endpoint.
  leadEndpoint: "https://tailjosh-connector.carsonpeters77.workers.dev/lead",

  // Checkout links for each plan (from your payment platform). Blank = button scrolls to the form.
  checkout: {
    daily: "https://whop.com/tailjosh-com/the-daily-7b",          // $30/mo, 3-day free trial
    premiumMonthly: "https://whop.com/tailjosh-com/premium-ba-6809", // $49.99/mo, 3-day free trial
    premiumAnnual: "https://whop.com/tailjosh-com/premium-ba-6809"   // $349/yr, 3-day free trial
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
