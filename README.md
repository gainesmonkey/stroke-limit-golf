# Stroke Limit Golf

Mobile-first, zero-download party scramble scorecard, automatic stroke limit pace-of-play capper, instant first-tee QR group join, and free OpenStreetMap / Satellite GPS rangefinder.

## Features
- **High-Contrast Daylight Golf UI:** Built for direct outdoor sunlight with >=48px thumb targets, Clubhouse Emerald + Fairway Green + Warm Sand + Championship Gold palette, and zero login friction.
- **Stroke Limit Pace-of-Play Engine:** Configurable cap rules (`Double Par Max`, `Triple Bogey Max`, `Max 8`, or `Off`) that cap hole scores cleanly and badge capped holes without losing pace on the course.
- **Instant 1st-Tee QR Share (`qr.js`):** Pure-JS ISO/IEC 18004 QR code generator (zero paid APIs) encoding outing setup, teams, course, cap rules, and optional mid-round scores into a scannable `?join=...` URL.
- **Party Side Games & 19th-Hole Card (`scorecard.js`):** Live leaderboard (`To Par`, `Gross`, `Thru`, `Skins` with carry-over toggle), per-hole `Closest to the Pin` and `Longest Drive` honors, printable final scorecard, text recap copy, and 1080px shareable PNG export.
- **Free Browser GPS Rangefinder (`gps.js`):** Leaflet + Esri World Imagery (Satellite) + OpenStreetMap toggle, live HTML5 Geolocation (`watchPosition`), exact Haversine distance to Pin (`Yards` / `Meters`), draggable Pin & Layup marker, `Measure My Drive` tracker, and pre-loaded Spokane courses (`Downriver Golf Course`, `The Creek at Qualchan`, `Indian Canyon Golf Course`) with Desk Demo Tee mode.
- **2-Tier Pricing Selector ($9.99 Single Outing + $39/yr Founding Golfer Season Pass):** Free 3-hole quick round + live GPS test out of the box. Top-level `CHECKOUT_OUTING_URL` and `CHECKOUT_SEASON_URL` constants in `app.js` ($39/yr Founding Golfer Rate through Jan 14, regular $49/yr starting Jan 15, 2027), instant `?pass=outing2026`, `?pass=season2026`, and `?pass=group2026` return unlocks, and backup Pass Code unlock.
- **Installable Offline PWA (`manifest.json`, `sw.js`, `icon-192.png`, `icon-512.png`):** Cache-first static app shell + network-first map tiles so offline scoring never breaks on Hole 14, paired with a one-tap Android/Chrome install button and 2-step iOS Safari home screen guide inside the `Outing` tab.
- **Instant Printable Christmas Golfer Gift Voucher:** Built directly into the `Shop` tab with live Clubhouse Emerald & Championship Gold preview, Canvas PNG download, and Print/PDF export (without exposing secret pass codes).
- **Pro Shop (Drop #1 Coming Soon) + Live Waitlist (`Shop` Tab):** Dedicated 5th tab showcasing Drop #1 clubhouse gear (Clubhouse Rope Hat, Fairway Tech Polo, 19th-Hole Marker & Divot Kit) with custom inline SVG illustrations and a 1-field 15% early-access waitlist form wired live to Make.com (`PROSHOP_WEBHOOK_URL`) with local persistence.

## Local Preview
No build step required. Serve with Python:
```powershell
cd StrokeLimitGolf
python -m http.server 8080
```
Then open `http://localhost:8080/`.

## Checkout & Hosting Setup Checklist
1. **Checkout Links:** Wire `CHECKOUT_OUTING_URL` ($9.99 Single Outing Pass, return URL `?pass=outing2026`) and `CHECKOUT_SEASON_URL` ($39/yr Founding Golfer Season Pass, return URL `?pass=season2026`) in `app.js`.
2. **Pro Shop Waitlist Webhook:** Wired live to `PROSHOP_WEBHOOK_URL` in `app.js` to capture Drop #1 waitlist signups into Make Data Store + CRM alongside local browser confirmation.
3. **Static Hosting:** Deploy this folder directly to any static host or GitHub Pages with no build step required.
