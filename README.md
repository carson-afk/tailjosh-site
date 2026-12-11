# tailjosh.com

Funnel site for Tail Josh. React + Vite + Tailwind v4, motion components from Magic UI (MIT, via 21st.dev): Marquee, NumberTicker, ShimmerButton, BlurFade, BorderBeam.

- `public/config.js`: lead form endpoint, checkout links, record link, tracking IDs, receipts, testimonials. Edit and rebuild.
- `src/data.ts`: Polymarket stats and biggest hits. Keep them accurate.
- Testimonials must be real customers' own words, with permission. Section stays hidden until added.
- Build: `npm i && npm run build` writes the site to `docs/`. GitHub Pages serves `main` → `/docs`. Commit `docs/`.
